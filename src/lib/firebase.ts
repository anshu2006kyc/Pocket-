import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  type User,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  DEFAULT_DAILY_SCHEDULE,
  DEFAULT_HUMAN_MESSAGING,
  DEFAULT_REBRAND_CONFIG,
  DEFAULT_STICKER_CONFIG,
  DEFAULT_STRATEGY_CONFIG,
  type ChannelRebrandConfig,
  type DailyScheduleConfig,
  type HumanMessagingConfig,
  type StickerConfig,
  type StrategyConfig,
  type Timeframe,
  type TradingSignal,
  getEffectiveCompoundingConfig,
  getEffectiveRiskConfig,
  sanitizeHttpUrl,
  sanitizeStickerConfig,
} from './tradingEngine';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: Array<{
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration — Firestore client is offline.');
      return false;
    }
    return true;
  }
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

export function subscribeAuthUser(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

export interface CloudWorkspacePayload {
  activeAsset: string;
  activeTimeframe: Timeframe;
  riskResetAfterMs: number;
  config: StrategyConfig;
  dailySchedule: DailyScheduleConfig;
  humanMessaging: HumanMessagingConfig;
  rebrandConfig: ChannelRebrandConfig;
  stickerConfig?: StickerConfig;
}

export interface CloudRebrandLog {
  id: string;
  source: string;
  originalText: string;
  rebrandedText: string;
  hadImage: boolean;
  deliveredToTelegram: boolean;
  timestamp: string;
}

function clampNum(val: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.min(max, Math.max(min, parsed));
}

function sanitizeDocId(raw: string): string {
  const cleaned = String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 128);
  return cleaned || `id-${Date.now()}`;
}

