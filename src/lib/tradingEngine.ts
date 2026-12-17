export type Timeframe = 'M1' | 'M3' | 'M5';
export type SignalDirection = 'CALL' | 'PUT';
export type SignalOutcome = 'WIN' | 'MTG_WIN' | 'LOSS' | 'PENDING';
export type BotLanguage = 'en' | 'hinglish';
export type MarketRegime = 'TRENDING' | 'REVERSAL' | 'CHOPPY';
export type SetupGrade = 'A+ SNIPER' | 'B SETUP' | 'CHOPPY (SKIP)';

export interface AssetInfo {
  symbol: string;
  label: string;
  category: 'OTC Forex' | 'Crypto' | 'Commodities';
  basePrice: number;
  pip: number;
  decimals: number;
  payout: number;
}

export const POCKET_ASSETS: AssetInfo[] = [
  {
    symbol: 'EUR/USD OTC',
    label: 'EUR/USD OTC',
    category: 'OTC Forex',
    basePrice: 1.0842,
    pip: 0.0001,
    decimals: 5,
    payout: 92,
  },
  {
    symbol: 'GBP/USD OTC',
    label: 'GBP/USD OTC',
    category: 'OTC Forex',
    basePrice: 1.2674,
    pip: 0.0001,
    decimals: 5,
    payout: 92,
  },
  {
    symbol: 'USD/JPY OTC',
    label: 'USD/JPY OTC',
    category: 'OTC Forex',
    basePrice: 152.42,
    pip: 0.01,
    decimals: 3,
    payout: 90,
  },
  {
    symbol: 'AUD/CAD OTC',
    label: 'AUD/CAD OTC',
    category: 'OTC Forex',
    basePrice: 0.8965,
    pip: 0.0001,
    decimals: 5,
    payout: 91,
  },
  {
    symbol: 'BTC/USD',
    label: 'Bitcoin (BTC/USD)',
    category: 'Crypto',
    basePrice: 96420.0,
    pip: 18.0,
    decimals: 2,
    payout: 88,
  },
  {
    symbol: 'XAU/USD OTC',
    label: 'Gold (XAU/USD OTC)',
    category: 'Commodities',
    basePrice: 2684.5,
    pip: 0.45,
    decimals: 2,
    payout: 89,
  },
];

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface StrategyWeights {
  ema: number;
  rsi: number;
  macd: number;
  bb: number;
  stoch: number;
}

export interface RiskManagementConfig {
  dailyStopLossEnabled: boolean;
  dailyStopLossAmount: number;
  dailyTakeProfitEnabled: boolean;
  dailyTakeProfitAmount: number;
  coolDownEnabled: boolean;
  maxConsecutiveLosses: number;
  coolDownMinutes: number;
}

export const DEFAULT_RISK_MANAGEMENT: RiskManagementConfig = {
  dailyStopLossEnabled: true,
  dailyStopLossAmount: 200,
  dailyTakeProfitEnabled: true,
  dailyTakeProfitAmount: 300,
  coolDownEnabled: true,
  maxConsecutiveLosses: 3,
  coolDownMinutes: 15,
};

export interface CompoundingConfig {
  accountBalance: number;
  baseRiskPct: number;
  martingaleSteps: number;
  martingaleMultiplier: number;
  compoundingSessions: number;
  reinvestProfitPct: number;
  winsPerSession: number;
}

export const DEFAULT_COMPOUNDING_CONFIG: CompoundingConfig = {
  accountBalance: 500,
  baseRiskPct: 2,
  martingaleSteps: 2,
  martingaleMultiplier: 2.15,
  compoundingSessions: 5,
  reinvestProfitPct: 100,
  winsPerSession: 3,
};

export interface StrategyConfig {
  id: string;
  name: string;
  rsiPeriod: number;
  rsiOverbought: number;
  rsiOversold: number;
  emaFast: number;
  emaSlow: number;
  bbPeriod: number;
  bbStdDev: number;
  weights: StrategyWeights;
  minConfidence: number;
  useMartingale: boolean;
  stakeAmount: number;
  riskManagement?: RiskManagementConfig;
  compounding?: CompoundingConfig;
  language: BotLanguage;
  channelFooter: string;
  brokerJoinUrl?: string;
  brokerButtonEnabled?: boolean;
  brokerButtonText?: string;
  dmUsername?: string;
  dmButtonEnabled?: boolean;
  dmButtonText?: string;
  trainedAt?: string;
}

export const DEFAULT_POCKET_JOIN_URL =
  'https://u3.shortink.io/register?utm_campaign=835982&utm_source=affiliate&utm_medium=sr&a=YlWkAytunkMEFO&al=1768074&ac=bhaibillionaire&cid=958887&code=50START';

export const DEFAULT_POCKET_BUTTON_TEXT = '🚀 Trade 50START';
export const DEFAULT_DM_USERNAME = '@TraderOnlineluter';
export const DEFAULT_DM_BUTTON_TEXT = '💬 DM @TraderOnlineluter';

export const DEFAULT_STRATEGY_CONFIG: StrategyConfig = {
  id: 'default-balanced',
  name: 'Balanced OTC Momentum',
  rsiPeriod: 14,
  rsiOverbought: 70,
  rsiOversold: 30,
  emaFast: 9,
  emaSlow: 21,
  bbPeriod: 20,
  bbStdDev: 2,
  weights: {
    ema: 2.0,
    rsi: 2.0,
    macd: 1.5,
    bb: 1.5,
    stoch: 1.0,
  },
  minConfidence: 68,
  useMartingale: true,
  stakeAmount: 25,
  riskManagement: { ...DEFAULT_RISK_MANAGEMENT },
  compounding: { ...DEFAULT_COMPOUNDING_CONFIG },
  language: 'hinglish',
  channelFooter: 'VIP Trading Desk · Risk Manage Karo',
  brokerJoinUrl: DEFAULT_POCKET_JOIN_URL,
  brokerButtonEnabled: true,
  brokerButtonText: DEFAULT_POCKET_BUTTON_TEXT,
  dmUsername: DEFAULT_DM_USERNAME,
  dmButtonEnabled: true,
  dmButtonText: DEFAULT_DM_BUTTON_TEXT,
};

export function getEffectiveRiskConfig(config: StrategyConfig): RiskManagementConfig {
  const raw = config.riskManagement;
  const clamp = (val: unknown, fallback: number, min: number, max: number) => {
    const parsed = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
    return Math.min(max, Math.max(min, parsed));
  };

  return {
    dailyStopLossEnabled:
      typeof raw?.dailyStopLossEnabled === 'boolean'
        ? raw.dailyStopLossEnabled
        : DEFAULT_RISK_MANAGEMENT.dailyStopLossEnabled,
    dailyStopLossAmount: Number(
      clamp(raw?.dailyStopLossAmount, DEFAULT_RISK_MANAGEMENT.dailyStopLossAmount, 10, 50000).toFixed(2)
    ),
    dailyTakeProfitEnabled:
      typeof raw?.dailyTakeProfitEnabled === 'boolean'
        ? raw.dailyTakeProfitEnabled
        : DEFAULT_RISK_MANAGEMENT.dailyTakeProfitEnabled,
    dailyTakeProfitAmount: Number(
      clamp(raw?.dailyTakeProfitAmount, DEFAULT_RISK_MANAGEMENT.dailyTakeProfitAmount, 10, 100000).toFixed(2)
    ),
    coolDownEnabled:
      typeof raw?.coolDownEnabled === 'boolean'
        ? raw.coolDownEnabled
        : DEFAULT_RISK_MANAGEMENT.coolDownEnabled,
    maxConsecutiveLosses: Math.round(
      clamp(raw?.maxConsecutiveLosses, DEFAULT_RISK_MANAGEMENT.maxConsecutiveLosses, 1, 10)
    ),
    coolDownMinutes: Math.round(
      clamp(raw?.coolDownMinutes, DEFAULT_RISK_MANAGEMENT.coolDownMinutes, 1, 240)
    ),
  };
}

export function sanitizeHttpUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

export interface TelegramInlineKeyboardMarkup {
  inline_keyboard: Array<Array<{ text: string; url: string }>>;
}

export function getBrokerInlineButton(
  config: StrategyConfig
): { text: string; url: string } | null {
  if (config.brokerButtonEnabled === false) return null;
  const url = sanitizeHttpUrl(config.brokerJoinUrl);
  if (!url) return null;
  const text = (config.brokerButtonText ?? '').trim() || DEFAULT_POCKET_BUTTON_TEXT;
  return { text: text.slice(0, 64), url };
}

export function normalizeTelegramUsername(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\/t\.me\//i, '')
    .replace(/^@+/, '')
    .replace(/[^A-Za-z0-9_]/g, '');
  if (cleaned.length < 3 || cleaned.length > 64) return '';
  return cleaned;
}

export function getDmInlineButton(
  config: StrategyConfig
): { text: string; url: string } | null {
  if (config.dmButtonEnabled === false) return null;
  const handle = normalizeTelegramUsername(config.dmUsername ?? DEFAULT_DM_USERNAME);
  if (!handle) return null;
  const text = (config.dmButtonText ?? '').trim() || `💬 DM @${handle}`;
  return {
    text: text.slice(0, 64),
    url: `https://t.me/${handle}`,
  };
}

export function buildTelegramInlineKeyboard(
  config: StrategyConfig
): TelegramInlineKeyboardMarkup | undefined {
  const row: Array<{ text: string; url: string }> = [];
  const brokerBtn = getBrokerInlineButton(config);
  if (brokerBtn) row.push(brokerBtn);
  const dmBtn = getDmInlineButton(config);
  if (dmBtn) row.push(dmBtn);
  if (row.length === 0) return undefined;
  return {
    inline_keyboard: [row],
  };
}

export interface IndicatorSnapshot {
  emaFast: number;
  emaSlow: number;
  rsi: number;
  macdHist: number;
  bbUpper: number;
  bbLower: number;
  bbMiddle: number;
  stochK: number;
  stochD: number;
  atrPct?: number;
  marketRegime?: MarketRegime;
}

export interface TradingSignal {
  id: string;
  asset: string;
  timeframe: Timeframe;
  direction: SignalDirection;
  entryPrice: number;
  confidence: number;
  timestamp: number;
  entryTimeUtc: string;
  martingaleTimeUtc: string;
  payout: number;
  reasons: string[];
  indicators: IndicatorSnapshot;
  outcome: SignalOutcome;
  profitDelta: number;
  candleIndex?: number;
  sentToTelegram?: boolean;
  chartScreenshotUrl?: string;
  telegramMessageId?: number;
  resultTelegramMessageId?: number;
  exitPrice?: number;
  resultPostedToTelegram?: boolean;
  poTradeExecuted?: boolean;
  poTradeNote?: string;
  poAccountType?: string;
}

export interface DailyScheduleConfig {
  enabled: boolean;
  mode24x7?: boolean;
  startHourUtc: number;
  endHourUtc: number;
  maxSignalsPerDay: number;
  attachChartScreenshot: boolean;
  useLivePocketOptionScreenshot?: boolean;
  autoTradeOnPocketOption?: boolean;
  allowRealAccountTrading?: boolean;
  strictRealAccountOnly?: boolean;
  strictMarketMatch?: boolean;
  sniperFilterEnabled?: boolean;
  autoPostResult: boolean;
  autoScanBestPair?: boolean;
  intervalMinutes: 1 | 3 | 5;
  sentTodayCount: number;
  sentTodayDate: string;
}

export const DEFAULT_DAILY_SCHEDULE: DailyScheduleConfig = {
  enabled: true,
  mode24x7: true,
  startHourUtc: 0,
  endHourUtc: 23,
  maxSignalsPerDay: 480,
  attachChartScreenshot: true,
  useLivePocketOptionScreenshot: true,
  autoTradeOnPocketOption: true,
  allowRealAccountTrading: true,
  strictRealAccountOnly: true,
  strictMarketMatch: true,
  sniperFilterEnabled: true,
  autoPostResult: true,
  autoScanBestPair: true,
  intervalMinutes: 1,
  sentTodayCount: 0,
  sentTodayDate: new Date().toISOString().slice(0, 10),
};

