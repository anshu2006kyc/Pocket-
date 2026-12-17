import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import 'dotenv/config';
import {
  renderCandlestickChartPng,
  renderSessionProofPng,
} from './src/lib/chartPngRenderer.ts';
import { pocketOptionBrowser } from './src/lib/pocketOptionBrowser.ts';
import {
  doPocketOptionPairsMatch,
  shouldAllowGuestDemoFallback,
} from './src/lib/pocketOptionSessionHelpers.ts';
import {
  renderCustomAnimatedTgsSticker,
  renderCustomBrandedStickerPng,
} from './src/lib/stickerRenderer.ts';
import {
  type Candle,
  type ChannelPostMediaType,
  type ChannelRebrandConfig,
  type ChannelStampLogEntry,
  DEFAULT_DAILY_SCHEDULE,
  DEFAULT_GREETING_IMAGE_FILES,
  DEFAULT_HUMAN_MESSAGING,
  DEFAULT_REBRAND_CONFIG,
  DEFAULT_STICKER_CONFIG,
  DEFAULT_STRATEGY_CONFIG,
  type DailyScheduleConfig,
  type GreetingSlot,
  type HumanMessagingConfig,
  POCKET_ASSETS,
  type StickerArtStyle,
  type StickerConfig,
  type StickerTheme,
  type StickerVariant,
  type StrategyConfig,
  type Timeframe,
  type TradingSignal,
  appendNextCandle,
  buildHumanGreetingMessage,
  buildSessionProofSummary,
  buildSignalFromCandle,
  buildTelegramInlineKeyboard,
  evaluateRiskGuardState,
  findDueGreetingSlot,
  formatTelegramProofMessage,
  formatTelegramResultMessage,
  formatTelegramSignalMessage,
  generateCandles,
  getAssetInfo,
  getChannelPostMediaType,
  getTimeframeSeconds,
  handleBotCommand,
  isWithinDailySchedule,
  parseTelegramMessageId,
  parseTelegramStickerPackName,
  rebrandChannelMessage,
  resolveSignalOutcome,
  sanitizeStickerConfig,
  scanBestOpportunity,
} from './src/lib/tradingEngine.ts';

interface RebrandLogEntry {
  id: string;
  source: string;
  originalText: string;
  rebrandedText: string;
  hadImage: boolean;
  deliveredToTelegram: boolean;
  timestamp: string;
}

interface ServerBotState {
  activeAsset: string;
  activeTimeframe: Timeframe;
  riskResetAfterMs: number;
  config: StrategyConfig;
  dailySchedule: DailyScheduleConfig;
  humanMessaging: HumanMessagingConfig;
  rebrandConfig: ChannelRebrandConfig;
  stickerConfig: StickerConfig;
  signals: TradingSignal[];
  rebrandLogs: RebrandLogEntry[];
  stampLogs: ChannelStampLogEntry[];
  candlesByAsset: Record<string, Candle[]>;
  lastScheduledSignalMs: number;
  lastTelegramOffset: number;
}

const initialCandlesByAsset: Record<string, Candle[]> = {};
const bootNowSec = Math.floor(Date.now() / 1000);
for (const asset of POCKET_ASSETS) {
  initialCandlesByAsset[asset.symbol] = generateCandles(asset.symbol, 'M1', 160, 0, bootNowSec);
}

const state: ServerBotState = {
  activeAsset: POCKET_ASSETS[0].symbol,
  activeTimeframe: 'M1',
  riskResetAfterMs: 0,
  config: { ...DEFAULT_STRATEGY_CONFIG },
  dailySchedule: { ...DEFAULT_DAILY_SCHEDULE },
  humanMessaging: { ...DEFAULT_HUMAN_MESSAGING },
  rebrandConfig: { ...DEFAULT_REBRAND_CONFIG },
  stickerConfig: { ...DEFAULT_STICKER_CONFIG },
  signals: [],
  rebrandLogs: [],
  stampLogs: [],
  candlesByAsset: initialCandlesByAsset,
  lastScheduledSignalMs: 0,
  lastTelegramOffset: 0,
};

let cachedBotId: number | null = null;
let cachedBotUsername: string | null = null;
let cachedTargetChatNumericId: number | null = null;
let lastTelegramError: string | null = null;
let cachedWebhookUrl: string | null = null;
let isSchedulerTickRunning = false;
let lastAutoSignalAt: string | null = null;
let lastAutoResultAt: string | null = null;
let lastSchedulerError: string | null = null;
const dmSubscribers: Record<string, { chatId: number; username: string; lastSeenAt: string }> = {};

function getTelegramEnv() {
  const token = (process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID ?? '').trim();
  return { token, chatId };
}

function decodeImageDataUrl(raw: unknown): { buffer: Buffer; mime: string; ext: string } | null {
  if (typeof raw !== 'string') return null;
  const match = raw.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const format = match[1].toLowerCase();
  const mime = format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';
  const ext = format === 'png' ? 'png' : format === 'webp' ? 'webp' : 'jpg';
  try {
    const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
    if (buffer.length === 0 || buffer.length > 8 * 1024 * 1024) return null;
    return { buffer, mime, ext };
  } catch {
    return null;
  }
}

async function callTelegramJson(
  token: string,
  method: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; result?: unknown; description?: string }> {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return (await res.json()) as { ok: boolean; result?: unknown; description?: string };
}

async function sendTelegramTextMessage(
  chatId: string,
  text: string,
  attachButton = true
): Promise<{ delivered: boolean; messageId?: number; error?: string }> {
  const { token } = getTelegramEnv();
  if (!token || !chatId) {
    return { delivered: false, error: 'Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID' };
  }
  const replyMarkup = attachButton ? buildTelegramInlineKeyboard(state.config) : undefined;
  const data = await callTelegramJson(token, 'sendMessage', {
    chat_id: chatId,
    text,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
  if (!data.ok) {
    lastTelegramError = data.description ?? 'Telegram sendMessage failed';
    return { delivered: false, error: lastTelegramError };
  }
  lastTelegramError = null;
  const result = data.result as { message_id?: number } | undefined;
  return { delivered: true, messageId: result?.message_id };
}

async function sendTelegramPhotoBuffer(
  chatId: string,
  photoBuffer: Buffer,
  mime: string,
  ext: string,
  caption: string,
  attachButton = true
): Promise<{ delivered: boolean; messageId?: number; error?: string }> {
  const { token } = getTelegramEnv();
  if (!token || !chatId) {
    return { delivered: false, error: 'Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID' };
  }

  const form = new FormData();
  form.append('chat_id', chatId);
  form.append('caption', caption.slice(0, 1024));
  const replyMarkup = attachButton ? buildTelegramInlineKeyboard(state.config) : undefined;
  if (replyMarkup) {
    form.append('reply_markup', JSON.stringify(replyMarkup));
  }
  const blob = new Blob([new Uint8Array(photoBuffer)], { type: mime });
  form.append('photo', blob, `pocketpulse.${ext}`);

  const res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
    method: 'POST',
    body: form,
  });
  const data = (await res.json()) as {
    ok: boolean;
    result?: { message_id?: number };
    description?: string;
  };
  if (!data.ok) {
    lastTelegramError = data.description ?? 'Telegram sendPhoto failed';
    return { delivered: false, error: lastTelegramError };
  }
  lastTelegramError = null;
  return { delivered: true, messageId: data.result?.message_id };
}

