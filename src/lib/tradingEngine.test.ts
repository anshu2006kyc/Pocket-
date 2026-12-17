import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DAILY_SCHEDULE,
  DEFAULT_GREETING_IMAGE_FILES,
  DEFAULT_HUMAN_MESSAGING,
  DEFAULT_REBRAND_CONFIG,
  DEFAULT_STRATEGY_CONFIG,
  POCKET_ASSETS,
  VIP_DESK_PRESETS,
  type TradingSignal,
  buildHumanGreetingMessage,
  buildSessionProofSummary,
  buildSignalFromCandle,
  buildTelegramInlineKeyboard,
  calculateCompoundingAndMartingalePlan,
  calculateEMA,
  calculateRSI,
  classifySetupGrade,
  evaluateRiskGuardState,
  evaluateSignalAt,
  findDueGreetingSlot,
  formatTelegramProofMessage,
  formatTelegramResultMessage,
  formatTelegramSignalMessage,
  generateCandles,
  getAssetInfo,
  getChannelPostMediaType,
  getEffectiveCompoundingConfig,
  getEffectiveRiskConfig,
  getLocalTimeParts,
  getVipDeskPresetMessage,
  handleBotCommand,
  isWithinDailySchedule,
  parseTelegramMessageId,
  rebrandChannelMessage,
  resolveSignalOutcome,
  runBacktest,
  sanitizeHttpUrl,
  scanBestOpportunity,
  trainStrategy,
} from './tradingEngine.ts';
import { renderCandlestickChartPng, renderSessionProofPng } from './chartPngRenderer.ts';

test('generateCandles creates valid deterministic OHLCV candles', () => {
  const c1 = generateCandles('EUR/USD OTC', 'M1', 120, 1);
  const c2 = generateCandles('EUR/USD OTC', 'M1', 120, 1);
  assert.equal(c1.length, 120);
  assert.deepEqual(c1, c2);
  for (const bar of c1) {
    assert.ok(bar.high >= Math.max(bar.open, bar.close));
    assert.ok(bar.low <= Math.min(bar.open, bar.close));
  }
});

test('technical indicators stay within mathematical bounds', () => {
  const candles = generateCandles('GBP/USD OTC', 'M5', 140);
  const closes = candles.map((c) => c.close);
  const rsi = calculateRSI(closes, 14);
  const ema = calculateEMA(closes, 9);
  assert.equal(rsi.length, closes.length);
  assert.equal(ema.length, closes.length);
  for (const val of rsi) {
    assert.ok(val >= 0 && val <= 100);
  }
});

test('trainStrategy optimizes parameters and produces ranked candidates', () => {
  const candles = generateCandles('EUR/USD OTC', 'M1', 200);
  const result = trainStrategy(candles, DEFAULT_STRATEGY_CONFIG, 'EUR/USD OTC', 'M1');
  assert.equal(result.asset, 'EUR/USD OTC');
  assert.equal(result.candidates.length, 6);
  assert.ok(result.bestCandidate.score >= result.candidates[1].score);
  assert.ok(result.bestCandidate.backtest.totalSignals > 0);
  assert.ok(result.bestCandidate.backtest.winRate >= 0 && result.bestCandidate.backtest.winRate <= 100);
});

test('formatTelegramSignalMessage supports both Hinglish and English Pocket Option copy', () => {
  const candles = generateCandles('USD/JPY OTC', 'M3', 100);
  const signal = buildSignalFromCandle(candles, DEFAULT_STRATEGY_CONFIG, 'USD/JPY OTC', 'M3', true);
  const asset = getAssetInfo('USD/JPY OTC');

  const hinglishMsg = formatTelegramSignalMessage(
    signal,
    { ...DEFAULT_STRATEGY_CONFIG, language: 'hinglish' },
    asset
  );
  assert.match(hinglishMsg, /POCKET OPTION VIP SIGNAL/);
  assert.match(hinglishMsg, /USD\/JPY OTC/);

  const englishMsg = formatTelegramSignalMessage(
    signal,
    { ...DEFAULT_STRATEGY_CONFIG, language: 'en' },
    asset
  );
  assert.match(englishMsg, /POCKET OPTION SIGNAL/);
  assert.match(englishMsg, /Confidence:/);
});

