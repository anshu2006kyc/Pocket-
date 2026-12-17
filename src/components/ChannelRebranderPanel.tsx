import { useMemo, useState, type ChangeEvent } from 'react';
import {
  ArrowRight,
  ExternalLink,
  ImagePlus,
  MessageCircle,
  RefreshCw,
  Repeat,
  Send,
  ShieldCheck,
  Sparkles,
  Stamp,
  Trash2,
} from 'lucide-react';
import {
  type ChannelRebrandConfig,
  type ChannelStampLogEntry,
  type StrategyConfig,
  getBrokerInlineButton,
  getDmInlineButton,
  rebrandChannelMessage,
} from '../lib/tradingEngine';
import type { CloudRebrandLog } from '../lib/firebase';

interface ChannelRebranderPanelProps {
  rebrandConfig: ChannelRebrandConfig;
  strategyConfig: StrategyConfig;
  rebrandLogs: CloudRebrandLog[];
  stampLogs: ChannelStampLogEntry[];
  canEditMessages?: boolean | null;
  isPostingRebrand: boolean;
  isSyncingSource: boolean;
  isStampingPost: boolean;
  rebrandStatusNote: string | null;
  onUpdateRebrandConfig: (next: ChannelRebrandConfig) => void;
  onPostRebranded: (
    rawText: string,
    imageBase64: string | null,
    includeTradeButton: boolean
  ) => void;
  onSyncSourceChannel: () => void;
  onStampExistingPost: (messageIdOrUrl: string) => void;
}

const SAMPLE_COMPETITOR_POST = `🔥 VIP SNIPER ALERT — EUR/USD OTC M1 CALL 🟢
Follow @OtherChannelAdmin for more signals!
Code: OTHER99 — Join here: https://t.me/some_other_vip_channel`;

