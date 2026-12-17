import { useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Cookie,
  Globe,
  KeyRound,
  LogOut,
  RefreshCw,
  Send,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { PocketOptionStatusSnapshot } from '../lib/pocketOptionSessionHelpers';
import type { DailyScheduleConfig, Timeframe } from '../lib/tradingEngine';

interface PocketOptionSessionPanelProps {
  activeAsset: string;
  activeTimeframe: Timeframe;
  stakeAmount: number;
  poStatus: PocketOptionStatusSnapshot;
  dailySchedule: DailyScheduleConfig;
  isBusy: boolean;
  actionNote: string | null;
  onUpdateSchedule: (next: DailyScheduleConfig) => void;
  onLoginCredentials: (email: string, password: string) => void;
  onConnectCookies: (cookieInput: string, emailHint?: string) => void;
  onCaptureLiveScreenshot: () => void;
  onPostLiveScreenshotToTelegram: () => void;
  onExecuteTrade: (direction: 'CALL' | 'PUT') => void;
  onDisconnect: () => void;
  onAttachCapturedToBroadcast: (dataUrl: string) => void;
}

type AuthTab = 'login' | 'cookie' | 'terminal';

export function PocketOptionSessionPanel({
  activeAsset,
  activeTimeframe,
  stakeAmount,
  poStatus,
  dailySchedule,
  isBusy,
  actionNote,
  onUpdateSchedule,
  onLoginCredentials,
  onConnectCookies,
  onCaptureLiveScreenshot,
  onPostLiveScreenshotToTelegram,
  onExecuteTrade,
  onDisconnect,
  onAttachCapturedToBroadcast,
}: PocketOptionSessionPanelProps) {
  const [authTab, setAuthTab] = useState<AuthTab>('cookie');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [cookieInput, setCookieInput] = useState('');
  const [copiedCookieCmd, setCopiedCookieCmd] = useState(false);

  const autoPoEnabled = dailySchedule.useLivePocketOptionScreenshot !== false;
  const autoTradeEnabled = dailySchedule.autoTradeOnPocketOption !== false;
  const realAccountEnabled = dailySchedule.allowRealAccountTrading !== false;
  const strictRealOnly = dailySchedule.strictRealAccountOnly !== false;
  const strictMarketMatch = dailySchedule.strictMarketMatch !== false;
  const sniperFilterEnabled = dailySchedule.sniperFilterEnabled !== false;
  const accountType = poStatus.accountType ?? 'UNKNOWN';

  const badgeStyle =
    poStatus.mode === 'authenticated'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
      : poStatus.mode === 'guest_demo'
      ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
      : poStatus.mode === 'captcha_required' || poStatus.mode === 'two_factor_required'
      ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
      : poStatus.mode === 'invalid_credentials' || poStatus.mode === 'error'
      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
      : 'bg-slate-800 text-slate-300 border-slate-700';

  const badgeText =
    poStatus.mode === 'authenticated'
      ? `Logged In${poStatus.emailMasked ? ` (${poStatus.emailMasked})` : ''}`
      : poStatus.mode === 'guest_demo'
      ? 'Live PO Terminal Active'
      : poStatus.mode === 'captcha_required'
      ? 'reCAPTCHA Required'
      : poStatus.mode === 'two_factor_required'
      ? '2FA Required'
      : poStatus.mode === 'invalid_credentials'
      ? 'Invalid Credentials'
      : poStatus.mode === 'connecting'
      ? 'Connecting...'
      : poStatus.mode === 'error'
      ? 'Session Error'
      : 'Disconnected';

  const handleSubmitLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    onLoginCredentials(email.trim(), password);
    setPassword('');
  };

  const handleSubmitCookie = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cookieInput.trim()) return;
    onConnectCookies(cookieInput.trim(), email.trim() || undefined);
    setCookieInput('');
  };

  return (
    <section
      className="min-w-0 overflow-hidden rounded-lg border border-slate-800 bg-[#111827] p-4"
      data-testid="pocket-option-session-panel"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-white">
              <Globe className="h-4 w-4 text-blue-400" />
              Pocket Option Auto-Trader & Live Screenshot Engine
            </h2>
            <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] ${badgeStyle}`}>
              {poStatus.mode === 'authenticated' && <CheckCircle2 className="h-2.5 w-2.5" />}
              {(poStatus.mode === 'captcha_required' || poStatus.mode === 'error') && (
                <ShieldAlert className="h-2.5 w-2.5" />
              )}
              {badgeText}
            </span>
            {accountType !== 'UNKNOWN' && (
              <span
                className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                  accountType === 'REAL'
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                    : 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                }`}
              >
                {accountType}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Executes real CALL/PUT trades on Pocket Option ({activeAsset} · {activeTimeframe} · ${stakeAmount}) and posts live screenshots to Telegram.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
          <button
            type="button"
            role="switch"
            aria-checked={realAccountEnabled}
            onClick={() =>
              onUpdateSchedule({
                ...dailySchedule,
                allowRealAccountTrading: !realAccountEnabled,
              })
            }
            className={`btn-cta-shimmer rounded border px-2 py-0.5 font-semibold cursor-pointer ${
              realAccountEnabled
                ? 'border-amber-500/50 bg-amber-600/25 text-amber-200'
                : 'border-cyan-500/40 bg-cyan-600/20 text-cyan-200'
            }`}
          >
            {realAccountEnabled ? 'Real Account: ON' : 'Demo Only'}
          </button>

          {realAccountEnabled && (
            <button
              type="button"
              role="switch"
              aria-checked={strictRealOnly}
              onClick={() =>
                onUpdateSchedule({
                  ...dailySchedule,
                  strictRealAccountOnly: !strictRealOnly,
                })
              }
              className={`rounded border px-2 py-0.5 font-semibold cursor-pointer ${
                strictRealOnly
                  ? 'border-emerald-500/50 bg-emerald-600/20 text-emerald-200'
                  : 'border-slate-700 bg-slate-900 text-slate-300'
              }`}
              data-testid="toggle-strict-real"
            >
              {strictRealOnly ? 'Strict Real Only: ON' : 'Demo Fallback: ON'}
            </button>
          )}

          <button
            type="button"
            role="switch"
            aria-checked={strictMarketMatch}
            onClick={() =>
              onUpdateSchedule({
                ...dailySchedule,
                strictMarketMatch: !strictMarketMatch,
              })
            }
            className={`rounded border px-2 py-0.5 font-semibold cursor-pointer ${
              strictMarketMatch
                ? 'border-cyan-500/50 bg-cyan-600/20 text-cyan-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
            data-testid="toggle-strict-pair"
            title="Block wrong-market trades & mismatched PO screenshots (e.g. AED/CNY OTC mismatch)"
          >
            Pair Lock: {strictMarketMatch ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={sniperFilterEnabled}
            onClick={() =>
              onUpdateSchedule({
                ...dailySchedule,
                sniperFilterEnabled: !sniperFilterEnabled,
              })
            }
            className={`rounded border px-2 py-0.5 font-semibold cursor-pointer ${
              sniperFilterEnabled
                ? 'border-violet-500/50 bg-violet-600/20 text-violet-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
            data-testid="toggle-sniper-filter"
            title="Skip choppy/low-conviction markets during 24/7 auto-trading"
          >
            A+ Sniper Filter: {sniperFilterEnabled ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={autoTradeEnabled}
            onClick={() =>
              onUpdateSchedule({
                ...dailySchedule,
                autoTradeOnPocketOption: !autoTradeEnabled,
              })
            }
            className={`btn-cta-shimmer rounded border px-2 py-0.5 font-semibold cursor-pointer ${
              autoTradeEnabled
                ? 'border-emerald-500/50 bg-emerald-600/25 text-emerald-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            Auto-Trade PO: {autoTradeEnabled ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={autoPoEnabled}
            onClick={() =>
              onUpdateSchedule({
                ...dailySchedule,
                useLivePocketOptionScreenshot: !autoPoEnabled,
              })
            }
            className={`rounded border px-2 py-0.5 font-medium cursor-pointer ${
              autoPoEnabled
                ? 'border-blue-500/40 bg-blue-600/20 text-blue-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            PO Photo: {autoPoEnabled ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={() => onExecuteTrade('CALL')}
            disabled={isBusy}
            className="btn-cta-shimmer inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-0.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-60 cursor-pointer"
          >
            <TrendingUp className="h-3 w-3" />
            Buy CALL (${stakeAmount})
          </button>

          <button
            type="button"
            onClick={() => onExecuteTrade('PUT')}
            disabled={isBusy}
            className="btn-cta-shimmer inline-flex items-center gap-1 rounded bg-rose-600 px-2 py-0.5 font-semibold text-white hover:bg-rose-500 disabled:opacity-60 cursor-pointer"
          >
            <TrendingDown className="h-3 w-3" />
            Sell PUT (${stakeAmount})
          </button>

          <button
            type="button"
            onClick={onCaptureLiveScreenshot}
            disabled={isBusy}
            className="inline-flex items-center gap-1 rounded border border-blue-500/40 bg-blue-600/20 px-2 py-0.5 font-semibold text-blue-200 hover:bg-blue-600/30 disabled:opacity-60 cursor-pointer"
          >
            <Camera className={`h-3 w-3 ${isBusy ? 'animate-pulse' : ''}`} />
            {isBusy ? 'Working...' : 'Capture PO'}
          </button>

          <button
            type="button"
            onClick={onPostLiveScreenshotToTelegram}
            disabled={isBusy}
            data-testid="post-po-screen-tg-btn"
            className="btn-cta-shimmer inline-flex items-center gap-1 rounded border border-amber-500/50 bg-amber-500/20 px-2 py-0.5 font-semibold text-amber-200 hover:bg-amber-500/30 disabled:opacity-60 cursor-pointer"
          >
            <Send className="h-3 w-3" />
            Post PO Screen to TG
          </button>

          {poStatus.mode !== 'disconnected' && (
            <button
              type="button"
              onClick={onDisconnect}
              disabled={isBusy}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-300 hover:border-rose-500 hover:text-rose-300 cursor-pointer"
            >
              <LogOut className="h-3 w-3" />
              Disconnect
            </button>
          )}
        </div>
      </div>

      <div
        className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-[11px] ${
          realAccountEnabled && poStatus.mode === 'authenticated' && accountType === 'REAL'
            ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
            : realAccountEnabled
            ? 'border-amber-500/40 bg-amber-950/25 text-amber-100'
            : 'border-cyan-500/30 bg-cyan-950/20 text-cyan-200'
        }`}
        data-testid="po-real-status-banner"
      >
        {realAccountEnabled && poStatus.mode === 'authenticated' && accountType === 'REAL' ? (
          <span>
            <strong>REAL ACCOUNT VERIFIED:</strong> Trades live{' '}
            <span className="font-mono text-white">{poStatus.balanceText || 'Real Balance'}</span> par{' '}
            <span className="font-mono text-emerald-300">/cabinet/quick-high-low/</span> mein execute ho rahe hain.
          </span>
        ) : realAccountEnabled ? (
          <>
            <span>
              <strong>Real Account Connect Karein:</strong>{' '}
              {strictRealOnly
                ? 'Strict Real Only ON hai — Demo trade blocked rahenge jab tak Real session connect na ho.'
                : 'Abhi Demo Fallback ON hai; Real account ke liye ci_session cookie paste karein.'}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setAuthTab('cookie')}
                className="rounded border border-amber-400/50 bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/30 cursor-pointer"
              >
                Paste Real Cookie
              </button>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText('copy(document.cookie)');
                  setCopiedCookieCmd(true);
                  setTimeout(() => setCopiedCookieCmd(false), 2000);
                }}
                className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-200 hover:border-amber-400 cursor-pointer"
              >
                {copiedCookieCmd ? 'Copied Console Cmd!' : 'Copy DevTools Cmd'}
              </button>
            </div>
          </>
        ) : (
          <span>
            <strong>Demo Safe Mode:</strong> Pocket Option trades abhi Demo account par test ho rahe hain.
          </span>
        )}
      </div>

      <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Login / Session Cookie / Live Terminal controls */}
        <div className="min-w-0 space-y-3 lg:col-span-6">
          <div className="flex flex-wrap rounded border border-slate-800 bg-[#0B1220] p-0.5 text-[11px] gap-0.5">
            <button
              type="button"
              onClick={() => setAuthTab('login')}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 font-medium cursor-pointer ${
                authTab === 'login' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <KeyRound className="h-3 w-3 shrink-0" />
              <span>Email & Password</span>
            </button>
            <button
              type="button"
              onClick={() => setAuthTab('cookie')}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 font-medium cursor-pointer ${
                authTab === 'cookie' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Cookie className="h-3 w-3 shrink-0" />
              <span>Session Cookie</span>
            </button>
            <button
              type="button"
              onClick={() => setAuthTab('terminal')}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 font-medium cursor-pointer ${
                authTab === 'terminal' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Globe className="h-3 w-3 shrink-0" />
              <span>Live Web Terminal</span>
            </button>
          </div>

          {authTab === 'login' && (
            <form onSubmit={handleSubmitLogin} className="space-y-2.5 rounded-md border border-slate-800 bg-[#0B1220] p-3 text-xs">
              <div>
                <label htmlFor="po-email" className="block text-[11px] font-medium text-slate-300">
                  Pocket Option Email
                </label>
                <input
                  id="po-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="your-email@example.com"
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-600"
                />
              </div>
              <div>
                <label htmlFor="po-password" className="block text-[11px] font-medium text-slate-300">
                  Pocket Option Password
                </label>
                <input
                  id="po-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-600"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[10px] text-slate-400">
                  Kept only in server RAM during this browser session; never saved to localStorage.
                </span>
                <button
                  type="submit"
                  disabled={isBusy || !email.trim() || !password}
                  className="btn-cta-shimmer inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className={`h-3 w-3 ${isBusy ? 'animate-spin' : ''}`} />
                  {isBusy ? 'Signing In...' : 'Login PO'}
                </button>
              </div>
            </form>
          )}

          {authTab === 'cookie' && (
            <form onSubmit={handleSubmitCookie} className="space-y-2.5 rounded-md border border-slate-800 bg-[#0B1220] p-3 text-xs">
              <div>
                <label htmlFor="po-cookie-input" className="block text-[11px] font-medium text-slate-300">
                  Paste Pocket Option Cookie Header or JSON (`ci_session=...`)
                </label>
                <textarea
                  id="po-cookie-input"
                  rows={3}
                  required
                  value={cookieInput}
                  onChange={(e) => setCookieInput(e.target.value)}
                  placeholder="ci_session=...; lang=en  (or paste Cookie-Editor JSON array)"
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-[11px] text-white placeholder:text-slate-600"
                />
              </div>
              <p className="text-[10px] text-slate-400">
                Pocket Option tab me login karke F12 Console me{' '}
                <code className="text-amber-300">copy(document.cookie)</code> chalayein (ya DevTools Application → Cookies se{' '}
                <code className="text-amber-300">ci_session</code> token copy karein) aur yahan paste karein — <span className="text-slate-300">pocketoption.com, po.trade, po4.capital</span> sabhi supported hain.
              </p>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={isBusy || !cookieInput.trim()}
                  className="btn-cta-shimmer inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-60 cursor-pointer"
                >
                  <Cookie className="h-3 w-3" />
                  {isBusy ? 'Injecting...' : 'Connect Cookie'}
                </button>
              </div>
            </form>
          )}

          {authTab === 'terminal' && (
            <div className="space-y-2.5 rounded-md border border-slate-800 bg-[#0B1220] p-3 text-xs">
              <p className="text-[11px] text-slate-300">
                When signed in via Email or Session Cookie with <strong className="text-amber-200">Real Account: ON</strong>, trades execute on <span className="font-mono text-amber-300">pocketoption.com/en/cabinet/quick-high-low/</span>. Without a cookie/login, <span className="font-mono text-blue-300">/cabinet/try-demo/</span> is used for live testing on <span className="font-semibold text-white">{activeAsset}</span> ({activeTimeframe}).
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
                <span>
                  Chromium Engine: {poStatus.chromiumAvailable ? 'Ready' : 'Unavailable'} · Env Secrets:{' '}
                  {poStatus.envConfigured ? 'Configured' : 'Optional'}
                </span>
                <button
                  type="button"
                  onClick={onCaptureLiveScreenshot}
                  disabled={isBusy}
                  className="btn-cta-shimmer inline-flex items-center gap-1 rounded bg-blue-600 px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-blue-500 disabled:opacity-60 cursor-pointer"
                >
                  <Camera className="h-3 w-3" />
                  Launch Terminal
                </button>
              </div>
            </div>
          )}

          {(actionNote || poStatus.note || poStatus.lastError) && (
            <div
              role="status"
              className={`rounded border px-3 py-2 text-[11px] ${
                poStatus.mode === 'captcha_required' || poStatus.mode === 'error' || poStatus.mode === 'invalid_credentials'
                  ? 'border-amber-500/30 bg-amber-950/30 text-amber-200'
                  : 'border-slate-800 bg-[#0B1220] text-slate-300'
              }`}
            >
              {actionNote || poStatus.note || poStatus.lastError}
            </div>
          )}
        </div>

        {/* Right: Latest Captured Pocket Option Screenshot Preview */}
        <div className="min-w-0 flex flex-col justify-between rounded-md border border-slate-800 bg-[#0B1220] p-3 lg:col-span-6">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-white">
              Latest Captured Pocket Option Screen
            </span>
            <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] text-slate-400">
              {poStatus.activePairOnSite && (
                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-200">
                  {poStatus.activePairOnSite}
                </span>
              )}
              {poStatus.payoutPct && (
                <span className="rounded bg-blue-500/15 px-1.5 py-0.5 text-blue-300">
                  Payout {poStatus.payoutPct}
                </span>
              )}
              {(poStatus.balanceText || poStatus.accountLabel) && (
                <span className="text-emerald-300 truncate max-w-[180px]">
                  {poStatus.balanceText || poStatus.accountLabel}
                </span>
              )}
              {(poStatus.serverTimeText || poStatus.lastCapturedAt) && (
                <span>
                  {poStatus.serverTimeText || `${poStatus.lastCapturedAt?.slice(11, 19)} UTC`}
                </span>
              )}
            </div>
          </div>

          {poStatus.lastScreenshotDataUrl ? (
            <div className="space-y-2">
              <div className="overflow-hidden rounded border border-slate-700 bg-black">
                <img
                  src={poStatus.lastScreenshotDataUrl}
                  alt="Live Pocket Option website screenshot"
                  className="max-h-56 w-full object-contain"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-400">
                  Real PNG captured directly from pocketoption.com
                </span>
                <button
                  type="button"
                  onClick={() => onAttachCapturedToBroadcast(poStatus.lastScreenshotDataUrl!)}
                  className="rounded border border-emerald-500/40 bg-emerald-600/20 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-200 hover:bg-emerald-600/30 cursor-pointer"
                >
                  Pin to Broadcast
                </button>
              </div>
            </div>
          ) : (
            <div className="flex min-h-40 flex-col items-center justify-center rounded border border-dashed border-slate-800 px-4 text-center text-xs text-slate-500">
              <Camera className="mb-1.5 h-5 w-5 text-slate-600" />
              No live Pocket Option website screenshot captured yet. Click{' '}
              <strong className="mt-0.5 text-slate-300">Buy CALL</strong>,{' '}
              <strong className="text-slate-300">Sell PUT</strong>, or{' '}
              <strong className="text-slate-300">Capture PO</strong>.
            </div>
          )}

          {(poStatus.recentTrades?.length ?? 0) > 0 && (
            <div className="mt-2.5 border-t border-slate-800 pt-2">
              <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                <span>Recent Pocket Option Executions</span>
                <span>{poStatus.recentTrades!.length} logged</span>
              </div>
              <div className="max-h-24 space-y-1 overflow-y-auto pr-1 font-mono text-[10px]">
                {poStatus.recentTrades!.slice(0, 5).map((tr) => (
                  <div
                    key={tr.id}
                    className="flex flex-wrap items-center justify-between gap-1 rounded border border-slate-800/80 bg-slate-950/70 px-2 py-1"
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded px-1 py-0.2 font-bold ${
                          tr.direction === 'CALL'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {tr.direction}
                      </span>
                      <span className="text-slate-200">{tr.asset}</span>
                      <span className="text-slate-400">
                        {tr.timeframe} · ${tr.stakeAmount}
                        {tr.isMartingale ? ' MTG' : ''}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={
                          tr.status === 'PLACED'
                            ? 'text-emerald-300'
                            : tr.status === 'BLOCKED'
                            ? 'text-amber-300'
                            : 'text-rose-300'
                        }
                      >
                        {tr.status}
                      </span>
                      {tr.balanceAfter && (
                        <span className="text-slate-400">{tr.balanceAfter}</span>
                      )}
                      <span className="text-slate-500">{tr.executedAt.slice(11, 19)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