test('handleBotCommand parses /pair, /signal, /martingale, and /stats with inline CTA button', () => {
  const state = {
    activeAsset: POCKET_ASSETS[0].symbol,
    activeTimeframe: 'M1' as const,
    config: DEFAULT_STRATEGY_CONFIG,
    recentSignals: [],
    lastTraining: null,
  };

  const pairRes = handleBotCommand('/pair GBP/USD OTC', state);
  assert.equal(pairRes.updatedAsset, 'GBP/USD OTC');
  assert.ok(pairRes.inlineButton?.url);

  const sigRes = handleBotCommand('/signal', state);
  assert.ok(sigRes.generatedSignal);
  assert.match(sigRes.reply, /EUR\/USD OTC/);
  assert.ok(sigRes.inlineButton?.url);

  const mtgRes = handleBotCommand('/martingale', state);
  assert.equal(mtgRes.updatedConfig?.useMartingale, false);
  assert.ok(mtgRes.inlineButton?.url);

  const statsRes = handleBotCommand('/stats', state);
  assert.match(statsRes.reply, /Win Rate:/);
  assert.ok(statsRes.inlineButton?.url);

  const bt = runBacktest(
    generateCandles('EUR/USD OTC', 'M1', 160),
    DEFAULT_STRATEGY_CONFIG,
    'EUR/USD OTC',
    'M1'
  );
  assert.ok(bt.equityCurve.length >= 1);
});

test('isWithinDailySchedule enforces daily quota and UTC session hours', () => {
  const sampleDate = new Date('2026-12-11T10:30:00Z');
  const active = {
    ...DEFAULT_DAILY_SCHEDULE,
    enabled: true,
    mode24x7: false,
    startHourUtc: 8,
    endHourUtc: 16,
    maxSignalsPerDay: 10,
    sentTodayCount: 3,
    sentTodayDate: '2026-12-11',
  };
  assert.equal(isWithinDailySchedule(active, sampleDate), true);
  assert.equal(isWithinDailySchedule({ ...active, sentTodayCount: 10 }, sampleDate), false);
  assert.equal(isWithinDailySchedule({ ...active, startHourUtc: 12, endHourUtc: 18 }, sampleDate), false);
  assert.equal(
    isWithinDailySchedule({ ...active, mode24x7: true, sentTodayCount: 9999, startHourUtc: 12, endHourUtc: 18 }, sampleDate),
    true
  );
});

test('renderCandlestickChartPng emits a valid PNG buffer', () => {
  const candles = generateCandles('BTC/USD', 'M1', 60);
  const png = renderCandlestickChartPng(candles, 'CALL');
  assert.ok(png.length > 500);
  assert.equal(png[0], 0x89);
  assert.equal(png[1], 0x50);
  assert.equal(png[2], 0x4e);
  assert.equal(png[3], 0x47);
});

test('resolveSignalOutcome and formatTelegramResultMessage compute WIN and LOSS accurately', () => {
  const candles = generateCandles('EUR/USD OTC', 'M1', 80);
  const asset = getAssetInfo('EUR/USD OTC');
  const rawSig = buildSignalFromCandle(candles, DEFAULT_STRATEGY_CONFIG, 'EUR/USD OTC', 'M1', true);
  const forceCallSig = { ...rawSig, direction: 'CALL' as const, entryPrice: 1.08500 };

  const wonSig = resolveSignalOutcome(forceCallSig, 1.08580, DEFAULT_STRATEGY_CONFIG, asset);
  assert.equal(wonSig.outcome, 'WIN');
  assert.ok(wonSig.profitDelta > 0);

  const msg = formatTelegramResultMessage(wonSig, DEFAULT_STRATEGY_CONFIG, asset);
  assert.match(msg, /DIRECT WIN/);
  assert.match(msg, /\+\$/);

  const lostSig = resolveSignalOutcome(forceCallSig, 1.08410, DEFAULT_STRATEGY_CONFIG, asset);
  assert.equal(lostSig.outcome, 'LOSS');
  assert.ok(lostSig.profitDelta < 0);
});

