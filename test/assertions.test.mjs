import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_CHUNK_EQUITY_FRAC,
  MAX_ORDER_EQUITY_FRAC,
  ORDER_TAG_RE,
  floorQtyToStep,
  isSizeOrVolumeCapError,
  parsePositionItem,
} from '../src/client.mjs';
import { EXCLUDED_SPOT_BASES, PERP_BASES_DEFAULT, SPOT_BASES_DEFAULT } from '../src/market.mjs';
import {
  DAILY_FLATTEN_UTC_HOUR,
  DAILY_FLATTEN_UTC_MINUTE,
  FINAL_FLATTEN_ISO,
  MAX_ALLOWED_LEVERAGE,
  MIN_LIQ_BUFFER,
  MIN_MARGIN_RATIO,
  checkMarginAndLiquidation,
  computeMPPM,
  evaluateDailyCircuitBreaker,
  evaluateOptimalStopping,
  isDailyCutoffWindow,
  isFinalRaceCutoff,
  verifyTaggedShare,
} from '../src/risk.mjs';
import { PROFILES, decideAction, getProfile } from '../src/strategy.mjs';
import { TradingBot } from '../src/bot.mjs';
import { buildBindNonce } from '../src/bind.mjs';

test('Rule 9 hard assertions: full universe coverage (>=25 spots, >=10 perps) and stablecoins excluded', () => {
  assert.ok(SPOT_BASES_DEFAULT.length >= 25, `Expected >=25 spot bases, got ${SPOT_BASES_DEFAULT.length}`);
  assert.ok(PERP_BASES_DEFAULT.length >= 10, `Expected >=10 perp bases, got ${PERP_BASES_DEFAULT.length}`);
  for (const stable of ['EURC', 'PAXG', 'SOFID']) {
    assert.ok(EXCLUDED_SPOT_BASES.has(stable), `${stable} must be excluded from spot momentum`);
    assert.ok(!SPOT_BASES_DEFAULT.includes(stable), `${stable} must not be in SPOT_BASES_DEFAULT`);
  }
});

test('Rule 9 & safety assertions: leverage caps, tight fade SL, wide spot trail, size_cap chunking', () => {
  assert.ok(MAX_ALLOWED_LEVERAGE <= 4.65);
  assert.ok(MIN_MARGIN_RATIO >= 0.12);
  assert.ok(MIN_LIQ_BUFFER >= 0.05);
  assert.ok(MAX_ORDER_EQUITY_FRAC <= 0.24, 'Single order chunk ceiling must stay strictly below 25% size_cap');
  assert.ok(DEFAULT_CHUNK_EQUITY_FRAC <= 0.225, 'Default order chunk must be <= 22.5% equity');

  for (const id of Object.keys(PROFILES)) {
    const p = getProfile(id);
    assert.ok(p.fullLev <= 4.65, `${id} fullLev ${p.fullLev} exceeds 4.65`);
    assert.ok(p.probeLev <= 4.65, `${id} probeLev ${p.probeLev} exceeds 4.65`);
    assert.ok(p.daySl < 0 && p.daySl >= -0.06, `${id} daySl ${p.daySl} out of safe range [-0.06, 0)`);
    assert.ok(p.dayTp > 0, `${id} dayTp must be positive`);
  }

  // Ironclad Fade rule: NEVER allow -8% ~ -10% stop-loss on contrarian fade!
  assert.ok(PROFILES.C8.daySl >= -0.045, `Fade C8 daySl ${PROFILES.C8.daySl} must be >= -4.5%`);
  assert.equal(PROFILES.C8.daySl, -0.035);

  // Ironclad Spot wide trailing stop (>= 1.8%)
  assert.ok(PROFILES.C9.spotTrailDrop >= 0.018, `Spot C9 trailDrop ${PROFILES.C9.spotTrailDrop} must be >= 1.8%`);
});

test('avg_cost parsing never relies on cost_basis, and handles perp shorts correctly', () => {
  const longPos = parsePositionItem({
    symbol: 'ZEC-PERP.HYPERLIQUID',
    asset_class: 'crypto',
    qty: '100',
    avg_cost: '825.50',
    cost_basis: '999999',
    mark_price: '830.00',
  });
  assert.equal(longPos.avgCost, 825.5);
  assert.equal(longPos.signedQty, 100);
  assert.equal(longPos.side, 'long');

  const shortPos = parsePositionItem({
    symbol: 'UNI-PERP.HYPERLIQUID',
    asset_class: 'crypto',
    qty: '500',
    side: 'short',
    avg_cost: '4.80',
  });
  assert.equal(shortPos.signedQty, -500);
  assert.equal(shortPos.side, 'short');
  assert.equal(shortPos.avgCost, 4.8);
});

