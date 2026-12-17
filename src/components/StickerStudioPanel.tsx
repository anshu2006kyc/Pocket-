import { useState, type ChangeEvent } from 'react';
import { Check, Download, ImagePlus, Send, Sparkles, Sticker, Trash2 } from 'lucide-react';
import {
  DEFAULT_STICKER_CONFIG,
  type StickerArtStyle,
  type StickerConfig,
  type StickerMode,
  type StickerTheme,
  type StickerVariant,
  parseTelegramStickerPackName,
} from '../lib/tradingEngine';

interface StickerStudioPanelProps {
  stickerConfig: StickerConfig;
  activeAsset: string;
  isSendingSticker: boolean;
  stickerStatusNote: string | null;
  onUpdateStickerConfig: (next: StickerConfig) => void;
  onSendStickerNow: (variant: StickerVariant) => void;
}

const THEME_STYLES: Record<
  StickerTheme,
  {
    label: string;
    ring: string;
    bg: string;
    pill: string;
    pillText: string;
    accentText: string;
  }
> = {
  gold: {
    label: 'Gold VIP',
    ring: 'border-amber-400',
    bg: 'from-slate-900 via-stone-900 to-amber-950/60',
    pill: 'bg-amber-500',
    pillText: 'text-slate-950',
    accentText: 'text-amber-300',
  },
  emerald: {
    label: 'Emerald',
    ring: 'border-emerald-400',
    bg: 'from-slate-950 via-emerald-950/70 to-slate-900',
    pill: 'bg-emerald-500',
    pillText: 'text-emerald-950',
    accentText: 'text-emerald-300',
  },
  blue: {
    label: 'Cobalt Blue',
    ring: 'border-blue-400',
    bg: 'from-slate-950 via-blue-950/70 to-slate-900',
    pill: 'bg-blue-600',
    pillText: 'text-white',
    accentText: 'text-blue-300',
  },
  crimson: {
    label: 'Crimson',
    ring: 'border-rose-400',
    bg: 'from-slate-950 via-rose-950/70 to-slate-900',
    pill: 'bg-rose-600',
    pillText: 'text-white',
    accentText: 'text-rose-300',
  },
};

const VARIANT_LABELS: Array<{ id: StickerVariant; label: string; hero: string; dir: 'CALL' | 'PUT' }> = [
  { id: 'signal', label: 'Signal CALL', hero: 'CALL UP!', dir: 'CALL' },
  { id: 'direct_win', label: 'Direct WIN', hero: 'DIRECT WIN', dir: 'CALL' },
  { id: 'mtg_win', label: 'MTG WIN', hero: 'MTG WIN!', dir: 'CALL' },
  { id: 'vip_desk', label: 'VIP Desk', hero: 'VIP DESK', dir: 'CALL' },
];

const ART_STYLE_OPTIONS: Array<{ id: StickerArtStyle; label: string }> = [
  { id: 'crown_vip', label: 'Crown VIP' },
  { id: 'sniper_bull', label: 'Sniper Bull' },
  { id: 'trophy_boom', label: 'Trophy Boom' },
  { id: 'diamond_pro', label: 'Diamond Pro' },
];

async function convertImageFileTo512PngSticker(
  file: File,
  brandHandle: string,
  stampHandle: boolean
): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject());
    reader.onerror = () => reject(new Error('Failed to read sticker file'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Unsupported sticker image format'));
    image.src = dataUrl;
  });

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;

  ctx.clearRect(0, 0, size, size);

  // Rounded die-cut clip so any square photo becomes a clean Telegram sticker
  const pad = 16;
  const inner = size - pad * 2;
  const radius = 84;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(pad, pad, inner, inner, radius);
  ctx.clip();

  const scale = Math.max(inner / img.width, inner / img.height);
  const drawW = img.width * scale;
  const drawH = img.height * scale;
  ctx.drawImage(img, (size - drawW) / 2, (size - drawH) / 2, drawW, drawH);

  if (stampHandle && brandHandle.trim()) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(pad, size - 96, inner, 80);
    ctx.fillStyle = '#F59E0B';
    ctx.font = 'bold 30px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(brandHandle.trim().slice(0, 26), size / 2, size - 56);
  }
  ctx.restore();

  // Crisp white die-cut sticker outline
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.roundRect(pad, pad, inner, inner, radius);
  ctx.stroke();

  return canvas.toDataURL('image/png');
}

