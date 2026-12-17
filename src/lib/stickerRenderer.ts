import zlib from 'node:zlib';
import type {
  SignalDirection,
  StickerArtStyle,
  StickerTheme,
  StickerVariant,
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
    raw[y * rowStride] = 0;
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

interface Rgb {
  r: number;
  g: number;
  b: number;
}

const STICKER_THEMES: Record<
  StickerTheme,
  {
    borderTop: Rgb;
    borderBot: Rgb;
    accent: Rgb;
    glow: Rgb;
    pillBgTop: Rgb;
    pillBgBot: Rgb;
    pillText: Rgb;
    topBg: Rgb;
    midBg: Rgb;
    botBg: Rgb;
    handleBgTop: Rgb;
    handleBgBot: Rgb;
    handleBorder: Rgb;
    handleText: Rgb;
  }
> = {
  gold: {
    borderTop: { r: 253, g: 224, b: 71 },
    borderBot: { r: 217, g: 119, b: 6 },
    accent: { r: 254, g: 240, b: 138 },
    glow: { r: 245, g: 158, b: 11 },
    pillBgTop: { r: 253, g: 224, b: 71 },
    pillBgBot: { r: 245, g: 158, b: 11 },
    pillText: { r: 15, g: 23, b: 42 },
    topBg: { r: 12, g: 18, b: 36 },
    midBg: { r: 24, g: 26, b: 45 },
    botBg: { r: 34, g: 20, b: 10 },
    handleBgTop: { r: 251, g: 191, b: 36 },
    handleBgBot: { r: 217, g: 119, b: 6 },
    handleBorder: { r: 254, g: 249, b: 195 },
    handleText: { r: 15, g: 23, b: 42 },
  },
  emerald: {
    borderTop: { r: 110, g: 231, b: 183 },
    borderBot: { r: 5, g: 150, b: 105 },
    accent: { r: 167, g: 243, b: 208 },
    glow: { r: 16, g: 185, b: 129 },
    pillBgTop: { r: 52, g: 211, b: 153 },
    pillBgBot: { r: 16, g: 185, b: 129 },
    pillText: { r: 4, g: 24, b: 18 },
    topBg: { r: 7, g: 22, b: 30 },
    midBg: { r: 10, g: 38, b: 38 },
    botBg: { r: 6, g: 48, b: 34 },
    handleBgTop: { r: 52, g: 211, b: 153 },
    handleBgBot: { r: 5, g: 150, b: 105 },
    handleBorder: { r: 209, g: 250, b: 229 },
    handleText: { r: 4, g: 24, b: 18 },
  },
  blue: {
    borderTop: { r: 125, g: 211, b: 252 },
    borderBot: { r: 37, g: 99, b: 235 },
    accent: { r: 186, g: 230, b: 253 },
    glow: { r: 56, g: 189, b: 248 },
    pillBgTop: { r: 56, g: 189, b: 248 },
    pillBgBot: { r: 37, g: 99, b: 235 },
    pillText: { r: 255, g: 255, b: 255 },
    topBg: { r: 8, g: 15, b: 35 },
    midBg: { r: 15, g: 28, b: 64 },
    botBg: { r: 16, g: 36, b: 82 },
    handleBgTop: { r: 59, g: 130, b: 246 },
    handleBgBot: { r: 29, g: 78, b: 216 },
    handleBorder: { r: 219, g: 234, b: 254 },
    handleText: { r: 255, g: 255, b: 255 },
  },
  crimson: {
    borderTop: { r: 253, g: 164, b: 175 },
    borderBot: { r: 225, g: 29, b: 72 },
    accent: { r: 254, g: 205, b: 211 },
    glow: { r: 244, g: 63, b: 94 },
    pillBgTop: { r: 251, g: 113, b: 133 },
    pillBgBot: { r: 225, g: 29, b: 72 },
    pillText: { r: 255, g: 255, b: 255 },
    topBg: { r: 22, g: 12, b: 28 },
    midBg: { r: 40, g: 14, b: 34 },
    botBg: { r: 58, g: 12, b: 30 },
    handleBgTop: { r: 244, g: 63, b: 94 },
    handleBgBot: { r: 190, g: 18, b: 60 },
    handleBorder: { r: 255, g: 228, b: 230 },
    handleText: { r: 255, g: 255, b: 255 },
  },
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(c1: Rgb, c2: Rgb, t: number): Rgb {
  const ct = Math.max(0, Math.min(1, t));
  return {
    r: Math.round(lerp(c1.r, c2.r, ct)),
    g: Math.round(lerp(c1.g, c2.g, ct)),
    b: Math.round(lerp(c1.b, c2.b, ct)),
  };
}

function rgbNorm(c: Rgb): [number, number, number, number] {
  return [
    Number((c.r / 255).toFixed(4)),
    Number((c.g / 255).toFixed(4)),
    Number((c.b / 255).toFixed(4)),
    1,
  ];
}

function blendPixel(
  pixels: Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  a = 255
) {
  if (x < 0 || y < 0 || x >= width || y >= height || a <= 0) return;
  const idx = (y * width + x) * 4;
  if (a >= 255) {
    pixels[idx] = r;
    pixels[idx + 1] = g;
    pixels[idx + 2] = b;
    pixels[idx + 3] = 255;
    return;
  }
  const alpha = a / 255;
  const inv = 1 - alpha;
  pixels[idx] = Math.round(r * alpha + pixels[idx] * inv);
  pixels[idx + 1] = Math.round(g * alpha + pixels[idx + 1] * inv);
  pixels[idx + 2] = Math.round(b * alpha + pixels[idx + 2] * inv);
  pixels[idx + 3] = Math.min(255, Math.round(a + pixels[idx + 3] * inv));
}

function pointInRoundedRectDist(
  px: number,
  py: number,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): number {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const halfW = w / 2 - radius;
  const halfH = h / 2 - radius;
  const dx = Math.max(Math.abs(px - cx) - halfW, 0);
  const dy = Math.max(Math.abs(py - cy) - halfH, 0);
  return Math.hypot(dx, dy) - radius;
}

function fillGradientRoundedBox(
  pixels: Uint8Array,
  size: number,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  topColor: Rgb,
  botColor: Rgb,
  alpha = 255
) {
  const x0 = Math.max(0, Math.floor(x - 1));
  const y0 = Math.max(0, Math.floor(y - 1));
  const x1 = Math.min(size, Math.ceil(x + w + 1));
  const y1 = Math.min(size, Math.ceil(y + h + 1));
  for (let py = y0; py < y1; py++) {
    const t = Math.max(0, Math.min(1, (py - y) / Math.max(1, h)));
    const col = lerpRgb(topColor, botColor, t);
    for (let px = x0; px < x1; px++) {
      const d = pointInRoundedRectDist(px + 0.5, py + 0.5, x, y, w, h, radius);
      if (d <= 0.7) {
        const cov = d <= -0.5 ? 1 : Math.max(0, Math.min(1, 0.5 - d));
        blendPixel(pixels, size, size, px, py, col.r, col.g, col.b, Math.round(alpha * cov));
      }
    }
  }
}

function fillCircleAa(
  pixels: Uint8Array,
  size: number,
  cx: number,
  cy: number,
  radius: number,
  color: Rgb,
  alpha = 255
) {
  const x0 = Math.max(0, Math.floor(cx - radius - 2));
  const y0 = Math.max(0, Math.floor(cy - radius - 2));
  const x1 = Math.min(size, Math.ceil(cx + radius + 2));
  const y1 = Math.min(size, Math.ceil(cy + radius + 2));
  for (let py = y0; py < y1; py++) {
    for (let px = x0; px < x1; px++) {
      const d = Math.hypot(px + 0.5 - cx, py + 0.5 - cy) - radius;
      if (d <= 0.7) {
        const cov = d <= -0.5 ? 1 : Math.max(0, Math.min(1, 0.5 - d));
        blendPixel(pixels, size, size, px, py, color.r, color.g, color.b, Math.round(alpha * cov));
      }
    }
  }
}

function strokeCircleAa(
  pixels: Uint8Array,
  size: number,
  cx: number,
  cy: number,
  radius: number,
  thickness: number,
  color: Rgb,
  alpha = 255
) {
  const half = thickness / 2;
  const x0 = Math.max(0, Math.floor(cx - radius - half - 2));
  const y0 = Math.max(0, Math.floor(cy - radius - half - 2));
  const x1 = Math.min(size, Math.ceil(cx + radius + half + 2));
  const y1 = Math.min(size, Math.ceil(cy + radius + half + 2));
  for (let py = y0; py < y1; py++) {
    for (let px = x0; px < x1; px++) {
      const d = Math.abs(Math.hypot(px + 0.5 - cx, py + 0.5 - cy) - radius) - half;
      if (d <= 0.7) {
        const cov = d <= -0.5 ? 1 : Math.max(0, Math.min(1, 0.5 - d));
        blendPixel(pixels, size, size, px, py, color.r, color.g, color.b, Math.round(alpha * cov));
      }
    }
  }
}

function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const wx = px - x1;
  const wy = py - y1;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 1e-6) return Math.hypot(wx, wy);
  const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / lenSq));
  return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy));
}

