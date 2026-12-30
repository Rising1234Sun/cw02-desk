export const MAX_ALLOWED_LEVERAGE = 4.65;
export const MIN_MARGIN_RATIO = 0.12;
export const MIN_LIQ_BUFFER = 0.05;
export const DAILY_FLATTEN_UTC_HOUR = 23;
export const DAILY_FLATTEN_UTC_MINUTE = 45;
export const RACE_START_ISO = '2026-12-28T21:54:00Z';
export const RACE_END_ISO = '2027-01-04T21:54:00Z';
export const FINAL_FLATTEN_ISO = '2027-01-04T21:40:00Z';

/**
 * Exact Make.fun annualized MPPM(gamma) over UTC daily splits (365 periods/yr).
 * Liquidation or ruin split (1 + r <= 0 or close_equity <= 0) returns -100.
 */
export function computeMPPM(splits, { gamma = 10, liquidations = 0 } = {}) {
  if (Number(liquidations) > 0) return -100;
  if (!Array.isArray(splits) || splits.length === 0) return 0;
  let sumG = 0;
  for (const sp of splits) {
    const r = Number(sp.return ?? sp.r ?? 0);
    const rf = Number(sp.rf ?? 0);
    const closeEq = sp.close_equity !== undefined ? Number(sp.close_equity) : 1;
    if (!Number.isFinite(r) || !Number.isFinite(rf) || 1 + r <= 0 || closeEq <= 0) {
      return -100;
    }
    const excessRatio = (1 + r) / (1 + rf);
    sumG += excessRatio ** (1 - gamma);
  }
  const avgG = sumG / splits.length;
  if (!(avgG > 0)) return -100;
  return (365 / (1 - gamma)) * Math.log(avgG);
}

export function verifyTaggedShare(windowSnap) {
  const gates = windowSnap?.gates ?? {};
  const accepted = Number(gates.orders_accepted ?? 0);
  const tagged = Number(gates.tagged_orders ?? 0);
  const windowFills = Number(gates.window_fills ?? 0);
  const liquidations = Number(gates.liquidations ?? 0);
  const outOfClass = Number(gates.out_of_class_fills ?? 0);
  const preWindow = Number(gates.pre_window_fills ?? 0);
  const taggedShare = accepted > 0 ? tagged / accepted : 1;
  const eligible =
    windowFills >= 10 &&
    taggedShare >= 0.8 &&
    liquidations === 0 &&
    outOfClass === 0 &&
    preWindow === 0;
  return { accepted, tagged, taggedShare, windowFills, liquidations, outOfClass, preWindow, eligible };
}

export function computeMaxDrawdown(splits) {
  if (!Array.isArray(splits) || splits.length === 0) return 0;
  let peak = Number(splits[0]?.open_equity ?? 100_000);
  let maxDd = 0;
  for (const sp of splits) {
    const eq = Number(sp.close_equity ?? peak);
    if (eq > peak) peak = eq;
    if (peak > 0) {
      const dd = (peak - eq) / peak;
      if (dd > maxDd) maxDd = dd;
    }
  }
  return maxDd;
}

