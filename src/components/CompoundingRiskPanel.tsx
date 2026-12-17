import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  Check,
  RotateCcw,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import {
  type StrategyConfig,
  calculateCompoundingAndMartingalePlan,
  getAssetInfo,
  getEffectiveCompoundingConfig,
} from '../lib/tradingEngine';

interface CompoundingRiskPanelProps {
  activeAsset: string;
  config: StrategyConfig;
  onUpdateConfig: (next: StrategyConfig) => void;
  contextLabel?: 'Signal Console' | 'Strategy Trainer';
}

export function CompoundingRiskPanel({
  activeAsset,
  config,
  onUpdateConfig,
  contextLabel = 'Signal Console',
}: CompoundingRiskPanelProps) {
  const asset = useMemo(() => getAssetInfo(activeAsset), [activeAsset]);
  const comp = useMemo(() => getEffectiveCompoundingConfig(config), [config]);

  const [customPayoutPct, setCustomPayoutPct] = useState<number | null>(null);
  const [stakeAppliedNote, setStakeAppliedNote] = useState<string | null>(null);

  useEffect(() => {
    setCustomPayoutPct(null);
  }, [activeAsset]);

  const effectivePayoutPct = customPayoutPct ?? asset.payout;

  const plan = useMemo(
    () =>
      calculateCompoundingAndMartingalePlan({
        accountBalance: comp.accountBalance,
        baseRiskPct: comp.baseRiskPct,
        payoutPct: effectivePayoutPct,
        martingaleSteps: comp.martingaleSteps,
        martingaleMultiplier: comp.martingaleMultiplier,
        compoundingSessions: comp.compoundingSessions,
        reinvestProfitPct: comp.reinvestProfitPct,
        winsPerSession: comp.winsPerSession,
      }),
    [comp, effectivePayoutPct]
  );

  const updateCompounding = (patch: Partial<typeof comp>) => {
    onUpdateConfig({
      ...config,
      compounding: {
        ...comp,
        ...patch,
      },
    });
  };

  const handleApplyStakeToBot = () => {
    onUpdateConfig({
      ...config,
      stakeAmount: plan.baseStake,
      useMartingale: comp.martingaleSteps > 0,
      compounding: comp,
    });
    setStakeAppliedNote(`Synced $${plan.baseStake.toFixed(2)} base stake to bot`);
    window.setTimeout(() => setStakeAppliedNote(null), 3000);
  };

  const hasNegativeRecoveryStep = plan.martingaleRows.some(
    (row) => row.step > 0 && row.netProfitIfWon <= 0
  );
  const exceedsBalance = plan.totalChainExposure > plan.accountBalance;

  const ratingTextClass =
    plan.safeRiskRating === 'CONSERVATIVE'
      ? 'text-emerald-400'
      : plan.safeRiskRating === 'BALANCED'
      ? 'text-blue-300'
      : plan.safeRiskRating === 'AGGRESSIVE'
      ? 'text-amber-300'
      : 'text-rose-400';

  const isStakeAlreadySynced =
    Math.abs(config.stakeAmount - plan.baseStake) < 0.01 &&
    config.useMartingale === (comp.martingaleSteps > 0);

  return (
    <section
      aria-label={`Dynamic Compounding Calculator and Martingale Risk Table (${contextLabel})`}
      className="min-w-0 overflow-hidden space-y-4 rounded-lg border border-slate-800 bg-[#111827] p-4"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Calculator className="h-4 w-4 text-blue-400" />
            Dynamic Compounding & Martingale Risk Calculator
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            {asset.label} ({effectivePayoutPct}% payout) · Progressive stake sizing across{' '}
            {comp.martingaleSteps === 0
              ? 'flat entries (No MTG)'
              : `${comp.martingaleSteps} Martingale step${comp.martingaleSteps > 1 ? 's' : ''} (${comp.martingaleMultiplier}x)`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {stakeAppliedNote && (
            <span className="font-mono text-[11px] text-emerald-400" role="status">
              {stakeAppliedNote}
            </span>
          )}
          <button
            type="button"
            onClick={handleApplyStakeToBot}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              isStakeAlreadySynced
                ? 'border border-emerald-500/40 bg-emerald-600/20 text-emerald-200 hover:bg-emerald-600/30'
                : 'bg-blue-600 text-white hover:bg-blue-500'
            }`}
          >
            {isStakeAlreadySynced ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <TrendingUp className="h-3.5 w-3.5" />
            )}
            Apply ${plan.baseStake.toFixed(2)} Stake to Bot
          </button>
        </div>
      </div>

      {/* Calculator Parameter Controls */}
      <div className="grid grid-cols-2 gap-3 border-t border-slate-800 pt-3 text-xs sm:grid-cols-3 lg:grid-cols-6">
        <div>
          <label
            htmlFor={`comp-balance-${contextLabel}`}
            className="block text-[11px] text-slate-400"
          >
            Account Balance ($)
          </label>
          <input
            id={`comp-balance-${contextLabel}`}
            type="number"
            min={10}
            max={1000000}
            step={10}
            value={comp.accountBalance}
            onChange={(e) =>
              updateCompounding({
                accountBalance: Math.max(10, Number(e.target.value) || 500),
              })
            }
            className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono tabular-nums text-white"
          />
        </div>

        <div>
          <label
            htmlFor={`comp-risk-${contextLabel}`}
            className="block text-[11px] text-slate-400"
          >
            Base Risk (%)
          </label>
          <input
            id={`comp-risk-${contextLabel}`}
            type="number"
            min={0.25}
            max={50}
            step={0.25}
            value={comp.baseRiskPct}
            onChange={(e) =>
              updateCompounding({
                baseRiskPct: Math.min(50, Math.max(0.25, Number(e.target.value) || 2)),
              })
            }
            className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono tabular-nums text-white"
          />
        </div>

        <div>
          <label
            htmlFor={`comp-mult-${contextLabel}`}
            className="block text-[11px] text-slate-400"
          >
            MTG Multiplier (x)
          </label>
          <input
            id={`comp-mult-${contextLabel}`}
            type="number"
            min={1.2}
            max={3.5}
            step={0.05}
            value={comp.martingaleMultiplier}
            onChange={(e) =>
              updateCompounding({
                martingaleMultiplier: Math.min(3.5, Math.max(1.2, Number(e.target.value) || 2.15)),
              })
            }
            className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono tabular-nums text-white"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <label htmlFor={`comp-payout-${contextLabel}`}>Payout (%)</label>
            {customPayoutPct !== null && (
              <button
                type="button"
                onClick={() => setCustomPayoutPct(null)}
                className="inline-flex items-center gap-0.5 text-[10px] text-blue-300 hover:text-blue-200 cursor-pointer"
                title={`Reset to ${asset.symbol} (${asset.payout}%)`}
              >
                <RotateCcw className="h-2.5 w-2.5" />
                {asset.payout}%
              </button>
            )}
          </div>
          <input
            id={`comp-payout-${contextLabel}`}
            type="number"
            min={50}
            max={100}
            step={1}
            value={effectivePayoutPct}
            onChange={(e) =>
              setCustomPayoutPct(Math.min(100, Math.max(50, Number(e.target.value) || asset.payout)))
            }
            className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono tabular-nums text-white"
          />
        </div>

        <div>
          <label
            htmlFor={`comp-sessions-${contextLabel}`}
            className="block text-[11px] text-slate-400"
          >
            Cycles · Wins/Cycle
          </label>
          <div className="mt-1 grid grid-cols-2 gap-1.5">
            <input
              id={`comp-sessions-${contextLabel}`}
              aria-label="Compounding cycles"
              type="number"
              min={1}
              max={12}
              value={comp.compoundingSessions}
              onChange={(e) =>
                updateCompounding({
                  compoundingSessions: Math.min(12, Math.max(1, Number(e.target.value) || 5)),
                })
              }
              className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono tabular-nums text-white"
            />
            <input
              aria-label="Wins per compounding cycle"
              type="number"
              min={1}
              max={10}
              value={comp.winsPerSession}
              onChange={(e) =>
                updateCompounding({
                  winsPerSession: Math.min(10, Math.max(1, Number(e.target.value) || 3)),
                })
              }
              className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono tabular-nums text-white"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor={`comp-reinvest-${contextLabel}`}
            className="block text-[11px] text-slate-400"
          >
            Reinvest Profit (%)
          </label>
          <select
            id={`comp-reinvest-${contextLabel}`}
            value={comp.reinvestProfitPct}
            onChange={(e) => updateCompounding({ reinvestProfitPct: Number(e.target.value) })}
            className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono tabular-nums text-white"
          >
            <option value={100}>100% Compound</option>
            <option value={75}>75% Compound / 25% Bank</option>
            <option value={50}>50% Compound / 50% Bank</option>
            <option value={25}>25% Compound / 75% Bank</option>
          </select>
        </div>
      </div>

      {/* Step Depth Selector + Summary Metrics */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[11px] text-slate-400">Martingale Depth:</span>
          <div className="inline-flex rounded border border-slate-700 bg-slate-900 p-0.5 text-[11px]">
            {[0, 1, 2, 3, 4].map((steps) => (
              <button
                key={steps}
                type="button"
                onClick={() => updateCompounding({ martingaleSteps: steps })}
                className={`rounded px-2.5 py-1 font-mono cursor-pointer whitespace-nowrap ${
                  comp.martingaleSteps === steps
                    ? 'bg-blue-600 text-white font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {steps === 0 ? 'No MTG' : `${steps}-Step`}
              </button>
            ))}
          </div>
        </div>

        {/* Unboxed Tabular KPI Summary Row */}
        <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono tabular-nums text-xs sm:flex sm:flex-wrap sm:items-center sm:gap-5">
          <div>
            <span className="text-slate-400">Base Stake: </span>
            <span className="font-semibold text-white">${plan.baseStake.toFixed(2)}</span>
          </div>
          <div>
            <span className="text-slate-400">Chain Risk: </span>
            <span className="font-semibold text-white">
              ${plan.totalChainExposure.toFixed(2)} ({plan.totalChainExposurePct}%)
            </span>
          </div>
          <div>
            <span className="text-slate-400">Risk Grade: </span>
            <span className={`inline-flex items-center gap-1 font-semibold ${ratingTextClass}`}>
              <ShieldCheck className="h-3.5 w-3.5" />
              {plan.safeRiskRating}
            </span>
          </div>
          <div>
            <span className="text-slate-400">Target ({comp.compoundingSessions}x): </span>
            <span className="font-semibold text-emerald-400">
              ${plan.projectedFinalBalance.toFixed(2)} (+{plan.projectedGrowthPct}%)
            </span>
          </div>
        </div>
      </div>

      {/* Risk Warning Alert if Chain Exceeds Balance or Multiplier Doesn't Recover */}
      {(exceedsBalance || hasNegativeRecoveryStep) && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <div>
            {exceedsBalance && (
              <p>
                Full {comp.martingaleSteps}-step chain (${plan.totalChainExposure.toFixed(2)}) exceeds your
                ${plan.accountBalance.toFixed(2)} balance. Reduce Base Risk % or Martingale Steps.
              </p>
            )}
            {hasNegativeRecoveryStep && (
              <p>
                At {effectivePayoutPct}% payout, a {comp.martingaleMultiplier}x multiplier does not
                fully recover prior step losses on later MTG steps. Increase multiplier to at least{' '}
                <strong>2.15x</strong> or <strong>2.30x</strong>.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Dual Risk & Compounding Tables */}
      <div className="min-w-0 grid grid-cols-1 gap-4 border-t border-slate-800 pt-3 xl:grid-cols-2">
        {/* Table 1: Martingale Progressive Stake & Risk Table */}
        <div className="min-w-0 overflow-x-auto">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
            <h3 className="text-xs font-semibold text-slate-200">
              Martingale Step Stake & Exposure Table
            </h3>
            <span className="font-mono text-[11px] text-slate-400">
              {comp.martingaleMultiplier}x · {effectivePayoutPct}% payout
            </span>
          </div>
          <table className="w-full text-left text-[11px] sm:text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[10px] sm:text-[11px] text-slate-400">
                <th className="py-1.5 pr-1.5 font-medium">Step</th>
                <th className="py-1.5 px-1.5 text-right font-medium">Stake</th>
                <th className="py-1.5 px-1.5 text-right font-medium">Cumul.</th>
                <th className="py-1.5 px-1.5 text-right font-medium">Risk %</th>
                <th className="py-1.5 px-1.5 text-right font-medium">Net Win</th>
                <th className="hidden sm:table-cell py-1.5 pl-1.5 text-right font-medium">Bal. Left</th>
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums">
              {plan.martingaleRows.map((row) => (
                <tr
                  key={row.step}
                  className="border-b border-slate-800/60 text-slate-200 hover:bg-slate-800/25"
                >
                  <td className="py-2 pr-1.5 font-sans font-medium text-white whitespace-nowrap">
                    {row.label}
                  </td>
                  <td className="py-2 px-1.5 text-right font-semibold text-blue-300 whitespace-nowrap">
                    ${row.stake.toFixed(2)}
                  </td>
                  <td className="py-2 px-1.5 text-right text-slate-300 whitespace-nowrap">
                    ${row.cumulativeRisk.toFixed(2)}
                  </td>
                  <td
                    className={`py-2 px-1.5 text-right whitespace-nowrap ${
                      row.balanceDrawdownPct > 35
                        ? 'text-rose-400'
                        : row.balanceDrawdownPct > 20
                        ? 'text-amber-300'
                        : 'text-slate-300'
                    }`}
                  >
                    {row.balanceDrawdownPct.toFixed(1)}%
                  </td>
                  <td
                    className={`py-2 px-1.5 text-right font-medium whitespace-nowrap ${
                      row.netProfitIfWon > 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {row.netProfitIfWon >= 0 ? '+' : '-'}${Math.abs(row.netProfitIfWon).toFixed(2)}
                  </td>
                  <td
                    className={`hidden sm:table-cell py-2 pl-1.5 text-right whitespace-nowrap ${
                      row.isWithinBalance ? 'text-slate-300' : 'text-rose-400 font-semibold'
                    }`}
                  >
                    {row.remainingBalanceIfLost >= 0 ? '$' : '-$'}
                    {Math.abs(row.remainingBalanceIfLost).toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Table 2: Dynamic Compounding Cycle Ladder */}
        <div className="min-w-0 overflow-x-auto xl:border-l xl:border-slate-800/80 xl:pl-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
            <h3 className="text-xs font-semibold text-slate-200">
              Dynamic Compounding Stake Ladder ({comp.compoundingSessions} Cycles)
            </h3>
            <span className="font-mono text-[11px] text-slate-400">
              {comp.winsPerSession} wins/cycle · {comp.reinvestProfitPct}% reinvest
              {plan.projectedBankedProfit > 0
                ? ` · Banked $${plan.projectedBankedProfit.toFixed(2)}`
                : ''}
            </span>
          </div>
          <table className="w-full text-left text-[11px] sm:text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[10px] sm:text-[11px] text-slate-400">
                <th className="py-1.5 pr-1.5 font-medium">Cycle</th>
                <th className="hidden sm:table-cell py-1.5 px-1.5 text-right font-medium">Start</th>
                <th className="py-1.5 px-1.5 text-right font-medium">Stake</th>
                <th className="py-1.5 px-1.5 text-right font-medium">MTG 1</th>
                <th className="py-1.5 px-1.5 text-right font-medium">Profit</th>
                <th className="py-1.5 pl-1.5 text-right font-medium">End Bal.</th>
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums">
              {plan.compoundingRows.map((row) => (
                <tr
                  key={row.session}
                  className="border-b border-slate-800/60 text-slate-200 hover:bg-slate-800/25"
                >
                  <td className="py-2 pr-1.5 font-sans font-medium text-slate-300 whitespace-nowrap">
                    Cycle {row.session}
                  </td>
                  <td className="hidden sm:table-cell py-2 px-1.5 text-right text-slate-300 whitespace-nowrap">
                    ${row.startingBalance.toFixed(2)}
                  </td>
                  <td className="py-2 px-1.5 text-right font-semibold text-blue-300 whitespace-nowrap">
                    ${row.baseStake.toFixed(2)}
                  </td>
                  <td className="py-2 px-1.5 text-right text-slate-300 whitespace-nowrap">
                    {row.step1MtgStake > 0 ? `$${row.step1MtgStake.toFixed(2)}` : '--'}
                  </td>
                  <td className="py-2 px-1.5 text-right text-emerald-400 whitespace-nowrap">
                    +${row.cycleGrossProfit.toFixed(2)}
                  </td>
                  <td className="py-2 pl-1.5 text-right font-semibold text-white whitespace-nowrap">
                    ${row.endingBalance.toFixed(2)}{' '}
                    <span className="hidden sm:inline text-[10px] font-normal text-emerald-400">
                      (+{row.cumulativeGainPct.toFixed(1)}%)
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