function drawCapsuleAa(
  pixels: Uint8Array,
  size: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  radius: number,
  color: Rgb,
  alpha = 255
) {
  const pad = radius + 2;
  const minX = Math.max(0, Math.floor(Math.min(x1, x2) - pad));
  const maxX = Math.min(size, Math.ceil(Math.max(x1, x2) + pad));
  const minY = Math.max(0, Math.floor(Math.min(y1, y2) - pad));
  const maxY = Math.min(size, Math.ceil(Math.max(y1, y2) + pad));
  for (let py = minY; py < maxY; py++) {
    for (let px = minX; px < maxX; px++) {
      const d = distToSegment(px + 0.5, py + 0.5, x1, y1, x2, y2) - radius;
      if (d <= 0.7) {
        const cov = d <= -0.5 ? 1 : Math.max(0, Math.min(1, 0.5 - d));
        blendPixel(pixels, size, size, px, py, color.r, color.g, color.b, Math.round(alpha * cov));
      }
    }
  }
}

function fillPolygonAa(
  pixels: Uint8Array,
  size: number,
  pts: Array<[number, number]>,
  topColor: Rgb,
  botColor: Rgb,
  alpha = 255,
  rimColor?: Rgb,
  rimThickness = 2.0
) {
  if (pts.length < 3) return;
  let minX = size;
  let minY = size;
  let maxX = 0;
  let maxY = 0;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  const x0 = Math.max(0, Math.floor(minX - rimThickness - 2));
  const y0 = Math.max(0, Math.floor(minY - rimThickness - 2));
  const x1 = Math.min(size, Math.ceil(maxX + rimThickness + 2));
  const y1 = Math.min(size, Math.ceil(maxY + rimThickness + 2));
  const heightSpan = Math.max(1, maxY - minY);

  for (let py = y0; py < y1; py++) {
    const t = Math.max(0, Math.min(1, (py - minY) / heightSpan));
    const fillCol = lerpRgb(topColor, botColor, t);
    for (let px = x0; px < x1; px++) {
      const cx = px + 0.5;
      const cy = py + 0.5;
      let inside = false;
      let minEdgeDist = 1e9;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i];
        const [xj, yj] = pts[j];
        const intersect = yi > cy !== yj > cy && cx < ((xj - xi) * (cy - yi)) / (yj - yi + 1e-9) + xi;
        if (intersect) inside = !inside;
        const ed = distToSegment(cx, cy, xi, yi, xj, yj);
        if (ed < minEdgeDist) minEdgeDist = ed;
      }

      const sd = inside ? -minEdgeDist : minEdgeDist;
      if (sd <= 0.7) {
        const cov = sd <= -0.5 ? 1 : Math.max(0, Math.min(1, 0.5 - sd));
        const col = rimColor && sd > -rimThickness ? rimColor : fillCol;
        blendPixel(pixels, size, size, px, py, col.r, col.g, col.b, Math.round(alpha * cov));
      }
    }
  }
}

function drawRadialGlow(
  pixels: Uint8Array,
  size: number,
  cx: number,
  cy: number,
  radius: number,
  color: Rgb,
  peakAlpha: number
) {
  const x0 = Math.max(0, Math.floor(cx - radius));
  const y0 = Math.max(0, Math.floor(cy - radius));
  const x1 = Math.min(size, Math.ceil(cx + radius));
  const y1 = Math.min(size, Math.ceil(cy + radius));
  for (let py = y0; py < y1; py++) {
    for (let px = x0; px < x1; px++) {
      const dist = Math.hypot(px + 0.5 - cx, py + 0.5 - cy);
      if (dist >= radius) continue;
      const falloff = Math.pow(1 - dist / radius, 2.1);
      const a = Math.round(peakAlpha * falloff);
      if (a > 0) blendPixel(pixels, size, size, px, py, color.r, color.g, color.b, a);
    }
  }
}

function drawFourPointStarAa(
  pixels: Uint8Array,
  size: number,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  color: Rgb,
  alpha = 240
) {
  const pts: Array<[number, number]> = [
    [cx, cy - outerR],
    [cx + innerR, cy - innerR],
    [cx + outerR, cy],
    [cx + innerR, cy + innerR],
    [cx, cy + outerR],
    [cx - innerR, cy + innerR],
    [cx - outerR, cy],
    [cx - innerR, cy - innerR],
  ];
  fillPolygonAa(pixels, size, pts, { r: 255, g: 255, b: 255 }, color, alpha);
}