test('floorQtyToStep respects qty_increment & min_qty and detects size_cap/volume_cap 422', () => {
  assert.deepEqual(floorQtyToStep(12.349, '0.01', '0.01'), { qty: 12.34, qtyText: '12.34' });
  assert.deepEqual(floorQtyToStep(123.9, '1', '1'), { qty: 123, qtyText: '123' });
  assert.deepEqual(floorQtyToStep(0.005, '0.01', '0.01'), { qty: 0, qtyText: '0' });
  assert.equal(isSizeOrVolumeCapError(422, 'order exceeds 25% size_cap'), true);
  assert.equal(isSizeOrVolumeCapError(422, 'volume_cap exceeded'), true);
  assert.equal(isSizeOrVolumeCapError(500, 'internal error'), false);
});

test('MPPM(gamma=10) matches official Goetzmann formula and enforces -100 liquidation floor', () => {
  // Single flat day -> ~0 (slightly negative by -rf*365)
  const flat = computeMPPM([{ return: 0, rf: 0, close_equity: 100000 }]);
  assert.ok(Math.abs(flat) < 1e-9);

  // Two days (+7.85%, +3.99%) matches expected ~20.4
  const twoDay = computeMPPM([
    { return: 0.0785, rf: 0.00001, close_equity: 107850 },
    { return: 0.0399, rf: 0.00002, close_equity: 112153 },
  ]);
  assert.ok(twoDay > 20.0 && twoDay < 20.8, `Expected ~20.4, got ${twoDay}`);

  // Any liquidation returns -100 floor immediately
  assert.equal(computeMPPM([{ return: 0.1, rf: 0, close_equity: 110000 }], { liquidations: 1 }), -100);
  // Ruin split returns -100
  assert.equal(computeMPPM([{ return: -1.0, rf: 0, close_equity: 0 }]), -100);
});

test('Margin & liquidation proximity guard triggers emergency flatten before danger zone', () => {
  const safe = checkMarginAndLiquidation({
    account: { equity: '100000', domains: [{ domain: 'crypto_perp', domain_equity: '100000', maintenance_requirement: '20000' }] },
    positions: [{ symbol: 'ZEC-PERP.HYPERLIQUID', absQty: 400, markPrice: 1000, avgCost: 1000 }],
    priceMap: new Map([['ZEC-PERP.HYPERLIQUID', 1000]]),
  });
  assert.equal(safe.safe, true); // 100k / 400k = 25% margin, 20% liq dist

  const danger = checkMarginAndLiquidation({
    account: { equity: '45000', domains: [{ domain: 'crypto_perp', domain_equity: '45000', maintenance_requirement: '25000' }] },
    positions: [{ symbol: 'ZEC-PERP.HYPERLIQUID', absQty: 450, markPrice: 1000, avgCost: 1000 }],
    priceMap: new Map([['ZEC-PERP.HYPERLIQUID', 1000]]),
  });
  assert.equal(danger.safe, false); // 45k / 450k = 10% < 12%
});