export function isWithinDailySchedule(
  schedule: DailyScheduleConfig,
  now = new Date()
): boolean {
  if (!schedule.enabled) return false;
  if (schedule.mode24x7) return true;
  const todayUtc = now.toISOString().slice(0, 10);
  const countToday = schedule.sentTodayDate === todayUtc ? schedule.sentTodayCount : 0;
  if (countToday >= schedule.maxSignalsPerDay) return false;

  const hour = now.getUTCHours();
  if (schedule.startHourUtc <= schedule.endHourUtc) {
    return hour >= schedule.startHourUtc && hour <= schedule.endHourUtc;
  }
  return hour >= schedule.startHourUtc || hour <= schedule.endHourUtc;
}

export interface BacktestTrade {
  candleIndex: number;
  time: number;
  direction: SignalDirection;
  entryPrice: number;
  exitPrice: number;
  confidence: number;
  outcome: Exclude<SignalOutcome, 'PENDING'>;
  profit: number;
}

export interface BacktestResult {
  totalSignals: number;
  directWins: number;
  martingaleWins: number;
  losses: number;
  winRate: number;
  directWinRate: number;
  profitFactor: number;
  netProfit: number;
  maxDrawdown: number;
  skippedByRiskGuard: number;
  equityCurve: number[];
  trades: BacktestTrade[];
}

export type RiskGuardReason =
  | 'NONE'
  | 'DAILY_STOP_LOSS'
  | 'DAILY_TAKE_PROFIT'
  | 'CONSECUTIVE_LOSS_COOLDOWN';

export interface RiskGuardStatus {
  blocked: boolean;
  reason: RiskGuardReason;
  dailyPnl: number;
  dailyStopLossAmount: number;
  dailyTakeProfitAmount: number;
  consecutiveLosses: number;
  maxConsecutiveLosses: number;
  coolDownRemainingMs: number;
  coolDownUntilUtc: string | null;
  message: string;
}

export function evaluateRiskGuardState(
  signals: TradingSignal[],
  config: StrategyConfig,
  nowMs: number = Date.now(),
  riskResetAfterMs: number = 0
): RiskGuardStatus {
  const risk = getEffectiveRiskConfig(config);
  const todayUtc = new Date(nowMs).toISOString().slice(0, 10);

  const activeResolved = signals
    .filter((s) => s.outcome !== 'PENDING' && s.timestamp >= riskResetAfterMs)
    .slice()
    .sort((a, b) => b.timestamp - a.timestamp);

  const todayResolved = activeResolved.filter(
    (s) => new Date(s.timestamp).toISOString().slice(0, 10) === todayUtc
  );
  const dailyPnl = Number(
    todayResolved.reduce((acc, s) => acc + s.profitDelta, 0).toFixed(2)
  );

  let consecutiveLosses = 0;
  for (const sig of activeResolved) {
    if (sig.outcome === 'LOSS') {
      consecutiveLosses += 1;
    } else {
      break;
    }
  }

  const newestLossMs = activeResolved[0]?.outcome === 'LOSS' ? activeResolved[0].timestamp : 0;
  const coolDownDurationMs = risk.coolDownMinutes * 60_000;
  const coolDownUntilMs =
    consecutiveLosses >= risk.maxConsecutiveLosses && newestLossMs > 0
      ? newestLossMs + coolDownDurationMs
      : 0;
  const coolDownRemainingMs =
    coolDownUntilMs > nowMs ? Math.max(0, coolDownUntilMs - nowMs) : 0;
  const coolDownUntilUtc =
    coolDownRemainingMs > 0 ? formatUtcTime(Math.ceil(coolDownUntilMs / 1000)) : null;

  if (risk.dailyStopLossEnabled && dailyPnl <= -risk.dailyStopLossAmount) {
    return {
      blocked: true,
      reason: 'DAILY_STOP_LOSS',
      dailyPnl,
      dailyStopLossAmount: risk.dailyStopLossAmount,
      dailyTakeProfitAmount: risk.dailyTakeProfitAmount,
      consecutiveLosses,
      maxConsecutiveLosses: risk.maxConsecutiveLosses,
      coolDownRemainingMs,
      coolDownUntilUtc,
      message: `Daily stop-loss reached (-$${Math.abs(dailyPnl).toFixed(2)} / -$${risk.dailyStopLossAmount.toFixed(0)} UTC limit). Auto-signals paused until next UTC day or manual reset.`,
    };
  }

  if (risk.dailyTakeProfitEnabled && dailyPnl >= risk.dailyTakeProfitAmount) {
    return {
      blocked: true,
      reason: 'DAILY_TAKE_PROFIT',
      dailyPnl,
      dailyStopLossAmount: risk.dailyStopLossAmount,
      dailyTakeProfitAmount: risk.dailyTakeProfitAmount,
      consecutiveLosses,
      maxConsecutiveLosses: risk.maxConsecutiveLosses,
      coolDownRemainingMs,
      coolDownUntilUtc,
      message: `Daily profit target locked (+$${dailyPnl.toFixed(2)} / +$${risk.dailyTakeProfitAmount.toFixed(0)} UTC target). Auto-signals paused to protect profits until next UTC day or manual reset.`,
    };
  }

  if (
    risk.coolDownEnabled &&
    consecutiveLosses >= risk.maxConsecutiveLosses &&
    coolDownRemainingMs > 0
  ) {
    const minsLeft = Math.max(1, Math.ceil(coolDownRemainingMs / 60_000));
    return {
      blocked: true,
      reason: 'CONSECUTIVE_LOSS_COOLDOWN',
      dailyPnl,
      dailyStopLossAmount: risk.dailyStopLossAmount,
      dailyTakeProfitAmount: risk.dailyTakeProfitAmount,
      consecutiveLosses,
      maxConsecutiveLosses: risk.maxConsecutiveLosses,
      coolDownRemainingMs,
      coolDownUntilUtc,
      message: `Cool-down active after ${consecutiveLosses} consecutive losses (${minsLeft}m left until ${coolDownUntilUtc} UTC).`,
    };
  }

  return {
    blocked: false,
    reason: 'NONE',
    dailyPnl,
    dailyStopLossAmount: risk.dailyStopLossAmount,
    dailyTakeProfitAmount: risk.dailyTakeProfitAmount,
    consecutiveLosses,
    maxConsecutiveLosses: risk.maxConsecutiveLosses,
    coolDownRemainingMs: 0,
    coolDownUntilUtc: null,
    message: 'Risk rules clear',
  };
}

export interface TrainingCandidate {
  rank: number;
  label: string;
  config: StrategyConfig;
  backtest: BacktestResult;
  score: number;
}

export interface TrainingResult {
  asset: string;
  timeframe: Timeframe;
  candleCount: number;
  baseline: BacktestResult;
  bestCandidate: TrainingCandidate;
  candidates: TrainingCandidate[];
  trainedAt: string;
}

export function getAssetInfo(symbol: string): AssetInfo {
  return POCKET_ASSETS.find((a) => a.symbol === symbol) ?? POCKET_ASSETS[0];
}

export function getTimeframeSeconds(timeframe: Timeframe): number {
  if (timeframe === 'M1') return 60;
  if (timeframe === 'M3') return 180;
  return 300;
}

