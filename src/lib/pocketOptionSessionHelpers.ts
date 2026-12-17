export type PocketOptionSessionMode =
  | 'disconnected'
  | 'connecting'
  | 'authenticated'
  | 'guest_demo'
  | 'captcha_required'
  | 'two_factor_required'
  | 'invalid_credentials'
  | 'error';

export type PocketOptionAccountType = 'DEMO' | 'REAL' | 'UNKNOWN';

export interface PocketOptionTradeExecution {
  id: string;
  asset: string;
  direction: 'CALL' | 'PUT';
  timeframe: 'M1' | 'M3' | 'M5';
  stakeAmount: number;
  accountType: PocketOptionAccountType;
  sessionMode: PocketOptionSessionMode;
  balanceBefore: string | null;
  balanceAfter: string | null;
  openDealsCount: number;
  status: 'PLACED' | 'BLOCKED' | 'FAILED';
  isMartingale?: boolean;
  onSitePair?: string | null;
  liveQuote?: number | null;
  note: string;
  executedAt: string;
}

export interface ParsedBrowserCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  secure: boolean;
  httpOnly: boolean;
  sameSite?: 'Lax' | 'None' | 'Strict';
}

export interface PocketOptionStatusSnapshot {
  mode: PocketOptionSessionMode;
  accountType?: PocketOptionAccountType;
  emailMasked: string | null;
  accountLabel: string | null;
  activePairOnSite: string | null;
  payoutPct: string | null;
  balanceText: string | null;
  serverTimeText: string | null;
  lastCapturedAt: string | null;
  lastScreenshotDataUrl: string | null;
  lastError: string | null;
  chromiumAvailable: boolean;
  envConfigured: boolean;
  note: string | null;
  lastTradeExecution?: PocketOptionTradeExecution | null;
  recentTrades?: PocketOptionTradeExecution[];
}

export function maskEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const trimmed = email.trim();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 0) return null;
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx);
  if (local.length <= 2) {
    return `${local[0]}***${domain}`;
  }
  return `${local.slice(0, 3)}***${local.slice(-1)}${domain}`;
}

export function isAllowedPocketOptionDomain(domain: string): boolean {
  const clean = domain.trim().toLowerCase().replace(/^\.+/, '');
  if (!clean) return false;
  return (
    clean === 'pocketoption.com' ||
    clean.endsWith('.pocketoption.com') ||
    clean === 'po.trade' ||
    clean.endsWith('.po.trade') ||
    clean === 'po.market' ||
    clean.endsWith('.po.market') ||
    clean === 'po.capital' ||
    clean.endsWith('.po.capital') ||
    clean === 'po2.capital' ||
    clean.endsWith('.po2.capital') ||
    clean === 'po3.capital' ||
    clean.endsWith('.po3.capital') ||
    clean === 'po4.capital' ||
    clean.endsWith('.po4.capital')
  );
}

