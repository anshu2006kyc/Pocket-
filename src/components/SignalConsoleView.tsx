import { useMemo, useState, type ChangeEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  Activity,
  Camera,
  CheckCircle2,
  Cloud,
  CloudOff,
  Compass,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Filter,
  Link2,
  LogIn,
  LogOut,
  MessageCircle,
  Pencil,
  Radio,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  Sliders,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
  Upload,
  XCircle,
} from 'lucide-react';
import { CandlestickChart } from './CandlestickChart';
import { ChannelRebranderPanel } from './ChannelRebranderPanel';
import { CompoundingRiskPanel } from './CompoundingRiskPanel';
import { HumanGreetingsPanel } from './HumanGreetingsPanel';
import { PocketOptionSessionPanel } from './PocketOptionSessionPanel';
import { StickerStudioPanel } from './StickerStudioPanel';
import type { CloudRebrandLog } from '../lib/firebase';
import type { PocketOptionStatusSnapshot } from '../lib/pocketOptionSessionHelpers';
import {
  type Candle,
  type ChannelRebrandConfig,
  type ChannelStampLogEntry,
  DEFAULT_DM_BUTTON_TEXT,
  DEFAULT_DM_USERNAME,
  DEFAULT_POCKET_BUTTON_TEXT,
  DEFAULT_POCKET_JOIN_URL,
  type DailyScheduleConfig,
  type GreetingSlot,
  type HumanMessagingConfig,
  POCKET_ASSETS,
  type PairScanOpportunity,
  type RiskGuardStatus,
  type SignalOutcome,
  type StickerConfig,
  type StickerVariant,
  type StrategyConfig,
  type Timeframe,
  type TradingSignal,
  formatPrice,
  formatTelegramSignalMessage,
  getAssetInfo,
  getBrokerInlineButton,
  getDmInlineButton,
  getEffectiveRiskConfig,
  sanitizeHttpUrl,
} from '../lib/tradingEngine';

interface TelegramStatusInfo {
  configured: boolean;
  hasChatId: boolean;
  chatIdPreview?: string | null;
  botUsername?: string | null;
  canEditMessages?: boolean | null;
  dmTargetUsername?: string | null;
  dmReady?: boolean;
  lastError?: string | null;
}

interface SignalConsoleViewProps {
  activeAsset: string;
  activeTimeframe: Timeframe;
  candles: Candle[];
  config: StrategyConfig;
  dailySchedule: DailyScheduleConfig;
  humanMessaging: HumanMessagingConfig;
  rebrandConfig: ChannelRebrandConfig;
  stickerConfig: StickerConfig;
  signals: TradingSignal[];
  latestSignal: TradingSignal | null;
  riskStatus: RiskGuardStatus;
  scanResults: PairScanOpportunity[];
  isScanningPairs: boolean;
  customBroadcastScreenshot: string | null;
  telegramStatus: TelegramStatusInfo;
  poStatus: PocketOptionStatusSnapshot;
  isPoBusy: boolean;
  poActionNote: string | null;
  cloudUser: User | null;
  cloudSynced: boolean;
  cloudError: string | null;
  rebrandLogs: CloudRebrandLog[];
  stampLogs: ChannelStampLogEntry[];
  isBroadcasting: boolean;
  isSendingGreeting: GreetingSlot | null;
  isSendingProof: boolean;
  isSendingDeskPost: boolean;
  isPostingRebrand: boolean;
  isSyncingSource: boolean;
  isStampingPost: boolean;
  isSendingDm: boolean;
  isSendingSticker: boolean;
  isTriggeringNow: boolean;
  lastAutoSignalAt?: string | null;
  lastAutoResultAt?: string | null;
  lastSchedulerError?: string | null;
  statusBanner: string | null;
  humanStatusNote: string | null;
  rebrandStatusNote: string | null;
  dmStatusNote: string | null;
  stickerStatusNote: string | null;
  onChangeAsset: (asset: string) => void;
  onChangeTimeframe: (tf: Timeframe) => void;
  onUpdateConfig: (next: StrategyConfig) => void;
  onUpdateSchedule: (next: DailyScheduleConfig) => void;
  onUpdateHumanMessaging: (next: HumanMessagingConfig) => void;
  onUpdateRebrandConfig: (next: ChannelRebrandConfig) => void;
  onUpdateStickerConfig: (next: StickerConfig) => void;
  onSetCustomBroadcastScreenshot: (dataUrl: string | null) => void;
  onScanAllPairs: () => void;
  onGenerateSignal: () => void;
  onBroadcastSignal: () => void;
  onTriggerSchedulerNow: () => void;
  onResolveSignal: (signalId: string, outcome: 'WIN' | 'LOSS', postToTelegram: boolean) => void;
  onDeleteSignal: (signalId: string) => void;
  onClearSettledSignals: () => void;
  onClearSignals: () => void;
  onResetRiskGuard: () => void;
  onSendGreetingNow: (slot: GreetingSlot) => void;
  onSendProofNow: (customProofImageDataUrl?: string | null) => void;
  onSendVipDeskPost: (text: string, includeTradeButton: boolean) => void;
  onPostRebranded: (rawText: string, imageBase64: string | null, includeTradeButton: boolean) => void;
  onSyncSourceChannel: () => void;
  onStampExistingPost: (messageIdOrUrl: string) => void;
  onSendDirectMessage: (username: string, text: string) => void;
  onSendStickerNow: (variant: StickerVariant) => void;
  onPoLoginCredentials: (email: string, password: string) => void;
  onPoConnectCookies: (cookieInput: string, emailHint?: string) => void;
  onPoCaptureLiveScreenshot: () => void;
  onPoPostLiveScreenshotToTelegram: () => void;
  onPoExecuteTrade: (direction: 'CALL' | 'PUT') => void;
  onPoDisconnect: () => void;
  onSignInGoogle: () => void;
  onSignOutGoogle: () => void;
  onForceCloudSync: () => void;
  onExportBackupJson: () => void;
  onExportSignalsCsv: () => void;
  onRestoreBackupJson: (file: File) => void;
  onOpenTrainer: () => void;
}

function compressScreenshotFile(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve(null);
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(null);
      img.onload = () => {
        const maxW = 1120;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      if (typeof reader.result === 'string') img.src = reader.result;
      else resolve(null);
    };
    reader.readAsDataURL(file);
  });
}