test('sanitizeHttpUrl and buildTelegramInlineKeyboard enforce safe URLs and attach Pocket Option + @TraderOnlineluter DM buttons', () => {
  assert.equal(sanitizeHttpUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeHttpUrl('not-a-url'), '');
  const valid = sanitizeHttpUrl(DEFAULT_STRATEGY_CONFIG.brokerJoinUrl);
  assert.ok(valid.startsWith('https://u3.shortink.io/register'));

  const markup = buildTelegramInlineKeyboard(DEFAULT_STRATEGY_CONFIG);
  assert.ok(markup);
  assert.equal(markup?.inline_keyboard.length, 1);
  assert.equal(markup?.inline_keyboard[0].length, 2);
  assert.equal(markup?.inline_keyboard[0][0].url, valid);
  assert.match(markup?.inline_keyboard[0][0].text ?? '', /50START/);
  assert.equal(markup?.inline_keyboard[0][1].url, 'https://t.me/TraderOnlineluter');
  assert.match(markup?.inline_keyboard[0][1].text ?? '', /TraderOnlineluter/);

  const cleared = buildTelegramInlineKeyboard({
    ...DEFAULT_STRATEGY_CONFIG,
    brokerJoinUrl: '',
    dmButtonEnabled: false,
  });
  assert.equal(cleared, undefined);

  const customEdited = buildTelegramInlineKeyboard({
    ...DEFAULT_STRATEGY_CONFIG,
    brokerButtonEnabled: true,
    brokerButtonText: '💎 Join VIP Desk',
    brokerJoinUrl: 'https://example.com/vip',
    dmButtonEnabled: true,
    dmButtonText: '📩 Chat Admin',
    dmUsername: '@MyCustomAdmin',
  });
  assert.equal(customEdited?.inline_keyboard[0][0].text, '💎 Join VIP Desk');
  assert.equal(customEdited?.inline_keyboard[0][0].url, 'https://example.com/vip');
  assert.equal(customEdited?.inline_keyboard[0][1].text, '📩 Chat Admin');
  assert.equal(customEdited?.inline_keyboard[0][1].url, 'https://t.me/MyCustomAdmin');

  const onlyDm = buildTelegramInlineKeyboard({
    ...DEFAULT_STRATEGY_CONFIG,
    brokerButtonEnabled: false,
    dmButtonEnabled: true,
  });
  assert.equal(onlyDm?.inline_keyboard[0].length, 1);
  assert.equal(onlyDm?.inline_keyboard[0][0].url, 'https://t.me/TraderOnlineluter');

  assert.equal(DEFAULT_DAILY_SCHEDULE.allowRealAccountTrading, true);
  assert.equal(DEFAULT_DAILY_SCHEDULE.mode24x7, true);
});

test('human greeting messages cover all 4 slots cleanly with trade button default ON and honor IST schedule', () => {
  assert.equal(DEFAULT_HUMAN_MESSAGING.attachImages, true);
  assert.equal(DEFAULT_HUMAN_MESSAGING.includeTradeButton, true);
  assert.ok(DEFAULT_GREETING_IMAGE_FILES.morning.endsWith('.jpg'));
  assert.ok(DEFAULT_GREETING_IMAGE_FILES.afternoon.endsWith('.jpg'));
  assert.ok(DEFAULT_GREETING_IMAGE_FILES.evening.endsWith('.jpg'));
  assert.ok(DEFAULT_GREETING_IMAGE_FILES.night.endsWith('.jpg'));

  const sampleUtc = new Date('2026-12-11T02:30:00Z'); // 08:00 IST
  const ist = getLocalTimeParts(sampleUtc, 'Asia/Kolkata');
  assert.equal(ist.hour, 8);

  const due = findDueGreetingSlot(DEFAULT_HUMAN_MESSAGING, sampleUtc);
  assert.equal(due?.slot.slot, 'morning');

  for (const slot of ['morning', 'afternoon', 'evening', 'night'] as const) {
    const hinglishText = buildHumanGreetingMessage(slot, DEFAULT_HUMAN_MESSAGING, 'hinglish', sampleUtc);
    const englishText = buildHumanGreetingMessage(slot, DEFAULT_HUMAN_MESSAGING, 'en', sampleUtc);
    assert.ok(hinglishText.length > 20);
    assert.ok(englishText.length > 20);
    assert.equal(/\bbot\b|automated/i.test(hinglishText), false);
    assert.equal(/\bbot\b|automated/i.test(englishText), false);
  }
});

