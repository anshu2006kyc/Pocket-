import { useMemo, useState, type ChangeEvent } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  Coffee,
  ExternalLink,
  ImagePlus,
  MessageCircle,
  Moon,
  Send,
  ShieldCheck,
  Sparkles,
  Sun,
  Sunset,
  Trash2,
  Trophy,
} from 'lucide-react';
import morningDeskImg from '../assets/images/greeting_morning_1797316554994.jpg';
import afternoonDeskImg from '../assets/images/greeting_afternoon_1797316556379.jpg';
import eveningDeskImg from '../assets/images/greeting_evening_1797316556054.jpg';
import nightDeskImg from '../assets/images/greeting_night_1797316556060.jpg';
import {
  type GreetingSlot,
  type HumanMessagingConfig,
  type StrategyConfig,
  type TradingSignal,
  VIP_DESK_PRESETS,
  type VipDeskPresetKey,
  buildHumanGreetingMessage,
  buildSessionProofSummary,
  formatTelegramProofMessage,
  getBrokerInlineButton,
  getDmInlineButton,
  getVipDeskPresetMessage,
} from '../lib/tradingEngine';

const SLOT_IMAGE_MAP: Record<GreetingSlot, string> = {
  morning: morningDeskImg,
  afternoon: afternoonDeskImg,
  evening: eveningDeskImg,
  night: nightDeskImg,
};

function renderSlotIcon(slot: GreetingSlot) {
  if (slot === 'morning') return <Coffee className="h-3.5 w-3.5 text-amber-300" />;
  if (slot === 'afternoon') return <Sun className="h-3.5 w-3.5 text-yellow-300" />;
  if (slot === 'evening') return <Sunset className="h-3.5 w-3.5 text-orange-300" />;
  return <Moon className="h-3.5 w-3.5 text-indigo-300" />;
}

interface HumanGreetingsPanelProps {
  humanConfig: HumanMessagingConfig;
  strategyConfig: StrategyConfig;
  signals: TradingSignal[];
  isSendingGreeting: GreetingSlot | null;
  isSendingProof: boolean;
  isSendingDeskPost: boolean;
  humanStatusNote: string | null;
  onUpdateHumanConfig: (next: HumanMessagingConfig) => void;
  onSendGreetingNow: (slot: GreetingSlot) => void;
  onSendProofNow: (customProofImageDataUrl?: string | null) => void;
  onSendVipDeskPost: (text: string, includeTradeButton: boolean) => void;
}

function compressUploadImage(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve(null);
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(null);
      img.onload = () => {
        const maxW = 1080;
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
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      } else {
        resolve(null);
      }
    };
    reader.readAsDataURL(file);
  });
}

