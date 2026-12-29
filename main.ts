import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const botDir = process.env.MAKEFUN_BOT_DIR ?? '/bot';
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const srcPath = join(botDir, 'PREDICTED.json');
const dstPath = join(outDir, 'PREDICTED.json');

function verifyBindReceipt(filePath: string): void {
  const raw = readFileSync(filePath, 'utf8');
  if (Buffer.byteLength(raw, 'utf8') > 16384) {
    throw new Error('PREDICTED.json exceeds 16,384 byte limit');
  }
  const doc = JSON.parse(raw) as Record<string, unknown>;
  if (!doc || typeof doc !== 'object') {
    throw new Error('PREDICTED.json must be a JSON object');
  }
  if (typeof doc.handle !== 'string' || doc.handle.trim().length === 0) {
    throw new Error('PREDICTED.json missing required non-empty handle');
  }
  if (!doc.order || typeof doc.order !== 'object' || !doc.receipt || typeof doc.receipt !== 'object') {
    throw new Error('PREDICTED.json missing order or receipt payload');
  }
}

mkdirSync(outDir, { recursive: true });
verifyBindReceipt(srcPath);
copyFileSync(srcPath, dstPath);