export function formatUtcTime(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function formatPrice(price: number, decimals: number): string {
  return price.toFixed(decimals);
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateCandles(
  assetSymbol: string,
  timeframe: Timeframe,
  count = 160,
  seedOffset = 0,
  anchorNowSeconds = 1765450000
): Candle[] {
  const asset = getAssetInfo(assetSymbol);
  const stepSec = getTimeframeSeconds(timeframe);
  const seed = hashString(`${assetSymbol}:${timeframe}:${seedOffset}`);
  const rng = createRng(seed);

  const alignedEnd = Math.floor(anchorNowSeconds / stepSec) * stepSec;
  const startTime = alignedEnd - (count - 1) * stepSec;

  const candles: Candle[] = [];
  let price = asset.basePrice;
  let momentum = 0;
  const meanAnchor = asset.basePrice;

  for (let i = 0; i < count; i++) {
    const wave = Math.sin(i / 7.5) * 0.42 + Math.cos(i / 17.0) * 0.25;
    const reversion = ((meanAnchor - price) / (asset.pip * 40)) * 0.35;
    const noise = (rng() - 0.5) * 1.45;

    momentum = momentum * 0.48 + (wave * 0.55 + reversion * 0.5 + noise) * 0.62;
    const bodyDelta = momentum * asset.pip * 4.2;

    const open = price;
    const close = Number((open + bodyDelta).toFixed(asset.decimals));
    const upperWick = (0.25 + rng() * 1.15) * asset.pip * 3.1;
    const lowerWick = (0.25 + rng() * 1.15) * asset.pip * 3.1;
    const high = Number((Math.max(open, close) + upperWick).toFixed(asset.decimals));
    const low = Number((Math.min(open, close) - lowerWick).toFixed(asset.decimals));
    const volume = Math.round(140 + Math.abs(momentum) * 95 + rng() * 120);

    candles.push({
      time: startTime + i * stepSec,
      open,
      high,
      low,
      close,
      volume,
    });

    price = close;
  }

  return candles;
}

export function appendNextCandle(
  candles: Candle[],
  assetSymbol: string,
  timeframe: Timeframe
): Candle[] {
  const asset = getAssetInfo(assetSymbol);
  const stepSec = getTimeframeSeconds(timeframe);
  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2] ?? last;
  const rng = createRng(hashString(`${assetSymbol}:${last.time}:${last.close}`));

  const recentSlope = (last.close - prev.close) / asset.pip;
  const meanPull = ((asset.basePrice - last.close) / (asset.pip * 45)) * 0.4;
  const wave = Math.sin(candles.length / 7.5) * 0.45;
  const shock = (rng() - 0.5) * 1.5;

  const deltaPips = recentSlope * 0.28 + meanPull + wave * 1.4 + shock * 3.2;
  const open = last.close;
  const close = Number((open + deltaPips * asset.pip).toFixed(asset.decimals));
  const high = Number((Math.max(open, close) + (0.3 + rng()) * asset.pip * 2.8).toFixed(asset.decimals));
  const low = Number((Math.min(open, close) - (0.3 + rng()) * asset.pip * 2.8).toFixed(asset.decimals));

  return [
    ...candles.slice(1),
    {
      time: last.time + stepSec,
      open,
      high,
      low,
      close,
      volume: Math.round(150 + rng() * 180),
    },
  ];
}

export function calculateEMA(values: number[], period: number): number[] {
  if (values.length === 0) return [];
  const k = 2 / (Math.max(1, period) + 1);
  const ema: number[] = [values[0]];
  for (let i = 1; i < values.length; i++) {
    ema.push(values[i] * k + ema[i - 1] * (1 - k));
  }
  return ema;
}

export function calculateRSI(closes: number[], period = 14): number[] {
  const rsi: number[] = new Array(closes.length).fill(50);
  if (closes.length <= period) return rsi;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  rsi[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    if (avgLoss === 0) {
      rsi[i] = 100;
    } else {
      const rs = avgGain / avgLoss;
      rsi[i] = 100 - 100 / (1 + rs);
    }
  }
  return rsi;
}

export function calculateBollingerBands(
  closes: number[],
  period = 20,
  stdDev = 2
): { upper: number[]; middle: number[]; lower: number[] } {
  const upper: number[] = [];
  const middle: number[] = [];
  const lower: number[] = [];

  for (let i = 0; i < closes.length; i++) {
    const start = Math.max(0, i - period + 1);
    const slice = closes.slice(start, i + 1);
    const mean = slice.reduce((acc, v) => acc + v, 0) / slice.length;
    const variance =
      slice.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / slice.length;
    const sd = Math.sqrt(variance);
    middle.push(mean);
    upper.push(mean + stdDev * sd);
    lower.push(mean - stdDev * sd);
  }

  return { upper, middle, lower };
}

export function calculateMACD(closes: number[]): {
  macd: number[];
  signal: number[];
  histogram: number[];
} {
  const ema12 = calculateEMA(closes, 12);
  const ema26 = calculateEMA(closes, 26);
  const macd = closes.map((_, i) => ema12[i] - ema26[i]);
  const signal = calculateEMA(macd, 9);
  const histogram = macd.map((val, i) => val - signal[i]);
  return { macd, signal, histogram };
}

export function calculateStochastic(
  candles: Candle[],
  kPeriod = 14,
  dPeriod = 3
): { k: number[]; d: number[] } {
  const k: number[] = [];
  for (let i = 0; i < candles.length; i++) {
    const start = Math.max(0, i - kPeriod + 1);
    const slice = candles.slice(start, i + 1);
    const highest = Math.max(...slice.map((c) => c.high));
    const lowest = Math.min(...slice.map((c) => c.low));
    const range = highest - lowest;
    const val = range === 0 ? 50 : ((candles[i].close - lowest) / range) * 100;
    k.push(val);
  }

  const d: number[] = [];
  for (let i = 0; i < k.length; i++) {
    const start = Math.max(0, i - dPeriod + 1);
    const slice = k.slice(start, i + 1);
    d.push(slice.reduce((acc, v) => acc + v, 0) / slice.length);
  }

  return { k, d };
}

export interface ComputedSeries {
  closes: number[];
  emaFast: number[];
  emaSlow: number[];
  rsi: number[];
  bb: { upper: number[]; middle: number[]; lower: number[] };
  macd: { macd: number[]; signal: number[]; histogram: number[] };
  stoch: { k: number[]; d: number[] };
}

export function computeIndicatorSeries(
  candles: Candle[],
  config: StrategyConfig
): ComputedSeries {
  const closes = candles.map((c) => c.close);
  return {
    closes,
    emaFast: calculateEMA(closes, config.emaFast),
    emaSlow: calculateEMA(closes, config.emaSlow),
    rsi: calculateRSI(closes, config.rsiPeriod),
    bb: calculateBollingerBands(closes, config.bbPeriod, config.bbStdDev),
    macd: calculateMACD(closes),
    stoch: calculateStochastic(candles, 14, 3),
  };
}

export function classifySetupGrade(
  confidence: number,
  minConfidence: number,
  marketRegime?: MarketRegime
): SetupGrade {
  if (marketRegime === 'CHOPPY' || confidence < Math.max(54, minConfidence - 8)) {
    return 'CHOPPY (SKIP)';
  }
  if (confidence >= Math.max(minConfidence + 4, 72)) {
    return 'A+ SNIPER';
  }
  return confidence >= minConfidence ? 'B SETUP' : 'CHOPPY (SKIP)';
}

export function evaluateSignalAt(
  candles: Candle[],
  index: number,
  config: StrategyConfig,
  _assetSymbol: string,
  _timeframe: Timeframe,
  precomputed?: ComputedSeries
): {
  direction: SignalDirection | null;
  confidence: number;
  reasons: string[];
  indicators: IndicatorSnapshot;
} {
  const series = precomputed ?? computeIndicatorSeries(candles, config);
  const candle = candles[index];
  const prevCandle = candles[Math.max(0, index - 1)];

  const emaF = series.emaFast[index];
  const emaS = series.emaSlow[index];
  const prevEmaF = series.emaFast[Math.max(0, index - 1)];
  const prevEmaS = series.emaSlow[Math.max(0, index - 1)];

  const rsi = series.rsi[index];
  const prevRsi = series.rsi[Math.max(0, index - 1)];
  const macdHist = series.macd.histogram[index];
  const prevMacdHist = series.macd.histogram[Math.max(0, index - 1)];
  const bbUpper = series.bb.upper[index];
  const bbLower = series.bb.lower[index];
  const bbMiddle = series.bb.middle[index];
  const stochK = series.stoch.k[index];
  const stochD = series.stoch.d[index];

  // ATR(14) + candle solidity + 5-bar directional alignment to catch flat/choppy markets
  const atrWindowStart = Math.max(1, index - 13);
  let trSum = 0;
  let trCount = 0;
  for (let j = atrWindowStart; j <= index; j++) {
    const c = candles[j];
    const p = candles[j - 1];
    const tr = Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close));
    trSum += tr;
    trCount += 1;
  }
  const atr = trCount > 0 ? trSum / trCount : Math.max(0, candle.high - candle.low);
  const atrPct = candle.close > 0 ? Number(((atr / candle.close) * 100).toFixed(4)) : 0;

  const recentStart = Math.max(0, index - 5);
  let bodyRatioSum = 0;
  let flips = 0;
  let prevDir = 0;
  let recentCount = 0;
  for (let j = recentStart; j <= index; j++) {
    const bar = candles[j];
    const range = Math.max(1e-9, bar.high - bar.low);
    bodyRatioSum += Math.abs(bar.close - bar.open) / range;
    const dir = bar.close > bar.open ? 1 : bar.close < bar.open ? -1 : 0;
    if (dir !== 0 && prevDir !== 0 && dir !== prevDir) {
      flips += 1;
    }
    if (dir !== 0) prevDir = dir;
    recentCount += 1;
  }
  const avgBodyRatio = recentCount > 0 ? bodyRatioSum / recentCount : 0.5;
  const emaGapPct = emaS > 0 ? (Math.abs(emaF - emaS) / emaS) * 100 : 0;

  let callScore = 0;
  let putScore = 0;
  let callSignalsCount = 0;
  let putSignalsCount = 0;
  const maxPossible =
    config.weights.ema +
    config.weights.rsi +
    config.weights.macd +
    config.weights.bb +
    config.weights.stoch;

  const callReasons: string[] = [];
  const putReasons: string[] = [];

  if (emaF > emaS && (prevEmaF <= prevEmaS || emaF - prevEmaF > 0)) {
    callScore += config.weights.ema;
    callSignalsCount += 1;
    callReasons.push(`EMA(${config.emaFast}/${config.emaSlow}) bullish slope`);
  } else if (emaF < emaS && (prevEmaF >= prevEmaS || emaF - prevEmaF < 0)) {
    putScore += config.weights.ema;
    putSignalsCount += 1;
    putReasons.push(`EMA(${config.emaFast}/${config.emaSlow}) bearish slope`);
  }

  if (rsi <= config.rsiOversold || (rsi < 44 && rsi > prevRsi + 1.5)) {
    callScore += config.weights.rsi;
    callSignalsCount += 1;
    callReasons.push(`RSI(${rsi.toFixed(1)}) oversold recovery`);
  } else if (rsi >= config.rsiOverbought || (rsi > 56 && rsi < prevRsi - 1.5)) {
    putScore += config.weights.rsi;
    putSignalsCount += 1;
    putReasons.push(`RSI(${rsi.toFixed(1)}) overbought rejection`);
  }

  if (macdHist > 0 && macdHist > prevMacdHist) {
    callScore += config.weights.macd;
    callSignalsCount += 1;
    callReasons.push('MACD histogram rising');
  } else if (macdHist < 0 && macdHist < prevMacdHist) {
    putScore += config.weights.macd;
    putSignalsCount += 1;
    putReasons.push('MACD histogram falling');
  }

  const bbReversalCall = candle.low <= bbLower;
  const bbReversalPut = candle.high >= bbUpper;
  if (bbReversalCall || (candle.close < bbMiddle && candle.close > candle.open)) {
    callScore += config.weights.bb;
    callSignalsCount += 1;
    callReasons.push('Lower Bollinger Band bounce');
  } else if (bbReversalPut || (candle.close > bbMiddle && candle.close < candle.open)) {
    putScore += config.weights.bb;
    putSignalsCount += 1;
    putReasons.push('Upper Bollinger Band rejection');
  }

  if (stochK > stochD && stochK < 45) {
    callScore += config.weights.stoch;
    callSignalsCount += 1;
    callReasons.push(`Stoch(${stochK.toFixed(0)}) bullish cross`);
  } else if (stochK < stochD && stochK > 55) {
    putScore += config.weights.stoch;
    putSignalsCount += 1;
    putReasons.push(`Stoch(${stochK.toFixed(0)}) bearish cross`);
  }

  const candleBullish = candle.close > prevCandle.close;
  if (candleBullish) callScore += 0.25;
  else putScore += 0.25;

  const netDiff = Math.abs(callScore - putScore);
  const winnerScore = Math.max(callScore, putScore);
  const winnerSignalsCount = callScore >= putScore ? callSignalsCount : putSignalsCount;

  const isLowBodyChop = avgBodyRatio < 0.26 && flips >= 3;
  const isWeakConfluence = netDiff < maxPossible * 0.16 || winnerSignalsCount < 2;
  const isReversalSetup =
    (callScore > putScore && (bbReversalCall || rsi <= config.rsiOversold)) ||
    (putScore > callScore && (bbReversalPut || rsi >= config.rsiOverbought));

  const marketRegime: MarketRegime =
    isLowBodyChop || (isWeakConfluence && emaGapPct < 0.008 && !isReversalSetup)
      ? 'CHOPPY'
      : isReversalSetup
      ? 'REVERSAL'
      : 'TRENDING';

  const rawRatio = maxPossible > 0 ? (winnerScore + netDiff * 0.35) / (maxPossible * 1.2) : 0;
  let confidence = Math.min(96, Math.max(50, Math.round(48 + rawRatio * 49)));

  if (marketRegime === 'CHOPPY') {
    confidence = Math.min(Math.max(48, config.minConfidence - 8), Math.max(48, confidence - 12));
  } else if (winnerSignalsCount >= 3 && netDiff >= maxPossible * 0.35 && avgBodyRatio >= 0.42) {
    confidence = Math.min(96, confidence + 3);
  }

  const direction: SignalDirection | null =
    callScore === putScore ? null : callScore > putScore ? 'CALL' : 'PUT';

  const reasons = [...(direction === 'CALL' ? callReasons : putReasons)];
  if (marketRegime === 'TRENDING' && winnerSignalsCount >= 2) {
    reasons.push(`Trend confluence (${winnerSignalsCount}/5 aligned · ATR ${atrPct.toFixed(3)}%)`);
  } else if (marketRegime === 'REVERSAL' && winnerSignalsCount >= 2) {
    reasons.push(`Mean-reversion snap (${winnerSignalsCount}/5 aligned)`);
  } else if (marketRegime === 'CHOPPY') {
    reasons.push('Choppy / low-conviction price action');
  }

  const indicators: IndicatorSnapshot = {
    emaFast: emaF,
    emaSlow: emaS,
    rsi,
    macdHist,
    bbUpper,
    bbLower,
    bbMiddle,
    stochK,
    stochD,
    atrPct,
    marketRegime,
  };

  return {
    direction,
    confidence,
    reasons,
    indicators,
  };
}

let signalSequenceCounter = 0;

export function buildSignalFromCandle(
  candles: Candle[],
  config: StrategyConfig,
  assetSymbol: string,
  timeframe: Timeframe,
  forceDirection = false
): TradingSignal {
  const index = candles.length - 1;
  const asset = getAssetInfo(assetSymbol);
  const stepSec = getTimeframeSeconds(timeframe);
  const evalResult = evaluateSignalAt(candles, index, config, assetSymbol, timeframe);
  const direction: SignalDirection =
    evalResult.direction ?? (evalResult.indicators.rsi <= 50 ? 'CALL' : 'PUT');

  const currentCandle = candles[index];
  const entryUnix = currentCandle.time + stepSec;
  const mtgUnix = entryUnix + stepSec;
  signalSequenceCounter += 1;
  const uniqueSuffix = `${Date.now().toString(36)}${signalSequenceCounter.toString(36)}`;

  return {
    id: `sig-${assetSymbol.replace(/[^A-Z0-9]/gi, '')}-${entryUnix}-${Math.round(
      evalResult.confidence
    )}-${uniqueSuffix}`,
    asset: asset.symbol,
    timeframe,
    direction,
    entryPrice: currentCandle.close,
    confidence: forceDirection
      ? Math.max(evalResult.confidence, config.minConfidence)
      : evalResult.confidence,
    timestamp: Date.now(),
    entryTimeUtc: formatUtcTime(entryUnix),
    martingaleTimeUtc: formatUtcTime(mtgUnix),
    payout: asset.payout,
    reasons:
      evalResult.reasons.length > 0
        ? evalResult.reasons
        : [`${direction} momentum alignment on ${timeframe}`],
    indicators: evalResult.indicators,
    outcome: 'PENDING',
    profitDelta: 0,
    candleIndex: index,
    sentToTelegram: false,
  };
}

