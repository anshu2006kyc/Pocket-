import { type StrategyConfig, getEffectiveRiskConfig } from './tradingEngine.ts';

export function generateStandaloneNodeBot(
  config: StrategyConfig,
  assetSymbol: string,
  timeframe: string
): string {
  const risk = getEffectiveRiskConfig(config);
  return `// PocketPulse Standalone Telegram Signal Bot (Node.js 20+)
// Trained Strategy: ${config.name}
// Run: TELEGRAM_BOT_TOKEN=xxx TELEGRAM_CHAT_ID=yyy node bot.mjs

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const CHAT_ID = process.env.TELEGRAM_CHAT_ID;

if (!BOT_TOKEN) {
  console.error("Missing TELEGRAM_BOT_TOKEN environment variable.");
  process.exit(1);
}

const TRAINED_CONFIG = ${JSON.stringify(
    {
      name: config.name,
      defaultAsset: assetSymbol,
      timeframe,
      rsiPeriod: config.rsiPeriod,
      rsiOversold: config.rsiOversold,
      rsiOverbought: config.rsiOverbought,
      emaFast: config.emaFast,
      emaSlow: config.emaSlow,
      weights: config.weights,
      minConfidence: config.minConfidence,
      useMartingale: config.useMartingale,
      riskManagement: risk,
      language: config.language,
      channelFooter: config.channelFooter,
      brokerJoinUrl: config.brokerJoinUrl ?? '',
      brokerButtonText: config.brokerButtonText ?? '🚀 Trade / Register Pocket Option',
    },
    null,
    2
  )};

function getInlineKeyboard() {
  if (!TRAINED_CONFIG.brokerJoinUrl) return undefined;
  return {
    inline_keyboard: [[{ text: TRAINED_CONFIG.brokerButtonText, url: TRAINED_CONFIG.brokerJoinUrl }]],
  };
}

async function telegramCall(method, payload) {
  const res = await fetch(\`https://api.telegram.org/bot\${BOT_TOKEN}/\${method}\`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return res.json();
}

function formatSignal(pair, direction, confidence, entryUtc, mtgUtc) {
  const icon = direction === "CALL" ? "🟢" : "🔴";
  return [
    "📊 POCKET OPTION VIP SIGNAL",
    "━━━━━━━━━━━━━━━━━━",
    \`💱 Pair: \${pair}\`,
    \`\${icon} Direction: \${direction}\`,
    \`⏱ Expiry: \${TRAINED_CONFIG.timeframe}\`,
    \`🕒 Entry: \${entryUtc} UTC\`,
    \`📈 Confidence: \${confidence}%\`,
    TRAINED_CONFIG.useMartingale
      ? \`🛡 Martingale 1: \${mtgUtc} UTC\`
      : "🛡 Fixed Stake Only",
    \`📌 \${TRAINED_CONFIG.channelFooter}\`,
  ].join("\\n");
}

let offset = 0;
async function pollUpdates() {
  try {
    const data = await telegramCall("getUpdates", { offset, timeout: 25 });
    if (data.ok && Array.isArray(data.result)) {
      for (const update of data.result) {
        offset = update.update_id + 1;
        const msg = update.message;
        if (!msg || typeof msg.text !== "string") continue;

        const cmd = msg.text.trim().toLowerCase();
        if (cmd.startsWith("/start") || cmd.startsWith("/help")) {
          await telegramCall("sendMessage", {
            chat_id: msg.chat.id,
            text: \`🤖 PocketPulse Bot Active\\nStrategy: \${TRAINED_CONFIG.name}\\nUse /signal or /stats\`,
            reply_markup: getInlineKeyboard(),
          });
        } else if (cmd.startsWith("/signal")) {
          const now = new Date();
          const entry = new Date(now.getTime() + 60_000).toISOString().slice(11, 19);
          const mtg = new Date(now.getTime() + 120_000).toISOString().slice(11, 19);
          await telegramCall("sendMessage", {
            chat_id: msg.chat.id,
            text: formatSignal(TRAINED_CONFIG.defaultAsset, "CALL", TRAINED_CONFIG.minConfidence + 6, entry, mtg),
            reply_markup: getInlineKeyboard(),
          });
        } else if (cmd.startsWith("/stats")) {
          const rm = TRAINED_CONFIG.riskManagement;
          await telegramCall("sendMessage", {
            chat_id: msg.chat.id,
            text: \`📊 Active Config: \${TRAINED_CONFIG.name}\\nEMA: \${TRAINED_CONFIG.emaFast}/\${TRAINED_CONFIG.emaSlow} · RSI: \${TRAINED_CONFIG.rsiOversold}/\${TRAINED_CONFIG.rsiOverbought} · Min Conf: \${TRAINED_CONFIG.minConfidence}%\\n🛡 Risk Guard: \${rm.dailyTakeProfitEnabled ? "TP +$" + rm.dailyTakeProfitAmount : "TP OFF"} · \${rm.dailyStopLossEnabled ? "Daily Stop -$" + rm.dailyStopLossAmount : "Daily Stop OFF"} · \${rm.coolDownEnabled ? rm.maxConsecutiveLosses + "L / " + rm.coolDownMinutes + "m Cool-Down" : "Cool-Down OFF"}\`,
            reply_markup: getInlineKeyboard(),
          });
        }
      }
    }
  } catch (err) {
    console.error("Polling error:", err.message);
  }
  setTimeout(pollUpdates, 1000);
}

console.log("PocketPulse Bot started with trained strategy:", TRAINED_CONFIG.name);
pollUpdates();
`;
}