test('Daily 23:45 UTC cutoff, final deadline flatten, and optimal-stopping CASH_LOCK work accurately', () => {
  assert.equal(DAILY_FLATTEN_UTC_HOUR, 23);
  assert.equal(DAILY_FLATTEN_UTC_MINUTE, 45);
  assert.equal(isDailyCutoffWindow(new Date('2026-12-29T23:44:59Z')), false);
  assert.equal(isDailyCutoffWindow(new Date('2026-12-29T23:45:00Z')), true);
  assert.equal(isFinalRaceCutoff(new Date('2027-01-04T21:39:59Z')), false);
  assert.equal(isFinalRaceCutoff(new Date(FINAL_FLATTEN_ISO)), true);

  const cbSl = evaluateDailyCircuitBreaker({
    dayRet: -0.036,
    dayPeakRet: 0.01,
    ratchetArmed: false,
    profile: PROFILES.C8,
    nowDate: new Date('2026-12-29T12:00:00Z'),
  });
  assert.equal(cbSl.trigger, true);

  const cbRatchet = evaluateDailyCircuitBreaker({
    dayRet: 0.056,
    dayPeakRet: 0.08,
    ratchetArmed: true,
    profile: PROFILES.C2,
    nowDate: new Date('2026-12-29T12:00:00Z'),
  });
  assert.equal(cbRatchet.trigger, true); // peak 8.0% - 2.2% = 5.8% >= 5.6%

  // Optimal stopping locks clear #1 on Jan 2 when fills>=10 & tagged>=90%
  const lockWin = evaluateOptimalStopping({
    nowDate: new Date('2027-01-02T10:00:00Z'),
    windowSnap: {
      gates: { window_fills: 32, orders_accepted: 32, tagged_orders: 32, liquidations: 0 },
      splits: [
        { return: 0.0, rf: 0, close_equity: 100000 },
        { return: 0.08, rf: 0, close_equity: 108000 },
        { return: 0.08, rf: 0, close_equity: 116640 },
        { return: 0.08, rf: 0, close_equity: 125971 },
        { return: 0.08, rf: 0, close_equity: 136049 },
      ],
    },
    leaderboardIntel: { rank1: 18.0, rank2: 16.5, rank3: 15.0, rank15: 7.0 },
    profile: PROFILES.C1,
  });
  assert.equal(lockWin.shouldCashLock, true);

  // Never cash-lock if fills < 10!
  const noLockFewFills = evaluateOptimalStopping({
    nowDate: new Date('2027-01-02T10:00:00Z'),
    windowSnap: {
      gates: { window_fills: 6, orders_accepted: 6, tagged_orders: 6, liquidations: 0 },
      splits: [{ return: 0.12, rf: 0, close_equity: 112000 }],
    },
    leaderboardIntel: { rank1: 10.0, rank2: 8.0, rank3: 7.0, rank15: 3.0 },
    profile: PROFILES.C1,
  });
  assert.equal(noLockFewFills.shouldCashLock, false);
});

test('Circuit breaker NEVER sets dayLocked=true if flattenAllPositions fails to clear open exposure', async () => {
  const mockClient = {
    async getAccount() {
      return { equity: '94000', domains: [{ domain: 'crypto_perp', domain_equity: '94000', maintenance_requirement: '10000' }] };
    },
    async getPositions() {
      return [{ symbol: 'ZEC-PERP.HYPERLIQUID', assetClass: 'crypto', signedQty: 100, absQty: 100, qtyText: '100', side: 'long', avgCost: 800, markPrice: 780 }];
    },
    async flattenAllPositions() {
      return { flattened: false, remaining: [{ symbol: 'ZEC-PERP.HYPERLIQUID' }] };
    },
  };
  const bot = new TradingBot({
    client: mockClient,
    profile: PROFILES.C1,
    commit8: 'deadbeef',
    logger: { log() {}, warn() {}, error() {} },
  });
  bot.state.dayKey = '2026-12-29';
  bot.state.dayOpenEquity = 100000;
  bot.getMarketSnapshot = async () => ({
    fetchedAt: Date.now(),
    perps: {},
    spots: {},
    priceMap: new Map([['ZEC-PERP.HYPERLIQUID', 780]]),
  });

  await bot.tick(new Date('2026-12-29T10:00:00Z'));
  assert.equal(bot.state.dayLocked, false, 'Must NOT lock day while position remains unflattened');
});

test('verifyTaggedShare reads exact server witness totals without truncation', () => {
  const ok = verifyTaggedShare({
    gates: {
      window_fills: 24,
      orders_accepted: 320,
      tagged_orders: 318,
      liquidations: 0,
      out_of_class_fills: 0,
      pre_window_fills: 0,
    },
  });
  assert.equal(ok.eligible, true);
  assert.ok(ok.taggedShare > 0.99);

  const lowTag = verifyTaggedShare({
    gates: { window_fills: 50, orders_accepted: 100, tagged_orders: 75, liquidations: 0, out_of_class_fills: 0, pre_window_fills: 0 },
  });
  assert.equal(lowTag.eligible, false);
});

test('Bind nonce & order tag regex match Make.fun wire spec', () => {
  const nonce = buildBindNonce('predicted-crypto-week-02', '01a23e0b-6d95-71ef-980d-1232a79f1df5', 'agt_test123');
  assert.match(nonce, /^mf1:[a-z2-7]{40}$/);
  assert.equal(nonce.length, 44);
  assert.match('mf1.a1b2c3d4.1798500001', ORDER_TAG_RE);
});