// High-precision smooth multi-point vector glyphs supporting Uppercase, Lowercase, Digits, and Symbols
// Eliminates ugly 5x7 staircase blocks in both 512x512 PNG (SDF anti-aliased capsules) and .TGS Lottie!
const VECTOR_GLYPHS: Record<string, Array<Array<[number, number]>>> = {
  A: [[[0.06, 1], [0.5, 0], [0.94, 1]], [[0.22, 0.65], [0.78, 0.65]]],
  B: [
    [[0.1, 1], [0.1, 0], [0.64, 0], [0.88, 0.12], [0.88, 0.34], [0.64, 0.47], [0.1, 0.47]],
    [[0.64, 0.47], [0.92, 0.6], [0.92, 0.85], [0.66, 1], [0.1, 1]],
  ],
  C: [[[0.92, 0.2], [0.72, 0.02], [0.34, 0.02], [0.12, 0.22], [0.08, 0.5], [0.12, 0.78], [0.34, 0.98], [0.72, 0.98], [0.92, 0.8]]],
  D: [[[0.1, 0], [0.1, 1], [0.6, 1], [0.88, 0.8], [0.94, 0.5], [0.88, 0.2], [0.6, 0], [0.1, 0]]],
  E: [[[0.9, 0.02], [0.12, 0.02], [0.12, 0.98], [0.9, 0.98]], [[0.12, 0.49], [0.74, 0.49]]],
  F: [[[0.9, 0.02], [0.12, 0.02], [0.12, 1]], [[0.12, 0.5], [0.74, 0.5]]],
  G: [[[0.9, 0.18], [0.68, 0.02], [0.34, 0.02], [0.12, 0.22], [0.08, 0.5], [0.12, 0.78], [0.34, 0.98], [0.74, 0.98], [0.92, 0.76], [0.92, 0.54], [0.54, 0.54]]],
  H: [[[0.1, 0], [0.1, 1]], [[0.9, 0], [0.9, 1]], [[0.1, 0.5], [0.9, 0.5]]],
  I: [[[0.26, 0.02], [0.74, 0.02]], [[0.5, 0.02], [0.5, 0.98]], [[0.26, 0.98], [0.74, 0.98]]],
  J: [[[0.82, 0], [0.82, 0.74], [0.68, 0.94], [0.38, 0.98], [0.14, 0.84]]],
  K: [[[0.12, 0], [0.12, 1]], [[0.9, 0], [0.14, 0.52], [0.9, 1]]],
  L: [[[0.14, 0], [0.14, 0.98], [0.9, 0.98]]],
  M: [[[0.08, 1], [0.08, 0], [0.5, 0.58], [0.92, 0], [0.92, 1]]],
  N: [[[0.12, 1], [0.12, 0], [0.88, 1], [0.88, 0]]],
  O: [[[0.5, 0.02], [0.8, 0.1], [0.94, 0.34], [0.94, 0.66], [0.8, 0.9], [0.5, 0.98], [0.2, 0.9], [0.06, 0.66], [0.06, 0.34], [0.2, 0.1], [0.5, 0.02]]],
  P: [[[0.12, 1], [0.12, 0], [0.68, 0], [0.92, 0.14], [0.92, 0.38], [0.68, 0.52], [0.12, 0.52]]],
  Q: [[[0.5, 0.02], [0.8, 0.1], [0.94, 0.34], [0.94, 0.66], [0.8, 0.9], [0.5, 0.98], [0.2, 0.9], [0.06, 0.66], [0.06, 0.34], [0.2, 0.1], [0.5, 0.02]], [[0.58, 0.66], [0.96, 1.02]]],
  R: [[[0.12, 1], [0.12, 0], [0.68, 0], [0.92, 0.14], [0.92, 0.38], [0.68, 0.52], [0.12, 0.52]], [[0.56, 0.52], [0.92, 1]]],
  S: [[[0.88, 0.16], [0.66, 0.02], [0.34, 0.02], [0.12, 0.16], [0.12, 0.36], [0.36, 0.48], [0.7, 0.54], [0.9, 0.68], [0.9, 0.86], [0.66, 0.98], [0.32, 0.98], [0.1, 0.84]]],
  T: [[[0.06, 0.02], [0.94, 0.02]], [[0.5, 0.02], [0.5, 1]]],
  U: [[[0.1, 0], [0.1, 0.72], [0.26, 0.94], [0.5, 0.98], [0.74, 0.94], [0.9, 0.72], [0.9, 0]]],
  V: [[[0.08, 0], [0.5, 1], [0.92, 0]]],
  W: [[[0.04, 0], [0.24, 1], [0.5, 0.42], [0.76, 1], [0.96, 0]]],
  X: [[[0.1, 0], [0.9, 1]], [[0.9, 0], [0.1, 1]]],
  Y: [[[0.08, 0], [0.5, 0.52], [0.92, 0]], [[0.5, 0.52], [0.5, 1]]],
  Z: [[[0.1, 0.02], [0.9, 0.02], [0.1, 0.98], [0.9, 0.98]]],

  // Clean sleek lowercase letters so `@TraderOnlineluter` reads naturally with premium kerning
  a: [[[0.2, 0.38], [0.54, 0.3], [0.84, 0.42], [0.84, 0.98]], [[0.84, 0.62], [0.36, 0.62], [0.14, 0.76], [0.22, 0.96], [0.58, 0.98], [0.84, 0.84]]],
  b: [[[0.14, 0], [0.14, 0.98]], [[0.14, 0.46], [0.46, 0.32], [0.78, 0.38], [0.9, 0.64], [0.78, 0.92], [0.46, 0.98], [0.14, 0.84]]],
  c: [[[0.86, 0.44], [0.64, 0.32], [0.34, 0.34], [0.14, 0.52], [0.14, 0.78], [0.34, 0.96], [0.64, 0.98], [0.86, 0.86]]],
  d: [[[0.86, 0], [0.86, 0.98]], [[0.86, 0.46], [0.54, 0.32], [0.22, 0.38], [0.1, 0.64], [0.22, 0.92], [0.54, 0.98], [0.86, 0.84]]],
  e: [[[0.14, 0.64], [0.88, 0.64], [0.86, 0.44], [0.64, 0.32], [0.34, 0.34], [0.14, 0.54], [0.14, 0.8], [0.38, 0.98], [0.7, 0.98], [0.86, 0.88]]],
  f: [[[0.78, 0.06], [0.54, 0.02], [0.4, 0.14], [0.4, 0.98]], [[0.18, 0.38], [0.72, 0.38]]],
  g: [[[0.86, 0.34], [0.86, 0.96], [0.64, 1.14], [0.32, 1.14], [0.16, 1.04]], [[0.86, 0.48], [0.56, 0.32], [0.24, 0.38], [0.12, 0.62], [0.24, 0.88], [0.56, 0.94], [0.86, 0.78]]],
  h: [[[0.14, 0], [0.14, 0.98]], [[0.14, 0.52], [0.42, 0.32], [0.74, 0.36], [0.86, 0.54], [0.86, 0.98]]],
  i: [[[0.5, 0.08], [0.5, 0.14]], [[0.5, 0.34], [0.5, 0.98]]],
  j: [[[0.66, 0.08], [0.66, 0.14]], [[0.66, 0.34], [0.66, 0.98], [0.48, 1.14], [0.24, 1.1]]],
  k: [[[0.16, 0], [0.16, 0.98]], [[0.84, 0.34], [0.18, 0.66], [0.86, 0.98]]],
  l: [[[0.44, 0.02], [0.44, 0.88], [0.62, 0.98]]],
  m: [[[0.08, 0.98], [0.08, 0.34]], [[0.08, 0.48], [0.3, 0.32], [0.5, 0.48], [0.5, 0.98]], [[0.5, 0.48], [0.72, 0.32], [0.92, 0.48], [0.92, 0.98]]],
  n: [[[0.16, 0.98], [0.16, 0.34]], [[0.16, 0.5], [0.44, 0.32], [0.74, 0.36], [0.86, 0.54], [0.86, 0.98]]],
  o: [[[0.5, 0.32], [0.78, 0.4], [0.9, 0.64], [0.78, 0.9], [0.5, 0.98], [0.22, 0.9], [0.1, 0.64], [0.22, 0.4], [0.5, 0.32]]],
  p: [[[0.14, 0.34], [0.14, 1.16]], [[0.14, 0.48], [0.46, 0.32], [0.78, 0.38], [0.9, 0.64], [0.78, 0.9], [0.46, 0.96], [0.14, 0.82]]],
  q: [[[0.86, 0.34], [0.86, 1.16]], [[0.86, 0.48], [0.54, 0.32], [0.22, 0.38], [0.1, 0.64], [0.22, 0.9], [0.54, 0.96], [0.86, 0.82]]],
  r: [[[0.2, 0.98], [0.2, 0.34]], [[0.2, 0.54], [0.46, 0.34], [0.76, 0.34], [0.86, 0.44]]],
  s: [[[0.84, 0.4], [0.58, 0.32], [0.26, 0.36], [0.18, 0.5], [0.42, 0.62], [0.76, 0.7], [0.86, 0.84], [0.64, 0.98], [0.3, 0.98], [0.14, 0.88]]],
  t: [[[0.44, 0.06], [0.44, 0.86], [0.6, 0.98], [0.8, 0.96]], [[0.18, 0.36], [0.74, 0.36]]],
  u: [[[0.14, 0.34], [0.14, 0.78], [0.32, 0.96], [0.62, 0.96], [0.86, 0.76]], [[0.86, 0.34], [0.86, 0.98]]],
  v: [[[0.1, 0.34], [0.5, 0.98], [0.9, 0.34]]],
  w: [[[0.06, 0.34], [0.26, 0.98], [0.5, 0.52], [0.74, 0.98], [0.94, 0.34]]],
  x: [[[0.14, 0.34], [0.86, 0.98]], [[0.86, 0.34], [0.14, 0.98]]],
  y: [[[0.14, 0.34], [0.5, 0.94]], [[0.86, 0.34], [0.38, 1.16], [0.18, 1.16]]],
  z: [[[0.14, 0.34], [0.86, 0.34], [0.14, 0.98], [0.86, 0.98]]],

  '0': [[[0.5, 0.02], [0.8, 0.1], [0.92, 0.34], [0.92, 0.66], [0.8, 0.9], [0.5, 0.98], [0.2, 0.9], [0.08, 0.66], [0.08, 0.34], [0.2, 0.1], [0.5, 0.02]], [[0.24, 0.78], [0.76, 0.22]]],
  '1': [[[0.26, 0.22], [0.54, 0.02], [0.54, 0.98]], [[0.22, 0.98], [0.84, 0.98]]],
  '2': [[[0.12, 0.22], [0.32, 0.04], [0.68, 0.04], [0.88, 0.2], [0.88, 0.4], [0.54, 0.66], [0.12, 0.98], [0.92, 0.98]]],
  '3': [[[0.16, 0.14], [0.46, 0.02], [0.78, 0.08], [0.88, 0.26], [0.68, 0.46], [0.42, 0.48]], [[0.68, 0.48], [0.9, 0.68], [0.8, 0.9], [0.48, 0.98], [0.14, 0.86]]],
  '4': [[[0.74, 0.98], [0.74, 0.02], [0.1, 0.68], [0.94, 0.68]]],
  '5': [[[0.86, 0.02], [0.2, 0.02], [0.16, 0.44], [0.62, 0.42], [0.88, 0.58], [0.88, 0.82], [0.64, 0.98], [0.28, 0.98], [0.12, 0.86]]],
  '6': [[[0.8, 0.1], [0.54, 0.02], [0.24, 0.12], [0.1, 0.42], [0.1, 0.78], [0.34, 0.98], [0.68, 0.98], [0.88, 0.78], [0.84, 0.54], [0.54, 0.44], [0.12, 0.54]]],
  '7': [[[0.1, 0.02], [0.9, 0.02], [0.36, 0.98]]],
  '8': [
    [[0.5, 0.46], [0.2, 0.34], [0.18, 0.14], [0.5, 0.02], [0.82, 0.14], [0.8, 0.34], [0.5, 0.46]],
    [[0.5, 0.46], [0.14, 0.62], [0.14, 0.84], [0.5, 0.98], [0.86, 0.84], [0.86, 0.62], [0.5, 0.46]],
  ],
  '9': [[[0.88, 0.44], [0.46, 0.54], [0.16, 0.42], [0.12, 0.18], [0.4, 0.02], [0.74, 0.04], [0.9, 0.28], [0.9, 0.72], [0.66, 0.96], [0.28, 0.98], [0.16, 0.88]]],
  '@': [
    [[0.74, 0.68], [0.74, 0.36], [0.46, 0.3], [0.3, 0.48], [0.42, 0.72], [0.74, 0.7], [0.9, 0.64], [0.96, 0.36], [0.72, 0.08], [0.32, 0.06], [0.08, 0.32], [0.06, 0.68], [0.3, 0.94], [0.76, 0.96]],
  ],
  '/': [[[0.18, 0.98], [0.82, 0.02]]],
  '!': [[[0.5, 0.02], [0.5, 0.66]], [[0.5, 0.9], [0.5, 0.98]]],
  '.': [[[0.45, 0.9], [0.55, 0.96]]],
  '-': [[[0.18, 0.52], [0.82, 0.52]]],
  '_': [[[0.06, 0.98], [0.94, 0.98]]],
  '$': [[[0.82, 0.18], [0.48, 0.08], [0.18, 0.26], [0.46, 0.48], [0.82, 0.7], [0.5, 0.9], [0.18, 0.78]], [[0.5, 0], [0.5, 1]]],
  '+': [[[0.5, 0.2], [0.5, 0.8]], [[0.18, 0.5], [0.82, 0.5]]],
  '%': [[[0.18, 0.88], [0.82, 0.12]], [[0.2, 0.18], [0.32, 0.18]], [[0.68, 0.82], [0.8, 0.82]]],
  ':': [[[0.48, 0.34], [0.52, 0.38]], [[0.48, 0.82], [0.52, 0.86]]],
};

