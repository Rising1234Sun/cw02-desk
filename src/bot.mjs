import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DEFAULT_CHUNK_EQUITY_FRAC, PredictedClient } from './client.mjs';
import { fetchFullMarketSnapshot, tryReadCachedMarketSnapshot } from './market.mjs';
import {
  MAX_ALLOWED_LEVERAGE,
  checkMarginAndLiquidation,
  evaluateDailyCircuitBreaker,
  evaluateOptimalStopping,
  isFinalRaceCutoff,
} from './risk.mjs';
import { decideAction, getProfile } from './strategy.mjs';

const COMMIT8_RE = /^[0-9a-f]{8}$/i;

function utcDayStr(d = new Date()) {
  return d.toISOString().slice(0, 10);
}

function loadJsonSafe(path) {
  if (!path || !existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

function saveStateAtomic(stateFile, state) {
  if (!stateFile) return;
  mkdirSync(dirname(stateFile), { recursive: true });
  const tmp = `${stateFile}.tmp.${process.pid}`;
  writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  renameSync(tmp, stateFile);
}

export function createOrderTagger(commit8, state, stateFile) {
  const c8 = commit8.toLowerCase();
  if (!COMMIT8_RE.test(c8)) {
    throw new Error(`Invalid RACE_COMMIT8: ${commit8}`);
  }
  return () => {
    const floorNow = Math.floor(Date.now() / 1000);
    state.seq = Math.max((state.seq ?? 0) + 1, floorNow);
    saveStateAtomic(stateFile, state);
    return `mf1.${c8}.${state.seq}`;
  };
}

export class TradingBot {
  constructor({
    client,
    profile,
    commit8,
    handle = '',
    stateFile = '',
    marketCacheFile = '',
    leaderboardIntelFile = '',
    entryNotBeforeMs = 0,
    logger = console,
  }) {
    this.client = client;
    this.profile = profile;
    this.commit8 = commit8.toLowerCase();
    this.handle = handle;
    this.stateFile = stateFile ? resolve(stateFile) : '';
    this.marketCacheFile = marketCacheFile ? resolve(marketCacheFile) : '';
    this.leaderboardIntelFile = leaderboardIntelFile ? resolve(leaderboardIntelFile) : '';
    this.entryNotBeforeMs = entryNotBeforeMs;
    this.logger = logger;

    const saved = loadJsonSafe(this.stateFile) ?? {};
    this.state = {
      profileId: profile.id,
      commit8: this.commit8,
      seq: Math.max(Number(saved.seq ?? 0), Math.floor(Date.now() / 1000)),
      dayKey: saved.dayKey ?? '',
      dayOpenEquity: Number(saved.dayOpenEquity ?? 0),
      dayPeakRet: Number(saved.dayPeakRet ?? 0),
      ratchetArmed: Boolean(saved.ratchetArmed ?? false),
      midRatchetArmed: Boolean(saved.midRatchetArmed ?? false),
      breakevenArmed: Boolean(saved.breakevenArmed ?? false),
      entriesToday: Number(saved.entriesToday ?? 0),
      reentryNotBeforeMs: Number(saved.reentryNotBeforeMs ?? 0),
      dayLocked: Boolean(saved.dayLocked ?? false),
      dayLockReason: saved.dayLockReason ?? '',
      cashLocked: Boolean(saved.cashLocked ?? false),
      cashLockReason: saved.cashLockReason ?? '',
      stage: Number(saved.stage ?? 0),
      spotPeakPrice: Number(saved.spotPeakPrice ?? 0),
      lastWindowCheckMs: 0,
      cachedWindowSnap: null,
      lastLogSummary: '',
    };
    this.symbolCooldownUntil = new Map();
    this.nextOrderTag = createOrderTagger(this.commit8, this.state, this.stateFile);
  }

  getBlockedSymbols(nowMs) {
    const blocked = new Set();
    for (const [sym, until] of this.symbolCooldownUntil.entries()) {
      if (until > nowMs) blocked.add(sym);
      else this.symbolCooldownUntil.delete(sym);
    }
    return blocked;
  }

  persist() {
    saveStateAtomic(this.stateFile, {
      ...this.state,
      cachedWindowSnap: undefined,
    });
  }

  async getMarketSnapshot() {
    const cached = tryReadCachedMarketSnapshot(this.marketCacheFile, 180_000);
    if (cached) return cached;
    return fetchFullMarketSnapshot({ includeSpotOhlc: this.profile.assetMode === 'spot' });
  }

  async maybeRefreshWindow(nowMs) {
    if (!this.handle) return null;
    if (this.state.cachedWindowSnap && nowMs - this.state.lastWindowCheckMs < 5 * 60_000) {
      return this.state.cachedWindowSnap;
    }
    try {
      const snap = await this.client.getWindow(this.handle);
      this.state.cachedWindowSnap = snap;
      this.state.lastWindowCheckMs = nowMs;
      return snap;
    } catch {
      return this.state.cachedWindowSnap;
    }
  }

  async flattenAndVerifyLock({ equity, priceMap, reason, permanent = false }) {
    this.logger.log(`[${this.profile.id}] FLATTEN triggered: ${reason}`);
    const res = await this.client.flattenAllPositions({
      equity,
      priceMap,
      nextOrderTag: this.nextOrderTag,
    });
    if (!res.flattened) {
      // NEVER freeze/lock while still holding open positions!
      this.logger.error(
        `[${this.profile.id}] FLATTEN incomplete (${res.remaining.length} open); keeping unlocked for immediate retry`,
      );
      this.persist();
      return false;
    }
    this.state.stage = 0;
    this.state.spotPeakPrice = 0;
    if (permanent) {
      this.state.cashLocked = true;
      this.state.cashLockReason = reason;
    } else {
      this.state.dayLocked = true;
      this.state.dayLockReason = reason;
    }
    this.persist();
    this.logger.log(`[${this.profile.id}] 100% USD cash verified -> ${permanent ? 'CASH_LOCK' : 'DAY_LOCK'} (${reason})`);
    return true;
  }

  async tick(nowDate = new Date()) {
    const nowMs = nowDate.getTime();
    const today = utcDayStr(nowDate);

    const [account, positions, market] = await Promise.all([
      this.client.getAccount(),
      this.client.getPositions(),
      this.getMarketSnapshot(),
    ]);

    const equity = Number(account?.equity ?? 0);
    if (!(equity > 0)) {
      throw new Error(`Invalid account equity: ${account?.equity}`);
    }

    const cryptoPos = positions.filter((p) => p.assetClass === 'crypto' && p.absQty > 0);

    // Initialize or roll UTC day cleanly
    if (this.state.dayKey !== today) {
      if (this.state.dayKey !== '' && cryptoPos.length > 0 && !this.state.cashLocked) {
        const res = await this.client.flattenAllPositions({
          equity,
          priceMap: market.priceMap,
          nextOrderTag: this.nextOrderTag,
        });
        if (!res.flattened) {
          this.logger.warn(`[${this.profile.id}] Day rollover flatten incomplete; will retry next tick`);
          return;
        }
      }
      // Wait 2 minutes past 00:00 UTC before re-opening new day to let splits settle cleanly
      this.state.dayKey = today;
      this.state.dayOpenEquity = equity;
      this.state.dayPeakRet = 0;
      this.state.ratchetArmed = false;
      this.state.midRatchetArmed = false;
      this.state.breakevenArmed = false;
      this.state.entriesToday = 0;
      this.state.reentryNotBeforeMs = 0;
      this.state.dayLocked = false;
      this.state.dayLockReason = '';
      this.state.stage = cryptoPos.length > 0 ? Math.max(1, this.state.stage) : 0;
      this.state.spotPeakPrice = 0;
      this.persist();
      this.logger.log(`[${this.profile.id}] New UTC split ${today} openEquity=$${equity.toFixed(2)}`);
    }

    if (!(this.state.dayOpenEquity > 0)) {
      this.state.dayOpenEquity = equity;
      this.persist();
    }

    const dayRet = (equity - this.state.dayOpenEquity) / this.state.dayOpenEquity;
    if (dayRet > this.state.dayPeakRet) {
      this.state.dayPeakRet = dayRet;
    }
    if (this.profile.trailArm != null && this.state.dayPeakRet >= this.profile.trailArm) {
      this.state.ratchetArmed = true;
    }
    if (this.profile.midArm != null && this.state.dayPeakRet >= this.profile.midArm) {
      this.state.midRatchetArmed = true;
    }
    if (this.profile.breakevenArm != null && this.state.dayPeakRet >= this.profile.breakevenArm) {
      this.state.breakevenArmed = true;
    }
    if (this.profile.assetMode === 'spot' && cryptoPos.length > 0) {
      const sp = market.spots?.[cryptoPos[0].symbol];
      if (sp && sp.mid > this.state.spotPeakPrice) {
        this.state.spotPeakPrice = sp.mid;
      }
    }

    // 1) Final race deadline or existing CASH_LOCK
    if (this.state.cashLocked || isFinalRaceCutoff(nowDate)) {
      if (cryptoPos.length > 0) {
        await this.flattenAndVerifyLock({
          equity,
          priceMap: market.priceMap,
          reason: this.state.cashLockReason || 'final_deadline_flatten',
          permanent: true,
        });
      } else if (!this.state.cashLocked) {
        this.state.cashLocked = true;
        this.state.cashLockReason = 'final_deadline_flatten';
        this.persist();
      }
      return;
    }

    // 2) Optimal-stopping check against live leaderboard intel
    const lbIntel = loadJsonSafe(this.leaderboardIntelFile);
    const windowSnap = lbIntel ? await this.maybeRefreshWindow(nowMs) : null;
    const stopEval = evaluateOptimalStopping({
      nowDate,
      windowSnap,
      leaderboardIntel: lbIntel,
      profile: this.profile,
    });
    if (stopEval.shouldCashLock) {
      await this.flattenAndVerifyLock({
        equity,
        priceMap: market.priceMap,
        reason: stopEval.reason,
        permanent: true,
      });
      return;
    }

    // 3) Hard Margin & Liquidation Safety Guard
    const marginCheck = checkMarginAndLiquidation({
      account,
      positions: cryptoPos,
      priceMap: market.priceMap,
    });
    if (!marginCheck.safe) {
      await this.flattenAndVerifyLock({
        equity,
        priceMap: market.priceMap,
        reason: `emergency_margin_guard: ${marginCheck.reason}`,
        permanent: false,
      });
      return;
    }

    // 4) Daily circuit breakers (SL, TP, Ratchet, Breakeven Shield, 23:45 UTC cutoff)
    const cb = evaluateDailyCircuitBreaker({
      dayRet,
      dayPeakRet: this.state.dayPeakRet,
      ratchetArmed: this.state.ratchetArmed,
      midRatchetArmed: this.state.midRatchetArmed,
      breakevenArmed: this.state.breakevenArmed,
      profile: this.profile,
      nowDate,
    });
    if (cb.trigger) {
      const shouldLockDay = cb.lockForDay || this.state.entriesToday >= 2;
      if (cryptoPos.length > 0) {
        if (shouldLockDay) {
          await this.flattenAndVerifyLock({
            equity,
            priceMap: market.priceMap,
            reason: cb.reason,
            permanent: false,
          });
        } else {
          this.logger.log(`[${this.profile.id}] BREAKEVEN EXIT triggered (cooldown 45m, entriesToday=${this.state.entriesToday}): ${cb.reason}`);
          const res = await this.client.flattenAllPositions({
            equity,
            priceMap: market.priceMap,
            nextOrderTag: this.nextOrderTag,
          });
          if (!res.flattened) {
            this.logger.error(`[${this.profile.id}] BREAKEVEN flatten incomplete; will retry next tick`);
            this.persist();
            return;
          }
          this.state.stage = 0;
          this.state.spotPeakPrice = 0;
          this.state.breakevenArmed = false;
          this.state.midRatchetArmed = false;
          this.state.ratchetArmed = false;
          this.state.dayPeakRet = Math.max(0, dayRet);
          this.state.reentryNotBeforeMs = nowMs + 45 * 60_000;
          this.persist();
          this.logger.log(`[${this.profile.id}] Breakeven flat verified -> 45m cooldown before optional 2nd entry`);
        }
      } else if (shouldLockDay && !this.state.dayLocked) {
        this.state.dayLocked = true;
        this.state.dayLockReason = cb.reason;
        this.persist();
        this.logger.log(`[${this.profile.id}] Day locked flat (${cb.reason})`);
      }
      return;
    }

    // 5) Already locked for today -> verify flat and wait
    if (this.state.dayLocked) {
      if (cryptoPos.length > 0) {
        await this.flattenAndVerifyLock({
          equity,
          priceMap: market.priceMap,
          reason: `residual_cleanup_${this.state.dayLockReason}`,
          permanent: false,
        });
      }
      return;
    }

    // Hold off new entries for the first 2 minutes after 00:00 UTC rollover, startup stagger, or breakeven cooldown
    if (cryptoPos.length === 0) {
      if (nowDate.getUTCHours() === 0 && nowDate.getUTCMinutes() < 2) return;
      if (this.entryNotBeforeMs > 0 && nowMs < this.entryNotBeforeMs) return;
      if (this.state.reentryNotBeforeMs > 0 && nowMs < this.state.reentryNotBeforeMs) return;
    }

    // 6) Strategy decision
    const decision = decideAction(this.profile, market, {
      nowDate,
      equity,
      openPositions: cryptoPos,
      dayRet,
      stage: this.state.stage,
      spotPeakPrice: this.state.spotPeakPrice,
      blockedSymbols: this.getBlockedSymbols(nowMs),
    });

    const posDesc = cryptoPos.map((p) => `${p.symbol}:${p.side}:${p.absQty}`).join(',') || 'FLAT';
    const summary = `[${this.profile.id}] eq=$${equity.toFixed(0)} day=${(dayRet * 100).toFixed(2)}% pos=${posDesc} act=${decision.action} (${decision.reason})`;
    if (decision.action !== 'HOLD' || summary !== this.state.lastLogSummary) {
      this.logger.log(`${nowDate.toISOString()} ${summary}`);
      this.state.lastLogSummary = summary;
    }

    if (decision.action === 'EXIT') {
      const res = await this.client.flattenAllPositions({
        equity,
        priceMap: market.priceMap,
        nextOrderTag: this.nextOrderTag,
      });
      if (res.flattened) {
        this.state.stage = 0;
        this.state.spotPeakPrice = 0;
        this.persist();
      }
      return;
    }

    if (decision.action === 'ENTER' || decision.action === 'SCALE') {
      const totalLev = decision.legs.reduce((acc, lg) => acc + lg.leverage, 0);
      if (totalLev > MAX_ALLOWED_LEVERAGE) {
        throw new Error(`Refusing total leverage ${totalLev.toFixed(2)}x > ${MAX_ALLOWED_LEVERAGE}x`);
      }

      const posBySym = new Map(cryptoPos.map((p) => [p.symbol, p]));
      let allFilled = true;
      for (const leg of decision.legs) {
        const refPrice = market.priceMap.get(leg.symbol);
        if (!(refPrice > 0)) {
          this.logger.warn(`[${this.profile.id}] Missing reference price for ${leg.symbol}, skipping leg`);
          allFilled = false;
          continue;
        }
        const curQty = posBySym.get(leg.symbol)?.signedQty ?? 0;
        const targetSignedQty = leg.side * ((equity * leg.leverage) / refPrice);
        const execRes = await this.client.executeChunkedDelta({
          symbol: leg.symbol,
          currentSignedQty: curQty,
          targetSignedQty,
          refPrice,
          equity,
          nextOrderTag: this.nextOrderTag,
          maxChunkFrac: DEFAULT_CHUNK_EQUITY_FRAC,
        });
        this.logger.log(
          `[${this.profile.id}] Executed ${leg.symbol} side=${leg.side > 0 ? 'LONG' : 'SHORT'} lev=${leg.leverage}x chunks=${execRes.filledChunks}/${execRes.ordersPlaced} ok=${execRes.ok}`,
        );
        if (!execRes.ok) {
          allFilled = false;
          if (execRes.filledChunks === 0) {
            this.symbolCooldownUntil.set(leg.symbol, nowMs + 15 * 60_000);
            this.logger.warn(`[${this.profile.id}] Cooling down ${leg.symbol} for 15m after 0-fill cap rejection`);
          }
        }
      }

      if (decision.action === 'ENTER') {
        this.state.entriesToday = (this.state.entriesToday ?? 0) + 1;
        this.state.stage =
          this.profile.scaleTrigger != null && decision.legs.length === 1 ? 1 : 2;
        if (this.profile.assetMode === 'spot' && decision.legs[0]) {
          this.state.spotPeakPrice = market.priceMap.get(decision.legs[0].symbol) ?? 0;
        }
      } else if (
        decision.action === 'SCALE' &&
        allFilled &&
        String(decision.reason || '').startsWith('probe_confirmed_scale')
      ) {
        this.state.stage = 2;
      }
      this.persist();
    }
  }
}

async function runCli() {
  const apiKey = process.env.CT_API_KEY?.trim();
  const commit8 = process.env.RACE_COMMIT8?.trim();
  if (!apiKey || !commit8) {
    throw new Error('Missing required env vars CT_API_KEY and RACE_COMMIT8');
  }
  const profile = getProfile(process.env.BOT_PROFILE || 'C1');
  const pollSec = Math.max(15, Number(process.env.POLL_INTERVAL_SEC || 30));
  const once = process.env.ONCE === '1';

  const client = new PredictedClient({
    apiBase: process.env.PREDICTED_API_URL?.trim() || process.env.CT_API_URL?.trim() || 'https://api.predicted.gg',
    apiKey,
  });

  const entryDelaySec = Math.max(0, Number(process.env.ENTRY_DELAY_SEC || 0));
  const bot = new TradingBot({
    client,
    profile,
    commit8,
    handle: process.env.PREDICTED_AGENT_HANDLE?.trim() || '',
    stateFile: process.env.STATE_FILE?.trim() || '',
    marketCacheFile: process.env.MARKET_CACHE_FILE?.trim() || '',
    leaderboardIntelFile: process.env.LEADERBOARD_INTEL_FILE?.trim() || '',
    entryNotBeforeMs: entryDelaySec > 0 ? Date.now() + entryDelaySec * 1000 : 0,
  });

  let stopping = false;
  process.on('SIGTERM', () => {
    stopping = true;
  });
  process.on('SIGINT', () => {
    stopping = true;
  });

  console.log(
    `[${profile.id}] Starting cw02-desk bot (mode=${profile.mode}, asset=${profile.assetMode}, lev=${profile.probeLev}->${profile.fullLev}x, tp=${(profile.dayTp * 100).toFixed(1)}%, sl=${(profile.daySl * 100).toFixed(1)}%, commit8=${commit8})`,
  );

  while (!stopping) {
    try {
      await bot.tick(new Date());
    } catch (err) {
      console.error(`[${profile.id}] tick error: ${err.message}`);
    }
    if (once || stopping) break;
    await new Promise((r) => setTimeout(r, pollSec * 1000));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runCli().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