export function runBacktest(
  candles: Candle[],
  config: StrategyConfig,
  assetSymbol: string,
  timeframe: Timeframe
): BacktestResult {
  const asset = getAssetInfo(assetSymbol);
  const series = computeIndicatorSeries(candles, config);
  const payoutRatio = asset.payout / 100;
  const stake = config.stakeAmount;
  const risk = getEffectiveRiskConfig(config);
  const stepSeconds = getTimeframeSeconds(timeframe);

  let directWins = 0;
  let martingaleWins = 0;
  let losses = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let runningEquity = 0;
  let peakEquity = 0;
  let maxDrawdown = 0;
  let skippedByRiskGuard = 0;

  let currentDayKey = '';
  let dailyPnl = 0;
  let consecutiveLosses = 0;
  let coolDownUntilIndex = -1;

  const equityCurve: number[] = [0];
  const trades: BacktestTrade[] = [];

  const startIdx = Math.min(35, Math.max(10, Math.floor(candles.length * 0.2)));
  let i = startIdx;

  while (i < candles.length - 2) {
    const candleDay = new Date(candles[i].time * 1000).toISOString().slice(0, 10);
    if (candleDay !== currentDayKey) {
      currentDayKey = candleDay;
      dailyPnl = 0;
    }

    const evalRes = evaluateSignalAt(candles, i, config, assetSymbol, timeframe, series);
    if (!evalRes.direction || evalRes.confidence < config.minConfidence) {
      i += 1;
      continue;
    }

    const stopLossHit = risk.dailyStopLossEnabled && dailyPnl <= -risk.dailyStopLossAmount;
    const takeProfitHit = risk.dailyTakeProfitEnabled && dailyPnl >= risk.dailyTakeProfitAmount;
    const inCoolDown = risk.coolDownEnabled && i < coolDownUntilIndex;
    if (stopLossHit || takeProfitHit || inCoolDown) {
      skippedByRiskGuard += 1;
      i += 1;
      continue;
    }

    const entryPrice = candles[i].close;
    const nextClose = candles[i + 1].close;
    const directWon =
      evalRes.direction === 'CALL' ? nextClose > entryPrice : nextClose < entryPrice;

    let outcome: Exclude<SignalOutcome, 'PENDING'>;
    let profit = 0;
    let exitPrice = nextClose;

    if (directWon) {
      outcome = 'WIN';
      profit = Number((stake * payoutRatio).toFixed(2));
      directWins += 1;
      grossProfit += profit;
      i += 2;
    } else if (config.useMartingale) {
      const mtgEntry = candles[i + 1].close;
      const mtgClose = candles[i + 2].close;
      exitPrice = mtgClose;
      const mtgWon =
        evalRes.direction === 'CALL' ? mtgClose > mtgEntry : mtgClose < mtgEntry;
      const mtgStake = stake * 2.15;

      if (mtgWon) {
        outcome = 'MTG_WIN';
        profit = Number((mtgStake * payoutRatio - stake).toFixed(2));
        martingaleWins += 1;
        grossProfit += Math.max(0, profit);
      } else {
        outcome = 'LOSS';
        profit = Number((-(stake + mtgStake)).toFixed(2));
        losses += 1;
        grossLoss += Math.abs(profit);
      }
      i += 3;
    } else {
      outcome = 'LOSS';
      profit = Number((-stake).toFixed(2));
      losses += 1;
      grossLoss += stake;
      i += 2;
    }

    dailyPnl = Number((dailyPnl + profit).toFixed(2));
    if (outcome === 'LOSS') {
      consecutiveLosses += 1;
      if (risk.coolDownEnabled && consecutiveLosses >= risk.maxConsecutiveLosses) {
        const coolDownBars = Math.max(1, Math.ceil((risk.coolDownMinutes * 60) / stepSeconds));
        coolDownUntilIndex = i + coolDownBars;
        consecutiveLosses = 0;
      }
    } else {
      consecutiveLosses = 0;
    }

    runningEquity = Number((runningEquity + profit).toFixed(2));
    peakEquity = Math.max(peakEquity, runningEquity);
    maxDrawdown = Math.max(maxDrawdown, Number((peakEquity - runningEquity).toFixed(2)));
    equityCurve.push(runningEquity);

    trades.push({
      candleIndex: i,
      time: candles[i]?.time ?? candles[candles.length - 1].time,
      direction: evalRes.direction,
      entryPrice,
      exitPrice,
      confidence: evalRes.confidence,
      outcome,
      profit,
    });
  }

  const totalSignals = directWins + martingaleWins + losses;
  const totalWins = directWins + martingaleWins;
  const winRate = totalSignals > 0 ? Number(((totalWins / totalSignals) * 100).toFixed(1)) : 0;
  const directWinRate =
    totalSignals > 0 ? Number(((directWins / totalSignals) * 100).toFixed(1)) : 0;
  const profitFactor =
    grossLoss > 0
      ? Number((grossProfit / grossLoss).toFixed(2))
      : grossProfit > 0
      ? 9.99
      : 0;

  return {
    totalSignals,
    directWins,
    martingaleWins,
    losses,
    winRate,
    directWinRate,
    profitFactor,
    netProfit: runningEquity,
    maxDrawdown,
    skippedByRiskGuard,
    equityCurve,
    trades,
  };
}

export function trainStrategy(
  candles: Candle[],
  baseConfig: StrategyConfig,
  assetSymbol: string,
  timeframe: Timeframe
): TrainingResult {
  const baseline = runBacktest(candles, baseConfig, assetSymbol, timeframe);

  const rsiPresets: Array<{ oversold: number; overbought: number; label: string }> = [
    { oversold: 30, overbought: 70, label: 'RSI 30/70' },
    { oversold: 34, overbought: 66, label: 'RSI 34/66' },
    { oversold: 26, overbought: 74, label: 'RSI 26/74' },
  ];

  const emaPresets: Array<{ fast: number; slow: number; label: string }> = [
    { fast: 5, slow: 13, label: 'EMA 5/13 Scalper' },
    { fast: 9, slow: 21, label: 'EMA 9/21 Core' },
    { fast: 7, slow: 25, label: 'EMA 7/25 Swing' },
  ];

  const weightPresets: Array<{ weights: StrategyWeights; label: string }> = [
    {
      label: 'Mean-Reversion Heavy',
      weights: { ema: 1.0, rsi: 3.0, macd: 1.0, bb: 3.0, stoch: 2.0 },
    },
    {
      label: 'Trend-Confluence Heavy',
      weights: { ema: 3.0, rsi: 1.5, macd: 2.5, bb: 1.0, stoch: 1.0 },
    },
    {
      label: 'Balanced Confluence',
      weights: { ema: 2.0, rsi: 2.5, macd: 1.5, bb: 2.0, stoch: 1.5 },
    },
  ];

  const confidenceGates = [64, 70, 75];
  const evaluated: TrainingCandidate[] = [];
  let idx = 0;

  for (const rsiP of rsiPresets) {
    for (const emaP of emaPresets) {
      for (const wP of weightPresets) {
        for (const minConf of confidenceGates) {
          idx += 1;
          const candidateConfig: StrategyConfig = {
            ...baseConfig,
            id: `trained-${assetSymbol.replace(/[^a-z0-9]/gi, '').toLowerCase()}-${timeframe.toLowerCase()}-${idx}`,
            name: `${wP.label} · ${emaP.label}`,
            rsiOversold: rsiP.oversold,
            rsiOverbought: rsiP.overbought,
            emaFast: emaP.fast,
            emaSlow: emaP.slow,
            weights: wP.weights,
            minConfidence: minConf,
            trainedAt: new Date().toISOString(),
          };

          const bt = runBacktest(candles, candidateConfig, assetSymbol, timeframe);
          const volumePenalty = bt.totalSignals < 8 ? -40 : 0;
          const score =
            bt.winRate * 0.85 +
            Math.min(bt.profitFactor, 5) * 8 +
            bt.netProfit / Math.max(10, baseConfig.stakeAmount) +
            volumePenalty;

          evaluated.push({
            rank: 0,
            label: `${wP.label} (${emaP.label}, ${rsiP.label}, ≥${minConf}%)`,
            config: candidateConfig,
            backtest: bt,
            score: Number(score.toFixed(2)),
          });
        }
      }
    }
  }

  evaluated.sort((a, b) => b.score - a.score);
  const topCandidates = evaluated.slice(0, 6).map((c, index) => ({
    ...c,
    rank: index + 1,
  }));

  return {
    asset: assetSymbol,
    timeframe,
    candleCount: candles.length,
    baseline,
    bestCandidate: topCandidates[0],
    candidates: topCandidates,
    trainedAt: new Date().toISOString(),
  };
}

export function formatTelegramSignalMessage(
  signal: TradingSignal,
  config: StrategyConfig,
  asset: AssetInfo
): string {
  const dirIcon = signal.direction === 'CALL' ? '🟢' : '🔴';
  const dirArrow = signal.direction === 'CALL' ? '⬆️' : '⬇️';
  const dirAction =
    config.language === 'hinglish'
      ? signal.direction === 'CALL'
        ? `CALL (UPAR / BUY) ${dirArrow}`
        : `PUT (NICHE / SELL) ${dirArrow}`
      : signal.direction === 'CALL'
      ? `CALL (HIGHER) ${dirArrow}`
      : `PUT (LOWER) ${dirArrow}`;

  const expiryLabel =
    signal.timeframe === 'M1' ? '1 Minute' : signal.timeframe === 'M3' ? '3 Minutes' : '5 Minutes';

  if (config.language === 'hinglish') {
    const mtgLine = config.useMartingale
      ? `🛡 Backup (1-Step MTG): ${signal.martingaleTimeUtc} UTC (sirf direct loss par)`
      : `🛡 Risk Rule: Direct Sniper Entry (No Martingale)`;

    return [
      `📊 POCKET OPTION VIP SIGNAL`,
      `━━━━━━━━━━━━━━━━━━`,
      `💱 Pair: ${signal.asset} (Payout ${asset.payout}%)`,
      `${dirIcon} Action: ${dirAction}`,
      `⏱ Expiry: ${expiryLabel} (${signal.timeframe})`,
      `🕒 Entry Time: ${signal.entryTimeUtc} UTC`,
      `🎯 Entry Price: ${formatPrice(signal.entryPrice, asset.decimals)}`,
      `📈 Sniper Accuracy: ${signal.confidence}%`,
      mtgLine,
      ``,
      `🧠 Price Action Note: ${signal.reasons.join(' + ')}`,
      `⚠️ Fixed stake follow karein · Exact time par entry lein`,
      `📌 ${config.channelFooter}`,
    ].join('\n');
  }

  const mtgLine = config.useMartingale
    ? `🛡 1-Step Recovery: ${signal.martingaleTimeUtc} UTC (only on direct loss)`
    : `🛡 Risk Rule: Fixed Stake Only (No Martingale)`;

  return [
    `📊 POCKET OPTION SIGNAL`,
    `━━━━━━━━━━━━━━━━━━`,
    `💱 Asset: ${signal.asset} (${asset.payout}% Payout)`,
    `${dirIcon} Action: ${dirAction}`,
    `⏱ Expiry: ${expiryLabel} (${signal.timeframe})`,
    `🕒 Entry Time: ${signal.entryTimeUtc} UTC`,
    `🎯 Reference Price: ${formatPrice(signal.entryPrice, asset.decimals)}`,
    `📈 Confidence: ${signal.confidence}%`,
    mtgLine,
    ``,
    `🧠 Price Action Note: ${signal.reasons.join(' + ')}`,
    `⚠️ Stick to disciplined stake sizing · Wait for exact candle open`,
    `📌 ${config.channelFooter}`,
  ].join('\n');
}

export type GreetingSlot = 'morning' | 'afternoon' | 'evening' | 'night';
export type GreetingTimezone = 'Asia/Kolkata' | 'UTC';

export const DEFAULT_GREETING_IMAGE_FILES: Record<GreetingSlot, string> = {
  morning: 'greeting_morning_1797316554994.jpg',
  afternoon: 'greeting_afternoon_1797316556379.jpg',
  evening: 'greeting_evening_1797316556054.jpg',
  night: 'greeting_night_1797316556060.jpg',
};

export interface GreetingScheduleSlot {
  slot: GreetingSlot;
  label: string;
  enabled: boolean;
  hourLocal: number;
  lastSentDate?: string;
  customMessage?: string;
  customImageBase64?: string;
}

export interface HumanMessagingConfig {
  enabled: boolean;
  timezone: GreetingTimezone;
  hideBotBranding: boolean;
  includeTradeButton: boolean;
  attachImages: boolean;
  autoPostProofWithNight: boolean;
  slots: GreetingScheduleSlot[];
}

export const DEFAULT_HUMAN_MESSAGING: HumanMessagingConfig = {
  enabled: true,
  timezone: 'Asia/Kolkata',
  hideBotBranding: true,
  includeTradeButton: true,
  attachImages: true,
  autoPostProofWithNight: true,
  slots: [
    { slot: 'morning', label: 'Good Morning', enabled: true, hourLocal: 8 },
    { slot: 'afternoon', label: 'Good Afternoon', enabled: true, hourLocal: 13 },
    { slot: 'evening', label: 'Good Evening', enabled: true, hourLocal: 18 },
    { slot: 'night', label: 'Good Night', enabled: true, hourLocal: 22 },
  ],
};

