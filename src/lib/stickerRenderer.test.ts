import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import {
  renderCustomAnimatedTgsSticker,
  renderCustomBrandedStickerPng,
} from './stickerRenderer';
import {
  DEFAULT_STICKER_CONFIG,
  parseTelegramStickerPackName,
  sanitizeStickerConfig,
} from './tradingEngine';

test('renderCustomBrandedStickerPng emits valid 512x512 RGBA PNG under Telegram 512KB limit', () => {
  const png = renderCustomBrandedStickerPng({
    variant: 'signal',
    theme: 'gold',
    brandHandle: '@TraderOnlineluter',
    badgeTitle: 'VIP SNIPER',
    badgeSubtitle: '50START REAL',
    pairText: 'EUR/USD OTC',
    direction: 'CALL',
  });

  // PNG magic header
  assert.equal(png[0], 0x89);
  assert.equal(png[1], 0x50);
  assert.equal(png[2], 0x4e);
  assert.equal(png[3], 0x47);

  // IHDR width=512 height=512 at byte offsets 16..23
  assert.equal(png.readUInt32BE(16), 512);
  assert.equal(png.readUInt32BE(20), 512);

  // Must stay comfortably under Telegram's 512KB sticker size limit
  assert.ok(png.length > 2000 && png.length < 512 * 1024);

  // Direct win & crimson variants also render cleanly
  const winPng = renderCustomBrandedStickerPng({
    variant: 'direct_win',
    theme: 'emerald',
    brandHandle: '@TraderOnlineluter',
  });
  assert.equal(winPng.readUInt32BE(16), 512);
  assert.ok(winPng.length > 2000 && winPng.length < 512 * 1024);
});

test('renderCustomAnimatedTgsSticker emits valid 512x512 60fps gzipped Lottie JSON under 64KB', () => {
  const tgs = renderCustomAnimatedTgsSticker({
    variant: 'signal',
    theme: 'gold',
    brandHandle: '@TraderOnlineluter',
    badgeTitle: 'VIP SNIPER',
    direction: 'CALL',
  });

  // Gzip magic header (0x1f, 0x8b) and Telegram < 64KB .tgs limit
  assert.equal(tgs[0], 0x1f);
  assert.equal(tgs[1], 0x8b);
  assert.ok(tgs.length > 300 && tgs.length < 64 * 1024);

  const lottie = JSON.parse(zlib.gunzipSync(tgs).toString('utf8')) as {
    tgs: number;
    fr: number;
    w: number;
    h: number;
    op: number;
    layers: Array<{ nm: string; ty: number }>;
  };

  assert.equal(lottie.tgs, 1);
  assert.equal(lottie.fr, 60);
  assert.equal(lottie.w, 512);
  assert.equal(lottie.h, 512);
  assert.ok(lottie.op <= 180);
  assert.ok(Array.isArray(lottie.layers) && lottie.layers.length >= 6);
  // Telegram rejects dynamic font text layers (ty: 5); verify pure shape layers (ty: 4)
  assert.ok(lottie.layers.every((layer) => layer.ty === 4));
  assert.ok(lottie.layers.some((layer) => layer.nm === 'brand-pill'));
  assert.ok(lottie.layers.some((layer) => layer.nm === 'shimmer-sweep'));
});

test('all 4 custom sticker artStyle presets render crisp 512x512 PNG & valid <64KB TGS', () => {
  const styles = ['crown_vip', 'sniper_bull', 'trophy_boom', 'diamond_pro'] as const;
  for (const artStyle of styles) {
    const png = renderCustomBrandedStickerPng({
      variant: 'signal',
      theme: 'gold',
      artStyle,
      brandHandle: '@TraderOnlineluter',
      pairText: 'EUR/USD OTC',
      direction: 'PUT',
    });
    assert.equal(png.readUInt32BE(16), 512);
    assert.equal(png.readUInt32BE(20), 512);
    assert.ok(png.length > 5000 && png.length < 512 * 1024);

    const tgs = renderCustomAnimatedTgsSticker({
      variant: 'direct_win',
      theme: 'emerald',
      artStyle,
      brandHandle: '@TraderOnlineluter',
      pairText: 'BTC/USD',
      direction: 'CALL',
    });
    assert.equal(tgs[0], 0x1f);
    assert.equal(tgs[1], 0x8b);
    assert.ok(tgs.length > 300 && tgs.length < 64 * 1024);
    const lottie = JSON.parse(zlib.gunzipSync(tgs).toString('utf8')) as {
      layers: Array<{ nm: string; ty: number }>;
    };
    assert.ok(lottie.layers.every((l) => l.ty === 4));
  }
});

test('parseTelegramStickerPackName extracts pack short name from URL or raw string', () => {
  assert.equal(
    parseTelegramStickerPackName('https://t.me/addstickers/TraderOnlineluterPack'),
    'TraderOnlineluterPack'
  );
  assert.equal(parseTelegramStickerPackName('t.me/addstickers/My_Pack_99'), 'My_Pack_99');
  assert.equal(parseTelegramStickerPackName('VIPPack2026'), 'VIPPack2026');
  assert.equal(parseTelegramStickerPackName('https://example.com/nope'), null);
  assert.equal(parseTelegramStickerPackName(''), null);
});

test('sanitizeStickerConfig preserves defaults and clamps handle, titles, artStyle, and animated flag safely', () => {
  const def = sanitizeStickerConfig(undefined);
  assert.equal(def.enabled, true);
  assert.equal(def.animated, true);
  assert.equal(def.artStyle, 'crown_vip');
  assert.equal(def.brandHandle, '@TraderOnlineluter');
  assert.equal(def.attachOnSignal, true);
  assert.equal(def.attachOnWinResult, true);

  const custom = sanitizeStickerConfig({
    ...DEFAULT_STICKER_CONFIG,
    animated: false,
    artStyle: 'diamond_pro',
    brandHandle: 'TraderOnlineluter',
    theme: 'blue',
    mode: 'pack_url',
    badgeTitle: 'A'.repeat(60),
    stickerPackUrl: 'https://t.me/addstickers/CustomPack',
  });
  assert.equal(custom.animated, false);
  assert.equal(custom.artStyle, 'diamond_pro');
  assert.equal(custom.brandHandle, '@TraderOnlineluter');
  assert.equal(custom.theme, 'blue');
  assert.equal(custom.mode, 'pack_url');
  assert.equal(custom.badgeTitle.length, 28);
  assert.equal(custom.stickerPackUrl, 'https://t.me/addstickers/CustomPack');
});
