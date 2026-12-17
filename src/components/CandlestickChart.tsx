import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Pin,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  CHART_ZOOM_PRESETS,
  clampChartWindow,
  computeCandleChangeStats,
  resolveCrosshairPoint,
  stepZoomCount,
} from '../lib/chartTools';
import {
  type AssetInfo,
  type Candle,
  type StrategyConfig,
  type TradingSignal,
  calculateBollingerBands,
  calculateEMA,
  formatPrice,
  formatUtcTime,
} from '../lib/tradingEngine';

interface CandlestickChartProps {
  candles: Candle[];
  asset: AssetInfo;
  config: StrategyConfig;
  latestSignal?: TradingSignal | null;
}

interface CursorCoords {
  clientX: number;
  clientY: number;
}

export function CandlestickChart({
  candles,
  asset,
  config,
  latestSignal,
}: CandlestickChartProps) {
  const [visibleCount, setVisibleCount] = useState<number>(56);
  const [panOffset, setPanOffset] = useState<number>(0);
  const [crosshairEnabled, setCrosshairEnabled] = useState<boolean>(true);
  const [cursorCoords, setCursorCoords] = useState<CursorCoords | null>(null);
  const [pinnedCandleTime, setPinnedCandleTime] = useState<number | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startPan: number;
    moved: boolean;
  }>({ active: false, startX: 0, startPan: 0, moved: false });

  // Reset pan when switching asset so live price is immediately visible
  useEffect(() => {
    setPanOffset(0);
    setPinnedCandleTime(null);
    setCursorCoords(null);
  }, [asset.symbol]);

  const width = 760;
  const height = 270;
  const padL = 12;
  const padR = 72;
  const padT = 18;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const chartWindow = useMemo(
    () => clampChartWindow(candles.length, visibleCount, panOffset),
    [candles.length, visibleCount, panOffset]
  );

  const visibleCandles = useMemo(
    () => candles.slice(chartWindow.startIdx, chartWindow.endIdx),
    [candles, chartWindow.startIdx, chartWindow.endIdx]
  );

  const computed = useMemo(() => {
    if (visibleCandles.length === 0 || candles.length === 0) return null;

    // Compute indicators over full candle history first so values remain stable across zoom/pan
    const allCloses = candles.map((c) => c.close);
    const allEmaFast = calculateEMA(allCloses, config.emaFast);
    const allEmaSlow = calculateEMA(allCloses, config.emaSlow);
    const allBb = calculateBollingerBands(allCloses, config.bbPeriod, config.bbStdDev);

    const emaFast = allEmaFast.slice(chartWindow.startIdx, chartWindow.endIdx);
    const emaSlow = allEmaSlow.slice(chartWindow.startIdx, chartWindow.endIdx);
    const bbUpper = allBb.upper.slice(chartWindow.startIdx, chartWindow.endIdx);
    const bbLower = allBb.lower.slice(chartWindow.startIdx, chartWindow.endIdx);

    const allHighs = [
      ...visibleCandles.map((c) => c.high),
      ...bbUpper.filter((v) => Number.isFinite(v)),
    ];
    const allLows = [
      ...visibleCandles.map((c) => c.low),
      ...bbLower.filter((v) => Number.isFinite(v)),
    ];

    const maxPrice = Math.max(...allHighs);
    const minPrice = Math.min(...allLows);
    const span = Math.max(maxPrice - minPrice, asset.pip * 4);
    const toY = (p: number) => padT + ((maxPrice - p) / span) * plotH;
    const slotW = plotW / visibleCandles.length;
    const bodyW = Math.min(18, Math.max(2.5, slotW * 0.6));

    const makePolyline = (arr: number[]) =>
      arr
        .map((v, idx) => `${(padL + idx * slotW + slotW / 2).toFixed(1)},${toY(v).toFixed(1)}`)
        .join(' ');

    return {
      maxPrice,
      minPrice,
      span,
      toY,
      slotW,
      bodyW,
      emaFast,
      emaSlow,
      bbUpper,
      bbLower,
      emaFastPoints: makePolyline(emaFast),
      emaSlowPoints: makePolyline(emaSlow),
      bbUpperPoints: makePolyline(bbUpper),
      bbLowerPoints: makePolyline(bbLower),
    };
  }, [
    candles,
    visibleCandles,
    chartWindow.startIdx,
    chartWindow.endIdx,
    config.emaFast,
    config.emaSlow,
    config.bbPeriod,
    config.bbStdDev,
    asset.pip,
    plotH,
    plotW,
  ]);

  if (!computed || visibleCandles.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded border border-slate-800 bg-[#0B1220] text-xs text-slate-500">
        Loading market candles...
      </div>
    );
  }

  const hoverCrosshair = (() => {
    if (!crosshairEnabled || !cursorCoords || !svgRef.current) return null;
    const rect = svgRef.current.getBoundingClientRect();
    const res = resolveCrosshairPoint({
      clientX: cursorCoords.clientX,
      clientY: cursorCoords.clientY,
      rectLeft: rect.left,
      rectTop: rect.top,
      rectWidth: rect.width,
      rectHeight: rect.height,
      svgWidth: width,
      svgHeight: height,
      padL,
      padR,
      padT,
      padB,
      visibleCount: visibleCandles.length,
      maxPrice: computed.maxPrice,
      span: computed.span,
    });
    return res.inPlot ? res : null;
  })();

  const pinnedIdx =
    pinnedCandleTime !== null
      ? visibleCandles.findIndex((c) => c.time === pinnedCandleTime)
      : -1;

  const activeInspection = (() => {
    if (crosshairEnabled && pinnedIdx >= 0) {
      const c = visibleCandles[pinnedIdx];
      return {
        idx: pinnedIdx,
        centerX: padL + pinnedIdx * computed.slotW + computed.slotW / 2,
        y: computed.toY(c.close),
        price: c.close,
        isPinned: true,
      };
    }
    if (hoverCrosshair) {
      return {
        idx: hoverCrosshair.candleIndex,
        centerX: hoverCrosshair.candleCenterX,
        y: hoverCrosshair.cursorY,
        price: hoverCrosshair.priceAtCursor,
        isPinned: false,
      };
    }
    return null;
  })();

  const inspectIdx = activeInspection ? activeInspection.idx : visibleCandles.length - 1;
  const inspected = visibleCandles[inspectIdx];
  const prevInspected =
    inspectIdx > 0
      ? visibleCandles[inspectIdx - 1]
      : chartWindow.startIdx > 0
      ? candles[chartWindow.startIdx - 1]
      : undefined;
  const candleStats = computeCandleChangeStats(inspected, prevInspected);

  const inspectedEmaFast = computed.emaFast[inspectIdx];
  const inspectedEmaSlow = computed.emaSlow[inspectIdx];
  const lastCandle = visibleCandles[visibleCandles.length - 1];
  const isModifiedView = chartWindow.panOffsetFromRight > 0 || chartWindow.visibleCount !== 56;

  const panStepBars = Math.max(4, Math.round(chartWindow.visibleCount * 0.25));

  const handlePointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startPan: chartWindow.panOffsetFromRight,
      moved: false,
    };
  };

  const handlePointerMove = (e: PointerEvent<SVGSVGElement>) => {
    setCursorCoords({ clientX: e.clientX, clientY: e.clientY });

    if (dragStateRef.current.active && svgRef.current) {
      const dx = e.clientX - dragStateRef.current.startX;
      if (Math.abs(dx) > 4) {
        dragStateRef.current.moved = true;
      }
      if (dragStateRef.current.moved) {
        const rect = svgRef.current.getBoundingClientRect();
        const pxPerBar = ((plotW / width) * rect.width) / Math.max(1, visibleCandles.length);
        const barDelta = Math.round(dx / Math.max(2, pxPerBar));
        const maxPan = Math.max(0, candles.length - chartWindow.visibleCount);
        setPanOffset(Math.min(maxPan, Math.max(0, dragStateRef.current.startPan + barDelta)));
      }
    }
  };

  const handlePointerUp = (e: PointerEvent<SVGSVGElement>) => {
    const wasMoved = dragStateRef.current.moved;
    dragStateRef.current.active = false;
    dragStateRef.current.moved = false;

    if (!wasMoved && crosshairEnabled && svgRef.current) {
      const rect = svgRef.current.getBoundingClientRect();
      const res = resolveCrosshairPoint({
        clientX: e.clientX,
        clientY: e.clientY,
        rectLeft: rect.left,
        rectTop: rect.top,
        rectWidth: rect.width,
        rectHeight: rect.height,
        svgWidth: width,
        svgHeight: height,
        padL,
        padR,
        padT,
        padB,
        visibleCount: visibleCandles.length,
        maxPrice: computed.maxPrice,
        span: computed.span,
      });
      if (res.inPlot) {
        const clickedTime = visibleCandles[res.candleIndex]?.time ?? null;
        setPinnedCandleTime((prev) => (prev === clickedTime ? null : clickedTime));
      }
    }
  };

  const handlePointerLeave = () => {
    dragStateRef.current.active = false;
    dragStateRef.current.moved = false;
    setCursorCoords(null);
  };

  const rangeStartTime = formatUtcTime(visibleCandles[0].time).slice(0, 5);
  const rangeEndTime = formatUtcTime(lastCandle.time).slice(0, 5);

  const signalMarkerIdx = (() => {
    if (!latestSignal || latestSignal.asset !== asset.symbol) return -1;
    if (chartWindow.panOffsetFromRight === 0) return visibleCandles.length - 1;
    return visibleCandles.findIndex((c) => c.time === latestSignal.timestamp);
  })();

  return (
    <div className="rounded-md border border-slate-800 bg-[#0B1220] p-2.5">
      {/* Top Toolbar: Time-Range Zoom, Pan & Crosshair Inspection Controls */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <div
            className="inline-flex rounded border border-slate-800 bg-[#111827] p-0.5"
            role="group"
            aria-label="Chart time range presets"
          >
            {CHART_ZOOM_PRESETS.map((presetCount) => {
              const isAll = presetCount >= candles.length;
              const isSelected = isAll
                ? chartWindow.visibleCount >= candles.length
                : chartWindow.visibleCount === presetCount;
              const label = isAll ? 'All' : `${presetCount}`;
              return (
                <button
                  key={presetCount}
                  type="button"
                  aria-label={isAll ? `Show all ${candles.length} bars` : `Zoom to ${presetCount} bars`}
                  aria-pressed={isSelected}
                  onClick={() => {
                    setVisibleCount(isAll ? candles.length : presetCount);
                  }}
                  className={`rounded px-2 py-0.5 font-mono transition-colors cursor-pointer whitespace-nowrap ${
                    isSelected
                      ? 'bg-blue-600 font-semibold text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="inline-flex items-center rounded border border-slate-800 bg-[#111827] p-0.5">
            <button
              type="button"
              aria-label="Zoom in"
              title="Zoom in (fewer candles)"
              disabled={chartWindow.visibleCount <= 12}
              onClick={() =>
                setVisibleCount((prev) => stepZoomCount(prev, 'in', candles.length))
              }
              className="rounded p-1 text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-40 cursor-pointer"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Zoom out"
              title="Zoom out (more candles)"
              disabled={chartWindow.visibleCount >= candles.length}
              onClick={() =>
                setVisibleCount((prev) => stepZoomCount(prev, 'out', candles.length))
              }
              className="rounded p-1 text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-40 cursor-pointer"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="mx-1 h-3 w-px bg-slate-800" aria-hidden="true" />
            <button
              type="button"
              aria-label="Pan older"
              title="Pan backward to older candles"
              disabled={!chartWindow.canPanOlder}
              onClick={() =>
                setPanOffset((prev) =>
                  Math.min(candles.length - chartWindow.visibleCount, prev + panStepBars)
                )
              }
              className="rounded p-1 text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Pan newer"
              title="Pan forward toward live price"
              disabled={!chartWindow.canPanNewer}
              onClick={() => setPanOffset((prev) => Math.max(0, prev - panStepBars))}
              className="rounded p-1 text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {isModifiedView && (
            <button
              type="button"
              aria-label="Reset zoom and pan to live"
              onClick={() => {
                setVisibleCount(56);
                setPanOffset(0);
              }}
              className="inline-flex items-center gap-1 rounded border border-blue-500/40 bg-blue-600/20 px-2 py-0.5 font-mono text-[10px] font-medium text-blue-200 hover:bg-blue-600/30 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3 w-3" />
              Live
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[10px] text-slate-400" data-testid="chart-range-summary">
            {chartWindow.visibleCount} bars · {rangeStartTime}–{rangeEndTime} UTC
          </span>

          <button
            type="button"
            aria-label="Toggle crosshair inspection"
            aria-pressed={crosshairEnabled}
            onClick={() => {
              setCrosshairEnabled((prev) => {
                if (prev) {
                  setPinnedCandleTime(null);
                  setCursorCoords(null);
                }
                return !prev;
              });
            }}
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium cursor-pointer whitespace-nowrap ${
              crosshairEnabled
                ? 'border-blue-500/50 bg-blue-600/20 text-blue-200'
                : 'border-slate-800 bg-[#111827] text-slate-400 hover:text-white'
            }`}
          >
            <Crosshair className="h-3 w-3" />
            Crosshair
          </button>

          {pinnedCandleTime !== null && crosshairEnabled && (
            <button
              type="button"
              aria-label="Unpin inspected candle"
              onClick={() => setPinnedCandleTime(null)}
              className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-200 hover:bg-amber-500/25 cursor-pointer whitespace-nowrap"
            >
              <Pin className="h-3 w-3" />
              Pinned
            </button>
          )}
        </div>
      </div>

      {/* OHLC + Indicator Inspection Readout Strip */}
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
        <div className="flex flex-wrap items-center gap-2.5 text-slate-300" data-testid="chart-ohlc-readout">
          <span className="font-semibold text-white">{asset.symbol}</span>
          <span>
            O <strong className="text-slate-100">{formatPrice(inspected.open, asset.decimals)}</strong>
          </span>
          <span>
            H <strong className="text-emerald-300">{formatPrice(inspected.high, asset.decimals)}</strong>
          </span>
          <span>
            L <strong className="text-rose-300">{formatPrice(inspected.low, asset.decimals)}</strong>
          </span>
          <span>
            C{' '}
            <strong className={candleStats.isBullish ? 'text-emerald-400' : 'text-rose-400'}>
              {formatPrice(inspected.close, asset.decimals)}
            </strong>
          </span>
          <span className={candleStats.changeAbs >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
            {candleStats.changeAbs >= 0 ? '+' : ''}
            {candleStats.changePct.toFixed(2)}%
          </span>
          <span className="text-slate-400">{formatUtcTime(inspected.time)} UTC</span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-[10px]">
          <span className="text-blue-400">
            EMA {config.emaFast}: {formatPrice(inspectedEmaFast, asset.decimals)}
          </span>
          <span className="text-amber-400">
            EMA {config.emaSlow}: {formatPrice(inspectedEmaSlow, asset.decimals)}
          </span>
          <span className="text-slate-400">BB ({config.bbPeriod})</span>
        </div>
      </div>

      {/* Interactive SVG Candlestick Plot */}
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        className={`h-auto w-full select-none touch-pan-y sm:h-64 ${
          crosshairEnabled ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerLeave}
        onPointerLeave={handlePointerLeave}
        aria-label={`${asset.symbol} candlestick price chart`}
      >
        {/* Horizontal price grid */}
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = padT + ratio * plotH;
          const price = computed.maxPrice - ratio * computed.span;
          return (
            <g key={ratio}>
              <line
                x1={padL}
                y1={y}
                x2={padL + plotW}
                y2={y}
                stroke="#1E293B"
                strokeWidth="1"
              />
              <text
                x={padL + plotW + 6}
                y={y + 3.5}
                fill="#64748B"
                fontSize="10"
                fontFamily="monospace"
              >
                {formatPrice(price, asset.decimals)}
              </text>
            </g>
          );
        })}

        {/* Bollinger Bands */}
        <polyline
          fill="none"
          stroke="#475569"
          strokeWidth="1"
          strokeDasharray="3 3"
          points={computed.bbUpperPoints}
        />
        <polyline
          fill="none"
          stroke="#475569"
          strokeWidth="1"
          strokeDasharray="3 3"
          points={computed.bbLowerPoints}
        />

        {/* EMAs */}
        <polyline
          fill="none"
          stroke="#3B82F6"
          strokeWidth="1.6"
          points={computed.emaFastPoints}
        />
        <polyline
          fill="none"
          stroke="#F59E0B"
          strokeWidth="1.6"
          points={computed.emaSlowPoints}
        />

        {/* Candlesticks */}
        {visibleCandles.map((candle, i) => {
          const cx = padL + i * computed.slotW + computed.slotW / 2;
          const bull = candle.close >= candle.open;
          const color = bull ? '#10B981' : '#F43F5E';
          const yHigh = computed.toY(candle.high);
          const yLow = computed.toY(candle.low);
          const yTop = Math.min(computed.toY(candle.open), computed.toY(candle.close));
          const bodyH = Math.max(2, Math.abs(computed.toY(candle.close) - computed.toY(candle.open)));
          const isInspectedBar = activeInspection?.idx === i;

          return (
            <g key={`${candle.time}-${i}`}>
              <rect
                x={padL + i * computed.slotW}
                y={padT}
                width={computed.slotW}
                height={plotH}
                fill={isInspectedBar ? 'rgba(59,130,246,0.09)' : 'transparent'}
              />
              <line x1={cx} y1={yHigh} x2={cx} y2={yLow} stroke={color} strokeWidth="1.3" />
              <rect
                x={cx - computed.bodyW / 2}
                y={yTop}
                width={computed.bodyW}
                height={bodyH}
                fill={color}
                rx="0.7"
              />
            </g>
          );
        })}

        {/* Current Visible Right-Edge Price Reference Line */}
        <line
          x1={padL}
          y1={computed.toY(lastCandle.close)}
          x2={padL + plotW}
          y2={computed.toY(lastCandle.close)}
          stroke="#38BDF8"
          strokeWidth="1"
          strokeDasharray="2 2"
        />
        <rect
          x={padL + plotW + 2}
          y={computed.toY(lastCandle.close) - 8}
          width={68}
          height={16}
          rx="2"
          fill="#0284C7"
        />
        <text
          x={padL + plotW + 6}
          y={computed.toY(lastCandle.close) + 3.5}
          fill="#FFFFFF"
          fontSize="10"
          fontFamily="monospace"
        >
          {formatPrice(lastCandle.close, asset.decimals)}
        </text>

        {/* Latest Signal Marker (when visible) */}
        {signalMarkerIdx >= 0 && latestSignal && (
          <g>
            <circle
              cx={padL + signalMarkerIdx * computed.slotW + computed.slotW / 2}
              cy={computed.toY(visibleCandles[signalMarkerIdx].close)}
              r="5"
              fill={latestSignal.direction === 'CALL' ? '#10B981' : '#F43F5E'}
              stroke="#0B1220"
              strokeWidth="2"
            />
          </g>
        )}

        {/* Bottom Time Axis Labels */}
        {[0, 0.33, 0.66, 1].map((pct) => {
          const idx = Math.min(
            visibleCandles.length - 1,
            Math.floor(pct * (visibleCandles.length - 1))
          );
          const cx = padL + idx * computed.slotW + computed.slotW / 2;
          return (
            <text
              key={pct}
              x={cx}
              y={height - 6}
              textAnchor="middle"
              fill="#64748B"
              fontSize="10"
              fontFamily="monospace"
            >
              {formatUtcTime(visibleCandles[idx].time).slice(0, 5)}
            </text>
          );
        })}

        {/* Active Crosshair Lines + Axis Price/Time Callouts */}
        {activeInspection && (
          <g data-testid="chart-crosshair-overlay" pointerEvents="none">
            <line
              x1={activeInspection.centerX}
              y1={padT}
              x2={activeInspection.centerX}
              y2={padT + plotH}
              stroke={activeInspection.isPinned ? '#F59E0B' : '#94A3B8'}
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            <line
              x1={padL}
              y1={activeInspection.y}
              x2={padL + plotW}
              y2={activeInspection.y}
              stroke={activeInspection.isPinned ? '#F59E0B' : '#94A3B8'}
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            <circle
              cx={activeInspection.centerX}
              cy={computed.toY(inspected.close)}
              r="3.5"
              fill={activeInspection.isPinned ? '#F59E0B' : '#60A5FA'}
              stroke="#0B1220"
              strokeWidth="1.5"
            />

            {/* Right-axis crosshair price tag */}
            <rect
              x={padL + plotW + 2}
              y={Math.min(padT + plotH - 16, Math.max(padT, activeInspection.y - 8))}
              width={68}
              height={16}
              rx="2"
              fill={activeInspection.isPinned ? '#B45309' : '#334155'}
              stroke={activeInspection.isPinned ? '#F59E0B' : '#64748B'}
              strokeWidth="0.8"
            />
            <text
              x={padL + plotW + 6}
              y={Math.min(padT + plotH - 16, Math.max(padT, activeInspection.y - 8)) + 11.5}
              fill="#F8FAFC"
              fontSize="10"
              fontFamily="monospace"
            >
              {formatPrice(activeInspection.price, asset.decimals)}
            </text>

            {/* Bottom-axis crosshair time tag */}
            <rect
              x={Math.min(padL + plotW - 60, Math.max(padL, activeInspection.centerX - 30))}
              y={height - 19}
              width={60}
              height={15}
              rx="2"
              fill={activeInspection.isPinned ? '#B45309' : '#334155'}
              stroke={activeInspection.isPinned ? '#F59E0B' : '#64748B'}
              strokeWidth="0.8"
            />
            <text
              x={Math.min(padL + plotW - 60, Math.max(padL, activeInspection.centerX - 30)) + 30}
              y={height - 8}
              textAnchor="middle"
              fill="#F8FAFC"
              fontSize="9.5"
              fontFamily="monospace"
            >
              {formatUtcTime(inspected.time)}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