const HUMAN_GREETING_VARIATIONS: Record<
  GreetingSlot,
  { hinglish: string[]; en: string[] }
> = {
  morning: {
    hinglish: [
      `☀️ GOOD MORNING VIP TRADERS ☕\n\nNaya trading din shuru ho gaya hai! Aaj ka game plan bilkul simple aur disciplined rahega:\n• High-payout OTC & live pairs (88%–92%) par focus\n• Fixed 2%–3% stake per trade (no emotional entries)\n• Sirf confirmed price-action setups par signal milega\n\nApna Pocket Option chart open karke ready ho jao — pehla sniper setup aane wala hai. Ready ho to 🔥 react karo!`,
      `🌅 SUBAH BAKHAIR / GOOD MORNING TEAM 🙏\n\nFresh market session, fresh mindset! Overtrading se door rehna aur sirf quality signals follow karna.\n• Account balance ke hisaab se risk manage karo\n• Signal aane se pehle pair aur M1/M3 expiry set rakhna\n\nMain charts scan kar raha hoon — clean confirmation milte hi VIP signal drop karta hoon 📈`,
      `☕ MORNING CHAMPIONS ☀️\n\nAaj phir se market me smartly profit nikalne ka din hai! Jaldi se Pocket Option open karo aur charts check kar lo.\n• Discipline + Patience = Consistent Profits\n\nPehle setup ke liye active raho — sab log 👍 react karo!`,
    ],
    en: [
      `☀️ GOOD MORNING VIP TRADERS ☕\n\nA brand-new trading day is live! Our session plan stays disciplined and focused:\n• High-payout pairs (88%–92%) with clean structure\n• Fixed 2%–3% stake sizing per trade\n• Only high-conviction sniper confirmations\n\nOpen your Pocket Option charts and get ready — first setup coming up soon. Drop a 🔥 if you are active!`,
      `🌅 MORNING TEAM 🙏\n\nFresh charts, fresh slate. Remember: patience separates profitable traders from impulsive ones.\n• Pre-set your M1/M3 expiry and stake size\n• Wait calmly for the exact candle open\n\nScanning pairs right now — next clean setup drops shortly 📈`,
      `☕ GOOD MORNING TRADERS ☀️\n\nConsistency comes from discipline, not rushing entries. Keep your risk rules tight today and let the market come to our levels.\n\nStay active — first call/put update on the way!`,
    ],
  },
  afternoon: {
    hinglish: [
      `🌤 GOOD AFTERNOON VIP TEAM 📊\n\nLunch window ke baad market volume phir se pick up ho raha hai!\n• Dopahar ke session me fakeouts avoid karne ke liye proper candle close check kar raha hoon\n• Jo traders afternoon session catch karne ke liye active hain wo ready rahein\n\nBadhiya sniper setup milte hi instant entry share karta hoon 👇`,
      `⚡ AFTERNOON MARKET CHECK-IN 🙌\n\nActive pairs par achha movement dikh raha hai. Apna fixed stake set rakho — kisi bhi time clean CALL / PUT setup aa sakta hai.\n• Sirf confirmed entries leni hain, no chasing!\n\nActive members ❤️ react karo!`,
      `📊 GOOD AFTERNOON DOSTO 🌤\n\nMarket structure bilkul crisp lag raha hai. Apna Pocket Option screen ready rakho — agla sureshot setup track ho raha hai 🔥`,
    ],
    en: [
      `🌤 GOOD AFTERNOON VIP TEAM 📊\n\nMid-session liquidity is picking up cleanly!\n• Filtering out choppy fakeouts and waiting for crisp rejections\n• Keep your preferred pairs pinned and expiry ready\n\nNext high-probability setup will be posted right here 👇`,
      `⚡ AFTERNOON SESSION CHECK-IN 🙌\n\nWatching clean momentum builds across our top watch-list. Stick to fixed stake sizing — ready to catch the next sharp move!`,
      `📊 GOOD AFTERNOON TRADERS 🌤\n\nCharts are lined up for the afternoon window. Stay sharp and drop a 🔥 if you are trading live with the desk!`,
    ],
  },
  evening: {
    hinglish: [
      `🌆 GOOD EVENING CHAMPIONS 🔥\n\nSham ka PRIME VIP SESSION start hone wala hai! Is time par market liquidity aur trend moves sabse solid hote hain.\n• Fixed stake follow karo & 1-step MTG rule yaad rakho\n• 3–4 clean wins bhi daily target complete karne ke liye kaafi hain\n\nCharts ready rakho — sham ka pehla VIP sniper signal aane wala hai 📈`,
      `📈 GOOD EVENING VIP FAMILY ✨\n\nEvening volatility open ho rahi hai! Emotion bilkul side rakhna aur sirf exact time par entry lena.\n• Proper money management = zero tension\n• Ready ho to 🔥 react karo, agla setup kisi bhi minute drop hoga!`,
      `🔥 PRIME EVENING SESSION UPDATE 🌆\n\nKey support-resistance levels mark ho chuke hain. Sab log active ho jao — high-accuracy signals ke liye ready raho 💯`,
    ],
    en: [
      `🌆 GOOD EVENING CHAMPIONS 🔥\n\nThe PRIME EVENING SESSION is kicking off! Volatility and clean trend pushes are at their best right now.\n• Keep your stake fixed and follow the 1-step recovery rule only if needed\n• 3–4 clean wins are enough to lock a great day\n\nStay tuned — first evening sniper setup incoming 📈`,
      `📈 GOOD EVENING VIP TEAM ✨\n\nEvening liquidity is opening up nicely. Stay calm, avoid chasing missed candles, and execute cleanly on exact candle open!`,
      `🔥 EVENING SESSION LIVE UPDATE 🌆\n\nKey levels are marked and momentum is building. Drop a 🔥 if you are locked in for tonight’s setups!`,
    ],
  },
  night: {
    hinglish: [
      `🌙 GOOD NIGHT VIP FAMILY 🙏\n\nAaj ka trading session yahin close karte hain!\n• Apne aaj ke profits lock karo aur trading app band kar do\n• Late night low-volume market me bina wajah overtrading mat karna\n• Kal subah fresh mind aur sniper setups ke saath milte hain\n\nJin logon ne aaj profit book kiya unko congratulations 🏆 Rest well!`,
      `💤 SHUBH RATRI / GOOD NIGHT TEAM ✨\n\nMarket kal bhi yahin rahega — ek disciplined trader ko pata hota hai kab screen close karni hai.\n• Daily journal update karo aur aaram karo\n\nKal subah sharp 8 baje phir se fresh energy ke saath milte hain 🙏`,
      `🌙 SIGNING OFF FOR TONIGHT 🏆\n\nAaj ke sessions complete ho gaye hain. Apna capital protect rakho aur family ke saath time spend karo — kal phir dhamaka karenge! Good night everyone 💤`,
    ],
    en: [
      `🌙 GOOD NIGHT VIP FAMILY 🙏\n\nWrapping up today’s trading session here!\n• Lock in your gains and step away from the screen\n• Never force late-night trades in thin liquidity\n• We return tomorrow morning with fresh setups and sharp focus\n\nCongrats to everyone who booked profits today 🏆 Rest well!`,
      `💤 GOOD NIGHT TEAM ✨\n\nThe best traders know when to protect their profits and close the charts. Review your notes, get solid rest, and see you tomorrow morning!`,
      `🌙 SIGNING OFF FOR TONIGHT 🏆\n\nToday’s desk is closed. Protect your capital, enjoy your evening, and catch you fresh tomorrow 💤`,
    ],
  },
};

export type VipDeskPresetKey =
  | 'session_starting'
  | 'follow_rules'
  | 'risk_mindset'
  | 'bonus_guide';

export interface VipDeskPreset {
  key: VipDeskPresetKey;
  label: string;
  includeButtonDefault: boolean;
}

export const VIP_DESK_PRESETS: VipDeskPreset[] = [
  { key: 'session_starting', label: 'Session Starting', includeButtonDefault: true },
  { key: 'follow_rules', label: 'How To Follow', includeButtonDefault: true },
  { key: 'risk_mindset', label: 'Risk & Mindset', includeButtonDefault: true },
  { key: 'bonus_guide', label: '50START VIP Guide', includeButtonDefault: true },
];

export function getVipDeskPresetMessage(
  key: VipDeskPresetKey,
  config: StrategyConfig
): string {
  const isHinglish = config.language === 'hinglish';
  if (key === 'session_starting') {
    return isHinglish
      ? [
          `🚨 VIP LIVE SESSION STARTING IN 10 MINUTES!`,
          `━━━━━━━━━━━━━━━━━━`,
          `Sab traders apna Pocket Option open kar lo aur active ho jao:`,
          `• Payout 88%–92% pairs ready rakhein`,
          `• Expiry timeframe ${config.useMartingale ? 'M1 / M3 aur 1-Step MTG plan' : 'M1 / M3 fixed stake'} set karein`,
          `• Signal aane par exact candle open par entry leni hai`,
          ``,
          `Ready ho to 🔥 react karo — pehla sniper setup aane wala hai!`,
          `📌 ${config.channelFooter}`,
        ].join('\n')
      : [
          `🚨 VIP LIVE SESSION STARTING IN 10 MINUTES!`,
          `━━━━━━━━━━━━━━━━━━`,
          `Get your Pocket Option workspace ready now:`,
          `• Pin 88%–92% payout pairs on your screen`,
          `• Pre-set M1/M3 expiry & disciplined 2%–3% stake sizing`,
          `• Enter cleanly right at the signal candle open`,
          ``,
          `Drop a 🔥 if you are ready — first sniper signal coming shortly!`,
          `📌 ${config.channelFooter}`,
        ].join('\n');
  }

  if (key === 'follow_rules') {
    return isHinglish
      ? [
          `📘 VIP SIGNALS FOLLOW KARNE KA SAHI TARIKA`,
          `━━━━━━━━━━━━━━━━━━`,
          `1️⃣ Signal me diya gaya Pair & Expiry (M1 / M3 / M5) turant select karein`,
          `2️⃣ Entry Time par exact candle open hote hi CALL (UPAR) ya PUT (NICHE) lagayein`,
          `3️⃣ Agar direct trade loss ho tabhi agle candle par 1-Step MTG (2.15x) use karein`,
          `4️⃣ Daily 3–4 wins ke baad profit lock karke overtrading band karein`,
          ``,
          `Discipline follow karoge to account hamesha grow karega 💯`,
          `📌 ${config.channelFooter}`,
        ].join('\n')
      : [
          `📘 HOW TO FOLLOW VIP SIGNALS ACCURATELY`,
          `━━━━━━━━━━━━━━━━━━`,
          `1️⃣ Select the exact Asset Pair & Expiry (M1 / M3 / M5) shown in the alert`,
          `2️⃣ Execute CALL (HIGHER) or PUT (LOWER) right at the listed Entry Time`,
          `3️⃣ Use 1-Step Recovery (2.15x) strictly if the direct entry misses`,
          `4️⃣ Stop after hitting your daily target to protect profits`,
          ``,
          `Consistency beats overtrading every single time 💯`,
          `📌 ${config.channelFooter}`,
        ].join('\n');
  }

  if (key === 'risk_mindset') {
    return isHinglish
      ? [
          `🧠 PRO TRADER MINDSET & MONEY MANAGEMENT`,
          `━━━━━━━━━━━━━━━━━━`,
          `• Kabhi bhi ek hi trade me pura balance mat lagao (max 2%–5% stake rakho)`,
          `• Market roz naye mauke deta hai — 1 loss ke baad revenge trade mat karo`,
          `• Jab daily target hit ho jaye to phone side rakh kar profit enjoy karo`,
          ``,
          `Capital bachana pehli jeet hai, profit banana uske baad apne aap hota hai 🏆`,
          `📌 ${config.channelFooter}`,
        ].join('\n')
      : [
          `🧠 PRO TRADER RISK & MINDSET RULE`,
          `━━━━━━━━━━━━━━━━━━`,
          `• Never risk more than 2%–5% of your account on a single setup`,
          `• Never revenge-trade after a loss — wait calmly for the next A+ setup`,
          `• Close the app once your daily profit target is achieved`,
          ``,
          `Capital preservation is rule #1 in professional trading 🏆`,
          `📌 ${config.channelFooter}`,
        ].join('\n');
  }

  return isHinglish
    ? [
        `💎 POCKET OPTION VIP ACCOUNT + 50% BONUS GUIDE`,
        `━━━━━━━━━━━━━━━━━━`,
        `Naye traders niche diye button se apna Pocket Option account verify/register kar sakte hain:`,
        `• Promo Code: 50START (50% Deposit Bonus ke liye)`,
        `• Pehle demo practice se speed set karein, phir 2% risk rule ke saath VIP signals follow karein`,
        ``,
        `Join karne ke baad ready raho — live sessions chal rahe hain 🚀`,
        `📌 ${config.channelFooter}`,
      ].join('\n')
    : [
        `💎 POCKET OPTION VIP DESK + 50% BONUS GUIDE`,
        `━━━━━━━━━━━━━━━━━━`,
        `New members can open or access their Pocket Option trading desk using the button below:`,
        `• Promo Code: 50START for a 50% deposit bonus`,
        `• Practice timing on demo first, then apply strict 2% stake management`,
        ``,
        `Stay active for upcoming live sniper sessions 🚀`,
        `📌 ${config.channelFooter}`,
      ].join('\n');
}

