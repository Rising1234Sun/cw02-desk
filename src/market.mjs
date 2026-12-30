import { readFileSync } from 'node:fs';
import { BROWSER_UA } from './client.mjs';

export const EXCLUDED_SPOT_BASES = new Set(['EURC', 'PAXG', 'SOFID', 'USDT', 'USDC', 'DAI', 'USDG']);

export const PERP_BASES_DEFAULT = [
  'AAVE',
  'BTC',
  'DOGE',
  'ETH',
  'HYPE',
  'NEAR',
  'SOL',
  'UNI',
  'XRP',
  'ZEC',
];

export const SPOT_BASES_DEFAULT = [
  'AAVE', 'ADA', 'ALGO', 'AVAX', 'BTC', 'DGAI', 'DOGE', 'ENA', 'ETH',
  'HYPE', 'LINK', 'LTC', 'NEAR', 'NIGHT', 'PEPE', 'QNT', 'SOL', 'STRK',
  'SUI', 'TAO', 'TRX', 'UNI', 'VVV', 'XLM', 'XMR', 'XRP', 'ZEC',
];

async function postJson(url, payload, timeoutMs = 20_000) {
  const resp = await fetch(url, {
    method: 'POST',
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'user-agent': BROWSER_UA, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status} POST ${url}`);
  return resp.json();
}

async function getJson(url, timeoutMs = 20_000) {
  const resp = await fetch(url, {
    method: 'GET',
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'user-agent': BROWSER_UA, accept: 'application/json' },
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status} GET ${url}`);
  return resp.json();
}

function safeReturn(nowPx, prevPx) {
  if (!(nowPx > 0) || !(prevPx > 0)) return 0;
  return nowPx / prevPx - 1;
}

function computeRealizedDailyVol(closes, windowHours) {
  if (closes.length < 6) return 0.03;
  const n = Math.min(windowHours, closes.length - 1);
  let sq = 0;
  for (let i = closes.length - n; i < closes.length; i += 1) {
    const r = safeReturn(closes[i], closes[i - 1]);
    sq += r * r;
  }
  return Math.sqrt(sq / n) * Math.sqrt(24);
}

function computeEfficiency(closes, windowHours) {
  if (closes.length <= windowHours) return 0;
  const start = closes[closes.length - 1 - windowHours];
  const end = closes[closes.length - 1];
  let path = 0;
  for (let i = closes.length - windowHours; i < closes.length; i += 1) {
    path += Math.abs(safeReturn(closes[i], closes[i - 1]));
  }
  return Math.abs(safeReturn(end, start)) / Math.max(path, 1e-6);
}

function utcDayKey(tsMs) {
  return new Date(tsMs).toISOString().slice(0, 10);
}