function resolveGlyph(ch: string): Array<Array<[number, number]>> | null {
  if (VECTOR_GLYPHS[ch]) return VECTOR_GLYPHS[ch];
  const up = ch.toUpperCase();
  if (VECTOR_GLYPHS[up]) return VECTOR_GLYPHS[up];
  return null;
}

function measureTextAdvance(charW: number, gap: number, text: string): number {
  if (!text) return 0;
  return text.length * charW + Math.max(0, text.length - 1) * gap;
}

function drawSmoothVectorText(
  pixels: Uint8Array,
  size: number,
  text: string,
  centerX: number,
  centerY: number,
  charW: number,
  charH: number,
  gap: number,
  strokeRadius: number,
  color: Rgb,
  outlineColor?: Rgb,
  topGradColor?: Rgb
) {
  const clean = text.trim();
  if (!clean) return;
  const totalW = measureTextAdvance(charW, gap, clean);
  const startX = centerX - totalW / 2;
  const topY = centerY - charH / 2;
  const step = charW + gap;

  if (outlineColor) {
    for (let idx = 0; idx < clean.length; idx++) {
      const ch = clean[idx];
      if (ch === ' ') continue;
      const strokes = resolveGlyph(ch);
      if (!strokes) continue;
      const ox = startX + idx * step;
      for (const poly of strokes) {
        for (let p = 0; p < poly.length - 1; p++) {
          const [nx1, ny1] = poly[p];
          const [nx2, ny2] = poly[p + 1];
          drawCapsuleAa(
            pixels,
            size,
            ox + nx1 * charW + 1.4,
            topY + ny1 * charH + 1.8,
            ox + nx2 * charW + 1.4,
            topY + ny2 * charH + 1.8,
            strokeRadius + 1.4,
            outlineColor,
            215
          );
        }
      }
    }
  }

  for (let idx = 0; idx < clean.length; idx++) {
    const ch = clean[idx];
    if (ch === ' ') continue;
    const strokes = resolveGlyph(ch);
    if (!strokes) continue;
    const ox = startX + idx * step;
    for (const poly of strokes) {
      if (poly.length === 1) {
        const [nx, ny] = poly[0];
        fillCircleAa(pixels, size, ox + nx * charW, topY + ny * charH, strokeRadius, color, 255);
        continue;
      }
      for (let p = 0; p < poly.length - 1; p++) {
        const [nx1, ny1] = poly[p];
        const [nx2, ny2] = poly[p + 1];
        const midY = (ny1 + ny2) * 0.5;
        const strokeCol = topGradColor ? lerpRgb(topGradColor, color, Math.max(0, Math.min(1, midY))) : color;
        drawCapsuleAa(
          pixels,
          size,
          ox + nx1 * charW,
          topY + ny1 * charH,
          ox + nx2 * charW,
          topY + ny2 * charH,
          strokeRadius,
          strokeCol,
          255
        );
      }
    }
  }
}

function drawCrownEmblemPng(
  pixels: Uint8Array,
  size: number,
  cx: number,
  cy: number,
  themeAccent: Rgb
) {
  drawRadialGlow(pixels, size, cx, cy, 80, themeAccent, 85);
  const crownPts: Array<[number, number]> = [
    [cx - 48, cy + 20],
    [cx - 56, cy - 22],
    [cx - 24, cy + 0],
    [cx, cy - 36],
    [cx + 24, cy + 0],
    [cx + 56, cy - 22],
    [cx + 48, cy + 20],
  ];
  fillPolygonAa(
    pixels,
    size,
    crownPts,
    { r: 254, g: 243, b: 199 },
    { r: 217, g: 119, b: 6 },
    255,
    { r: 120, g: 53, b: 15 },
    2.2
  );
  fillGradientRoundedBox(
    pixels,
    size,
    cx - 48,
    cy + 20,
    96,
    13,
    6,
    { r: 251, g: 191, b: 36 },
    { r: 180, g: 83, b: 9 },
    255
  );
  // Gems on crown peaks
  fillCircleAa(pixels, size, cx, cy - 38, 6.5, { r: 244, g: 63, b: 94 }, 255);
  fillCircleAa(pixels, size, cx - 56, cy - 24, 5, { r: 56, g: 189, b: 248 }, 255);
  fillCircleAa(pixels, size, cx + 56, cy - 24, 5, { r: 16, g: 185, b: 129 }, 255);
  fillCircleAa(pixels, size, cx, cy + 7, 5, { r: 255, g: 255, b: 255 }, 210);
}

function drawSniperEmblemPng(
  pixels: Uint8Array,
  size: number,
  cx: number,
  cy: number,
  dirColor: Rgb,
  direction: SignalDirection
) {
  drawRadialGlow(pixels, size, cx, cy, 82, dirColor, 95);
  strokeCircleAa(pixels, size, cx, cy, 42, 4.5, dirColor, 240);
  strokeCircleAa(pixels, size, cx, cy, 24, 2.5, { r: 226, g: 232, b: 240 }, 200);
  // Crosshair ticks
  drawCapsuleAa(pixels, size, cx - 54, cy, cx - 32, cy, 2.6, dirColor, 245);
  drawCapsuleAa(pixels, size, cx + 32, cy, cx + 54, cy, 2.6, dirColor, 245);
  drawCapsuleAa(pixels, size, cx, cy - 54, cx, cy - 32, 2.6, dirColor, 245);
  drawCapsuleAa(pixels, size, cx, cy + 32, cx, cy + 54, 2.6, dirColor, 245);
  // Bold momentum arrow inside reticle
  const arrowPts: Array<[number, number]> =
    direction === 'PUT'
      ? [
          [cx, cy + 16],
          [cx - 17, cy - 10],
          [cx - 6, cy - 10],
          [cx - 6, cy - 20],
          [cx + 6, cy - 20],
          [cx + 6, cy - 10],
          [cx + 17, cy - 10],
        ]
      : [
          [cx, cy - 18],
          [cx - 17, cy + 8],
          [cx - 6, cy + 8],
          [cx - 6, cy + 18],
          [cx + 6, cy + 18],
          [cx + 6, cy + 8],
          [cx + 17, cy + 8],
        ];
  fillPolygonAa(pixels, size, arrowPts, { r: 255, g: 255, b: 255 }, dirColor, 255);
}

