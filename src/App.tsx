import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type { Timestamp } from 'firebase/firestore';
import { Activity, Bot, Code2, Cpu, MessageCircle, Radio } from 'lucide-react';
import { BotSimulatorView } from './components/BotSimulatorView';
import { DeployExportView } from './components/DeployExportView';
import { SignalConsoleView } from './components/SignalConsoleView';
import { StrategyTrainerView } from './components/StrategyTrainerView';
import { renderSignalChartSnapshotDataUrl, renderSessionProofSnapshotDataUrl } from './lib/clientChartCapture';
import {
  type CloudRebrandLog,
  appendCloudRebrandLog,
  clearCloudSignals,
  deleteCloudSignal,
  saveCloudWorkspace,
  signInWithGoogle,
  signOutFirebase,
  subscribeAuthUser,
  subscribeCloudRebrandLogs,
  subscribeCloudSignals,
  subscribeCloudWorkspace,
  testConnection,
  upsertCloudSignal,
} from './lib/firebase';
import {
  type PocketOptionStatusSnapshot,
  shouldAllowGuestDemoFallback,
} from './lib/pocketOptionSessionHelpers';
import {
  type Candle,
  type ChannelRebrandConfig,
  type ChannelStampLogEntry,
  DEFAULT_DAILY_SCHEDULE,
  DEFAULT_HUMAN_MESSAGING,
  DEFAULT_REBRAND_CONFIG,
  DEFAULT_STICKER_CONFIG,
  DEFAULT_STRATEGY_CONFIG,
  type DailyScheduleConfig,
  type GreetingSlot,
  type HumanMessagingConfig,
  POCKET_ASSETS,
  type PairScanOpportunity,
  type StickerConfig,
  type StickerVariant,
  type StrategyConfig,
  type Timeframe,
  type TradingSignal,
  type TrainingResult,
  appendNextCandle,
  buildSessionProofSummary,
  buildSignalFromCandle,
  evaluateRiskGuardState,
  generateCandles,
  getAssetInfo,
  getDmInlineButton,
  resolveSignalOutcome,
  sanitizeStickerConfig,
  scanBestOpportunity,
  trainStrategy,
} from './lib/tradingEngine';

type AppTab = 'console' | 'trainer' | 'simulator' | 'deploy';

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
  dmTargetUsername?: string | null;
  dmReady?: boolean;
  pollingActive?: boolean;
  lastError?: string | null;
}

const INITIAL_PO_STATUS: PocketOptionStatusSnapshot = {
  mode: 'disconnected',
  accountType: 'UNKNOWN',
  emailMasked: null,
  accountLabel: null,
  activePairOnSite: null,
  payoutPct: null,
  balanceText: null,
  serverTimeText: null,
  lastCapturedAt: null,
  lastScreenshotDataUrl: null,
  lastError: null,
  chromiumAvailable: true,
  envConfigured: false,
  note: null,
  lastTradeExecution: null,
  recentTrades: [],
};

const STORAGE_KEY = 'pocketpulse_studio_state_v2';

function loadLocalSnapshot() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as {
      activeAsset?: string;
      activeTimeframe?: Timeframe;
      riskResetAfterMs?: number;
      config?: StrategyConfig;
      dailySchedule?: DailyScheduleConfig;
      humanMessaging?: HumanMessagingConfig;
      rebrandConfig?: ChannelRebrandConfig;
      stickerConfig?: StickerConfig;
      signals?: TradingSignal[];
    };
  } catch {
    return null;
  }
}

function normalizeUniqueSignals(list: TradingSignal[] | undefined): TradingSignal[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  return list.map((sig, idx) => {
    let uniqueId = sig.id;
    if (seen.has(uniqueId)) {
      uniqueId = `${sig.id}-dedup-${idx}`;
    }
    seen.add(uniqueId);
    return uniqueId === sig.id ? sig : { ...sig, id: uniqueId };
  });
}