test('buildSessionProofSummary, formatTelegramProofMessage, and renderSessionProofPng emit valid recap proof', () => {
  const candles = generateCandles('EUR/USD OTC', 'M1', 100);
  const asset = getAssetInfo('EUR/USD OTC');
  const s1 = resolveSignalOutcome(
    { ...buildSignalFromCandle(candles, DEFAULT_STRATEGY_CONFIG, 'EUR/USD OTC', 'M1', true), direction: 'CALL', entryPrice: 1.08500 },
    1.08560,
    DEFAULT_STRATEGY_CONFIG,
    asset
  );
  const s2 = resolveSignalOutcome(
    { ...buildSignalFromCandle(candles, DEFAULT_STRATEGY_CONFIG, 'EUR/USD OTC', 'M1', true), id: 's2', direction: 'CALL', entryPrice: 1.08500 },
    1.08440,
    DEFAULT_STRATEGY_CONFIG,
    asset
  );

  const summary = buildSessionProofSummary([s1, s2], DEFAULT_STRATEGY_CONFIG, new Date('2026-12-11T12:00:00Z'));
  assert.equal(summary.totalResolved, 2);
  assert.equal(summary.winRate, 50);

  const caption = formatTelegramProofMessage(summary, DEFAULT_STRATEGY_CONFIG);
  assert.match(caption, /SESSION RESULT RECAP/);

  const png = renderSessionProofPng(summary);
  assert.ok(png.length > 500);
  assert.equal(png[0], 0x89);
});

test('VIP_DESK_PRESETS emit authentic pro-trader Telegram updates without bot wording', () => {
  assert.equal(VIP_DESK_PRESETS.length, 4);
  for (const preset of VIP_DESK_PRESETS) {
    assert.equal(preset.includeButtonDefault, true);
    const hinglishCopy = getVipDeskPresetMessage(preset.key, {
      ...DEFAULT_STRATEGY_CONFIG,
      language: 'hinglish',
    });
    assert.ok(hinglishCopy.length > 80);
    assert.equal(/\bbot\b|automated/i.test(hinglishCopy), false);
  }
});

test('evaluateRiskGuardState enforces daily stop-loss, daily take-profit, and consecutive-loss cool-down', () => {
  const baseCandles = generateCandles('EUR/USD OTC', 'M1', 80);
  const template = buildSignalFromCandle(baseCandles, DEFAULT_STRATEGY_CONFIG, 'EUR/USD OTC', 'M1', true);
  const nowMs = Date.UTC(2026, 11, 11, 14, 0, 0);

  const makeResolved = (
    id: string,
    minutesAgo: number,
    outcome: 'WIN' | 'LOSS',
    profitDelta: number
  ): TradingSignal => ({
    ...template,
    id,
    timestamp: nowMs - minutesAgo * 60_000,
    outcome,
    profitDelta,
  });

  const tpConfig = {
    ...DEFAULT_STRATEGY_CONFIG,
    riskManagement: {
      dailyStopLossEnabled: true,
      dailyStopLossAmount: 200,
      dailyTakeProfitEnabled: true,
      dailyTakeProfitAmount: 100,
      coolDownEnabled: true,
      maxConsecutiveLosses: 3,
      coolDownMinutes: 15,
    },
  };
  const winSignals = [
    makeResolved('w1', 10, 'WIN', 65),
    makeResolved('w2', 20, 'WIN', 50),
  ];
  const tpGuard = evaluateRiskGuardState(winSignals, tpConfig, nowMs);
  assert.equal(tpGuard.blocked, true);
  assert.equal(tpGuard.reason, 'DAILY_TAKE_PROFIT');
  assert.equal(tpGuard.dailyPnl, 115);

  const slGuard = evaluateRiskGuardState(
    [makeResolved('l1', 5, 'LOSS', -210)],
    tpConfig,
    nowMs
  );
  assert.equal(slGuard.blocked, true);
  assert.equal(slGuard.reason, 'DAILY_STOP_LOSS');

  const coolGuard = evaluateRiskGuardState(
    [
      makeResolved('c1', 3, 'LOSS', -25),
      makeResolved('c2', 6, 'LOSS', -25),
      makeResolved('c3', 9, 'LOSS', -25),
    ],
    tpConfig,
    nowMs
  );
  assert.equal(coolGuard.blocked, true);
  assert.equal(coolGuard.reason, 'CONSECUTIVE_LOSS_COOLDOWN');
});

