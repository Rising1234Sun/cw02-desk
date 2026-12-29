export const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export const MAX_ORDER_EQUITY_FRAC = 0.235;
export const DEFAULT_CHUNK_EQUITY_FRAC = 0.22;
export const ORDER_TAG_RE = /^mf1\.[0-9a-f]{8}\.[0-9]+$/;

export function countDecimals(stepStr) {
  const s = String(stepStr ?? '0.000001').trim();
  if (!s.includes('.')) return 0;
  return s.split('.')[1].replace(/0+$/, '').length;
}

export function floorQtyToStep(qty, qtyIncrementStr, minQtyStr = '0') {
  const q = Number(qty);
  const step = Number(qtyIncrementStr || '0.000001');
  const minQty = Number(minQtyStr || '0');
  if (!Number.isFinite(q) || q <= 0 || !Number.isFinite(step) || step <= 0) {
    return { qty: 0, qtyText: '0' };
  }
  const decimals = countDecimals(qtyIncrementStr);
  const steps = Math.floor(q / step + 1e-9);
  const floored = steps * step;
  if (floored + 1e-12 < minQty || floored <= 0) {
    return { qty: 0, qtyText: '0' };
  }
  const qtyText = decimals > 0 ? floored.toFixed(decimals).replace(/\.?0+$/, '') : String(Math.round(floored));
  return { qty: Number(qtyText), qtyText };
}

export function parsePositionItem(raw) {
  const rawQty = Number(raw?.qty ?? 0);
  const sideText = String(raw?.side ?? '').toLowerCase();
  const signedQty = rawQty > 0 && sideText === 'short' ? -rawQty : rawQty;
  // predicted.gg exposes avg_cost (never use cost_basis as entry price)
  const avgCost = Number(raw?.avg_cost ?? 0);
  const markPrice = Number(raw?.mark_price ?? raw?.current_price ?? raw?.market_price ?? 0);
  const marketValue = Number(raw?.market_value ?? 0);
  const unrealizedPnl = Number(raw?.unrealized_pnl ?? 0);
  return {
    symbol: String(raw?.symbol ?? ''),
    assetClass: String(raw?.asset_class ?? 'crypto'),
    signedQty,
    absQty: Math.abs(signedQty),
    qtyText: String(raw?.qty ?? '0').replace(/^-/, ''),
    side: signedQty > 0 ? 'long' : signedQty < 0 ? 'short' : 'flat',
    avgCost: Number.isFinite(avgCost) ? avgCost : 0,
    markPrice: Number.isFinite(markPrice) ? markPrice : 0,
    marketValue: Number.isFinite(marketValue) ? marketValue : 0,
    unrealizedPnl: Number.isFinite(unrealizedPnl) ? unrealizedPnl : 0,
  };
}

