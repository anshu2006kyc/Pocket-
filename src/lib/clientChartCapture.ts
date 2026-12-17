import {
  type AssetInfo,
  type Candle,
  type SessionProofSummary,
  type StrategyConfig,
  type TradingSignal,
  calculateEMA,
  formatPrice,
} from './tradingEngine';

export function renderSignalChartSnapshotDataUrl(
  candles: Candle[],
  config: StrategyConfig,
  asset: AssetInfo,
  signal: TradingSignal
): string | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 760;
  canvas.height = 400;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#0B1220';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Header strip
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, canvas.width, 44);
  ctx.fillStyle = '#F8FAFC';
  ctx.font = 'bold 15px Inter, system-ui, sans-serif';
  ctx.fillText(
    `${asset.symbol} · ${signal.timeframe} · ${signal.direction} (${signal.confidence}%)`,
    18,
    27
  );

  ctx.fillStyle = signal.direction === 'CALL' ? '#10B981' : '#F43F5E';
  ctx.fillRect(canvas.width - 150, 10, 132, 24);
  ctx.fillStyle = '#0B111E';
  ctx.font = 'bold 12px monospace';
  ctx.fillText(
    signal.direction === 'CALL' ? 'CALL / UPAR ▲' : 'PUT / NICHE ▼',
    canvas.width - 138,
    26
  );

  const slice = candles.slice(-60);
  if (slice.length < 4) return canvas.toDataURL('image/png');

  const padL = 24;
  const padR = 76;
  const padT = 62;
  const padB = 46;
  const chartW = canvas.width - padL - padR;
  const chartH = canvas.height - padT - padB;

  const highMax = Math.max(...slice.map((c) => c.high));
  const lowMin = Math.min(...slice.map((c) => c.low));
  const span = Math.max(highMax - lowMin, asset.pip * 2);
  const toY = (p: number) => padT + ((highMax - p) / span) * chartH;

  // Grid
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#94A3B8';
  ctx.font = '11px monospace';
  for (let i = 0; i <= 4; i++) {
    const gy = padT + (chartH / 4) * i;
    const priceVal = highMax - (span / 4) * i;
    ctx.beginPath();
    ctx.moveTo(padL, gy);
    ctx.lineTo(padL + chartW, gy);
    ctx.stroke();
    ctx.fillText(formatPrice(priceVal, asset.decimals), padL + chartW + 8, gy + 4);
  }

  const slotW = chartW / slice.length;
  const bodyW = Math.max(4, slotW * 0.62);

  for (let i = 0; i < slice.length; i++) {
    const c = slice[i];
    const cx = padL + i * slotW + slotW / 2;
    const bull = c.close >= c.open;
    ctx.strokeStyle = bull ? '#10B981' : '#F43F5E';
    ctx.fillStyle = bull ? '#10B981' : '#F43F5E';

    ctx.beginPath();
    ctx.moveTo(cx, toY(c.high));
    ctx.lineTo(cx, toY(c.low));
    ctx.stroke();

    const yTop = Math.min(toY(c.open), toY(c.close));
    const bh = Math.max(2, Math.abs(toY(c.close) - toY(c.open)));
    ctx.fillRect(cx - bodyW / 2, yTop, bodyW, bh);
  }

  // EMAs
  const closes = slice.map((c) => c.close);
  const emaFast = calculateEMA(closes, config.emaFast);
  const emaSlow = calculateEMA(closes, config.emaSlow);

  const drawSeries = (vals: number[], color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    vals.forEach((v, idx) => {
      const x = padL + idx * slotW + slotW / 2;
      const y = toY(v);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  };
  drawSeries(emaFast, '#3B82F6');
  drawSeries(emaSlow, '#F59E0B');

  // Footer watermark
  ctx.fillStyle = '#94A3B8';
  ctx.font = '11px Inter, system-ui, sans-serif';
  ctx.fillText(
    `Entry UTC: ${signal.entryTimeUtc} · ${config.channelFooter}`,
    18,
    canvas.height - 16
  );

  return canvas.toDataURL('image/png');
}

export function renderSessionProofSnapshotDataUrl(
  summary: SessionProofSummary,
  config: StrategyConfig
): string | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 380;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#0B1220';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#111827';
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 2;
  ctx.fillRect(20, 20, canvas.width - 40, canvas.height - 40);
  ctx.strokeRect(20, 20, canvas.width - 40, canvas.height - 40);

  ctx.fillStyle = '#10B981';
  ctx.fillRect(20, 20, canvas.width - 40, 6);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = 'bold 20px Inter, system-ui, sans-serif';
  ctx.fillText(`VIP SESSION PROOF RECAP · ${summary.dateLabel}`, 44, 66);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '13px monospace';
  ctx.fillText(
    `Accuracy: ${summary.winRate}%  |  Direct Wins: ${summary.directWins}  |  MTG Wins: ${summary.mtgWins}  |  Losses: ${summary.losses}`,
    44,
    98
  );

  const pnlText =
    summary.netProfit >= 0
      ? `NET PROFIT: +$${summary.netProfit.toFixed(2)}`
      : `NET P&L: -$${Math.abs(summary.netProfit).toFixed(2)}`;
  ctx.fillStyle = summary.netProfit >= 0 ? '#10B981' : '#F43F5E';
  ctx.font = 'bold 24px monospace';
  ctx.fillText(pnlText, 44, 138);

  const list = summary.trades.slice(0, 5);
  ctx.font = '13px monospace';
  list.forEach((t, idx) => {
    const y = 180 + idx * 30;
    const isWin = t.outcome !== 'LOSS';
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(44, y - 18, canvas.width - 88, 24);
    ctx.fillStyle = isWin ? '#10B981' : '#F43F5E';
    const pnl =
      t.profitDelta >= 0 ? `+$${t.profitDelta.toFixed(2)}` : `-$${Math.abs(t.profitDelta).toFixed(2)}`;
    ctx.fillText(
      `${isWin ? 'WIN ' : 'LOSS'}  ${t.entryTimeUtc.slice(0, 5)}  ${t.asset.padEnd(13)}  ${t.direction.padEnd(4)}  ${pnl}`,
      54,
      y - 2
    );
  });

  ctx.fillStyle = '#64748B';
  ctx.font = '11px Inter, system-ui, sans-serif';
  ctx.fillText(config.channelFooter, 44, canvas.height - 34);

  return canvas.toDataURL('image/png');
}
