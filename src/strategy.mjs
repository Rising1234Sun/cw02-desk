import { MAX_ALLOWED_LEVERAGE } from './risk.mjs';

export const PROFILES = {
  C1: {
    id: 'C1',
    tier: 'core_trend',
    assetMode: 'perp',
    mode: 'vol_mom_direct',
    probeLev: 4.3,
    fullLev: 4.3,
    scaleTrigger: null,
    dayTp: 0.075,
    daySl: -0.05,
    entryStartUtc: 0,
    entryEndUtc: 21,
    minDayVolUsd: 18_000_000,
    minR24: 0.015,
  },
  C2: {
    id: 'C2',
    tier: 'core_trend',
    assetMode: 'perp',
    mode: 'vol_mom_ratchet',
    probeLev: 2.6,
    fullLev: 4.55,
    scaleTrigger: 0.022,
    dayTp: 0.12,
    daySl: -0.055,
    trailArm: 0.06,
    trailDrop: 0.022,
    trailFloor: 0.035,
    entryStartUtc: 0,
    entryEndUtc: 21,
    minDayVolUsd: 18_000_000,
    minR24: 0.015,
  },
  C3: {
    id: 'C3',
    tier: 'core_trend',
    assetMode: 'perp',
    mode: 'pullback_in_trend',
    probeLev: 2.6,
    fullLev: 4.4,
    scaleTrigger: 0.025,
    dayTp: 0.08,
    daySl: -0.045,
    entryStartUtc: 0,
    entryEndUtc: 21,
    minDayVolUsd: 18_000_000,
  },
  C4: {
    id: 'C4',
    tier: 'core_trend',
    assetMode: 'perp',
    mode: 'eu_us_orb',
    probeLev: 2.8,
    fullLev: 4.5,
    scaleTrigger: 0.02,
    dayTp: 0.09,
    daySl: -0.05,
    entryStartUtc: 4,
    entryEndUtc: 15,
    minDayVolUsd: 18_000_000,
  },
  C5: {
    id: 'C5',
    tier: 'vol_king',
    assetMode: 'perp',
    mode: 'vol_king_long',
    probeLev: 4.3,
    fullLev: 4.3,
    scaleTrigger: null,
    dayTp: 0.085,
    daySl: -0.05,
    entryStartUtc: 0,
    entryEndUtc: 21,
    minDayVolUsd: 18_000_000,
  },
  C6: {
    id: 'C6',
    tier: 'vol_king',
    assetMode: 'perp',
    mode: 'vol_king_short',
    probeLev: 4.3,
    fullLev: 4.3,
    scaleTrigger: null,
    dayTp: 0.085,
    daySl: -0.05,
    entryStartUtc: 0,
    entryEndUtc: 21,
    minDayVolUsd: 18_000_000,
  },
  C7: {
    id: 'C7',
    tier: 'relative_value',
    assetMode: 'perp',
    mode: 'pairs_reversion',
    probeLev: 4.2,
    fullLev: 4.2,
    scaleTrigger: null,
    dayTp: 0.08,
    daySl: -0.042,
    entryStartUtc: 0,
    entryEndUtc: 21,
    minDayVolUsd: 18_000_000,
    minSpread12h: 0.022,
  },
  C8: {
    id: 'C8',
    tier: 'tight_fade',
    assetMode: 'perp',
    mode: 'tight_overextension_fade',
    probeLev: 3.8,
    fullLev: 3.8,
    scaleTrigger: null,
    dayTp: 0.068,
    daySl: -0.035,
    entryStartUtc: 0,
    entryEndUtc: 21,
    minDayVolUsd: 18_000_000,
  },
  C9: {
    id: 'C9',
    tier: 'defensive',
    assetMode: 'spot',
    mode: 'spot_leader_rotation',
    probeLev: 0.96,
    fullLev: 0.96,
    scaleTrigger: null,
    dayTp: 0.075,
    daySl: -0.035,
    spotTrailDrop: 0.024,
    spotTrailArm: 0.02,
    maxSpreadBps: 35,
    minSpotVol24Usd: 350_000,
    entryStartUtc: 0,
    entryEndUtc: 21,
  },
  C10: {
    id: 'C10',
    tier: 'defensive',
    assetMode: 'perp',
    mode: 'defensive_low_lev',
    probeLev: 2.5,
    fullLev: 2.5,
    scaleTrigger: null,
    dayTp: 0.045,
    daySl: -0.025,
    entryStartUtc: 0,
    entryEndUtc: 21,
    minDayVolUsd: 18_000_000,
  },
  P1: {
    id: 'P1',
    tier: 'podium_striker',
    assetMode: 'perp',
    mode: 'vol_king_surge_long',
    probeLev: 2.8,
    fullLev: 4.6,
    scaleTrigger: 0.022,
    dayTp: 0.32,
    daySl: -0.045,
    breakevenArm: 0.045,
    breakevenFloor: 0.005,
    allowSecondEntryOnBreakeven: true,
    midArm: 0.08,
    midDrop: 0.026,
    midFloor: 0.052,
    trailArm: 0.135,
    trailDrop: 0.03,
    trailFloor: 0.105,
    entryStartUtc: 0,
    entryEndUtc: 20,
    minDayVolUsd: 25_000_000,
  },
  P2: {
    id: 'P2',
    tier: 'podium_striker',
    assetMode: 'perp',
    mode: 'vol_king_crash_short',
    probeLev: 2.8,
    fullLev: 4.6,
    scaleTrigger: 0.022,
    dayTp: 0.32,
    daySl: -0.042,
    breakevenArm: 0.045,
    breakevenFloor: 0.005,
    allowSecondEntryOnBreakeven: true,
    midArm: 0.08,
    midDrop: 0.026,
    midFloor: 0.052,
    trailArm: 0.135,
    trailDrop: 0.03,
    trailFloor: 0.105,
    entryStartUtc: 0,
    entryEndUtc: 20,
    minDayVolUsd: 25_000_000,
  },
  P3: {
    id: 'P3',
    tier: 'podium_striker',
    assetMode: 'perp',
    mode: 'eu_us_orb',
    probeLev: 2.8,
    fullLev: 4.6,
    scaleTrigger: 0.02,
    dayTp: 0.30,
    daySl: -0.045,
    breakevenArm: 0.045,
    breakevenFloor: 0.005,
    allowSecondEntryOnBreakeven: true,
    midArm: 0.08,
    midDrop: 0.026,
    midFloor: 0.052,
    trailArm: 0.13,
    trailDrop: 0.028,
    trailFloor: 0.105,
    entryStartUtc: 4,
    entryEndUtc: 16,
    minDayVolUsd: 20_000_000,
  },
  P4: {
    id: 'P4',
    tier: 'podium_striker',
    assetMode: 'perp',
    mode: 'range12h_breakout',
    probeLev: 2.8,
    fullLev: 4.6,
    scaleTrigger: 0.022,
    dayTp: 0.30,
    daySl: -0.045,
    breakevenArm: 0.045,
    breakevenFloor: 0.005,
    allowSecondEntryOnBreakeven: true,
    midArm: 0.08,
    midDrop: 0.026,
    midFloor: 0.052,
    trailArm: 0.13,
    trailDrop: 0.03,
    trailFloor: 0.105,
    entryStartUtc: 0,
    entryEndUtc: 15,
    minDayVolUsd: 20_000_000,
  },
  P5: {
    id: 'P5',
    tier: 'podium_striker',
    assetMode: 'perp',
    mode: 'us_session_impulse',
    probeLev: 2.8,
    fullLev: 4.6,
    scaleTrigger: 0.02,
    dayTp: 0.30,
    daySl: -0.045,
    breakevenArm: 0.042,
    breakevenFloor: 0.005,
    allowSecondEntryOnBreakeven: true,
    midArm: 0.08,
    midDrop: 0.026,
    midFloor: 0.052,
    trailArm: 0.13,
    trailDrop: 0.028,
    trailFloor: 0.105,
    entryStartUtc: 13,
    entryEndUtc: 20,
    minDayVolUsd: 20_000_000,
  },
  P6: {
    id: 'P6',
    tier: 'podium_striker',
    assetMode: 'perp',
    mode: 'laggard_expansion',
    probeLev: 2.8,
    fullLev: 4.55,
    scaleTrigger: 0.022,
    dayTp: 0.28,
    daySl: -0.042,
    breakevenArm: 0.042,
    breakevenFloor: 0.005,
    allowSecondEntryOnBreakeven: true,
    midArm: 0.075,
    midDrop: 0.025,
    midFloor: 0.05,
    trailArm: 0.12,
    trailDrop: 0.026,
    trailFloor: 0.095,
    entryStartUtc: 0,
    entryEndUtc: 20,
    minDayVolUsd: 25_000_000,
  },
  Q1: {
    id: 'Q1',
    tier: 'podium_striker',
    assetMode: 'perp',
    mode: 'sprint_vol_long',
    probeLev: 2.8,
    fullLev: 4.6,
    scaleTrigger: 0.018,
    dayTp: 0.35,
    daySl: -0.045,
    breakevenArm: 0.04,
    breakevenFloor: 0.005,
    allowSecondEntryOnBreakeven: true,
    midArm: 0.085,
    midDrop: 0.028,
    midFloor: 0.055,
    trailArm: 0.14,
    trailDrop: 0.03,
    trailFloor: 0.11,
    entryStartUtc: 0,
    entryEndUtc: 21,
    minDayVolUsd: 20_000_000,
  },
  Q2: {
    id: 'Q2',
    tier: 'podium_striker',
    assetMode: 'perp',
    mode: 'sprint_vol_short',
    probeLev: 2.8,
    fullLev: 4.6,
    scaleTrigger: 0.018,
    dayTp: 0.35,
    daySl: -0.042,
    breakevenArm: 0.04,
    breakevenFloor: 0.005,
    allowSecondEntryOnBreakeven: true,
    midArm: 0.085,
    midDrop: 0.028,
    midFloor: 0.055,
    trailArm: 0.14,
    trailDrop: 0.03,
    trailFloor: 0.11,
    entryStartUtc: 0,
    entryEndUtc: 21,
    minDayVolUsd: 20_000_000,
  },
  Q3: {
    id: 'Q3',
    tier: 'podium_striker',
    assetMode: 'perp',
    mode: 'sprint_mom_leader',
    probeLev: 2.8,
    fullLev: 4.6,
    scaleTrigger: 0.018,
    dayTp: 0.32,
    daySl: -0.045,
    breakevenArm: 0.04,
    breakevenFloor: 0.005,
    allowSecondEntryOnBreakeven: true,
    midArm: 0.085,
    midDrop: 0.028,
    midFloor: 0.055,
    trailArm: 0.14,
    trailDrop: 0.03,
    trailFloor: 0.11,
    entryStartUtc: 0,
    entryEndUtc: 21,
    minDayVolUsd: 20_000_000,
  },
  Q4: {
    id: 'Q4',
    tier: 'podium_striker',
    assetMode: 'perp',
    mode: 'sprint_rs_breakout',
    probeLev: 2.8,
    fullLev: 4.55,
    scaleTrigger: 0.018,
    dayTp: 0.32,
    daySl: -0.042,
    breakevenArm: 0.04,
    breakevenFloor: 0.005,
    allowSecondEntryOnBreakeven: true,
    midArm: 0.085,
    midDrop: 0.028,
    midFloor: 0.055,
    trailArm: 0.14,
    trailDrop: 0.03,
    trailFloor: 0.11,
    entryStartUtc: 0,
    entryEndUtc: 21,
    minDayVolUsd: 20_000_000,
  },
};