function drawTrophyEmblemPng(
  pixels: Uint8Array,
  size: number,
  cx: number,
  cy: number,
  accent: Rgb
) {
  drawRadialGlow(pixels, size, cx, cy, 82, { r: 250, g: 204, b: 21 }, 95);
  // Left & Right handles
  strokeCircleAa(pixels, size, cx - 30, cy - 10, 14, 4.5, { r: 245, g: 158, b: 11 }, 240);
  strokeCircleAa(pixels, size, cx + 30, cy - 10, 14, 4.5, { r: 245, g: 158, b: 11 }, 240);
  // Trophy chalice cup
  const cupPts: Array<[number, number]> = [
    [cx - 32, cy - 30],
    [cx + 32, cy - 30],
    [cx + 22, cy + 6],
    [cx + 7, cy + 14],
    [cx - 7, cy + 14],
    [cx - 22, cy + 6],
  ];
  fillPolygonAa(
    pixels,
    size,
    cupPts,
    { r: 254, g: 243, b: 199 },
    { r: 217, g: 119, b: 6 },
    255,
    { r: 120, g: 53, b: 15 },
    2.0
  );
  // Stem & Base
  fillGradientRoundedBox(pixels, size, cx - 7, cy + 12, 14, 16, 3, { r: 245, g: 158, b: 11 }, { r: 180, g: 83, b: 9 });
  fillGradientRoundedBox(pixels, size, cx - 26, cy + 26, 52, 11, 5, { r: 253, g: 224, b: 71 }, { r: 180, g: 83, b: 9 });
  drawFourPointStarAa(pixels, size, cx, cy - 12, 11, 4, accent, 255);
}

function drawDiamondEmblemPng(
  pixels: Uint8Array,
  size: number,
  cx: number,
  cy: number,
  accent: Rgb,
  glow: Rgb
) {
  drawRadialGlow(pixels, size, cx, cy, 85, glow, 100);
  strokeCircleAa(pixels, size, cx, cy, 46, 2.2, accent, 140);
  const outerDiamond: Array<[number, number]> = [
    [cx - 28, cy - 28],
    [cx + 28, cy - 28],
    [cx + 46, cy - 6],
    [cx, cy + 36],
    [cx - 46, cy - 6],
  ];
  fillPolygonAa(
    pixels,
    size,
    outerDiamond,
    { r: 224, g: 242, b: 254 },
    { r: 37, g: 99, b: 235 },
    255,
    { r: 255, g: 255, b: 255 },
    2.2
  );
  const topFacet: Array<[number, number]> = [
    [cx - 18, cy - 28],
    [cx + 18, cy - 28],
    [cx + 22, cy - 6],
    [cx - 22, cy - 6],
  ];
  fillPolygonAa(pixels, size, topFacet, { r: 255, g: 255, b: 255 }, { r: 125, g: 211, b: 252 }, 220);
  const centerDown: Array<[number, number]> = [
    [cx - 22, cy - 6],
    [cx + 22, cy - 6],
    [cx, cy + 34],
  ];
  fillPolygonAa(pixels, size, centerDown, { r: 186, g: 230, b: 253 }, { r: 14, g: 165, b: 233 }, 235);
}

export interface CustomStickerRenderOptions {
  variant?: StickerVariant;
  theme?: StickerTheme;
  artStyle?: StickerArtStyle;
  brandHandle?: string;
  badgeTitle?: string;
  badgeSubtitle?: string;
  pairText?: string;
  direction?: SignalDirection;
}

/**
 * Renders a luxury 512x512 RGBA transparent-corner die-cut Telegram custom sticker PNG
 * with anti-aliased smooth vector typography, sculpted emblem art, metallic framing, and
 * @TraderOnlineluter branding. Strictly under Telegram's 512KB PNG sticker limit.
 */
export function renderCustomBrandedStickerPng(options: CustomStickerRenderOptions = {}): Buffer {
  const size = 512;
  const pixels = new Uint8Array(size * size * 4);

  const variant: StickerVariant = options.variant ?? 'signal';
  const theme = STICKER_THEMES[options.theme ?? 'gold'];
  const artStyle: StickerArtStyle = options.artStyle ?? 'crown_vip';
  const direction: SignalDirection = options.direction ?? 'CALL';
  const brandHandle = (options.brandHandle || '@TraderOnlineluter').trim().slice(0, 24);
  const badgeTitle = (options.badgeTitle || 'VIP SNIPER').trim().slice(0, 18);
  const badgeSubtitle = (options.badgeSubtitle || '50START REAL').trim().slice(0, 18);

  const dirColor: Rgb =
    variant === 'direct_win' || (variant === 'signal' && direction === 'CALL')
      ? { r: 52, g: 211, b: 153 }
      : variant === 'mtg_win'
      ? { r: 56, g: 189, b: 248 }
      : variant === 'signal' && direction === 'PUT'
      ? { r: 251, g: 113, b: 133 }
      : theme.accent;

  // 1. Die-cut white Telegram sticker rim + metallic gradient bezel + obsidian radial spotlight card
  for (let py = 0; py < size; py++) {
    const tY = py / size;
    const metalBorder = lerpRgb(theme.borderTop, theme.borderBot, tY);
    const bgBase = lerpRgb(theme.topBg, theme.botBg, tY);
    for (let px = 0; px < size; px++) {
      const dist = pointInRoundedRectDist(px + 0.5, py + 0.5, 18, 18, 476, 476, 98);
      if (dist > 0.7) continue;

      const alpha = dist <= -0.5 ? 255 : Math.max(0, Math.min(255, Math.round((0.7 - dist) * 215)));
      let r = bgBase.r;
      let g = bgBase.g;
      let b = bgBase.b;

      if (dist > -10) {
        r = 250;
        g = 252;
        b = 255;
      } else if (dist > -13) {
        r = 20;
        g = 24;
        b = 38;
      } else if (dist > -22) {
        r = metalBorder.r;
        g = metalBorder.g;
        b = metalBorder.b;
      } else if (dist > -25) {
        r = theme.accent.r;
        g = theme.accent.g;
        b = theme.accent.b;
      } else {
        // Subtle radial spotlight behind emblem + diagonal glass highlight
        const dCenter = Math.hypot(px - 256, py - 196) / 260;
        const spot = Math.max(0, 1 - dCenter);
        r = Math.min(255, Math.round(bgBase.r + theme.glow.r * 0.14 * spot));
        g = Math.min(255, Math.round(bgBase.g + theme.glow.g * 0.14 * spot));
        b = Math.min(255, Math.round(bgBase.b + theme.glow.b * 0.14 * spot));

        // Clean diagonal crystal sheen band
        const diag = px * 0.85 - py + 115;
        if (diag > 0 && diag < 72) {
          const sheen = Math.sin((diag / 72) * Math.PI) * 22;
          r = Math.min(255, Math.round(r + sheen));
          g = Math.min(255, Math.round(g + sheen));
          b = Math.min(255, Math.round(b + sheen + 4));
        }
      }

      const idx = (py * size + px) * 4;
      pixels[idx] = r;
      pixels[idx + 1] = g;
      pixels[idx + 2] = b;
      pixels[idx + 3] = alpha;
    }
  }

  // 2. Crisp 4-point twinkling star accents
  drawFourPointStarAa(pixels, size, 88, 128, 14, 4.2, theme.accent, 235);
  drawFourPointStarAa(pixels, size, 424, 128, 14, 4.2, theme.accent, 235);
  drawFourPointStarAa(pixels, size, 78, 304, 10, 3.2, theme.accent, 195);
  drawFourPointStarAa(pixels, size, 434, 304, 10, 3.2, theme.accent, 195);

  // 3. Top Ribbon Pill (smooth vector lettering)
  fillGradientRoundedBox(pixels, size, 118, 48, 276, 44, 22, theme.handleBorder, theme.borderBot, 255);
  fillGradientRoundedBox(pixels, size, 121, 51, 270, 38, 19, theme.pillBgTop, theme.pillBgBot, 255);
  const badgeCharW = badgeTitle.length > 13 ? 11 : 13;
  drawSmoothVectorText(pixels, size, badgeTitle.toUpperCase(), 256, 70, badgeCharW, 18, 4, 2.1, theme.pillText);

  // 4. Sculpted Central Artwork Emblem + Compact Mini Candlestick Accent Flanks
  if (artStyle === 'sniper_bull') {
    drawSniperEmblemPng(pixels, size, 256, 152, dirColor, direction);
  } else if (artStyle === 'trophy_boom') {
    drawTrophyEmblemPng(pixels, size, 256, 152, theme.accent);
  } else if (artStyle === 'diamond_pro') {
    drawDiamondEmblemPng(pixels, size, 256, 152, theme.accent, theme.glow);
  } else {
    drawCrownEmblemPng(pixels, size, 256, 150, theme.accent);
  }

  // Symmetrical subtle flanking micro-candlesticks on left & right of emblem
  const leftCandles = [
    { x: 112, y: 146, h: 24, bull: false },
    { x: 138, y: 134, h: 32, bull: true },
  ];
  const rightCandles = [
    { x: 356, y: 134, h: 32, bull: true },
    { x: 382, y: 124, h: 38, bull: variant === 'signal' && direction === 'PUT' ? false : true },
  ];
  for (const bar of [...leftCandles, ...rightCandles]) {
    const colTop: Rgb = bar.bull ? { r: 110, g: 231, b: 183 } : { r: 253, g: 164, b: 175 };
    const colBot: Rgb = bar.bull ? { r: 5, g: 150, b: 105 } : { r: 225, g: 29, b: 72 };
    fillGradientRoundedBox(pixels, size, bar.x + 6, bar.y - 8, 3, bar.h + 16, 1.5, colTop, colBot, 210);
    fillGradientRoundedBox(pixels, size, bar.x, bar.y, 15, bar.h, 4, colTop, colBot, 245);
  }

  // 5. Bold Smooth Anti-Aliased Hero Typography (e.g. CALL UP!, DIRECT WIN)
  const heroText =
    variant === 'direct_win'
      ? 'DIRECT WIN'
      : variant === 'mtg_win'
      ? 'MTG WIN!'
      : variant === 'vip_desk'
      ? 'VIP DESK'
      : direction === 'CALL'
      ? 'CALL UP!'
      : 'PUT DOWN!';

  const heroCharW = heroText.length > 8 ? 26 : 30;
  const heroGap = heroText.length > 8 ? 6 : 8;
  drawSmoothVectorText(
    pixels,
    size,
    heroText,
    256,
    236,
    heroCharW,
    46,
    heroGap,
    4.6,
    dirColor,
    { r: 5, g: 8, b: 18 },
    { r: 255, g: 255, b: 255 }
  );

  // 6. Glassmorphic Pair / Real Promo Pill
  const midLine = (options.pairText || badgeSubtitle).trim().slice(0, 18);
  fillGradientRoundedBox(
    pixels,
    size,
    120,
    280,
    272,
    40,
    20,
    { r: 51, g: 65, b: 85 },
    { r: 15, g: 23, b: 42 },
    230
  );
  fillGradientRoundedBox(
    pixels,
    size,
    122,
    282,
    268,
    36,
    18,
    { r: 26, g: 36, b: 58 },
    { r: 12, g: 18, b: 34 },
    245
  );
  const midCharW = midLine.length > 14 ? 11 : 13;
  drawSmoothVectorText(
    pixels,
    size,
    midLine,
    256,
    300,
    midCharW,
    18,
    3.5,
    2.0,
    { r: 241, g: 245, b: 249 },
    { r: 4, g: 8, b: 18 }
  );

  // 7. Prominent Metallic Brand Shield for @TraderOnlineluter
  fillGradientRoundedBox(pixels, size, 48, 340, 416, 108, 32, theme.handleBorder, theme.borderBot, 255);
  fillGradientRoundedBox(pixels, size, 52, 344, 408, 100, 28, theme.handleBgTop, theme.handleBgBot, 255);
  // Subtle top highlight stripe inside banner
  fillGradientRoundedBox(pixels, size, 64, 347, 384, 16, 8, { r: 255, g: 255, b: 255 }, theme.handleBgTop, 55);

  drawSmoothVectorText(
    pixels,
    size,
    'OFFICIAL VIP CHANNEL',
    256,
    364,
    8.5,
    11,
    3.0,
    1.4,
    theme.handleText
  );

  const handleCharW = brandHandle.length > 18 ? 14 : 16.5;
  const handleGap = brandHandle.length > 18 ? 3.0 : 3.8;
  drawSmoothVectorText(
    pixels,
    size,
    brandHandle,
    256,
    408,
    handleCharW,
    30,
    handleGap,
    2.7,
    theme.handleText,
    theme.handleBorder
  );

  return encodeRgbaPng(size, size, pixels);
}

