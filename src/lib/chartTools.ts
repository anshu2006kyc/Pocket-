import type { Candle } from './tradingEngine';

export const CHART_ZOOM_PRESETS = [24, 40, 56, 90, 160] as const;

export interface ChartWindow {
  startIdx: number;
  endIdx: number;
  visibleCount: number;
  panOffsetFromRight: number;
  canPanOlder: boolean;
  canPanNewer: boolean;
}

export function clampChartWindow(
  totalCandles: number,
  requestedVisibleCount: number,
  requestedPanOffset: number
): ChartWindow {
  if (totalCandles <= 0) {
    return {
      startIdx: 0,
      endIdx: 0,
      visibleCount: 0,
      panOffsetFromRight: 0,
      canPanOlder: false,
      canPanNewer: false,
    };
  }

  const minBars = Math.min(12, totalCandles);
  const visibleCount = Math.min(
    totalCandles,
    Math.max(minBars, Math.round(Number.isFinite(requestedVisibleCount) ? requestedVisibleCount : 56))
  );

  const maxPan = Math.max(0, totalCandles - visibleCount);
  const panOffsetFromRight = Math.min(
    maxPan,
    Math.max(0, Math.round(Number.isFinite(requestedPanOffset) ? requestedPanOffset : 0))
  );

  const endIdx = totalCandles - panOffsetFromRight;
  const startIdx = Math.max(0, endIdx - visibleCount);

  return {
    startIdx,
    endIdx,
    visibleCount: endIdx - startIdx,
    panOffsetFromRight,
    canPanOlder: startIdx > 0,
    canPanNewer: panOffsetFromRight > 0,
  };
}

export function stepZoomCount(
  currentVisibleCount: number,
  direction: 'in' | 'out',
  totalCandles: number
): number {
  const safeTotal = Math.max(12, totalCandles);
  const minBars = Math.min(12, safeTotal);
  const current = Math.min(safeTotal, Math.max(minBars, Math.round(currentVisibleCount)));
  const factor = direction === 'in' ? 0.72 : 1.38;
  const next = Math.round(current * factor);
  if (direction === 'in') {
    return Math.max(minBars, Math.min(current - 4, next));
  }
  return Math.min(safeTotal, Math.max(current + 4, next));
}

export interface CrosshairResolution {
  inPlot: boolean;
  candleIndex: number;
  candleCenterX: number;
  cursorX: number;
  cursorY: number;
  priceAtCursor: number;
}

export function resolveCrosshairPoint(input: {
  clientX: number;
  clientY: number;
  rectLeft: number;
  rectTop: number;
  rectWidth: number;
  rectHeight: number;
  svgWidth: number;
  svgHeight: number;
  padL: number;
  padR: number;
  padT: number;
  padB: number;
  visibleCount: number;
  maxPrice: number;
  span: number;
}): CrosshairResolution {
  const {
    clientX,
    clientY,
    rectLeft,
    rectTop,
    rectWidth,
    rectHeight,
    svgWidth,
    svgHeight,
    padL,
    padR,
    padT,
    padB,
    visibleCount,
    maxPrice,
    span,
  } = input;

  if (rectWidth <= 0 || rectHeight <= 0 || visibleCount <= 0) {
    return {
      inPlot: false,
      candleIndex: 0,
      candleCenterX: padL,
      cursorX: padL,
      cursorY: padT,
      priceAtCursor: maxPrice,
    };
  }

  const svgX = ((clientX - rectLeft) / rectWidth) * svgWidth;
  const svgY = ((clientY - rectTop) / rectHeight) * svgHeight;
  const plotW = Math.max(1, svgWidth - padL - padR);
  const plotH = Math.max(1, svgHeight - padT - padB);

  const inPlot =
    svgX >= padL &&
    svgX <= padL + plotW &&
    svgY >= padT &&
    svgY <= padT + plotH;

  const clampedX = Math.min(padL + plotW, Math.max(padL, svgX));
  const clampedY = Math.min(padT + plotH, Math.max(padT, svgY));

  const slotW = plotW / visibleCount;
  const rawIdx = Math.floor((clampedX - padL) / slotW);
  const candleIndex = Math.min(visibleCount - 1, Math.max(0, rawIdx));
  const candleCenterX = padL + candleIndex * slotW + slotW / 2;

  const yRatio = (clampedY - padT) / plotH;
  const priceAtCursor = maxPrice - yRatio * span;

  return {
    inPlot,
    candleIndex,
    candleCenterX,
    cursorX: clampedX,
    cursorY: clampedY,
    priceAtCursor,
  };
}

export function computeCandleChangeStats(candle: Candle, prevCandle?: Candle) {
  const baseline = prevCandle ? prevCandle.close : candle.open;
  const changeAbs = candle.close - baseline;
  const changePct = baseline > 0 ? (changeAbs / baseline) * 100 : 0;
  const rangeAbs = Math.max(0, candle.high - candle.low);
  return {
    changeAbs,
    changePct,
    rangeAbs,
    isBullish: candle.close >= candle.open,
  };
}
