import zlib from 'node:zlib';
import {
  type Candle,
  type SessionProofSummary,
  type SignalDirection,
  calculateEMA,
} from './tradingEngine.ts';

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width: number, height: number, pixels: Uint8Array): Buffer {
  const rowStride = width * 4 + 1;
  const raw = Buffer.alloc(rowStride * height);
  for (let y = 0; y < height; y++) {
    raw[y * rowStride] = 0; // filter none
    const srcOffset = y * width * 4;
    raw.set(pixels.subarray(srcOffset, srcOffset + width * 4), y * rowStride + 1);
  }
  const compressed = zlib.deflateSync(raw, { level: 6 });

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function fillRect(
  pixels: Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  g: number,
  b: number,
  a = 255
) {
  const x0 = Math.max(0, Math.round(x));
  const y0 = Math.max(0, Math.round(y));
  const x1 = Math.min(width, Math.round(x + w));
  const y1 = Math.min(height, Math.round(y + h));
  for (let py = y0; py < y1; py++) {
    for (let px = x0; px < x1; px++) {
      const idx = (py * width + px) * 4;
      pixels[idx] = r;
      pixels[idx + 1] = g;
      pixels[idx + 2] = b;
      pixels[idx + 3] = a;
    }
  }
}

function drawLine(
  pixels: Uint8Array,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
  g: number,
  b: number,
  thickness = 1
) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const cx = Math.round(x0 + (x1 - x0) * t);
    const cy = Math.round(y0 + (y1 - y0) * t);
    fillRect(
      pixels,
      width,
      height,
      cx - Math.floor(thickness / 2),
      cy - Math.floor(thickness / 2),
      thickness,
      thickness,
      r,
      g,
      b
    );
  }
}

export function renderCandlestickChartPng(
  candles: Candle[],
  direction: SignalDirection,
  emaFastPeriod = 9,
  emaSlowPeriod = 21
): Buffer {
  const width = 720;
  const height = 380;
  const pixels = new Uint8Array(width * height * 4);

  // Dark chart canvas #0B1220
  fillRect(pixels, width, height, 0, 0, width, height, 11, 18, 32);

  // Horizontal grid lines
  for (let i = 1; i <= 5; i++) {
    const gy = Math.round((height / 6) * i);
    fillRect(pixels, width, height, 24, gy, width - 48, 1, 30, 41, 59);
  }

  const slice = candles.slice(-55);
  if (slice.length < 4) {
    return encodeRgbaPng(width, height, pixels);
  }

  const closes = slice.map((c) => c.close);
  const emaFast = calculateEMA(closes, emaFastPeriod);
  const emaSlow = calculateEMA(closes, emaSlowPeriod);

  const highMax = Math.max(...slice.map((c) => c.high));
  const lowMin = Math.min(...slice.map((c) => c.low));
  const span = Math.max(highMax - lowMin, 1e-6);

  const padL = 32;
  const padR = 32;
  const padT = 32;
  const padB = 36;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;
  const slotW = chartW / slice.length;
  const bodyW = Math.max(3, Math.floor(slotW * 0.62));
  const toY = (price: number) => padT + ((highMax - price) / span) * chartH;

  for (let i = 0; i < slice.length; i++) {
    const c = slice[i];
    const cx = Math.round(padL + i * slotW + slotW / 2);
    const bullish = c.close >= c.open;
    const [cr, cg, cb] = bullish ? [16, 185, 129] : [244, 63, 94];

    const yH = toY(c.high);
    const yL = toY(c.low);
    const yO = toY(c.open);
    const yC = toY(c.close);

    drawLine(pixels, width, height, cx, yH, cx, yL, cr, cg, cb, 1);
    const top = Math.min(yO, yC);
    const bh = Math.max(2, Math.abs(yC - yO));
    fillRect(pixels, width, height, cx - Math.floor(bodyW / 2), top, bodyW, bh, cr, cg, cb);
  }

  for (let i = 1; i < slice.length; i++) {
    const x1 = padL + (i - 1) * slotW + slotW / 2;
    const x2 = padL + i * slotW + slotW / 2;
    drawLine(pixels, width, height, x1, toY(emaFast[i - 1]), x2, toY(emaFast[i]), 59, 130, 246, 2);
    drawLine(pixels, width, height, x1, toY(emaSlow[i - 1]), x2, toY(emaSlow[i]), 245, 158, 11, 2);
  }

  // Signal direction banner strip at bottom right
  const [br, bg, bb] = direction === 'CALL' ? [16, 185, 129] : [244, 63, 94];
  fillRect(pixels, width, height, width - 140, 12, 120, 20, br, bg, bb);

  return encodeRgbaPng(width, height, pixels);
}

export function renderSessionProofPng(summary: SessionProofSummary): Buffer {
  const width = 680;
  const height = 340;
  const pixels = new Uint8Array(width * height * 4);

  fillRect(pixels, width, height, 0, 0, width, height, 11, 18, 32);
  fillRect(pixels, width, height, 20, 20, width - 40, height - 40, 17, 24, 39);
  fillRect(pixels, width, height, 20, 20, width - 40, 6, 16, 185, 129);

  // Win-rate progress meter bar
  const barX = 48;
  const barY = 120;
  const barW = width - 96;
  fillRect(pixels, width, height, barX, barY, barW, 20, 30, 41, 59);
  const fillW = Math.round((Math.min(100, Math.max(0, summary.winRate)) / 100) * barW);
  fillRect(pixels, width, height, barX, barY, fillW, 20, 16, 185, 129);

  // Trade result pill bars (direct wins / MTG wins / losses)
  const trades = summary.trades.slice(0, 6);
  for (let i = 0; i < trades.length; i++) {
    const ty = 172 + i * 22;
    const isWin = trades[i].outcome !== 'LOSS';
    fillRect(
      pixels,
      width,
      height,
      48,
      ty,
      barW,
      14,
      isWin ? 16 : 244,
      isWin ? 185 : 63,
      isWin ? 129 : 94
    );
  }

  return encodeRgbaPng(width, height, pixels);
}