export function getLocalTimeParts(
  date: Date,
  timezone: GreetingTimezone
): { dateKey: string; hour: number; minute: number } {
  const offsetMinutes = timezone === 'Asia/Kolkata' ? 330 : 0;
  const shifted = new Date(date.getTime() + offsetMinutes * 60_000);
  return {
    dateKey: shifted.toISOString().slice(0, 10),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
}

export function buildHumanGreetingMessage(
  slot: GreetingSlot,
  humanConfig: HumanMessagingConfig,
  language: BotLanguage,
  date: Date = new Date()
): string {
  const slotEntry = humanConfig.slots.find((item) => item.slot === slot);
  const custom = slotEntry?.customMessage?.trim();
  if (custom) {
    return custom;
  }

  const list =
    language === 'hinglish'
      ? HUMAN_GREETING_VARIATIONS[slot].hinglish
      : HUMAN_GREETING_VARIATIONS[slot].en;
  const daySeed = getLocalTimeParts(date, humanConfig.timezone).dateKey
    .split('-')
    .reduce((acc, part) => acc + Number(part), 0);
  const idx = daySeed % list.length;
  return list[idx];
}

export function findDueGreetingSlot(
  humanConfig: HumanMessagingConfig,
  now: Date
): { slot: GreetingScheduleSlot; dateKey: string } | null {
  if (!humanConfig.enabled) return null;
  const { dateKey, hour } = getLocalTimeParts(now, humanConfig.timezone);

  for (const slot of humanConfig.slots) {
    if (!slot.enabled) continue;
    if (slot.hourLocal !== hour) continue;
    if (slot.lastSentDate === dateKey) continue;
    return { slot, dateKey };
  }
  return null;
}

export interface BotRuntimeState {
  activeAsset: string;
  activeTimeframe: Timeframe;
  config: StrategyConfig;
  recentSignals: TradingSignal[];
  lastTraining?: TrainingResult | null;
}

export function handleBotCommand(
  rawText: string,
  state: BotRuntimeState
): {
  reply: string;
  updatedAsset?: string;
  updatedTimeframe?: Timeframe;
  updatedConfig?: StrategyConfig;
  generatedSignal?: TradingSignal;
  inlineButton?: { text: string; url: string } | null;
} {
  const text = rawText.trim();
  const lower = text.toLowerCase();
  const inlineButton = getBrokerInlineButton(state.config);

  if (lower.startsWith('/start')) {
    return {
      inlineButton,
      reply:
        state.config.language === 'hinglish'
          ? [
              `🤖 PocketPulse Bot Ready Hai!`,
              `Active Strategy: ${state.config.name}`,
              `Pair: ${state.activeAsset} (${state.activeTimeframe}) · Min Confidence: ${state.config.minConfidence}%`,
              ``,
              `Commands use karein:`,
              `/signal — Abhi ka Pocket Option CALL/PUT signal paayein`,
              `/pair GBP/USD OTC — Pair change karein`,
              `/stats — Trained strategy ka win-rate dekhein`,
              `/martingale — 1-step Martingale ON/OFF karein`,
              inlineButton ? `\n👇 Niche button se Pocket Option par register/trade karein:` : '',
            ]
              .filter(Boolean)
              .join('\n')
          : [
              `🤖 PocketPulse Bot Active`,
              `Trained Strategy: ${state.config.name}`,
              `Current Pair: ${state.activeAsset} (${state.activeTimeframe}) · Min Confidence: ${state.config.minConfidence}%`,
              ``,
              `Available Commands:`,
              `/signal — Generate an instant Pocket Option signal`,
              `/pair GBP/USD OTC — Switch active asset`,
              `/stats — View trained strategy accuracy & P&L`,
              `/martingale — Toggle 1-step Martingale protection`,
              inlineButton ? `\n👇 Tap below to trade or register on Pocket Option:` : '',
            ]
              .filter(Boolean)
              .join('\n'),
    };
  }

  if (lower.startsWith('/help')) {
    return {
      inlineButton,
      reply: [
        `📋 PocketPulse Telegram Commands:`,
        `/signal — Live CALL / PUT signal`,
        `/pair <NAME> — Switch pair (EUR/USD OTC, GBP/USD OTC, USD/JPY OTC, AUD/CAD OTC, BTC/USD, XAU/USD OTC)`,
        `/stats — Backtest & live win-rate summary`,
        `/martingale — Toggle 1-Step Martingale`,
        `/lang — Switch English / Hinglish template`,
      ].join('\n'),
    };
  }

  if (lower.startsWith('/pair')) {
    const query = text.slice(5).trim().toLowerCase();
    const matched = POCKET_ASSETS.find(
      (a) =>
        a.symbol.toLowerCase() === query ||
        a.symbol.toLowerCase().includes(query) ||
        a.label.toLowerCase().includes(query)
    );
    if (!matched || !query) {
      return {
        inlineButton,
        reply: `Available pairs: ${POCKET_ASSETS.map((a) => a.symbol).join(', ')}`,
      };
    }
    return {
      updatedAsset: matched.symbol,
      inlineButton,
      reply:
        state.config.language === 'hinglish'
          ? `✅ Pair update ho gaya: ${matched.symbol} (Payout ${matched.payout}%). Naya signal lene ke liye /signal bhejein.`
          : `✅ Active pair switched to ${matched.symbol} (${matched.payout}% payout). Send /signal to generate an entry.`,
    };
  }

  if (lower.startsWith('/martingale')) {
    const nextConfig: StrategyConfig = {
      ...state.config,
      useMartingale: !state.config.useMartingale,
    };
    return {
      updatedConfig: nextConfig,
      inlineButton,
      reply:
        nextConfig.language === 'hinglish'
          ? `🛡 Martingale Step 1 ab ${nextConfig.useMartingale ? 'ON' : 'OFF'} hai.`
          : `🛡 1-Step Martingale is now ${nextConfig.useMartingale ? 'ENABLED' : 'DISABLED'}.`,
    };
  }

  if (lower.startsWith('/lang')) {
    const nextLang: BotLanguage = state.config.language === 'hinglish' ? 'en' : 'hinglish';
    const nextConfig: StrategyConfig = {
      ...state.config,
      language: nextLang,
    };
    return {
      updatedConfig: nextConfig,
      inlineButton,
      reply:
        nextLang === 'hinglish'
          ? `🌐 Language Hinglish par set ho gayi hai.`
          : `🌐 Bot message language switched to English.`,
    };
  }

  if (lower.startsWith('/stats')) {
    const bt =
      state.lastTraining?.bestCandidate.backtest ??
      runBacktest(
        generateCandles(state.activeAsset, state.activeTimeframe, 160),
        state.config,
        state.activeAsset,
        state.activeTimeframe
      );
    const risk = getEffectiveRiskConfig(state.config);
    const riskSummary = [
      risk.dailyTakeProfitEnabled ? `TP +$${risk.dailyTakeProfitAmount}` : 'TP OFF',
      risk.dailyStopLossEnabled ? `Daily Stop -$${risk.dailyStopLossAmount}` : 'Daily Stop OFF',
      risk.coolDownEnabled
        ? `Cool-Down ${risk.maxConsecutiveLosses}L / ${risk.coolDownMinutes}m`
        : 'Cool-Down OFF',
    ].join(' · ');

    return {
      inlineButton,
      reply: [
        `📊 Strategy Performance (${state.activeAsset} · ${state.activeTimeframe})`,
        `Model: ${state.config.name}`,
        `Win Rate: ${bt.winRate}% (${bt.directWins} Direct + ${bt.martingaleWins} MTG / ${bt.totalSignals} Trades)`,
        `Profit Factor: ${bt.profitFactor}x`,
        `Simulated Net Profit: ${bt.netProfit >= 0 ? '+' : ''}$${bt.netProfit.toFixed(2)}`,
        `Risk Guard: ${riskSummary}`,
      ].join('\n'),
    };
  }

  if (lower.startsWith('/signal')) {
    const candles = generateCandles(
      state.activeAsset,
      state.activeTimeframe,
      160,
      state.recentSignals.length
    );
    const signal = buildSignalFromCandle(
      candles,
      state.config,
      state.activeAsset,
      state.activeTimeframe,
      true
    );
    const asset = getAssetInfo(state.activeAsset);
    return {
      generatedSignal: signal,
      inlineButton,
      reply: formatTelegramSignalMessage(signal, state.config, asset),
    };
  }

  return {
    inlineButton,
    reply:
      state.config.language === 'hinglish'
        ? `Command samajh nahi aaya. /signal, /pair, /stats ya /help try karein.`
        : `Unknown command. Try /signal, /pair, /stats, or /help.`,
  };
}

export function resolveSignalOutcome(
  signal: TradingSignal,
  closePrice: number,
  config: StrategyConfig,
  asset: AssetInfo,
  isMartingaleStep = false
): TradingSignal {
  const won =
    signal.direction === 'CALL'
      ? closePrice > signal.entryPrice
      : closePrice < signal.entryPrice;
  const payoutRatio = asset.payout / 100;

  let outcome: Exclude<SignalOutcome, 'PENDING'>;
  let profitDelta = 0;

  if (won) {
    outcome = isMartingaleStep ? 'MTG_WIN' : 'WIN';
    profitDelta = isMartingaleStep
      ? Number((config.stakeAmount * 2.15 * payoutRatio - config.stakeAmount).toFixed(2))
      : Number((config.stakeAmount * payoutRatio).toFixed(2));
  } else {
    outcome = 'LOSS';
    profitDelta = isMartingaleStep
      ? Number((-(config.stakeAmount * 3.15)).toFixed(2))
      : Number((-config.stakeAmount).toFixed(2));
  }

  return {
    ...signal,
    outcome,
    exitPrice: closePrice,
    profitDelta,
  };
}

export function formatTelegramResultMessage(
  signal: TradingSignal,
  config: StrategyConfig,
  asset: AssetInfo
): string {
  const isWin = signal.outcome === 'WIN' || signal.outcome === 'MTG_WIN';
  const exitStr = formatPrice(signal.exitPrice ?? signal.entryPrice, asset.decimals);
  const entryStr = formatPrice(signal.entryPrice, asset.decimals);
  const pnlStr =
    signal.profitDelta >= 0
      ? `+$${signal.profitDelta.toFixed(2)}`
      : `-$${Math.abs(signal.profitDelta).toFixed(2)}`;

  if (config.language === 'hinglish') {
    const badge =
      signal.outcome === 'WIN'
        ? '✅ DIRECT WIN (SURESHOT BOOM 🎯)'
        : signal.outcome === 'MTG_WIN'
        ? '✅ MARTINGALE STEP-1 WIN (RECOVERED 🎯)'
        : '❌ LOSS (MARKET SPIKE)';

    return [
      `${badge}`,
      `━━━━━━━━━━━━━━━━━━`,
      `💱 Pair: ${signal.asset} (${signal.timeframe})`,
      `📊 Direction: ${signal.direction}`,
      `🎯 Entry: ${entryStr} → Exit: ${exitStr}`,
      `💵 Result P&L: ${pnlStr}`,
      isWin
        ? `🔥 Clean sniper trade! Jin logon ne entry li ❤️ react karo!`
        : `🛡 Koi baat nahi team — loss part of the game hai, next A+ setup se cover karenge.`,
      `📌 ${config.channelFooter}`,
    ].join('\n');
  }

  const badge =
    signal.outcome === 'WIN'
      ? '✅ DIRECT WIN 🎯'
      : signal.outcome === 'MTG_WIN'
      ? '✅ MARTINGALE STEP-1 WIN 🎯'
      : '❌ LOSS';

  return [
    `${badge}`,
    `━━━━━━━━━━━━━━━━━━`,
    `💱 Asset: ${signal.asset} (${signal.timeframe})`,
    `📊 Signal: ${signal.direction}`,
    `🎯 Entry: ${entryStr} → Close: ${exitStr}`,
    `💵 Net P&L: ${pnlStr}`,
    isWin
      ? `🔥 Clean sniper execution! Drop a ❤️ if you caught this move!`
      : `🛡 Stay disciplined — we wait calmly for the next high-conviction setup.`,
    `📌 ${config.channelFooter}`,
  ].join('\n');
}

export interface SessionProofSummary {
  dateLabel: string;
  totalResolved: number;
  directWins: number;
  mtgWins: number;
  losses: number;
  winRate: number;
  netProfit: number;
  stakeAmount: number;
  trades: TradingSignal[];
}

export function buildSessionProofSummary(
  signals: TradingSignal[],
  config: StrategyConfig,
  date: Date = new Date()
): SessionProofSummary {
  const resolved = signals.filter((s) => s.outcome !== 'PENDING');
  const directWins = resolved.filter((s) => s.outcome === 'WIN').length;
  const mtgWins = resolved.filter((s) => s.outcome === 'MTG_WIN').length;
  const losses = resolved.filter((s) => s.outcome === 'LOSS').length;
  const totalResolved = resolved.length;
  const wins = directWins + mtgWins;
  const winRate = totalResolved > 0 ? Number(((wins / totalResolved) * 100).toFixed(1)) : 0;
  const netProfit = Number(
    resolved.reduce((acc, s) => acc + s.profitDelta, 0).toFixed(2)
  );

  return {
    dateLabel: date.toISOString().slice(0, 10),
    totalResolved,
    directWins,
    mtgWins,
    losses,
    winRate,
    netProfit,
    stakeAmount: config.stakeAmount,
    trades: resolved.slice(0, 6),
  };
}

export function formatTelegramProofMessage(
  summary: SessionProofSummary,
  config: StrategyConfig
): string {
  const pnlStr =
    summary.netProfit >= 0
      ? `+$${summary.netProfit.toFixed(2)}`
      : `-$${Math.abs(summary.netProfit).toFixed(2)}`;

  const tradeLines =
    summary.trades.length > 0
      ? summary.trades.map((t) => {
          const icon = t.outcome === 'LOSS' ? '❌' : '✅';
          const tag =
            t.outcome === 'WIN'
              ? 'DIRECT WIN'
              : t.outcome === 'MTG_WIN'
              ? 'MTG WIN'
              : 'LOSS';
          const p =
            t.profitDelta >= 0
              ? `+$${t.profitDelta.toFixed(2)}`
              : `-$${Math.abs(t.profitDelta).toFixed(2)}`;
          return `${icon} ${t.entryTimeUtc.slice(0, 5)} · ${t.asset} ${t.direction} → ${tag} (${p})`;
        })
      : [
          config.language === 'hinglish'
            ? '⏳ Aaj ke session ka next resolved trade update yahan aayega.'
            : '⏳ Waiting for resolved session trades to settle.',
        ];

  if (config.language === 'hinglish') {
    return [
      `📊 TODAY'S SESSION RESULT RECAP (${summary.dateLabel})`,
      `━━━━━━━━━━━━━━━━━━`,
      `✅ Direct Wins: ${summary.directWins}  |  🛡 MTG Wins: ${summary.mtgWins}  |  ❌ Losses: ${summary.losses}`,
      `🎯 Accuracy: ${summary.winRate}% (${summary.directWins + summary.mtgWins}/${summary.totalResolved} ITM)`,
      `💵 Net P&L ($${summary.stakeAmount} Stake): ${pnlStr}`,
      ``,
      ...tradeLines,
      ``,
      `📌 ${config.channelFooter}`,
    ].join('\n');
  }

  return [
    `📊 SESSION RESULT RECAP (${summary.dateLabel})`,
    `━━━━━━━━━━━━━━━━━━`,
    `✅ Direct Wins: ${summary.directWins} | 🛡 MTG Wins: ${summary.mtgWins} | ❌ Losses: ${summary.losses}`,
    `🎯 Win Rate: ${summary.winRate}% (${summary.directWins + summary.mtgWins}/${summary.totalResolved} ITM)`,
    `💵 Net P&L ($${summary.stakeAmount} Stake): ${pnlStr}`,
    ``,
    ...tradeLines,
    ``,
    `📌 ${config.channelFooter}`,
  ].join('\n');
}

export interface PairScanOpportunity {
  asset: string;
  label: string;
  timeframe: Timeframe;
  direction: SignalDirection;
  confidence: number;
  payout: number;
  entryPrice: number;
  rsi: number;
  reasons: string[];
  meetsThreshold: boolean;
  edgeScore: number;
  marketRegime?: MarketRegime;
  setupGrade?: SetupGrade;
}

export function scanBestOpportunity(
  candlesByAsset: Record<string, Candle[]>,
  config: StrategyConfig,
  timeframe: Timeframe
): { best: PairScanOpportunity; ranked: PairScanOpportunity[] } {
  const ranked: PairScanOpportunity[] = POCKET_ASSETS.map((assetInfo) => {
    const assetCandles =
      candlesByAsset[assetInfo.symbol] && candlesByAsset[assetInfo.symbol].length >= 40
        ? candlesByAsset[assetInfo.symbol]
        : generateCandles(assetInfo.symbol, timeframe, 120);
    const sig = buildSignalFromCandle(assetCandles, config, assetInfo.symbol, timeframe, false);
    const marketRegime = sig.indicators.marketRegime ?? 'TRENDING';
    const setupGrade = classifySetupGrade(sig.confidence, config.minConfidence, marketRegime);
    const meetsThreshold = sig.confidence >= config.minConfidence && marketRegime !== 'CHOPPY';
    const edgeScore = Number(
      (
        sig.confidence +
        (assetInfo.payout - 85) * 0.6 +
        (setupGrade === 'A+ SNIPER' ? 8 : meetsThreshold ? 4 : marketRegime === 'CHOPPY' ? -8 : 0)
      ).toFixed(2)
    );

    return {
      asset: assetInfo.symbol,
      label: assetInfo.label,
      timeframe,
      direction: sig.direction,
      confidence: sig.confidence,
      payout: assetInfo.payout,
      entryPrice: sig.entryPrice,
      rsi: Number(sig.indicators.rsi.toFixed(1)),
      reasons: sig.reasons,
      meetsThreshold,
      edgeScore,
      marketRegime,
      setupGrade,
    };
  }).sort((a, b) => b.edgeScore - a.edgeScore);

  return {
    best: ranked[0],
    ranked,
  };
}

export interface ChannelRebrandConfig {
  enabled: boolean;
  autoRelaySourcePosts: boolean;
  autoStampChannelPosts?: boolean;
  sourceChannelFilter: string;
  yourHandle: string;
  yourPromoCode: string;
  stripOtherMentions: boolean;
  replaceLinksWithBroker: boolean;
  alwaysAttachTradeButton: boolean;
  alwaysReplaceWithCustomImage: boolean;
  appendFooter: boolean;
  customHeader: string;
  customFind: string;
  customReplace: string;
  rebrandImageBase64?: string;
}

export const DEFAULT_REBRAND_CONFIG: ChannelRebrandConfig = {
  enabled: true,
  autoRelaySourcePosts: false,
  autoStampChannelPosts: true,
  sourceChannelFilter: '',
  yourHandle: '@BhaiBillionaireVIP',
  yourPromoCode: '50START',
  stripOtherMentions: true,
  replaceLinksWithBroker: true,
  alwaysAttachTradeButton: true,
  alwaysReplaceWithCustomImage: false,
  appendFooter: true,
  customHeader: '🔥 VIP DESK UPDATE',
  customFind: '',
  customReplace: '',
};

export function rebrandChannelMessage(
  rawText: string,
  rebrand: ChannelRebrandConfig,
  strategy: StrategyConfig
): {
  rebrandedText: string;
  removedMentionsCount: number;
  replacedLinksCount: number;
} {
  let text = rawText.trim();
  let removedMentionsCount = 0;
  let replacedLinksCount = 0;

  const cleanHandle = rebrand.yourHandle.trim();
  const normalizedHandle = cleanHandle
    ? cleanHandle.startsWith('@')
      ? cleanHandle
      : `@${cleanHandle}`
    : '';

  if (rebrand.customFind.trim()) {
    const escaped = rebrand.customFind.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    text = text.replace(new RegExp(escaped, 'gi'), rebrand.customReplace.trim());
  }

  if (rebrand.stripOtherMentions) {
    text = text.replace(/@[A-Za-z0-9_]{3,}/g, (match) => {
      if (normalizedHandle && match.toLowerCase() === normalizedHandle.toLowerCase()) {
        return match;
      }
      removedMentionsCount += 1;
      return normalizedHandle || '';
    });
  }

  if (rebrand.replaceLinksWithBroker) {
    const safeBrokerUrl = sanitizeHttpUrl(strategy.brokerJoinUrl);
    const replacementLink = safeBrokerUrl || normalizedHandle || '';
    text = text.replace(
      /(?:https?:\/\/[^\s)]+|(?:t\.me|telegram\.me|bit\.ly|u3\.shortink\.io)\/[^\s)]+)/gi,
      () => {
        replacedLinksCount += 1;
        return replacementLink;
      }
    );
  }

  if (rebrand.yourPromoCode.trim()) {
    text = text.replace(/\b(CODE|PROMO)\s*[:\-]?\s*[A-Z0-9]{4,16}\b/gi, (_, prefix) => {
      return `${prefix}: ${rebrand.yourPromoCode.trim().toUpperCase()}`;
    });
  }

  text = text.replace(/\n{3,}/g, '\n\n').trim();

  const lines: string[] = [];
  if (rebrand.customHeader.trim()) {
    lines.push(rebrand.customHeader.trim());
  }
  lines.push(text);

  if (rebrand.appendFooter) {
    const footerParts = [strategy.channelFooter.trim(), normalizedHandle].filter(Boolean);
    if (footerParts.length > 0) {
      lines.push(`📌 ${footerParts.join(' · ')}`);
    }
  }

  return {
    rebrandedText: lines.filter(Boolean).join('\n\n'),
    removedMentionsCount,
    replacedLinksCount,
  };
}