function compressFileToDataUrl(file: File): Promise<string | null> {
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
        resolve(canvas.toDataURL('image/jpeg', 0.85));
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

export function ChannelRebranderPanel({
  rebrandConfig,
  strategyConfig,
  rebrandLogs,
  stampLogs,
  canEditMessages,
  isPostingRebrand,
  isSyncingSource,
  isStampingPost,
  rebrandStatusNote,
  onUpdateRebrandConfig,
  onPostRebranded,
  onSyncSourceChannel,
  onStampExistingPost,
}: ChannelRebranderPanelProps) {
  const [sourceDraft, setSourceDraft] = useState<string>(SAMPLE_COMPETITOR_POST);
  const [postImageDataUrl, setPostImageDataUrl] = useState<string | null>(null);
  const [stampTargetInput, setStampTargetInput] = useState<string>('');
  const autoStampEnabled = rebrandConfig.autoStampChannelPosts !== false;

  const brokerBtn = useMemo(() => getBrokerInlineButton(strategyConfig), [strategyConfig]);
  const dmBtn = useMemo(() => getDmInlineButton(strategyConfig), [strategyConfig]);
  const rebrandPreview = useMemo(
    () => rebrandChannelMessage(sourceDraft, rebrandConfig, strategyConfig),
    [sourceDraft, rebrandConfig, strategyConfig]
  );

  const effectivePreviewImg = postImageDataUrl ?? rebrandConfig.rebrandImageBase64 ?? null;

  const handleUploadPostImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const dataUrl = await compressFileToDataUrl(file);
    if (dataUrl) {
      setPostImageDataUrl(dataUrl);
    }
  };

  const handleUploadDefaultBrandImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const dataUrl = await compressFileToDataUrl(file);
    if (dataUrl) {
      onUpdateRebrandConfig({
        ...rebrandConfig,
        rebrandImageBase64: dataUrl,
      });
    }
  };

  return (
    <section
      className="min-w-0 overflow-hidden rounded-lg border border-slate-800 bg-[#111827] p-4"
      data-testid="channel-rebrander-panel"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <Repeat className="h-4 w-4 text-blue-400" />
            Channel Auto-Button Stamper, Forwarder & Rebrander
          </h2>
          <p className="text-xs text-slate-400">
            Automatically stamps your Pocket Option CTA button onto EVERY post in your channel (text, image, video, or anyone’s post) & rebrands forwarded channel posts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
          <button
            type="button"
            role="switch"
            aria-checked={autoStampEnabled}
            aria-label="Auto-stamp CTA button on all channel posts"
            onClick={() =>
              onUpdateRebrandConfig({
                ...rebrandConfig,
                autoStampChannelPosts: !autoStampEnabled,
              })
            }
            className={`rounded border px-2 py-0.5 font-mono font-medium cursor-pointer whitespace-nowrap ${
              autoStampEnabled
                ? 'border-emerald-500/40 bg-emerald-600/20 text-emerald-300'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
            }`}
          >
            Auto-Stamp ALL: {autoStampEnabled ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={rebrandConfig.autoRelaySourcePosts}
            aria-label="Toggle auto-relay from admin source channels"
            onClick={() =>
              onUpdateRebrandConfig({
                ...rebrandConfig,
                autoRelaySourcePosts: !rebrandConfig.autoRelaySourcePosts,
              })
            }
            className={`rounded border px-2 py-0.5 font-mono font-medium cursor-pointer whitespace-nowrap ${
              rebrandConfig.autoRelaySourcePosts
                ? 'border-blue-500/40 bg-blue-600/20 text-blue-300'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
            }`}
          >
            Auto-Relay: {rebrandConfig.autoRelaySourcePosts ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={onSyncSourceChannel}
            disabled={isSyncingSource}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-medium text-slate-200 hover:border-blue-500 hover:text-white disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`h-3 w-3 ${isSyncingSource ? 'animate-spin' : ''}`} />
            {isSyncingSource ? 'Syncing...' : 'Sync Channel'}
          </button>
        </div>
      </div>

      {/* Auto-Button Stamper & Manual Existing-Post Stamper Bar */}
      <div className="mb-3 rounded-md border border-emerald-500/25 bg-emerald-950/15 p-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
              <Stamp className="h-3.5 w-3.5" />
              Channel Universal Button Stamper (Text / Image / Video / Any Admin)
            </span>
            {canEditMessages === true && (
              <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-200">
                Bot Can Edit Posts: READY
              </span>
            )}
            {canEditMessages === false && (
              <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-200">
                Grant &ldquo;Edit Messages of Others&rdquo; to Bot in Channel Admin
              </span>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!stampTargetInput.trim()) return;
              onStampExistingPost(stampTargetInput.trim());
            }}
            className="flex flex-wrap items-center gap-1.5"
          >
            <input
              type="text"
              value={stampTargetInput}
              onChange={(e) => setStampTargetInput(e.target.value)}
              placeholder="Post ID (e.g. 142) or https://t.me/.../142"
              aria-label="Channel message ID or t.me post link to stamp CTA button"
              className="w-56 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={isStampingPost || !stampTargetInput.trim()}
              className="btn-cta-shimmer inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-0.5 text-[10.5px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Stamp className="h-3 w-3" />
              {isStampingPost ? 'Stamping...' : 'Stamp CTA Button'}
            </button>
          </form>
        </div>
        <p className="mt-1 text-[11px] text-slate-400">
          When enabled, any human admin or third-party post inside your target Telegram channel (photo, screenshot, text, video, or document) automatically gets your Pocket Option CTA button stamped underneath within ~3.5 seconds via Telegram <span className="font-mono text-slate-300">editMessageReplyMarkup</span>.
        </p>
      </div>

      <div className="mb-3 flex items-start gap-2 rounded-md border border-blue-500/25 bg-blue-950/20 px-3 py-2 text-[11px] text-slate-300">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-400" />
        <span>
          <strong className="text-white">How Telegram Forwarding Works:</strong> Telegram Bot API automatically relays posts from any source channel where your bot is added as <strong className="text-slate-100">Admin</strong> (or any post you forward to your bot’s chat). For external channels where your bot is not an admin, paste the post or screenshot below to instantly rebrand & publish with your link and button.
        </span>
      </div>

      {/* Branding Rules Configuration */}
      <div className="mb-3 grid grid-cols-1 gap-2.5 rounded-md border border-slate-800 bg-[#0B1220] p-3 md:grid-cols-4">
        <div>
          <label htmlFor="rebrand-your-handle" className="block text-[11px] text-slate-400">
            Your @Username / Brand Handle
          </label>
          <input
            id="rebrand-your-handle"
            type="text"
            maxLength={64}
            value={rebrandConfig.yourHandle}
            onChange={(e) =>
              onUpdateRebrandConfig({ ...rebrandConfig, yourHandle: e.target.value })
            }
            placeholder="@YourVIPDesk"
            className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-white focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="rebrand-promo-code" className="block text-[11px] text-slate-400">
            Your Promo Code Swap
          </label>
          <input
            id="rebrand-promo-code"
            type="text"
            maxLength={32}
            value={rebrandConfig.yourPromoCode}
            onChange={(e) =>
              onUpdateRebrandConfig({ ...rebrandConfig, yourPromoCode: e.target.value })
            }
            placeholder="50START"
            className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-white focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="rebrand-source-filter" className="block text-[11px] text-slate-400">
            Source Channel Filter (Admin @/ID)
          </label>
          <input
            id="rebrand-source-filter"
            type="text"
            maxLength={300}
            value={rebrandConfig.sourceChannelFilter}
            onChange={(e) =>
              onUpdateRebrandConfig({ ...rebrandConfig, sourceChannelFilter: e.target.value })
            }
            placeholder="@source_vip, -100123456"
            className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-white focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="rebrand-custom-header" className="block text-[11px] text-slate-400">
            Custom Header Prefix
          </label>
          <input
            id="rebrand-custom-header"
            type="text"
            maxLength={120}
            value={rebrandConfig.customHeader}
            onChange={(e) =>
              onUpdateRebrandConfig({ ...rebrandConfig, customHeader: e.target.value })
            }
            placeholder="🔥 VIP DESK UPDATE"
            className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 md:col-span-4 border-t border-slate-800/80 pt-2 text-[11px]">
          <button
            type="button"
            role="switch"
            aria-checked={rebrandConfig.stripOtherMentions}
            onClick={() =>
              onUpdateRebrandConfig({
                ...rebrandConfig,
                stripOtherMentions: !rebrandConfig.stripOtherMentions,
              })
            }
            className={`rounded border px-2 py-0.5 font-medium cursor-pointer ${
              rebrandConfig.stripOtherMentions
                ? 'border-blue-500/40 bg-blue-600/20 text-blue-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            Swap @Usernames: {rebrandConfig.stripOtherMentions ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={rebrandConfig.replaceLinksWithBroker}
            onClick={() =>
              onUpdateRebrandConfig({
                ...rebrandConfig,
                replaceLinksWithBroker: !rebrandConfig.replaceLinksWithBroker,
              })
            }
            className={`rounded border px-2 py-0.5 font-medium cursor-pointer ${
              rebrandConfig.replaceLinksWithBroker
                ? 'border-blue-500/40 bg-blue-600/20 text-blue-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            Swap Links → Your 50START Link: {rebrandConfig.replaceLinksWithBroker ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={rebrandConfig.alwaysAttachTradeButton}
            onClick={() =>
              onUpdateRebrandConfig({
                ...rebrandConfig,
                alwaysAttachTradeButton: !rebrandConfig.alwaysAttachTradeButton,
              })
            }
            className={`rounded border px-2 py-0.5 font-medium cursor-pointer ${
              rebrandConfig.alwaysAttachTradeButton
                ? 'border-emerald-500/40 bg-emerald-600/20 text-emerald-300'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            Bot CTA Button Always ON: {rebrandConfig.alwaysAttachTradeButton ? 'YES' : 'NO'}
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={rebrandConfig.alwaysReplaceWithCustomImage}
            onClick={() =>
              onUpdateRebrandConfig({
                ...rebrandConfig,
                alwaysReplaceWithCustomImage: !rebrandConfig.alwaysReplaceWithCustomImage,
              })
            }
            className={`rounded border px-2 py-0.5 font-medium cursor-pointer ${
              rebrandConfig.alwaysReplaceWithCustomImage
                ? 'border-amber-500/40 bg-amber-600/20 text-amber-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            Force Your Brand Photo: {rebrandConfig.alwaysReplaceWithCustomImage ? 'ON' : 'OFF'}
          </button>

          <label className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-200 hover:border-blue-500 cursor-pointer">
            <ImagePlus className="h-3 w-3 text-blue-400" />
            {rebrandConfig.rebrandImageBase64 ? 'Change Default Photo' : 'Set Default Brand Photo'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => void handleUploadDefaultBrandImage(e)}
              className="sr-only"
            />
          </label>
          {rebrandConfig.rebrandImageBase64 && (
            <button
              type="button"
              onClick={() =>
                onUpdateRebrandConfig({ ...rebrandConfig, rebrandImageBase64: undefined })
              }
              className="inline-flex items-center gap-0.5 rounded border border-rose-500/30 bg-rose-500/10 px-1.5 py-0.5 text-[10px] text-rose-300 hover:bg-rose-500/20 cursor-pointer"
            >
              <Trash2 className="h-2.5 w-2.5" />
              Clear Default
            </button>
          )}
        </div>
      </div>

      {/* 2-Column Source Paste -> Rebranded Output Preview */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="flex flex-col gap-2 rounded-md border border-slate-800 bg-[#0B1220] p-3">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="rebrand-source-textarea" className="font-medium text-slate-200">
              Source Channel Post (Paste Text + Optional Screenshot)
            </label>
            <div className="flex items-center gap-1.5">
              <label className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-200 hover:border-blue-500 cursor-pointer">
                <ImagePlus className="h-3 w-3 text-blue-400" />
                {postImageDataUrl ? 'Change Photo' : 'Attach Photo'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleUploadPostImage(e)}
                  className="sr-only"
                />
              </label>
              {postImageDataUrl && (
                <button
                  type="button"
                  onClick={() => setPostImageDataUrl(null)}
                  className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300 hover:text-white cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <textarea
            id="rebrand-source-textarea"
            rows={5}
            maxLength={3000}
            value={sourceDraft}
            onChange={(e) => setSourceDraft(e.target.value)}
            placeholder="Paste any channel post with @usernames or links to automatically rebrand it..."
            className="w-full resize-none rounded border border-slate-800 bg-slate-950 p-2 font-mono text-[11px] leading-relaxed text-slate-200 focus:border-blue-500 focus:outline-none"
          />

          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>
              Detected & swapped:{' '}
              <strong className="text-slate-200">{rebrandPreview.removedMentionsCount}</strong>{' '}
              @mentions ·{' '}
              <strong className="text-slate-200">{rebrandPreview.replacedLinksCount}</strong> links
            </span>
            <button
              type="button"
              onClick={() => setSourceDraft(SAMPLE_COMPETITOR_POST)}
              className="text-blue-400 hover:text-blue-300 cursor-pointer"
            >
              Load Sample
            </button>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-2 rounded-md border border-slate-800 bg-[#0E1629] p-3">
          <div>
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" />
                Live Rebranded Channel Output
              </span>
              <span className="font-mono text-[10px] text-slate-400">
                {rebrandConfig.yourHandle || 'VIP Desk'}
              </span>
            </div>

            {effectivePreviewImg && (
              <div className="mb-2 overflow-hidden rounded border border-slate-800">
                <img
                  src={effectivePreviewImg}
                  alt="Rebranded channel post photo"
                  className="max-h-32 w-full object-cover"
                />
              </div>
            )}

            <pre
              className="whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-slate-100"
              data-testid="rebrand-output-preview"
            >
              {rebrandPreview.rebrandedText}
            </pre>

            {rebrandConfig.alwaysAttachTradeButton && (brokerBtn || dmBtn) && (
              <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {brokerBtn && (
                  <div className="btn-cta-shimmer inline-flex items-center justify-center gap-1 rounded border border-blue-500/40 bg-blue-600/20 px-2 py-0.5 text-[10.5px] font-medium text-blue-200">
                    <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                    <span className="truncate">{brokerBtn.text}</span>
                  </div>
                )}
                {dmBtn && (
                  <div className="btn-cta-shimmer inline-flex items-center justify-center gap-1 rounded border border-emerald-500/40 bg-emerald-600/15 px-2 py-0.5 text-[10.5px] font-medium text-emerald-200">
                    <MessageCircle className="h-2.5 w-2.5 shrink-0" />
                    <span className="truncate">{dmBtn.text}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-800 pt-2">
            <button
              type="button"
              onClick={() =>
                onPostRebranded(
                  sourceDraft,
                  effectivePreviewImg,
                  rebrandConfig.alwaysAttachTradeButton
                )
              }
              disabled={isPostingRebrand || !sourceDraft.trim()}
              className="btn-cta-shimmer inline-flex items-center gap-1 rounded bg-blue-600 px-2 py-0.5 text-[10.5px] font-semibold text-white hover:bg-blue-500 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Send className="h-3 w-3" />
              <ArrowRight className="h-3 w-3" />
              {isPostingRebrand ? 'Posting...' : 'Rebrand & Post'}
            </button>
          </div>
        </div>
      </div>

      {rebrandStatusNote && (
        <p className="mt-2 text-xs text-slate-300" role="status">
          {rebrandStatusNote}
        </p>
      )}

      {rebrandLogs.length > 0 && (
        <div className="mt-3 border-t border-slate-800 pt-2.5">
          <div className="mb-1.5 text-[11px] font-medium text-slate-400">
            Recent Rebranded / Relayed Posts ({rebrandLogs.length})
          </div>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {rebrandLogs.slice(0, 3).map((item, idx) => (
              <div
                key={`${item.id}-${idx}`}
                className="rounded border border-slate-800 bg-[#0B1220] px-2.5 py-1.5 text-[11px]"
              >
                <div className="flex items-center justify-between text-slate-400">
                  <span className="font-medium text-slate-200 truncate">{item.source}</span>
                  <span className={item.deliveredToTelegram ? 'text-emerald-400' : 'text-amber-400'}>
                    {item.deliveredToTelegram ? 'Live Sent' : 'Sandbox'}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-slate-400">{item.rebrandedText}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {stampLogs.length > 0 && (
        <div className="mt-3 border-t border-slate-800 pt-2.5">
          <div className="mb-1.5 text-[11px] font-medium text-slate-400">
            Recent Channel Auto-Button Stamps ({stampLogs.length})
          </div>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {stampLogs.slice(0, 3).map((st) => (
              <div
                key={st.id}
                className="rounded border border-slate-800 bg-[#0B1220] px-2.5 py-1.5 text-[11px]"
              >
                <div className="flex items-center justify-between font-mono text-[10px] text-slate-400">
                  <span className="text-slate-200">
                    #{st.messageId} · {st.mediaType.toUpperCase()}
                  </span>
                  <span className={st.stamped ? 'text-emerald-400' : 'text-rose-400'}>
                    {st.stamped ? 'CTA Stamped' : 'Failed'}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-slate-400">{st.error || st.preview}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
