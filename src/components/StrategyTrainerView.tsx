import { useMemo } from 'react';
import {
  CheckCircle2,
  Cpu,
  Play,
  ShieldAlert,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { CompoundingRiskPanel } from './CompoundingRiskPanel';
import { EquityCurveChart } from './EquityCurveChart';
import {
  type Candle,
  POCKET_ASSETS,
  type StrategyConfig,
  type Timeframe,
  type TrainingResult,
  getEffectiveRiskConfig,
  runBacktest,
} from '../lib/tradingEngine';

interface StrategyTrainerViewProps {
  candles: Candle[];
  activeAsset: string;
  activeTimeframe: Timeframe;
  config: StrategyConfig;
  trainingResult: TrainingResult | null;
  onChangeAsset: (asset: string) => void;
  onChangeTimeframe: (tf: Timeframe) => void;
  onUpdateConfig: (next: StrategyConfig) => void;
  onRunTraining: () => void;
  onApplyCandidate: (candidateConfig: StrategyConfig) => void;
}

export function StrategyTrainerView({
  candles,
  activeAsset,
  activeTimeframe,
  config,
  trainingResult,
  onChangeAsset,
  onChangeTimeframe,
  onUpdateConfig,
  onRunTraining,
  onApplyCandidate,
}: StrategyTrainerViewProps) {
  const risk = useMemo(() => getEffectiveRiskConfig(config), [config]);

  const liveBacktest = useMemo(
    () => runBacktest(candles, config, activeAsset, activeTimeframe),
    [candles, config, activeAsset, activeTimeframe]
  );

  const updateRisk = (patch: Partial<typeof risk>) => {
    onUpdateConfig({
      ...config,
      riskManagement: {
        ...risk,
        ...patch,
      },
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#111827] p-4">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <Cpu className="h-4 w-4 text-blue-400" />
            Strategy Optimizer & Advanced Risk Management
          </h2>
          <p className="text-xs text-slate-400">
            Sweep 81 EMA / RSI / indicator weight combinations against historical candles and lock Daily Profit Targets, Daily Stop-Loss & Cool-Down timers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={activeAsset}
            onChange={(e) => onChangeAsset(e.target.value)}
            aria-label="Trainer asset selector"
            className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-white"
          >
            {POCKET_ASSETS.map((a) => (
              <option key={a.symbol} value={a.symbol}>
                {a.label} ({a.payout}%)
              </option>
            ))}
          </select>

          <div className="inline-flex rounded border border-slate-700 bg-slate-900 p-0.5 text-[11px]">
            {(['M1', 'M3', 'M5'] as Timeframe[]).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => onChangeTimeframe(tf)}
                className={`rounded px-2 py-0.5 font-mono cursor-pointer ${
                  activeTimeframe === tf ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onRunTraining}
            className="inline-flex items-center gap-1 rounded bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-500 cursor-pointer"
          >
            <Play className="h-3 w-3" />
            Train & Optimize (81 Combos)
          </button>
        </div>
      </div>

      {/* Config + Risk Guard */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Indicators & Confidence */}
        <div className="rounded-lg border border-slate-800 bg-[#111827] p-4">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
            <Sliders className="h-4 w-4 text-blue-400" />
            Signal Engine Parameters
          </h3>

          <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
            <div>
              <label className="block text-[11px] text-slate-400">EMA Fast</label>
              <input
                type="number"
                min={2}
                max={30}
                value={config.emaFast}
                onChange={(e) =>
                  onUpdateConfig({ ...config, emaFast: Math.max(2, Number(e.target.value) || 9) })
                }
                className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400">EMA Slow</label>
              <input
                type="number"
                min={5}
                max={60}
                value={config.emaSlow}
                onChange={(e) =>
                  onUpdateConfig({ ...config, emaSlow: Math.max(5, Number(e.target.value) || 21) })
                }
                className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400">Min Confidence (%)</label>
              <input
                type="number"
                min={50}
                max={95}
                value={config.minConfidence}
                onChange={(e) =>
                  onUpdateConfig({
                    ...config,
                    minConfidence: Math.min(95, Math.max(50, Number(e.target.value) || 68)),
                  })
                }
                className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400">RSI Oversold</label>
              <input
                type="number"
                min={10}
                max={45}
                value={config.rsiOversold}
                onChange={(e) =>
                  onUpdateConfig({
                    ...config,
                    rsiOversold: Math.min(45, Math.max(10, Number(e.target.value) || 30)),
                  })
                }
                className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400">RSI Overbought</label>
              <input
                type="number"
                min={55}
                max={90}
                value={config.rsiOverbought}
                onChange={(e) =>
                  onUpdateConfig({
                    ...config,
                    rsiOverbought: Math.min(90, Math.max(55, Number(e.target.value) || 70)),
                  })
                }
                className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400">Stake Amount ($)</label>
              <input
                type="number"
                min={1}
                max={5000}
                value={config.stakeAmount}
                onChange={(e) =>
                  onUpdateConfig({
                    ...config,
                    stakeAmount: Math.max(1, Number(e.target.value) || 25),
                  })
                }
                className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-white"
              />
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3 text-[11px]">
            <button
              type="button"
              onClick={() => onUpdateConfig({ ...config, useMartingale: !config.useMartingale })}
              className={`rounded border px-2 py-0.5 font-medium cursor-pointer ${
                config.useMartingale
                  ? 'border-emerald-500/40 bg-emerald-600/20 text-emerald-300'
                  : 'border-slate-700 bg-slate-900 text-slate-400'
              }`}
            >
              1-Step Martingale: {config.useMartingale ? 'ON' : 'OFF'}
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateConfig({
                  ...config,
                  language: config.language === 'hinglish' ? 'en' : 'hinglish',
                })
              }
              className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-medium text-slate-200 hover:border-blue-500 cursor-pointer"
            >
              Language: {config.language === 'hinglish' ? 'Hinglish' : 'English'}
            </button>
          </div>

          {/* Live Backtest KPI Row */}
          <div className="mt-3 grid grid-cols-4 gap-2 text-center font-mono text-xs">
            <div className="rounded border border-slate-800 bg-[#0B1220] p-2">
              <div className="text-[10px] text-slate-400">Win Rate</div>
              <div className="font-semibold text-emerald-400">{liveBacktest.winRate}%</div>
            </div>
            <div className="rounded border border-slate-800 bg-[#0B1220] p-2">
              <div className="text-[10px] text-slate-400">Trades</div>
              <div className="font-semibold text-white">{liveBacktest.totalSignals}</div>
            </div>
            <div className="rounded border border-slate-800 bg-[#0B1220] p-2">
              <div className="text-[10px] text-slate-400">Profit Factor</div>
              <div className="font-semibold text-blue-300">{liveBacktest.profitFactor}x</div>
            </div>
            <div className="rounded border border-slate-800 bg-[#0B1220] p-2">
              <div className="text-[10px] text-slate-400">Sim Net</div>
              <div
                className={`font-semibold ${
                  liveBacktest.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {liveBacktest.netProfit >= 0 ? '+' : '-'}${Math.abs(liveBacktest.netProfit).toFixed(0)}
              </div>
            </div>
          </div>
        </div>

        {/* Advanced Risk Management */}
        <div className="rounded-lg border border-slate-800 bg-[#111827] p-4">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
            <ShieldAlert className="h-4 w-4 text-rose-400" />
            Risk Guard: Daily TP Target, Stop-Loss & Cool-Down
          </h3>

          <div className="space-y-3 text-xs">
            {/* Daily Take Profit Target */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-[#0B1220] p-2.5">
              <div>
                <div className="font-medium text-emerald-300">Daily Take-Profit Target</div>
                <div className="text-[11px] text-slate-400">
                  Auto-lock daily profits and pause auto-signals when hit
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  aria-label="Daily take profit amount"
                  min={10}
                  max={100000}
                  value={risk.dailyTakeProfitAmount}
                  onChange={(e) =>
                    updateRisk({
                      dailyTakeProfitAmount: Math.max(10, Number(e.target.value) || 300),
                    })
                  }
                  className="w-24 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-emerald-300"
                />
                <button
                  type="button"
                  onClick={() => updateRisk({ dailyTakeProfitEnabled: !risk.dailyTakeProfitEnabled })}
                  className={`rounded border px-2 py-1 text-[11px] font-mono cursor-pointer ${
                    risk.dailyTakeProfitEnabled
                      ? 'border-emerald-500/40 bg-emerald-600/20 text-emerald-300'
                      : 'border-slate-700 bg-slate-900 text-slate-400'
                  }`}
                >
                  {risk.dailyTakeProfitEnabled ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>

            {/* Daily Stop Loss */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-[#0B1220] p-2.5">
              <div>
                <div className="font-medium text-rose-300">Daily Stop-Loss Limit</div>
                <div className="text-[11px] text-slate-400">
                  Halt automated entries if daily net loss hits cap
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  aria-label="Daily stop loss amount"
                  min={10}
                  max={50000}
                  value={risk.dailyStopLossAmount}
                  onChange={(e) =>
                    updateRisk({
                      dailyStopLossAmount: Math.max(10, Number(e.target.value) || 200),
                    })
                  }
                  className="w-24 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-rose-300"
                />
                <button
                  type="button"
                  onClick={() => updateRisk({ dailyStopLossEnabled: !risk.dailyStopLossEnabled })}
                  className={`rounded border px-2 py-1 text-[11px] font-mono cursor-pointer ${
                    risk.dailyStopLossEnabled
                      ? 'border-rose-500/40 bg-rose-600/20 text-rose-300'
                      : 'border-slate-700 bg-slate-900 text-slate-400'
                  }`}
                >
                  {risk.dailyStopLossEnabled ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>

            {/* Cool-Down Period */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-[#0B1220] p-2.5">
              <div>
                <div className="font-medium text-amber-300">Consecutive Loss Cool-Down</div>
                <div className="text-[11px] text-slate-400">
                  Pause signals temporarily after consecutive losses
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  aria-label="Max consecutive losses"
                  min={1}
                  max={10}
                  value={risk.maxConsecutiveLosses}
                  onChange={(e) =>
                    updateRisk({
                      maxConsecutiveLosses: Math.min(10, Math.max(1, Number(e.target.value) || 3)),
                    })
                  }
                  className="w-14 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-white"
                />
                <span className="text-[11px] text-slate-400">L /</span>
                <input
                  type="number"
                  aria-label="Cool down minutes"
                  min={1}
                  max={240}
                  value={risk.coolDownMinutes}
                  onChange={(e) =>
                    updateRisk({
                      coolDownMinutes: Math.min(240, Math.max(1, Number(e.target.value) || 15)),
                    })
                  }
                  className="w-16 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-white"
                />
                <span className="text-[11px] text-slate-400">m</span>
                <button
                  type="button"
                  onClick={() => updateRisk({ coolDownEnabled: !risk.coolDownEnabled })}
                  className={`rounded border px-2 py-1 text-[11px] font-mono cursor-pointer ${
                    risk.coolDownEnabled
                      ? 'border-amber-500/40 bg-amber-600/20 text-amber-300'
                      : 'border-slate-700 bg-slate-900 text-slate-400'
                  }`}
                >
                  {risk.coolDownEnabled ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Dynamic Compounding Calculator & Martingale Risk Table */}
      <CompoundingRiskPanel
        activeAsset={activeAsset}
        config={config}
        onUpdateConfig={onUpdateConfig}
        contextLabel="Strategy Trainer"
      />

      {/* Training Results + Equity Curve */}
      {trainingResult && (
        <div className="space-y-4 rounded-lg border border-slate-800 bg-[#111827] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                <Sparkles className="h-4 w-4 text-emerald-400" />
                Top Ranked Candidates ({trainingResult.asset} · {trainingResult.timeframe})
              </h3>
              <p className="text-xs text-slate-400">
                Best Win Rate: {trainingResult.bestCandidate.backtest.winRate}% · Skipped by Risk Guard:{' '}
                {trainingResult.bestCandidate.backtest.skippedByRiskGuard} signals
              </p>
            </div>
            <button
              type="button"
              onClick={() => onApplyCandidate(trainingResult.bestCandidate.config)}
              className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500 cursor-pointer"
            >
              <CheckCircle2 className="h-3 w-3" />
              Deploy #1 Candidate to Bot
            </button>
          </div>

          <EquityCurveChart
            baselineCurve={trainingResult.baseline.equityCurve}
            trainedCurve={trainingResult.bestCandidate.backtest.equityCurve}
          />

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-1.5 pr-3">Rank</th>
                  <th className="py-1.5 pr-3">Strategy</th>
                  <th className="py-1.5 pr-3 font-mono">Win Rate</th>
                  <th className="py-1.5 pr-3 font-mono">Trades</th>
                  <th className="py-1.5 pr-3 font-mono">PF</th>
                  <th className="py-1.5 pr-3 font-mono">Net P&L</th>
                  <th className="py-1.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {trainingResult.candidates.map((cand) => (
                  <tr key={cand.config.id} className="border-b border-slate-800/60 text-slate-200">
                    <td className="py-2 pr-3 font-mono text-slate-400">#{cand.rank}</td>
                    <td className="py-2 pr-3 font-medium">{cand.label}</td>
                    <td className="py-2 pr-3 font-mono text-emerald-400">
                      {cand.backtest.winRate}%
                    </td>
                    <td className="py-2 pr-3 font-mono">{cand.backtest.totalSignals}</td>
                    <td className="py-2 pr-3 font-mono">{cand.backtest.profitFactor}x</td>
                    <td
                      className={`py-2 pr-3 font-mono ${
                        cand.backtest.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {cand.backtest.netProfit >= 0 ? '+' : '-'}$
                      {Math.abs(cand.backtest.netProfit).toFixed(2)}
                    </td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        onClick={() => onApplyCandidate(cand.config)}
                        className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-200 hover:border-blue-500 hover:text-white cursor-pointer"
                      >
                        Apply
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
