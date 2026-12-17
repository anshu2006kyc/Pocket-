import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampChartWindow,
  computeCandleChangeStats,
  resolveCrosshairPoint,
  stepZoomCount,
} from './chartTools';

test('clampChartWindow enforces valid slice bounds and pan limits', () => {
  const wLive = clampChartWindow(160, 56, 0);
  assert.equal(wLive.startIdx, 104);
  assert.equal(wLive.endIdx, 160);
  assert.equal(wLive.visibleCount, 56);
  assert.equal(wLive.canPanOlder, true);
  assert.equal(wLive.canPanNewer, false);

  const wPanned = clampChartWindow(160, 40, 200);
  assert.equal(wPanned.startIdx, 0);
  assert.equal(wPanned.endIdx, 40);
  assert.equal(wPanned.panOffsetFromRight, 120);
  assert.equal(wPanned.canPanOlder, false);
  assert.equal(wPanned.canPanNewer, true);

  const wMin = clampChartWindow(160, 2, -10);
  assert.equal(wMin.visibleCount, 12);
  assert.equal(wMin.panOffsetFromRight, 0);
});

test('stepZoomCount narrows and widens visible bar count within bounds', () => {
  const zoomedIn = stepZoomCount(56, 'in', 160);
  assert.ok(zoomedIn < 56);
  assert.ok(zoomedIn >= 12);

  const zoomedOut = stepZoomCount(56, 'out', 160);
  assert.ok(zoomedOut > 56);
  assert.ok(zoomedOut <= 160);

  assert.equal(stepZoomCount(12, 'in', 160), 12);
  assert.equal(stepZoomCount(160, 'out', 160), 160);
});

test('resolveCrosshairPoint maps viewport pointer coordinates to candle index and exact price', () => {
  const res = resolveCrosshairPoint({
    clientX: 100 + 12 + 340, // mid-plot horizontally
    clientY: 200 + 18 + 113, // mid-plot vertically (height=270, padT=18, padB=26 => plotH=226, mid=113)
    rectLeft: 100,
    rectTop: 200,
    rectWidth: 760,
    rectHeight: 270,
    svgWidth: 760,
    svgHeight: 270,
    padL: 12,
    padR: 68,
    padT: 18,
    padB: 26,
    visibleCount: 40,
    maxPrice: 1.09,
    span: 0.01,
  });

  assert.equal(res.inPlot, true);
  assert.equal(res.candleIndex, 20);
  assert.ok(Math.abs(res.priceAtCursor - 1.085) < 0.0001);

  const outside = resolveCrosshairPoint({
    clientX: 999,
    clientY: 210,
    rectLeft: 100,
    rectTop: 200,
    rectWidth: 760,
    rectHeight: 270,
    svgWidth: 760,
    svgHeight: 270,
    padL: 12,
    padR: 68,
    padT: 18,
    padB: 26,
    visibleCount: 40,
    maxPrice: 1.09,
    span: 0.01,
  });
  assert.equal(outside.inPlot, false);
  assert.equal(outside.candleIndex, 39);
});

test('computeCandleChangeStats calculates delta, percentage, and high-low range', () => {
  const stats = computeCandleChangeStats(
    { time: 1700000060, open: 100, high: 106, low: 99, close: 105, volume: 10 },
    { time: 1700000000, open: 98, high: 101, low: 97, close: 100, volume: 10 }
  );
  assert.equal(stats.changeAbs, 5);
  assert.equal(stats.changePct, 5);
  assert.equal(stats.rangeAbs, 7);
  assert.equal(stats.isBullish, true);
});