export async function fetchHyperliquidSnapshot(perpBases = PERP_BASES_DEFAULT) {
  const [meta, ctxs] = await postJson('https://api.hyperliquid.xyz/info', { type: 'metaAndAssetCtxs' });
  const ctxByCoin = new Map();
  for (let i = 0; i < meta.universe.length; i += 1) {
    ctxByCoin.set(meta.universe[i].name, ctxs[i]);
  }

  const nowMs = Date.now();
  const start1h = nowMs - 80 * 3600_000;
  const start15m = nowMs - 8 * 3600_000;

  // Fetch candles sequentially with polite spacing to avoid Hyperliquid public API 429
  const candleResults = [];
  for (const coin of perpBases) {
    const c1h = await postJson('https://api.hyperliquid.xyz/info', {
      type: 'candleSnapshot',
      req: { coin, interval: '1h', startTime: start1h, endTime: nowMs },
    });
    await new Promise((r) => setTimeout(r, 110));
    const c15m = await postJson('https://api.hyperliquid.xyz/info', {
      type: 'candleSnapshot',
      req: { coin, interval: '15m', startTime: start15m, endTime: nowMs },
    });
    await new Promise((r) => setTimeout(r, 110));
    candleResults.push({ coin, c1h: Array.isArray(c1h) ? c1h : [], c15m: Array.isArray(c15m) ? c15m : [] });
  }

  const today = utcDayKey(nowMs);
  const perps = {};
  for (const { coin, c1h, c15m } of candleResults) {
    const ctx = ctxByCoin.get(coin) ?? {};
    const markPx = Number(ctx.markPx || (c1h.length ? c1h[c1h.length - 1].c : 0));
    const prevDayPx = Number(ctx.prevDayPx || 0);
    const funding1h = Number(ctx.funding || 0);
    const dayVolUsd = Number(ctx.dayNtlVlm || 0);
    const oiUsd = Number(ctx.openInterest || 0) * markPx;

    const closes1h = c1h.map((b) => Number(b.c)).filter((x) => x > 0);
    const vols1h = c1h.map((b) => Number(b.v) * Number(b.c));
    const closes15m = c15m.map((b) => Number(b.c)).filter((x) => x > 0);

    const last1h = closes1h.length ? closes1h[closes1h.length - 1] : markPx;
    const atBack = (arr, k) => (arr.length > k ? arr[arr.length - 1 - k] : arr[0] || markPx);

    const r15m = closes15m.length >= 2 ? safeReturn(markPx, closes15m[closes15m.length - 2]) : 0;
    const r1h = safeReturn(markPx, atBack(closes1h, 1));
    const r4h = safeReturn(markPx, atBack(closes1h, 4));
    const r12h = safeReturn(markPx, atBack(closes1h, 12));
    const r24h = prevDayPx > 0 ? safeReturn(markPx, prevDayPx) : safeReturn(markPx, atBack(closes1h, 24));
    const r72h = safeReturn(markPx, atBack(closes1h, Math.min(72, closes1h.length - 1)));

    const vol24 = computeRealizedDailyVol(closes1h, 24);
    const vol72 = computeRealizedDailyVol(closes1h, 72);
    const eff12 = computeEfficiency(closes1h, 12);

    const recent4v = vols1h.slice(-4).reduce((a, b) => a + b, 0) / Math.max(1, Math.min(4, vols1h.length));
    const base48v = vols1h.slice(-48).reduce((a, b) => a + b, 0) / Math.max(1, Math.min(48, vols1h.length));
    const volRatio = recent4v / Math.max(base48v, 1);

    const ema12 = closes1h.slice(-12).reduce((a, b) => a + b, 0) / Math.max(1, Math.min(12, closes1h.length));
    const ema4 = closes1h.slice(-4).reduce((a, b) => a + b, 0) / Math.max(1, Math.min(4, closes1h.length));

    const prev12Bars = c1h.length >= 13 ? c1h.slice(-13, -1) : c1h.slice(0, -1);
    const hi12h = prev12Bars.length ? Math.max(...prev12Bars.map((b) => Number(b.h))) : 0;
    const lo12h = prev12Bars.length ? Math.min(...prev12Bars.map((b) => Number(b.l))) : 0;

    const prev4Bars = c1h.length >= 5 ? c1h.slice(-5, -1) : c1h.slice(0, -1);
    const hi4h = prev4Bars.length ? Math.max(...prev4Bars.map((b) => Number(b.h))) : 0;
    const lo4h = prev4Bars.length ? Math.min(...prev4Bars.map((b) => Number(b.l))) : 0;

    // UTC 00:00 - 04:00 opening range for EU/US breakout slot
    const orbBars = c1h.filter((b) => {
      const dt = new Date(Number(b.t));
      return dt.toISOString().slice(0, 10) === today && dt.getUTCHours() < 5;
    });
    const orbHi = orbBars.length >= 3 ? Math.max(...orbBars.map((b) => Number(b.h))) : 0;
    const orbLo = orbBars.length >= 3 ? Math.min(...orbBars.map((b) => Number(b.l))) : 0;

    const symbol = `${coin}-PERP.HYPERLIQUID`;
    perps[symbol] = {
      symbol,
      base: coin,
      markPx,
      last1h,
      funding1h,
      dayVolUsd,
      oiUsd,
      r15m,
      r1h,
      r4h,
      r12h,
      r24h,
      r72h,
      vol24,
      vol72,
      eff12,
      volRatio,
      ema12,
      ema4,
      hi12h,
      lo12h,
      hi4h,
      lo4h,
      orbHi,
      orbLo,
      orbReady: orbBars.length >= 4 && orbHi > orbLo && orbLo > 0,
    };
  }

  const btc = perps['BTC-PERP.HYPERLIQUID'];
  const btcR24 = btc?.r24h ?? 0;
  const btcR4 = btc?.r4h ?? 0;
  for (const p of Object.values(perps)) {
    p.rs24 = p.r24h - btcR24;
    p.rs4 = p.r4h - btcR4;
  }
  return perps;
}