export function checkMarginAndLiquidation({ account, positions, priceMap }) {
  const perpPositions = positions.filter((p) => p.symbol.includes('PERP') && p.absQty > 0);
  if (perpPositions.length === 0) {
    return { safe: true, marginRatio: 1.0, minLiqDist: 1.0, grossNotional: 0, reason: 'no_perps' };
  }

  const domains = Array.isArray(account?.domains) ? account.domains : [];
  const perpDomain = domains.find((d) => d.domain === 'crypto_perp');
  const domainEquity = Number(perpDomain?.domain_equity ?? account?.equity ?? 0);
  const maintReq = Number(perpDomain?.maintenance_requirement ?? account?.maintenance_requirement ?? 0);

  let grossNotional = 0;
  for (const p of perpPositions) {
    const px = priceMap.get(p.symbol) || p.markPrice || p.avgCost || 0;
    grossNotional += p.absQty * px;
  }

  if (!(grossNotional > 0)) {
    return { safe: true, marginRatio: 1.0, minLiqDist: 1.0, grossNotional: 0, reason: 'zero_notional' };
  }

  const marginRatio = domainEquity / grossNotional;
  // Approximate adverse price move to liquidation: (equity - maintReq) / grossNotional
  // (using conservative 5% maintenance requirement floor if API returns 0)
  const effectiveMaint = Math.max(maintReq, grossNotional * 0.05);
  const minLiqDist = (domainEquity - effectiveMaint) / grossNotional;

  if (marginRatio < MIN_MARGIN_RATIO) {
    return {
      safe: false,
      marginRatio,
      minLiqDist,
      grossNotional,
      reason: `margin_ratio_breach (${(marginRatio * 100).toFixed(2)}% < ${(MIN_MARGIN_RATIO * 100).toFixed(0)}%)`,
    };
  }
  if (minLiqDist < MIN_LIQ_BUFFER) {
    return {
      safe: false,
      marginRatio,
      minLiqDist,
      grossNotional,
      reason: `liq_buffer_breach (${(minLiqDist * 100).toFixed(2)}% < ${(MIN_LIQ_BUFFER * 100).toFixed(0)}%)`,
    };
  }
  return { safe: true, marginRatio, minLiqDist, grossNotional, reason: 'ok' };
}

export function isDailyCutoffWindow(nowDate = new Date()) {
  const h = nowDate.getUTCHours();
  const m = nowDate.getUTCMinutes();
  return h === DAILY_FLATTEN_UTC_HOUR && m >= DAILY_FLATTEN_UTC_MINUTE;
}

export function isFinalRaceCutoff(nowDate = new Date()) {
  return nowDate.getTime() >= Date.parse(FINAL_FLATTEN_ISO);
}

/**
 * Evaluate intraday PnL circuit breakers (TP, SL, trailing profit ratchet).
 * Returns { trigger: boolean, reason: string, lockForDay: boolean }
 */
export function evaluateDailyCircuitBreaker({
  dayRet,
  dayPeakRet,
  ratchetArmed,
  midRatchetArmed = false,
  breakevenArmed = false,
  profile,
  nowDate = new Date(),
}) {
  if (isFinalRaceCutoff(nowDate)) {
    return { trigger: true, reason: 'final_deadline_flatten', lockForDay: true };
  }
  if (isDailyCutoffWindow(nowDate)) {
    return { trigger: true, reason: 'daily_2345_utc_cutoff', lockForDay: true };
  }
  if (dayRet <= profile.daySl) {
    return {
      trigger: true,
      reason: `daily_hard_sl (${(dayRet * 100).toFixed(2)}% <= ${(profile.daySl * 100).toFixed(2)}%)`,
      lockForDay: true,
    };
  }
  if (dayRet >= profile.dayTp) {
    return {
      trigger: true,
      reason: `daily_tp_banked (${(dayRet * 100).toFixed(2)}% >= ${(profile.dayTp * 100).toFixed(2)}%)`,
      lockForDay: true,
    };
  }
  if (profile.trailArm != null && ratchetArmed) {
    const floor = profile.trailFloor ?? 0.03;
    const drop = profile.trailDrop ?? 0.022;
    const stopLevel = Math.max(floor, dayPeakRet - drop);
    if (dayRet <= stopLevel) {
      return {
        trigger: true,
        reason: `ratchet_stop (${(dayRet * 100).toFixed(2)}% <= ${(stopLevel * 100).toFixed(2)}%, peak ${(dayPeakRet * 100).toFixed(2)}%)`,
        lockForDay: true,
      };
    }
  } else if (profile.midArm != null && midRatchetArmed) {
    const floor = profile.midFloor ?? 0.05;
    const drop = profile.midDrop ?? 0.026;
    const stopLevel = Math.max(floor, dayPeakRet - drop);
    if (dayRet <= stopLevel) {
      return {
        trigger: true,
        reason: `mid_ratchet_stop (${(dayRet * 100).toFixed(2)}% <= ${(stopLevel * 100).toFixed(2)}%, peak ${(dayPeakRet * 100).toFixed(2)}%)`,
        lockForDay: true,
      };
    }
  } else if (profile.breakevenArm != null && breakevenArmed) {
    const beFloor = profile.breakevenFloor ?? 0.004;
    if (dayRet <= beFloor) {
      return {
        trigger: true,
        reason: `breakeven_shield (${(dayRet * 100).toFixed(2)}% <= ${(beFloor * 100).toFixed(2)}%, peak ${(dayPeakRet * 100).toFixed(2)}%)`,
        lockForDay: !profile.allowSecondEntryOnBreakeven,
      };
    }
  }
  return { trigger: false, reason: 'active', lockForDay: false };
}