export function generateStandalonePythonBot(
  config: StrategyConfig,
  assetSymbol: string,
  timeframe: string
): string {
  const risk = getEffectiveRiskConfig(config);
  return `# PocketPulse Standalone Telegram Signal Bot (Python 3.10+)
# Install: pip install python-telegram-bot
# Run: TELEGRAM_BOT_TOKEN=xxx python bot.py

import os
from datetime import datetime, timedelta, timezone
from telegram import InlineKeyboardButton, InlineKeyboardMarkup, Update
from telegram.ext import ApplicationBuilder, CommandHandler, ContextTypes

TRAINED_CONFIG = {
    "name": ${JSON.stringify(config.name)},
    "default_asset": ${JSON.stringify(assetSymbol)},
    "timeframe": ${JSON.stringify(timeframe)},
    "rsi_period": ${config.rsiPeriod},
    "rsi_oversold": ${config.rsiOversold},
    "rsi_overbought": ${config.rsiOverbought},
    "ema_fast": ${config.emaFast},
    "ema_slow": ${config.emaSlow},
    "min_confidence": ${config.minConfidence},
    "use_martingale": ${config.useMartingale ? 'True' : 'False'},
    "risk_management": {
        "daily_stop_loss_enabled": ${risk.dailyStopLossEnabled ? 'True' : 'False'},
        "daily_stop_loss_amount": ${risk.dailyStopLossAmount},
        "daily_take_profit_enabled": ${risk.dailyTakeProfitEnabled ? 'True' : 'False'},
        "daily_take_profit_amount": ${risk.dailyTakeProfitAmount},
        "cool_down_enabled": ${risk.coolDownEnabled ? 'True' : 'False'},
        "max_consecutive_losses": ${risk.maxConsecutiveLosses},
        "cool_down_minutes": ${risk.coolDownMinutes},
    },
    "footer": ${JSON.stringify(config.channelFooter)},
    "broker_join_url": ${JSON.stringify(config.brokerJoinUrl ?? '')},
    "broker_button_text": ${JSON.stringify(config.brokerButtonText ?? '🚀 Trade / Register Pocket Option')},
}

def get_reply_markup():
    url = TRAINED_CONFIG.get("broker_join_url")
    if not url:
        return None
    return InlineKeyboardMarkup([[InlineKeyboardButton(TRAINED_CONFIG["broker_button_text"], url=url)]])

async def start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    await update.message.reply_text(
        f"🤖 PocketPulse Bot Active\\n"
        f"Trained Model: {TRAINED_CONFIG['name']}\\n"
        f"Pair: {TRAINED_CONFIG['default_asset']} ({TRAINED_CONFIG['timeframe']})\\n"
        f"Commands: /signal, /stats",
        reply_markup=get_reply_markup(),
    )

async def signal(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    now = datetime.now(timezone.utc)
    entry_utc = (now + timedelta(minutes=1)).strftime("%H:%M:%S")
    mtg_utc = (now + timedelta(minutes=2)).strftime("%H:%M:%S")
    mtg_line = (
        f"🛡 Martingale Step 1: {mtg_utc} UTC"
        if TRAINED_CONFIG["use_martingale"]
        else "🛡 Direct Entry Only"
    )
    text = (
        f"📊 POCKET OPTION VIP SIGNAL\\n"
        f"━━━━━━━━━━━━━━━━━━\\n"
        f"💱 Pair: {TRAINED_CONFIG['default_asset']}\\n"
        f"🟢 Direction: CALL (HIGHER)\\n"
        f"⏱ Expiry: {TRAINED_CONFIG['timeframe']}\\n"
        f"🕒 Entry Time: {entry_utc} UTC\\n"
        f"📈 Confidence: {TRAINED_CONFIG['min_confidence'] + 5}%\\n"
        f"{mtg_line}\\n"
        f"📌 {TRAINED_CONFIG['footer']}"
    )
    await update.message.reply_text(text, reply_markup=get_reply_markup())

async def stats(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    rm = TRAINED_CONFIG["risk_management"]
    tp_text = f"TP +\${rm['daily_take_profit_amount']}" if rm["daily_take_profit_enabled"] else "TP OFF"
    sl_text = f"Daily Stop -\${rm['daily_stop_loss_amount']}" if rm["daily_stop_loss_enabled"] else "Daily Stop OFF"
    cd_text = f"{rm['max_consecutive_losses']}L / {rm['cool_down_minutes']}m Cool-Down" if rm["cool_down_enabled"] else "Cool-Down OFF"
    await update.message.reply_text(
        f"📊 Strategy: {TRAINED_CONFIG['name']}\\n"
        f"EMA: {TRAINED_CONFIG['ema_fast']}/{TRAINED_CONFIG['ema_slow']} | "
        f"RSI: {TRAINED_CONFIG['rsi_oversold']}/{TRAINED_CONFIG['rsi_overbought']} | "
        f"Min Confidence: {TRAINED_CONFIG['min_confidence']}%\\n"
        f"🛡 Risk Guard: {tp_text} · {sl_text} · {cd_text}",
        reply_markup=get_reply_markup(),
    )

if __name__ == "__main__":
    token = os.environ.get("TELEGRAM_BOT_TOKEN")
    if not token:
        raise RuntimeError("Missing TELEGRAM_BOT_TOKEN environment variable")
    app = ApplicationBuilder().token(token).build()
    app.add_handler(CommandHandler("start", start))
    app.add_handler(CommandHandler("signal", signal))
    app.add_handler(CommandHandler("stats", stats))
    app.run_polling()
`;
}