export function StickerStudioPanel({
  stickerConfig,
  activeAsset,
  isSendingSticker,
  stickerStatusNote,
  onUpdateStickerConfig,
  onSendStickerNow,
}: StickerStudioPanelProps) {
  const [previewVariant, setPreviewVariant] = useState<StickerVariant>('signal');
  const [stampUploadedHandle, setStampUploadedHandle] = useState(true);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [previewLoadError, setPreviewLoadError] = useState(false);

  const theme = THEME_STYLES[stickerConfig.theme ?? 'gold'];
  const activeArtStyle: StickerArtStyle = stickerConfig.artStyle ?? 'crown_vip';
  const activeVariantInfo =
    VARIANT_LABELS.find((v) => v.id === previewVariant) ?? VARIANT_LABELS[0];
  const parsedPack = parseTelegramStickerPackName(stickerConfig.stickerPackUrl ?? '');

  const handleUploadCustomSticker = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    try {
      const converted = await convertImageFileTo512PngSticker(
        file,
        stickerConfig.brandHandle || '@TraderOnlineluter',
        stampUploadedHandle
      );
      onUpdateStickerConfig({
        ...stickerConfig,
        enabled: true,
        mode: 'uploaded',
        customStickerDataUrl: converted,
      });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to process sticker image');
    }
  };

  const tgsPreviewUrl = `/api/telegram/sticker-preview?format=tgs&variant=${encodeURIComponent(
    previewVariant
  )}&theme=${encodeURIComponent(stickerConfig.theme)}&artStyle=${encodeURIComponent(
    activeArtStyle
  )}&brandHandle=${encodeURIComponent(
    stickerConfig.brandHandle || '@TraderOnlineluter'
  )}&badgeTitle=${encodeURIComponent(
    stickerConfig.badgeTitle || 'VIP SNIPER'
  )}&badgeSubtitle=${encodeURIComponent(
    stickerConfig.badgeSubtitle || '50START REAL'
  )}&pairText=${encodeURIComponent(activeAsset)}`;

  const serverPreviewUrl = `/api/telegram/sticker-preview?variant=${encodeURIComponent(
    previewVariant
  )}&theme=${encodeURIComponent(stickerConfig.theme)}&artStyle=${encodeURIComponent(
    activeArtStyle
  )}&brandHandle=${encodeURIComponent(
    stickerConfig.brandHandle || '@TraderOnlineluter'
  )}&badgeTitle=${encodeURIComponent(
    stickerConfig.badgeTitle || 'VIP SNIPER'
  )}&badgeSubtitle=${encodeURIComponent(
    stickerConfig.badgeSubtitle || '50START REAL'
  )}&pairText=${encodeURIComponent(activeAsset)}`;

  return (
    <section
      className="min-w-0 overflow-hidden rounded-lg border border-amber-500/30 bg-[#111827] p-4"
      data-testid="sticker-studio-panel"
    >
      {/* Header & Global Sticker Switches */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Sticker className="h-4 w-4 text-amber-400" />
            Custom Telegram Sticker Studio ({stickerConfig.brandHandle || '@TraderOnlineluter'})
          </h2>
          <p className="text-[11px] text-slate-400">
            Sends custom 512×512 die-cut PNG stickers, uploaded stickers, or Telegram pack stickers along with signals & WIN results.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
          <button
            type="button"
            role="switch"
            aria-checked={stickerConfig.enabled}
            onClick={() =>
              onUpdateStickerConfig({ ...stickerConfig, enabled: !stickerConfig.enabled })
            }
            className={`rounded border px-2 py-0.5 font-semibold cursor-pointer ${
              stickerConfig.enabled
                ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
            data-testid="toggle-stickers-enabled"
          >
            Stickers: {stickerConfig.enabled ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={stickerConfig.animated !== false}
            onClick={() =>
              onUpdateStickerConfig({
                ...stickerConfig,
                animated: stickerConfig.animated === false,
              })
            }
            className={`btn-cta-shimmer rounded border px-2 py-0.5 font-semibold cursor-pointer ${
              stickerConfig.animated !== false
                ? 'border-fuchsia-500/50 bg-fuchsia-500/20 text-fuchsia-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
            data-testid="toggle-sticker-animated"
          >
            Animated .TGS: {stickerConfig.animated !== false ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={stickerConfig.attachOnSignal}
            onClick={() =>
              onUpdateStickerConfig({
                ...stickerConfig,
                attachOnSignal: !stickerConfig.attachOnSignal,
              })
            }
            className={`rounded border px-2 py-0.5 cursor-pointer ${
              stickerConfig.attachOnSignal
                ? 'border-emerald-500/40 bg-emerald-600/20 text-emerald-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            On Signal: {stickerConfig.attachOnSignal ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={stickerConfig.attachOnWinResult}
            onClick={() =>
              onUpdateStickerConfig({
                ...stickerConfig,
                attachOnWinResult: !stickerConfig.attachOnWinResult,
              })
            }
            className={`rounded border px-2 py-0.5 cursor-pointer ${
              stickerConfig.attachOnWinResult
                ? 'border-emerald-500/40 bg-emerald-600/20 text-emerald-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            On WIN/MTG: {stickerConfig.attachOnWinResult ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={stickerConfig.attachOnGreeting}
            onClick={() =>
              onUpdateStickerConfig({
                ...stickerConfig,
                attachOnGreeting: !stickerConfig.attachOnGreeting,
              })
            }
            className={`rounded border px-2 py-0.5 cursor-pointer ${
              stickerConfig.attachOnGreeting
                ? 'border-blue-500/40 bg-blue-600/20 text-blue-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            On Greeting: {stickerConfig.attachOnGreeting ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={stickerConfig.attachButtonsOnSticker}
            onClick={() =>
              onUpdateStickerConfig({
                ...stickerConfig,
                attachButtonsOnSticker: !stickerConfig.attachButtonsOnSticker,
              })
            }
            className={`rounded border px-2 py-0.5 cursor-pointer ${
              stickerConfig.attachButtonsOnSticker
                ? 'border-blue-500/40 bg-blue-600/20 text-blue-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            CTA on Sticker: {stickerConfig.attachButtonsOnSticker ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      {/* Main Grid: Live Die-Cut Sticker Preview + Custom Configuration */}
      <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Live Sticker Preview & Instant Send */}
        <div className="flex flex-col items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0B1220] p-3 lg:col-span-5">
          <div className="flex w-full flex-wrap items-center justify-between gap-1.5">
            <span className="text-[11px] font-medium text-slate-300">Live Die-Cut Preview</span>
            <div className="flex flex-wrap gap-1">
              {VARIANT_LABELS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setPreviewVariant(v.id)}
                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium cursor-pointer ${
                    previewVariant === v.id
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'bg-slate-900 text-slate-400 hover:text-white'
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>

          {stickerConfig.mode === 'uploaded' && stickerConfig.customStickerDataUrl ? (
            <div className="relative flex h-56 w-56 items-center justify-center rounded-2xl bg-slate-950/60 p-2">
              <img
                src={stickerConfig.customStickerDataUrl}
                alt="Uploaded custom Telegram sticker preview"
                className={`h-52 w-52 rounded-2xl object-contain drop-shadow ${
                  stickerConfig.animated !== false ? 'sticker-card-animated' : ''
                }`}
              />
            </div>
          ) : !previewLoadError ? (
            <div
              className="relative flex flex-col items-center justify-center gap-2 rounded-2xl border border-slate-800/80 bg-[radial-gradient(circle_at_center,_rgba(245,158,11,0.12),_rgba(2,6,23,0.9))] p-3"
              data-testid="live-sticker-card-preview"
            >
              <img
                key={serverPreviewUrl}
                src={serverPreviewUrl}
                alt={`Custom Telegram sticker preview for ${stickerConfig.brandHandle || '@TraderOnlineluter'}`}
                onError={() => setPreviewLoadError(true)}
                onLoad={() => setPreviewLoadError(false)}
                className={`h-52 w-52 object-contain drop-shadow-[0_12px_24px_rgba(0,0,0,0.65)] ${
                  stickerConfig.animated !== false ? 'sticker-card-animated' : ''
                }`}
              />
              <div className="flex flex-wrap items-center justify-center gap-1.5 font-mono text-[9.5px]">
                <span className="rounded border border-amber-500/35 bg-amber-500/15 px-1.5 py-0.5 text-amber-200">
                  {ART_STYLE_OPTIONS.find((a) => a.id === activeArtStyle)?.label || 'Crown VIP'}
                </span>
                <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-slate-300">
                  512×512 PNG
                </span>
                {stickerConfig.animated !== false && (
                  <span className="rounded border border-fuchsia-400/40 bg-fuchsia-500/20 px-1.5 py-0.5 font-bold text-fuchsia-200">
                    60FPS .TGS
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div
              className={`relative flex h-52 w-52 flex-col items-center justify-between rounded-[30px] border-4 bg-gradient-to-b p-3 shadow-xl ring-2 ring-white/95 ${
                stickerConfig.animated !== false ? 'sticker-card-animated' : ''
              } ${theme.ring} ${theme.bg}`}
              data-testid="live-sticker-card-preview"
            >
              <span
                className={`rounded-full border border-white/40 px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide shadow ${theme.pill} ${theme.pillText}`}
              >
                {stickerConfig.badgeTitle || 'VIP SNIPER'}
              </span>
              <div className="text-center">
                <div className={`inline-flex items-center gap-1 font-mono text-lg font-extrabold tracking-tight drop-shadow ${theme.accentText}`}>
                  <span>{activeVariantInfo.hero}</span>
                </div>
                <div className="mt-0.5 text-[10px] text-slate-200">
                  {previewVariant === 'signal' ? activeAsset : stickerConfig.badgeSubtitle || '50START REAL'}
                </div>
              </div>
              <div
                className={`w-full rounded-2xl border border-white/50 px-2 py-1 text-center shadow ${theme.pill} ${theme.pillText}`}
              >
                <div className="truncate font-mono text-[11px] font-extrabold">
                  {stickerConfig.brandHandle || '@TraderOnlineluter'}
                </div>
              </div>
            </div>
          )}

          <div className="flex w-full flex-wrap items-center justify-between gap-1.5 border-t border-slate-800 pt-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <a
                href={serverPreviewUrl}
                download={`sticker_${previewVariant}_${(stickerConfig.brandHandle || 'vip').replace(/[^a-zA-Z0-9]/g, '')}.png`}
                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-200 hover:border-amber-500"
              >
                <Download className="h-3 w-3 text-amber-400" />
                PNG
              </a>
              <a
                href={tgsPreviewUrl}
                download={`sticker_${previewVariant}_${(stickerConfig.brandHandle || 'vip').replace(/[^a-zA-Z0-9]/g, '')}.tgs`}
                className="inline-flex items-center gap-1 rounded border border-fuchsia-500/40 bg-fuchsia-500/15 px-2 py-0.5 text-[10px] font-medium text-fuchsia-200 hover:border-fuchsia-400"
              >
                <Sparkles className="h-3 w-3 text-fuchsia-300" />
                Animated .TGS
              </a>
            </div>

            <button
              type="button"
              onClick={() => onSendStickerNow(previewVariant)}
              disabled={isSendingSticker}
              className="btn-cta-shimmer inline-flex items-center gap-1 rounded bg-amber-500 px-2.5 py-0.5 text-[10.5px] font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-60 cursor-pointer"
              data-testid="send-sticker-now-btn"
            >
              <Send className="h-3 w-3" />
              {isSendingSticker ? 'Sending Sticker...' : 'Send Sticker Now'}
            </button>
          </div>
        </div>

        {/* Right: Mode Selector & Sticker Customization Controls */}
        <div className="space-y-3 rounded-lg border border-slate-800 bg-[#0B1220] p-3 text-xs lg:col-span-7">
          {/* Source Mode Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1">
              {(
                [
                  { id: 'generated', label: 'Branded @TraderOnlineluter' },
                  { id: 'uploaded', label: 'Upload Custom Sticker' },
                  { id: 'pack_url', label: 'Sticker Pack URL' },
                  { id: 'file_id', label: 'Telegram File ID' },
                ] as Array<{ id: StickerMode; label: string }>
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onUpdateStickerConfig({ ...stickerConfig, mode: m.id })}
                  className={`rounded border px-2 py-0.5 text-[10.5px] font-medium cursor-pointer ${
                    stickerConfig.mode === m.id
                      ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                      : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => onUpdateStickerConfig({ ...DEFAULT_STICKER_CONFIG })}
              className="text-[10px] text-slate-400 underline hover:text-white cursor-pointer"
            >
              Reset Defaults
            </button>
          </div>

          {stickerConfig.mode === 'generated' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10.5px] text-slate-400">Sticker Emblem:</span>
                {ART_STYLE_OPTIONS.map((art) => (
                  <button
                    key={art.id}
                    type="button"
                    onClick={() => {
                      setPreviewLoadError(false);
                      onUpdateStickerConfig({ ...stickerConfig, artStyle: art.id });
                    }}
                    data-testid={`sticker-art-${art.id}`}
                    className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10.5px] cursor-pointer ${
                      activeArtStyle === art.id
                        ? 'border-amber-400/60 bg-amber-500/20 font-semibold text-amber-200'
                        : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-white'
                    }`}
                  >
                    {activeArtStyle === art.id && <Check className="h-2.5 w-2.5 text-amber-400" />}
                    {art.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10.5px] text-slate-400">Sticker Theme:</span>
                {(Object.keys(THEME_STYLES) as StickerTheme[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setPreviewLoadError(false);
                      onUpdateStickerConfig({ ...stickerConfig, theme: t });
                    }}
                    className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10.5px] cursor-pointer ${
                      stickerConfig.theme === t
                        ? 'border-white/50 bg-slate-800 font-semibold text-white'
                        : 'border-slate-800 bg-slate-950 text-slate-400'
                    }`}
                  >
                    {stickerConfig.theme === t && <Check className="h-2.5 w-2.5 text-amber-400" />}
                    {THEME_STYLES[t].label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div>
                  <label className="block text-[10px] text-slate-400">
                    Sticker @Username Brand
                  </label>
                  <input
                    type="text"
                    maxLength={48}
                    value={stickerConfig.brandHandle}
                    onChange={(e) =>
                      onUpdateStickerConfig({ ...stickerConfig, brandHandle: e.target.value })
                    }
                    placeholder="@TraderOnlineluter"
                    aria-label="Sticker Brand Handle"
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white"
                  />
                </div>

                <div>
                  <label className="block text-[10px] text-slate-400">Top Ribbon Text</label>
                  <input
                    type="text"
                    maxLength={28}
                    value={stickerConfig.badgeTitle}
                    onChange={(e) =>
                      onUpdateStickerConfig({ ...stickerConfig, badgeTitle: e.target.value })
                    }
                    placeholder="VIP SNIPER"
                    aria-label="Sticker Top Ribbon Text"
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white"
                  />
                </div>

                <div>
                  <label className="block text-[10px] text-slate-400">Bottom Promo Tag</label>
                  <input
                    type="text"
                    maxLength={28}
                    value={stickerConfig.badgeSubtitle}
                    onChange={(e) =>
                      onUpdateStickerConfig({ ...stickerConfig, badgeSubtitle: e.target.value })
                    }
                    placeholder="50START REAL"
                    aria-label="Sticker Subtitle Text"
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white"
                  />
                </div>
              </div>
            </div>
          )}

          {stickerConfig.mode === 'uploaded' && (
            <div className="space-y-2 rounded border border-slate-800 bg-slate-950/60 p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 rounded bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-amber-400 cursor-pointer">
                  <ImagePlus className="h-3.5 w-3.5" />
                  Upload Image / WebP / PNG as Custom Sticker
                  <input
                    type="file"
                    accept="image/png,image/webp,image/jpeg"
                    onChange={(e) => void handleUploadCustomSticker(e)}
                    className="sr-only"
                  />
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={stampUploadedHandle}
                    onClick={() => setStampUploadedHandle((v) => !v)}
                    className={`rounded border px-2 py-0.5 text-[10px] cursor-pointer ${
                      stampUploadedHandle
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                        : 'border-slate-700 bg-slate-900 text-slate-400'
                    }`}
                  >
                    Stamp {stickerConfig.brandHandle || '@TraderOnlineluter'}:{' '}
                    {stampUploadedHandle ? 'YES' : 'NO'}
                  </button>

                  {stickerConfig.customStickerDataUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateStickerConfig({
                          ...stickerConfig,
                          customStickerDataUrl: undefined,
                          mode: 'generated',
                        })
                      }
                      className="rounded border border-rose-500/30 bg-rose-500/10 p-1 text-rose-300 cursor-pointer"
                      aria-label="Remove uploaded custom sticker"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
              <p className="text-[10.5px] text-slate-400">
                Any uploaded PNG/WebP/JPG photo is automatically die-cut into a crisp 512×512 PNG Telegram sticker with optional {stickerConfig.brandHandle || '@TraderOnlineluter'} watermark.
              </p>
              {uploadError && <p className="text-[10.5px] text-rose-400">{uploadError}</p>}
            </div>
          )}

          {stickerConfig.mode === 'pack_url' && (
            <div className="space-y-1.5">
              <label className="block text-[10px] text-slate-400">
                Telegram Sticker Pack Link or Name (e.g. https://t.me/addstickers/YourPack)
              </label>
              <input
                type="text"
                maxLength={180}
                value={stickerConfig.stickerPackUrl ?? ''}
                onChange={(e) =>
                  onUpdateStickerConfig({ ...stickerConfig, stickerPackUrl: e.target.value })
                }
                placeholder="https://t.me/addstickers/TraderOnlineluterPack"
                aria-label="Telegram Sticker Pack Link"
                className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-[11px] text-white"
              />
              <p className="text-[10.5px] text-slate-400">
                {parsedPack
                  ? `Resolved Telegram pack "${parsedPack}" — bot automatically rotates stickers from this pack on signals & WINs.`
                  : 'Create your own custom pack via @Stickers bot on Telegram with @TraderOnlineluter art and paste the t.me/addstickers/... link here.'}
              </p>
            </div>
          )}

          {stickerConfig.mode === 'file_id' && (
            <div className="space-y-1.5">
              <label className="block text-[10px] text-slate-400">
                Telegram Sticker File ID (paste exact sticker file_id)
              </label>
              <input
                type="text"
                maxLength={160}
                value={stickerConfig.stickerFileId ?? ''}
                onChange={(e) =>
                  onUpdateStickerConfig({ ...stickerConfig, stickerFileId: e.target.value })
                }
                placeholder="CAACAgUAAxkBAA..."
                aria-label="Telegram Sticker File ID"
                className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-[11px] text-white"
              />
              <p className="text-[10.5px] text-slate-400">
                Sends this exact Telegram sticker alongside automated signals and WIN alerts.
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2 text-[10.5px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <Sparkles className="h-3 w-3 text-amber-400" />
              Auto-attaches with signals, WIN celebrations, and morning/night greetings.
            </span>
            {stickerStatusNote && (
              <span className="font-medium text-amber-300" role="status">
                {stickerStatusNote}
              </span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