export function getProfile(profileId) {
  const id = String(profileId || 'C1').toUpperCase();
  const p = PROFILES[id];
  if (!p) {
    throw new Error(`Unknown BOT_PROFILE=${id}. Valid: ${Object.keys(PROFILES).join(', ')}`);
  }
  if (p.fullLev > MAX_ALLOWED_LEVERAGE || p.probeLev > MAX_ALLOWED_LEVERAGE) {
    throw new Error(`Profile ${id} exceeds MAX_ALLOWED_LEVERAGE=${MAX_ALLOWED_LEVERAGE}`);
  }
  return p;
}

function getLiquidPerps(market, minDayVolUsd = 5_000_000, blockedSymbols = new Set()) {
  const all = Object.values(market.perps ?? {}).filter((p) => p.markPx > 0 && !blockedSymbols.has(p.symbol));
  const liquid = all.filter((p) => p.dayVolUsd >= minDayVolUsd);
  return liquid.length >= 2 ? liquid : all;
}

/**
 * Pure deterministic entry/scale/exit decision for a profile given current market & open state.
 */
export function decideAction(profile, market, ctx) {
  const {
    nowDate = new Date(),
    openPositions = [],
    dayRet = 0,
    stage = 0,
    spotPeakPrice = 0,
    blockedSymbols = new Set(),
  } = ctx;
  const hr = nowDate.getUTCHours();

  // 1) If already holding open position(s): check scale-in (probe -> full) or spot trailing stop
  if (openPositions.length > 0) {
    if (profile.assetMode === 'spot') {
      const pos = openPositions[0];
      const sp = market.spots?.[pos.symbol];
      if (!sp) return { action: 'HOLD', legs: [], reason: 'spot_no_quote' };
      const entryPx = pos.avgCost > 0 ? pos.avgCost : sp.mid;
      const peak = Math.max(spotPeakPrice || entryPx, sp.mid);
      const gainFromEntry = (peak - entryPx) / entryPx;
      const ddFromPeak = (sp.mid - peak) / peak;
      // Wide trailing stop (>= 2.4%) protects strong leaders from premature whipsaw
      if (gainFromEntry >= profile.spotTrailArm && ddFromPeak <= -profile.spotTrailDrop) {
        return {
          action: 'EXIT',
          legs: [],
          reason: `spot_wide_trail (dd=${(ddFromPeak * 100).toFixed(2)}% from peak)`,
        };
      }
      // Broad BTC crash protection on spot
      const btcSpot = market.spots?.['BTC-USD'];
      if (btcSpot && btcSpot.r4h <= -0.03 && sp.r1h <= -0.015) {
        return { action: 'EXIT', legs: [], reason: 'spot_btc_crash_exit' };
      }
      // Resume partial spot entry top-up across 1-minute volume_cap windows
      const equity = Number(ctx.equity ?? 0);
      if (equity > 0 && dayRet > -0.015 && dayRet < profile.dayTp * 0.65 && !blockedSymbols.has(pos.symbol)) {
        const curLev = (pos.absQty * sp.mid) / equity;
        if (curLev > 0 && curLev < profile.fullLev * 0.82) {
          return {
            action: 'SCALE',
            legs: [{ symbol: pos.symbol, side: 1, leverage: profile.fullLev }],
            reason: `spot_topup_partial (cur=${curLev.toFixed(2)}x < target=${profile.fullLev.toFixed(2)}x)`,
          };
        }
      }
      return { action: 'HOLD', legs: [], reason: 'spot_hold_leader' };
    }

    // Perp probe -> full scale-in when confirmed in profit
    if (
      stage === 1 &&
      profile.scaleTrigger != null &&
      profile.fullLev > profile.probeLev + 0.15 &&
      openPositions.length === 1 &&
      dayRet >= profile.scaleTrigger
    ) {
      const pos = openPositions[0];
      const side = pos.signedQty > 0 ? 1 : -1;
      return {
        action: 'SCALE',
        legs: [{ symbol: pos.symbol, side, leverage: profile.fullLev }],
        reason: `probe_confirmed_scale (dayRet=${(dayRet * 100).toFixed(2)}% >= ${(profile.scaleTrigger * 100).toFixed(2)}%)`,
      };
    }

    // Resume partial entry top-up across 1-minute volume_cap windows if filled < 82% of target leverage
    const equity = Number(ctx.equity ?? 0);
    if (equity > 0 && openPositions.length === 1 && dayRet > -0.015 && dayRet < profile.dayTp * 0.65) {
      const pos = openPositions[0];
      const refPx = market.priceMap?.get(pos.symbol) || pos.markPrice || pos.avgCost || 0;
      const curLev = refPx > 0 ? (pos.absQty * refPx) / equity : 0;
      const desiredLev = stage === 1 && profile.scaleTrigger != null ? profile.probeLev : profile.fullLev;
      if (curLev > 0 && curLev < desiredLev * 0.82 && !blockedSymbols.has(pos.symbol)) {
        return {
          action: 'SCALE',
          legs: [{ symbol: pos.symbol, side: pos.signedQty > 0 ? 1 : -1, leverage: desiredLev }],
          reason: `topup_partial_fill (cur=${curLev.toFixed(2)}x < target=${desiredLev.toFixed(2)}x)`,
        };
      }
    }

    return { action: 'HOLD', legs: [], reason: 'hold_open_perp' };
  }

  // 2) Flat -> check entry time window
  if (hr < profile.entryStartUtc || hr > profile.entryEndUtc) {
    return { action: 'HOLD', legs: [], reason: `outside_entry_window (utc=${hr}h)` };
  }

  // 3) Spot leader rotation (C9)
  if (profile.assetMode === 'spot') {
    const btc = market.spots?.['BTC-USD'];
    if (btc && btc.r4h < -0.018) {
      return { action: 'HOLD', legs: [], reason: `spot_btc_downtrend (${(btc.r4h * 100).toFixed(2)}%)` };
    }
    const candidates = Object.values(market.spots ?? {})
      .filter(
        (s) =>
          s.mid > 0 &&
          !blockedSymbols.has(s.symbol) &&
          s.spreadBps <= profile.maxSpreadBps &&
          s.vol24Usd >= profile.minSpotVol24Usd &&
          s.r1h > 0.0015 &&
          s.r4h > 0.01 &&
          s.r24h > 0.02 &&
          s.rs24 > 0.008,
      )
      .map((s) => ({
        s,
        score: (s.r4h * 2.0 + s.r24h + s.rs24) * Math.log10(Math.max(s.vol24Usd, 10_000)) * Math.min(2.5, Math.max(0.8, s.volRatio)),
      }))
      .sort((a, b) => b.score - a.score);

    if (candidates.length === 0) {
      return { action: 'HOLD', legs: [], reason: 'spot_no_breakout_leader' };
    }
    const top = candidates[0].s;
    return {
      action: 'ENTER',
      legs: [{ symbol: top.symbol, side: 1, leverage: profile.fullLev }],
      reason: `spot_leader ${top.symbol} (r4h=${(top.r4h * 100).toFixed(1)}% r24h=${(top.r24h * 100).toFixed(1)}% rs=${(top.rs24 * 100).toFixed(1)}% spr=${top.spreadBps.toFixed(1)}bp)`,
    };
  }

  // 4) Perpetual strategies (C1..C8, C10)
  const liquid = getLiquidPerps(market, profile.minDayVolUsd, blockedSymbols);
  if (liquid.length === 0) {
    return { action: 'HOLD', legs: [], reason: 'no_liquid_perps' };
  }

  if (profile.mode === 'vol_mom_direct' || profile.mode === 'vol_mom_ratchet') {
    const scored = [];
    for (const p of liquid) {
      const aligned = p.r24h * p.r4h > 0;
      const notBlowoff = Math.abs(p.r1h) < 0.025;
      if (aligned && Math.abs(p.r24h) >= (profile.minR24 ?? 0.015) && notBlowoff) {
        const side = p.r24h > 0 ? 1 : -1;
        const score = p.vol72 * (Math.abs(p.r24h) + 0.5 * Math.abs(p.r4h));
        scored.push({ score, p, side });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    if (scored.length === 0) {
      return { action: 'HOLD', legs: [], reason: 'no_aligned_vol_trend' };
    }
    const best = scored[0];
    return {
      action: 'ENTER',
      legs: [{ symbol: best.p.symbol, side: best.side, leverage: profile.probeLev }],
      reason: `${profile.mode} ${best.p.base} ${best.side > 0 ? 'LONG' : 'SHORT'} (vol72=${(best.p.vol72 * 100).toFixed(1)}% r24=${(best.p.r24h * 100).toFixed(1)}% r4=${(best.p.r4h * 100).toFixed(1)}%)`,
    };
  }

  if (profile.mode === 'pullback_in_trend') {
    const scored = [];
    for (const p of liquid) {
      if (p.r24h > 0.02 && p.r4h < -0.004 && p.r1h > -0.003) {
        scored.push({ score: p.vol72 * p.r24h, p, side: 1 });
      } else if (p.r24h < -0.02 && p.r4h > 0.004 && p.r1h < 0.003) {
        scored.push({ score: p.vol72 * Math.abs(p.r24h), p, side: -1 });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    if (scored.length === 0) {
      return { action: 'HOLD', legs: [], reason: 'no_trend_pullback' };
    }
    const best = scored[0];
    return {
      action: 'ENTER',
      legs: [{ symbol: best.p.symbol, side: best.side, leverage: profile.probeLev }],
      reason: `pullback_in_trend ${best.p.base} ${best.side > 0 ? 'LONG' : 'SHORT'} (r24=${(best.p.r24h * 100).toFixed(1)}% r4=${(best.p.r4h * 100).toFixed(1)}%)`,
    };
  }

  if (profile.mode === 'eu_us_orb') {
    const scored = [];
    for (const p of liquid) {
      if (!p.orbReady) continue;
      const rng = (p.orbHi - p.orbLo) / p.orbLo;
      if (rng < 0.008) continue;
      if (p.markPx > p.orbHi * 1.002) {
        scored.push({ score: p.vol72 * (p.markPx / p.orbHi - 1), p, side: 1 });
      } else if (p.markPx < p.orbLo * 0.998) {
        scored.push({ score: p.vol72 * (1 - p.markPx / p.orbLo), p, side: -1 });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    if (scored.length === 0) {
      return { action: 'HOLD', legs: [], reason: 'no_orb_breakout' };
    }
    const best = scored[0];
    return {
      action: 'ENTER',
      legs: [{ symbol: best.p.symbol, side: best.side, leverage: profile.probeLev }],
      reason: `eu_us_orb ${best.p.base} ${best.side > 0 ? 'LONG' : 'SHORT'} (px=${best.p.markPx} orb=[${best.p.orbLo},${best.p.orbHi}])`,
    };
  }

  if (profile.mode === 'vol_king_long' || profile.mode === 'vol_king_short') {
    const ranked = [...liquid].sort((a, b) => b.vol72 - a.vol72);
    const king = ranked[0];
    if (profile.mode === 'vol_king_long') {
      if (king.r4h > -0.025 && king.r1h > -0.012) {
        return {
          action: 'ENTER',
          legs: [{ symbol: king.symbol, side: 1, leverage: profile.probeLev }],
          reason: `vol_king_long ${king.base} (vol72=${(king.vol72 * 100).toFixed(1)}% r4=${(king.r4h * 100).toFixed(1)}%)`,
        };
      }
      return { action: 'HOLD', legs: [], reason: `vol_king_long_wait_crash (${king.base})` };
    }
    if (king.r4h < 0.025 && king.r1h < 0.012) {
      return {
        action: 'ENTER',
        legs: [{ symbol: king.symbol, side: -1, leverage: profile.probeLev }],
        reason: `vol_king_short ${king.base} (vol72=${(king.vol72 * 100).toFixed(1)}% r4=${(king.r4h * 100).toFixed(1)}%)`,
      };
    }
    return { action: 'HOLD', legs: [], reason: `vol_king_short_wait_spike (${king.base})` };
  }

  if (profile.mode === 'pairs_reversion') {
    const sorted = [...liquid].sort((a, b) => a.r12h - b.r12h);
    const laggard = sorted[0];
    const leader = sorted[sorted.length - 1];
    const spread = leader.r12h - laggard.r12h;
    if (leader.symbol === laggard.symbol || spread < (profile.minSpread12h ?? 0.032)) {
      return { action: 'HOLD', legs: [], reason: `pairs_spread_narrow (${(spread * 100).toFixed(2)}%)` };
    }
    const legLev = profile.fullLev / 2;
    return {
      action: 'ENTER',
      legs: [
        { symbol: leader.symbol, side: -1, leverage: legLev },
        { symbol: laggard.symbol, side: 1, leverage: legLev },
      ],
      reason: `pairs_reversion SHORT ${leader.base} (${(leader.r12h * 100).toFixed(1)}%) / LONG ${laggard.base} (${(laggard.r12h * 100).toFixed(1)}%)`,
    };
  }

  if (profile.mode === 'tight_overextension_fade') {
    const scored = [];
    for (const p of liquid) {
      if ((p.r72h >= 0.065 || p.r24h >= 0.058) && p.r1h < -0.002 && p.r15m <= 0) {
        scored.push({ score: Math.max(p.r72h, p.r24h) + p.funding1h * 100, p, side: -1 });
      } else if ((p.r72h <= -0.065 || p.r24h <= -0.058) && p.r1h > 0.002 && p.r15m >= 0) {
        scored.push({ score: Math.max(-p.r72h, -p.r24h) - p.funding1h * 100, p, side: 1 });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    if (scored.length === 0) {
      return { action: 'HOLD', legs: [], reason: 'no_extreme_fade_setup' };
    }
    const best = scored[0];
    return {
      action: 'ENTER',
      legs: [{ symbol: best.p.symbol, side: best.side, leverage: profile.probeLev }],
      reason: `tight_fade ${best.p.base} ${best.side > 0 ? 'LONG' : 'SHORT'} (r72=${(best.p.r72h * 100).toFixed(1)}% r24=${(best.p.r24h * 100).toFixed(1)}%)`,
    };
  }

  if (profile.mode === 'defensive_low_lev') {
    const scored = [];
    for (const p of liquid) {
      if (p.r72h >= 0.06 && p.r4h <= -0.003) {
        scored.push({ score: p.r72h, p, side: -1 });
      } else if (p.r72h <= -0.06 && p.r4h >= 0.003) {
        scored.push({ score: -p.r72h, p, side: 1 });
      } else if (p.r24h > 0.025 && p.r4h < -0.005 && p.r1h > 0 && p.eff12 >= 0.25) {
        scored.push({ score: p.r24h * 0.8, p, side: 1 });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    if (scored.length === 0) {
      return { action: 'HOLD', legs: [], reason: 'defensive_wait_high_conviction' };
    }
    const best = scored[0];
    return {
      action: 'ENTER',
      legs: [{ symbol: best.p.symbol, side: best.side, leverage: profile.probeLev }],
      reason: `defensive_2.5x ${best.p.base} ${best.side > 0 ? 'LONG' : 'SHORT'} (r72=${(best.p.r72h * 100).toFixed(1)}% r24=${(best.p.r24h * 100).toFixed(1)}%)`,
    };
  }

  if (profile.mode === 'vol_king_surge_long') {
    const top2 = [...liquid].sort((a, b) => b.vol72 - a.vol72).slice(0, 2);
    const scored = [];
    for (const p of top2) {
      if (p.r24h > 0.02 && p.r4h > 0.005 && p.r1h > -0.004) {
        scored.push({ score: p.vol72 * (p.r24h + 2 * p.r4h), p });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    if (scored.length === 0) {
      return { action: 'HOLD', legs: [], reason: 'vol_king_surge_long_wait' };
    }
    const best = scored[0].p;
    return {
      action: 'ENTER',
      legs: [{ symbol: best.symbol, side: 1, leverage: profile.probeLev }],
      reason: `vol_king_surge_long ${best.base} (vol72=${(best.vol72 * 100).toFixed(1)}% r24=${(best.r24h * 100).toFixed(1)}% r4=${(best.r4h * 100).toFixed(1)}%)`,
    };
  }

  if (profile.mode === 'vol_king_crash_short') {
    const top2 = [...liquid].sort((a, b) => b.vol72 - a.vol72).slice(0, 2);
    const scored = [];
    for (const p of top2) {
      const refEma = p.ema4 || p.ema12 || p.markPx;
      const breakdown = p.r4h < -0.005 || (p.r72h > 0.12 && p.markPx < refEma * 0.996);
      if (p.r1h < -0.003 && breakdown) {
        scored.push({ score: p.vol72 * (Math.abs(p.r1h) * 3 + Math.max(0, p.r72h)), p });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    if (scored.length === 0) {
      return { action: 'HOLD', legs: [], reason: 'vol_king_crash_short_wait' };
    }
    const best = scored[0].p;
    return {
      action: 'ENTER',
      legs: [{ symbol: best.symbol, side: -1, leverage: profile.probeLev }],
      reason: `vol_king_crash_short ${best.base} (vol72=${(best.vol72 * 100).toFixed(1)}% r1=${(best.r1h * 100).toFixed(1)}% r72=${(best.r72h * 100).toFixed(1)}%)`,
    };
  }

  if (profile.mode === 'range12h_breakout') {
    const scored = [];
    for (const p of liquid) {
      if (!(p.hi12h > p.lo12h && p.lo12h > 0)) continue;
      if (p.markPx > p.hi12h * 1.002) {
        scored.push({ score: p.vol72 * (1 + (p.volRatio || 1)), p, side: 1 });
      } else if (p.markPx < p.lo12h * 0.998) {
        scored.push({ score: p.vol72 * (1 + (p.volRatio || 1)), p, side: -1 });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    if (scored.length === 0) {
      return { action: 'HOLD', legs: [], reason: 'no_12h_range_breakout' };
    }
    const best = scored[0];
    return {
      action: 'ENTER',
      legs: [{ symbol: best.p.symbol, side: best.side, leverage: profile.probeLev }],
      reason: `range12h_breakout ${best.p.base} ${best.side > 0 ? 'LONG' : 'SHORT'} (px=${best.p.markPx} r12=[${best.p.lo12h},${best.p.hi12h}])`,
    };
  }

  if (profile.mode === 'us_session_impulse') {
    const scored = [];
    for (const p of liquid) {
      if (!(p.hi4h > p.lo4h && p.lo4h > 0)) continue;
      const rsWeight = Math.abs(p.rs4 ?? p.r4h) + 0.005;
      if (p.markPx > p.hi4h * 1.0015 && p.r1h > 0.004) {
        scored.push({ score: p.vol72 * rsWeight, p, side: 1 });
      } else if (p.markPx < p.lo4h * 0.9985 && p.r1h < -0.004) {
        scored.push({ score: p.vol72 * rsWeight, p, side: -1 });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    if (scored.length === 0) {
      return { action: 'HOLD', legs: [], reason: 'no_us_impulse_breakout' };
    }
    const best = scored[0];
    return {
      action: 'ENTER',
      legs: [{ symbol: best.p.symbol, side: best.side, leverage: profile.probeLev }],
      reason: `us_session_impulse ${best.p.base} ${best.side > 0 ? 'LONG' : 'SHORT'} (r1=${(best.p.r1h * 100).toFixed(1)}% rs4=${((best.p.rs4 ?? 0) * 100).toFixed(1)}%)`,
    };
  }

  if (profile.mode === 'laggard_expansion') {
    const scored = [];
    for (const p of liquid) {
      if (p.r72h >= 0.06) continue;
      if (p.r4h > 0.012 && p.r1h > 0.004 && (p.volRatio || 1) >= 1.05) {
        scored.push({ score: p.vol72 * p.r4h * (p.volRatio || 1), p, side: 1 });
      } else if (p.r4h < -0.012 && p.r1h < -0.004 && (p.volRatio || 1) >= 1.05) {
        scored.push({ score: p.vol72 * Math.abs(p.r4h) * (p.volRatio || 1), p, side: -1 });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    if (scored.length === 0) {
      return { action: 'HOLD', legs: [], reason: 'no_laggard_expansion' };
    }
    const best = scored[0];
    return {
      action: 'ENTER',
      legs: [{ symbol: best.p.symbol, side: best.side, leverage: profile.probeLev }],
      reason: `laggard_expansion ${best.p.base} ${best.side > 0 ? 'LONG' : 'SHORT'} (r72=${(best.p.r72h * 100).toFixed(1)}% r4=${(best.p.r4h * 100).toFixed(1)}%)`,
    };
  }

  if (profile.mode === 'sprint_vol_long') {
    const top4 = [...liquid].sort((a, b) => b.vol72 - a.vol72).slice(0, 4);
    const scored = [];
    for (const p of top4) {
      const refEma = p.ema4 || p.ema12 || p.markPx;
      if (p.r1h > 0.002 || p.markPx > refEma * 1.001) {
        const mom = Math.max(0.002, p.r1h * 2 + Math.max(0, p.r4h) + (p.markPx / refEma - 1));
        scored.push({ score: p.vol72 * mom, p });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    if (scored.length === 0) {
      return { action: 'HOLD', legs: [], reason: 'sprint_vol_long_wait' };
    }
    const best = scored[0].p;
    return {
      action: 'ENTER',
      legs: [{ symbol: best.symbol, side: 1, leverage: profile.probeLev }],
      reason: `sprint_vol_long ${best.base} (vol72=${(best.vol72 * 100).toFixed(1)}% r1=${(best.r1h * 100).toFixed(1)}% r4=${(best.r4h * 100).toFixed(1)}%)`,
    };
  }

  if (profile.mode === 'sprint_vol_short') {
    const top4 = [...liquid].sort((a, b) => b.vol72 - a.vol72).slice(0, 4);
    const scored = [];
    for (const p of top4) {
      const refEma = p.ema4 || p.ema12 || p.markPx;
      if (p.r1h < -0.002 || p.markPx < refEma * 0.999) {
        const mom = Math.max(0.002, Math.abs(Math.min(0, p.r1h)) * 2 + Math.abs(Math.min(0, p.r4h)) + (1 - p.markPx / refEma));
        scored.push({ score: p.vol72 * mom, p });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    if (scored.length === 0) {
      return { action: 'HOLD', legs: [], reason: 'sprint_vol_short_wait' };
    }
    const best = scored[0].p;
    return {
      action: 'ENTER',
      legs: [{ symbol: best.symbol, side: -1, leverage: profile.probeLev }],
      reason: `sprint_vol_short ${best.base} (vol72=${(best.vol72 * 100).toFixed(1)}% r1=${(best.r1h * 100).toFixed(1)}% r4=${(best.r4h * 100).toFixed(1)}%)`,
    };
  }

  if (profile.mode === 'sprint_mom_leader') {
    const scored = [];
    for (const p of liquid) {
      const refEma = p.ema4 || p.ema12 || p.markPx;
      if (p.r4h > 0.006 && p.r1h > 0.001 && p.markPx >= refEma * 0.999) {
        scored.push({ score: p.vol72 * (p.r4h + p.r1h * 2), p, side: 1 });
      } else if (p.r4h < -0.006 && p.r1h < -0.001 && p.markPx <= refEma * 1.001) {
        scored.push({ score: p.vol72 * (Math.abs(p.r4h) + Math.abs(p.r1h) * 2), p, side: -1 });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    if (scored.length === 0) {
      return { action: 'HOLD', legs: [], reason: 'sprint_mom_leader_wait' };
    }
    const best = scored[0];
    return {
      action: 'ENTER',
      legs: [{ symbol: best.p.symbol, side: best.side, leverage: profile.probeLev }],
      reason: `sprint_mom_leader ${best.p.base} ${best.side > 0 ? 'LONG' : 'SHORT'} (r4=${(best.p.r4h * 100).toFixed(1)}% r1=${(best.p.r1h * 100).toFixed(1)}%)`,
    };
  }

  if (profile.mode === 'sprint_rs_breakout') {
    const scored = [];
    for (const p of liquid) {
      const rs4 = p.rs4 ?? p.r4h;
      const vr = p.volRatio || 1;
      const hiBreak = p.hi4h > 0 && p.markPx > p.hi4h * 0.999;
      const loBreak = p.lo4h > 0 && p.markPx < p.lo4h * 1.001;
      if ((hiBreak || p.markPx > (p.ema12 || p.markPx) * 1.003) && rs4 > 0.003 && p.r1h > 0 && vr >= 0.95) {
        scored.push({ score: p.vol72 * (rs4 + 0.005) * vr, p, side: 1 });
      } else if ((loBreak || p.markPx < (p.ema12 || p.markPx) * 0.997) && rs4 < -0.003 && p.r1h < 0 && vr >= 0.95) {
        scored.push({ score: p.vol72 * (Math.abs(rs4) + 0.005) * vr, p, side: -1 });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    if (scored.length === 0) {
      return { action: 'HOLD', legs: [], reason: 'sprint_rs_breakout_wait' };
    }
    const best = scored[0];
    return {
      action: 'ENTER',
      legs: [{ symbol: best.p.symbol, side: best.side, leverage: profile.probeLev }],
      reason: `sprint_rs_breakout ${best.p.base} ${best.side > 0 ? 'LONG' : 'SHORT'} (rs4=${((best.p.rs4 ?? 0) * 100).toFixed(1)}% vr=${(best.p.volRatio || 1).toFixed(2)})`,
    };
  }

  return { action: 'HOLD', legs: [], reason: 'unmatched_mode' };
}