export function buildSanitizedWorkspaceFields(userId: string, state: CloudWorkspacePayload) {
  const cfg = state.config ?? DEFAULT_STRATEGY_CONFIG;
  const risk = getEffectiveRiskConfig(cfg);
  const comp = getEffectiveCompoundingConfig(cfg);
  const rawBrokerUrl = sanitizeHttpUrl(cfg.brokerJoinUrl ?? '') || '';
  const safeBrokerUrl = rawBrokerUrl.length >= 8 && rawBrokerUrl.length <= 500 ? rawBrokerUrl : '';

  const safeId = String(cfg.id ?? '').trim().slice(0, 80) || DEFAULT_STRATEGY_CONFIG.id;
  const safeName = String(cfg.name ?? '').trim().slice(0, 100) || DEFAULT_STRATEGY_CONFIG.name;

  const sanitizedConfig: Record<string, unknown> = {
    id: safeId,
    name: safeName,
    rsiPeriod: Math.round(clampNum(cfg.rsiPeriod, 14, 5, 30)),
    rsiOverbought: Math.round(clampNum(cfg.rsiOverbought, 70, 55, 90)),
    rsiOversold: Math.round(clampNum(cfg.rsiOversold, 30, 10, 45)),
    emaFast: Math.round(clampNum(cfg.emaFast, 9, 3, 25)),
    emaSlow: Math.round(clampNum(cfg.emaSlow, 21, 10, 60)),
    bbPeriod: Math.round(clampNum(cfg.bbPeriod, 20, 10, 40)),
    bbStdDev: Number(clampNum(cfg.bbStdDev, 2, 1, 4).toFixed(2)),
    weights: {
      ema: Number(clampNum(cfg.weights?.ema, 2, 0, 5).toFixed(2)),
      rsi: Number(clampNum(cfg.weights?.rsi, 2, 0, 5).toFixed(2)),
      macd: Number(clampNum(cfg.weights?.macd, 1.5, 0, 5).toFixed(2)),
      bb: Number(clampNum(cfg.weights?.bb, 1.5, 0, 5).toFixed(2)),
      stoch: Number(clampNum(cfg.weights?.stoch, 1, 0, 5).toFixed(2)),
    },
    minConfidence: Math.round(clampNum(cfg.minConfidence, 68, 50, 95)),
    useMartingale: Boolean(cfg.useMartingale),
    stakeAmount: Number(clampNum(cfg.stakeAmount, 25, 1, 10000).toFixed(2)),
    riskManagement: {
      dailyStopLossEnabled: Boolean(risk.dailyStopLossEnabled),
      dailyStopLossAmount: risk.dailyStopLossAmount,
      dailyTakeProfitEnabled: Boolean(risk.dailyTakeProfitEnabled),
      dailyTakeProfitAmount: risk.dailyTakeProfitAmount,
      coolDownEnabled: Boolean(risk.coolDownEnabled),
      maxConsecutiveLosses: risk.maxConsecutiveLosses,
      coolDownMinutes: risk.coolDownMinutes,
    },
    compounding: {
      accountBalance: comp.accountBalance,
      baseRiskPct: comp.baseRiskPct,
      martingaleSteps: comp.martingaleSteps,
      martingaleMultiplier: comp.martingaleMultiplier,
      compoundingSessions: comp.compoundingSessions,
      reinvestProfitPct: comp.reinvestProfitPct,
      winsPerSession: comp.winsPerSession,
    },
    language: cfg.language === 'en' ? 'en' : 'hinglish',
    channelFooter: String(cfg.channelFooter ?? '').slice(0, 120),
    brokerJoinUrl: safeBrokerUrl,
    brokerButtonEnabled: cfg.brokerButtonEnabled !== false,
    brokerButtonText: String(cfg.brokerButtonText ?? '').slice(0, 64),
    dmUsername: String(cfg.dmUsername ?? '@TraderOnlineluter').slice(0, 64),
    dmButtonEnabled: cfg.dmButtonEnabled !== false,
    dmButtonText: String(cfg.dmButtonText ?? '').slice(0, 64),
  };
  if (typeof cfg.trainedAt === 'string' && cfg.trainedAt.trim().length > 0) {
    sanitizedConfig.trainedAt = cfg.trainedAt.trim().slice(0, 64);
  }

  const ds = state.dailySchedule ?? DEFAULT_DAILY_SCHEDULE;
  const rawDate = String(ds.sentTodayDate ?? '').trim();
  const safeSentTodayDate =
    rawDate.length >= 8 && rawDate.length <= 20
      ? rawDate
      : new Date().toISOString().slice(0, 10);
  const rawInterval = ds.intervalMinutes;
  const safeInterval: 1 | 3 | 5 = rawInterval === 3 || rawInterval === 5 ? rawInterval : 1;

  const sanitizedSchedule = {
    enabled: Boolean(ds.enabled),
    mode24x7: ds.mode24x7 !== false,
    startHourUtc: Math.round(clampNum(ds.startHourUtc, 0, 0, 23)),
    endHourUtc: Math.round(clampNum(ds.endHourUtc, 23, 0, 23)),
    maxSignalsPerDay: Math.round(clampNum(ds.maxSignalsPerDay, 480, 1, 2000)),
    attachChartScreenshot: Boolean(ds.attachChartScreenshot),
    useLivePocketOptionScreenshot: ds.useLivePocketOptionScreenshot !== false,
    autoTradeOnPocketOption: ds.autoTradeOnPocketOption !== false,
    allowRealAccountTrading: ds.allowRealAccountTrading !== false,
    strictRealAccountOnly: ds.strictRealAccountOnly !== false,
    strictMarketMatch: ds.strictMarketMatch !== false,
    sniperFilterEnabled: ds.sniperFilterEnabled !== false,
    autoPostResult: Boolean(ds.autoPostResult),
    autoScanBestPair: Boolean(ds.autoScanBestPair),
    intervalMinutes: safeInterval,
    sentTodayCount: Math.round(clampNum(ds.sentTodayCount, 0, 0, 2000)),
    sentTodayDate: safeSentTodayDate,
  };

  const hm = state.humanMessaging ?? DEFAULT_HUMAN_MESSAGING;
  const rawSlots = Array.isArray(hm.slots) && hm.slots.length > 0 ? hm.slots : DEFAULT_HUMAN_MESSAGING.slots;
  const sanitizedSlots = rawSlots
    .slice(0, 4)
    .map((slot) => {
      const safeSlotName =
        slot?.slot === 'morning' ||
        slot?.slot === 'afternoon' ||
        slot?.slot === 'evening' ||
        slot?.slot === 'night'
          ? slot.slot
          : 'morning';
      const safeLabel = String(slot?.label ?? '').trim().slice(0, 32) || 'Greeting';
      const cleanSlot: Record<string, unknown> = {
        slot: safeSlotName,
        label: safeLabel,
        enabled: Boolean(slot?.enabled),
        hourLocal: Math.round(clampNum(slot?.hourLocal, 9, 0, 23)),
      };
      if (typeof slot?.lastSentDate === 'string' && slot.lastSentDate.trim().length > 0) {
        cleanSlot.lastSentDate = slot.lastSentDate.trim().slice(0, 20);
      }
      if (typeof slot?.customMessage === 'string' && slot.customMessage.trim().length > 0) {
        cleanSlot.customMessage = slot.customMessage.trim().slice(0, 600);
      }
      return cleanSlot;
    });

  const sanitizedHuman = {
    enabled: Boolean(hm.enabled),
    timezone: hm.timezone === 'UTC' ? 'UTC' : 'Asia/Kolkata',
    hideBotBranding: Boolean(hm.hideBotBranding),
    includeTradeButton: Boolean(hm.includeTradeButton),
    attachImages: Boolean(hm.attachImages),
    autoPostProofWithNight: Boolean(hm.autoPostProofWithNight),
    slots: sanitizedSlots,
  };

  const rb = state.rebrandConfig ?? DEFAULT_REBRAND_CONFIG;
  const sanitizedRebrand = {
    enabled: Boolean(rb.enabled),
    autoRelaySourcePosts: Boolean(rb.autoRelaySourcePosts),
    autoStampChannelPosts: rb.autoStampChannelPosts !== false,
    sourceChannelFilter: String(rb.sourceChannelFilter ?? '').slice(0, 300),
    yourHandle: String(rb.yourHandle ?? '').slice(0, 64),
    yourPromoCode: String(rb.yourPromoCode ?? '').slice(0, 32),
    stripOtherMentions: Boolean(rb.stripOtherMentions),
    replaceLinksWithBroker: Boolean(rb.replaceLinksWithBroker),
    alwaysAttachTradeButton: Boolean(rb.alwaysAttachTradeButton),
    alwaysReplaceWithCustomImage: Boolean(rb.alwaysReplaceWithCustomImage),
    appendFooter: Boolean(rb.appendFooter),
    customHeader: String(rb.customHeader ?? '').slice(0, 120),
    customFind: String(rb.customFind ?? '').slice(0, 120),
    customReplace: String(rb.customReplace ?? '').slice(0, 120),
  };

  const sc = sanitizeStickerConfig(state.stickerConfig ?? DEFAULT_STICKER_CONFIG);
  const sanitizedSticker = {
    enabled: Boolean(sc.enabled),
    animated: sc.animated !== false,
    mode: sc.mode,
    theme: sc.theme,
    artStyle: sc.artStyle ?? 'crown_vip',
    brandHandle: sc.brandHandle.slice(0, 48) || '@TraderOnlineluter',
    badgeTitle: sc.badgeTitle.slice(0, 28) || 'VIP SNIPER',
    badgeSubtitle: sc.badgeSubtitle.slice(0, 28) || '50START REAL',
    attachOnSignal: Boolean(sc.attachOnSignal),
    attachOnWinResult: Boolean(sc.attachOnWinResult),
    attachOnGreeting: Boolean(sc.attachOnGreeting),
    attachButtonsOnSticker: Boolean(sc.attachButtonsOnSticker),
    stickerFileId: (sc.stickerFileId ?? '').slice(0, 160),
    stickerPackUrl: (sc.stickerPackUrl ?? '').slice(0, 180),
  };

  const safeAsset = String(state.activeAsset ?? 'EUR/USD OTC').trim();
  const safeTimeframe: Timeframe =
    state.activeTimeframe === 'M3' || state.activeTimeframe === 'M5' ? state.activeTimeframe : 'M1';

  return {
    ownerId: userId,
    activeAsset: (safeAsset.length >= 3 ? safeAsset : 'EUR/USD OTC').slice(0, 32),
    activeTimeframe: safeTimeframe,
    riskResetAfterMs: Math.round(clampNum(state.riskResetAfterMs, 0, 0, 9999999999999)),
    config: sanitizedConfig,
    dailySchedule: sanitizedSchedule,
    humanMessaging: sanitizedHuman,
    rebrandConfig: sanitizedRebrand,
    stickerConfig: sanitizedSticker,
  };
}