export function HumanGreetingsPanel({
  humanConfig,
  strategyConfig,
  signals,
  isSendingGreeting,
  isSendingProof,
  isSendingDeskPost,
  humanStatusNote,
  onUpdateHumanConfig,
  onSendGreetingNow,
  onSendProofNow,
  onSendVipDeskPost,
}: HumanGreetingsPanelProps) {
  const [selectedSlot, setSelectedSlot] = useState<GreetingSlot>('morning');
  const [deskPresetKey, setDeskPresetKey] = useState<VipDeskPresetKey>('session_starting');
  const [deskDraft, setDeskDraft] = useState<string>(() =>
    getVipDeskPresetMessage('session_starting', strategyConfig)
  );
  const [deskIncludeButton, setDeskIncludeButton] = useState<boolean>(true);
  const [proofScreenshotDataUrl, setProofScreenshotDataUrl] = useState<string | null>(null);

  const brokerButton = useMemo(() => getBrokerInlineButton(strategyConfig), [strategyConfig]);
  const proofSummary = useMemo(
    () => buildSessionProofSummary(signals, strategyConfig),
    [signals, strategyConfig]
  );
  const proofMessagePreview = useMemo(
    () => formatTelegramProofMessage(proofSummary, strategyConfig),
    [proofSummary, strategyConfig]
  );

  const activeSlotObj =
    humanConfig.slots.find((s) => s.slot === selectedSlot) ?? humanConfig.slots[0];

  const activeGreetingPreview = useMemo(
    () => buildHumanGreetingMessage(selectedSlot, humanConfig, strategyConfig.language),
    [selectedSlot, humanConfig, strategyConfig.language]
  );

  const activePreviewImage =
    activeSlotObj?.customImageBase64 ?? SLOT_IMAGE_MAP[selectedSlot];

  const handleSelectPreset = (key: VipDeskPresetKey) => {
    setDeskPresetKey(key);
    setDeskDraft(getVipDeskPresetMessage(key, strategyConfig));
    setDeskIncludeButton(true);
  };

  const handleUploadSlotPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const dataUrl = await compressUploadImage(file);
    if (!dataUrl) return;
    onUpdateHumanConfig({
      ...humanConfig,
      slots: humanConfig.slots.map((s) =>
        s.slot === selectedSlot ? { ...s, customImageBase64: dataUrl } : s
      ),
    });
  };

  const handleUploadProofPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const dataUrl = await compressUploadImage(file);
    if (dataUrl) {
      setProofScreenshotDataUrl(dataUrl);
    }
  };

  return (
    <section
      className="min-w-0 overflow-hidden rounded-lg border border-slate-800 bg-[#111827] p-4"
      data-testid="human-greetings-panel"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <Sparkles className="h-4 w-4 text-amber-400" />
            Human-Style Channel Greetings, Session Proof & VIP Desk
          </h2>
          <p className="text-xs text-slate-400">
            Natural daily trader check-ins with desk photos, real Pocket Option / session proof cards, and universal Pocket Option CTA button.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <button
            type="button"
            role="switch"
            aria-checked={humanConfig.enabled}
            onClick={() =>
              onUpdateHumanConfig({ ...humanConfig, enabled: !humanConfig.enabled })
            }
            className={`rounded border px-2 py-0.5 font-mono font-medium cursor-pointer ${
              humanConfig.enabled
                ? 'border-emerald-500/40 bg-emerald-600/20 text-emerald-300'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            Auto-Greetings: {humanConfig.enabled ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateHumanConfig({
                ...humanConfig,
                timezone: humanConfig.timezone === 'Asia/Kolkata' ? 'UTC' : 'Asia/Kolkata',
              })
            }
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-slate-200 hover:border-blue-500 cursor-pointer"
          >
            <Clock className="h-3 w-3 text-blue-400" />
            {humanConfig.timezone === 'Asia/Kolkata' ? 'IST (India)' : 'UTC'}
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={humanConfig.hideBotBranding}
            onClick={() =>
              onUpdateHumanConfig({
                ...humanConfig,
                hideBotBranding: !humanConfig.hideBotBranding,
              })
            }
            className={`rounded border px-2 py-0.5 font-medium cursor-pointer ${
              humanConfig.hideBotBranding
                ? 'border-emerald-500/40 bg-emerald-600/20 text-emerald-300'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            Hide Bot Branding: {humanConfig.hideBotBranding ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={humanConfig.includeTradeButton}
            onClick={() =>
              onUpdateHumanConfig({
                ...humanConfig,
                includeTradeButton: !humanConfig.includeTradeButton,
              })
            }
            className={`rounded border px-2 py-0.5 font-medium cursor-pointer ${
              humanConfig.includeTradeButton
                ? 'border-blue-500/40 bg-blue-600/20 text-blue-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            Button on Greetings: {humanConfig.includeTradeButton ? 'YES' : 'NO'}
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={humanConfig.attachImages}
            onClick={() =>
              onUpdateHumanConfig({
                ...humanConfig,
                attachImages: !humanConfig.attachImages,
              })
            }
            className={`rounded border px-2 py-0.5 font-medium cursor-pointer ${
              humanConfig.attachImages
                ? 'border-amber-500/40 bg-amber-600/20 text-amber-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            Send With Photo: {humanConfig.attachImages ? 'YES' : 'NO'}
          </button>
        </div>
      </div>

      {/* 3 Columns: 4 Slots + Proof Recap + VIP Desk */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Column 1: Morning/Afternoon/Evening/Night Greetings */}
        <div className="space-y-2.5 rounded-md border border-slate-800 bg-[#0B1220] p-3 lg:col-span-5">
          <div className="grid grid-cols-4 gap-1.5">
            {humanConfig.slots.map((slot) => {
              const active = slot.slot === selectedSlot;
              return (
                <button
                  key={slot.slot}
                  type="button"
                  onClick={() => setSelectedSlot(slot.slot)}
                  className={`flex flex-col items-center gap-0.5 rounded border px-1.5 py-1.5 text-[11px] font-medium cursor-pointer ${
                    active
                      ? 'border-blue-500 bg-blue-600/20 text-white'
                      : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-white'
                  }`}
                >
                  {renderSlotIcon(slot.slot)}
                  <span className="truncate">{slot.label.replace('Good ', '')}</span>
                  <span className="font-mono text-[10px] text-slate-400">
                    {String(slot.hourLocal).padStart(2, '0')}:00
                  </span>
                </button>
              );
            })}
          </div>

          {/* Selected slot photo + schedule hour */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2">
              <label htmlFor="slot-hour-select" className="text-slate-400">
                Hour ({humanConfig.timezone === 'Asia/Kolkata' ? 'IST' : 'UTC'}):
              </label>
              <select
                id="slot-hour-select"
                value={activeSlotObj.hourLocal}
                onChange={(e) =>
                  onUpdateHumanConfig({
                    ...humanConfig,
                    slots: humanConfig.slots.map((s) =>
                      s.slot === selectedSlot
                        ? { ...s, hourLocal: Number(e.target.value) }
                        : s
                    ),
                  })
                }
                className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-mono text-xs text-white"
              >
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, '0')}:00
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() =>
                  onUpdateHumanConfig({
                    ...humanConfig,
                    slots: humanConfig.slots.map((s) =>
                      s.slot === selectedSlot ? { ...s, enabled: !s.enabled } : s
                    ),
                  })
                }
                className={`rounded border px-2 py-0.5 font-medium cursor-pointer ${
                  activeSlotObj.enabled
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-slate-700 bg-slate-900 text-slate-400'
                }`}
              >
                {activeSlotObj.enabled ? 'Enabled' : 'Paused'}
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <label className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-200 hover:border-blue-500 cursor-pointer">
                <ImagePlus className="h-3 w-3 text-blue-400" />
                Custom Photo
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleUploadSlotPhoto(e)}
                  className="sr-only"
                />
              </label>
              {activeSlotObj.customImageBase64 && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateHumanConfig({
                      ...humanConfig,
                      slots: humanConfig.slots.map((s) =>
                        s.slot === selectedSlot
                          ? { ...s, customImageBase64: undefined }
                          : s
                      ),
                    })
                  }
                  className="rounded border border-rose-500/30 bg-rose-500/10 p-1 text-rose-300 cursor-pointer"
                  aria-label="Clear custom greeting photo"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {humanConfig.attachImages && (
            <div className="overflow-hidden rounded border border-slate-800">
              <img
                src={activePreviewImage}
                alt={`${activeSlotObj.label} trader desk preview`}
                className="h-32 w-full object-cover"
              />
            </div>
          )}

          <textarea
            rows={4}
            maxLength={600}
            value={activeSlotObj.customMessage ?? activeGreetingPreview}
            onChange={(e) =>
              onUpdateHumanConfig({
                ...humanConfig,
                slots: humanConfig.slots.map((s) =>
                  s.slot === selectedSlot ? { ...s, customMessage: e.target.value } : s
                ),
              })
            }
            aria-label="Greeting message caption"
            className="w-full resize-none rounded border border-slate-800 bg-slate-950 p-2 font-mono text-[11px] leading-relaxed text-slate-200 focus:border-blue-500 focus:outline-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            {activeSlotObj.customMessage ? (
              <button
                type="button"
                onClick={() =>
                  onUpdateHumanConfig({
                    ...humanConfig,
                    slots: humanConfig.slots.map((s) =>
                      s.slot === selectedSlot ? { ...s, customMessage: undefined } : s
                    ),
                  })
                }
                className="text-[11px] text-blue-400 hover:text-blue-300 cursor-pointer"
              >
                Reset to Natural Variation
              </button>
            ) : (
              <span className="text-[10px] text-slate-500">
                Natural non-robotic variation active
              </span>
            )}

            <button
              type="button"
              onClick={() => onSendGreetingNow(selectedSlot)}
              disabled={isSendingGreeting === selectedSlot}
              className="btn-cta-shimmer inline-flex items-center gap-1 rounded bg-amber-600 px-2 py-0.5 text-[10.5px] font-semibold text-white hover:bg-amber-500 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Send className="h-3 w-3" />
              {isSendingGreeting === selectedSlot
                ? 'Posting...'
                : `Post ${activeSlotObj.label}`}
            </button>
          </div>
        </div>

        {/* Column 2: Session Result Proof Card + Pocket Option Screenshot Upload */}
        <div className="flex flex-col justify-between gap-2.5 rounded-md border border-slate-800 bg-[#0B1220] p-3 lg:col-span-3">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                <Trophy className="h-3.5 w-3.5" />
                Session Proof Card
              </span>
              <button
                type="button"
                onClick={() =>
                  onUpdateHumanConfig({
                    ...humanConfig,
                    autoPostProofWithNight: !humanConfig.autoPostProofWithNight,
                  })
                }
                className={`rounded border px-1.5 py-0.5 text-[10px] cursor-pointer ${
                  humanConfig.autoPostProofWithNight
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-slate-700 bg-slate-900 text-slate-400'
                }`}
              >
                Night Proof: {humanConfig.autoPostProofWithNight ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="mb-2 grid grid-cols-3 gap-1.5 text-center font-mono text-[11px]">
              <div className="rounded border border-slate-800 bg-slate-950 p-1.5">
                <div className="text-[10px] text-slate-400">Win Rate</div>
                <div className="font-semibold text-emerald-400">{proofSummary.winRate}%</div>
              </div>
              <div className="rounded border border-slate-800 bg-slate-950 p-1.5">
                <div className="text-[10px] text-slate-400">Wins</div>
                <div className="font-semibold text-white">
                  {proofSummary.directWins}+{proofSummary.mtgWins}
                </div>
              </div>
              <div className="rounded border border-slate-800 bg-slate-950 p-1.5">
                <div className="text-[10px] text-slate-400">Net P&L</div>
                <div
                  className={`font-semibold ${
                    proofSummary.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {proofSummary.netProfit >= 0 ? '+' : '-'}$
                  {Math.abs(proofSummary.netProfit).toFixed(0)}
                </div>
              </div>
            </div>

            <div className="mb-2 flex items-center justify-between gap-1.5 text-[11px]">
              <label className="inline-flex flex-1 items-center justify-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200 hover:border-blue-500 cursor-pointer">
                <Camera className="h-3 w-3 text-blue-400" />
                {proofScreenshotDataUrl ? 'Replace PO Proof Photo' : 'Attach PO Screenshot'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleUploadProofPhoto(e)}
                  className="sr-only"
                />
              </label>
              {proofScreenshotDataUrl && (
                <button
                  type="button"
                  onClick={() => setProofScreenshotDataUrl(null)}
                  className="rounded border border-rose-500/30 bg-rose-500/10 p-1 text-rose-300 cursor-pointer"
                  aria-label="Clear custom proof screenshot"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>

            {proofScreenshotDataUrl && (
              <div className="mb-2 overflow-hidden rounded border border-emerald-500/30">
                <img
                  src={proofScreenshotDataUrl}
                  alt="Attached Pocket Option session proof"
                  className="max-h-24 w-full object-cover"
                />
              </div>
            )}

            <pre className="max-h-36 overflow-y-auto whitespace-pre-wrap rounded border border-slate-800 bg-slate-950 p-2 font-mono text-[10px] leading-relaxed text-slate-300">
              {proofMessagePreview}
            </pre>
          </div>

          <button
            type="button"
            onClick={() => onSendProofNow(proofScreenshotDataUrl)}
            disabled={isSendingProof}
            className="btn-cta-shimmer inline-flex w-full items-center justify-center gap-1 rounded bg-emerald-600 px-2 py-0.5 text-[10.5px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-60 cursor-pointer"
          >
            <CheckCircle2 className="h-3 w-3" />
            {isSendingProof ? 'Posting Proof...' : 'Post Proof Card'}
          </button>
        </div>

        {/* Column 3: Pro VIP Desk Announcements */}
        <div className="flex flex-col justify-between gap-2.5 rounded-md border border-slate-800 bg-[#0B1220] p-3 lg:col-span-4">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-blue-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                Pro VIP Desk Composer
              </span>
              <button
                type="button"
                onClick={() => setDeskIncludeButton((v) => !v)}
                className={`rounded border px-1.5 py-0.5 text-[10px] cursor-pointer ${
                  deskIncludeButton
                    ? 'border-blue-500/40 bg-blue-500/15 text-blue-200'
                    : 'border-slate-700 bg-slate-900 text-slate-400'
                }`}
              >
                CTA Button: {deskIncludeButton ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="mb-2 grid grid-cols-2 gap-1.5">
              {VIP_DESK_PRESETS.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => handleSelectPreset(preset.key)}
                  className={`rounded border px-2 py-1 text-[11px] font-medium cursor-pointer truncate ${
                    deskPresetKey === preset.key
                      ? 'border-blue-500 bg-blue-600/20 text-white'
                      : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <textarea
              rows={7}
              maxLength={1200}
              value={deskDraft}
              onChange={(e) => setDeskDraft(e.target.value)}
              aria-label="VIP desk announcement text"
              className="w-full resize-none rounded border border-slate-800 bg-slate-950 p-2 font-mono text-[11px] leading-relaxed text-slate-200 focus:border-blue-500 focus:outline-none"
            />

            {deskIncludeButton && (brokerButton || getDmInlineButton(strategyConfig)) && (
              <div className="mt-1.5 grid grid-cols-1 gap-1 sm:grid-cols-2">
                {brokerButton && (
                  <div className="btn-cta-shimmer flex items-center justify-center gap-1 rounded border border-blue-500/35 bg-blue-600/15 px-1.5 py-0.5 text-[10px] text-blue-200">
                    <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                    <span className="truncate">{brokerButton.text}</span>
                  </div>
                )}
                {getDmInlineButton(strategyConfig) && (
                  <div className="btn-cta-shimmer flex items-center justify-center gap-1 rounded border border-emerald-500/35 bg-emerald-600/15 px-1.5 py-0.5 text-[10px] text-emerald-200">
                    <MessageCircle className="h-2.5 w-2.5 shrink-0" />
                    <span className="truncate">{getDmInlineButton(strategyConfig)!.text}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onSendVipDeskPost(deskDraft, deskIncludeButton)}
            disabled={isSendingDeskPost || !deskDraft.trim()}
            className="btn-cta-shimmer inline-flex w-full items-center justify-center gap-1 rounded bg-blue-600 px-2 py-0.5 text-[10.5px] font-semibold text-white hover:bg-blue-500 disabled:opacity-60 cursor-pointer"
          >
            <Send className="h-3 w-3" />
            {isSendingDeskPost ? 'Posting...' : 'Post VIP Update'}
          </button>
        </div>
      </div>

      {humanStatusNote && (
        <p className="mt-2.5 text-xs text-slate-300" role="status">
          {humanStatusNote}
        </p>
      )}
    </section>
  );
}