export function getEffectiveCompoundingConfig(config: StrategyConfig): CompoundingConfig {
  const raw = config.compounding;
  const clamp = (val: unknown, fallback: number, min: number, max: number) => {
    const parsed = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
    return Math.min(max, Math.max(min, parsed));
  };

  return {
    accountBalance: Number(
      clamp(raw?.accountBalance, DEFAULT_COMPOUNDING_CONFIG.accountBalance, 10, 1_000_000).toFixed(2)
    ),
    baseRiskPct: Number(
      clamp(raw?.baseRiskPct, DEFAULT_COMPOUNDING_CONFIG.baseRiskPct, 0.25, 50).toFixed(2)
    ),
    martingaleSteps: Math.round(
      clamp(raw?.martingaleSteps, DEFAULT_COMPOUNDING_CONFIG.martingaleSteps, 0, 4)
    ),
    martingaleMultiplier: Number(
      clamp(
        raw?.martingaleMultiplier,
        DEFAULT_COMPOUNDING_CONFIG.martingaleMultiplier,
        1.2,
        3.5
      ).toFixed(2)
    ),
    compoundingSessions: Math.round(
      clamp(raw?.compoundingSessions, DEFAULT_COMPOUNDING_CONFIG.compoundingSessions, 1, 12)
    ),
    reinvestProfitPct: Math.round(
      clamp(raw?.reinvestProfitPct, DEFAULT_COMPOUNDING_CONFIG.reinvestProfitPct, 25, 100)
    ),
    winsPerSession: Math.round(
      clamp(raw?.winsPerSession, DEFAULT_COMPOUNDING_CONFIG.winsPerSession, 1, 10)
    ),
  };
}

