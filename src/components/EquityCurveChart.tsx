interface EquityCurveChartProps {
  baselineCurve: number[];
  trainedCurve: number[];
}

export function EquityCurveChart({ baselineCurve, trainedCurve }: EquityCurveChartProps) {
  const width = 640;
  const height = 180;
  const padL = 44;
  const padR = 14;
  const padT = 14;
  const padB = 22;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allVals = [...baselineCurve, ...trainedCurve, 0];
  const minVal = Math.min(...allVals);
  const maxVal = Math.max(...allVals);
  const span = Math.max(10, maxVal - minVal);
  const toY = (v: number) => padT + ((maxVal - v) / span) * plotH;

  const buildPoints = (arr: number[]) => {
    const safe = arr.length > 1 ? arr : [0, arr[0] ?? 0];
    return safe
      .map((val, idx) => {
        const x = padL + (idx / Math.max(1, safe.length - 1)) * plotW;
        return `${x.toFixed(1)},${toY(val).toFixed(1)}`;
      })
      .join(' ');
  };

  const zeroY = toY(0);

  return (
    <div className="rounded-md border border-slate-800 bg-[#0B1220] p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="font-medium text-slate-200">Backtest Equity Curve Comparison</span>
        <div className="flex items-center gap-3 font-mono text-[10px]">
          <span className="text-slate-400">┄ Baseline Model</span>
          <span className="text-emerald-400">● Trained Candidate</span>
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="h-44 w-full select-none">
        {[0, 0.5, 1].map((ratio) => {
          const y = padT + ratio * plotH;
          const v = maxVal - ratio * span;
          return (
            <g key={ratio}>
              <line x1={padL} y1={y} x2={padL + plotW} y2={y} stroke="#1E293B" strokeWidth="1" />
              <text
                x={padL - 6}
                y={y + 3.5}
                textAnchor="end"
                fill="#64748B"
                fontSize="10"
                fontFamily="monospace"
              >
                ${Math.round(v)}
              </text>
            </g>
          );
        })}

        <line
          x1={padL}
          y1={zeroY}
          x2={padL + plotW}
          y2={zeroY}
          stroke="#475569"
          strokeWidth="1"
          strokeDasharray="3 3"
        />

        <polyline
          fill="none"
          stroke="#64748B"
          strokeWidth="1.6"
          strokeDasharray="4 3"
          points={buildPoints(baselineCurve)}
        />
        <polyline
          fill="none"
          stroke="#10B981"
          strokeWidth="2.2"
          points={buildPoints(trainedCurve)}
        />
      </svg>
    </div>
  );
}