export async function fetchKrakenSpotSnapshot(spotBases = SPOT_BASES_DEFAULT, includeOhlc = true) {
  const activeBases = spotBases.filter((b) => !EXCLUDED_SPOT_BASES.has(b));
  const queryPairs = activeBases.map((b) => `${b}/USD`).join(',');
  const tickerDoc = await getJson(
    `https://api.kraken.com/0/public/Ticker?assetVersion=1&pair=${encodeURIComponent(queryPairs)}`,
  );
  const result = tickerDoc?.result ?? {};
  const spots = {};

  for (const base of activeBases) {
    const tk = result[`${base}/USD`] ?? (base === 'DOGE' ? result['XDG/USD'] : null);
    if (!tk) continue;
    const ask = Number(tk.a?.[0] ?? 0);
    const bid = Number(tk.b?.[0] ?? 0);
    const last = Number(tk.c?.[0] ?? 0);
    const openDay = Number(tk.o ?? 0);
    const vol24Coin = Number(tk.v?.[1] ?? 0);
    const vwap24 = Number(tk.p?.[1] ?? last);
    if (!(ask > 0 && bid > 0 && last > 0)) continue;
    const mid = (ask + bid) / 2;
    const spreadBps = ((ask - bid) / mid) * 10_000;
    const vol24Usd = vol24Coin * vwap24;
    const rDay = openDay > 0 ? safeReturn(mid, openDay) : 0;
    const symbol = `${base}-USD`;
    spots[symbol] = {
      symbol,
      base,
      bid,
      ask,
      mid,
      last,
      spreadBps,
      vol24Usd,
      rDay,
      r1h: rDay * 0.25,
      r4h: rDay * 0.6,
      r24h: rDay,
      rs24: 0,
      volRatio: 1.0,
    };
  }

  // Pull 1h OHLC for top liquid spread-clean candidates (or all active) to get exact 1h/4h/24h returns
  if (includeOhlc) {
    const ohlcTargets = Object.values(spots)
      .filter((s) => s.spreadBps <= 45 && s.vol24Usd >= 250_000)
      .sort((a, b) => b.vol24Usd - a.vol24Usd);
    // Batch gently (concurrency 4) to avoid Kraken public rate limits
    for (let idx = 0; idx < ohlcTargets.length; idx += 4) {
      const batch = ohlcTargets.slice(idx, idx + 4);
      await Promise.all(
        batch.map(async (s) => {
          try {
            const pair = `${s.base}/USD`;
            const doc = await getJson(
              `https://api.kraken.com/0/public/OHLC?assetVersion=1&pair=${encodeURIComponent(pair)}&interval=60`,
              12_000,
            );
            const res = doc?.result ?? {};
            const key = Object.keys(res).find((k) => k !== 'last');
            const rows = key ? res[key] : [];
            if (Array.isArray(rows) && rows.length >= 25) {
              const closes = rows.map((r) => Number(r[4]));
              const vols = rows.map((r) => Number(r[6]) * Number(r[4]));
              const n = closes.length;
              s.r1h = safeReturn(s.mid, closes[n - 2]);
              s.r4h = safeReturn(s.mid, closes[Math.max(0, n - 5)]);
              s.r24h = safeReturn(s.mid, closes[Math.max(0, n - 25)]);
              const v4 = vols.slice(-4).reduce((a, b) => a + b, 0) / 4;
              const v48 = vols.slice(-48).reduce((a, b) => a + b, 0) / Math.min(48, vols.length);
              s.volRatio = v4 / Math.max(v48, 1);
            }
          } catch {
            // Keep ticker-derived estimates on individual OHLC timeout
          }
        }),
      );
    }
  }

  const btcSpot = spots['BTC-USD'];
  const btcR24 = btcSpot?.r24h ?? 0;
  const btcR4 = btcSpot?.r4h ?? 0;
  for (const s of Object.values(spots)) {
    s.rs24 = s.r24h - btcR24;
    s.rs4 = s.r4h - btcR4;
  }
  return spots;
}

export async function fetchFullMarketSnapshot({
  perpBases = PERP_BASES_DEFAULT,
  spotBases = SPOT_BASES_DEFAULT,
  includeSpotOhlc = true,
} = {}) {
  const [perps, spots] = await Promise.all([
    fetchHyperliquidSnapshot(perpBases),
    fetchKrakenSpotSnapshot(spotBases, includeSpotOhlc),
  ]);
  const priceMap = new Map();
  for (const [sym, item] of Object.entries(perps)) {
    if (item.markPx > 0) priceMap.set(sym, item.markPx);
  }
  for (const [sym, item] of Object.entries(spots)) {
    if (item.mid > 0) priceMap.set(sym, item.mid);
  }
  return {
    fetchedAt: Date.now(),
    perps,
    spots,
    priceMap,
  };
}

export function tryReadCachedMarketSnapshot(cacheFile, maxAgeMs = 180_000) {
  if (!cacheFile) return null;
  try {
    const doc = JSON.parse(readFileSync(cacheFile, 'utf8'));
    if (!doc || typeof doc.fetchedAt !== 'number') return null;
    if (Date.now() - doc.fetchedAt > maxAgeMs) return null;
    const priceMap = new Map();
    for (const [sym, item] of Object.entries(doc.perps ?? {})) {
      if (item.markPx > 0) priceMap.set(sym, item.markPx);
    }
    for (const [sym, item] of Object.entries(doc.spots ?? {})) {
      if (item.mid > 0) priceMap.set(sym, item.mid);
    }
    return { ...doc, priceMap };
  } catch {
    return null;
  }
}
