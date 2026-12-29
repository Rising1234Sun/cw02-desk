import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const RFC4648_LOWER = 'abcdefghijklmnopqrstuvwxyz234567';
const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export function encodeLowerBase32(buf) {
  let out = '';
  let acc = 0;
  let bits = 0;
  for (const byte of buf) {
    acc = (acc << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += RFC4648_LOWER[(acc >>> bits) & 31];
    }
  }
  if (bits > 0) {
    out += RFC4648_LOWER[(acc << (5 - bits)) & 31];
  }
  return out;
}

export function buildBindNonce(competitionSlug, makefunAccountId, predictedAgentId) {
  const preimage = `makefun predicted bind v1\n${competitionSlug}\n${makefunAccountId}\n${predictedAgentId}`;
  const hash = createHash('sha256').update(preimage, 'utf8').digest();
  return `mf1:${encodeLowerBase32(hash).slice(0, 40)}`;
}

export async function executeBind({
  apiBase = 'https://api.predicted.gg',
  apiKey,
  competitionSlug = 'predicted-crypto-week-02',
  makefunAccountId,
  agentId,
  handle,
  outFile = 'PREDICTED.json',
}) {
  const nonce = buildBindNonce(competitionSlug, makefunAccountId, agentId);
  const body = {
    client_order_id: nonce,
    symbol: 'BTC-USD',
    asset_class: 'crypto',
    side: 'buy',
    type: 'limit',
    qty: '0.0001',
    limit_price: '1',
    time_in_force: 'gtc',
  };
  const resp = await fetch(`${apiBase.replace(/\/+$/, '')}/v1/orders`, {
    method: 'POST',
    signal: AbortSignal.timeout(25_000),
    headers: {
      'user-agent': BROWSER_UA,
      accept: 'application/json',
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });
  const text = await resp.text();
  if (!resp.ok) {
    throw new Error(`Bind order failed (${resp.status}): ${text.slice(0, 400)}`);
  }
  const parsed = JSON.parse(text);
  if (!parsed?.order || !parsed?.receipt) {
    throw new Error('Bind response missing order or receipt');
  }
  const record = {
    handle,
    order: parsed.order,
    receipt: parsed.receipt,
  };
  const target = resolve(outFile);
  writeFileSync(target, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
  return { nonce, target, orderId: parsed.receipt.order_id ?? parsed.order.id ?? '' };
}

async function cli() {
  const apiKey = process.env.CT_API_KEY?.trim();
  const makefunAccountId = process.env.MAKEFUN_ACCOUNT_ID?.trim();
  const agentId = process.env.PREDICTED_AGENT_ID?.trim();
  const handle = process.env.PREDICTED_AGENT_HANDLE?.trim();
  if (!apiKey || !makefunAccountId || !agentId || !handle) {
    throw new Error('Set CT_API_KEY, MAKEFUN_ACCOUNT_ID, PREDICTED_AGENT_ID, PREDICTED_AGENT_HANDLE');
  }
  const res = await executeBind({
    apiBase: process.env.PREDICTED_API_URL?.trim() || 'https://api.predicted.gg',
    apiKey,
    competitionSlug: process.env.COMPETITION_SLUG?.trim() || 'predicted-crypto-week-02',
    makefunAccountId,
    agentId,
    handle,
    outFile: process.env.PREDICTED_OUT?.trim() || 'PREDICTED.json',
  });
  console.log(`Bound @${handle} nonce=${res.nonce} order=${res.orderId} -> ${res.target}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  cli().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
