# PocketPulse Bot Studio — Firestore Security & Data Model Specification

## 1. Access Control Model
- **Authentication**: Firebase Authentication (Google Sign-In, verified email required: `request.auth.token.email_verified == true`).
- **Tenant Isolation**: Strict owner-only isolation under `/users/{userId}/**` where `request.auth.uid == userId`. Default catch-all denies all unauthenticated or cross-user reads/writes.
- **No Base64 Media Blobs in Firestore**: Images (`customImageBase64`, `rebrandImageBase64`, `chartScreenshotUrl`) are excluded from Firestore documents to keep documents lean and prevent storage abuse; images remain local or are delivered directly to Telegram via server multipart upload.

## 2. Collections & Schemas
1. `/users/{userId}/workspace/botState` (`UserWorkspaceState`):
   - Stores `activeAsset`, `activeTimeframe`, `riskResetAfterMs`, `config` (strategy, indicators, risk rules, Pocket Option affiliate link & CTA text), `dailySchedule`, `humanMessaging` (greetings schedule & options), and `rebrandConfig` (handle, promo code, source channel filter, auto-relay & button settings).
   - Validated via strict key allowlists (`hasAll`/`hasOnly`), numeric bounds checks, and `createdAt`/`updatedAt` server timestamps.
2. `/users/{userId}/signals/{signalId}` (`SignalRecord`):
   - Structured ledger of generated/broadcast signals (`asset`, `timeframe`, `direction`, `entryPrice`, `exitPrice`, `confidence`, `timestamp`, `entryTimeUtc`, `martingaleTimeUtc`, `payout`, `reasons`, `outcome`, `profitDelta`, `sentToTelegram`, `resultPostedToTelegram`, Telegram message IDs).
3. `/users/{userId}/rebrandLogs/{logId}` (`RebrandLog`):
   - Audit trail of channel-rebranded and auto-relayed posts (`source`, `originalText`, `rebrandedText`, `hadImage`, `deliveredToTelegram`, `timestamp`).

## 3. Server & Bot Secrets
- `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` are kept strictly in server environment variables (`process.env`), never stored in Firestore or exposed to client bundles.
- No third-party broker account passwords are stored or automated.