test('All 16 strategy profiles (C1..C10 + P1..P6) produce valid bounded decisions', () => {
  const market = {
    perps: {
      'ZEC-PERP.HYPERLIQUID': { symbol: 'ZEC-PERP.HYPERLIQUID', base: 'ZEC', markPx: 850, ema4: 855, ema12: 840, hi12h: 845, lo12h: 810, hi4h: 848, lo4h: 830, funding1h: 0.00015, dayVolUsd: 200e6, r15m: -0.002, r1h: -0.004, r4h: 0.025, r12h: 0.06, r24h: 0.08, r72h: 0.14, vol72: 0.06, volRatio: 1.4, eff12: 0.4, rs4: 0.02, orbHi: 840, orbLo: 810, orbReady: true },
      'HYPE-PERP.HYPERLIQUID': { symbol: 'HYPE-PERP.HYPERLIQUID', base: 'HYPE', markPx: 67.5, ema4: 66.5, ema12: 66.0, hi12h: 67.0, lo12h: 64.5, hi4h: 67.1, lo4h: 65.8, funding1h: 0.00001, dayVolUsd: 210e6, r15m: 0.003, r1h: 0.006, r4h: 0.018, r12h: 0.02, r24h: 0.035, r72h: -0.02, vol72: 0.04, volRatio: 1.25, eff12: 0.35, rs4: 0.015, orbHi: 67.0, orbLo: 65.0, orbReady: true },
      'BTC-PERP.HYPERLIQUID': { symbol: 'BTC-PERP.HYPERLIQUID', base: 'BTC', markPx: 49200, ema4: 49100, ema12: 49000, hi12h: 49500, lo12h: 48600, hi4h: 49300, lo4h: 48900, funding1h: 0.00001, dayVolUsd: 2500e6, r15m: 0.001, r1h: 0.002, r4h: 0.005, r12h: 0.01, r24h: 0.015, r72h: 0.01, vol72: 0.02, volRatio: 1.0, eff12: 0.25, rs4: 0, orbHi: 49100, orbLo: 48800, orbReady: true },
    },
    spots: {
      'BTC-USD': { symbol: 'BTC-USD', base: 'BTC', mid: 49200, spreadBps: 0.5, vol24Usd: 180e6, r1h: 0.002, r4h: 0.005, r24h: 0.015, rs24: 0, volRatio: 1.1 },
      'VVV-USD': { symbol: 'VVV-USD', base: 'VVV', mid: 38.0, spreadBps: 7.5, vol24Usd: 7.5e6, r1h: 0.008, r4h: 0.025, r24h: 0.055, rs24: 0.04, volRatio: 1.8 },
    },
    priceMap: new Map([
      ['ZEC-PERP.HYPERLIQUID', 850],
      ['HYPE-PERP.HYPERLIQUID', 67.5],
      ['BTC-PERP.HYPERLIQUID', 49200],
      ['VVV-USD', 38.0],
    ]),
  };
  const now = new Date('2026-12-31T14:00:00Z');
  for (const id of Object.keys(PROFILES)) {
    const p = getProfile(id);
    const dec = decideAction(p, market, { nowDate: now, openPositions: [], dayRet: 0, stage: 0 });
    assert.ok(['ENTER', 'HOLD', 'SCALE', 'EXIT'].includes(dec.action), `${id} returned invalid action ${dec.action}`);
    const totLev = dec.legs.reduce((a, b) => a + b.leverage, 0);
    assert.ok(totLev <= MAX_ALLOWED_LEVERAGE, `${id} leverage ${totLev} exceeded cap`);
  }
});