test('runBacktest enforces daily take-profit & stop-loss and scanBestOpportunity ranks all 6 pairs', () => {
  const candles = generateCandles('EUR/USD OTC', 'M1', 220);
  const strictConfig = {
    ...DEFAULT_STRATEGY_CONFIG,
    useMartingale: false,
    stakeAmount: 50,
    minConfidence: 60,
    riskManagement: {
      dailyStopLossEnabled: true,
      dailyStopLossAmount: 40,
      dailyTakeProfitEnabled: true,
      dailyTakeProfitAmount: 45,
      coolDownEnabled: true,
      maxConsecutiveLosses: 1,
      coolDownMinutes: 10,
    },
  };
  const strictBt = runBacktest(candles, strictConfig, 'EUR/USD OTC', 'M1');
  assert.ok(strictBt.skippedByRiskGuard > 0);
  assert.equal(getEffectiveRiskConfig(strictConfig).dailyTakeProfitAmount, 45);

  const candlesByAsset: Record<string, typeof candles> = {};
  for (const a of POCKET_ASSETS) {
    candlesByAsset[a.symbol] = generateCandles(a.symbol, 'M1', 120);
  }
  const scanRes = scanBestOpportunity(candlesByAsset, DEFAULT_STRATEGY_CONFIG, 'M1');
  assert.equal(scanRes.ranked.length, POCKET_ASSETS.length);
  assert.equal(scanRes.best.asset, scanRes.ranked[0].asset);
  assert.ok(scanRes.ranked[0].edgeScore >= scanRes.ranked[scanRes.ranked.length - 1].edgeScore);
});

test('rebrandChannelMessage swaps competitor @mentions, links, and promo codes with user brand', () => {
  const raw =
    '🔥 JOIN @CompetitorDesk — Code: OLD99 — Link: https://t.me/other_vip_signal';
  const result = rebrandChannelMessage(raw, DEFAULT_REBRAND_CONFIG, DEFAULT_STRATEGY_CONFIG);
  assert.equal(result.removedMentionsCount, 1);
  assert.equal(result.replacedLinksCount, 1);
  assert.match(result.rebrandedText, /@BhaiBillionaireVIP/);
  assert.match(result.rebrandedText, /Code: 50START/i);
  assert.match(result.rebrandedText, /u3\.shortink\.io/);
  assert.equal(result.rebrandedText.includes('CompetitorDesk'), false);
  assert.equal(result.rebrandedText.includes('other_vip_signal'), false);
});

test('buildSignalFromCandle always produces unique IDs on consecutive calls for the same candle', () => {
  const candles = generateCandles('EUR/USD OTC', 'M1', 120);
  const s1 = buildSignalFromCandle(candles, DEFAULT_STRATEGY_CONFIG, 'EUR/USD OTC', 'M1', true);
  const s2 = buildSignalFromCandle(candles, DEFAULT_STRATEGY_CONFIG, 'EUR/USD OTC', 'M1', true);
  assert.notEqual(s1.id, s2.id);
});

test('calculateCompoundingAndMartingalePlan computes exact progressive MTG stakes and compounding growth', () => {
  const plan = calculateCompoundingAndMartingalePlan({
    accountBalance: 1000,
    baseRiskPct: 2,
    payoutPct: 92,
    martingaleSteps: 2,
    martingaleMultiplier: 2.15,
    compoundingSessions: 4,
    reinvestProfitPct: 100,
    winsPerSession: 3,
  });

  assert.equal(plan.baseStake, 20);
  assert.equal(plan.martingaleRows.length, 3);
  assert.equal(plan.martingaleRows[0].stake, 20);
  assert.equal(plan.martingaleRows[1].stake, 43);
  assert.equal(plan.martingaleRows[2].stake, 92.45);
  assert.equal(plan.martingaleRows[2].cumulativeRisk, 155.45);
  assert.equal(plan.totalChainExposurePct, 15.5);
  assert.equal(plan.safeRiskRating, 'BALANCED');
  assert.ok(plan.martingaleRows[1].netProfitIfWon > 0);
  assert.ok(plan.martingaleRows[2].netProfitIfWon > 0);

  assert.equal(plan.compoundingRows.length, 4);
  assert.ok(plan.compoundingRows[3].baseStake > plan.compoundingRows[0].baseStake);
  assert.ok(plan.projectedFinalBalance > 1000);
  assert.equal(plan.projectedBankedProfit, 0);

  const partial = calculateCompoundingAndMartingalePlan({
    accountBalance: 500,
    baseRiskPct: 5,
    payoutPct: 90,
    martingaleSteps: 3,
    martingaleMultiplier: 2.2,
    compoundingSessions: 3,
    reinvestProfitPct: 50,
    winsPerSession: 2,
  });
  assert.equal(partial.martingaleRows.length, 4);
  assert.equal(partial.safeRiskRating, 'HIGH RISK');
  assert.ok(partial.projectedBankedProfit > 0);

  const clamped = getEffectiveCompoundingConfig({
    ...DEFAULT_STRATEGY_CONFIG,
    compounding: {
      accountBalance: -50,
      baseRiskPct: 99,
      martingaleSteps: 9,
      martingaleMultiplier: 0.5,
      compoundingSessions: 0,
      reinvestProfitPct: 10,
      winsPerSession: 25,
    },
  });
  assert.equal(clamped.accountBalance, 10);
  assert.equal(clamped.baseRiskPct, 50);
  assert.equal(clamped.martingaleSteps, 4);
  assert.equal(clamped.martingaleMultiplier, 1.2);
  assert.equal(clamped.compoundingSessions, 1);
  assert.equal(clamped.reinvestProfitPct, 25);
  assert.equal(clamped.winsPerSession, 10);
});