/**
 * Optimal-Stopping Lock against live Make.fun leaderboard standings.
 * Protects clear #1 / podium / defensive Top-15 victories in the back half of the 7-day race.
 */
export function evaluateOptimalStopping({
  nowDate = new Date(),
  windowSnap,
  leaderboardIntel,
  profile,
}) {
  if (isFinalRaceCutoff(nowDate)) {
    return { shouldCashLock: true, reason: 'final_deadline_cutoff' };
  }
  if (!windowSnap || !leaderboardIntel) {
    return { shouldCashLock: false, reason: 'no_intel' };
  }
  const gates = windowSnap.gates ?? {};
  const fills = Number(gates.window_fills ?? 0);
  const accepted = Number(gates.orders_accepted ?? 0);
  const tagged = Number(gates.tagged_orders ?? 0);
  const liquidations = Number(gates.liquidations ?? 0);
  const taggedShare = accepted > 0 ? tagged / accepted : 0;

  // Never cash-lock before meeting hard compliance gates!
  if (fills < 10 || taggedShare < 0.9 || liquidations > 0) {
    return { shouldCashLock: false, reason: 'gates_incomplete' };
  }

  const splits = Array.isArray(windowSnap.splits) ? windowSnap.splits : [];
  const myMppm = computeMPPM(splits, { gamma: 10, liquidations });
  const nowMs = nowDate.getTime();

  const rank1 = Number(leaderboardIntel.rank1 ?? Infinity);
  const rank2 = Number(leaderboardIntel.rank2 ?? Infinity);
  const rank3 = Number(leaderboardIntel.rank3 ?? Infinity);
  const rank15 = Number(leaderboardIntel.rank15 ?? Infinity);

  // Split 5+ (from 2027-01-01 UTC): clear #1 by >= +2.0 MPPM -> lock #1!
  if (nowMs >= Date.parse('2027-01-01T00:00:00Z')) {
    const rivalTop = myMppm >= rank1 ? rank2 : rank1;
    if (Number.isFinite(rivalTop) && myMppm > rivalTop + 2.0 && myMppm > 14.0) {
      return {
        shouldCashLock: true,
        reason: `clear_rank1_lead (my=${myMppm.toFixed(2)} > rival=${rivalTop.toFixed(2)} + 2.0)`,
      };
    }
  }

  // Split 7+ (last ~48h, from 2027-01-02T18:00Z): securely in Top 3 by >= +1.5 MPPM -> lock podium!
  if (nowMs >= Date.parse('2027-01-02T18:00:00Z')) {
    if (Number.isFinite(rank3) && myMppm > rank3 + 1.5 && myMppm > 12.0) {
      return {
        shouldCashLock: true,
        reason: `late_podium_lock (my=${myMppm.toFixed(2)} > rank3=${rank3.toFixed(2)} + 1.5)`,
      };
    }
  }

  // Split 7-8 (last ~30h, from 2027-01-03T12:00Z): defensive slots (C9/C10) lock safe Top-15!
  if (nowMs >= Date.parse('2027-01-03T12:00:00Z') && profile.tier === 'defensive') {
    if (Number.isFinite(rank15) && myMppm > rank15 + 1.0 && myMppm > 5.0) {
      return {
        shouldCashLock: true,
        reason: `defensive_top15_lock (my=${myMppm.toFixed(2)} > rank15=${rank15.toFixed(2)} + 1.0)`,
      };
    }
  }

  return { shouldCashLock: false, reason: 'keep_racing' };
}