function buildVectorTextShapes(
  text: string,
  centerX: number,
  centerY: number,
  charW: number,
  charH: number,
  gap: number,
  strokeWidth: number,
  strokeColor: Rgb
): Array<Record<string, unknown>> {
  const clean = text.trim();
  if (!clean) return [];
  const step = charW + gap;
  const totalW = clean.length * charW + Math.max(0, clean.length - 1) * gap;
  const startX = centerX - totalW / 2;
  const topY = centerY - charH / 2;

  const shapes: Array<Record<string, unknown>> = [];
  for (let idx = 0; idx < clean.length; idx++) {
    const ch = clean[idx];
    if (ch === ' ') continue;
    const strokes = resolveGlyph(ch);
    if (!strokes) continue;
    const ox = startX + idx * step;
    for (const poly of strokes) {
      const vertices = poly.map(([nx, ny]) => [
        Number((ox + nx * charW).toFixed(1)),
        Number((topY + ny * charH).toFixed(1)),
      ]);
      const zeros = vertices.map(() => [0, 0]);
      shapes.push({
        ty: 'sh',
        d: 1,
        ks: {
          a: 0,
          k: { i: zeros, o: zeros, v: vertices, c: false },
        },
      });
    }
  }
  if (shapes.length === 0) return [];
  shapes.push({
    ty: 'st',
    c: { a: 0, k: rgbNorm(strokeColor) },
    o: { a: 0, k: 100 },
    w: { a: 0, k: strokeWidth },
    lc: 2,
    lj: 2,
    ml: 4,
  });
  return shapes;
}

function lottieGroup(name: string, items: Array<Record<string, unknown>>) {
  return {
    ty: 'gr',
    nm: name,
    np: items.length,
    it: [
      ...items,
      {
        ty: 'tr',
        p: { a: 0, k: [0, 0] },
        a: { a: 0, k: [0, 0] },
        s: { a: 0, k: [100, 100] },
        r: { a: 0, k: 0 },
        o: { a: 0, k: 100 },
      },
    ],
  };
}

function lottiePolyShape(pts: Array<[number, number]>, fill: Rgb, stroke?: Rgb, strokeW = 2.5) {
  const zeros = pts.map(() => [0, 0]);
  const items: Array<Record<string, unknown>> = [
    {
      ty: 'sh',
      d: 1,
      ks: { a: 0, k: { i: zeros, o: zeros, v: pts, c: true } },
    },
    { ty: 'fl', c: { a: 0, k: rgbNorm(fill) }, o: { a: 0, k: 100 } },
  ];
  if (stroke) {
    items.push({
      ty: 'st',
      c: { a: 0, k: rgbNorm(stroke) },
      o: { a: 0, k: 100 },
      w: { a: 0, k: strokeW },
      lc: 2,
      lj: 2,
      ml: 4,
    });
  }
  return items;
}

/**
 * Generates an official Telegram-spec 512x512 60fps gzipped Lottie (.tgs) animated sticker
 * featuring sculpted artStyle emblem motion, candlestick equalizer, twinkling stars, glass sheen,
 * and bold double-layered vector @TraderOnlineluter branding. Strictly under Telegram's 64KB .tgs limit.
 */