export function subscribeCloudWorkspace(
  userId: string,
  onLoaded: (
    data: (CloudWorkspacePayload & { createdAt?: Timestamp }) | null
  ) => void,
  onSyncError?: (err: Error) => void
): () => void {
  const path = `users/${userId}/workspace/botState`;
  const ref = doc(db, 'users', userId, 'workspace', 'botState');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onLoaded(null);
        return;
      }
      const d = snap.data() as CloudWorkspacePayload & { createdAt?: Timestamp };
      onLoaded(d);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onSyncError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveCloudWorkspace(
  userId: string,
  state: CloudWorkspacePayload,
  existingCreatedAt?: Timestamp
): Promise<void> {
  const path = `users/${userId}/workspace/botState`;
  const ref = doc(db, 'users', userId, 'workspace', 'botState');
  const fields = buildSanitizedWorkspaceFields(userId, state);
  let shouldUpdate = Boolean(existingCreatedAt);

  if (!shouldUpdate) {
    try {
      const existingSnap = await getDoc(ref);
      shouldUpdate = existingSnap.exists();
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  }

  try {
    if (shouldUpdate) {
      await updateDoc(ref, {
        activeAsset: fields.activeAsset,
        activeTimeframe: fields.activeTimeframe,
        riskResetAfterMs: fields.riskResetAfterMs,
        config: fields.config,
        dailySchedule: fields.dailySchedule,
        humanMessaging: fields.humanMessaging,
        rebrandConfig: fields.rebrandConfig,
        stickerConfig: fields.stickerConfig,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, shouldUpdate ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export function subscribeCloudSignals(
  userId: string,
  onLoaded: (signals: Array<TradingSignal & { createdAt?: Timestamp }>) => void,
  onSyncError?: (err: Error) => void
): () => void {
  const path = `users/${userId}/signals`;
  const q = query(
    collection(db, 'users', userId, 'signals'),
    orderBy('timestamp', 'desc'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => d.data() as TradingSignal & { createdAt?: Timestamp });
      onLoaded(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onSyncError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

function buildSanitizedSignalFields(userId: string, sig: TradingSignal): Record<string, unknown> {
  const safeDocId = sanitizeDocId(sig.id);
  const safeAsset = (sig.asset || 'EUR/USD OTC').trim();
  const safeEntryTime = (sig.entryTimeUtc || '00:00:00').trim();
  const safeMtgTime = (sig.martingaleTimeUtc || safeEntryTime || '00:00:00').trim();
  const safeTimeframe: Timeframe =
    sig.timeframe === 'M3' || sig.timeframe === 'M5' ? sig.timeframe : 'M1';
  const safeDirection = sig.direction === 'PUT' ? 'PUT' : 'CALL';
  const safeOutcome =
    sig.outcome === 'WIN' || sig.outcome === 'MTG_WIN' || sig.outcome === 'LOSS'
      ? sig.outcome
      : 'PENDING';

  const record: Record<string, unknown> = {
    ownerId: userId,
    id: safeDocId,
    asset: (safeAsset.length >= 3 ? safeAsset : 'EUR/USD OTC').slice(0, 32),
    timeframe: safeTimeframe,
    direction: safeDirection,
    entryPrice: clampNum(sig.entryPrice, 1, 0, 10000000),
    confidence: Math.round(clampNum(sig.confidence, 70, 0, 100)),
    timestamp: Math.round(clampNum(sig.timestamp, Date.now(), 0, 9999999999999)),
    entryTimeUtc: (safeEntryTime.length >= 4 ? safeEntryTime : '00:00:00').slice(0, 16),
    martingaleTimeUtc: (safeMtgTime.length >= 4 ? safeMtgTime : '00:00:00').slice(0, 16),
    payout: Math.round(clampNum(sig.payout, 92, 1, 100)),
    reasons: (sig.reasons ?? []).slice(0, 8).map((r) => String(r).slice(0, 160)),
    outcome: safeOutcome,
    profitDelta: Number(clampNum(sig.profitDelta, 0, -100000, 100000).toFixed(2)),
    sentToTelegram: Boolean(sig.sentToTelegram),
    resultPostedToTelegram: Boolean(sig.resultPostedToTelegram),
  };

  if (typeof sig.exitPrice === 'number' && Number.isFinite(sig.exitPrice)) {
    record.exitPrice = clampNum(sig.exitPrice, 1, 0, 10000000);
  }
  if (typeof sig.candleIndex === 'number' && Number.isFinite(sig.candleIndex) && sig.candleIndex >= 0) {
    record.candleIndex = Math.round(clampNum(sig.candleIndex, 0, 0, 1000000));
  }
  if (typeof sig.telegramMessageId === 'number' && sig.telegramMessageId >= 1) {
    record.telegramMessageId = Math.round(clampNum(sig.telegramMessageId, 1, 1, 999999999999));
  }
  if (typeof sig.resultTelegramMessageId === 'number' && sig.resultTelegramMessageId >= 1) {
    record.resultTelegramMessageId = Math.round(
      clampNum(sig.resultTelegramMessageId, 1, 1, 999999999999)
    );
  }
  if (typeof sig.poTradeExecuted === 'boolean') {
    record.poTradeExecuted = sig.poTradeExecuted;
  }
  if (typeof sig.poTradeNote === 'string' && sig.poTradeNote.length > 0) {
    record.poTradeNote = sig.poTradeNote.slice(0, 240);
  }
  if (
    sig.poAccountType === 'DEMO' ||
    sig.poAccountType === 'REAL' ||
    sig.poAccountType === 'UNKNOWN'
  ) {
    record.poAccountType = sig.poAccountType;
  }

  return record;
}

export async function upsertCloudSignal(
  userId: string,
  sig: TradingSignal,
  existingCreatedAt?: Timestamp
): Promise<void> {
  const safeId = sanitizeDocId(sig.id);
  const path = `users/${userId}/signals/${safeId}`;
  const ref = doc(db, 'users', userId, 'signals', safeId);
  const fields = buildSanitizedSignalFields(userId, sig);
  let shouldUpdate = Boolean(existingCreatedAt);

  if (!shouldUpdate) {
    try {
      const existingSnap = await getDoc(ref);
      shouldUpdate = existingSnap.exists();
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  }

  try {
    if (shouldUpdate) {
      const updatePayload: Record<string, unknown> = {
        outcome: fields.outcome,
        profitDelta: fields.profitDelta,
        sentToTelegram: fields.sentToTelegram,
        resultPostedToTelegram: fields.resultPostedToTelegram,
        updatedAt: serverTimestamp(),
      };
      if ('exitPrice' in fields) updatePayload.exitPrice = fields.exitPrice;
      if ('telegramMessageId' in fields) updatePayload.telegramMessageId = fields.telegramMessageId;
      if ('resultTelegramMessageId' in fields) {
        updatePayload.resultTelegramMessageId = fields.resultTelegramMessageId;
      }
      if ('poTradeExecuted' in fields) updatePayload.poTradeExecuted = fields.poTradeExecuted;
      if ('poTradeNote' in fields) updatePayload.poTradeNote = fields.poTradeNote;
      if ('poAccountType' in fields) updatePayload.poAccountType = fields.poAccountType;
      await updateDoc(ref, updatePayload);
    } else {
      await setDoc(ref, {
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, shouldUpdate ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteCloudSignal(userId: string, signalId: string): Promise<void> {
  const safeId = sanitizeDocId(signalId);
  const path = `users/${userId}/signals/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'signals', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearCloudSignals(userId: string, signalIds: string[]): Promise<void> {
  if (signalIds.length === 0) return;
  const path = `users/${userId}/signals`;
  try {
    const batch = writeBatch(db);
    for (const id of signalIds.slice(0, 50)) {
      const safeId = sanitizeDocId(id);
      batch.delete(doc(db, 'users', userId, 'signals', safeId));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeCloudRebrandLogs(
  userId: string,
  onLoaded: (logs: CloudRebrandLog[]) => void,
  onSyncError?: (err: Error) => void
): () => void {
  const path = `users/${userId}/rebrandLogs`;
  const q = query(
    collection(db, 'users', userId, 'rebrandLogs'),
    orderBy('timestamp', 'desc'),
    limit(20)
  );
  return onSnapshot(
    q,
    (snap) => {
      onLoaded(snap.docs.map((d) => d.data() as CloudRebrandLog));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onSyncError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function appendCloudRebrandLog(userId: string, item: CloudRebrandLog): Promise<void> {
  const safeId = sanitizeDocId(item.id);
  const path = `users/${userId}/rebrandLogs/${safeId}`;
  const safeSource = (item.source || 'channel').trim() || 'channel';
  const safeText = (item.rebrandedText || '-').trim() || '-';
  const safeTs =
    typeof item.timestamp === 'string' && item.timestamp.trim().length >= 8
      ? item.timestamp.trim()
      : new Date().toISOString();
  try {
    await setDoc(doc(db, 'users', userId, 'rebrandLogs', safeId), {
      ownerId: userId,
      id: safeId,
      source: safeSource.slice(0, 120),
      originalText: (item.originalText ?? '').slice(0, 500),
      rebrandedText: safeText.slice(0, 1000),
      hadImage: Boolean(item.hadImage),
      deliveredToTelegram: Boolean(item.deliveredToTelegram),
      timestamp: safeTs.slice(0, 64),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export { DEFAULT_DAILY_SCHEDULE, DEFAULT_REBRAND_CONFIG };