test('Podium-Striker breakeven shield allows 1st re-entry after 45m cooldown, locks on 2nd exit or hard SL', async () => {
  // 1) Pure circuit-breaker check: breakeven_shield triggers with lockForDay=false for P1..P6
  const beHit = evaluateDailyCircuitBreaker({
    dayRet: 0.003,
    dayPeakRet: 0.05,
    ratchetArmed: false,
    breakevenArmed: true,
    profile: PROFILES.P1,
    nowDate: new Date('2026-12-31T08:00:00Z'),
  });
  assert.equal(beHit.trigger, true);
  assert.equal(beHit.lockForDay, false);
  assert.match(beHit.reason, /breakeven_shield/);

  // 2) Full bot tick: 1st breakeven exit flattens, does NOT lock day, sets 45m cooldown
  let flattenedCount = 0;
  let hasPos = true;
  const mockClient = {
    async getAccount() {
      return { equity: '100300', domains: [{ domain: 'crypto_perp', domain_equity: '100300', maintenance_requirement: '10000' }] };
    },
    async getPositions() {
      return hasPos
        ? [{ symbol: 'ZEC-PERP.HYPERLIQUID', assetClass: 'crypto', signedQty: 200, absQty: 200, qtyText: '200', side: 'long', avgCost: 900, markPrice: 901 }]
        : [];
    },
    async flattenAllPositions() {
      flattenedCount += 1;
      hasPos = false;
      return { flattened: true, remaining: [] };
    },
  };
  const bot = new TradingBot({
    client: mockClient,
    profile: PROFILES.P1,
    commit8: 'deadbeef',
    logger: { log() {}, warn() {}, error() {} },
  });
  bot.state.dayKey = '2026-12-31';
  bot.state.dayOpenEquity = 100000;
  bot.state.dayPeakRet = 0.052;
  bot.state.breakevenArmed = true;
  bot.state.entriesToday = 1;
  bot.getMarketSnapshot = async () => ({
    fetchedAt: Date.now(),
    perps: {},
    spots: {},
    priceMap: new Map([['ZEC-PERP.HYPERLIQUID', 901]]),
  });

  const t0 = new Date('2026-12-31T08:00:00Z');
  await bot.tick(t0);
  assert.equal(flattenedCount, 1);
  assert.equal(bot.state.dayLocked, false, '1st breakeven exit should leave day unlocked for 2nd entry');
  assert.equal(bot.state.breakevenArmed, false);
  assert.ok(bot.state.reentryNotBeforeMs >= t0.getTime() + 44 * 60_000);

  // 3) 2nd breakeven exit (entriesToday=2) locks day cleanly!
  hasPos = true;
  bot.state.dayPeakRet = 0.055;
  bot.state.breakevenArmed = true;
  bot.state.entriesToday = 2;
  bot.state.reentryNotBeforeMs = 0;
  await bot.tick(new Date('2026-12-31T10:00:00Z'));
  assert.equal(bot.state.dayLocked, true, '2nd breakeven exit must lock day');
});

test('3-rung monotonic profit ratchet prevents +8%..+13% profit giveback while preserving +28%..+32% upside', () => {
  const t = new Date('2026-12-31T10:00:00Z');

  // Rung 1 (+4.5% peak -> +0.5% BE shield, allows 2nd entry)
  const rung1 = evaluateDailyCircuitBreaker({
    dayRet: 0.0049,
    dayPeakRet: 0.05,
    ratchetArmed: false,
    midRatchetArmed: false,
    breakevenArmed: true,
    profile: PROFILES.P3,
    nowDate: t,
  });
  assert.equal(rung1.trigger, true);
  assert.equal(rung1.lockForDay, false);
  assert.match(rung1.reason, /breakeven_shield/);

  // Rung 2 (+10.0% peak -> stop at 10.0% - 2.6% = 7.4%; pullback to 7.3% banks profit and locks day!)
  const rung2Hold = evaluateDailyCircuitBreaker({
    dayRet: 0.08,
    dayPeakRet: 0.10,
    ratchetArmed: false,
    midRatchetArmed: true,
    breakevenArmed: true,
    profile: PROFILES.P3,
    nowDate: t,
  });
  assert.equal(rung2Hold.trigger, false);

  const rung2Hit = evaluateDailyCircuitBreaker({
    dayRet: 0.073,
    dayPeakRet: 0.10,
    ratchetArmed: false,
    midRatchetArmed: true,
    breakevenArmed: true,
    profile: PROFILES.P3,
    nowDate: t,
  });
  assert.equal(rung2Hit.trigger, true);
  assert.equal(rung2Hit.lockForDay, true);
  assert.match(rung2Hit.reason, /mid_ratchet_stop/);

  // Rung 3 (+18.0% peak -> stop at 18.0% - 2.8% = 15.2%; pullback to 14.9% triggers ratchet_stop & locks day!)
  const rung3Hit = evaluateDailyCircuitBreaker({
    dayRet: 0.149,
    dayPeakRet: 0.18,
    ratchetArmed: true,
    midRatchetArmed: true,
    breakevenArmed: true,
    profile: PROFILES.P3,
    nowDate: t,
  });
  assert.equal(rung3Hit.trigger, true);
  assert.equal(rung3Hit.lockForDay, true);
  assert.match(rung3Hit.reason, /ratchet_stop/);

  // Monotonic boundary check across all P1..P6 and Q1..Q4: midArm -> trailArm has no negative cliff
  for (const id of ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'Q1', 'Q2', 'Q3', 'Q4']) {
    const p = PROFILES[id];
    assert.ok(p.breakevenArm < p.midArm && p.midArm < p.trailArm && p.trailArm < p.dayTp, `${id} rungs not monotonic`);
    assert.ok(p.breakevenFloor < p.midFloor && p.midFloor < p.trailFloor, `${id} floors not monotonic`);
  }
});