async function sendTelegramFileIdPhoto(
  chatId: string,
  fileId: string,
  caption: string,
  attachButton = true
): Promise<{ delivered: boolean; messageId?: number; error?: string }> {
  const { token } = getTelegramEnv();
  if (!token || !chatId) {
    return { delivered: false };
  }
  const replyMarkup = attachButton ? buildTelegramInlineKeyboard(state.config) : undefined;
  const data = await callTelegramJson(token, 'sendPhoto', {
    chat_id: chatId,
    photo: fileId,
    caption: caption.slice(0, 1024),
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
  if (!data.ok) {
    lastTelegramError = data.description ?? 'Telegram sendPhoto file_id failed';
    return { delivered: false, error: lastTelegramError };
  }
  const result = data.result as { message_id?: number } | undefined;
  return { delivered: true, messageId: result?.message_id };
}

const stickerPackCache: Record<string, { fileIds: string[]; fetchedAt: number }> = {};

async function resolvePackStickerFileId(
  token: string,
  packUrlOrName: string,
  variantIndex: number
): Promise<string | null> {
  const packName = parseTelegramStickerPackName(packUrlOrName);
  if (!packName) return null;
  const cached = stickerPackCache[packName];
  if (cached && cached.fileIds.length > 0 && Date.now() - cached.fetchedAt < 10 * 60_000) {
    return cached.fileIds[variantIndex % cached.fileIds.length];
  }
  try {
    const res = await callTelegramJson(token, 'getStickerSet', { name: packName });
    if (res.ok && res.result && typeof res.result === 'object') {
      const stickers = (res.result as { stickers?: Array<{ file_id?: string }> }).stickers;
      if (Array.isArray(stickers)) {
        const ids = stickers.map((s) => s.file_id).filter((id): id is string => Boolean(id));
        if (ids.length > 0) {
          stickerPackCache[packName] = { fileIds: ids, fetchedAt: Date.now() };
          return ids[variantIndex % ids.length];
        }
      }
    }
  } catch {
    // Fallback to generated sticker if pack lookup fails
  }
  return null;
}

async function sendTelegramConfiguredSticker(
  chatId: string,
  options: {
    variant?: StickerVariant;
    pairText?: string;
    direction?: 'CALL' | 'PUT';
    forceSend?: boolean;
  } = {}
): Promise<{ delivered: boolean; messageId?: number; modeUsed?: string; error?: string }> {
  const { token } = getTelegramEnv();
  if (!token || !chatId) {
    return { delivered: false, error: 'Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID' };
  }
  const sc = sanitizeStickerConfig(state.stickerConfig);
  if (!sc.enabled && !options.forceSend) {
    return { delivered: false };
  }

  const replyMarkup =
    sc.attachButtonsOnSticker !== false ? buildTelegramInlineKeyboard(state.config) : undefined;
  const variant = options.variant ?? 'signal';
  const variantIdx =
    variant === 'signal' ? 0 : variant === 'direct_win' ? 1 : variant === 'mtg_win' ? 2 : 3;

  // 1. Uploaded custom PNG/WebP sticker
  if (sc.mode === 'uploaded' && sc.customStickerDataUrl) {
    const decoded = decodeImageDataUrl(sc.customStickerDataUrl);
    if (decoded && (decoded.ext === 'png' || decoded.ext === 'webp')) {
      const form = new FormData();
      form.append('chat_id', chatId);
      form.append('emoji', variant === 'direct_win' || variant === 'mtg_win' ? '🏆' : '🚀');
      if (replyMarkup) form.append('reply_markup', JSON.stringify(replyMarkup));
      form.append(
        'sticker',
        new Blob([new Uint8Array(decoded.buffer)], { type: decoded.mime }),
        `trader_onlineluter.${decoded.ext}`
      );
      const res = await fetch(`https://api.telegram.org/bot${token}/sendSticker`, {
        method: 'POST',
        body: form,
      });
      const data = (await res.json()) as {
        ok: boolean;
        result?: { message_id?: number };
        description?: string;
      };
      if (data.ok) {
        return { delivered: true, messageId: data.result?.message_id, modeUsed: 'uploaded' };
      }
      lastTelegramError = data.description ?? 'Telegram sendSticker (uploaded) failed';
    }
  }

  // 2. Existing Telegram sticker file_id
  if (sc.mode === 'file_id' && sc.stickerFileId) {
    const data = await callTelegramJson(token, 'sendSticker', {
      chat_id: chatId,
      sticker: sc.stickerFileId.trim(),
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
    if (data.ok) {
      const r = data.result as { message_id?: number } | undefined;
      return { delivered: true, messageId: r?.message_id, modeUsed: 'file_id' };
    }
    lastTelegramError = data.description ?? 'Telegram sendSticker (file_id) failed';
    return { delivered: false, error: lastTelegramError };
  }

  // 3. Telegram sticker pack URL (t.me/addstickers/...)
  if (sc.mode === 'pack_url' && sc.stickerPackUrl) {
    const packFileId = await resolvePackStickerFileId(token, sc.stickerPackUrl, variantIdx);
    if (packFileId) {
      const data = await callTelegramJson(token, 'sendSticker', {
        chat_id: chatId,
        sticker: packFileId,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      });
      if (data.ok) {
        const r = data.result as { message_id?: number } | undefined;
        return { delivered: true, messageId: r?.message_id, modeUsed: 'pack_url' };
      }
      lastTelegramError = data.description ?? 'Telegram sendSticker (pack) failed';
      return { delivered: false, error: lastTelegramError };
    }
  }

  // 4. Built-in custom @TraderOnlineluter animated (.tgs) or 512x512 PNG sticker
  const stickerOpts = {
    variant,
    theme: sc.theme,
    artStyle: sc.artStyle ?? 'crown_vip',
    brandHandle: sc.brandHandle || state.config.dmUsername || '@TraderOnlineluter',
    badgeTitle: sc.badgeTitle,
    badgeSubtitle: sc.badgeSubtitle,
    pairText: options.pairText,
    direction: options.direction,
  };
  const stickerEmoji = variant === 'direct_win' ? '🏆' : variant === 'mtg_win' ? '🛡' : '🔥';

  if (sc.animated !== false) {
    try {
      const tgsBuffer = renderCustomAnimatedTgsSticker(stickerOpts);
      const tgsForm = new FormData();
      tgsForm.append('chat_id', chatId);
      tgsForm.append('emoji', stickerEmoji);
      if (replyMarkup) {
        tgsForm.append('reply_markup', JSON.stringify(replyMarkup));
      }
      tgsForm.append(
        'sticker',
        new Blob([new Uint8Array(tgsBuffer)], { type: 'application/x-tgsticker' }),
        'trader_onlineluter_vip.tgs'
      );
      const tgsRes = await fetch(`https://api.telegram.org/bot${token}/sendSticker`, {
        method: 'POST',
        body: tgsForm,
      });
      const tgsData = (await tgsRes.json()) as {
        ok: boolean;
        result?: { message_id?: number };
        description?: string;
      };
      if (tgsData.ok) {
        lastTelegramError = null;
        return { delivered: true, messageId: tgsData.result?.message_id, modeUsed: 'animated_tgs' };
      }
    } catch {
      // Fallback gracefully to crisp static 512x512 PNG below
    }
  }

  const stickerPng = renderCustomBrandedStickerPng(stickerOpts);

  const form = new FormData();
  form.append('chat_id', chatId);
  form.append('emoji', stickerEmoji);
  if (replyMarkup) {
    form.append('reply_markup', JSON.stringify(replyMarkup));
  }
  form.append(
    'sticker',
    new Blob([new Uint8Array(stickerPng)], { type: 'image/png' }),
    'trader_onlineluter_vip.png'
  );

  const res = await fetch(`https://api.telegram.org/bot${token}/sendSticker`, {
    method: 'POST',
    body: form,
  });
  const data = (await res.json()) as {
    ok: boolean;
    result?: { message_id?: number };
    description?: string;
  };
  if (!data.ok) {
    lastTelegramError = data.description ?? 'Telegram sendSticker failed';
    return { delivered: false, error: lastTelegramError };
  }
  lastTelegramError = null;
  return { delivered: true, messageId: data.result?.message_id, modeUsed: 'generated_png' };
}

function getGreetingDiskPhoto(slot: GreetingSlot): { buffer: Buffer; mime: string; ext: string } | null {
  const filename = DEFAULT_GREETING_IMAGE_FILES[slot];
  if (!filename) return null;
  const filePath = path.resolve(process.cwd(), 'src', 'assets', 'images', filename);
  if (!fs.existsSync(filePath)) return null;
  return {
    buffer: fs.readFileSync(filePath),
    mime: 'image/jpeg',
    ext: 'jpg',
  };
}

function matchesSourceFilter(
  chat: { id?: number; username?: string; title?: string } | undefined,
  filterStr: string
): boolean {
  const cleaned = filterStr.trim();
  if (!cleaned) return true;
  const tokens = cleaned
    .split(',')
    .map((t) => t.trim().toLowerCase().replace(/^@/, ''))
    .filter(Boolean);
  if (tokens.length === 0) return true;

  const idStr = chat?.id !== undefined ? String(chat.id) : '';
  const usernameLower = (chat?.username ?? '').toLowerCase();
  const titleLower = (chat?.title ?? '').toLowerCase();

  return tokens.some(
    (tok) => tok === idStr || tok === usernameLower || (titleLower && titleLower.includes(tok))
  );
}

function isSameChatTarget(
  chat: { id?: number; username?: string } | undefined,
  targetChatId: string
): boolean {
  if (!chat || !targetChatId) return false;
  const cleanTarget = targetChatId.trim().toLowerCase();
  if (typeof chat.id === 'number') {
    if (String(chat.id) === cleanTarget) return true;
    if (cachedTargetChatNumericId !== null && chat.id === cachedTargetChatNumericId) return true;
  }
  if (chat.username) {
    const cleanUser = `@${chat.username.toLowerCase()}`;
    if (cleanUser === cleanTarget || chat.username.toLowerCase() === cleanTarget) {
      if (typeof chat.id === 'number') cachedTargetChatNumericId = chat.id;
      return true;
    }
  }
  return false;
}

async function stampButtonOnChannelMessage(
  chatId: string | number,
  messageId: number,
  mediaType: ChannelPostMediaType = 'text',
  preview = ''
): Promise<ChannelStampLogEntry> {
  const { token } = getTelegramEnv();
  const replyMarkup = buildTelegramInlineKeyboard(state.config);
  let stamped = false;
  let errorMsg: string | undefined;

  if (!token || !chatId) {
    errorMsg = 'Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID';
  } else if (!replyMarkup) {
    errorMsg = 'Broker CTA join URL is empty or invalid.';
  } else {
    const res = await callTelegramJson(token, 'editMessageReplyMarkup', {
      chat_id: chatId,
      message_id: messageId,
      reply_markup: replyMarkup,
    });
    if (res.ok) {
      stamped = true;
    } else if ((res.description ?? '').toLowerCase().includes('message is not modified')) {
      stamped = true;
    } else {
      errorMsg = res.description ?? 'Could not attach CTA button (grant "Edit Messages of Others" to bot)';
    }
  }

  const entry: ChannelStampLogEntry = {
    id: `stamp-${messageId}-${Date.now()}`,
    messageId,
    mediaType,
    preview: (preview || `${mediaType.toUpperCase()} channel post #${messageId}`).slice(0, 140),
    stamped,
    ...(errorMsg ? { error: errorMsg } : {}),
    timestamp: new Date().toISOString(),
  };
  state.stampLogs = [entry, ...state.stampLogs.filter((s) => s.messageId !== messageId)].slice(0, 30);
  return entry;
}

async function processRelayPost(
  sourceChat: { id?: number; username?: string; title?: string } | undefined,
  rawText: string,
  photoFileId?: string
): Promise<RebrandLogEntry | null> {
  const { chatId: targetChatId } = getTelegramEnv();
  if (!rawText.trim()) return null;

  // Avoid infinite loop if source channel is same as target channel
  if (isSameChatTarget(sourceChat, targetChatId)) {
    return null;
  }

  const { rebrandedText } = rebrandChannelMessage(
    rawText,
    state.rebrandConfig,
    state.config
  );
  const attachBtn = state.rebrandConfig.alwaysAttachTradeButton;
  const customBrandImg = decodeImageDataUrl(state.rebrandConfig.rebrandImageBase64);

  let delivered = false;
  if (targetChatId) {
    if (state.rebrandConfig.alwaysReplaceWithCustomImage && customBrandImg) {
      const r = await sendTelegramPhotoBuffer(
        targetChatId,
        customBrandImg.buffer,
        customBrandImg.mime,
        customBrandImg.ext,
        rebrandedText,
        attachBtn
      );
      delivered = r.delivered;
    } else if (photoFileId) {
      const r = await sendTelegramFileIdPhoto(targetChatId, photoFileId, rebrandedText, attachBtn);
      delivered = r.delivered;
    } else if (customBrandImg) {
      const r = await sendTelegramPhotoBuffer(
        targetChatId,
        customBrandImg.buffer,
        customBrandImg.mime,
        customBrandImg.ext,
        rebrandedText,
        attachBtn
      );
      delivered = r.delivered;
    } else {
      const r = await sendTelegramTextMessage(targetChatId, rebrandedText, attachBtn);
      delivered = r.delivered;
    }
  }

  const logEntry: RebrandLogEntry = {
    id: `rb-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    source: sourceChat?.username
      ? `@${sourceChat.username}`
      : sourceChat?.title || 'Telegram Relay',
    originalText: rawText.slice(0, 500),
    rebrandedText: rebrandedText.slice(0, 1000),
    hadImage: Boolean(photoFileId || customBrandImg),
    deliveredToTelegram: delivered,
    timestamp: new Date().toISOString(),
  };
  state.rebrandLogs = [logEntry, ...state.rebrandLogs].slice(0, 20);
  return logEntry;
}

async function handleIncomingTelegramUpdate(update: Record<string, unknown>) {
  const { chatId: targetChatId } = getTelegramEnv();
  const expectedMarkup = buildTelegramInlineKeyboard(state.config);

  // 1. Channel Posts (Auto-Button Stamper on target channel + Auto-Relay from source channels)
  const channelPost = (update.channel_post ?? update.edited_channel_post) as
    | (Record<string, unknown> & {
        message_id?: number;
        chat?: { id?: number; username?: string; title?: string };
        text?: string;
        caption?: string;
        photo?: Array<{ file_id: string }>;
        reply_markup?: { inline_keyboard?: unknown[] };
      })
    | undefined;

  if (channelPost) {
    if (isSameChatTarget(channelPost.chat, targetChatId)) {
      const markupDiffers =
        Boolean(expectedMarkup) &&
        JSON.stringify(channelPost.reply_markup ?? null) !== JSON.stringify(expectedMarkup);
      if (
        state.rebrandConfig.autoStampChannelPosts !== false &&
        markupDiffers &&
        typeof channelPost.message_id === 'number' &&
        channelPost.chat?.id
      ) {
        const mediaType = getChannelPostMediaType(channelPost);
        const preview = channelPost.text ?? channelPost.caption ?? `${mediaType.toUpperCase()} post`;
        await stampButtonOnChannelMessage(channelPost.chat.id, channelPost.message_id, mediaType, preview);
      }
      return;
    }

    if (
      state.rebrandConfig.autoRelaySourcePosts &&
      matchesSourceFilter(channelPost.chat, state.rebrandConfig.sourceChannelFilter)
    ) {
      const text = channelPost.text ?? channelPost.caption ?? '';
      const photoId = channelPost.photo?.[channelPost.photo.length - 1]?.file_id;
      await processRelayPost(channelPost.chat, text, photoId);
    }
    return;
  }

  // 2. Direct / Group Messages (Auto-Button Stamper in target groups, DM Pairing, Forward Relay, or Commands)
  const message = (update.message ?? update.edited_message) as
    | (Record<string, unknown> & {
        message_id?: number;
        from?: { id?: number; username?: string; is_bot?: boolean };
        chat?: { id?: number; username?: string; title?: string; type?: string };
        text?: string;
        caption?: string;
        photo?: Array<{ file_id: string }>;
        reply_markup?: { inline_keyboard?: unknown[] };
        forward_origin?: { chat?: { id?: number; username?: string; title?: string } };
        forward_from_chat?: { id?: number; username?: string; title?: string };
        new_chat_members?: unknown[];
        left_chat_member?: unknown;
        pinned_message?: unknown;
      })
    | undefined;

  if (!message) return;

  const senderUsername = (message.from?.username ?? message.chat?.username ?? '').trim();
  if (senderUsername && typeof message.chat?.id === 'number') {
    dmSubscribers[senderUsername.toLowerCase()] = {
      chatId: message.chat.id,
      username: senderUsername,
      lastSeenAt: new Date().toISOString(),
    };
  }

  const isTargetGroupMessage = isSameChatTarget(message.chat, targetChatId);
  const isServiceEvent = Boolean(
    message.new_chat_members || message.left_chat_member || message.pinned_message
  );

  if (
    isTargetGroupMessage &&
    !isServiceEvent &&
    message.from?.id !== cachedBotId &&
    state.rebrandConfig.autoStampChannelPosts !== false &&
    expectedMarkup &&
    JSON.stringify(message.reply_markup ?? null) !== JSON.stringify(expectedMarkup) &&
    typeof message.message_id === 'number' &&
    message.chat?.id
  ) {
    const mediaType = getChannelPostMediaType(message);
    const preview = message.text ?? message.caption ?? `${mediaType.toUpperCase()} post`;
    await stampButtonOnChannelMessage(message.chat.id, message.message_id, mediaType, preview);
  }

  const isForwarded = Boolean(message.forward_origin || message.forward_from_chat);
  if (isForwarded && !isTargetGroupMessage && state.rebrandConfig.autoRelaySourcePosts) {
    const fwdChat = message.forward_from_chat ?? message.forward_origin?.chat;
    const text = message.text ?? message.caption ?? '';
    const photoId = message.photo?.[message.photo.length - 1]?.file_id;
    await processRelayPost(fwdChat ?? message.chat, text, photoId);
    return;
  }

  if (
    typeof message.text === 'string' &&
    message.chat?.id &&
    (!isTargetGroupMessage || message.text.trim().startsWith('/'))
  ) {
    const cmdRes = handleBotCommand(message.text, {
      activeAsset: state.activeAsset,
      activeTimeframe: state.activeTimeframe,
      config: state.config,
      recentSignals: state.signals,
    });
    if (cmdRes.updatedAsset) state.activeAsset = cmdRes.updatedAsset;
    if (cmdRes.updatedConfig) state.config = cmdRes.updatedConfig;
    if (cmdRes.generatedSignal) {
      state.signals = [cmdRes.generatedSignal, ...state.signals].slice(0, 50);
    }
    await sendTelegramTextMessage(
      String(message.chat.id || targetChatId),
      cmdRes.reply,
      true
    );
  }
}

async function sendTelegramTextWithRetry(
  chatId: string,
  text: string,
  attachButton = true
): Promise<{ delivered: boolean; messageId?: number; error?: string }> {
  const first = await sendTelegramTextMessage(chatId, text, attachButton);
  if (first.delivered) return first;
  await new Promise((r) => setTimeout(r, 3000));
  return sendTelegramTextMessage(chatId, text, attachButton);
}

function scheduleAutoResultSettlement(sig: TradingSignal, fallbackCandles: Candle[], chatId: string) {
  if (!state.dailySchedule.autoPostResult) return;
  const assetInfo = getAssetInfo(sig.asset);
  const expiryMs = getTimeframeSeconds(sig.timeframe) * 1000;

  const settleSignal = async (attemptMtg: boolean) => {
    try {
      const latestCandles = state.candlesByAsset[sig.asset] ?? fallbackCandles;
      const lastClose = latestCandles[latestCandles.length - 1]?.close ?? sig.entryPrice;
      const directWon =
        sig.direction === 'CALL' ? lastClose > sig.entryPrice : lastClose < sig.entryPrice;

      if (!directWon && state.config.useMartingale && !attemptMtg) {
        if (state.dailySchedule.autoTradeOnPocketOption !== false) {
          const mtgMultiplier = state.config.compounding?.martingaleMultiplier ?? 2.15;
          const mtgStake = Number((state.config.stakeAmount * mtgMultiplier).toFixed(2));
          const allowFallback = shouldAllowGuestDemoFallback(state.dailySchedule);
          await pocketOptionBrowser
            .executeTrade({
              asset: sig.asset,
              direction: sig.direction,
              timeframe: sig.timeframe,
              stakeAmount: mtgStake,
              allowGuestFallback: allowFallback,
              allowLiveAccount: state.dailySchedule.allowRealAccountTrading !== false,
              strictRealOnly:
                state.dailySchedule.allowRealAccountTrading !== false &&
                state.dailySchedule.strictRealAccountOnly !== false,
              isMartingale: true,
            })
            .catch(() => null);
        }
        setTimeout(() => {
          void settleSignal(true);
        }, expiryMs);
        return;
      }

      const resolved = resolveSignalOutcome(
        sig,
        lastClose,
        state.config,
        assetInfo,
        attemptMtg
      );
      state.signals = state.signals.map((item) => (item.id === resolved.id ? resolved : item));
      lastAutoResultAt = new Date().toISOString();

      if (chatId) {
        const resText = formatTelegramResultMessage(resolved, state.config, assetInfo);
        let sent: { delivered: boolean; messageId?: number; error?: string } = { delivered: false };
        if (state.dailySchedule.useLivePocketOptionScreenshot !== false) {
          const allowLive = state.dailySchedule.allowRealAccountTrading !== false;
          const strictRealOnly = allowLive && state.dailySchedule.strictRealAccountOnly !== false;
          const allowFallback = shouldAllowGuestDemoFallback(state.dailySchedule);
          const poResultShot = await pocketOptionBrowser
            .captureLiveScreenshot(
              resolved.asset,
              allowFallback,
              allowLive,
              strictRealOnly
            )
            .catch(() => null);
          if (
            poResultShot?.ok &&
            poResultShot.buffer &&
            (state.dailySchedule.strictMarketMatch === false ||
              (poResultShot.pairVerified !== false &&
                doPocketOptionPairsMatch(resolved.asset, poResultShot.pairText)))
          ) {
            const poBalNote = [
              poResultShot.pairText || resolved.asset,
              poResultShot.balanceText ? `Bal ${poResultShot.balanceText}` : null,
              poResultShot.accountLabel,
            ]
              .filter(Boolean)
              .join(' · ');
            const fullCaption = poBalNote ? `${resText}\n🌐 Pocket Option Live: ${poBalNote}` : resText;
            sent = await sendTelegramPhotoBuffer(
              chatId,
              poResultShot.buffer,
              'image/png',
              'png',
              fullCaption,
              true
            );
          }
        }
        if (!sent.delivered) {
          sent = await sendTelegramTextWithRetry(chatId, resText, true);
        }
        resolved.resultPostedToTelegram = sent.delivered;
        resolved.resultTelegramMessageId = sent.messageId;
        if (
          sent.delivered &&
          state.stickerConfig.enabled &&
          state.stickerConfig.attachOnWinResult &&
          (resolved.outcome === 'WIN' || resolved.outcome === 'MTG_WIN')
        ) {
          await sendTelegramConfiguredSticker(chatId, {
            variant: resolved.outcome === 'MTG_WIN' ? 'mtg_win' : 'direct_win',
            pairText: resolved.asset,
            direction: resolved.direction,
          }).catch(() => null);
        }
        if (!sent.delivered && sent.error) {
          lastSchedulerError = sent.error;
        }
      }
    } catch (err) {
      lastSchedulerError = err instanceof Error ? err.message : 'Auto result settlement error';
    }
  };

  setTimeout(() => {
    void settleSignal(false);
  }, expiryMs);
}

async function executeTradeAndDispatchSignal(params: {
  sig: TradingSignal;
  candles: Candle[];
  cfg: StrategyConfig;
  attachChartScreenshot: boolean;
  useLivePocketOptionScreenshot: boolean;
  executeTradeOnPocketOption: boolean;
  uploadedScreenshot?: { buffer: Buffer; mime: string; ext: string } | null;
}): Promise<{
  signal: TradingSignal;
  delivered: boolean;
  usedPocketOptionSite: boolean;
  tradeResult: Awaited<ReturnType<typeof pocketOptionBrowser.executeTrade>> | null;
  messageId?: number;
  error?: string;
}> {
  const { chatId } = getTelegramEnv();
  const assetInfo = getAssetInfo(params.sig.asset);
  const strictPairMatch = state.dailySchedule.strictMarketMatch !== false;

  let tradeResult: Awaited<ReturnType<typeof pocketOptionBrowser.executeTrade>> | null = null;
  if (params.executeTradeOnPocketOption) {
    const allowFallback = shouldAllowGuestDemoFallback(state.dailySchedule);
    tradeResult = await pocketOptionBrowser
      .executeTrade({
        asset: params.sig.asset,
        direction: params.sig.direction,
        timeframe: params.sig.timeframe,
        stakeAmount: params.cfg.stakeAmount,
        allowGuestFallback: allowFallback,
        allowLiveAccount: state.dailySchedule.allowRealAccountTrading !== false,
        strictRealOnly:
          state.dailySchedule.allowRealAccountTrading !== false &&
          state.dailySchedule.strictRealAccountOnly !== false,
        strictPairMatch,
        isMartingale: false,
      })
      .catch(() => null);
  }

  let effectiveSig: TradingSignal = params.sig;
  if (
    tradeResult?.pairVerified &&
    typeof tradeResult.liveQuote === 'number' &&
    Number.isFinite(tradeResult.liveQuote) &&
    tradeResult.liveQuote > 0
  ) {
    effectiveSig = {
      ...effectiveSig,
      entryPrice: Number(tradeResult.liveQuote.toFixed(assetInfo.decimals)),
    };
  }

  let sentRes: { delivered: boolean; messageId?: number; error?: string } = { delivered: false };
  let usedPocketOptionSite = false;

  const tradeShotMatches =
    Boolean(tradeResult?.buffer) &&
    (!strictPairMatch ||
      (tradeResult?.pairVerified !== false &&
        doPocketOptionPairsMatch(effectiveSig.asset, tradeResult?.pairText)));

  let baseText = formatTelegramSignalMessage(effectiveSig, params.cfg, assetInfo);

  if (chatId) {
    if (params.uploadedScreenshot) {
      sentRes = await sendTelegramPhotoBuffer(
        chatId,
        params.uploadedScreenshot.buffer,
        params.uploadedScreenshot.mime,
        params.uploadedScreenshot.ext,
        baseText,
        true
      );
    } else if (params.useLivePocketOptionScreenshot) {
      if (tradeShotMatches && tradeResult?.buffer) {
        usedPocketOptionSite = true;
        const poDetails = [
          tradeResult.pairText || effectiveSig.asset,
          tradeResult.payoutPct ? `Payout ${tradeResult.payoutPct}` : null,
          tradeResult.balanceText ? `Bal ${tradeResult.balanceText}` : null,
          tradeResult.ok
            ? `PO ${tradeResult.accountType} Auto-Trade ${effectiveSig.direction} $${params.cfg.stakeAmount} PLACED`
            : null,
        ]
          .filter(Boolean)
          .join(' · ');
        const caption = poDetails ? `${baseText}\n🌐 Pocket Option Live: ${poDetails}` : baseText;
        sentRes = await sendTelegramPhotoBuffer(
          chatId,
          tradeResult.buffer,
          'image/png',
          'png',
          caption,
          true
        );
      } else {
        const allowLive = state.dailySchedule.allowRealAccountTrading !== false;
        const strictRealOnly = allowLive && state.dailySchedule.strictRealAccountOnly !== false;
        const poCapture = await pocketOptionBrowser
          .captureLiveScreenshot(
            effectiveSig.asset,
            shouldAllowGuestDemoFallback(state.dailySchedule),
            allowLive,
            strictRealOnly
          )
          .catch(() => null);
        const captureMatches =
          Boolean(poCapture?.ok && poCapture.buffer) &&
          (!strictPairMatch ||
            (poCapture?.pairVerified !== false &&
              doPocketOptionPairsMatch(effectiveSig.asset, poCapture?.pairText)));

        if (captureMatches && poCapture?.buffer) {
          if (
            typeof poCapture.liveQuote === 'number' &&
            Number.isFinite(poCapture.liveQuote) &&
            poCapture.liveQuote > 0
          ) {
            effectiveSig = {
              ...effectiveSig,
              entryPrice: Number(poCapture.liveQuote.toFixed(assetInfo.decimals)),
            };
            baseText = formatTelegramSignalMessage(effectiveSig, params.cfg, assetInfo);
          }
          usedPocketOptionSite = true;
          const poDetails = [
            poCapture.pairText || effectiveSig.asset,
            poCapture.payoutPct ? `Payout ${poCapture.payoutPct}` : null,
            poCapture.balanceText || poCapture.accountLabel,
            poCapture.serverTimeText,
          ]
            .filter(Boolean)
            .join(' · ');
          const caption = poDetails ? `${baseText}\n🌐 Pocket Option Live: ${poDetails}` : baseText;
          sentRes = await sendTelegramPhotoBuffer(
            chatId,
            poCapture.buffer,
            'image/png',
            'png',
            caption,
            true
          );
        } else if (params.attachChartScreenshot) {
          const chartPng = renderCandlestickChartPng(
            params.candles,
            effectiveSig.direction,
            params.cfg.emaFast,
            params.cfg.emaSlow
          );
          sentRes = await sendTelegramPhotoBuffer(chatId, chartPng, 'image/png', 'png', baseText, true);
        } else {
          sentRes = await sendTelegramTextWithRetry(chatId, baseText, true);
        }
      }
    } else if (params.attachChartScreenshot) {
      const chartPng = renderCandlestickChartPng(
        params.candles,
        effectiveSig.direction,
        params.cfg.emaFast,
        params.cfg.emaSlow
      );
      sentRes = await sendTelegramPhotoBuffer(chatId, chartPng, 'image/png', 'png', baseText, true);
    } else {
      sentRes = await sendTelegramTextWithRetry(chatId, baseText, true);
    }
  }

  if (sentRes.delivered && chatId && state.stickerConfig.enabled && state.stickerConfig.attachOnSignal) {
    await sendTelegramConfiguredSticker(chatId, {
      variant: 'signal',
      pairText: effectiveSig.asset,
      direction: effectiveSig.direction,
    }).catch(() => null);
  }

  const enrichedSignal: TradingSignal = {
    ...effectiveSig,
    sentToTelegram: sentRes.delivered,
    telegramMessageId: sentRes.messageId,
    ...(tradeResult
      ? {
          poTradeExecuted: Boolean(tradeResult.ok),
          poTradeNote: tradeResult.note,
          poAccountType: tradeResult.accountType,
        }
      : {}),
  };

  if (sentRes.delivered) {
    lastAutoSignalAt = new Date().toISOString();
    lastSchedulerError = null;
  } else if (sentRes.error) {
    lastSchedulerError = sentRes.error;
  }

  return {
    signal: enrichedSignal,
    delivered: sentRes.delivered,
    usedPocketOptionSite,
    tradeResult,
    messageId: sentRes.messageId,
    error: sentRes.error,
  };
}

async function runBackgroundSchedulerTick() {
  if (isSchedulerTickRunning) return;
  isSchedulerTickRunning = true;

  try {
    const { chatId } = getTelegramEnv();
    const now = new Date();
    const nowMs = now.getTime();

    // Advance server candles slightly so background scheduled signals reflect fresh bars
    for (const item of POCKET_ASSETS) {
      const existing = state.candlesByAsset[item.symbol];
      if (existing) {
        state.candlesByAsset[item.symbol] = appendNextCandle(
          existing,
          item.symbol,
          state.activeTimeframe
        );
      }
    }

    // 1. Check due human greeting slot
    const dueSlot = findDueGreetingSlot(state.humanMessaging, now);
    if (dueSlot && chatId) {
      const text = buildHumanGreetingMessage(
        dueSlot.slot.slot,
        state.humanMessaging,
        state.config.language,
        now
      );
      const customImg = decodeImageDataUrl(dueSlot.slot.customImageBase64);
      const diskImg = getGreetingDiskPhoto(dueSlot.slot.slot);
      const photo = customImg ?? diskImg;
      const attachBtn = state.humanMessaging.includeTradeButton;

      if (state.humanMessaging.attachImages && photo) {
        await sendTelegramPhotoBuffer(
          chatId,
          photo.buffer,
          photo.mime,
          photo.ext,
          text,
          attachBtn
        );
      } else {
        await sendTelegramTextMessage(chatId, text, attachBtn);
      }

      if (state.stickerConfig.enabled && state.stickerConfig.attachOnGreeting) {
        await sendTelegramConfiguredSticker(chatId, {
          variant: 'vip_desk',
          pairText: state.activeAsset,
        }).catch(() => null);
      }

      dueSlot.slot.lastSentDate = dueSlot.dateKey;

      if (dueSlot.slot.slot === 'night' && state.humanMessaging.autoPostProofWithNight) {
        const summary = buildSessionProofSummary(state.signals, state.config, now);
        const proofText = formatTelegramProofMessage(summary, state.config);
        const proofPng = renderSessionProofPng(summary);
        await sendTelegramPhotoBuffer(chatId, proofPng, 'image/png', 'png', proofText, true);
      }
    }

    // 2. Check 24/7 Daily Scheduled Auto-Signal + Auto-Trade
    const todayUtc = now.toISOString().slice(0, 10);
    if (state.dailySchedule.sentTodayDate !== todayUtc) {
      state.dailySchedule.sentTodayDate = todayUtc;
      state.dailySchedule.sentTodayCount = 0;
    }

    if (!isWithinDailySchedule(state.dailySchedule, now)) {
      return;
    }

    const riskStatus = evaluateRiskGuardState(
      state.signals,
      state.config,
      nowMs,
      state.riskResetAfterMs
    );
    if (riskStatus.blocked) {
      lastSchedulerError = riskStatus.message;
      return;
    }

    const minWaitMs = state.dailySchedule.intervalMinutes * 60_000;
    if (nowMs - state.lastScheduledSignalMs < minWaitMs) {
      return;
    }

    let targetAsset = state.activeAsset;
    if (state.dailySchedule.autoScanBestPair) {
      const { best } = scanBestOpportunity(
        state.candlesByAsset,
        state.config,
        state.activeTimeframe
      );
      if (best) {
        targetAsset = best.asset;
        state.activeAsset = best.asset;
      }
    }

    const candles =
      state.candlesByAsset[targetAsset] ??
      generateCandles(targetAsset, state.activeTimeframe, 160);
    const sniperGateEnabled = state.dailySchedule.sniperFilterEnabled !== false;
    const sig = buildSignalFromCandle(
      candles,
      state.config,
      targetAsset,
      state.activeTimeframe,
      !sniperGateEnabled
    );

    if (
      sniperGateEnabled &&
      (sig.confidence < state.config.minConfidence || sig.indicators.marketRegime === 'CHOPPY')
    ) {
      lastSchedulerError = `A+ Sniper Gate: ${targetAsset} choppy/weak setup (${sig.confidence}% < ${state.config.minConfidence}%) — skipped to avoid wrong signal.`;
      return;
    }

    state.lastScheduledSignalMs = nowMs;
    state.dailySchedule.sentTodayCount += 1;

    const dispatchRes = await executeTradeAndDispatchSignal({
      sig,
      candles,
      cfg: state.config,
      attachChartScreenshot: state.dailySchedule.attachChartScreenshot,
      useLivePocketOptionScreenshot: state.dailySchedule.useLivePocketOptionScreenshot !== false,
      executeTradeOnPocketOption: state.dailySchedule.autoTradeOnPocketOption !== false,
    });

    state.signals = [dispatchRes.signal, ...state.signals].slice(0, 50);
    scheduleAutoResultSettlement(dispatchRes.signal, candles, chatId);
  } catch (err) {
    lastSchedulerError = err instanceof Error ? err.message : '24/7 scheduler tick failed';
  } finally {
    isSchedulerTickRunning = false;
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      mode24x7: Boolean(state.dailySchedule.enabled && state.dailySchedule.mode24x7),
      allowRealAccountTrading: state.dailySchedule.allowRealAccountTrading !== false,
      strictRealAccountOnly: state.dailySchedule.strictRealAccountOnly !== false,
      strictMarketMatch: state.dailySchedule.strictMarketMatch !== false,
      sniperFilterEnabled: state.dailySchedule.sniperFilterEnabled !== false,
      autoPostResult: Boolean(state.dailySchedule.autoPostResult),
      lastAutoSignalAt,
      lastAutoResultAt,
      now: new Date().toISOString(),
    });
  });

  app.get(['/api/keepalive', '/api/scheduler/tick'], async (_req, res) => {
    await runBackgroundSchedulerTick().catch(() => undefined);
    res.json({
      ok: true,
      mode24x7: Boolean(state.dailySchedule.enabled && state.dailySchedule.mode24x7),
      autoTradeOnPocketOption: state.dailySchedule.autoTradeOnPocketOption !== false,
      allowRealAccountTrading: state.dailySchedule.allowRealAccountTrading !== false,
      strictRealAccountOnly: state.dailySchedule.strictRealAccountOnly !== false,
      strictMarketMatch: state.dailySchedule.strictMarketMatch !== false,
      sniperFilterEnabled: state.dailySchedule.sniperFilterEnabled !== false,
      autoPostResult: Boolean(state.dailySchedule.autoPostResult),
      poMode: pocketOptionBrowser.getStatus().mode,
      poAccountType: pocketOptionBrowser.getStatus().accountType,
      lastAutoSignalAt,
      lastAutoResultAt,
      lastSchedulerError,
      now: new Date().toISOString(),
    });
  });

  app.get('/api/telegram/status', async (_req, res) => {
    const { token, chatId } = getTelegramEnv();
    let channelTitle: string | null = null;
    let channelType: string | null = null;
    let botStatusInChat: string | null = null;
    let canPostMessages: boolean | null = null;
    let canEditMessages: boolean | null = null;
    let pollingActive = false;

    if (token) {
      try {
        if (!cachedBotUsername || !cachedBotId) {
          const me = await callTelegramJson(token, 'getMe', {});
          if (me.ok) {
            const u = me.result as { id?: number; username?: string } | undefined;
            cachedBotId = u?.id ?? null;
            cachedBotUsername = u?.username ?? null;
            lastTelegramError = null;
          } else {
            lastTelegramError = me.description ?? 'Invalid bot token';
          }
        }

        const wh = await callTelegramJson(token, 'getWebhookInfo', {});
        if (wh.ok) {
          const info = wh.result as { url?: string } | undefined;
          cachedWebhookUrl = (info?.url ?? '').trim();
          pollingActive = !cachedWebhookUrl;
        }

        if (chatId) {
          const chatRes = await callTelegramJson(token, 'getChat', { chat_id: chatId });
          if (chatRes.ok) {
            const c = chatRes.result as { id?: number; title?: string; username?: string; type?: string } | undefined;
            if (typeof c?.id === 'number') {
              cachedTargetChatNumericId = c.id;
            }
            channelTitle = c?.title ?? (c?.username ? `@${c.username}` : null);
            channelType = c?.type ?? null;
          } else {
            lastTelegramError = chatRes.description ?? 'Target TELEGRAM_CHAT_ID not accessible';
          }

          if (cachedBotId) {
            const memRes = await callTelegramJson(token, 'getChatMember', {
              chat_id: chatId,
              user_id: cachedBotId,
            });
            if (memRes.ok) {
              const m = memRes.result as {
                status?: string;
                can_post_messages?: boolean;
                can_edit_messages?: boolean;
              } | undefined;
              botStatusInChat = m?.status ?? null;
              canPostMessages =
                channelType === 'channel'
                  ? m?.status === 'administrator' && m?.can_post_messages !== false
                  : m?.status !== 'left' && m?.status !== 'kicked';
              canEditMessages =
                channelType === 'channel'
                  ? m?.status === 'administrator' && m?.can_edit_messages === true
                  : m?.status === 'administrator' || m?.status === 'creator';
              if (channelType === 'channel' && !canPostMessages) {
                lastTelegramError =
                  'Bot is not an Administrator with "Post Messages" permission in this channel.';
              }
            } else if (!lastTelegramError) {
              lastTelegramError = memRes.description ?? 'Bot is not a member of target chat';
            }
          }
        }
      } catch (err) {
        lastTelegramError = err instanceof Error ? err.message : 'Telegram status check failed';
      }
    }

    const dmHandle = (state.config.dmUsername ?? '@TraderOnlineluter').replace(/^@+/, '').trim();
    const dmReady = Boolean(dmHandle && dmSubscribers[dmHandle.toLowerCase()]);

    res.json({
      configured: Boolean(token),
      hasChatId: Boolean(chatId),
      chatIdPreview: chatId ? `${chatId.slice(0, 4)}***${chatId.slice(-3)}` : null,
      botUsername: cachedBotUsername,
      channelTitle,
      channelType,
      botStatusInChat,
      canPostMessages,
      canEditMessages,
      dmTargetUsername: dmHandle ? `@${dmHandle}` : null,
      dmReady,
      webhookUrl: cachedWebhookUrl || null,
      pollingActive,
      lastError: lastTelegramError,
    });
  });

  app.post('/api/telegram/test', async (_req, res) => {
    const { token, chatId } = getTelegramEnv();
    if (!token || !chatId) {
      res.json({
        ok: false,
        delivered: false,
        note: 'Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID in server environment Secrets.',
      });
      return;
    }

    const msg = [
      '✅ PocketPulse Bot Studio — Live Connection Verified',
      `Pair: ${state.activeAsset} (${state.activeTimeframe})`,
      `UTC Time: ${new Date().toISOString().slice(11, 19)} UTC`,
    ].join('\n');

    const sent = await sendTelegramTextMessage(chatId, msg, true);
    res.json({
      ok: sent.delivered,
      delivered: sent.delivered,
      messageId: sent.messageId,
      error: sent.error,
      note: sent.delivered
        ? `Test message delivered to Telegram channel (${chatId.slice(0, 4)}***${chatId.slice(-3)})!`
        : `Telegram Error: ${sent.error || 'Failed to send message. Ensure bot is Admin with Post Messages permission.'}`,
    });
  });

  app.get('/api/state', (_req, res) => {
    res.json({
      activeAsset: state.activeAsset,
      activeTimeframe: state.activeTimeframe,
      riskResetAfterMs: state.riskResetAfterMs,
      dailySchedule: state.dailySchedule,
      stickerConfig: state.stickerConfig,
      signals: state.signals,
      rebrandLogs: state.rebrandLogs,
      stampLogs: state.stampLogs,
      poStatus: pocketOptionBrowser.getStatus(),
      lastAutoSignalAt,
      lastAutoResultAt,
      lastSchedulerError,
    });
  });

  app.post('/api/config', (req, res) => {
    const body = req.body as Partial<ServerBotState>;
    if (typeof body.activeAsset === 'string') state.activeAsset = body.activeAsset;
    if (body.activeTimeframe === 'M1' || body.activeTimeframe === 'M3' || body.activeTimeframe === 'M5') {
      state.activeTimeframe = body.activeTimeframe;
    }
    if (typeof body.riskResetAfterMs === 'number') state.riskResetAfterMs = body.riskResetAfterMs;
    if (body.config) state.config = body.config;
    if (body.dailySchedule) {
      const sameDay = body.dailySchedule.sentTodayDate === state.dailySchedule.sentTodayDate;
      state.dailySchedule = {
        ...body.dailySchedule,
        sentTodayCount: sameDay
          ? Math.max(body.dailySchedule.sentTodayCount || 0, state.dailySchedule.sentTodayCount || 0)
          : body.dailySchedule.sentTodayCount || 0,
      };
    }
    if (body.humanMessaging) state.humanMessaging = body.humanMessaging;
    if (body.rebrandConfig) state.rebrandConfig = body.rebrandConfig;
    if (body.stickerConfig) {
      state.stickerConfig = sanitizeStickerConfig({
        ...state.stickerConfig,
        ...body.stickerConfig,
      });
    }
    res.json({ ok: true });
  });

  app.post('/api/market/scan', (req, res) => {
    const body = req.body as {
      timeframe?: Timeframe;
      config?: StrategyConfig;
      candlesByAsset?: Record<string, Candle[]>;
    };
    const tf = body.timeframe ?? state.activeTimeframe;
    const cfg = body.config ?? state.config;
    const map = body.candlesByAsset ?? state.candlesByAsset;
    const result = scanBestOpportunity(map, cfg, tf);
    res.json(result);
  });

  app.post('/api/telegram/broadcast', async (req, res) => {
    const body = req.body as {
      signal: TradingSignal;
      config?: StrategyConfig;
      attachScreenshot?: boolean;
      useLivePocketOptionScreenshot?: boolean;
      executeTradeOnPocketOption?: boolean;
      screenshotDataUrl?: string | null;
    };
    const cfg = body.config ?? state.config;
    state.config = cfg;
    const sig = body.signal;
    const candles =
      state.candlesByAsset[sig.asset] ?? generateCandles(sig.asset, sig.timeframe, 120);
    const uploaded = decodeImageDataUrl(body.screenshotDataUrl);

    const dispatchRes = await executeTradeAndDispatchSignal({
      sig,
      candles,
      cfg,
      attachChartScreenshot: Boolean(body.attachScreenshot),
      useLivePocketOptionScreenshot:
        body.useLivePocketOptionScreenshot ?? state.dailySchedule.useLivePocketOptionScreenshot !== false,
      executeTradeOnPocketOption:
        body.executeTradeOnPocketOption ?? state.dailySchedule.autoTradeOnPocketOption !== false,
      uploadedScreenshot: uploaded,
    });

    const updated = dispatchRes.signal;
    state.signals = [updated, ...state.signals.filter((s) => s.id !== updated.id)].slice(0, 50);

    const tradeTag = dispatchRes.tradeResult?.ok
      ? ` + PO Trade ${updated.direction} ($${cfg.stakeAmount}) PLACED`
      : dispatchRes.tradeResult?.note
      ? ` (${dispatchRes.tradeResult.note})`
      : '';

    res.json({
      ok: true,
      delivered: dispatchRes.delivered,
      usedPocketOptionSite: dispatchRes.usedPocketOptionSite,
      poTradeExecuted: Boolean(dispatchRes.tradeResult?.ok),
      trade: dispatchRes.tradeResult?.trade ?? null,
      poStatus: pocketOptionBrowser.getStatus(),
      messageId: dispatchRes.messageId,
      signal: updated,
      note: dispatchRes.delivered
        ? dispatchRes.usedPocketOptionSite
          ? `Sent ${sig.asset} ${sig.direction} with live Pocket Option screen${tradeTag}.`
          : `Sent ${sig.asset} ${sig.direction} to Telegram with compact CTA buttons${tradeTag}.`
        : dispatchRes.tradeResult?.ok
        ? `PO Trade ${sig.direction} PLACED on ${sig.asset} (Telegram Sandbox mode: add Telegram secrets to post live).`
        : dispatchRes.error ||
          'Sandbox Mode: Signal logged locally & Cloud DB (add Telegram secrets for live channel broadcast).',
    });
  });

  app.post('/api/scheduler/trigger-now', async (_req, res) => {
    const { chatId } = getTelegramEnv();
    const now = new Date();
    const nowMs = now.getTime();
    let targetAsset = state.activeAsset;
    if (state.dailySchedule.autoScanBestPair) {
      const { best } = scanBestOpportunity(
        state.candlesByAsset,
        state.config,
        state.activeTimeframe
      );
      if (best) {
        targetAsset = best.asset;
        state.activeAsset = best.asset;
      }
    }

    const candles =
      state.candlesByAsset[targetAsset] ??
      generateCandles(targetAsset, state.activeTimeframe, 160);
    const sig = buildSignalFromCandle(candles, state.config, targetAsset, state.activeTimeframe, true);
    state.lastScheduledSignalMs = nowMs;
    state.dailySchedule.sentTodayCount += 1;

    const dispatchRes = await executeTradeAndDispatchSignal({
      sig,
      candles,
      cfg: state.config,
      attachChartScreenshot: state.dailySchedule.attachChartScreenshot,
      useLivePocketOptionScreenshot: state.dailySchedule.useLivePocketOptionScreenshot !== false,
      executeTradeOnPocketOption: state.dailySchedule.autoTradeOnPocketOption !== false,
    });

    state.signals = [dispatchRes.signal, ...state.signals].slice(0, 50);
    scheduleAutoResultSettlement(dispatchRes.signal, candles, chatId);

    const status = pocketOptionBrowser.getStatus();
    res.json({
      ok: Boolean(dispatchRes.tradeResult?.ok || dispatchRes.delivered),
      signal: dispatchRes.signal,
      trade: dispatchRes.tradeResult?.trade ?? null,
      delivered: dispatchRes.delivered,
      poStatus: status,
      note: dispatchRes.tradeResult?.ok
        ? `${dispatchRes.tradeResult.note}${dispatchRes.delivered ? ' · Posted to Telegram!' : ' · Signal logged'}`
        : dispatchRes.tradeResult?.note ||
          (dispatchRes.delivered
            ? `Triggered ${dispatchRes.signal.asset} ${dispatchRes.signal.direction} & posted to Telegram.`
            : 'Triggered signal cycle locally.'),
    });
  });

  app.post('/api/telegram/result', async (req, res) => {
    const body = req.body as { signal: TradingSignal; config?: StrategyConfig };
    const cfg = body.config ?? state.config;
    const sig = body.signal;
    const asset = getAssetInfo(sig.asset);
    const text = formatTelegramResultMessage(sig, cfg, asset);
    const { token, chatId } = getTelegramEnv();

    let sent: { delivered: boolean; messageId?: number; error?: string } = {
      delivered: false,
      error: undefined,
    };
    if (token && chatId) {
      if (state.dailySchedule.useLivePocketOptionScreenshot !== false) {
        const allowLive = state.dailySchedule.allowRealAccountTrading !== false;
        const strictRealOnly = allowLive && state.dailySchedule.strictRealAccountOnly !== false;
        const allowFallback = shouldAllowGuestDemoFallback(state.dailySchedule);
        const poShot = await pocketOptionBrowser
          .captureLiveScreenshot(
            sig.asset,
            allowFallback,
            allowLive,
            strictRealOnly
          )
          .catch(() => null);
        if (
          poShot?.ok &&
          poShot.buffer &&
          (state.dailySchedule.strictMarketMatch === false ||
            (poShot.pairVerified !== false &&
              doPocketOptionPairsMatch(sig.asset, poShot.pairText)))
        ) {
          const poLine = [
            poShot.pairText || sig.asset,
            poShot.balanceText ? `Bal ${poShot.balanceText}` : null,
            poShot.accountLabel,
          ]
            .filter(Boolean)
            .join(' · ');
          const caption = poLine ? `${text}\n🌐 Pocket Option Live: ${poLine}` : text;
          sent = await sendTelegramPhotoBuffer(chatId, poShot.buffer, 'image/png', 'png', caption, true);
        }
      }
      if (!sent.delivered) {
        sent = await sendTelegramTextMessage(chatId, text, true);
      }
    }
    if (
      sent.delivered &&
      chatId &&
      state.stickerConfig.enabled &&
      state.stickerConfig.attachOnWinResult &&
      (sig.outcome === 'WIN' || sig.outcome === 'MTG_WIN')
    ) {
      await sendTelegramConfiguredSticker(chatId, {
        variant: sig.outcome === 'MTG_WIN' ? 'mtg_win' : 'direct_win',
        pairText: sig.asset,
        direction: sig.direction,
      }).catch(() => null);
    }
    state.signals = state.signals.map((s) =>
      s.id === sig.id
        ? { ...sig, resultPostedToTelegram: sent.delivered, resultTelegramMessageId: sent.messageId }
        : s
    );
    res.json({
      ok: true,
      delivered: sent.delivered,
      messageId: sent.messageId,
      error: sent.error,
      note: sent.delivered
        ? `Result (${sig.outcome}) posted to Telegram.`
        : token && chatId
        ? `Telegram Error: ${sent.error || 'Could not post result'}`
        : 'Sandbox Mode: Result saved locally.',
    });
  });

  app.post('/api/telegram/greeting', async (req, res) => {
    const body = req.body as {
      slot: GreetingSlot;
      humanMessaging?: HumanMessagingConfig;
      config?: StrategyConfig;
      customImageBase64?: string;
    };
    const cfg = body.config ?? state.config;
    const hm = body.humanMessaging ?? state.humanMessaging;
    const text = buildHumanGreetingMessage(body.slot, hm, cfg.language);
    const { token, chatId } = getTelegramEnv();

    let sendRes: { delivered: boolean; messageId?: number; error?: string } = { delivered: false };
    if (token && chatId) {
      const customImg = decodeImageDataUrl(body.customImageBase64);
      const diskImg = getGreetingDiskPhoto(body.slot);
      const photo = customImg ?? diskImg;
      if (hm.attachImages && photo) {
        sendRes = await sendTelegramPhotoBuffer(
          chatId,
          photo.buffer,
          photo.mime,
          photo.ext,
          text,
          hm.includeTradeButton
        );
      } else {
        sendRes = await sendTelegramTextMessage(chatId, text, hm.includeTradeButton);
      }
      if (sendRes.delivered && state.stickerConfig.enabled && state.stickerConfig.attachOnGreeting) {
        await sendTelegramConfiguredSticker(chatId, {
          variant: 'vip_desk',
          pairText: state.activeAsset,
        }).catch(() => null);
      }
    }

    res.json({
      ok: true,
      delivered: sendRes.delivered,
      error: sendRes.error,
      note: sendRes.delivered
        ? `Posted ${body.slot} greeting with photo & CTA button to Telegram.`
        : token && chatId
        ? `Telegram Error: ${sendRes.error || 'Bot could not send greeting. Check channel admin rights.'}`
        : `Previewed ${body.slot} greeting in Sandbox Mode (set TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID for live delivery).`,
    });
  });

  app.post('/api/telegram/proof', async (req, res) => {
    const body = req.body as {
      signals?: TradingSignal[];
      config?: StrategyConfig;
      proofImageDataUrl?: string | null;
    };
    const cfg = body.config ?? state.config;
    const sigList = body.signals ?? state.signals;
    const summary = buildSessionProofSummary(sigList, cfg);
    const text = formatTelegramProofMessage(summary, cfg);
    const { token, chatId } = getTelegramEnv();

    let sendRes: { delivered: boolean; messageId?: number; error?: string } = { delivered: false };
    if (token && chatId) {
      const customProof = decodeImageDataUrl(body.proofImageDataUrl);
      if (customProof) {
        sendRes = await sendTelegramPhotoBuffer(
          chatId,
          customProof.buffer,
          customProof.mime,
          customProof.ext,
          text,
          true
        );
      } else {
        const png = renderSessionProofPng(summary);
        sendRes = await sendTelegramPhotoBuffer(chatId, png, 'image/png', 'png', text, true);
      }
    }

    res.json({
      ok: true,
      delivered: sendRes.delivered,
      error: sendRes.error,
      note: sendRes.delivered
        ? 'Session Proof Card posted live to Telegram with CTA button.'
        : token && chatId
        ? `Telegram Error: ${sendRes.error || 'Bot could not send Session Proof Card.'}`
        : 'Session Proof Card generated in Sandbox Mode.',
    });
  });

  app.post('/api/telegram/desk-post', async (req, res) => {
    const body = req.body as {
      text: string;
      includeTradeButton?: boolean;
      config?: StrategyConfig;
    };
    if (body.config) state.config = body.config;
    const { token, chatId } = getTelegramEnv();
    const sent =
      token && chatId
        ? await sendTelegramTextMessage(chatId, body.text, body.includeTradeButton !== false)
        : { delivered: false, error: undefined };

    res.json({
      ok: true,
      delivered: sent.delivered,
      error: sent.error,
      note: sent.delivered
        ? 'VIP Desk announcement posted to Telegram.'
        : token && chatId
        ? `Telegram Error: ${sent.error || 'Bot could not send VIP Desk post.'}`
        : 'VIP Desk announcement logged in Sandbox Mode.',
    });
  });

  app.post('/api/telegram/rebrand-post', async (req, res) => {
    const body = req.body as {
      rawText: string;
      imageBase64?: string | null;
      includeTradeButton?: boolean;
      rebrandConfig?: ChannelRebrandConfig;
      config?: StrategyConfig;
    };
    const cfg = body.config ?? state.config;
    const rb = body.rebrandConfig ?? state.rebrandConfig;
    state.config = cfg;
    state.rebrandConfig = rb;

    const { rebrandedText } = rebrandChannelMessage(body.rawText ?? '', rb, cfg);
    const { token, chatId } = getTelegramEnv();
    const attachBtn = body.includeTradeButton !== false && rb.alwaysAttachTradeButton;
    const uploadedImg =
      decodeImageDataUrl(body.imageBase64) ?? decodeImageDataUrl(rb.rebrandImageBase64);

    let sendRes: { delivered: boolean; messageId?: number; error?: string } = { delivered: false };
    if (token && chatId) {
      if (uploadedImg) {
        sendRes = await sendTelegramPhotoBuffer(
          chatId,
          uploadedImg.buffer,
          uploadedImg.mime,
          uploadedImg.ext,
          rebrandedText,
          attachBtn
        );
      } else {
        sendRes = await sendTelegramTextMessage(chatId, rebrandedText, attachBtn);
      }
    }

    const logItem: RebrandLogEntry = {
      id: `rb-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      source: 'Manual Studio Rebrand',
      originalText: String(body.rawText ?? '').slice(0, 500),
      rebrandedText: rebrandedText.slice(0, 1000),
      hadImage: Boolean(uploadedImg),
      deliveredToTelegram: sendRes.delivered,
      timestamp: new Date().toISOString(),
    };
    state.rebrandLogs = [logItem, ...state.rebrandLogs].slice(0, 20);

    res.json({
      ok: true,
      delivered: sendRes.delivered,
      error: sendRes.error,
      logItem,
      note: sendRes.delivered
        ? 'Rebranded post published to your Telegram channel with CTA button.'
        : token && chatId
        ? `Telegram Error: ${sendRes.error || 'Bot could not send rebranded post.'}`
        : 'Rebranded post preview saved (add TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID for live channel delivery).',
    });
  });

  app.post('/api/telegram/poll-source-relay', async (req, res) => {
    const body = req.body as {
      rebrandConfig?: ChannelRebrandConfig;
      config?: StrategyConfig;
    };
    if (body.rebrandConfig) state.rebrandConfig = body.rebrandConfig;
    if (body.config) state.config = body.config;

    const { token, chatId: targetChatId } = getTelegramEnv();
    if (!token) {
      res.json({
        ok: true,
        relayedLogs: [],
        stampLogs: state.stampLogs,
        note: 'Set TELEGRAM_BOT_TOKEN & add bot as Admin in your source channel to auto-pull posts via getUpdates.',
      });
      return;
    }

    try {
      const updatesRes = await callTelegramJson(token, 'getUpdates', {
        offset: state.lastTelegramOffset,
        allowed_updates: ['message', 'edited_message', 'channel_post', 'edited_channel_post'],
        timeout: 2,
      });
      const updates = Array.isArray(updatesRes.result)
        ? (updatesRes.result as Array<Record<string, unknown>>)
        : [];
      const relayedLogs: RebrandLogEntry[] = [];
      let stampedCount = 0;
      const expectedMarkup = buildTelegramInlineKeyboard(state.config);

      for (const u of updates) {
        if (typeof u.update_id === 'number') {
          state.lastTelegramOffset = Math.max(state.lastTelegramOffset, u.update_id + 1);
        }
        const channelPost = (u.channel_post ?? u.edited_channel_post) as
          | (Record<string, unknown> & {
              message_id?: number;
              chat?: { id?: number; username?: string; title?: string };
              text?: string;
              caption?: string;
              photo?: Array<{ file_id: string }>;
              reply_markup?: { inline_keyboard?: unknown[] };
            })
          | undefined;

        if (channelPost) {
          if (isSameChatTarget(channelPost.chat, targetChatId)) {
            const markupDiffers =
              Boolean(expectedMarkup) &&
              JSON.stringify(channelPost.reply_markup ?? null) !== JSON.stringify(expectedMarkup);
            if (
              state.rebrandConfig.autoStampChannelPosts !== false &&
              markupDiffers &&
              typeof channelPost.message_id === 'number' &&
              channelPost.chat?.id
            ) {
              const mediaType = getChannelPostMediaType(channelPost);
              const preview = channelPost.text ?? channelPost.caption ?? `${mediaType.toUpperCase()} post`;
              const stamped = await stampButtonOnChannelMessage(
                channelPost.chat.id,
                channelPost.message_id,
                mediaType,
                preview
              );
              if (stamped.stamped) stampedCount += 1;
            }
            continue;
          }

          if (matchesSourceFilter(channelPost.chat, state.rebrandConfig.sourceChannelFilter)) {
            const log = await processRelayPost(
              channelPost.chat,
              channelPost.text ?? channelPost.caption ?? '',
              channelPost.photo?.[channelPost.photo.length - 1]?.file_id
            );
            if (log) relayedLogs.push(log);
          }
          continue;
        }

        const msg = (u.message ?? u.edited_message) as
          | (Record<string, unknown> & {
              message_id?: number;
              from?: { id?: number; username?: string };
              chat?: { id?: number; username?: string; title?: string };
              text?: string;
              caption?: string;
              reply_markup?: { inline_keyboard?: unknown[] };
              new_chat_members?: unknown[];
              left_chat_member?: unknown;
              pinned_message?: unknown;
            })
          | undefined;
        if (!msg) continue;

        const isServiceEvent = Boolean(
          msg.new_chat_members || msg.left_chat_member || msg.pinned_message
        );
        if (
          isSameChatTarget(msg.chat, targetChatId) &&
          !isServiceEvent &&
          msg.from?.id !== cachedBotId &&
          state.rebrandConfig.autoStampChannelPosts !== false &&
          expectedMarkup &&
          JSON.stringify(msg.reply_markup ?? null) !== JSON.stringify(expectedMarkup) &&
          typeof msg.message_id === 'number' &&
          msg.chat?.id
        ) {
          const mediaType = getChannelPostMediaType(msg);
          const preview = msg.text ?? msg.caption ?? `${mediaType.toUpperCase()} post`;
          const stamped = await stampButtonOnChannelMessage(
            msg.chat.id,
            msg.message_id,
            mediaType,
            preview
          );
          if (stamped.stamped) stampedCount += 1;
        }
      }

      const parts: string[] = [];
      if (stampedCount > 0) parts.push(`Stamped CTA button on ${stampedCount} channel post(s)`);
      if (relayedLogs.length > 0) parts.push(`Synced & rebranded ${relayedLogs.length} source post(s)`);

      res.json({
        ok: true,
        relayedLogs,
        stampLogs: state.stampLogs,
        note:
          parts.length > 0
            ? `${parts.join(' · ')}.`
            : 'Channel synced: no unstamped or new source posts waiting.',
      });
    } catch (err) {
      res.json({
        ok: false,
        relayedLogs: [],
        stampLogs: state.stampLogs,
        note: err instanceof Error ? err.message : 'Unable to poll source updates',
      });
    }
  });

  app.post('/api/telegram/stamp-post', async (req, res) => {
    const body = req.body as { messageIdOrUrl?: string; config?: StrategyConfig };
    if (body.config) state.config = body.config;
    const parsedId = parseTelegramMessageId(String(body.messageIdOrUrl ?? ''));
    if (!parsedId) {
      res.status(400).json({
        ok: false,
        delivered: false,
        stampLogs: state.stampLogs,
        note: 'Enter a valid Telegram message ID (e.g. 142) or post link (https://t.me/.../142).',
      });
      return;
    }

    const { token, chatId } = getTelegramEnv();
    if (!token || !chatId) {
      res.json({
        ok: false,
        delivered: false,
        stampLogs: state.stampLogs,
        note: 'Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID in server Secrets.',
      });
      return;
    }

    const logEntry = await stampButtonOnChannelMessage(
      chatId,
      parsedId,
      'text',
      `Manual stamp on post #${parsedId}`
    );
    res.json({
      ok: logEntry.stamped,
      delivered: logEntry.stamped,
      logEntry,
      stampLogs: state.stampLogs,
      note: logEntry.stamped
        ? `Attached Pocket Option CTA button to channel post #${parsedId}!`
        : `Could not stamp post #${parsedId}: ${logEntry.error || 'Ensure bot has "Edit Messages of Others" admin right.'}`,
    });
  });

  app.post('/api/telegram/send-dm', async (req, res) => {
    const body = req.body as { username?: string; text?: string; attachButton?: boolean };
    const { token } = getTelegramEnv();
    const rawUser = String(body.username ?? state.config.dmUsername ?? '@TraderOnlineluter').trim();
    const cleanHandle = rawUser.replace(/^https?:\/\/t\.me\//i, '').replace(/^@+/, '').trim();
    const msgText = String(body.text ?? '').trim();

    if (!cleanHandle || !msgText) {
      res.status(400).json({
        ok: false,
        delivered: false,
        note: 'Enter both a target @username and message text.',
      });
      return;
    }

    if (!token) {
      res.json({
        ok: false,
        delivered: false,
        note: `Sandbox Preview: Direct message ready for @${cleanHandle} (set TELEGRAM_BOT_TOKEN for live DM delivery).`,
      });
      return;
    }

    const paired = dmSubscribers[cleanHandle.toLowerCase()];
    const targetChat = paired ? String(paired.chatId) : `@${cleanHandle}`;
    const sent = await sendTelegramTextMessage(targetChat, msgText, body.attachButton !== false);

    res.json({
      ok: sent.delivered,
      delivered: sent.delivered,
      messageId: sent.messageId,
      note: sent.delivered
        ? `Direct message sent to @${cleanHandle}!`
        : `Could not DM @${cleanHandle} via bot yet (${sent.error || 'chat not started'}). Open @${cachedBotUsername || 'TraderOnlineluterBot'} on Telegram as @${cleanHandle} and press /start once to pair instant DMs, or click t.me/${cleanHandle}.`,
    });
  });

  app.get('/api/telegram/sticker-preview', (req, res) => {
    const q = req.query as Record<string, string | undefined>;
    const variantRaw = q.variant;
    const variant: StickerVariant =
      variantRaw === 'direct_win' || variantRaw === 'mtg_win' || variantRaw === 'vip_desk'
        ? variantRaw
        : 'signal';
    const themeRaw = q.theme ?? state.stickerConfig.theme;
    const theme: StickerTheme =
      themeRaw === 'emerald' || themeRaw === 'blue' || themeRaw === 'crimson' ? themeRaw : 'gold';
    const artRaw = q.artStyle ?? state.stickerConfig.artStyle;
    const artStyle: StickerArtStyle =
      artRaw === 'sniper_bull' || artRaw === 'trophy_boom' || artRaw === 'diamond_pro'
        ? artRaw
        : 'crown_vip';
    const direction: 'CALL' | 'PUT' = q.direction === 'PUT' ? 'PUT' : 'CALL';
    const opts = {
      variant,
      theme,
      artStyle,
      brandHandle: q.brandHandle || state.stickerConfig.brandHandle || '@TraderOnlineluter',
      badgeTitle: q.badgeTitle || state.stickerConfig.badgeTitle || 'VIP SNIPER',
      badgeSubtitle: q.badgeSubtitle || state.stickerConfig.badgeSubtitle || '50START REAL',
      pairText: q.pairText || state.activeAsset,
      direction,
    };
    if (q.format === 'tgs') {
      const tgs = renderCustomAnimatedTgsSticker(opts);
      res.setHeader('Content-Type', 'application/x-tgsticker');
      res.setHeader('Content-Disposition', `attachment; filename="sticker_${variant}.tgs"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(tgs);
      return;
    }
    const png = renderCustomBrandedStickerPng(opts);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-store');
    res.send(png);
  });

  app.post('/api/telegram/send-sticker', async (req, res) => {
    const body = req.body as {
      variant?: StickerVariant;
      pairText?: string;
      direction?: 'CALL' | 'PUT';
      stickerConfig?: StickerConfig;
      config?: StrategyConfig;
    };
    if (body.config) state.config = body.config;
    if (body.stickerConfig) {
      state.stickerConfig = sanitizeStickerConfig({
        ...state.stickerConfig,
        ...body.stickerConfig,
      });
    }
    const { token, chatId } = getTelegramEnv();
    if (!token || !chatId) {
      res.json({
        ok: false,
        delivered: false,
        note: 'Custom sticker preview ready! Set TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID to send live to your channel.',
      });
      return;
    }

    const sent = await sendTelegramConfiguredSticker(chatId, {
      variant: body.variant ?? 'signal',
      pairText: body.pairText ?? state.activeAsset,
      direction: body.direction ?? 'CALL',
      forceSend: true,
    });
    res.json({
      ok: sent.delivered,
      delivered: sent.delivered,
      modeUsed: sent.modeUsed,
      messageId: sent.messageId,
      error: sent.error,
      note: sent.delivered
        ? `Custom ${state.stickerConfig.brandHandle} sticker sent to Telegram (${sent.modeUsed || 'generated'})!`
        : `Telegram Sticker Error: ${sent.error || 'Could not deliver sticker.'}`,
    });
  });

  // Pocket Option Real Website Browser & Screenshot Engine Routes
  app.get('/api/pocket-option/status', (_req, res) => {
    res.json(pocketOptionBrowser.getStatus());
  });

  app.post('/api/pocket-option/login', async (req, res) => {
    const body = req.body as {
      email?: string;
      password?: string;
      activeAsset?: string;
      allowLiveAccount?: boolean;
    };
    const email = String(body.email ?? '').trim();
    const password = String(body.password ?? '');
    const allowLive =
      typeof body.allowLiveAccount === 'boolean'
        ? body.allowLiveAccount
        : state.dailySchedule.allowRealAccountTrading !== false;
    const result = await pocketOptionBrowser.loginWithCredentials(
      email,
      password,
      body.activeAsset || state.activeAsset,
      allowLive
    );
    res.json({
      ok: result.ok,
      status: pocketOptionBrowser.getStatus(),
      note: result.note,
    });
  });

  app.post('/api/pocket-option/cookies', async (req, res) => {
    const body = req.body as {
      cookieInput?: string;
      emailHint?: string;
      activeAsset?: string;
      allowLiveAccount?: boolean;
    };
    const allowLive =
      typeof body.allowLiveAccount === 'boolean'
        ? body.allowLiveAccount
        : state.dailySchedule.allowRealAccountTrading !== false;
    const result = await pocketOptionBrowser.connectWithCookieString(
      String(body.cookieInput ?? ''),
      body.emailHint,
      body.activeAsset || state.activeAsset,
      allowLive
    );
    res.json({
      ok: result.ok,
      status: pocketOptionBrowser.getStatus(),
      note: result.note,
    });
  });

  app.post('/api/pocket-option/capture', async (req, res) => {
    const body = req.body as {
      activeAsset?: string;
      allowGuestFallback?: boolean;
      allowLiveAccount?: boolean;
      strictRealOnly?: boolean;
    };
    const allowLive =
      typeof body.allowLiveAccount === 'boolean'
        ? body.allowLiveAccount
        : state.dailySchedule.allowRealAccountTrading !== false;
    const strictRealOnly =
      allowLive &&
      (typeof body.strictRealOnly === 'boolean'
        ? body.strictRealOnly
        : state.dailySchedule.strictRealAccountOnly !== false);
    const allowFallback =
      strictRealOnly
        ? false
        : typeof body.allowGuestFallback === 'boolean'
        ? body.allowGuestFallback
        : shouldAllowGuestDemoFallback({
            allowRealAccountTrading: allowLive,
            strictRealAccountOnly: state.dailySchedule.strictRealAccountOnly !== false,
          });
    const result = await pocketOptionBrowser.captureLiveScreenshot(
      body.activeAsset || state.activeAsset,
      allowFallback,
      allowLive,
      strictRealOnly
    );
    res.json({
      ok: result.ok,
      status: pocketOptionBrowser.getStatus(),
      note: result.note,
    });
  });

  app.post('/api/pocket-option/post-screenshot', async (req, res) => {
    const body = req.body as {
      activeAsset?: string;
      allowGuestFallback?: boolean;
      allowLiveAccount?: boolean;
      strictRealOnly?: boolean;
      strictPairMatch?: boolean;
    };
    const targetAsset = body.activeAsset || state.activeAsset;
    const allowLive =
      typeof body.allowLiveAccount === 'boolean'
        ? body.allowLiveAccount
        : state.dailySchedule.allowRealAccountTrading !== false;
    const strictRealOnly =
      allowLive &&
      (typeof body.strictRealOnly === 'boolean'
        ? body.strictRealOnly
        : state.dailySchedule.strictRealAccountOnly !== false);
    const strictPairMatch =
      typeof body.strictPairMatch === 'boolean'
        ? body.strictPairMatch
        : state.dailySchedule.strictMarketMatch !== false;
    const allowFallback = strictRealOnly
      ? false
      : typeof body.allowGuestFallback === 'boolean'
      ? body.allowGuestFallback
      : shouldAllowGuestDemoFallback({
          allowRealAccountTrading: allowLive,
          strictRealAccountOnly: state.dailySchedule.strictRealAccountOnly !== false,
        });

    const result = await pocketOptionBrowser.captureLiveScreenshot(
      targetAsset,
      allowFallback,
      allowLive,
      strictRealOnly
    );

    if (!result.ok || !result.buffer) {
      res.json({
        ok: false,
        delivered: false,
        status: pocketOptionBrowser.getStatus(),
        note: result.note,
      });
      return;
    }

    if (
      strictPairMatch &&
      (result.pairVerified === false || !doPocketOptionPairsMatch(targetAsset, result.pairText))
    ) {
      res.json({
        ok: false,
        delivered: false,
        status: pocketOptionBrowser.getStatus(),
        note: `Pair Lock Guard: Captured PO screen (${result.pairText || 'Unknown'}) requested pair ${targetAsset} se match nahi karta. Wrong screenshot post block kiya gaya hai.`,
      });
      return;
    }

    const { token, chatId } = getTelegramEnv();
    if (!token || !chatId) {
      res.json({
        ok: true,
        delivered: false,
        status: pocketOptionBrowser.getStatus(),
        note: `Captured ${result.accountType || 'LIVE'} Pocket Option screen (${result.pairText || targetAsset}). Set TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID to post directly to Telegram.`,
      });
      return;
    }

    const dmHandle = (state.config.dmUsername || '@TraderOnlineluter').trim();
    const captionLines = [
      `📸 Pocket Option ${result.accountType || 'LIVE'} Real-Time Terminal`,
      `Pair: ${result.pairText || targetAsset}${result.payoutPct ? ` · Payout ${result.payoutPct}` : ''}`,
      result.balanceText ? `Balance: ${result.balanceText}` : null,
      `Time: ${result.serverTimeText || new Date().toISOString().slice(11, 19) + ' UTC'}`,
      `Desk: ${dmHandle}`,
    ].filter(Boolean);

    const sent = await sendTelegramPhotoBuffer(
      chatId,
      result.buffer,
      'image/png',
      'png',
      captionLines.join('\n'),
      true
    );

    if (sent.delivered && state.stickerConfig.enabled && state.stickerConfig.attachOnSignal) {
      await sendTelegramConfiguredSticker(chatId, {
        variant: 'signal',
        pairText: result.pairText || targetAsset,
        direction: 'CALL',
      }).catch(() => null);
    }

    res.json({
      ok: sent.delivered,
      delivered: sent.delivered,
      messageId: sent.messageId,
      status: pocketOptionBrowser.getStatus(),
      note: sent.delivered
        ? `Posted live Pocket Option ${result.accountType || 'REAL'} screenshot (${result.pairText || targetAsset}) to Telegram!`
        : `Telegram Error: ${sent.error || 'Could not post Pocket Option screenshot.'}`,
    });
  });

  app.post('/api/pocket-option/trade', async (req, res) => {
    const body = req.body as {
      asset?: string;
      direction?: 'CALL' | 'PUT';
      timeframe?: Timeframe;
      stakeAmount?: number;
      allowGuestFallback?: boolean;
      allowLiveAccount?: boolean;
      strictRealOnly?: boolean;
      strictPairMatch?: boolean;
    };
    const direction = body.direction === 'PUT' ? 'PUT' : 'CALL';
    const timeframe: Timeframe =
      body.timeframe === 'M3' || body.timeframe === 'M5' ? body.timeframe : state.activeTimeframe;
    const allowLiveAccount =
      typeof body.allowLiveAccount === 'boolean'
        ? body.allowLiveAccount
        : state.dailySchedule.allowRealAccountTrading !== false;
    const strictRealOnly =
      allowLiveAccount &&
      (typeof body.strictRealOnly === 'boolean'
        ? body.strictRealOnly
        : state.dailySchedule.strictRealAccountOnly !== false);
    const strictPairMatch =
      typeof body.strictPairMatch === 'boolean'
        ? body.strictPairMatch
        : state.dailySchedule.strictMarketMatch !== false;
    const allowGuestFallback =
      typeof body.allowGuestFallback === 'boolean'
        ? body.allowGuestFallback
        : shouldAllowGuestDemoFallback({
            allowRealAccountTrading: allowLiveAccount,
            strictRealAccountOnly: strictRealOnly,
          });
    const result = await pocketOptionBrowser.executeTrade({
      asset: body.asset || state.activeAsset,
      direction,
      timeframe,
      stakeAmount: Number(body.stakeAmount) || state.config.stakeAmount,
      allowGuestFallback,
      allowLiveAccount,
      strictRealOnly,
      strictPairMatch,
    });
    res.json({
      ok: result.ok,
      trade: result.trade,
      status: pocketOptionBrowser.getStatus(),
      note: result.note,
    });
  });

  app.post('/api/pocket-option/disconnect', async (_req, res) => {
    await pocketOptionBrowser.disconnect();
    res.json({
      ok: true,
      status: pocketOptionBrowser.getStatus(),
      note: 'Disconnected Pocket Option browser session.',
    });
  });

  app.post('/api/telegram/webhook', async (req, res) => {
    try {
      const update = req.body as Record<string, unknown>;
      if (update && typeof update === 'object') {
        await handleIncomingTelegramUpdate(update);
      }
      res.json({ ok: true });
    } catch {
      res.json({ ok: true });
    }
  });

  app.post('/api/signals/delete', (req, res) => {
    const id = (req.body as { id?: string })?.id;
    if (typeof id === 'string') {
      state.signals = state.signals.filter((s) => s.id !== id);
    }
    res.json({ ok: true });
  });

  app.post('/api/signals/clear', (_req, res) => {
    state.signals = [];
    res.json({ ok: true });
  });

  // Start background 15-second scheduler
  setInterval(() => {
    void runBackgroundSchedulerTick().catch(() => undefined);
  }, 15_000);

  // Eagerly resolve bot identity & target chat numeric ID so the very first update stamps reliably
  void (async () => {
    const { token, chatId } = getTelegramEnv();
    if (!token) return;
    try {
      const me = await callTelegramJson(token, 'getMe', {});
      if (me.ok) {
        const u = me.result as { id?: number; username?: string } | undefined;
        cachedBotId = u?.id ?? null;
        cachedBotUsername = u?.username ?? null;
      }
      if (chatId) {
        const chatRes = await callTelegramJson(token, 'getChat', { chat_id: chatId });
        if (chatRes.ok) {
          const c = chatRes.result as { id?: number } | undefined;
          if (typeof c?.id === 'number') {
            cachedTargetChatNumericId = c.id;
          }
        }
      }
    } catch {
      // Ignore startup resolution failures
    }
  })();

  // Non-overlapping Telegram getUpdates polling loop (active when token exists & no webhook URL is set)
  let isPollingUpdates = false;
  setInterval(() => {
    if (isPollingUpdates) return;
    const { token } = getTelegramEnv();
    if (!token || cachedWebhookUrl) return;
    isPollingUpdates = true;
    void (async () => {
      try {
        if (cachedWebhookUrl === null) {
          const wh = await callTelegramJson(token, 'getWebhookInfo', {});
          if (wh.ok) {
            const info = wh.result as { url?: string } | undefined;
            cachedWebhookUrl = (info?.url ?? '').trim();
            if (cachedWebhookUrl) return;
          }
        }
        const updatesRes = await callTelegramJson(token, 'getUpdates', {
          offset: state.lastTelegramOffset,
          allowed_updates: ['message', 'edited_message', 'channel_post', 'edited_channel_post'],
          timeout: 0,
        });
        if (updatesRes.ok && Array.isArray(updatesRes.result)) {
          for (const u of updatesRes.result as Array<Record<string, unknown>>) {
            if (typeof u.update_id === 'number') {
              state.lastTelegramOffset = Math.max(state.lastTelegramOffset, u.update_id + 1);
            }
            await handleIncomingTelegramUpdate(u);
          }
        }
      } catch {
        // Ignore transient network errors
      } finally {
        isPollingUpdates = false;
      }
    })();
  }, 2000);

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ ok: false, error: 'API route not found' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT ?? 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PocketPulse Bot Studio server listening on port ${PORT}`);
  });
}

void startServer();
