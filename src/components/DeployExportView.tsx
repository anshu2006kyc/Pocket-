import { useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import {
  generateStandaloneNodeBot,
  generateStandalonePythonBot,
} from '../lib/botCodeGenerator';
import type { StrategyConfig, Timeframe } from '../lib/tradingEngine';

interface TelegramStatusInfo {
  configured: boolean;
  hasChatId: boolean;
  chatIdPreview?: string | null;
  botUsername?: string | null;
  channelTitle?: string | null;
  channelType?: string | null;
  botStatusInChat?: string | null;
  canPostMessages?: boolean | null;
  canEditMessages?: boolean | null;
  pollingActive?: boolean;
  lastError?: string | null;
}

interface DeployExportViewProps {
  config: StrategyConfig;
  activeAsset: string;
  activeTimeframe: Timeframe;
  telegramStatus: TelegramStatusInfo;
  isTestingTelegram: boolean;
  testTelegramNote: string | null;
  onRefreshStatus: () => void;
  onTestTelegram: () => void;
}

export function DeployExportView({
  config,
  activeAsset,
  activeTimeframe,
  telegramStatus,
  isTestingTelegram,
  testTelegramNote,
  onRefreshStatus,
  onTestTelegram,
}: DeployExportViewProps) {
  const [codeLang, setCodeLang] = useState<'node' | 'python'>('node');
  const [copied, setCopied] = useState(false);

  const generatedCode = useMemo(() => {
    return codeLang === 'node'
      ? generateStandaloneNodeBot(config, activeAsset, activeTimeframe)
      : generateStandalonePythonBot(config, activeAsset, activeTimeframe);
  }, [codeLang, config, activeAsset, activeTimeframe]);

  const webhookUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'https://your-domain/api/telegram/webhook';
    return `${window.location.origin}/api/telegram/webhook`;
  }, []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(generatedCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownload = () => {
    const ext = codeLang === 'node' ? 'mjs' : 'py';
    const blob = new Blob([generatedCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pocketpulse_bot.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-800 bg-[#111827] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Server Telegram Bot Environment & Secrets
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onTestTelegram}
                disabled={isTestingTelegram}
                className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-60 cursor-pointer"
              >
                {isTestingTelegram ? 'Testing...' : 'Send Test Message'}
              </button>
              <button
                type="button"
                onClick={onRefreshStatus}
                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" />
                Check Status
              </button>
            </div>
          </div>

          <div className="space-y-2.5 text-xs text-slate-300">
            <div className="flex items-center justify-between rounded border border-slate-800 bg-[#0B1220] px-3 py-2">
              <span className="font-mono text-slate-400">TELEGRAM_BOT_TOKEN</span>
              <span
                className={`font-mono font-semibold ${
                  telegramStatus.configured ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {telegramStatus.configured
                  ? `Connected (@${telegramStatus.botUsername || 'Bot'})`
                  : 'Not Set (Sandbox Mode)'}
              </span>
            </div>

            <div className="flex items-center justify-between rounded border border-slate-800 bg-[#0B1220] px-3 py-2">
              <span className="font-mono text-slate-400">TELEGRAM_CHAT_ID</span>
              <span
                className={`font-mono font-semibold ${
                  telegramStatus.hasChatId ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {telegramStatus.hasChatId
                  ? `${telegramStatus.channelTitle ? `${telegramStatus.channelTitle} · ` : ''}${
                      telegramStatus.chatIdPreview || 'Configured'
                    }`
                  : 'Not Set'}
              </span>
            </div>

            {telegramStatus.configured && telegramStatus.hasChatId && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-[#0B1220] px-3 py-2">
                <span className="font-mono text-slate-400">Channel Role / Live Bot</span>
                <span
                  className={`font-mono font-semibold ${
                    telegramStatus.canPostMessages ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {telegramStatus.botStatusInChat
                    ? `${telegramStatus.botStatusInChat} · ${
                        telegramStatus.canPostMessages ? 'Can Post' : 'No Post Rights'
                      } · ${
                        telegramStatus.canEditMessages ? 'Can Edit Posts (Auto-Button ON)' : 'Edit Posts Needed'
                      }`
                    : 'Unknown'}
                  {telegramStatus.pollingActive ? ' · Polling ON' : ''}
                </span>
              </div>
            )}

            {testTelegramNote && (
              <p className="rounded border border-blue-500/30 bg-blue-500/10 px-3 py-1.5 text-[11px] text-blue-200">
                {testTelegramNote}
              </p>
            )}

            {telegramStatus.lastError && (
              <p className="rounded border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-[11px] text-rose-300">
                {telegramStatus.lastError}
              </p>
            )}

            <div className="rounded border border-slate-800 bg-[#0B1220] p-3 text-[11px] leading-relaxed text-slate-400">
              <p className="font-medium text-slate-200">How to enable Live Telegram Channel Posting:</p>
              <ol className="mt-1 list-decimal space-y-1 pl-4">
                <li>Create a bot with <span className="font-mono text-slate-200">@BotFather</span> and add it as an Admin of your VIP channel & any source relay channel.</li>
                <li>Set <span className="font-mono text-slate-200">TELEGRAM_BOT_TOKEN</span> and <span className="font-mono text-slate-200">TELEGRAM_CHAT_ID</span> in your AI Studio environment Secrets.</li>
                <li>Bot auto-polls Telegram commands (<span className="font-mono text-slate-200">/start, /signal, /stats</span>) & forwarded posts automatically when no webhook is set, or set this Webhook URL:</li>
              </ol>
              <div className="mt-2 truncate rounded border border-slate-800 bg-slate-950 px-2 py-1 font-mono text-[10px] text-blue-300">
                {webhookUrl}
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#111827] p-4">
          <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-white">
            <Terminal className="h-4 w-4 text-blue-400" />
            Exported Strategy & CTA Link Summary
          </h2>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded border border-slate-800 bg-[#0B1220] p-2.5">
              <div className="text-[10px] text-slate-400">Trained Strategy</div>
              <div className="mt-0.5 truncate font-semibold text-white">{config.name}</div>
            </div>
            <div className="rounded border border-slate-800 bg-[#0B1220] p-2.5">
              <div className="text-[10px] text-slate-400">Default Pair / TF</div>
              <div className="mt-0.5 font-mono font-semibold text-emerald-300">
                {activeAsset} · {activeTimeframe}
              </div>
            </div>
            <div className="rounded border border-slate-800 bg-[#0B1220] p-2.5">
              <div className="text-[10px] text-slate-400">Bot Language / MTG</div>
              <div className="mt-0.5 font-mono text-slate-200">
                {config.language === 'hinglish' ? 'Hinglish' : 'English'} · MTG{' '}
                {config.useMartingale ? 'ON' : 'OFF'}
              </div>
            </div>
            <div className="rounded border border-slate-800 bg-[#0B1220] p-2.5">
              <div className="text-[10px] text-slate-400">Universal CTA Button</div>
              <div className="mt-0.5 flex items-center gap-1 truncate font-medium text-blue-300">
                <ExternalLink className="h-3 w-3 shrink-0" />
                {config.brokerButtonText || 'Configured'}
              </div>
            </div>
          </div>

          <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
            The standalone scripts below embed your exact EMA/RSI thresholds, daily Take-Profit / Stop-Loss & cool-down parameters, and inline Pocket Option CTA button on every command reply.
          </p>
        </div>
      </div>

      {/* 24/7 Always-On Hosting & Keep-Alive Setup */}
      <div
        className="rounded-lg border border-emerald-500/30 bg-[#111827] p-4"
        data-testid="always-on-24x7-card"
      >
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            24/7 Always-On Mode (Browser Band Hone Par Bhi Live Trading + Result)
          </h2>
          <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
            KEEP-ALIVE READY
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
          <div className="rounded border border-slate-800 bg-[#0B1220] p-3">
            <div className="font-semibold text-white">1. Publish App & Set Secrets</div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
              Preview tab sleep kar sakta hai. Top bar se <strong className="text-slate-200">Publish</strong> karein aur environment Secrets mein{' '}
              <span className="font-mono text-slate-200">TELEGRAM_BOT_TOKEN</span>,{' '}
              <span className="font-mono text-slate-200">TELEGRAM_CHAT_ID</span>, aur{' '}
              <span className="font-mono text-slate-200">POCKET_OPTION_COOKIE</span> save karein taaki Real Account auto-connect rahe.
            </p>
          </div>

          <div className="rounded border border-slate-800 bg-[#0B1220] p-3">
            <div className="font-semibold text-white">2. Ping Keep-Alive URL Every 1–5 Min</div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
              Cloud Run idle hone par pause na ho isliye free monitor (UptimeRobot ya cron-job.org) par yeh HTTP GET URL every 1–5 minute ping par lagayein:
            </p>
            <div className="mt-2 flex items-center gap-1.5">
              <div className="min-w-0 flex-1 truncate rounded border border-slate-800 bg-slate-950 px-2 py-1 font-mono text-[10px] text-emerald-300">
                {typeof window !== 'undefined' ? `${window.location.origin}/api/keepalive` : 'https://your-published-url/api/keepalive'}
              </div>
              <button
                type="button"
                onClick={() => {
                  const pingUrl =
                    typeof window !== 'undefined'
                      ? `${window.location.origin}/api/keepalive`
                      : '/api/keepalive';
                  void navigator.clipboard?.writeText(pingUrl);
                }}
                className="shrink-0 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-medium text-slate-200 hover:border-emerald-500 cursor-pointer"
              >
                Copy URL
              </button>
            </div>
          </div>

          <div className="rounded border border-slate-800 bg-[#0B1220] p-3">
            <div className="font-semibold text-white">3. Verify Real Account & Live PO Photos</div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
              PO panel mein <strong className="text-amber-300">Real Account: ON</strong>,{' '}
              <strong className="text-emerald-300">Strict Real Only: ON</strong>, aur{' '}
              <strong className="text-blue-300">PO Photo: ON</strong> rakhein. Har entry aur trade settlement (WIN/LOSS) par live PO screenshot + animated sticker Telegram par jaata hai.
            </p>
          </div>
        </div>
      </div>

      {/* Standalone Bot Code Viewer */}
      <div className="rounded-lg border border-slate-800 bg-[#111827] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Code2 className="h-4 w-4 text-blue-400" />
            <h3 className="text-sm font-semibold text-white">Standalone Telegram Bot Export</h3>
            <div className="ml-2 inline-flex rounded border border-slate-700 bg-slate-900 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setCodeLang('node')}
                className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                  codeLang === 'node' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Node.js (.mjs)
              </button>
              <button
                type="button"
                onClick={() => setCodeLang('python')}
                className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                  codeLang === 'python' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Python (.py)
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 font-medium text-slate-200 hover:border-blue-500 hover:text-white cursor-pointer"
            >
              {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
              {copied ? 'Copied' : 'Copy Code'}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1 rounded bg-blue-600 px-2.5 py-1 font-medium text-white hover:bg-blue-500 cursor-pointer"
            >
              <Download className="h-3 w-3" />
              Download {codeLang === 'node' ? 'bot.mjs' : 'bot.py'}
            </button>
          </div>
        </div>

        <pre className="max-h-96 overflow-auto rounded-md border border-slate-800 bg-[#0B1220] p-3 font-mono text-[11px] leading-relaxed text-slate-200">
          {generatedCode}
        </pre>
      </div>
    </div>
  );
}