export function SignalConsoleView({
  activeAsset,
  activeTimeframe,
  candles,
  config,
  dailySchedule,
  humanMessaging,
  rebrandConfig,
  stickerConfig,
  signals,
  latestSignal,
  riskStatus,
  scanResults,
  isScanningPairs,
  customBroadcastScreenshot,
  telegramStatus,
  poStatus,
  isPoBusy,
  poActionNote,
  cloudUser,
  cloudSynced,
  cloudError,
  rebrandLogs,
  stampLogs,
  isBroadcasting,
  isSendingGreeting,
  isSendingProof,
  isSendingDeskPost,
  isPostingRebrand,
  isSyncingSource,
  isStampingPost,
  isSendingDm,
  isSendingSticker,
  isTriggeringNow,
  lastAutoSignalAt,
  lastAutoResultAt,
  lastSchedulerError,
  statusBanner,
  humanStatusNote,
  rebrandStatusNote,
  dmStatusNote,
  stickerStatusNote,
  onChangeAsset,
  onChangeTimeframe,
  onUpdateConfig,
  onUpdateSchedule,
  onUpdateHumanMessaging,
  onUpdateRebrandConfig,
  onUpdateStickerConfig,
  onSetCustomBroadcastScreenshot,
  onScanAllPairs,
  onGenerateSignal,
  onBroadcastSignal,
  onTriggerSchedulerNow,
  onResolveSignal,
  onDeleteSignal,
  onClearSettledSignals,
  onClearSignals,
  onResetRiskGuard,
  onSendGreetingNow,
  onSendProofNow,
  onSendVipDeskPost,
  onPostRebranded,
  onSyncSourceChannel,
  onStampExistingPost,
  onSendDirectMessage,
  onSendStickerNow,
  onPoLoginCredentials,
  onPoConnectCookies,
  onPoCaptureLiveScreenshot,
  onPoPostLiveScreenshotToTelegram,
  onPoExecuteTrade,
  onPoDisconnect,
  onSignInGoogle,
  onSignOutGoogle,
  onForceCloudSync,
  onExportBackupJson,
  onExportSignalsCsv,
  onRestoreBackupJson,
  onOpenTrainer,
}: SignalConsoleViewProps) {
  const [showLinkEditor, setShowLinkEditor] = useState(false);
  const [showScheduleEditor, setShowScheduleEditor] = useState(false);
  const [showPreviewButtonEditor, setShowPreviewButtonEditor] = useState(false);
  const [outcomeFilter, setOutcomeFilter] = useState<'ALL' | SignalOutcome>('ALL');
  const [assetFilter, setAssetFilter] = useState<string>('ALL');
  const [dmDraftText, setDmDraftText] = useState('🔥 VIP Signal Desk ready — Direct Message test from PocketPulse Bot Studio!');

  const asset = useMemo(() => getAssetInfo(activeAsset), [activeAsset]);
  const risk = useMemo(() => getEffectiveRiskConfig(config), [config]);
  const brokerBtn = useMemo(() => getBrokerInlineButton(config), [config]);
  const dmBtn = useMemo(() => getDmInlineButton(config), [config]);
  const safeBrokerOpenUrl = useMemo(
    () => sanitizeHttpUrl(config.brokerJoinUrl) || DEFAULT_POCKET_JOIN_URL,
    [config.brokerJoinUrl]
  );

  const resolvedSignals = useMemo(
    () => signals.filter((s) => s.outcome !== 'PENDING'),
    [signals]
  );
  const directWins = useMemo(
    () => resolvedSignals.filter((s) => s.outcome === 'WIN').length,
    [resolvedSignals]
  );
  const mtgWins = useMemo(
    () => resolvedSignals.filter((s) => s.outcome === 'MTG_WIN').length,
    [resolvedSignals]
  );
  const winRate =
    resolvedSignals.length > 0
      ? (((directWins + mtgWins) / resolvedSignals.length) * 100).toFixed(1)
      : '0.0';

  const filteredSignals = useMemo(() => {
    return signals.filter((sig) => {
      if (outcomeFilter !== 'ALL' && sig.outcome !== outcomeFilter) return false;
      if (assetFilter !== 'ALL' && sig.asset !== assetFilter) return false;
      return true;
    });
  }, [signals, outcomeFilter, assetFilter]);

  const filteredSummary = useMemo(() => {
    const settled = filteredSignals.filter((s) => s.outcome !== 'PENDING');
    const wins = settled.filter((s) => s.outcome === 'WIN' || s.outcome === 'MTG_WIN').length;
    const netPnl = settled.reduce((acc, s) => acc + (Number(s.profitDelta) || 0), 0);
    return {
      settledCount: settled.length,
      winRate: settled.length > 0 ? ((wins / settled.length) * 100).toFixed(1) : '0.0',
      netPnl,
    };
  }, [filteredSignals]);

  const previewText = useMemo(() => {
    if (!latestSignal) return 'Click "Generate Signal" to inspect your live Telegram alert preview.';
    return formatTelegramSignalMessage(latestSignal, config, getAssetInfo(latestSignal.asset));
  }, [latestSignal, config]);

  const tpProgressPct = useMemo(() => {
    if (!risk.dailyTakeProfitEnabled || risk.dailyTakeProfitAmount <= 0) return 0;
    if (riskStatus.dailyPnl <= 0) return 0;
    return Math.min(100, Math.round((riskStatus.dailyPnl / risk.dailyTakeProfitAmount) * 100));
  }, [riskStatus.dailyPnl, risk.dailyTakeProfitEnabled, risk.dailyTakeProfitAmount]);

  const slProgressPct = useMemo(() => {
    if (!risk.dailyStopLossEnabled || risk.dailyStopLossAmount <= 0) return 0;
    if (riskStatus.dailyPnl >= 0) return 0;
    return Math.min(
      100,
      Math.round((Math.abs(riskStatus.dailyPnl) / risk.dailyStopLossAmount) * 100)
    );
  }, [riskStatus.dailyPnl, risk.dailyStopLossEnabled, risk.dailyStopLossAmount]);

  const handleUploadPoScreenshot = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const dataUrl = await compressScreenshotFile(file);
    if (dataUrl) {
      onSetCustomBroadcastScreenshot(dataUrl);
    }
  };

  const handleRestoreInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      onRestoreBackupJson(file);
    }
  };

  return (
    <div className="min-w-0 space-y-4">
      {/* Cloud DB Sync + Auth + Backup Bar */}
      <div
        className="min-w-0 flex flex-wrap items-center justify-between gap-2 overflow-hidden rounded-lg border border-slate-800 bg-[#111827] px-3.5 py-2 text-xs"
        data-testid="cloud-db-bar"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="flex items-center gap-1.5 font-semibold text-white">
            <Database className="h-3.5 w-3.5 text-blue-400" />
            Cloud Database & Admin Sync
          </span>

          {cloudUser ? (
            <span
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[11px] ${
                cloudSynced
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-amber-500/15 text-amber-300'
              }`}
            >
              <Cloud className="h-3 w-3" />
              {cloudUser.emailVerified
                ? cloudSynced
                  ? 'Firestore Synced'
                  : 'Syncing Cloud...'
                : 'Email Verification Required'}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-300">
              <CloudOff className="h-3 w-3 text-slate-400" />
              Local Persistence Mode
            </span>
          )}

          <span className="rounded bg-slate-800/90 px-2 py-0.5 font-mono text-[10px] text-slate-300">
            {signals.length} Signals · {rebrandLogs.length} Rebrands · {stampLogs.length} Stamps
          </span>

          {cloudUser?.email && (
            <span className="hidden font-mono text-[11px] text-slate-400 sm:inline">
              {cloudUser.email}
            </span>
          )}

          {cloudError && (
            <span className="text-[11px] text-rose-400">{cloudError}</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={onExportSignalsCsv}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-medium text-slate-200 hover:border-emerald-500 hover:text-white cursor-pointer"
          >
            <FileSpreadsheet className="h-3 w-3 text-emerald-400" />
            Export CSV
          </button>

          <button
            type="button"
            onClick={onExportBackupJson}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-medium text-slate-200 hover:border-blue-500 hover:text-white cursor-pointer"
          >
            <Download className="h-3 w-3 text-blue-400" />
            Backup JSON
          </button>

          <label className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-medium text-slate-200 hover:border-amber-500 hover:text-white cursor-pointer">
            <Upload className="h-3 w-3 text-amber-400" />
            Restore JSON
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleRestoreInputChange}
              className="sr-only"
            />
          </label>

          {cloudUser?.emailVerified && (
            <button
              type="button"
              onClick={onForceCloudSync}
              className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-200 hover:bg-emerald-500/20 cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" />
              Sync Cloud
            </button>
          )}

          {cloudUser ? (
            <button
              type="button"
              onClick={onSignOutGoogle}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-medium text-slate-200 hover:border-rose-500 hover:text-white cursor-pointer"
            >
              <LogOut className="h-3 w-3 text-rose-400" />
              Sign Out
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignInGoogle}
              className="inline-flex items-center gap-1 rounded bg-blue-600 px-2.5 py-0.5 font-semibold text-white hover:bg-blue-500 cursor-pointer"
            >
              <LogIn className="h-3 w-3" />
              Sign In With Google (Cloud Sync)
            </button>
          )}
        </div>
      </div>

      {/* Pair Selector + Multi-Pair Opportunity Scanner Bar */}
      <div className="min-w-0 overflow-hidden rounded-lg border border-slate-800 bg-[#111827] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={activeAsset}
              onChange={(e) => onChangeAsset(e.target.value)}
              aria-label="Active trading asset"
              className="rounded border border-slate-700 bg-[#0B1220] px-2.5 py-1 text-xs font-semibold text-white"
            >
              {POCKET_ASSETS.map((a) => (
                <option key={a.symbol} value={a.symbol}>
                  {a.label} ({a.payout}% Payout)
                </option>
              ))}
            </select>

            <div className="inline-flex rounded border border-slate-700 bg-[#0B1220] p-0.5 text-[11px]">
              {(['M1', 'M3', 'M5'] as Timeframe[]).map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => onChangeTimeframe(tf)}
                  className={`rounded px-2 py-0.5 font-mono font-medium cursor-pointer ${
                    activeTimeframe === tf
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tf}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onScanAllPairs}
              disabled={isScanningPairs}
              className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-600/20 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-300 hover:bg-emerald-600/30 disabled:opacity-60 cursor-pointer"
            >
              <Compass className={`h-3 w-3 ${isScanningPairs ? 'animate-spin' : ''}`} />
              {isScanningPairs ? 'Scanning...' : 'Scan 6 Pairs'}
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={Boolean(dailySchedule.autoScanBestPair)}
              onClick={() =>
                onUpdateSchedule({
                  ...dailySchedule,
                  autoScanBestPair: !dailySchedule.autoScanBestPair,
                })
              }
              className={`rounded border px-2 py-0.5 text-[10.5px] font-medium cursor-pointer ${
                dailySchedule.autoScanBestPair
                  ? 'border-blue-500/40 bg-blue-600/20 text-blue-200'
                  : 'border-slate-700 bg-slate-900 text-slate-400'
              }`}
            >
              Auto-Pair: {dailySchedule.autoScanBestPair ? 'ON' : 'OFF'}
            </button>

            <button
              type="button"
              onClick={onTriggerSchedulerNow}
              disabled={isTriggeringNow}
              className="btn-cta-shimmer inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-0.5 text-[10.5px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-60 cursor-pointer"
            >
              <Send className={`h-3 w-3 ${isTriggeringNow ? 'animate-pulse' : ''}`} />
              {isTriggeringNow ? 'Trading & Posting...' : 'Trade + Signal Now'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
            {brokerBtn && (
              <a
                href={safeBrokerOpenUrl}
                target="_blank"
                rel="noreferrer"
                role="button"
                className="btn-cta-shimmer inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-200 hover:bg-amber-500/25"
              >
                <ExternalLink className="h-3 w-3" />
                <span className="max-w-[140px] truncate">{brokerBtn.text}</span>
              </a>
            )}

            {dmBtn && (
              <a
                href={dmBtn.url}
                target="_blank"
                rel="noreferrer"
                role="button"
                className="btn-cta-shimmer inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-200 hover:bg-emerald-500/25"
              >
                <MessageCircle className="h-3 w-3" />
                <span className="max-w-[140px] truncate">DM {config.dmUsername || DEFAULT_DM_USERNAME}</span>
              </a>
            )}

            <button
              type="button"
              onClick={() => setShowLinkEditor((v) => !v)}
              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-medium cursor-pointer ${
                showLinkEditor
                  ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                  : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-blue-500'
              }`}
            >
              <Link2 className="h-3 w-3 text-blue-400" />
              Edit Buttons & DM
            </button>
          </div>
        </div>

        {/* Universal Bot Link & Direct Message Button Quick Editor */}
        {showLinkEditor && (
          <div className="mt-3 space-y-2.5 rounded-md border border-slate-800 bg-[#0B1220] p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-white">
                Telegram Inline Buttons Editor (Signal, Result & Channel Posts)
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  role="switch"
                  aria-checked={config.brokerButtonEnabled !== false}
                  onClick={() =>
                    onUpdateConfig({
                      ...config,
                      brokerButtonEnabled: config.brokerButtonEnabled === false,
                    })
                  }
                  className={`rounded border px-2 py-0.5 text-[10.5px] font-medium cursor-pointer ${
                    config.brokerButtonEnabled !== false
                      ? 'border-blue-500/40 bg-blue-600/20 text-blue-200'
                      : 'border-slate-700 bg-slate-900 text-slate-400'
                  }`}
                >
                  Button 1 (Trade): {config.brokerButtonEnabled !== false ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateConfig({
                      ...config,
                      brokerButtonEnabled: true,
                      brokerButtonText: DEFAULT_POCKET_BUTTON_TEXT,
                      brokerJoinUrl: DEFAULT_POCKET_JOIN_URL,
                      dmButtonEnabled: true,
                      dmButtonText: DEFAULT_DM_BUTTON_TEXT,
                      dmUsername: DEFAULT_DM_USERNAME,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10.5px] text-slate-300 hover:border-blue-500 hover:text-white cursor-pointer"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  Reset Defaults
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
              <div>
                <label className="block text-[10px] text-slate-400">
                  Button 1 Link URL (Pocket Option / Custom URL)
                </label>
                <input
                  type="url"
                  value={config.brokerJoinUrl ?? ''}
                  onChange={(e) => onUpdateConfig({ ...config, brokerJoinUrl: e.target.value })}
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400">Button 1 Label</label>
                <input
                  type="text"
                  maxLength={64}
                  value={config.brokerButtonText ?? ''}
                  onChange={(e) => onUpdateConfig({ ...config, brokerButtonText: e.target.value })}
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400">Channel Footer Signature</label>
                <input
                  type="text"
                  maxLength={120}
                  value={config.channelFooter}
                  onChange={(e) => onUpdateConfig({ ...config, channelFooter: e.target.value })}
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 border-t border-slate-800 pt-2.5 md:grid-cols-3">
              <div>
                <label className="block text-[10px] text-slate-400">
                  Button 2 DM @Username
                </label>
                <input
                  type="text"
                  maxLength={64}
                  value={config.dmUsername ?? DEFAULT_DM_USERNAME}
                  onChange={(e) => onUpdateConfig({ ...config, dmUsername: e.target.value })}
                  placeholder="@TraderOnlineluter"
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400">Button 2 DM Label</label>
                <input
                  type="text"
                  maxLength={64}
                  value={config.dmButtonText ?? DEFAULT_DM_BUTTON_TEXT}
                  onChange={(e) => onUpdateConfig({ ...config, dmButtonText: e.target.value })}
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white"
                />
              </div>
              <div className="flex items-end justify-between gap-2">
                <button
                  type="button"
                  role="switch"
                  aria-checked={config.dmButtonEnabled !== false}
                  onClick={() =>
                    onUpdateConfig({ ...config, dmButtonEnabled: config.dmButtonEnabled === false })
                  }
                  className={`rounded border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                    config.dmButtonEnabled !== false
                      ? 'border-emerald-500/40 bg-emerald-600/20 text-emerald-200'
                      : 'border-slate-700 bg-slate-900 text-slate-400'
                  }`}
                >
                  Button 2 (DM): {config.dmButtonEnabled !== false ? 'ON' : 'OFF'}
                </button>
                {telegramStatus.dmReady && (
                  <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                    DM Paired
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-2.5">
              <input
                type="text"
                value={dmDraftText}
                onChange={(e) => setDmDraftText(e.target.value)}
                placeholder="Type a direct message to send to @TraderOnlineluter..."
                aria-label="Direct message text for @TraderOnlineluter"
                className="min-w-[220px] flex-1 rounded border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] text-white"
              />
              <button
                type="button"
                disabled={isSendingDm || !dmDraftText.trim()}
                onClick={() =>
                  onSendDirectMessage(config.dmUsername || '@TraderOnlineluter', dmDraftText)
                }
                className="btn-cta-shimmer inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-60 cursor-pointer"
              >
                <MessageCircle className="h-3 w-3" />
                {isSendingDm
                  ? 'Sending DM...'
                  : `Send DM to ${config.dmUsername || '@TraderOnlineluter'}`}
              </button>
            </div>
            {dmStatusNote && (
              <p className="text-[11px] text-slate-300" role="status">
                {dmStatusNote}
              </p>
            )}
          </div>
        )}

        {/* Ranked Multi-Pair Scanner Strip */}
        {scanResults.length > 0 && (
          <div
            className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6"
            data-testid="pair-scanner-strip"
          >
            {scanResults.map((opp, idx) => {
              const isSelected = opp.asset === activeAsset;
              return (
                <button
                  key={opp.asset}
                  type="button"
                  onClick={() => onChangeAsset(opp.asset)}
                  className={`flex flex-col rounded border px-2.5 py-1.5 text-left transition cursor-pointer ${
                    isSelected
                      ? 'border-blue-500 bg-blue-600/20'
                      : 'border-slate-800 bg-[#0B1220] hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-mono text-slate-400">#{idx + 1} · {opp.payout}%</span>
                    <span
                      className={`font-mono font-bold ${
                        opp.direction === 'CALL' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {opp.direction}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-1 text-[11px] font-semibold text-white">
                    <span className="truncate">{opp.asset}</span>
                    {opp.setupGrade && (
                      <span
                        className={`shrink-0 rounded px-1 py-0.2 font-mono text-[9px] font-bold ${
                          opp.setupGrade === 'A+ SNIPER'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : opp.setupGrade === 'B SETUP'
                            ? 'bg-blue-500/20 text-blue-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {opp.setupGrade === 'CHOPPY (SKIP)' ? 'CHOPPY' : opp.setupGrade}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex items-center justify-between font-mono text-[10px] text-slate-400">
                    <span className={opp.meetsThreshold ? 'text-emerald-300' : 'text-amber-300'}>
                      {opp.confidence}% Conf
                    </span>
                    <span>RSI {opp.rsi}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* Card 1: Latest Signal */}
        <div className="rounded-lg border border-slate-800 bg-[#111827] p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Latest Signal</span>
            <Activity className="h-3.5 w-3.5 text-blue-400" />
          </div>
          {latestSignal ? (
            <div className="mt-1.5">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-xs font-bold ${
                    latestSignal.direction === 'CALL'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {latestSignal.direction === 'CALL' ? (
                    <TrendingUp className="h-3.5 w-3.5" />
                  ) : (
                    <TrendingDown className="h-3.5 w-3.5" />
                  )}
                  {latestSignal.direction}
                </span>
                <span className="font-mono text-sm font-semibold text-white">
                  {latestSignal.confidence}%
                </span>
              </div>
              <div className="mt-1 font-mono text-[11px] text-slate-400">
                {latestSignal.asset} · Entry {latestSignal.entryTimeUtc} UTC
              </div>
            </div>
          ) : (
            <div className="mt-2 text-xs text-slate-500">No signal generated yet</div>
          )}
        </div>

        {/* Card 2: Session Accuracy */}
        <div className="rounded-lg border border-slate-800 bg-[#111827] p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Session Accuracy</span>
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-emerald-400">
            {winRate}%
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-slate-400">
            {directWins} Direct + {mtgWins} MTG / {resolvedSignals.length} Settled
          </div>
        </div>

        {/* Card 3: Session Net P&L + Risk Guard Meter */}
        <div className="rounded-lg border border-slate-800 bg-[#111827] p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Session Net P&L (UTC)</span>
            {riskStatus.blocked ? (
              <button
                type="button"
                onClick={onResetRiskGuard}
                className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-200 hover:bg-amber-500/25 cursor-pointer"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                Reset Guard
              </button>
            ) : (
              <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
            )}
          </div>
          <div
            className={`mt-1 font-mono text-2xl font-bold ${
              riskStatus.dailyPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {riskStatus.dailyPnl >= 0 ? '+' : '-'}${Math.abs(riskStatus.dailyPnl).toFixed(2)}
          </div>
          <div className="mt-1 font-mono text-[10px] text-slate-400">
            TP +${risk.dailyTakeProfitAmount} · Stop -${risk.dailyStopLossAmount} · Cool{' '}
            {risk.maxConsecutiveLosses}L/{risk.coolDownMinutes}m
          </div>
          {/* Visual TP/SL meter */}
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            {riskStatus.dailyPnl >= 0 ? (
              <div
                className="h-full bg-emerald-500 transition-all"
                style={{ width: `${tpProgressPct}%` }}
              />
            ) : (
              <div
                className="h-full bg-rose-500 transition-all"
                style={{ width: `${slProgressPct}%` }}
              />
            )}
          </div>
        </div>

        {/* Card 4: Daily Auto-Signal Schedule */}
        <div className="min-w-0 rounded-lg border border-slate-800 bg-[#111827] p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Daily Auto-Schedule</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowScheduleEditor((v) => !v)}
                className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-blue-500 hover:text-white cursor-pointer"
              >
                {showScheduleEditor ? 'Hide Rules' : 'Edit Rules'}
              </button>
              <Radio
                className={`h-3.5 w-3.5 ${
                  dailySchedule.enabled ? 'text-emerald-400' : 'text-slate-500'
                }`}
              />
            </div>
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={dailySchedule.enabled}
              onClick={() =>
                onUpdateSchedule({ ...dailySchedule, enabled: !dailySchedule.enabled })
              }
              className={`rounded border px-2 py-0.5 font-mono text-xs font-semibold cursor-pointer ${
                dailySchedule.enabled
                  ? 'border-emerald-500/40 bg-emerald-600/20 text-emerald-300'
                  : 'border-slate-700 bg-slate-900 text-slate-300'
              }`}
            >
              Auto-Bot: {dailySchedule.enabled ? 'LIVE' : 'PAUSED'}
            </button>
            <span className="font-mono text-[11px] text-slate-400">
              {dailySchedule.sentTodayCount}/
              {dailySchedule.mode24x7 ? '∞ (24/7)' : `${dailySchedule.maxSignalsPerDay} today`}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1 text-[10px]">
            <button
              type="button"
              onClick={() =>
                onUpdateSchedule({
                  ...dailySchedule,
                  autoTradeOnPocketOption: !(dailySchedule.autoTradeOnPocketOption !== false),
                })
              }
              className={`rounded border px-1.5 py-0.5 font-semibold cursor-pointer ${
                dailySchedule.autoTradeOnPocketOption !== false
                  ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-200'
                  : 'border-slate-800 bg-slate-900 text-slate-400'
              }`}
            >
              PO Auto-Trade: {dailySchedule.autoTradeOnPocketOption !== false ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateSchedule({
                  ...dailySchedule,
                  attachChartScreenshot: !dailySchedule.attachChartScreenshot,
                })
              }
              className={`rounded border px-1.5 py-0.5 cursor-pointer ${
                dailySchedule.attachChartScreenshot
                  ? 'border-blue-500/40 bg-blue-500/15 text-blue-200'
                  : 'border-slate-800 bg-slate-900 text-slate-400'
              }`}
            >
              Photo: {dailySchedule.attachChartScreenshot ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateSchedule({
                  ...dailySchedule,
                  autoPostResult: !dailySchedule.autoPostResult,
                })
              }
              className={`rounded border px-1.5 py-0.5 cursor-pointer ${
                dailySchedule.autoPostResult
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-800 bg-slate-900 text-slate-400'
              }`}
            >
              Result: {dailySchedule.autoPostResult ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>
      </div>

      {/* Expandable Bot Automation & Schedule Control Drawer */}
      {showScheduleEditor && (
        <div
          className="min-w-0 overflow-hidden rounded-lg border border-blue-500/30 bg-[#111827] p-3.5 text-xs"
          data-testid="schedule-control-drawer"
        >
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-white">
              Bot Automation & Schedule Control
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              {dailySchedule.mode24x7
                ? '24/7 Non-Stop Unlimited Mode'
                : `Window ${String(dailySchedule.startHourUtc).padStart(2, '0')}:00–${String(
                    dailySchedule.endHourUtc
                  ).padStart(2, '0')}:59 UTC · Cap ${dailySchedule.maxSignalsPerDay}/day`}{' '}
              · Every {dailySchedule.intervalMinutes}m
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div>
              <label className="block text-[10px] text-slate-400">Start Hour (UTC 0–23)</label>
              <input
                type="number"
                min={0}
                max={23}
                value={dailySchedule.startHourUtc}
                onChange={(e) =>
                  onUpdateSchedule({
                    ...dailySchedule,
                    startHourUtc: Math.min(23, Math.max(0, Number(e.target.value) || 0)),
                  })
                }
                className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-[10px] text-slate-400">End Hour (UTC 0–23)</label>
              <input
                type="number"
                min={0}
                max={23}
                value={dailySchedule.endHourUtc}
                onChange={(e) =>
                  onUpdateSchedule({
                    ...dailySchedule,
                    endHourUtc: Math.min(23, Math.max(0, Number(e.target.value) || 0)),
                  })
                }
                className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-[10px] text-slate-400">Max Signals / Day (up to 2000)</label>
              <input
                type="number"
                min={1}
                max={2000}
                value={dailySchedule.maxSignalsPerDay}
                onChange={(e) =>
                  onUpdateSchedule({
                    ...dailySchedule,
                    maxSignalsPerDay: Math.min(2000, Math.max(1, Number(e.target.value) || 1)),
                  })
                }
                className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-[10px] text-slate-400">Interval (Minutes)</label>
              <select
                value={dailySchedule.intervalMinutes}
                onChange={(e) =>
                  onUpdateSchedule({
                    ...dailySchedule,
                    intervalMinutes: Number(e.target.value) as 1 | 3 | 5,
                  })
                }
                className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-white"
              >
                <option value={1}>Every 1m</option>
                <option value={3}>Every 3m</option>
                <option value={5}>Every 5m</option>
              </select>
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(dailySchedule.mode24x7)}
                onClick={() =>
                  onUpdateSchedule({
                    ...dailySchedule,
                    mode24x7: !dailySchedule.mode24x7,
                  })
                }
                className={`rounded border px-2 py-0.5 font-semibold cursor-pointer ${
                  dailySchedule.mode24x7
                    ? 'border-emerald-500/40 bg-emerald-600/20 text-emerald-200'
                    : 'border-slate-700 bg-slate-900 text-slate-400'
                }`}
              >
                24/7 Unlimited: {dailySchedule.mode24x7 ? 'ON' : 'OFF'}
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={dailySchedule.autoTradeOnPocketOption !== false}
                onClick={() =>
                  onUpdateSchedule({
                    ...dailySchedule,
                    autoTradeOnPocketOption: !(dailySchedule.autoTradeOnPocketOption !== false),
                  })
                }
                className={`rounded border px-2 py-0.5 font-semibold cursor-pointer ${
                  dailySchedule.autoTradeOnPocketOption !== false
                    ? 'border-emerald-500/40 bg-emerald-600/20 text-emerald-200'
                    : 'border-slate-700 bg-slate-900 text-slate-400'
                }`}
              >
                Auto-Trade PO: {dailySchedule.autoTradeOnPocketOption !== false ? 'ON' : 'OFF'}
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={Boolean(dailySchedule.allowRealAccountTrading)}
                onClick={() =>
                  onUpdateSchedule({
                    ...dailySchedule,
                    allowRealAccountTrading: !dailySchedule.allowRealAccountTrading,
                  })
                }
                className={`rounded border px-2 py-0.5 font-semibold cursor-pointer ${
                  dailySchedule.allowRealAccountTrading
                    ? 'border-amber-500/50 bg-amber-600/25 text-amber-200'
                    : 'border-slate-700 bg-slate-900 text-slate-400'
                }`}
              >
                Real Account Trade: {dailySchedule.allowRealAccountTrading ? 'REAL LIVE' : 'DEMO SAFE'}
              </button>

              <button
                type="button"
                onClick={() =>
                  onUpdateSchedule({
                    ...dailySchedule,
                    useLivePocketOptionScreenshot: !(
                      dailySchedule.useLivePocketOptionScreenshot !== false
                    ),
                  })
                }
                className={`rounded border px-2 py-0.5 cursor-pointer ${
                  dailySchedule.useLivePocketOptionScreenshot !== false
                    ? 'border-blue-500/40 bg-blue-600/20 text-blue-200'
                    : 'border-slate-700 bg-slate-900 text-slate-400'
                }`}
              >
                Live PO Screenshot:{' '}
                {dailySchedule.useLivePocketOptionScreenshot !== false ? 'ON' : 'OFF'}
              </button>
            </div>

            {(lastAutoSignalAt || lastAutoResultAt || lastSchedulerError) && (
              <div className="font-mono text-[10px] text-slate-400">
                {lastAutoSignalAt && (
                  <span className="mr-2">
                    Last Signal: {lastAutoSignalAt.slice(11, 19)} UTC
                  </span>
                )}
                {lastAutoResultAt && (
                  <span className="mr-2 text-emerald-300">
                    Last Result: {lastAutoResultAt.slice(11, 19)} UTC
                  </span>
                )}
                {lastSchedulerError && (
                  <span className="text-amber-300">{lastSchedulerError}</span>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {riskStatus.blocked && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-950/30 px-4 py-2.5 text-xs text-rose-200"
          role="alert"
        >
          <span className="flex items-center gap-2 font-medium">
            <ShieldAlert className="h-4 w-4 text-rose-400" />
            {riskStatus.message}
          </span>
          <button
            type="button"
            onClick={onResetRiskGuard}
            className="rounded border border-rose-400/50 bg-rose-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-rose-500/30 cursor-pointer"
          >
            Override & Reset Counter
          </button>
        </div>
      )}

      {/* Main Workspace Split: Chart (7 cols) + Telegram Signal Preview & PO Screenshot (5 cols) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="min-w-0 space-y-3 overflow-hidden rounded-lg border border-slate-800 bg-[#111827] p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">
                {asset.label} · {activeTimeframe} Market Feed
              </h2>
              <p className="text-[11px] text-slate-400">
                Strategy: {config.name} · Min Confidence {config.minConfidence}% ·{' '}
                {telegramStatus.configured ? 'Live Telegram Connected' : 'Sandbox Broadcast Mode'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
              <button
                type="button"
                onClick={onOpenTrainer}
                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-medium text-slate-200 hover:border-blue-500 cursor-pointer"
              >
                <Sliders className="h-3 w-3 text-blue-400" />
                Tune Strategy
              </button>
              <button
                type="button"
                onClick={onGenerateSignal}
                className="btn-cta-shimmer inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-0.5 font-semibold text-white hover:bg-emerald-500 cursor-pointer"
              >
                <Sparkles className="h-3 w-3" />
                Generate Signal
              </button>
            </div>
          </div>

          <CandlestickChart
            candles={candles}
            asset={asset}
            config={config}
            latestSignal={latestSignal}
          />
        </div>

        {/* Telegram Signal Preview + Attach PO Screenshot */}
        <div className="min-w-0 flex flex-col justify-between gap-3 overflow-hidden rounded-lg border border-slate-800 bg-[#111827] p-4 lg:col-span-5">
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">
                Telegram Signal & Screenshot Preview
              </h2>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setShowPreviewButtonEditor((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-medium cursor-pointer ${
                    showPreviewButtonEditor
                      ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                      : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-blue-500'
                  }`}
                  data-testid="edit-preview-buttons-btn"
                >
                  <Pencil className="h-3 w-3 text-blue-400" />
                  Edit Buttons
                </button>
                <label className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-200 hover:border-blue-500 cursor-pointer">
                  <Camera className="h-3 w-3 text-blue-400" />
                  {customBroadcastScreenshot ? 'Change PO Photo' : 'Attach PO Screenshot'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleUploadPoScreenshot(e)}
                    className="sr-only"
                  />
                </label>
                {customBroadcastScreenshot && (
                  <button
                    type="button"
                    onClick={() => onSetCustomBroadcastScreenshot(null)}
                    className="rounded border border-rose-500/30 bg-rose-500/10 p-1 text-rose-300 cursor-pointer"
                    aria-label="Clear Pocket Option screenshot"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            {customBroadcastScreenshot ? (
              <div className="mb-2 overflow-hidden rounded border border-emerald-500/40 bg-[#0B1220]">
                <div className="bg-emerald-950/40 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                  Real Pocket Option Screenshot Attached (Sent as Photo Caption)
                </div>
                <img
                  src={customBroadcastScreenshot}
                  alt="Attached Pocket Option trading screen"
                  className="max-h-32 w-full object-cover"
                />
              </div>
            ) : (
              dailySchedule.attachChartScreenshot && (
                <div className="mb-2 rounded border border-slate-800 bg-[#0B1220] px-2.5 py-1.5 text-[11px] text-slate-400">
                  Auto Chart Snapshot PNG will be attached automatically (or click <strong className="text-slate-200">Attach PO Screenshot</strong> to attach your Pocket Option screen).
                </div>
              )
            )}

            <pre
              className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded-md border border-slate-800 bg-[#0B1220] p-3 font-mono text-[11px] leading-relaxed text-slate-100"
              data-testid="telegram-signal-preview"
            >
              {previewText}
            </pre>

            {(brokerBtn || dmBtn) ? (
              <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2" data-testid="telegram-preview-cta-buttons">
                {brokerBtn && (
                  <a
                    href={brokerBtn.url}
                    target="_blank"
                    rel="noreferrer"
                    role="button"
                    className="btn-cta-shimmer flex items-center justify-center gap-1 rounded border border-blue-500/40 bg-blue-600/20 px-2 py-0.5 text-[10.5px] font-medium text-blue-200 hover:bg-blue-600/30"
                  >
                    <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                    <span className="truncate">{brokerBtn.text}</span>
                  </a>
                )}

                {dmBtn && (
                  <a
                    href={dmBtn.url}
                    target="_blank"
                    rel="noreferrer"
                    role="button"
                    className="btn-cta-shimmer flex items-center justify-center gap-1 rounded border border-emerald-500/40 bg-emerald-600/15 px-2 py-0.5 text-[10.5px] font-medium text-emerald-200 hover:bg-emerald-600/25"
                  >
                    <MessageCircle className="h-2.5 w-2.5 shrink-0" />
                    <span className="truncate">{dmBtn.text}</span>
                  </a>
                )}
              </div>
            ) : (
              <div className="mt-2 rounded border border-dashed border-slate-700 bg-[#0B1220] px-2.5 py-1.5 text-[10.5px] text-slate-400">
                All inline CTA buttons are currently turned OFF. Click <strong className="text-slate-200">Edit Buttons</strong> above to enable or customize them.
              </div>
            )}

            {showPreviewButtonEditor && (
              <div
                className="mt-2.5 space-y-2 rounded-md border border-blue-500/35 bg-[#0B1220] p-2.5 text-[11px]"
                data-testid="inline-preview-button-editor"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-semibold text-white">Customize Telegram Buttons</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateConfig({
                          ...config,
                          brokerButtonEnabled: true,
                          brokerButtonText: DEFAULT_POCKET_BUTTON_TEXT,
                          brokerJoinUrl: DEFAULT_POCKET_JOIN_URL,
                          dmButtonEnabled: true,
                          dmButtonText: DEFAULT_DM_BUTTON_TEXT,
                          dmUsername: DEFAULT_DM_USERNAME,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-blue-500 hover:text-white cursor-pointer"
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                      Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPreviewButtonEditor(false)}
                      className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300 hover:text-white cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                </div>

                {/* Button 1 fields */}
                <div className="space-y-1.5 rounded border border-slate-800 bg-slate-950/60 p-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-medium text-blue-300">Button 1 (Trade / Join Link)</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={config.brokerButtonEnabled !== false}
                      onClick={() =>
                        onUpdateConfig({
                          ...config,
                          brokerButtonEnabled: config.brokerButtonEnabled === false,
                        })
                      }
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-medium cursor-pointer ${
                        config.brokerButtonEnabled !== false
                          ? 'border-blue-500/40 bg-blue-600/20 text-blue-200'
                          : 'border-slate-700 bg-slate-900 text-slate-400'
                      }`}
                    >
                      {config.brokerButtonEnabled !== false ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    <input
                      type="text"
                      maxLength={64}
                      value={config.brokerButtonText ?? ''}
                      onChange={(e) => onUpdateConfig({ ...config, brokerButtonText: e.target.value })}
                      placeholder="Button 1 Label"
                      aria-label="Button 1 Label"
                      className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white"
                    />
                    <input
                      type="url"
                      value={config.brokerJoinUrl ?? ''}
                      onChange={(e) => onUpdateConfig({ ...config, brokerJoinUrl: e.target.value })}
                      placeholder="https://..."
                      aria-label="Button 1 URL"
                      className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[10.5px] text-white"
                    />
                  </div>
                </div>

                {/* Button 2 fields */}
                <div className="space-y-1.5 rounded border border-slate-800 bg-slate-950/60 p-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-medium text-emerald-300">Button 2 (Direct Message)</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={config.dmButtonEnabled !== false}
                      onClick={() =>
                        onUpdateConfig({
                          ...config,
                          dmButtonEnabled: config.dmButtonEnabled === false,
                        })
                      }
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-medium cursor-pointer ${
                        config.dmButtonEnabled !== false
                          ? 'border-emerald-500/40 bg-emerald-600/20 text-emerald-200'
                          : 'border-slate-700 bg-slate-900 text-slate-400'
                      }`}
                    >
                      {config.dmButtonEnabled !== false ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    <input
                      type="text"
                      maxLength={64}
                      value={config.dmButtonText ?? DEFAULT_DM_BUTTON_TEXT}
                      onChange={(e) => onUpdateConfig({ ...config, dmButtonText: e.target.value })}
                      placeholder="DM Button Label"
                      aria-label="Button 2 DM Label"
                      className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white"
                    />
                    <input
                      type="text"
                      maxLength={64}
                      value={config.dmUsername ?? DEFAULT_DM_USERNAME}
                      onChange={(e) => onUpdateConfig({ ...config, dmUsername: e.target.value })}
                      placeholder="@TraderOnlineluter"
                      aria-label="Button 2 DM Username"
                      className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[10.5px] text-white"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2.5">
            {statusBanner ? (
              <span className="text-[11px] text-slate-300" role="status">
                {statusBanner}
              </span>
            ) : (
              <span className="text-[10.5px] text-slate-500">
                Compact animated CTA buttons & auto-trade active
              </span>
            )}

            <button
              type="button"
              onClick={onBroadcastSignal}
              disabled={isBroadcasting}
              className="btn-cta-shimmer inline-flex items-center gap-1 rounded bg-blue-600 px-2.5 py-0.5 text-[10.5px] font-semibold text-white hover:bg-blue-500 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Send className="h-3 w-3" />
              {isBroadcasting ? 'Trading & Posting...' : 'Trade & Broadcast'}
            </button>
          </div>
        </div>
      </div>

      {/* Pocket Option Live Browser, Auto-Trader & Website Screenshot Engine */}
      <PocketOptionSessionPanel
        activeAsset={activeAsset}
        activeTimeframe={activeTimeframe}
        stakeAmount={config.stakeAmount}
        poStatus={poStatus}
        dailySchedule={dailySchedule}
        isBusy={isPoBusy}
        actionNote={poActionNote}
        onUpdateSchedule={onUpdateSchedule}
        onLoginCredentials={onPoLoginCredentials}
        onConnectCookies={onPoConnectCookies}
        onCaptureLiveScreenshot={onPoCaptureLiveScreenshot}
        onPostLiveScreenshotToTelegram={onPoPostLiveScreenshotToTelegram}
        onExecuteTrade={onPoExecuteTrade}
        onDisconnect={onPoDisconnect}
        onAttachCapturedToBroadcast={(dataUrl) => {
          onSetCustomBroadcastScreenshot(dataUrl);
        }}
      />

      {/* Custom Telegram Sticker Studio (@TraderOnlineluter) */}
      <StickerStudioPanel
        stickerConfig={stickerConfig}
        activeAsset={activeAsset}
        isSendingSticker={isSendingSticker}
        stickerStatusNote={stickerStatusNote}
        onUpdateStickerConfig={onUpdateStickerConfig}
        onSendStickerNow={onSendStickerNow}
      />

      {/* Dynamic Compounding Calculator & Martingale Risk Table */}
      <CompoundingRiskPanel
        activeAsset={activeAsset}
        config={config}
        onUpdateConfig={onUpdateConfig}
        contextLabel="Signal Console"
      />

      {/* Human Greetings + Session Proof + VIP Desk */}
      <HumanGreetingsPanel
        humanConfig={humanMessaging}
        strategyConfig={config}
        signals={signals}
        isSendingGreeting={isSendingGreeting}
        isSendingProof={isSendingProof}
        isSendingDeskPost={isSendingDeskPost}
        humanStatusNote={humanStatusNote}
        onUpdateHumanConfig={onUpdateHumanMessaging}
        onSendGreetingNow={onSendGreetingNow}
        onSendProofNow={onSendProofNow}
        onSendVipDeskPost={onSendVipDeskPost}
      />

      {/* Channel Auto-Button Stamper, Forwarder & Rebrander Studio */}
      <ChannelRebranderPanel
        rebrandConfig={rebrandConfig}
        strategyConfig={config}
        rebrandLogs={rebrandLogs}
        stampLogs={stampLogs}
        canEditMessages={telegramStatus.canEditMessages}
        isPostingRebrand={isPostingRebrand}
        isSyncingSource={isSyncingSource}
        isStampingPost={isStampingPost}
        rebrandStatusNote={rebrandStatusNote}
        onUpdateRebrandConfig={onUpdateRebrandConfig}
        onPostRebranded={onPostRebranded}
        onSyncSourceChannel={onSyncSourceChannel}
        onStampExistingPost={onStampExistingPost}
      />

      {/* Signal Broadcast & Result Ledger */}
      <section className="min-w-0 overflow-hidden rounded-lg border border-slate-800 bg-[#111827] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Signal Broadcast & Settlement Ledger ({signals.length})
            </h2>
            <p className="text-[11px] text-slate-400">
              Track signal accuracy, post WIN / LOSS updates to Telegram with CTA button, or filter & export records.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {resolvedSignals.length > 0 && (
              <button
                type="button"
                onClick={onClearSettledSignals}
                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-slate-300 hover:border-amber-500 hover:text-amber-200 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
                Clear Settled
              </button>
            )}
            {signals.length > 0 && (
              <button
                type="button"
                onClick={onClearSignals}
                className="inline-flex items-center gap-1 rounded border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-300 hover:bg-rose-500/20 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
                Clear All
              </button>
            )}
          </div>
        </div>

        {/* Ledger Filter & Live Analytics Strip */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-[#0B1220] px-3 py-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-slate-400">
              <Filter className="h-3 w-3 text-blue-400" />
              Filter:
            </span>
            <div className="inline-flex flex-wrap rounded border border-slate-800 bg-slate-950 p-0.5">
              {(['ALL', 'PENDING', 'WIN', 'MTG_WIN', 'LOSS'] as const).map((statusKey) => (
                <button
                  key={statusKey}
                  type="button"
                  onClick={() => setOutcomeFilter(statusKey)}
                  className={`rounded px-2 py-0.5 font-mono text-[10px] font-medium cursor-pointer ${
                    outcomeFilter === statusKey
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {statusKey}
                </button>
              ))}
            </div>

            <select
              value={assetFilter}
              onChange={(e) => setAssetFilter(e.target.value)}
              aria-label="Filter ledger by trading pair"
              className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-[11px] text-slate-200"
            >
              <option value="ALL">All Pairs</option>
              {POCKET_ASSETS.map((a) => (
                <option key={a.symbol} value={a.symbol}>
                  {a.symbol}
                </option>
              ))}
            </select>
          </div>

          <div className="font-mono text-[11px] text-slate-300">
            Showing {filteredSignals.length} · Win Rate{' '}
            <span className="font-semibold text-emerald-400">{filteredSummary.winRate}%</span> · Net
            P&L{' '}
            <span
              className={
                filteredSummary.netPnl >= 0 ? 'font-semibold text-emerald-400' : 'font-semibold text-rose-400'
              }
            >
              {filteredSummary.netPnl >= 0 ? '+' : '-'}${Math.abs(filteredSummary.netPnl).toFixed(2)}
            </span>
          </div>
        </div>

        {filteredSignals.length === 0 ? (
          <div className="rounded border border-slate-800 bg-[#0B1220] py-6 text-center text-xs text-slate-500">
            {signals.length === 0
              ? 'No signals recorded yet. Generate or broadcast a signal above to start tracking.'
              : 'No signals match the selected filter criteria.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-1.5 pr-3">Entry UTC</th>
                  <th className="py-1.5 pr-3">Asset</th>
                  <th className="py-1.5 pr-3">Dir</th>
                  <th className="py-1.5 pr-3 font-mono">Entry</th>
                  <th className="py-1.5 pr-3 font-mono">Conf</th>
                  <th className="py-1.5 pr-3">Outcome</th>
                  <th className="py-1.5 pr-3 font-mono">P&L</th>
                  <th className="py-1.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredSignals.slice(0, 30).map((sig, idx) => {
                  const sigAsset = getAssetInfo(sig.asset);
                  return (
                    <tr key={`${sig.id}-${idx}`} className="border-b border-slate-800/60 text-slate-200">
                      <td className="py-2 pr-3 font-mono text-slate-400">{sig.entryTimeUtc}</td>
                      <td className="py-2 pr-3 font-medium">
                        {sig.asset}{' '}
                        <span className="font-mono text-[10px] text-slate-500">{sig.timeframe}</span>
                      </td>
                      <td className="py-2 pr-3">
                        <span
                          className={`font-mono font-bold ${
                            sig.direction === 'CALL' ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {sig.direction}
                        </span>
                      </td>
                      <td className="py-2 pr-3 font-mono">
                        {formatPrice(sig.entryPrice, sigAsset.decimals)}
                      </td>
                      <td className="py-2 pr-3 font-mono text-slate-300">{sig.confidence}%</td>
                      <td className="py-2 pr-3">
                        <div className="inline-flex items-center gap-1">
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                              sig.outcome === 'WIN' || sig.outcome === 'MTG_WIN'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : sig.outcome === 'LOSS'
                                ? 'bg-rose-500/20 text-rose-300'
                                : 'bg-amber-500/20 text-amber-300'
                            }`}
                          >
                            {sig.outcome}
                          </span>
                          {sig.poTradeExecuted && (
                            <span
                              title={sig.poTradeNote || 'Pocket Option trade placed'}
                              className="rounded border border-cyan-500/40 bg-cyan-500/15 px-1 py-0.5 font-mono text-[9px] font-semibold text-cyan-300"
                            >
                              PO✓
                            </span>
                          )}
                        </div>
                      </td>
                      <td
                        className={`py-2 pr-3 font-mono ${
                          sig.profitDelta > 0
                            ? 'text-emerald-400'
                            : sig.profitDelta < 0
                            ? 'text-rose-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {sig.outcome === 'PENDING'
                          ? '--'
                          : `${sig.profitDelta >= 0 ? '+' : '-'}$${Math.abs(
                              sig.profitDelta
                            ).toFixed(2)}`}
                      </td>
                      <td className="py-2 text-right">
                        <div className="inline-flex items-center gap-1 text-[10px]">
                          {sig.outcome === 'PENDING' && (
                            <>
                              <button
                                type="button"
                                onClick={() => onResolveSignal(sig.id, 'WIN', true)}
                                className="inline-flex items-center gap-0.5 rounded border border-emerald-500/40 bg-emerald-600/20 px-1.5 py-0.5 font-medium text-emerald-300 hover:bg-emerald-600/30 cursor-pointer"
                              >
                                <CheckCircle2 className="h-2.5 w-2.5" />
                                WIN
                              </button>
                              <button
                                type="button"
                                onClick={() => onResolveSignal(sig.id, 'LOSS', true)}
                                className="inline-flex items-center gap-0.5 rounded border border-rose-500/40 bg-rose-600/20 px-1.5 py-0.5 font-medium text-rose-300 hover:bg-rose-600/30 cursor-pointer"
                              >
                                <XCircle className="h-2.5 w-2.5" />
                                LOSS
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => onDeleteSignal(sig.id)}
                            aria-label={`Delete signal ${sig.id}`}
                            className="rounded border border-slate-700 bg-slate-900 p-1 text-slate-400 hover:border-rose-500 hover:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