export function App() {
  const initialLocal = useMemo(() => loadLocalSnapshot(), []);

  const [activeTab, setActiveTab] = useState<AppTab>('console');
  const [activeAsset, setActiveAsset] = useState<string>(
    initialLocal?.activeAsset ?? POCKET_ASSETS[0].symbol
  );
  const [activeTimeframe, setActiveTimeframe] = useState<Timeframe>(
    initialLocal?.activeTimeframe ?? 'M1'
  );
  const [riskResetAfterMs, setRiskResetAfterMs] = useState<number>(
    initialLocal?.riskResetAfterMs ?? 0
  );
  const [config, setConfig] = useState<StrategyConfig>(() => ({
    ...DEFAULT_STRATEGY_CONFIG,
    ...(initialLocal?.config ?? {}),
    riskManagement: {
      ...DEFAULT_STRATEGY_CONFIG.riskManagement!,
      ...(initialLocal?.config?.riskManagement ?? {}),
    },
    compounding: {
      ...DEFAULT_STRATEGY_CONFIG.compounding!,
      ...(initialLocal?.config?.compounding ?? {}),
    },
  }));
  const [dailySchedule, setDailySchedule] = useState<DailyScheduleConfig>(() => ({
    ...DEFAULT_DAILY_SCHEDULE,
    ...(initialLocal?.dailySchedule ?? {}),
    allowRealAccountTrading: initialLocal?.dailySchedule?.allowRealAccountTrading ?? true,
  }));
  const [humanMessaging, setHumanMessaging] = useState<HumanMessagingConfig>(() => ({
    ...DEFAULT_HUMAN_MESSAGING,
    ...(initialLocal?.humanMessaging ?? {}),
    slots:
      initialLocal?.humanMessaging?.slots?.length === 4
        ? initialLocal.humanMessaging.slots
        : DEFAULT_HUMAN_MESSAGING.slots,
  }));
  const [rebrandConfig, setRebrandConfig] = useState<ChannelRebrandConfig>(() => ({
    ...DEFAULT_REBRAND_CONFIG,
    ...(initialLocal?.rebrandConfig ?? {}),
  }));
  const [stickerConfig, setStickerConfig] = useState<StickerConfig>(() =>
    sanitizeStickerConfig({
      ...DEFAULT_STICKER_CONFIG,
      ...(initialLocal?.stickerConfig ?? {}),
    })
  );
  const [signals, setSignals] = useState<TradingSignal[]>(() =>
    normalizeUniqueSignals(initialLocal?.signals)
  );

  // Market candles for all 6 Pocket assets so multi-pair scanner stays live
  const [candlesByAsset, setCandlesByAsset] = useState<Record<string, Candle[]>>(() => {
    const map: Record<string, Candle[]> = {};
    const nowSec = Math.floor(Date.now() / 1000);
    for (const item of POCKET_ASSETS) {
      map[item.symbol] = generateCandles(item.symbol, initialLocal?.activeTimeframe ?? 'M1', 160, 0, nowSec);
    }
    return map;
  });

  const activeCandles = useMemo(
    () =>
      candlesByAsset[activeAsset] ??
      generateCandles(activeAsset, activeTimeframe, 160, 0, Math.floor(Date.now() / 1000)),
    [candlesByAsset, activeAsset, activeTimeframe]
  );

  const [trainingResult, setTrainingResult] = useState<TrainingResult | null>(null);
  const [scanResults, setScanResults] = useState<PairScanOpportunity[]>([]);
  const [isScanningPairs, setIsScanningPairs] = useState(false);
  const [customBroadcastScreenshot, setCustomBroadcastScreenshot] = useState<string | null>(null);

  const [telegramStatus, setTelegramStatus] = useState<TelegramStatusInfo>({
    configured: false,
    hasChatId: false,
  });
  const [poStatus, setPoStatus] = useState<PocketOptionStatusSnapshot>(INITIAL_PO_STATUS);
  const [isPoBusy, setIsPoBusy] = useState(false);
  const [poActionNote, setPoActionNote] = useState<string | null>(null);

  // Cloud Firestore state
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [cloudSynced, setCloudSynced] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [rebrandLogs, setRebrandLogs] = useState<CloudRebrandLog[]>([]);
  const [stampLogs, setStampLogs] = useState<ChannelStampLogEntry[]>([]);
  const [lastAutoSignalAt, setLastAutoSignalAt] = useState<string | null>(null);
  const [lastAutoResultAt, setLastAutoResultAt] = useState<string | null>(null);
  const [lastSchedulerError, setLastSchedulerError] = useState<string | null>(null);
  const workspaceCreatedAtRef = useRef<Timestamp | undefined>(undefined);
  const hasLoadedCloudWorkspaceRef = useRef(false);
  const signalCreatedAtMapRef = useRef<Record<string, Timestamp | undefined>>({});
  const skipNextWorkspaceSaveRef = useRef(false);

  // Action loading + banners
  const [isBroadcasting, setIsBroadcasting] = useState(false);
  const [isSendingGreeting, setIsSendingGreeting] = useState<GreetingSlot | null>(null);
  const [isSendingProof, setIsSendingProof] = useState(false);
  const [isSendingDeskPost, setIsSendingDeskPost] = useState(false);
  const [isPostingRebrand, setIsPostingRebrand] = useState(false);
  const [isSyncingSource, setIsSyncingSource] = useState(false);
  const [isStampingPost, setIsStampingPost] = useState(false);
  const [isSendingDm, setIsSendingDm] = useState(false);
  const [isSendingSticker, setIsSendingSticker] = useState(false);
  const [isTestingTelegram, setIsTestingTelegram] = useState(false);
  const [isTriggeringNow, setIsTriggeringNow] = useState(false);
  const [testTelegramNote, setTestTelegramNote] = useState<string | null>(null);

  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [humanStatusNote, setHumanStatusNote] = useState<string | null>(null);
  const [rebrandStatusNote, setRebrandStatusNote] = useState<string | null>(null);
  const [dmStatusNote, setDmStatusNote] = useState<string | null>(null);
  const [stickerStatusNote, setStickerStatusNote] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const riskStatus = useMemo(
    () => evaluateRiskGuardState(signals, config, nowMs, riskResetAfterMs),
    [signals, config, nowMs, riskResetAfterMs]
  );

  const headerDmButton = useMemo(() => getDmInlineButton(config), [config]);

  const latestSignal = signals[0] ?? null;

  // Periodic timer for cool-down countdown display
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 10_000);
    return () => window.clearInterval(id);
  }, []);

  // Refresh candles cleanly when timeframe changes
  useEffect(() => {
    const nowSec = Math.floor(Date.now() / 1000);
    setCandlesByAsset(() => {
      const next: Record<string, Candle[]> = {};
      for (const item of POCKET_ASSETS) {
        next[item.symbol] = generateCandles(item.symbol, activeTimeframe, 160, 0, nowSec);
      }
      return next;
    });
  }, [activeTimeframe]);

  // Live market ticker simulation across all assets
  useEffect(() => {
    const id = window.setInterval(() => {
      setCandlesByAsset((prev) => {
        const next: Record<string, Candle[]> = {};
        for (const item of POCKET_ASSETS) {
          const cur = prev[item.symbol];
          next[item.symbol] = cur
            ? appendNextCandle(cur, item.symbol, activeTimeframe)
            : generateCandles(item.symbol, activeTimeframe, 160, 0, Math.floor(Date.now() / 1000));
        }
        return next;
      });
    }, 6500);
    return () => window.clearInterval(id);
  }, [activeTimeframe]);

  // Initial scan results
  useEffect(() => {
    const { ranked } = scanBestOpportunity(candlesByAsset, config, activeTimeframe);
    setScanResults(ranked);
  }, [candlesByAsset, config, activeTimeframe]);

  // Save to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          activeAsset,
          activeTimeframe,
          riskResetAfterMs,
          config,
          dailySchedule,
          humanMessaging,
          rebrandConfig,
          stickerConfig,
          signals: signals.slice(0, 50),
        })
      );
    } catch {
      // Ignore quota exceeded errors if user uploads huge screenshots
    }
  }, [
    activeAsset,
    activeTimeframe,
    riskResetAfterMs,
    config,
    dailySchedule,
    humanMessaging,
    rebrandConfig,
    stickerConfig,
    signals,
  ]);

  const refreshTelegramStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/telegram/status');
      if (res.ok) {
        const data = (await res.json()) as TelegramStatusInfo;
        setTelegramStatus(data);
      }
    } catch {
      // Ignore transient network errors
    }
  }, []);

  const refreshPocketOptionStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/pocket-option/status');
      if (res.ok) {
        const data = (await res.json()) as PocketOptionStatusSnapshot;
        setPoStatus(data);
      }
    } catch {
      // Ignore transient network errors
    }
  }, []);

  const fetchServerRuntimeState = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) return;
      const data = (await res.json()) as {
        signals?: TradingSignal[];
        rebrandLogs?: CloudRebrandLog[];
        stampLogs?: ChannelStampLogEntry[];
        dailySchedule?: DailyScheduleConfig;
        poStatus?: PocketOptionStatusSnapshot;
        lastAutoSignalAt?: string | null;
        lastAutoResultAt?: string | null;
        lastSchedulerError?: string | null;
      };

      if (data.poStatus) {
        setPoStatus(data.poStatus);
      }

      if (Array.isArray(data.rebrandLogs) && data.rebrandLogs.length > 0) {
        setRebrandLogs((prev) => {
          const map = new Map<string, CloudRebrandLog>();
          for (const item of [...data.rebrandLogs!, ...prev]) {
            if (!map.has(item.id)) map.set(item.id, item);
          }
          return Array.from(map.values())
            .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
            .slice(0, 20);
        });
      }

      if (Array.isArray(data.stampLogs)) {
        setStampLogs(data.stampLogs);
      }

      if (data.lastAutoSignalAt !== undefined) setLastAutoSignalAt(data.lastAutoSignalAt);
      if (data.lastAutoResultAt !== undefined) setLastAutoResultAt(data.lastAutoResultAt);
      if (data.lastSchedulerError !== undefined) setLastSchedulerError(data.lastSchedulerError);

      if (data.dailySchedule) {
        setDailySchedule((prev) => {
          const sameDay = prev.sentTodayDate === data.dailySchedule!.sentTodayDate;
          const nextCount = sameDay
            ? Math.max(prev.sentTodayCount || 0, data.dailySchedule!.sentTodayCount || 0)
            : data.dailySchedule!.sentTodayCount || 0;
          if (
            prev.sentTodayCount === nextCount &&
            prev.sentTodayDate === data.dailySchedule!.sentTodayDate
          ) {
            return prev;
          }
          return {
            ...prev,
            sentTodayDate: data.dailySchedule!.sentTodayDate,
            sentTodayCount: nextCount,
          };
        });
      }

      if (Array.isArray(data.signals) && data.signals.length > 0) {
        setSignals((prev) => {
          const byId = new Map<string, TradingSignal>();
          for (const s of prev) byId.set(s.id, s);
          for (const srv of data.signals!) {
            const existing = byId.get(srv.id);
            if (!existing) {
              byId.set(srv.id, srv);
            } else if (existing.outcome === 'PENDING' && srv.outcome !== 'PENDING') {
              byId.set(srv.id, { ...existing, ...srv });
            }
          }
          return normalizeUniqueSignals(
            Array.from(byId.values())
              .sort((a, b) => b.timestamp - a.timestamp)
              .slice(0, 50)
          );
        });
      }
    } catch {
      // Ignore transient network errors
    }
  }, []);

  // Load backend state + Telegram status + PO status on mount, and poll 24/7 bot state every 15s
  useEffect(() => {
    void refreshTelegramStatus();
    void refreshPocketOptionStatus();
    void fetchServerRuntimeState();
    const pollId = window.setInterval(() => {
      void fetchServerRuntimeState();
    }, 15_000);
    return () => window.clearInterval(pollId);
  }, [refreshTelegramStatus, refreshPocketOptionStatus, fetchServerRuntimeState]);

  // Sync configuration changes to Express backend for background scheduler & webhook
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          activeAsset,
          activeTimeframe,
          riskResetAfterMs,
          config,
          dailySchedule,
          humanMessaging,
          rebrandConfig,
          stickerConfig,
        }),
      }).catch(() => undefined);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [
    activeAsset,
    activeTimeframe,
    riskResetAfterMs,
    config,
    dailySchedule,
    humanMessaging,
    rebrandConfig,
    stickerConfig,
  ]);

  // Firebase Auth & Firestore Real-Time Listeners
  useEffect(() => {
    void testConnection();
    const unsubAuth = subscribeAuthUser((user) => {
      setCloudUser(user);
      if (!user) {
        setCloudSynced(false);
        setCloudError(null);
        workspaceCreatedAtRef.current = undefined;
        hasLoadedCloudWorkspaceRef.current = false;
        signalCreatedAtMapRef.current = {};
      }
    });
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    if (!cloudUser || !cloudUser.emailVerified) {
      setCloudSynced(false);
      hasLoadedCloudWorkspaceRef.current = false;
      return;
    }

    hasLoadedCloudWorkspaceRef.current = false;
    const unsubWorkspace = subscribeCloudWorkspace(
      cloudUser.uid,
      (remote) => {
        const isFirstRemoteSnapshot = !hasLoadedCloudWorkspaceRef.current;
        hasLoadedCloudWorkspaceRef.current = true;
        if (remote) {
          workspaceCreatedAtRef.current = remote.createdAt;
          skipNextWorkspaceSaveRef.current = true;
          if (remote.activeAsset) setActiveAsset(remote.activeAsset);
          if (remote.activeTimeframe) setActiveTimeframe(remote.activeTimeframe);
          if (typeof remote.riskResetAfterMs === 'number') {
            setRiskResetAfterMs(remote.riskResetAfterMs);
          }
          if (remote.config) {
            setConfig((prev) => ({
              ...prev,
              ...remote.config,
              riskManagement: {
                ...DEFAULT_STRATEGY_CONFIG.riskManagement!,
                ...(remote.config.riskManagement ?? {}),
              },
              compounding: {
                ...DEFAULT_STRATEGY_CONFIG.compounding!,
                ...(remote.config.compounding ?? {}),
              },
            }));
          }
          if (remote.dailySchedule) {
            setDailySchedule((prev) => ({ ...prev, ...remote.dailySchedule }));
          }
          if (remote.humanMessaging) {
            setHumanMessaging((prev) => ({ ...prev, ...remote.humanMessaging }));
          }
          if (remote.rebrandConfig) {
            setRebrandConfig((prev) => ({ ...prev, ...remote.rebrandConfig }));
          }
          if (remote.stickerConfig) {
            setStickerConfig((prev) =>
              sanitizeStickerConfig({
                ...prev,
                ...remote.stickerConfig,
              })
            );
          }
          setCloudSynced(true);
        } else {
          workspaceCreatedAtRef.current = undefined;
          setCloudSynced(true);
          if (isFirstRemoteSnapshot) {
            void saveCloudWorkspace(cloudUser.uid, {
              activeAsset,
              activeTimeframe,
              riskResetAfterMs,
              config,
              dailySchedule,
              humanMessaging,
              rebrandConfig,
              stickerConfig,
            }).catch((err) => {
              setCloudError(err instanceof Error ? err.message : 'Initial cloud save failed');
            });
          }
        }
        setCloudError(null);
      },
      (err) => {
        setCloudError(err.message);
      }
    );

    const unsubSignals = subscribeCloudSignals(
      cloudUser.uid,
      (remoteSignals) => {
        const createdMap: Record<string, Timestamp | undefined> = {};
        remoteSignals.forEach((s) => {
          createdMap[s.id] = s.createdAt;
        });
        signalCreatedAtMapRef.current = createdMap;
        if (remoteSignals.length > 0) {
          setSignals(normalizeUniqueSignals(remoteSignals));
        }
      },
      (err) => setCloudError(err.message)
    );

    const unsubRebrand = subscribeCloudRebrandLogs(
      cloudUser.uid,
      (logs) => {
        if (logs.length > 0) {
          setRebrandLogs(logs);
        }
      },
      (err) => setCloudError(err.message)
    );

    return () => {
      unsubWorkspace();
      unsubSignals();
      unsubRebrand();
    };
  }, [cloudUser]);

  // Debounced Cloud Firestore Workspace Save (only after initial remote check, never timer ticks)
  useEffect(() => {
    if (!cloudUser || !cloudUser.emailVerified) return;
    if (!hasLoadedCloudWorkspaceRef.current) return;
    if (skipNextWorkspaceSaveRef.current) {
      skipNextWorkspaceSaveRef.current = false;
      return;
    }

    const timer = window.setTimeout(() => {
      void saveCloudWorkspace(
        cloudUser.uid,
        {
          activeAsset,
          activeTimeframe,
          riskResetAfterMs,
          config,
          dailySchedule,
          humanMessaging,
          rebrandConfig,
          stickerConfig,
        },
        workspaceCreatedAtRef.current
      )
        .then(() => {
          setCloudSynced(true);
          setCloudError(null);
        })
        .catch((err) => {
          setCloudError(err instanceof Error ? err.message : 'Cloud sync failed');
        });
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [
    cloudUser,
    activeAsset,
    activeTimeframe,
    riskResetAfterMs,
    config,
    dailySchedule,
    humanMessaging,
    rebrandConfig,
    stickerConfig,
  ]);

  const syncSignalToCloud = useCallback(
    (sig: TradingSignal) => {
      if (!cloudUser || !cloudUser.emailVerified) return;
      void upsertCloudSignal(
        cloudUser.uid,
        sig,
        signalCreatedAtMapRef.current[sig.id]
      ).catch((err) => setCloudError(err instanceof Error ? err.message : 'Signal sync failed'));
    },
    [cloudUser]
  );

  const handleGenerateSignal = () => {
    const newSig = buildSignalFromCandle(activeCandles, config, activeAsset, activeTimeframe, true);
    setSignals((prev) => normalizeUniqueSignals([newSig, ...prev]).slice(0, 50));
    syncSignalToCloud(newSig);
    setStatusBanner(`Generated ${newSig.asset} ${newSig.direction} (${newSig.confidence}%)`);
  };

  const handleBroadcastSignal = async () => {
    setIsBroadcasting(true);
    setStatusBanner(null);
    try {
      const targetSignal =
        latestSignal && latestSignal.asset === activeAsset && !latestSignal.sentToTelegram
          ? latestSignal
          : buildSignalFromCandle(activeCandles, config, activeAsset, activeTimeframe, true);

      const chartSnapshot =
        customBroadcastScreenshot ??
        (dailySchedule.attachChartScreenshot
          ? renderSignalChartSnapshotDataUrl(
              activeCandles,
              config,
              getAssetInfo(targetSignal.asset),
              targetSignal
            )
          : null);

      const res = await fetch('/api/telegram/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          signal: targetSignal,
          config,
          attachScreenshot: Boolean(customBroadcastScreenshot || dailySchedule.attachChartScreenshot),
          useLivePocketOptionScreenshot: dailySchedule.useLivePocketOptionScreenshot !== false,
          executeTradeOnPocketOption: dailySchedule.autoTradeOnPocketOption !== false,
          screenshotDataUrl: customBroadcastScreenshot ? chartSnapshot : null,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        delivered?: boolean;
        usedPocketOptionSite?: boolean;
        poTradeExecuted?: boolean;
        poStatus?: PocketOptionStatusSnapshot;
        signal?: TradingSignal;
        messageId?: number;
        note?: string;
        error?: string;
      };
      if (data.poStatus) {
        setPoStatus(data.poStatus);
      } else if (data.usedPocketOptionSite) {
        void refreshPocketOptionStatus();
      }

      const updatedSig: TradingSignal = {
        ...targetSignal,
        ...(data.signal ?? {}),
        sentToTelegram: Boolean(data.delivered || data.signal?.sentToTelegram || targetSignal.sentToTelegram),
        telegramMessageId: data.messageId ?? data.signal?.telegramMessageId ?? targetSignal.telegramMessageId,
      };

      setSignals((prev) => {
        const exists = prev.some((s) => s.id === updatedSig.id);
        const list = exists
          ? prev.map((s) => (s.id === updatedSig.id ? updatedSig : s))
          : [updatedSig, ...prev];
        return normalizeUniqueSignals(list).slice(0, 50);
      });
      syncSignalToCloud(updatedSig);
      setStatusBanner(
        data.note ??
          (data.delivered
            ? 'Signal broadcast live to Telegram channel with CTA button.'
            : 'Signal logged in Sandbox (set TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID for live delivery).')
      );
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Broadcast failed');
    } finally {
      setIsBroadcasting(false);
    }
  };

  const handleResolveSignal = async (
    signalId: string,
    outcome: 'WIN' | 'LOSS',
    postToTelegram: boolean
  ) => {
    const existing = signals.find((s) => s.id === signalId);
    if (!existing) return;

    const sigAsset = getAssetInfo(existing.asset);
    const closeDelta =
      outcome === 'WIN'
        ? existing.direction === 'CALL'
          ? sigAsset.pip * 4
          : -sigAsset.pip * 4
        : existing.direction === 'CALL'
        ? -sigAsset.pip * 4
        : sigAsset.pip * 4;
    const resolved = resolveSignalOutcome(
      existing,
      Number((existing.entryPrice + closeDelta).toFixed(sigAsset.decimals)),
      config,
      sigAsset,
      false
    );

    if (postToTelegram) {
      try {
        const res = await fetch('/api/telegram/result', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ signal: resolved, config }),
        });
        const data = (await res.json()) as { delivered?: boolean; messageId?: number };
        resolved.resultPostedToTelegram = Boolean(data.delivered);
        resolved.resultTelegramMessageId = data.messageId;
      } catch {
        // Still record resolution locally/cloud
      }
    }

    setSignals((prev) => prev.map((s) => (s.id === signalId ? resolved : s)));
    syncSignalToCloud(resolved);
    setStatusBanner(`Settled ${resolved.asset} as ${resolved.outcome}`);
  };

  const handleDeleteSignal = (signalId: string) => {
    setSignals((prev) => prev.filter((s) => s.id !== signalId));
    if (cloudUser?.emailVerified) {
      void deleteCloudSignal(cloudUser.uid, signalId).catch(() => undefined);
    }
    void fetch('/api/signals/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: signalId }),
    }).catch(() => undefined);
  };

  const handleClearSignals = () => {
    const ids = signals.map((s) => s.id);
    setSignals([]);
    if (cloudUser?.emailVerified) {
      void clearCloudSignals(cloudUser.uid, ids).catch(() => undefined);
    }
    void fetch('/api/signals/clear', { method: 'POST' }).catch(() => undefined);
  };

  const handleClearSettledSignals = () => {
    const settledIds = signals.filter((s) => s.outcome !== 'PENDING').map((s) => s.id);
    if (settledIds.length === 0) return;
    setSignals((prev) => prev.filter((s) => s.outcome === 'PENDING'));
    if (cloudUser?.emailVerified) {
      void clearCloudSignals(cloudUser.uid, settledIds).catch(() => undefined);
    }
    for (const id of settledIds) {
      void fetch('/api/signals/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      }).catch(() => undefined);
    }
    setStatusBanner(`Cleared ${settledIds.length} settled signal(s) from ledger.`);
  };

  const handleScanAllPairs = async () => {
    setIsScanningPairs(true);
    try {
      const res = await fetch('/api/market/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ timeframe: activeTimeframe, config, candlesByAsset }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          best: PairScanOpportunity;
          ranked: PairScanOpportunity[];
        };
        setScanResults(data.ranked);
        if (data.best) {
          setActiveAsset(data.best.asset);
          setStatusBanner(
            `Best opportunity selected: ${data.best.asset} ${data.best.direction} (${data.best.confidence}% confidence)`
          );
        }
        return;
      }
    } catch {
      // Fallback to local engine
    } finally {
      setIsScanningPairs(false);
    }

    const { best, ranked } = scanBestOpportunity(candlesByAsset, config, activeTimeframe);
    setScanResults(ranked);
    setActiveAsset(best.asset);
    setStatusBanner(`Top opportunity: ${best.asset} ${best.direction} (${best.confidence}%)`);
  };

  const handleSendGreetingNow = async (slot: GreetingSlot) => {
    setIsSendingGreeting(slot);
    setHumanStatusNote(null);
    try {
      const slotCfg = humanMessaging.slots.find((s) => s.slot === slot);
      const res = await fetch('/api/telegram/greeting', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slot,
          humanMessaging,
          config,
          customImageBase64: slotCfg?.customImageBase64,
        }),
      });
      const data = (await res.json()) as { note?: string; delivered?: boolean };
      setHumanStatusNote(
        data.note ??
          (data.delivered ? `Posted ${slot} greeting with photo & CTA button.` : `Previewed ${slot} greeting (Sandbox mode).`)
      );
    } catch (err) {
      setHumanStatusNote(err instanceof Error ? err.message : 'Greeting post failed');
    } finally {
      setIsSendingGreeting(null);
    }
  };

  const handleSendProofNow = async (customProofImageDataUrl?: string | null) => {
    setIsSendingProof(true);
    setHumanStatusNote(null);
    try {
      const summary = buildSessionProofSummary(signals, config);
      const proofImg =
        customProofImageDataUrl ?? renderSessionProofSnapshotDataUrl(summary, config);

      const res = await fetch('/api/telegram/proof', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          signals,
          config,
          proofImageDataUrl: proofImg,
        }),
      });
      const data = (await res.json()) as { note?: string; delivered?: boolean };
      setHumanStatusNote(
        data.note ??
          (data.delivered ? 'Posted Session Proof Card to Telegram.' : 'Session Proof Card logged in Sandbox mode.')
      );
    } catch (err) {
      setHumanStatusNote(err instanceof Error ? err.message : 'Proof post failed');
    } finally {
      setIsSendingProof(false);
    }
  };

  const handleSendVipDeskPost = async (text: string, includeTradeButton: boolean) => {
    setIsSendingDeskPost(true);
    setHumanStatusNote(null);
    try {
      const res = await fetch('/api/telegram/desk-post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, includeTradeButton, config }),
      });
      const data = (await res.json()) as { note?: string; delivered?: boolean };
      setHumanStatusNote(
        data.note ??
          (data.delivered ? 'VIP Desk announcement posted to Telegram.' : 'VIP Desk post logged in Sandbox mode.')
      );
    } catch (err) {
      setHumanStatusNote(err instanceof Error ? err.message : 'VIP desk post failed');
    } finally {
      setIsSendingDeskPost(false);
    }
  };

  const handleTestTelegram = async () => {
    setIsTestingTelegram(true);
    setTestTelegramNote(null);
    try {
      const res = await fetch('/api/telegram/test', { method: 'POST' });
      const data = (await res.json()) as { note?: string };
      setTestTelegramNote(data.note ?? 'Completed Telegram connection test.');
      void refreshTelegramStatus();
    } catch (err) {
      setTestTelegramNote(err instanceof Error ? err.message : 'Telegram test failed');
    } finally {
      setIsTestingTelegram(false);
    }
  };

  const handlePostTextToChannel = async (text: string): Promise<string | null> => {
    try {
      const res = await fetch('/api/telegram/desk-post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, includeTradeButton: true, config }),
      });
      const data = (await res.json()) as { note?: string };
      return data.note ?? 'Sent to Telegram.';
    } catch (err) {
      return err instanceof Error ? err.message : 'Send failed';
    }
  };

  const handlePostRebranded = async (
    rawText: string,
    imageBase64: string | null,
    includeTradeButton: boolean
  ) => {
    setIsPostingRebrand(true);
    setRebrandStatusNote(null);
    try {
      const res = await fetch('/api/telegram/rebrand-post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawText,
          imageBase64,
          includeTradeButton,
          rebrandConfig,
          config,
        }),
      });
      const data = (await res.json()) as {
        note?: string;
        logItem?: CloudRebrandLog;
      };
      if (data.logItem) {
        setRebrandLogs((prev) => [data.logItem!, ...prev].slice(0, 20));
        if (cloudUser?.emailVerified) {
          void appendCloudRebrandLog(cloudUser.uid, data.logItem).catch(() => undefined);
        }
      }
      setRebrandStatusNote(data.note ?? 'Rebranded message processed.');
    } catch (err) {
      setRebrandStatusNote(err instanceof Error ? err.message : 'Rebrand publish failed');
    } finally {
      setIsPostingRebrand(false);
    }
  };

  const handleSyncSourceChannel = async () => {
    setIsSyncingSource(true);
    setRebrandStatusNote(null);
    try {
      const res = await fetch('/api/telegram/poll-source-relay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rebrandConfig, config }),
      });
      const data = (await res.json()) as {
        note?: string;
        relayedLogs?: CloudRebrandLog[];
      };
      if (Array.isArray(data.relayedLogs) && data.relayedLogs.length > 0) {
        setRebrandLogs((prev) => [...data.relayedLogs!, ...prev].slice(0, 20));
        if (cloudUser?.emailVerified) {
          for (const log of data.relayedLogs) {
            void appendCloudRebrandLog(cloudUser.uid, log).catch(() => undefined);
          }
        }
      }
      setRebrandStatusNote(data.note ?? 'Source channel sync checked.');
    } catch (err) {
      setRebrandStatusNote(err instanceof Error ? err.message : 'Source sync failed');
    } finally {
      setIsSyncingSource(false);
    }
  };

  const readJsonSafe = async <T extends { note?: string; error?: string }>(res: Response): Promise<T> => {
    const text = await res.text();
    if (!text.trim()) {
      return {
        note: res.ok
          ? undefined
          : `Server returned HTTP ${res.status} (empty body). Restart the server if you just updated backend routes.`,
      } as T;
    }
    try {
      return JSON.parse(text) as T;
    } catch {
      return {
        note: `Server returned non-JSON HTTP ${res.status}. Restart the server if backend routes were just updated.`,
      } as T;
    }
  };

  const handleStampExistingPost = async (messageIdOrUrl: string) => {
    setIsStampingPost(true);
    setRebrandStatusNote(null);
    try {
      const res = await fetch('/api/telegram/stamp-post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messageIdOrUrl, config }),
      });
      const data = await readJsonSafe<{
        note?: string;
        stampLogs?: ChannelStampLogEntry[];
      }>(res);
      if (Array.isArray(data.stampLogs)) {
        setStampLogs(data.stampLogs);
      }
      setRebrandStatusNote(data.note ?? 'Processed channel post CTA stamp.');
    } catch (err) {
      setRebrandStatusNote(err instanceof Error ? err.message : 'Unable to stamp channel post');
    } finally {
      setIsStampingPost(false);
    }
  };

  const handleSendDirectMessage = async (username: string, text: string) => {
    setIsSendingDm(true);
    setDmStatusNote(null);
    try {
      const res = await fetch('/api/telegram/send-dm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, text, attachButton: true }),
      });
      const data = await readJsonSafe<{ note?: string }>(res);
      setDmStatusNote(data.note ?? 'Direct message request processed.');
      void refreshTelegramStatus();
    } catch (err) {
      setDmStatusNote(err instanceof Error ? err.message : 'Direct message failed');
    } finally {
      setIsSendingDm(false);
    }
  };

  const handleSendStickerNow = async (variant: StickerVariant) => {
    setIsSendingSticker(true);
    setStickerStatusNote(null);
    try {
      const res = await fetch('/api/telegram/send-sticker', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          variant,
          pairText: activeAsset,
          direction: latestSignal?.direction ?? 'CALL',
          stickerConfig,
          config,
        }),
      });
      const data = await readJsonSafe<{ note?: string }>(res);
      setStickerStatusNote(data.note ?? 'Custom sticker processed.');
    } catch (err) {
      setStickerStatusNote(err instanceof Error ? err.message : 'Sticker send failed');
    } finally {
      setIsSendingSticker(false);
    }
  };

  const handlePoLoginCredentials = async (email: string, password: string) => {
    setIsPoBusy(true);
    setPoActionNote(null);
    try {
      const res = await fetch('/api/pocket-option/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password,
          activeAsset,
          allowLiveAccount: dailySchedule.allowRealAccountTrading !== false,
        }),
      });
      const data = await readJsonSafe<{
        status?: PocketOptionStatusSnapshot;
        note?: string;
      }>(res);
      if (data.status) setPoStatus(data.status);
      setPoActionNote(data.note ?? 'Pocket Option login request completed.');
    } catch (err) {
      setPoActionNote(err instanceof Error ? err.message : 'Pocket Option login failed');
    } finally {
      setIsPoBusy(false);
    }
  };

  const handlePoConnectCookies = async (cookieInput: string, emailHint?: string) => {
    setIsPoBusy(true);
    setPoActionNote(null);
    try {
      const res = await fetch('/api/pocket-option/cookies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cookieInput,
          emailHint,
          activeAsset,
          allowLiveAccount: dailySchedule.allowRealAccountTrading !== false,
        }),
      });
      const data = await readJsonSafe<{
        status?: PocketOptionStatusSnapshot;
        note?: string;
      }>(res);
      if (data.status) setPoStatus(data.status);
      setPoActionNote(data.note ?? 'Pocket Option session cookies imported.');
    } catch (err) {
      setPoActionNote(err instanceof Error ? err.message : 'Cookie import failed');
    } finally {
      setIsPoBusy(false);
    }
  };

  const handlePoCaptureLiveScreenshot = async () => {
    setIsPoBusy(true);
    setPoActionNote(null);
    try {
      const allowLiveAccount = dailySchedule.allowRealAccountTrading !== false;
      const strictRealOnly = allowLiveAccount && dailySchedule.strictRealAccountOnly !== false;
      const res = await fetch('/api/pocket-option/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          activeAsset,
          allowGuestFallback: shouldAllowGuestDemoFallback(dailySchedule),
          allowLiveAccount,
          strictRealOnly,
        }),
      });
      const data = await readJsonSafe<{
        status?: PocketOptionStatusSnapshot;
        note?: string;
      }>(res);
      if (data.status) setPoStatus(data.status);
      setPoActionNote(data.note ?? 'Captured Pocket Option website screenshot.');
    } catch (err) {
      setPoActionNote(err instanceof Error ? err.message : 'Live screenshot capture failed');
    } finally {
      setIsPoBusy(false);
    }
  };

  const handlePoPostLiveScreenshotToTelegram = async () => {
    setIsPoBusy(true);
    setPoActionNote(null);
    try {
      const allowLiveAccount = dailySchedule.allowRealAccountTrading !== false;
      const strictRealOnly = allowLiveAccount && dailySchedule.strictRealAccountOnly !== false;
      const res = await fetch('/api/pocket-option/post-screenshot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          activeAsset,
          allowGuestFallback: shouldAllowGuestDemoFallback(dailySchedule),
          allowLiveAccount,
          strictRealOnly,
          strictPairMatch: dailySchedule.strictMarketMatch !== false,
        }),
      });
      const data = await readJsonSafe<{
        status?: PocketOptionStatusSnapshot;
        note?: string;
      }>(res);
      if (data.status) setPoStatus(data.status);
      const msg = data.note ?? 'Pocket Option live screenshot request completed.';
      setPoActionNote(msg);
      setStatusBanner(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Posting PO screenshot failed';
      setPoActionNote(msg);
      setStatusBanner(msg);
    } finally {
      setIsPoBusy(false);
    }
  };

  const handlePoDisconnect = async () => {
    setIsPoBusy(true);
    setPoActionNote(null);
    try {
      const res = await fetch('/api/pocket-option/disconnect', { method: 'POST' });
      const data = await readJsonSafe<{
        status?: PocketOptionStatusSnapshot;
        note?: string;
      }>(res);
      if (data.status) setPoStatus(data.status);
      setPoActionNote(data.note ?? 'Disconnected Pocket Option browser session.');
    } catch (err) {
      setPoActionNote(err instanceof Error ? err.message : 'Disconnect failed');
    } finally {
      setIsPoBusy(false);
    }
  };

  const handlePoExecuteTrade = async (direction: 'CALL' | 'PUT') => {
    setIsPoBusy(true);
    setPoActionNote(null);
    try {
      const allowLiveAccount = dailySchedule.allowRealAccountTrading !== false;
      const strictRealOnly = allowLiveAccount && dailySchedule.strictRealAccountOnly !== false;
      const res = await fetch('/api/pocket-option/trade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          asset: activeAsset,
          direction,
          timeframe: activeTimeframe,
          stakeAmount: config.stakeAmount,
          allowGuestFallback: shouldAllowGuestDemoFallback(dailySchedule),
          allowLiveAccount,
          strictRealOnly,
          strictPairMatch: dailySchedule.strictMarketMatch !== false,
        }),
      });
      const data = await readJsonSafe<{
        ok?: boolean;
        status?: PocketOptionStatusSnapshot;
        note?: string;
      }>(res);
      if (data.status) setPoStatus(data.status);
      const message = data.note ?? `Executed ${direction} ($${config.stakeAmount}) on ${activeAsset}.`;
      setPoActionNote(message);
      setStatusBanner(message);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Pocket Option trade failed';
      setPoActionNote(message);
      setStatusBanner(message);
    } finally {
      setIsPoBusy(false);
    }
  };

  const handleTriggerSchedulerNow = async () => {
    setIsTriggeringNow(true);
    setStatusBanner(null);
    try {
      const res = await fetch('/api/scheduler/trigger-now', { method: 'POST' });
      const data = await readJsonSafe<{
        ok?: boolean;
        signal?: TradingSignal;
        delivered?: boolean;
        poStatus?: PocketOptionStatusSnapshot;
        note?: string;
      }>(res);
      if (data.poStatus) setPoStatus(data.poStatus);
      if (data.signal) {
        const newSig = data.signal;
        setSignals((prev) =>
          normalizeUniqueSignals([newSig, ...prev.filter((s) => s.id !== newSig.id)]).slice(0, 50)
        );
        syncSignalToCloud(newSig);
      }
      if (data.note) setStatusBanner(data.note);
      void fetchServerRuntimeState();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Immediate auto-trade & signal failed');
    } finally {
      setIsTriggeringNow(false);
    }
  };

  const handleRunTraining = () => {
    const res = trainStrategy(activeCandles, config, activeAsset, activeTimeframe);
    setTrainingResult(res);
  };

  const handleApplyCandidate = (candidateConfig: StrategyConfig) => {
    setConfig((prev) => ({
      ...candidateConfig,
      brokerJoinUrl: prev.brokerJoinUrl,
      brokerButtonText: prev.brokerButtonText,
      dmUsername: prev.dmUsername,
      dmButtonEnabled: prev.dmButtonEnabled,
      dmButtonText: prev.dmButtonText,
      channelFooter: prev.channelFooter,
      riskManagement: prev.riskManagement,
      compounding: prev.compounding,
    }));
    setActiveTab('console');
    setStatusBanner(`Deployed trained strategy: ${candidateConfig.name}`);
  };

  const handleExportBackupJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      activeAsset,
      activeTimeframe,
      config,
      dailySchedule,
      humanMessaging,
      rebrandConfig: { ...rebrandConfig, rebrandImageBase64: undefined },
      signals,
      rebrandLogs,
      stampLogs,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pocketpulse-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportSignalsCsv = () => {
    const headers = [
      'id',
      'entryTimeUtc',
      'martingaleTimeUtc',
      'asset',
      'timeframe',
      'direction',
      'entryPrice',
      'exitPrice',
      'confidence',
      'payout',
      'outcome',
      'profitDelta',
      'sentToTelegram',
    ];
    const escapeCell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = signals.map((s) =>
      [
        s.id,
        s.entryTimeUtc,
        s.martingaleTimeUtc,
        s.asset,
        s.timeframe,
        s.direction,
        s.entryPrice,
        s.exitPrice ?? '',
        s.confidence,
        s.payout,
        s.outcome,
        s.profitDelta,
        Boolean(s.sentToTelegram),
      ]
        .map(escapeCell)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pocketpulse-signals-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusBanner(`Exported ${signals.length} signal record(s) to CSV.`);
  };

  const handleRestoreBackupJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        activeAsset?: string;
        activeTimeframe?: Timeframe;
        config?: StrategyConfig;
        dailySchedule?: DailyScheduleConfig;
        humanMessaging?: HumanMessagingConfig;
        rebrandConfig?: ChannelRebrandConfig;
        signals?: TradingSignal[];
        rebrandLogs?: CloudRebrandLog[];
      };
      if (parsed.activeAsset) setActiveAsset(parsed.activeAsset);
      if (parsed.activeTimeframe === 'M1' || parsed.activeTimeframe === 'M3' || parsed.activeTimeframe === 'M5') {
        setActiveTimeframe(parsed.activeTimeframe);
      }
      if (parsed.config) {
        setConfig((prev) => ({
          ...prev,
          ...parsed.config,
          riskManagement: {
            ...DEFAULT_STRATEGY_CONFIG.riskManagement!,
            ...(parsed.config!.riskManagement ?? {}),
          },
          compounding: {
            ...DEFAULT_STRATEGY_CONFIG.compounding!,
            ...(parsed.config!.compounding ?? {}),
          },
        }));
      }
      if (parsed.dailySchedule) {
        setDailySchedule((prev) => ({ ...prev, ...parsed.dailySchedule }));
      }
      if (parsed.humanMessaging) {
        setHumanMessaging((prev) => ({ ...prev, ...parsed.humanMessaging }));
      }
      if (parsed.rebrandConfig) {
        setRebrandConfig((prev) => ({ ...prev, ...parsed.rebrandConfig }));
      }
      if (Array.isArray(parsed.signals)) {
        setSignals(normalizeUniqueSignals(parsed.signals).slice(0, 50));
      }
      if (Array.isArray(parsed.rebrandLogs)) {
        setRebrandLogs(parsed.rebrandLogs.slice(0, 20));
      }
      setStatusBanner('Restored workspace configuration & signal history from JSON backup.');
    } catch {
      setStatusBanner('Invalid JSON backup file.');
    }
  };

  const handleForceCloudSync = async () => {
    if (!cloudUser || !cloudUser.emailVerified) {
      setCloudError('Sign in with Google & verify email first to sync Cloud Firestore.');
      return;
    }
    setCloudError(null);
    try {
      await saveCloudWorkspace(
        cloudUser.uid,
        {
          activeAsset,
          activeTimeframe,
          riskResetAfterMs,
          config,
          dailySchedule,
          humanMessaging,
          rebrandConfig,
          stickerConfig,
        },
        workspaceCreatedAtRef.current
      );
      for (const sig of signals.slice(0, 25)) {
        await upsertCloudSignal(cloudUser.uid, sig, signalCreatedAtMapRef.current[sig.id]);
      }
      setCloudSynced(true);
      setStatusBanner('Manually synced workspace & signal ledger to Cloud Firestore.');
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Manual cloud sync failed');
    }
  };

  const handleSignInGoogle = async () => {
    setCloudError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Google sign-in cancelled');
    }
  };

  const handleSignOutGoogle = async () => {
    await signOutFirebase();
  };

  return (
    <div className="min-h-screen bg-[#0B111E] text-slate-100">
      {/* Compact Sticky Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#0B111E]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-blue-600 font-mono text-sm font-bold text-white">
              PP
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-white">
                PocketPulse Bot Studio
              </h1>
              <p className="text-[11px] text-slate-400">
                VIP Signal Admin · Rebrander · Cloud Database
              </p>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-1 rounded-md border border-slate-800 bg-[#111827] p-0.5 text-[11px]">
            {(
              [
                { id: 'console', label: 'Signal Console', icon: Radio },
                { id: 'trainer', label: 'Strategy Trainer', icon: Cpu },
                { id: 'simulator', label: 'Bot Simulator', icon: Bot },
                { id: 'deploy', label: 'Deploy & Export', icon: Code2 },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium cursor-pointer transition ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono">
            {dailySchedule.enabled && (
              <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                24/7 AUTO-BOT
              </span>
            )}

            <span
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 ${
                telegramStatus.configured && telegramStatus.canPostMessages !== false
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : telegramStatus.configured
                  ? 'bg-rose-500/15 text-rose-300'
                  : 'bg-slate-800 text-slate-300'
              }`}
            >
              <Activity className="h-3 w-3" />
              {telegramStatus.configured
                ? `TG: @${telegramStatus.botUsername || 'Connected'}${
                    telegramStatus.channelTitle ? ` → ${telegramStatus.channelTitle}` : ''
                  }`
                : 'TG: Sandbox Mode'}
            </span>

            {headerDmButton && (
              <a
                href={headerDmButton.url}
                target="_blank"
                rel="noreferrer"
                role="button"
                className="btn-cta-shimmer inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-600/20 px-2 py-0.5 font-semibold text-emerald-200 hover:bg-emerald-600/30"
              >
                <MessageCircle className="h-3 w-3" />
                {config.dmUsername || '@TraderOnlineluter'}
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-4">
        {activeTab === 'console' && (
          <SignalConsoleView
            activeAsset={activeAsset}
            activeTimeframe={activeTimeframe}
            candles={activeCandles}
            config={config}
            dailySchedule={dailySchedule}
            humanMessaging={humanMessaging}
            rebrandConfig={rebrandConfig}
            stickerConfig={stickerConfig}
            signals={signals}
            latestSignal={latestSignal}
            riskStatus={riskStatus}
            scanResults={scanResults}
            isScanningPairs={isScanningPairs}
            customBroadcastScreenshot={customBroadcastScreenshot}
            telegramStatus={telegramStatus}
            poStatus={poStatus}
            isPoBusy={isPoBusy}
            poActionNote={poActionNote}
            cloudUser={cloudUser}
            cloudSynced={cloudSynced}
            cloudError={cloudError}
            rebrandLogs={rebrandLogs}
            stampLogs={stampLogs}
            isBroadcasting={isBroadcasting}
            isSendingGreeting={isSendingGreeting}
            isSendingProof={isSendingProof}
            isSendingDeskPost={isSendingDeskPost}
            isPostingRebrand={isPostingRebrand}
            isSyncingSource={isSyncingSource}
            isStampingPost={isStampingPost}
            isSendingDm={isSendingDm}
            isSendingSticker={isSendingSticker}
            isTriggeringNow={isTriggeringNow}
            lastAutoSignalAt={lastAutoSignalAt}
            lastAutoResultAt={lastAutoResultAt}
            lastSchedulerError={lastSchedulerError}
            statusBanner={statusBanner}
            humanStatusNote={humanStatusNote}
            rebrandStatusNote={rebrandStatusNote}
            dmStatusNote={dmStatusNote}
            stickerStatusNote={stickerStatusNote}
            onChangeAsset={setActiveAsset}
            onChangeTimeframe={setActiveTimeframe}
            onUpdateConfig={setConfig}
            onUpdateSchedule={setDailySchedule}
            onUpdateHumanMessaging={setHumanMessaging}
            onUpdateRebrandConfig={setRebrandConfig}
            onUpdateStickerConfig={setStickerConfig}
            onSetCustomBroadcastScreenshot={setCustomBroadcastScreenshot}
            onScanAllPairs={() => void handleScanAllPairs()}
            onGenerateSignal={handleGenerateSignal}
            onBroadcastSignal={() => void handleBroadcastSignal()}
            onTriggerSchedulerNow={() => void handleTriggerSchedulerNow()}
            onResolveSignal={(id, out, post) => void handleResolveSignal(id, out, post)}
            onDeleteSignal={handleDeleteSignal}
            onClearSettledSignals={handleClearSettledSignals}
            onClearSignals={handleClearSignals}
            onResetRiskGuard={() => {
              setRiskResetAfterMs(Date.now());
              setStatusBanner('Risk Guard counter manually reset.');
            }}
            onSendGreetingNow={(slot) => void handleSendGreetingNow(slot)}
            onSendProofNow={(img) => void handleSendProofNow(img)}
            onSendVipDeskPost={(txt, btn) => void handleSendVipDeskPost(txt, btn)}
            onPostRebranded={(txt, img, btn) => void handlePostRebranded(txt, img, btn)}
            onSyncSourceChannel={() => void handleSyncSourceChannel()}
            onStampExistingPost={(target) => void handleStampExistingPost(target)}
            onSendDirectMessage={(user, txt) => void handleSendDirectMessage(user, txt)}
            onSendStickerNow={(variant) => void handleSendStickerNow(variant)}
            onPoLoginCredentials={(em, pw) => void handlePoLoginCredentials(em, pw)}
            onPoConnectCookies={(ck, hint) => void handlePoConnectCookies(ck, hint)}
            onPoCaptureLiveScreenshot={() => void handlePoCaptureLiveScreenshot()}
            onPoPostLiveScreenshotToTelegram={() => void handlePoPostLiveScreenshotToTelegram()}
            onPoExecuteTrade={(dir) => void handlePoExecuteTrade(dir)}
            onPoDisconnect={() => void handlePoDisconnect()}
            onSignInGoogle={() => void handleSignInGoogle()}
            onSignOutGoogle={() => void handleSignOutGoogle()}
            onForceCloudSync={() => void handleForceCloudSync()}
            onExportBackupJson={handleExportBackupJson}
            onExportSignalsCsv={handleExportSignalsCsv}
            onRestoreBackupJson={(file) => void handleRestoreBackupJson(file)}
            onOpenTrainer={() => setActiveTab('trainer')}
          />
        )}

        {activeTab === 'trainer' && (
          <StrategyTrainerView
            candles={activeCandles}
            activeAsset={activeAsset}
            activeTimeframe={activeTimeframe}
            config={config}
            trainingResult={trainingResult}
            onChangeAsset={setActiveAsset}
            onChangeTimeframe={setActiveTimeframe}
            onUpdateConfig={setConfig}
            onRunTraining={handleRunTraining}
            onApplyCandidate={handleApplyCandidate}
          />
        )}

        {activeTab === 'simulator' && (
          <BotSimulatorView
            activeAsset={activeAsset}
            activeTimeframe={activeTimeframe}
            config={config}
            recentSignals={signals}
            lastTraining={trainingResult}
            onUpdateAsset={setActiveAsset}
            onUpdateConfig={setConfig}
            onGeneratedSignal={(sig) => {
              setSignals((prev) => [sig, ...prev].slice(0, 50));
              syncSignalToCloud(sig);
            }}
            onPostTextToChannel={handlePostTextToChannel}
          />
        )}

        {activeTab === 'deploy' && (
          <DeployExportView
            config={config}
            activeAsset={activeAsset}
            activeTimeframe={activeTimeframe}
            telegramStatus={telegramStatus}
            isTestingTelegram={isTestingTelegram}
            testTelegramNote={testTelegramNote}
            onRefreshStatus={() => void refreshTelegramStatus()}
            onTestTelegram={() => void handleTestTelegram()}
          />
        )}
      </main>
    </div>
  );
}

export default App;