export function normalizeCookiesForPocketOption(
  cookies: ParsedBrowserCookie[]
): ParsedBrowserCookie[] {
  const out: ParsedBrowserCookie[] = [];
  const seen = new Set<string>();
  const pushUnique = (c: ParsedBrowserCookie) => {
    const key = `${c.name}|${c.domain}|${c.path}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(c);
  };
  for (const c of cookies) {
    pushUnique(c);
    if (!c.domain.endsWith('pocketoption.com')) {
      pushUnique({
        ...c,
        domain: '.pocketoption.com',
      });
    }
  }
  return out.slice(0, 80);
}

export function parseCookieInput(rawInput: string): ParsedBrowserCookie[] {
  let trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 32_768) {
    return [];
  }

  // Strip surrounding single or double quotes if copied from JS console (e.g. 'ci_session=...; lang=en')
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }

  const normalizeCookie = (
    name: unknown,
    value: unknown,
    extra?: Partial<ParsedBrowserCookie>
  ): ParsedBrowserCookie | null => {
    if (typeof name !== 'string' || typeof value !== 'string') return null;
    const cleanName = name.trim();
    const cleanValue = value.trim();
    if (!cleanName || !cleanValue) return null;
    if (/[\r\n\0]/.test(cleanName) || /[\r\n\0]/.test(cleanValue)) return null;
    const rawDomain =
      typeof extra?.domain === 'string' && extra.domain.trim()
        ? extra.domain.trim()
        : '.pocketoption.com';
    if (!isAllowedPocketOptionDomain(rawDomain)) {
      return null;
    }
    return {
      name: cleanName,
      value: cleanValue,
      domain: rawDomain,
      path: typeof extra?.path === 'string' && extra.path.startsWith('/') ? extra.path : '/',
      secure: extra?.secure ?? true,
      httpOnly: extra?.httpOnly ?? false,
      sameSite: extra?.sameSite,
    };
  };

  // 1. JSON array or object format (e.g. Cookie-Editor export)
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) {
        const result: ParsedBrowserCookie[] = [];
        for (const item of parsed) {
          if (!item || typeof item !== 'object') continue;
          const rec = item as Record<string, unknown>;
          const normalized = normalizeCookie(rec.name, rec.value, {
            domain: typeof rec.domain === 'string' ? rec.domain : '.pocketoption.com',
            path: typeof rec.path === 'string' ? rec.path : '/',
            secure: typeof rec.secure === 'boolean' ? rec.secure : true,
            httpOnly: typeof rec.httpOnly === 'boolean' ? rec.httpOnly : false,
          });
          if (normalized) result.push(normalized);
        }
        return result.slice(0, 60);
      }
      if (parsed && typeof parsed === 'object') {
        const result: ParsedBrowserCookie[] = [];
        for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
          if (typeof v === 'string') {
            const normalized = normalizeCookie(k, v);
            if (normalized) result.push(normalized);
          }
        }
        return result.slice(0, 60);
      }
    } catch {
      return [];
    }
  }

  // 2. Raw HTTP Cookie header or semicolon/newline separated pairs
  const stripped = trimmed.replace(/^cookie\s*:\s*/i, '');
  const parts = stripped.split(/[;\n]+/);
  const cookies: ParsedBrowserCookie[] = [];
  const skipAttrs = new Set(['path', 'domain', 'expires', 'max-age', 'samesite', 'secure', 'httponly']);

  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = part.slice(0, eqIdx).trim();
    if (skipAttrs.has(name.toLowerCase())) continue;
    const value = part.slice(eqIdx + 1).trim();
    const normalized = normalizeCookie(name, value);
    if (normalized) cookies.push(normalized);
  }

  if (cookies.length > 0) {
    return cookies.slice(0, 60);
  }

  // 3. Bare single ci_session cookie value pasted directly from DevTools Cookies table
  if (!/\s/.test(stripped) && stripped.length >= 16 && !stripped.includes('=')) {
    const bare = normalizeCookie('ci_session', stripped, {
      domain: '.pocketoption.com',
      httpOnly: true,
      secure: true,
    });
    if (bare) return [bare];
  }

  return [];
}

export function detectPocketOptionAuthState(params: {
  url: string;
  bodyText: string;
  hasRecaptcha: boolean;
  hasSignInButton: boolean;
  balanceText?: string | null;
}): PocketOptionSessionMode {
  const urlLower = params.url.toLowerCase();
  const bodyLower = params.bodyText.toLowerCase();

  if (
    bodyLower.includes('two-factor') ||
    bodyLower.includes('2fa') ||
    bodyLower.includes('verification code') ||
    bodyLower.includes('confirm your email') ||
    bodyLower.includes('one-time code')
  ) {
    return 'two_factor_required';
  }

  if (
    bodyLower.includes('wrong email or password') ||
    bodyLower.includes('invalid email or password') ||
    bodyLower.includes('incorrect password') ||
    bodyLower.includes('invalid credentials')
  ) {
    return 'invalid_credentials';
  }

  if (urlLower.includes('/try-demo')) {
    return 'guest_demo';
  }

  if (urlLower.includes('/cabinet') && !params.hasSignInButton) {
    return 'authenticated';
  }

  if (params.balanceText && !params.balanceText.toLowerCase().includes('qt demo') && !params.hasSignInButton) {
    return 'authenticated';
  }

  if (
    urlLower.includes('/login') &&
    (params.hasRecaptcha ||
      bodyLower.includes('recaptcha') ||
      bodyLower.includes("i'm not a robot") ||
      bodyLower.includes('captcha'))
  ) {
    return 'captcha_required';
  }

  if (params.hasRecaptcha && urlLower.includes('/login')) {
    return 'captcha_required';
  }

  return params.hasSignInButton ? 'guest_demo' : 'authenticated';
}

export function mapAssetToPocketOptionSearch(symbol: string): {
  query: string;
  exactLabel: string;
} {
  const cleaned = symbol.trim().toUpperCase();
  const map: Record<string, { query: string; exactLabel: string }> = {
    'EUR/USD OTC': { query: 'EUR/USD OTC', exactLabel: 'EUR/USD OTC' },
    'GBP/USD OTC': { query: 'GBP/USD OTC', exactLabel: 'GBP/USD OTC' },
    'USD/JPY OTC': { query: 'USD/JPY OTC', exactLabel: 'USD/JPY OTC' },
    'AUD/CAD OTC': { query: 'AUD/CAD OTC', exactLabel: 'AUD/CAD OTC' },
    'BTC/USD': { query: 'Bitcoin', exactLabel: 'BTC/USD' },
    'XAU/USD OTC': { query: 'Gold', exactLabel: 'Gold OTC' },
  };
  return map[cleaned] ?? { query: symbol.trim(), exactLabel: symbol.trim() };
}

export function normalizePocketOptionPair(raw: string | null | undefined): string {
  if (!raw) return '';
  let upper = raw.trim().toUpperCase();
  // Strip trailing payout numbers e.g. "EUR/USD OTC 92%" or "EUR/USD (OTC) +92%" -> "EUR/USD OTC"
  upper = upper.replace(/[+\-]?\s*\d{1,3}%/g, ' ').replace(/\s+/g, ' ').trim();
  const isOtc = /\bOTC\b|\(OTC\)/.test(upper);
  const baseOnly = upper
    .replace(/\(OTC\)/g, '')
    .replace(/\bOTC\b/g, '')
    .replace(/[^A-Z0-9]/g, '');

  const aliasMap: Record<string, string> = {
    BITCOIN: 'BTCUSD',
    BTCUSD: 'BTCUSD',
    GOLD: 'XAUUSD',
    XAUUSD: 'XAUUSD',
    SILVER: 'XAGUSD',
    XAGUSD: 'XAGUSD',
  };
  const canonical = aliasMap[baseOnly] ?? baseOnly;
  if (!canonical) return '';
  return isOtc ? `${canonical}_OTC` : canonical;
}

export function doPocketOptionPairsMatch(
  requestedAsset: string | null | undefined,
  onSitePair: string | null | undefined
): boolean {
  const req = normalizePocketOptionPair(requestedAsset);
  const site = normalizePocketOptionPair(onSitePair);
  if (!req || !site) return false;
  if (req === site) return true;
  // Allow BTC/USD <-> Bitcoin OTC or Bitcoin spot when site labels crypto with/without OTC
  const reqBase = req.replace(/_OTC$/, '');
  const siteBase = site.replace(/_OTC$/, '');
  if (reqBase === 'BTCUSD' && siteBase === 'BTCUSD') return true;
  if (reqBase === 'XAUUSD' && siteBase === 'XAUUSD' && req.endsWith('_OTC') === site.endsWith('_OTC')) {
    return true;
  }
  return false;
}

export function parsePocketOptionLiveQuote(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  if (!cleaned) return null;
  const num = Number(cleaned[0]);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function detectPocketOptionAccountType(params: {
  url?: string;
  accountLabel?: string | null;
  balanceText?: string | null;
  mode: PocketOptionSessionMode;
  isRealBalanceVisible?: boolean;
  isDemoBalanceVisible?: boolean;
}): PocketOptionAccountType {
  if (params.mode === 'guest_demo') return 'DEMO';
  const urlLower = (params.url ?? '').toLowerCase();
  const labelLower = `${params.accountLabel ?? ''} ${params.balanceText ?? ''}`.toLowerCase();

  if (urlLower.includes('try-demo') || urlLower.includes('demo-quick')) {
    return 'DEMO';
  }
  if (params.isDemoBalanceVisible && !params.isRealBalanceVisible) {
    return 'DEMO';
  }
  if (params.isRealBalanceVisible && !params.isDemoBalanceVisible) {
    return 'REAL';
  }
  if (labelLower.includes('qt demo') || (labelLower.includes('demo') && !labelLower.includes('real'))) {
    return 'DEMO';
  }
  if (labelLower.includes('qt real') || labelLower.includes('real') || urlLower.includes('/quick-high-low')) {
    return 'REAL';
  }
  return params.mode === 'authenticated' ? 'DEMO' : 'UNKNOWN';
}

export function getPreferredPocketOptionCabinetUrl(
  allowLiveAccount = true,
  originOrDomain?: string | null
): string {
  let host = 'pocketoption.com';
  if (originOrDomain) {
    let candidate = originOrDomain.trim();
    if (/^https?:\/\//i.test(candidate)) {
      try {
        candidate = new URL(candidate).hostname;
      } catch {
        candidate = '';
      }
    }
    candidate = candidate.replace(/^\.+/, '').split('/')[0].trim().toLowerCase();
    if (candidate && isAllowedPocketOptionDomain(candidate)) {
      host = candidate;
    }
  }
  return allowLiveAccount
    ? `https://${host}/en/cabinet/quick-high-low/`
    : `https://${host}/en/cabinet/demo-quick-high-low/`;
}

export function shouldAllowGuestDemoFallback(schedule?: {
  allowRealAccountTrading?: boolean;
  strictRealAccountOnly?: boolean;
}): boolean {
  if (!schedule) return false;
  if (schedule.allowRealAccountTrading === false) return true;
  return schedule.strictRealAccountOnly === false;
}

export function parseBalanceNumber(raw?: string | null): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[^0-9.-]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}