export function renderCustomAnimatedTgsSticker(options: CustomStickerRenderOptions = {}): Buffer {
  const variant: StickerVariant = options.variant ?? 'signal';
  const theme = STICKER_THEMES[options.theme ?? 'gold'];
  const artStyle: StickerArtStyle = options.artStyle ?? 'crown_vip';
  const direction: SignalDirection = options.direction ?? 'CALL';
  const brandHandle = (options.brandHandle || '@TraderOnlineluter').trim().slice(0, 22);
  const badgeTitle = (options.badgeTitle || 'VIP SNIPER').trim().slice(0, 16);
  const badgeSubtitle = (options.badgeSubtitle || '50START REAL').trim().slice(0, 18);

  const dirColor: Rgb =
    variant === 'direct_win' || (variant === 'signal' && direction === 'CALL')
      ? { r: 52, g: 211, b: 153 }
      : variant === 'mtg_win'
      ? { r: 56, g: 189, b: 248 }
      : variant === 'signal' && direction === 'PUT'
      ? { r: 251, g: 113, b: 133 }
      : theme.accent;

  const heroText =
    variant === 'direct_win'
      ? 'DIRECT WIN'
      : variant === 'mtg_win'
      ? 'MTG WIN!'
      : variant === 'vip_desk'
      ? 'VIP DESK'
      : direction === 'CALL'
      ? 'CALL UP!'
      : 'PUT DOWN!';

  const pairLine = (options.pairText || badgeSubtitle).trim().slice(0, 18);

  const floatYAnim = {
    a: 1,
    k: [
      { i: { x: [0.42, 0.42], y: [1, 1] }, o: { x: [0.58, 0.58], y: [0, 0] }, t: 0, s: [256, 260] },
      { i: { x: [0.42, 0.42], y: [1, 1] }, o: { x: [0.58, 0.58], y: [0, 0] }, t: 90, s: [256, 248] },
      { t: 180, s: [256, 260] },
    ],
  };

  const pulseScaleAnim = (minPct: number, maxPct: number) => ({
    a: 1,
    k: [
      { i: { x: [0.42, 0.42, 0.42], y: [1, 1, 1] }, o: { x: [0.58, 0.58, 0.58], y: [0, 0, 0] }, t: 0, s: [minPct, minPct, 100] },
      { i: { x: [0.42, 0.42, 0.42], y: [1, 1, 1] }, o: { x: [0.58, 0.58, 0.58], y: [0, 0, 0] }, t: 90, s: [maxPct, maxPct, 100] },
      { t: 180, s: [minPct, minPct, 100] },
    ],
  });

  // 1. Base Die-Cut Card Layer
  const cardShapes = [
    lottieGroup('outer-halo', [
      { ty: 'rc', d: 1, s: { a: 0, k: [468, 468] }, p: { a: 0, k: [0, 0] }, r: { a: 0, k: 92 } },
      { ty: 'fl', c: { a: 0, k: rgbNorm({ r: 250, g: 252, b: 255 }) }, o: { a: 0, k: 100 } },
    ]),
    lottieGroup('metallic-rim', [
      { ty: 'rc', d: 1, s: { a: 0, k: [446, 446] }, p: { a: 0, k: [0, 0] }, r: { a: 0, k: 84 } },
      { ty: 'fl', c: { a: 0, k: rgbNorm(theme.borderTop) }, o: { a: 0, k: 100 } },
    ]),
    lottieGroup('inner-card', [
      { ty: 'rc', d: 1, s: { a: 0, k: [422, 422] }, p: { a: 0, k: [0, 0] }, r: { a: 0, k: 74 } },
      { ty: 'fl', c: { a: 0, k: rgbNorm(theme.topBg) }, o: { a: 0, k: 100 } },
    ]),
    lottieGroup('top-ribbon', [
      { ty: 'rc', d: 1, s: { a: 0, k: [272, 42] }, p: { a: 0, k: [0, -184] }, r: { a: 0, k: 21 } },
      { ty: 'fl', c: { a: 0, k: rgbNorm(theme.pillBgTop) }, o: { a: 0, k: 100 } },
    ]),
    lottieGroup(
      'top-ribbon-text',
      buildVectorTextShapes(badgeTitle.toUpperCase(), 0, -184, 11, 17, 4, 3.6, theme.pillText)
    ),
    lottieGroup('pair-pill', [
      { ty: 'rc', d: 1, s: { a: 0, k: [268, 38] }, p: { a: 0, k: [0, 44] }, r: { a: 0, k: 19 } },
      { ty: 'fl', c: { a: 0, k: rgbNorm({ r: 22, g: 32, b: 54 }) }, o: { a: 0, k: 100 } },
      { ty: 'st', c: { a: 0, k: rgbNorm(theme.borderTop) }, o: { a: 0, k: 45 }, w: { a: 0, k: 2 } },
    ]),
    lottieGroup(
      'pair-text',
      buildVectorTextShapes(pairLine, 0, 44, 11, 16, 3.5, 3.2, { r: 241, g: 245, b: 249 })
    ),
  ];

  // 2. Central Sculpted Emblem Layer matching artStyle
  let emblemGroups: Array<Record<string, unknown>>;
  if (artStyle === 'sniper_bull') {
    emblemGroups = [
      lottieGroup('reticle-outer', [
        { ty: 'el', d: 1, s: { a: 0, k: [76, 76] }, p: { a: 0, k: [0, 0] } },
        { ty: 'st', c: { a: 0, k: rgbNorm(dirColor) }, o: { a: 0, k: 100 }, w: { a: 0, k: 5.5 } },
      ]),
      lottieGroup('reticle-inner', [
        { ty: 'el', d: 1, s: { a: 0, k: [42, 42] }, p: { a: 0, k: [0, 0] } },
        { ty: 'st', c: { a: 0, k: rgbNorm({ r: 226, g: 232, b: 240 }) }, o: { a: 0, k: 90 }, w: { a: 0, k: 2.5 } },
      ]),
      lottieGroup(
        'reticle-arrow',
        lottiePolyShape(
          direction === 'PUT'
            ? [
                [0, 18],
                [-16, -10],
                [16, -10],
              ]
            : [
                [0, -18],
                [-16, 10],
                [16, 10],
              ],
          dirColor,
          { r: 255, g: 255, b: 255 },
          2
        )
      ),
    ];
  } else if (artStyle === 'trophy_boom') {
    emblemGroups = [
      lottieGroup(
        'trophy-cup',
        lottiePolyShape(
          [
            [-30, -24],
            [30, -24],
            [20, 8],
            [-20, 8],
          ],
          { r: 251, g: 191, b: 36 },
          { r: 254, g: 249, b: 195 },
          2.5
        )
      ),
      lottieGroup('trophy-stem', [
        { ty: 'rc', d: 1, s: { a: 0, k: [12, 16] }, p: { a: 0, k: [0, 16] }, r: { a: 0, k: 3 } },
        { ty: 'fl', c: { a: 0, k: rgbNorm({ r: 217, g: 119, b: 6 }) }, o: { a: 0, k: 100 } },
      ]),
      lottieGroup('trophy-base', [
        { ty: 'rc', d: 1, s: { a: 0, k: [48, 10] }, p: { a: 0, k: [0, 27] }, r: { a: 0, k: 5 } },
        { ty: 'fl', c: { a: 0, k: rgbNorm({ r: 253, g: 224, b: 71 }) }, o: { a: 0, k: 100 } },
      ]),
    ];
  } else if (artStyle === 'diamond_pro') {
    emblemGroups = [
      lottieGroup('diamond-halo', [
        { ty: 'el', d: 1, s: { a: 0, k: [88, 88] }, p: { a: 0, k: [0, 0] } },
        { ty: 'st', c: { a: 0, k: rgbNorm(theme.accent) }, o: { a: 0, k: 60 }, w: { a: 0, k: 2.5 } },
      ]),
      lottieGroup(
        'diamond-gem',
        lottiePolyShape(
          [
            [-26, -24],
            [26, -24],
            [42, -4],
            [0, 34],
            [-42, -4],
          ],
          { r: 56, g: 189, b: 248 },
          { r: 255, g: 255, b: 255 },
          3
        )
      ),
    ];
  } else {
    emblemGroups = [
      lottieGroup(
        'crown-peaks',
        lottiePolyShape(
          [
            [-44, 14],
            [-50, -20],
            [-20, 0],
            [0, -32],
            [20, 0],
            [50, -20],
            [44, 14],
          ],
          { r: 251, g: 191, b: 36 },
          { r: 254, g: 249, b: 195 },
          2.6
        )
      ),
      lottieGroup('crown-band', [
        { ty: 'rc', d: 1, s: { a: 0, k: [88, 12] }, p: { a: 0, k: [0, 21] }, r: { a: 0, k: 5 } },
        { ty: 'fl', c: { a: 0, k: rgbNorm({ r: 217, g: 119, b: 6 }) }, o: { a: 0, k: 100 } },
      ]),
      lottieGroup('crown-gem-center', [
        { ty: 'el', d: 1, s: { a: 0, k: [12, 12] }, p: { a: 0, k: [0, -34] } },
        { ty: 'fl', c: { a: 0, k: rgbNorm({ r: 244, g: 63, b: 94 }) }, o: { a: 0, k: 100 } },
      ]),
    ];
  }

  // 3. Animated Flanking Candlesticks Layer
  const candleBars = [
    { x: -138, y: -96, h: 24, bull: false },
    { x: -112, y: -104, h: 32, bull: true },
    { x: 112, y: -104, h: 32, bull: true },
    { x: 138, y: -112, h: 38, bull: variant === 'signal' && direction === 'PUT' ? false : true },
  ];
  const candleShapes = candleBars.map((b, i) => {
    const col: Rgb = b.bull ? { r: 16, g: 185, b: 129 } : { r: 244, g: 63, b: 94 };
    return {
      ty: 'gr',
      nm: `candle-${i}`,
      np: 3,
      it: [
        { ty: 'rc', d: 1, s: { a: 0, k: [3, b.h + 14] }, p: { a: 0, k: [b.x, b.y] }, r: { a: 0, k: 1.5 } },
        { ty: 'rc', d: 1, s: { a: 0, k: [14, b.h] }, p: { a: 0, k: [b.x, b.y] }, r: { a: 0, k: 4 } },
        { ty: 'fl', c: { a: 0, k: rgbNorm(col) }, o: { a: 0, k: 100 } },
        {
          ty: 'tr',
          p: { a: 0, k: [0, 0] },
          a: { a: 0, k: [b.x, b.y] },
          s: {
            a: 1,
            k: [
              { i: { x: [0.42, 0.42, 0.42], y: [1, 1, 1] }, o: { x: [0.58, 0.58, 0.58], y: [0, 0, 0] }, t: 0, s: [100, 74, 100] },
              { i: { x: [0.42, 0.42, 0.42], y: [1, 1, 1] }, o: { x: [0.58, 0.58, 0.58], y: [0, 0, 0] }, t: 90, s: [108, 124, 100] },
              { t: 180, s: [100, 74, 100] },
            ],
          },
          r: { a: 0, k: 0 },
          o: { a: 0, k: 100 },
        },
      ],
    };
  });

  // 4. Double-layered Hero Title Layer (`CALL UP!`, `DIRECT WIN`, etc.)
  const heroCharW = heroText.length > 8 ? 22 : 26;
  const heroShapes = [
    lottieGroup(
      'hero-shadow-text',
      buildVectorTextShapes(heroText, 2, 2, heroCharW, 42, 6, 8.6, { r: 8, g: 12, b: 24 })
    ),
    lottieGroup(
      'hero-vector-text',
      buildVectorTextShapes(heroText, 0, 0, heroCharW, 42, 6, 6.2, dirColor)
    ),
  ];

  // 5. Prominent Pulsing `OFFICIAL VIP CHANNEL` + `@TraderOnlineluter` Branding Pill Layer
  const handleCharW = brandHandle.length > 17 ? 13 : 15;
  const handleShapes = [
    lottieGroup('brand-outline', [
      { ty: 'rc', d: 1, s: { a: 0, k: [406, 98] }, p: { a: 0, k: [0, 0] }, r: { a: 0, k: 30 } },
      { ty: 'fl', c: { a: 0, k: rgbNorm(theme.handleBorder) }, o: { a: 0, k: 100 } },
    ]),
    lottieGroup('brand-fill', [
      { ty: 'rc', d: 1, s: { a: 0, k: [396, 88] }, p: { a: 0, k: [0, 0] }, r: { a: 0, k: 26 } },
      { ty: 'fl', c: { a: 0, k: rgbNorm(theme.handleBgTop) }, o: { a: 0, k: 100 } },
    ]),
    lottieGroup(
      'brand-vip-label',
      buildVectorTextShapes('OFFICIAL VIP CHANNEL', 0, -25, 7, 10, 2.5, 2.0, theme.handleText)
    ),
    lottieGroup(
      'brand-handle-text',
      buildVectorTextShapes(brandHandle, 0, 12, handleCharW, 26, 3.8, 4.4, theme.handleText)
    ),
  ];

  // 6. Twinkling Corner Sparkle Stars Layer
  const starPositions: Array<[number, number]> = [
    [90, 126],
    [422, 126],
    [82, 304],
    [430, 304],
  ];
  const starLayers = starPositions.map(([sx, sy], idx) => ({
    ddd: 0,
    ind: 10 + idx,
    ty: 4,
    nm: `sparkle-${idx}`,
    sr: 1,
    ks: {
      o: { a: 0, k: 100 },
      r: {
        a: 1,
        k: [
          { i: { x: [0.42], y: [1] }, o: { x: [0.58], y: [0] }, t: 0, s: [0] },
          { t: 180, s: [180] },
        ],
      },
      p: { a: 0, k: [sx, sy, 0] },
      a: { a: 0, k: [0, 0, 0] },
      s: pulseScaleAnim(idx % 2 === 0 ? 55 : 115, idx % 2 === 0 ? 120 : 55),
    },
    ao: 0,
    shapes: [
      lottieGroup('star', [
        {
          ty: 'sr',
          sy: 1,
          d: 1,
          pt: { a: 0, k: 4 },
          p: { a: 0, k: [0, 0] },
          r: { a: 0, k: 0 },
          ir: { a: 0, k: 4.5 },
          is: { a: 0, k: 0 },
          or: { a: 0, k: 15 },
          os: { a: 0, k: 0 },
        },
        { ty: 'fl', c: { a: 0, k: rgbNorm(theme.accent) }, o: { a: 0, k: 100 } },
      ]),
    ],
    ip: 0,
    op: 180,
    st: 0,
  }));

  // 7. Sliding Shimmer Gleam Bar Layer
  const shimmerLayer = {
    ddd: 0,
    ind: 6,
    ty: 4,
    nm: 'shimmer-sweep',
    sr: 1,
    ks: {
      o: {
        a: 1,
        k: [
          { i: { x: [0.42], y: [1] }, o: { x: [0.58], y: [0] }, t: 0, s: [0] },
          { i: { x: [0.42], y: [1] }, o: { x: [0.58], y: [0] }, t: 45, s: [24] },
          { i: { x: [0.42], y: [1] }, o: { x: [0.58], y: [0] }, t: 95, s: [0] },
          { t: 180, s: [0] },
        ],
      },
      r: { a: 0, k: 22 },
      p: {
        a: 1,
        k: [
          { i: { x: [0.42, 0.42], y: [1, 1] }, o: { x: [0.58, 0.58], y: [0, 0] }, t: 0, s: [110, 256, 0] },
          { i: { x: [0.42, 0.42], y: [1, 1] }, o: { x: [0.58, 0.58], y: [0, 0] }, t: 95, s: [402, 256, 0] },
          { t: 180, s: [402, 256, 0] },
        ],
      },
      a: { a: 0, k: [0, 0, 0] },
      s: { a: 0, k: [100, 100, 100] },
    },
    ao: 0,
    shapes: [
      lottieGroup('sheen-strip', [
        { ty: 'rc', d: 1, s: { a: 0, k: [48, 340] }, p: { a: 0, k: [0, 0] }, r: { a: 0, k: 24 } },
        { ty: 'fl', c: { a: 0, k: [1, 1, 1] }, o: { a: 0, k: 100 } },
      ]),
    ],
    ip: 0,
    op: 180,
    st: 0,
  };

  const lottie = {
    tgs: 1,
    v: '5.5.2',
    fr: 60,
    ip: 0,
    op: 180,
    w: 512,
    h: 512,
    nm: 'TraderOnlineluter_VIP',
    ddd: 0,
    assets: [],
    layers: [
      ...starLayers,
      shimmerLayer,
      {
        ddd: 0,
        ind: 5,
        ty: 4,
        nm: 'brand-pill',
        sr: 1,
        ks: {
          o: { a: 0, k: 100 },
          r: { a: 0, k: 0 },
          p: { a: 0, k: [256, 394, 0] },
          a: { a: 0, k: [0, 0, 0] },
          s: pulseScaleAnim(96, 103),
        },
        ao: 0,
        shapes: handleShapes,
        ip: 0,
        op: 180,
        st: 0,
      },
      {
        ddd: 0,
        ind: 4,
        ty: 4,
        nm: 'hero-title',
        sr: 1,
        ks: {
          o: { a: 0, k: 100 },
          r: { a: 0, k: 0 },
          p: { a: 0, k: [256, 234, 0] },
          a: { a: 0, k: [0, 0, 0] },
          s: pulseScaleAnim(95, 106),
        },
        ao: 0,
        shapes: heroShapes,
        ip: 0,
        op: 180,
        st: 0,
      },
      {
        ddd: 0,
        ind: 3,
        ty: 4,
        nm: 'emblem-art',
        sr: 1,
        ks: {
          o: { a: 0, k: 100 },
          r:
            artStyle === 'sniper_bull'
              ? {
                  a: 1,
                  k: [
                    { i: { x: [0.42], y: [1] }, o: { x: [0.58], y: [0] }, t: 0, s: [0] },
                    { t: 180, s: [360] },
                  ],
                }
              : { a: 0, k: 0 },
          p: { a: 0, k: [256, 148, 0] },
          a: { a: 0, k: [0, 0, 0] },
          s: pulseScaleAnim(94, 108),
        },
        ao: 0,
        shapes: emblemGroups,
        ip: 0,
        op: 180,
        st: 0,
      },
      {
        ddd: 0,
        ind: 2,
        ty: 4,
        nm: 'candlesticks',
        sr: 1,
        ks: {
          o: { a: 0, k: 100 },
          r: { a: 0, k: 0 },
          p: floatYAnim,
          a: { a: 0, k: [0, 0, 0] },
          s: { a: 0, k: [100, 100, 100] },
        },
        ao: 0,
        shapes: candleShapes,
        ip: 0,
        op: 180,
        st: 0,
      },
      {
        ddd: 0,
        ind: 1,
        ty: 4,
        nm: 'card-base',
        sr: 1,
        ks: {
          o: { a: 0, k: 100 },
          r: { a: 0, k: 0 },
          p: floatYAnim,
          a: { a: 0, k: [0, 0, 0] },
          s: pulseScaleAnim(97, 100),
        },
        ao: 0,
        shapes: cardShapes,
        ip: 0,
        op: 180,
        st: 0,
      },
    ],
  };

  return zlib.gzipSync(Buffer.from(JSON.stringify(lottie), 'utf8'), { level: 9 });
}
