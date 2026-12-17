import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Bot, ExternalLink, Send, Terminal } from 'lucide-react';
import {
  type StrategyConfig,
  type Timeframe,
  type TradingSignal,
  type TrainingResult,
  getEffectiveRiskConfig,
  handleBotCommand,
} from '../lib/tradingEngine';

interface ChatMessage {
  id: string;
  sender: 'user' | 'bot';
  text: string;
  inlineButton?: { text: string; url: string } | null;
}

interface BotSimulatorViewProps {
  activeAsset: string;
  activeTimeframe: Timeframe;
  config: StrategyConfig;
  recentSignals: TradingSignal[];
  lastTraining: TrainingResult | null;
  onUpdateAsset: (asset: string) => void;
  onUpdateConfig: (next: StrategyConfig) => void;
  onGeneratedSignal: (signal: TradingSignal) => void;
  onPostTextToChannel?: (text: string) => Promise<string | null>;
}

const QUICK_COMMANDS = [
  '/start',
  '/signal',
  '/stats',
  '/pair GBP/USD OTC',
  '/martingale',
  '/lang',
  '/help',
];

export function BotSimulatorView({
  activeAsset,
  activeTimeframe,
  config,
  recentSignals,
  lastTraining,
  onUpdateAsset,
  onUpdateConfig,
  onGeneratedSignal,
  onPostTextToChannel,
}: BotSimulatorViewProps) {
  const [input, setInput] = useState('');
  const [alsoForwardToChannel, setAlsoForwardToChannel] = useState(false);
  const [channelNote, setChannelNote] = useState<string | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const msgSeqRef = useRef(1);
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const welcome = handleBotCommand('/start', {
      activeAsset,
      activeTimeframe,
      config,
      recentSignals,
      lastTraining,
    });
    return [
      {
        id: 'init-bot',
        sender: 'bot',
        text: welcome.reply,
        inlineButton: welcome.inlineButton,
      },
    ];
  });

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages]);

  const risk = getEffectiveRiskConfig(config);

  const runCommand = (cmd: string) => {
    const trimmed = cmd.trim();
    if (!trimmed) return;

    const result = handleBotCommand(trimmed, {
      activeAsset,
      activeTimeframe,
      config,
      recentSignals,
      lastTraining,
    });

    if (result.updatedAsset) onUpdateAsset(result.updatedAsset);
    if (result.updatedConfig) onUpdateConfig(result.updatedConfig);
    if (result.generatedSignal) onGeneratedSignal(result.generatedSignal);

    const seq = (msgSeqRef.current += 2);
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}-${seq}`, sender: 'user', text: trimmed },
      {
        id: `b-${Date.now()}-${seq + 1}`,
        sender: 'bot',
        text: result.reply,
        inlineButton: result.inlineButton,
      },
    ]);
    setInput('');
    if (alsoForwardToChannel && onPostTextToChannel) {
      const payloadText = trimmed.startsWith('/') ? result.reply : trimmed;
      void onPostTextToChannel(payloadText).then((note) => {
        if (note) setChannelNote(note);
      });
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    runCommand(input);
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="flex flex-col rounded-lg border border-slate-800 bg-[#111827] p-4 lg:col-span-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <Bot className="h-4 w-4 text-blue-400" />
            Interactive Telegram Bot Command Simulator
          </h2>
          <span className="text-[11px] font-mono text-emerald-400">
            Universal CTA Button Active on Every Reply
          </span>
        </div>

        <div className="mb-3 flex flex-wrap gap-1.5">
          {QUICK_COMMANDS.map((cmd) => (
            <button
              key={cmd}
              type="button"
              onClick={() => runCommand(cmd)}
              className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-200 hover:border-blue-500 hover:text-white cursor-pointer"
            >
              {cmd}
            </button>
          ))}
        </div>

        <div
          ref={chatScrollRef}
          className="mb-3 max-h-96 flex-1 space-y-2.5 overflow-y-auto rounded-md border border-slate-800 bg-[#0B1220] p-3"
        >
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[88%] rounded-md px-3 py-2 text-xs ${
                  msg.sender === 'user'
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-800 bg-[#111827] text-slate-100'
                }`}
              >
                <pre className="whitespace-pre-wrap font-mono text-[11px] leading-relaxed">
                  {msg.text}
                </pre>
                {msg.sender === 'bot' && msg.inlineButton && (
                  <a
                    href={msg.inlineButton.url}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 flex items-center justify-center gap-1.5 rounded border border-blue-500/40 bg-blue-600/20 px-2.5 py-1 text-[11px] font-medium text-blue-200 hover:bg-blue-600/30"
                  >
                    <ExternalLink className="h-3 w-3 shrink-0" />
                    <span className="truncate">{msg.inlineButton.text}</span>
                  </a>
                )}
                {msg.sender === 'bot' && onPostTextToChannel && (
                  <div className="mt-1.5 flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        void onPostTextToChannel(msg.text).then((note) => {
                          if (note) setChannelNote(note);
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-600/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300 hover:bg-emerald-600/25 cursor-pointer"
                    >
                      <Send className="h-2.5 w-2.5" />
                      Post to Channel
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <button
            type="button"
            onClick={() => setAlsoForwardToChannel((v) => !v)}
            className={`rounded border px-2 py-0.5 font-medium cursor-pointer ${
              alsoForwardToChannel
                ? 'border-emerald-500/40 bg-emerald-600/20 text-emerald-300'
                : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'
            }`}
          >
            Send Live to Channel: {alsoForwardToChannel ? 'ON' : 'OFF'}
          </button>
          {channelNote && <span className="text-slate-300">{channelNote}</span>}
        </div>

        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type /signal, /stats, /pair BTC/USD, or custom channel text..."
            className="flex-1 rounded border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-xs text-white focus:border-blue-500 focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
          >
            <Send className="h-3 w-3" />
            Send
          </button>
        </form>
      </div>

      {/* Active Bot Parameters Sidebar */}
      <div className="rounded-lg border border-slate-800 bg-[#111827] p-4 lg:col-span-4">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
          <Terminal className="h-4 w-4 text-emerald-400" />
          Active Bot Parameters
        </h3>

        <div className="space-y-2 text-xs">
          <div className="flex justify-between rounded border border-slate-800 bg-[#0B1220] px-3 py-2">
            <span className="text-slate-400">Pair / Timeframe</span>
            <span className="font-mono font-semibold text-white">
              {activeAsset} · {activeTimeframe}
            </span>
          </div>
          <div className="flex justify-between rounded border border-slate-800 bg-[#0B1220] px-3 py-2">
            <span className="text-slate-400">Strategy Model</span>
            <span className="font-medium text-blue-300 truncate max-w-[170px]">{config.name}</span>
          </div>
          <div className="flex justify-between rounded border border-slate-800 bg-[#0B1220] px-3 py-2">
            <span className="text-slate-400">Min Confidence</span>
            <span className="font-mono text-emerald-400">{config.minConfidence}%</span>
          </div>
          <div className="flex justify-between rounded border border-slate-800 bg-[#0B1220] px-3 py-2">
            <span className="text-slate-400">1-Step Martingale</span>
            <span className="font-mono text-slate-200">
              {config.useMartingale ? 'ENABLED' : 'OFF'}
            </span>
          </div>
          <div className="flex justify-between rounded border border-slate-800 bg-[#0B1220] px-3 py-2">
            <span className="text-slate-400">Language</span>
            <span className="font-mono text-slate-200">
              {config.language === 'hinglish' ? 'Hinglish' : 'English'}
            </span>
          </div>
          <div className="rounded border border-slate-800 bg-[#0B1220] px-3 py-2">
            <div className="text-slate-400">Active Risk Guard</div>
            <div className="mt-1 font-mono text-[11px] text-slate-200">
              {risk.dailyTakeProfitEnabled ? `TP +$${risk.dailyTakeProfitAmount}` : 'TP OFF'} ·{' '}
              {risk.dailyStopLossEnabled ? `Stop -$${risk.dailyStopLossAmount}` : 'Stop OFF'} ·{' '}
              {risk.coolDownEnabled
                ? `Cool ${risk.maxConsecutiveLosses}L/${risk.coolDownMinutes}m`
                : 'Cool OFF'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