test('parseTelegramMessageId parses numeric IDs and Telegram t.me URLs cleanly', () => {
  assert.equal(parseTelegramMessageId('1482'), 1482);
  assert.equal(parseTelegramMessageId('https://t.me/BhaiBillionaireVIP/921'), 921);
  assert.equal(parseTelegramMessageId('https://t.me/c/2255889911/407?single'), 407);
  assert.equal(parseTelegramMessageId('not-a-post'), null);
  assert.equal(parseTelegramMessageId('0'), null);
});

test('getChannelPostMediaType classifies photo, video, document, animation, audio, voice, and text posts', () => {
  assert.equal(getChannelPostMediaType({ photo: [{ file_id: 'abc' }] }), 'photo');
  assert.equal(getChannelPostMediaType({ video: { file_id: 'v1' } }), 'video');
  assert.equal(getChannelPostMediaType({ animation: { file_id: 'g1' } }), 'animation');
  assert.equal(getChannelPostMediaType({ document: { file_id: 'd1' } }), 'document');
  assert.equal(getChannelPostMediaType({ audio: { file_id: 'a1' } }), 'audio');
  assert.equal(getChannelPostMediaType({ voice: { file_id: 'vo1' } }), 'voice');
  assert.equal(getChannelPostMediaType({}), 'text');
});

test('evaluateSignalAt classifies choppy candles safely and scanBestOpportunity populates setupGrade and defaults', () => {
  assert.equal(DEFAULT_DAILY_SCHEDULE.strictMarketMatch, true);
  assert.equal(DEFAULT_DAILY_SCHEDULE.sniperFilterEnabled, true);

  // Build alternating micro-doji choppy candles where price goes nowhere
  const baseTime = 1765000000;
  const choppyCandles = Array.from({ length: 70 }, (_, idx) => {
    const dir = idx % 2 === 0 ? 1 : -1;
    const open = 1.085;
    const close = open + dir * 0.00002;
    return {
      time: baseTime + idx * 60,
      open,
      high: 1.08525,
      low: 1.08475,
      close,
      volume: 110,
    };
  });

  const evalChoppy = evaluateSignalAt(
    choppyCandles,
    choppyCandles.length - 1,
    DEFAULT_STRATEGY_CONFIG,
    'EUR/USD OTC',
    'M1'
  );
  assert.equal(evalChoppy.indicators.marketRegime, 'CHOPPY');
  assert.ok(evalChoppy.confidence < DEFAULT_STRATEGY_CONFIG.minConfidence);
  assert.equal(
    classifySetupGrade(
      evalChoppy.confidence,
      DEFAULT_STRATEGY_CONFIG.minConfidence,
      evalChoppy.indicators.marketRegime
    ),
    'CHOPPY (SKIP)'
  );
  assert.equal(classifySetupGrade(78, 68, 'TRENDING'), 'A+ SNIPER');
  assert.equal(classifySetupGrade(69, 68, 'REVERSAL'), 'B SETUP');

  const candlesByAsset: Record<string, typeof choppyCandles> = {};
  for (const a of POCKET_ASSETS) {
    candlesByAsset[a.symbol] = generateCandles(a.symbol, 'M1', 120);
  }
  const scanned = scanBestOpportunity(candlesByAsset, DEFAULT_STRATEGY_CONFIG, 'M1');
  for (const opp of scanned.ranked) {
    assert.ok(
      opp.marketRegime === 'TRENDING' ||
        opp.marketRegime === 'REVERSAL' ||
        opp.marketRegime === 'CHOPPY'
    );
    assert.ok(
      opp.setupGrade === 'A+ SNIPER' ||
        opp.setupGrade === 'B SETUP' ||
        opp.setupGrade === 'CHOPPY (SKIP)'
    );
  }
});