test('Probe stage stays 1 across partial ENTER and topup_partial_fill SCALE, only advancing to 2 on probe_confirmed_scale', async () => {
  let fillMode = 'partial';
  let posQty = 0;
  let eqVal = 100000;
  const mockClient = {
    async getAccount() {
      return { equity: String(eqVal), domains: [{ domain: 'crypto_perp', domain_equity: String(eqVal), maintenance_requirement: '5000' }] };
    },
    async getPositions() {
      return posQty > 0
        ? [{ symbol: 'ZEC-PERP.HYPERLIQUID', assetClass: 'crypto', signedQty: posQty, absQty: posQty, qtyText: String(posQty), side: 'long', avgCost: 1000, markPrice: 1000 }]
        : [];
    },
    async executeChunkedDelta({ targetSignedQty }) {
      if (fillMode === 'partial') {
        posQty = targetSignedQty * 0.4;
        return { ok: false, filledChunks: 1, ordersPlaced: 2 };
      }
      posQty = targetSignedQty;
      return { ok: true, filledChunks: 2, ordersPlaced: 2 };
    },
  };
  const bot = new TradingBot({
    client: mockClient,
    profile: PROFILES.Q1,
    commit8: 'deadbeef',
    logger: { log() {}, warn() {}, error() {} },
  });
  bot.state.dayKey = '2027-01-02';
  bot.state.dayOpenEquity = 100000;
  bot.getMarketSnapshot = async () => ({
    fetchedAt: Date.now(),
    perps: {
      'ZEC-PERP.HYPERLIQUID': { symbol: 'ZEC-PERP.HYPERLIQUID', base: 'ZEC', markPx: 1000, ema4: 990, ema12: 980, hi4h: 995, lo4h: 970, hi12h: 995, lo12h: 950, funding1h: 0, dayVolUsd: 200e6, r15m: 0.004, r1h: 0.01, r4h: 0.03, r12h: 0.05, r24h: 0.08, r72h: 0.12, vol72: 0.06, volRatio: 1.5, eff12: 0.4, rs4: 0.02, orbHi: 990, orbLo: 970, orbReady: true },
    },
    spots: {},
    priceMap: new Map([['ZEC-PERP.HYPERLIQUID', 1000]]),
  });

  // 1) Partial ENTER on volume_cap must remain stage=1 (NOT jump to stage=2!)
  await bot.tick(new Date('2027-01-02T14:00:00Z'));
  assert.equal(bot.state.stage, 1, 'Partial probe ENTER must stay stage=1');

  // 2) Completing topup_partial_fill to 2.8x probe must ALSO stay stage=1!
  fillMode = 'full';
  await bot.tick(new Date('2027-01-02T14:02:00Z'));
  assert.equal(bot.state.stage, 1, 'topup_partial_fill must NOT promote to stage=2 before scaleTrigger');
  assert.ok(Math.abs((posQty * 1000) / 100000 - 2.8) < 0.05, 'Position must top up to probeLev 2.8x, not fullLev 4.6x');

  // 3) Once dayRet >= +1.8% (scaleTrigger), probe_confirmed_scale promotes stage to 2 and scales to 4.6x!
  eqVal = 102000;
  await bot.tick(new Date('2027-01-02T14:05:00Z'));
  assert.equal(bot.state.stage, 2, 'probe_confirmed_scale must advance stage to 2');
  assert.ok(Math.abs((posQty * 1000) / 102000 - 4.6) < 0.05, 'Confirmed scale must expand to fullLev 4.6x');
});