export interface MartingaleStepRow {
  step: number;
  label: string;
  stake: number;
  cumulativeRisk: number;
  balanceDrawdownPct: number;
  grossWinReturn: number;
  netProfitIfWon: number;
  remainingBalanceIfLost: number;
  isWithinBalance: boolean;
}

export interface CompoundingSessionRow {
  session: number;
  startingBalance: number;
  baseStake: number;
  step1MtgStake: number;
  fullChainExposure: number;
  cycleGrossProfit: number;
  reinvestedProfit: number;
  bankedProfit: number;
  endingBalance: number;
  cumulativeGainPct: number;
}

export type ChainRiskRating = 'CONSERVATIVE' | 'BALANCED' | 'AGGRESSIVE' | 'HIGH RISK';

export interface CompoundingPlanResult {
  accountBalance: number;
  payoutPct: number;
  baseRiskPct: number;
  baseStake: number;
  martingaleSteps: number;
  martingaleMultiplier: number;
  martingaleRows: MartingaleStepRow[];
  totalChainExposure: number;
  totalChainExposurePct: number;
  safeRiskRating: ChainRiskRating;
  compoundingRows: CompoundingSessionRow[];
  projectedFinalBalance: number;
  projectedBankedProfit: number;
  projectedTotalProfit: number;
  projectedGrowthPct: number;
}

export function calculateCompoundingAndMartingalePlan(input: {
  accountBalance: number;
  baseRiskPct: number;
  payoutPct: number;
  martingaleSteps: number;
  martingaleMultiplier: number;
  compoundingSessions: number;
  reinvestProfitPct: number;
  winsPerSession: number;
}): CompoundingPlanResult {
  const clamp = (val: number, fallback: number, min: number, max: number) => {
    const safe = Number.isFinite(val) ? val : fallback;
    return Math.min(max, Math.max(min, safe));
  };

  const accountBalance = Number(clamp(input.accountBalance, 500, 10, 1_000_000).toFixed(2));
  const baseRiskPct = Number(clamp(input.baseRiskPct, 2, 0.25, 50).toFixed(2));
  const payoutPct = Number(clamp(input.payoutPct, 92, 50, 100).toFixed(1));
  const payoutRatio = payoutPct / 100;
  const martingaleSteps = Math.round(clamp(input.martingaleSteps, 2, 0, 4));
  const martingaleMultiplier = Number(clamp(input.martingaleMultiplier, 2.15, 1.2, 3.5).toFixed(2));
  const compoundingSessions = Math.round(clamp(input.compoundingSessions, 5, 1, 12));
  const reinvestProfitPct = Math.round(clamp(input.reinvestProfitPct, 100, 25, 100));
  const winsPerSession = Math.round(clamp(input.winsPerSession, 3, 1, 10));

  const computeBaseStake = (bal: number) =>
    Number(Math.min(bal, Math.max(1, (bal * baseRiskPct) / 100)).toFixed(2));

  const baseStake = computeBaseStake(accountBalance);

  const martingaleRows: MartingaleStepRow[] = [];
  let priorLossSum = 0;
  for (let step = 0; step <= martingaleSteps; step += 1) {
    const stake = Number((baseStake * Math.pow(martingaleMultiplier, step)).toFixed(2));
    const cumulativeRisk = Number((priorLossSum + stake).toFixed(2));
    const grossWinReturn = Number((stake * payoutRatio).toFixed(2));
    const netProfitIfWon = Number((grossWinReturn - priorLossSum).toFixed(2));
    const balanceDrawdownPct = Number(((cumulativeRisk / accountBalance) * 100).toFixed(1));
    const remainingBalanceIfLost = Number((accountBalance - cumulativeRisk).toFixed(2));
    martingaleRows.push({
      step,
      label: step === 0 ? 'Base Entry' : `Step ${step} (MTG)`,
      stake,
      cumulativeRisk,
      balanceDrawdownPct,
      grossWinReturn,
      netProfitIfWon,
      remainingBalanceIfLost,
      isWithinBalance: cumulativeRisk <= accountBalance,
    });
    priorLossSum = cumulativeRisk;
  }

  const totalChainExposure =
    martingaleRows.length > 0 ? martingaleRows[martingaleRows.length - 1].cumulativeRisk : baseStake;
  const totalChainExposurePct = Number(((totalChainExposure / accountBalance) * 100).toFixed(1));

  let safeRiskRating: ChainRiskRating = 'CONSERVATIVE';
  if (totalChainExposurePct > 35) {
    safeRiskRating = 'HIGH RISK';
  } else if (totalChainExposurePct > 20) {
    safeRiskRating = 'AGGRESSIVE';
  } else if (totalChainExposurePct > 10) {
    safeRiskRating = 'BALANCED';
  }

  const compoundingRows: CompoundingSessionRow[] = [];
  let rollingBalance = accountBalance;
  let totalBanked = 0;

  for (let session = 1; session <= compoundingSessions; session += 1) {
    const sessionBaseStake = computeBaseStake(rollingBalance);
    const step1MtgStake =
      martingaleSteps >= 1
        ? Number((sessionBaseStake * martingaleMultiplier).toFixed(2))
        : 0;

    let fullChainExposure = 0;
    for (let s = 0; s <= martingaleSteps; s += 1) {
      fullChainExposure += Number((sessionBaseStake * Math.pow(martingaleMultiplier, s)).toFixed(2));
    }
    fullChainExposure = Number(fullChainExposure.toFixed(2));

    const cycleGrossProfit = Number((sessionBaseStake * payoutRatio * winsPerSession).toFixed(2));
    const reinvestedProfit = Number((cycleGrossProfit * (reinvestProfitPct / 100)).toFixed(2));
    const bankedProfit = Number((cycleGrossProfit - reinvestedProfit).toFixed(2));
    const endingBalance = Number((rollingBalance + reinvestedProfit).toFixed(2));
    totalBanked = Number((totalBanked + bankedProfit).toFixed(2));
    const totalValue = endingBalance + totalBanked;
    const cumulativeGainPct = Number(
      (((totalValue - accountBalance) / accountBalance) * 100).toFixed(1)
    );

    compoundingRows.push({
      session,
      startingBalance: Number(rollingBalance.toFixed(2)),
      baseStake: sessionBaseStake,
      step1MtgStake,
      fullChainExposure,
      cycleGrossProfit,
      reinvestedProfit,
      bankedProfit,
      endingBalance,
      cumulativeGainPct,
    });

    rollingBalance = endingBalance;
  }

  const projectedFinalBalance = Number(rollingBalance.toFixed(2));
  const projectedTotalProfit = Number(
    (projectedFinalBalance + totalBanked - accountBalance).toFixed(2)
  );
  const projectedGrowthPct = Number(((projectedTotalProfit / accountBalance) * 100).toFixed(1));

  return {
    accountBalance,
    payoutPct,
    baseRiskPct,
    baseStake,
    martingaleSteps,
    martingaleMultiplier,
    martingaleRows,
    totalChainExposure,
    totalChainExposurePct,
    safeRiskRating,
    compoundingRows,
    projectedFinalBalance,
    projectedBankedProfit: totalBanked,
    projectedTotalProfit,
    projectedGrowthPct,
  };
}

export type ChannelPostMediaType =
  | 'photo'
  | 'video'
  | 'video_note'
  | 'animation'
  | 'document'
  | 'audio'
  | 'voice'
  | 'sticker'
  | 'poll'
  | 'text';

export interface ChannelStampLogEntry {
  id: string;
  messageId: number;
  mediaType: ChannelPostMediaType;
  preview: string;
  stamped: boolean;
  error?: string;
  timestamp: string;
}

export function getChannelPostMediaType(post: Record<string, unknown>): ChannelPostMediaType {
  if (Array.isArray(post.photo) && post.photo.length > 0) return 'photo';
  if (post.video && typeof post.video === 'object') return 'video';
  if (post.video_note && typeof post.video_note === 'object') return 'video_note';
  if (post.animation && typeof post.animation === 'object') return 'animation';
  if (post.document && typeof post.document === 'object') return 'document';
  if (post.audio && typeof post.audio === 'object') return 'audio';
  if (post.voice && typeof post.voice === 'object') return 'voice';
  if (post.sticker && typeof post.sticker === 'object') return 'sticker';
  if (post.poll && typeof post.poll === 'object') return 'poll';
  return 'text';
}

export function parseTelegramMessageId(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    const n = Number(trimmed);
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  }
  const urlMatch = trimmed.match(/t\.me\/(?:c\/\d+\/)?(?:[A-Za-z0-9_]+\/)?(\d+)(?:[/?#].*)?$/i);
  if (urlMatch) {
    const n = Number(urlMatch[1]);
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  }
  return null;
}

export type StickerTheme = 'gold' | 'emerald' | 'blue' | 'crimson';
export type StickerMode = 'generated' | 'file_id' | 'pack_url' | 'uploaded';
export type StickerVariant = 'signal' | 'direct_win' | 'mtg_win' | 'vip_desk';
export type StickerArtStyle = 'crown_vip' | 'sniper_bull' | 'trophy_boom' | 'diamond_pro';

export interface StickerConfig {
  enabled: boolean;
  animated?: boolean;
  mode: StickerMode;
  theme: StickerTheme;
  artStyle?: StickerArtStyle;
  brandHandle: string;
  badgeTitle: string;
  badgeSubtitle: string;
  attachOnSignal: boolean;
  attachOnWinResult: boolean;
  attachOnGreeting: boolean;
  attachButtonsOnSticker: boolean;
  stickerFileId?: string;
  stickerPackUrl?: string;
  customStickerDataUrl?: string;
}

export const DEFAULT_STICKER_CONFIG: StickerConfig = {
  enabled: true,
  animated: true,
  mode: 'generated',
  theme: 'gold',
  artStyle: 'crown_vip',
  brandHandle: '@TraderOnlineluter',
  badgeTitle: 'VIP SNIPER',
  badgeSubtitle: '50START REAL',
  attachOnSignal: true,
  attachOnWinResult: true,
  attachOnGreeting: true,
  attachButtonsOnSticker: true,
  stickerFileId: '',
  stickerPackUrl: '',
};

export function parseTelegramStickerPackName(raw: string): string | null {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/t\.me\/addstickers\/([A-Za-z0-9_]{3,64})/i);
  if (urlMatch) return urlMatch[1];
  if (/^[A-Za-z0-9_]{3,64}$/.test(trimmed)) return trimmed;
  return null;
}

export function sanitizeStickerConfig(raw?: Partial<StickerConfig> | null): StickerConfig {
  const src = raw ?? DEFAULT_STICKER_CONFIG;
  const theme: StickerTheme =
    src.theme === 'emerald' || src.theme === 'blue' || src.theme === 'crimson' ? src.theme : 'gold';
  const artStyle: StickerArtStyle =
    src.artStyle === 'sniper_bull' || src.artStyle === 'trophy_boom' || src.artStyle === 'diamond_pro'
      ? src.artStyle
      : 'crown_vip';
  const mode: StickerMode =
    src.mode === 'file_id' || src.mode === 'pack_url' || src.mode === 'uploaded'
      ? src.mode
      : 'generated';
  const rawHandle = String(src.brandHandle ?? '@TraderOnlineluter').trim().slice(0, 48);
  const brandHandle = rawHandle
    ? rawHandle.startsWith('@')
      ? rawHandle
      : `@${rawHandle}`
    : '@TraderOnlineluter';
  const badgeTitle = String(src.badgeTitle ?? 'VIP SNIPER').trim().slice(0, 28) || 'VIP SNIPER';
  const badgeSubtitle = String(src.badgeSubtitle ?? '50START REAL').trim().slice(0, 28) || '50START REAL';
  const stickerFileId = String(src.stickerFileId ?? '').trim().slice(0, 160);
  const stickerPackUrl = String(src.stickerPackUrl ?? '').trim().slice(0, 180);

  return {
    enabled: src.enabled !== false,
    animated: src.animated !== false,
    mode,
    theme,
    artStyle,
    brandHandle,
    badgeTitle,
    badgeSubtitle,
    attachOnSignal: src.attachOnSignal !== false,
    attachOnWinResult: src.attachOnWinResult !== false,
    attachOnGreeting: src.attachOnGreeting !== false,
    attachButtonsOnSticker: src.attachButtonsOnSticker !== false,
    stickerFileId,
    stickerPackUrl,
    ...(typeof src.customStickerDataUrl === 'string' && src.customStickerDataUrl.startsWith('data:image/')
      ? { customStickerDataUrl: src.customStickerDataUrl }
      : {}),
  };
}