export function isSizeOrVolumeCapError(status, message) {
  const msg = String(message ?? '').toLowerCase();
  if (status === 422 || status === 400) {
    return (
      msg.includes('size_cap') ||
      msg.includes('volume_cap') ||
      msg.includes('size cap') ||
      msg.includes('exceeds') ||
      msg.includes('buying_power') ||
      msg.includes('buying power') ||
      msg.includes('margin') ||
      msg.includes('insufficient')
    );
  }
  return false;
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class PredictedClient {
  constructor({ apiBase = 'https://api.predicted.gg', apiKey, logger = console }) {
    this.apiBase = apiBase.replace(/\/+$/, '');
    this.apiKey = apiKey;
    this.logger = logger;
    this.instruments = new Map();
    this.instrumentsLoadedAt = 0;
  }

  async request(method, path, body = null, { auth = true, timeoutMs = 25_000 } = {}) {
    const headers = {
      'user-agent': BROWSER_UA,
      accept: 'application/json',
    };
    if (auth) {
      headers.authorization = `Bearer ${this.apiKey}`;
    }
    if (body !== null) {
      headers['content-type'] = 'application/json';
    }
    const resp = await fetch(`${this.apiBase}${path}`, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await resp.text();
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = { raw: text.slice(0, 400) };
    }
    if (!resp.ok) {
      const err = new Error(`HTTP ${resp.status} ${method} ${path}: ${text.slice(0, 360)}`);
      err.status = resp.status;
      err.body = parsed;
      err.rawText = text.slice(0, 360);
      throw err;
    }
    return parsed;
  }

  async loadInstruments(force = false) {
    if (!force && this.instruments.size > 0 && Date.now() - this.instrumentsLoadedAt < 30 * 60_000) {
      return this.instruments;
    }
    const map = new Map();
    let cursor = null;
    for (let page = 0; page < 15; page += 1) {
      const q = cursor
        ? `/v1/instruments?asset_class=crypto&limit=200&cursor=${encodeURIComponent(cursor)}`
        : '/v1/instruments?asset_class=crypto&limit=200';
      const res = await this.request('GET', q);
      const items = Array.isArray(res?.items) ? res.items : [];
      for (const item of items) {
        if (item?.symbol && item.tradable !== false && item.status === 'active') {
          map.set(item.symbol, {
            symbol: item.symbol,
            instrumentType: item.instrument_type || (item.symbol.includes('PERP') ? 'perp' : 'spot'),
            venue: item.venue || '',
            minQty: String(item.min_qty ?? '0.0001'),
            qtyIncrement: String(item.qty_increment ?? '0.00001'),
            priceIncrement: String(item.price_increment ?? '0.0001'),
            closeOnly: Boolean(item.close_only),
          });
        }
      }
      if (!res?.has_more || !res?.next_cursor) break;
      cursor = res.next_cursor;
    }
    if (map.size > 0) {
      this.instruments = map;
      this.instrumentsLoadedAt = Date.now();
    }
    return this.instruments;
  }

  async getAccount() {
    return this.request('GET', '/v1/account');
  }

  async getPositions() {
    const res = await this.request('GET', '/v1/positions');
    const items = Array.isArray(res?.items) ? res.items : Array.isArray(res) ? res : [];
    return items.map(parsePositionItem).filter((p) => p.absQty > 0);
  }

  async getOrder(orderId) {
    return this.request('GET', `/v1/orders/${encodeURIComponent(orderId)}`);
  }

  async getWindow(handle, fromIso = '2026-12-28T21:54:00Z', toIso = '2027-01-04T21:54:00Z') {
    const q = `/v1/agents/${encodeURIComponent(handle)}/window?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}&class=crypto`;
    return this.request('GET', q, null, { auth: false });
  }

  async submitSingleOrder({ symbol, side, qtyText, clientOrderId, priority = false }) {
    if (!ORDER_TAG_RE.test(clientOrderId)) {
      throw new Error(`Invalid order tag format: ${clientOrderId}`);
    }
    const payload = {
      client_order_id: clientOrderId,
      symbol,
      asset_class: 'crypto',
      side,
      type: 'market',
      qty: qtyText,
      time_in_force: 'gtc',
    };
    let accepted = null;
    const max429Retries = priority ? 30 : 15;
    for (let attempt = 0; attempt <= max429Retries; attempt += 1) {
      try {
        accepted = await this.request('POST', '/v1/orders', payload);
        break;
      } catch (err) {
        if (err.status === 429 && attempt < max429Retries) {
          const retryAfter = Number(err.body?.details?.retry_after_seconds ?? 6);
          const jitter = priority ? 0.15 : 0.4 + Math.random() * 0.6;
          const waitSec = Math.max(1, Math.min(90, retryAfter)) + jitter;
          this.logger.warn(
            `[order] 429 rate_limited on ${symbol} (priority=${priority}), waiting ${waitSec.toFixed(1)}s before retry ${attempt + 1}/${max429Retries}`,
          );
          await sleep(Math.round(waitSec * 1000));
          continue;
        }
        throw err;
      }
    }
    const orderId = accepted?.receipt?.order_id ?? accepted?.order?.id ?? '';
    let status = String(accepted?.order?.status ?? 'accepted').toLowerCase();

    // Verify async volume_cap / post-accept rejection (~250ms delay on crypto venue)
    if (orderId && status !== 'filled' && status !== 'canceled' && status !== 'cancelled' && status !== 'rejected') {
      await sleep(360);
      try {
        const checked = await this.getOrder(orderId);
        const obj = checked?.order ?? checked;
        if (obj?.status) {
          status = String(obj.status).toLowerCase();
        }
        return {
          accepted: true,
          orderId,
          status,
          rejectReason: String(obj?.cancel_reason ?? obj?.reject_reason ?? obj?.reason ?? ''),
          filledQty: Number(obj?.filled_qty ?? 0),
        };
      } catch {
        // Keep accepted response if poll transiently fails
      }
    }
    return {
      accepted: true,
      orderId,
      status,
      rejectReason: String(accepted?.order?.cancel_reason ?? accepted?.order?.reject_reason ?? ''),
      filledQty: Number(accepted?.order?.filled_qty ?? 0),
    };
  }

  async executeChunkedDelta({
    symbol,
    currentSignedQty,
    targetSignedQty,
    refPrice,
    equity,
    nextOrderTag,
    maxChunkFrac = DEFAULT_CHUNK_EQUITY_FRAC,
    exactCloseQtyText = null,
    priority = false,
  }) {
    await this.loadInstruments();
    const spec = this.instruments.get(symbol) ?? {
      minQty: '0.0001',
      qtyIncrement: '0.00001',
      instrumentType: symbol.includes('PERP') ? 'perp' : 'spot',
    };

    const safeFrac = Math.min(maxChunkFrac, MAX_ORDER_EQUITY_FRAC);
    let remainingDelta = targetSignedQty - currentSignedQty;
    const isFullClose = targetSignedQty === 0;
    const side = remainingDelta > 0 ? 'buy' : 'sell';
    let remainingAbs = Math.abs(remainingDelta);

    const minNotional = Math.max(25, Number(spec.minQty) * refPrice);
    if (remainingAbs * refPrice < minNotional && !isFullClose) {
      return { ok: true, ordersPlaced: 0, filledChunks: 0, haltedByError: false };
    }

    let chunkNotionalCap = Math.max(50, equity * safeFrac);
    let ordersPlaced = 0;
    let filledChunks = 0;
    let consecutiveFailures = 0;

    for (let iter = 0; iter < 40 && remainingAbs > 0; iter += 1) {
      const remNotional = remainingAbs * refPrice;
      const useExactClose = isFullClose && exactCloseQtyText && remNotional <= chunkNotionalCap && iter === 0;

      let chunkQty = Math.min(remainingAbs, chunkNotionalCap / Math.max(refPrice, 1e-12));
      let qtyText;
      if (useExactClose) {
        qtyText = exactCloseQtyText;
        chunkQty = Number(exactCloseQtyText);
      } else {
        const floored = floorQtyToStep(chunkQty, spec.qtyIncrement, spec.minQty);
        chunkQty = floored.qty;
        qtyText = floored.qtyText;
      }

      if (!(chunkQty > 0)) {
        break;
      }

      const tag = nextOrderTag();
      try {
        const res = await this.submitSingleOrder({ symbol, side, qtyText, clientOrderId: tag, priority });
        ordersPlaced += 1;
        const asyncCanceled =
          res.status === 'canceled' || res.status === 'cancelled' || res.status === 'rejected';
        if (asyncCanceled && res.filledQty <= 0) {
          consecutiveFailures += 1;
          chunkNotionalCap *= 0.5;
          this.logger.warn(
            `[order] async ${res.status} on ${symbol} (${res.rejectReason || 'volume_cap'}), halving chunk -> $${chunkNotionalCap.toFixed(0)}`,
          );
          if (consecutiveFailures >= 4 || chunkNotionalCap < 50) {
            return { ok: false, ordersPlaced, filledChunks, haltedByError: true, reason: `async_${res.status}` };
          }
          await sleep(700);
          continue;
        }
        const filled = res.filledQty > 0 ? res.filledQty : chunkQty;
        remainingAbs = Math.max(0, remainingAbs - filled);
        filledChunks += 1;
        consecutiveFailures = 0;
        if (remainingAbs * refPrice < Number(spec.minQty) * refPrice * 0.95) {
          break;
        }
        // Polite inter-chunk spacing to stay within address_order_rate (60 orders / 10 min)
        await sleep(priority ? 450 : 1400);
      } catch (err) {
        consecutiveFailures += 1;
        if (isSizeOrVolumeCapError(err.status, err.message)) {
          const isMinuteVolCap =
            String(err.rawText || err.message).includes('volume_cap') &&
            String(err.rawText || err.message).includes('"max_qty":"0"');
          if (isMinuteVolCap) {
            this.logger.warn(
              `[order] 1-minute volume_cap reached on ${symbol} (filled=${filledChunks}); yielding until next minute window`,
            );
            return {
              ok: filledChunks > 0,
              ordersPlaced,
              filledChunks,
              haltedByError: filledChunks === 0,
              reason: 'minute_volume_cap',
            };
          }
          chunkNotionalCap *= 0.5;
          this.logger.warn(
            `[order] ${err.status} cap error on ${symbol}, halving chunk -> $${chunkNotionalCap.toFixed(0)} (${err.rawText || err.message})`,
          );
          if (consecutiveFailures >= 4 || chunkNotionalCap < 50) {
            return { ok: false, ordersPlaced, filledChunks, haltedByError: true, reason: err.message };
          }
          await sleep(500);
          continue;
        }
        this.logger.error(`[order] fatal error on ${symbol}: ${err.message}`);
        return { ok: false, ordersPlaced, filledChunks, haltedByError: true, reason: err.message };
      }
    }

    return { ok: true, ordersPlaced, filledChunks, haltedByError: false };
  }

  async flattenAllPositions({ equity, priceMap, nextOrderTag, maxPasses = 5 }) {
    for (let pass = 0; pass < maxPasses; pass += 1) {
      const open = (await this.getPositions()).filter((p) => p.assetClass === 'crypto' && p.absQty > 0);
      if (open.length === 0) {
        return { flattened: true, remaining: [] };
      }
      await this.loadInstruments();
      let actionable = 0;
      for (const pos of open) {
        const spec = this.instruments.get(pos.symbol);
        const minQty = Number(spec?.minQty ?? '0');
        const refPrice =
          priceMap.get(pos.symbol) || pos.markPrice || pos.avgCost || Math.abs(pos.marketValue / Math.max(pos.absQty, 1e-12));
        if (pos.absQty + 1e-12 < minQty && pos.absQty * refPrice < 10) {
          continue; // Untradable sub-minQty dust
        }
        actionable += 1;
        await this.executeChunkedDelta({
          symbol: pos.symbol,
          currentSignedQty: pos.signedQty,
          targetSignedQty: 0,
          refPrice: refPrice > 0 ? refPrice : 1,
          equity,
          nextOrderTag,
          maxChunkFrac: 0.21,
          exactCloseQtyText: pos.qtyText,
          priority: true,
        });
      }
      if (actionable === 0) {
        return { flattened: true, remaining: open };
      }
      await sleep(500);
    }
    const stillOpen = (await this.getPositions()).filter((p) => p.assetClass === 'crypto' && p.absQty > 0);
    return { flattened: stillOpen.length === 0, remaining: stillOpen };
  }
}
