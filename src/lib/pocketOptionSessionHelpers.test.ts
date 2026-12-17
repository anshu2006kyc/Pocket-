import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectPocketOptionAccountType,
  detectPocketOptionAuthState,
  doPocketOptionPairsMatch,
  getPreferredPocketOptionCabinetUrl,
  isAllowedPocketOptionDomain,
  mapAssetToPocketOptionSearch,
  maskEmail,
  normalizeCookiesForPocketOption,
  normalizePocketOptionPair,
  parseBalanceNumber,
  parseCookieInput,
  parsePocketOptionLiveQuote,
  shouldAllowGuestDemoFallback,
} from './pocketOptionSessionHelpers';

test('maskEmail hides middle characters safely', () => {
  assert.equal(maskEmail('pocketoptionjitendra@gmail.com'), 'poc***a@gmail.com');
  assert.equal(maskEmail('ab@test.com'), 'a***@test.com');
  assert.equal(maskEmail(''), null);
});

test('parseCookieInput handles header, quoted JS output, bare ci_session, and JSON mirror cookies', () => {
  const headerCookies = parseCookieInput('Cookie: ci_session=abc123; lang=en; Path=/');
  assert.equal(headerCookies.length, 2);
  assert.equal(headerCookies[0].name, 'ci_session');
  assert.equal(headerCookies[0].value, 'abc123');
  assert.equal(headerCookies[0].domain, '.pocketoption.com');

  const quotedCookies = parseCookieInput("'ci_session=xyz_quoted_99; lang=en'");
  assert.equal(quotedCookies.length, 2);
  assert.equal(quotedCookies[0].name, 'ci_session');
  assert.equal(quotedCookies[0].value, 'xyz_quoted_99');

  const bareCookie = parseCookieInput('a1b2c3d4e5f6g7h8i9j0k1l2m3n4');
  assert.equal(bareCookie.length, 1);
  assert.equal(bareCookie[0].name, 'ci_session');
  assert.equal(bareCookie[0].httpOnly, true);

  assert.equal(isAllowedPocketOptionDomain('po4.capital'), true);
  assert.equal(isAllowedPocketOptionDomain('evil.com'), false);

  const jsonCookies = parseCookieInput(
    JSON.stringify([
      { name: 'ci_session', value: 'xyz789', domain: 'po4.capital', httpOnly: true },
      { name: 'evil', value: '123', domain: '.example.com' },
    ])
  );
  assert.equal(jsonCookies.length, 1);
  assert.equal(jsonCookies[0].name, 'ci_session');
  assert.equal(jsonCookies[0].httpOnly, true);

  const normalized = normalizeCookiesForPocketOption(jsonCookies);
  assert.equal(normalized.length, 2);
  assert.ok(normalized.some((c) => c.domain === 'po4.capital'));
  assert.ok(normalized.some((c) => c.domain === '.pocketoption.com'));
});

test('detectPocketOptionAuthState detects reCAPTCHA, 2FA, authenticated cabinet, and guest demo', () => {
  assert.equal(
    detectPocketOptionAuthState({
      url: 'https://pocketoption.com/en/login/',
      bodyText: 'Sign In protected by reCAPTCHA',
      hasRecaptcha: true,
      hasSignInButton: true,
    }),
    'captcha_required'
  );

  assert.equal(
    detectPocketOptionAuthState({
      url: 'https://pocketoption.com/en/login/',
      bodyText: 'Enter two-factor verification code sent to your email',
      hasRecaptcha: false,
      hasSignInButton: false,
    }),
    'two_factor_required'
  );

  assert.equal(
    detectPocketOptionAuthState({
      url: 'https://pocketoption.com/en/cabinet/demo-quick-high-low/',
      bodyText: 'QT Demo $10,000 Trading Finance Profile',
      hasRecaptcha: false,
      hasSignInButton: false,
    }),
    'authenticated'
  );

  assert.equal(
    detectPocketOptionAuthState({
      url: 'https://pocketoption.com/en/cabinet/try-demo/',
      bodyText: 'QT Demo $50,000 Registration Sign In',
      hasRecaptcha: false,
      hasSignInButton: true,
    }),
    'guest_demo'
  );
});

test('mapAssetToPocketOptionSearch maps core pairs cleanly', () => {
  assert.equal(mapAssetToPocketOptionSearch('EUR/USD OTC').query, 'EUR/USD OTC');
  assert.equal(mapAssetToPocketOptionSearch('BTC/USD').query, 'Bitcoin');
});

test('detectPocketOptionAccountType distinguishes DEMO and REAL accounts including DOM visibility flags', () => {
  assert.equal(
    detectPocketOptionAccountType({
      url: 'https://pocketoption.com/en/cabinet/try-demo/',
      accountLabel: 'QT Demo · $50,000',
      mode: 'guest_demo',
    }),
    'DEMO'
  );
  assert.equal(
    detectPocketOptionAccountType({
      url: 'https://pocketoption.com/en/cabinet/quick-high-low/',
      accountLabel: 'QT Real · $142.50',
      mode: 'authenticated',
      isRealBalanceVisible: true,
      isDemoBalanceVisible: false,
    }),
    'REAL'
  );
  assert.equal(
    detectPocketOptionAccountType({
      url: 'https://pocketoption.com/en/cabinet/quick-high-low/',
      accountLabel: 'QT Real · $0.00',
      mode: 'authenticated',
      isRealBalanceVisible: false,
      isDemoBalanceVisible: true,
    }),
    'DEMO'
  );
  assert.equal(parseBalanceNumber('$49,975.50'), 49975.5);
  assert.equal(parseBalanceNumber(''), null);
});

test('getPreferredPocketOptionCabinetUrl and shouldAllowGuestDemoFallback enforce Real-only guard', () => {
  assert.equal(
    getPreferredPocketOptionCabinetUrl(),
    'https://pocketoption.com/en/cabinet/quick-high-low/'
  );
  assert.equal(
    getPreferredPocketOptionCabinetUrl(true),
    'https://pocketoption.com/en/cabinet/quick-high-low/'
  );
  assert.equal(
    getPreferredPocketOptionCabinetUrl(false),
    'https://pocketoption.com/en/cabinet/demo-quick-high-low/'
  );
  assert.equal(
    getPreferredPocketOptionCabinetUrl(true, 'https://po4.capital/en/cabinet/demo-quick-high-low/'),
    'https://po4.capital/en/cabinet/quick-high-low/'
  );
  assert.equal(
    getPreferredPocketOptionCabinetUrl(true, '.po.trade'),
    'https://po.trade/en/cabinet/quick-high-low/'
  );
  assert.equal(
    getPreferredPocketOptionCabinetUrl(true, 'https://evil.example.com/phish'),
    'https://pocketoption.com/en/cabinet/quick-high-low/'
  );

  assert.equal(
    shouldAllowGuestDemoFallback({ allowRealAccountTrading: true, strictRealAccountOnly: true }),
    false
  );
  assert.equal(
    shouldAllowGuestDemoFallback({ allowRealAccountTrading: true, strictRealAccountOnly: false }),
    true
  );
  assert.equal(
    shouldAllowGuestDemoFallback({ allowRealAccountTrading: false, strictRealAccountOnly: true }),
    true
  );
  assert.equal(shouldAllowGuestDemoFallback(undefined), false);
});

test('normalizePocketOptionPair and doPocketOptionPairsMatch prevent wrong-market trades like AED/CNY OTC', () => {
  assert.equal(normalizePocketOptionPair('EUR/USD (OTC) 92%'), 'EURUSD_OTC');
  assert.equal(normalizePocketOptionPair('EUR/USD OTC'), 'EURUSD_OTC');
  assert.equal(normalizePocketOptionPair('Bitcoin OTC 88%'), 'BTCUSD_OTC');
  assert.equal(normalizePocketOptionPair('Gold (OTC)'), 'XAUUSD_OTC');

  assert.equal(doPocketOptionPairsMatch('EUR/USD OTC', 'EUR/USD (OTC) 92%'), true);
  assert.equal(doPocketOptionPairsMatch('BTC/USD', 'Bitcoin OTC'), true);
  assert.equal(doPocketOptionPairsMatch('XAU/USD OTC', 'Gold OTC'), true);

  assert.equal(doPocketOptionPairsMatch('EUR/USD OTC', 'AED/CNY OTC'), false);
  assert.equal(doPocketOptionPairsMatch('GBP/USD OTC', 'EUR/USD OTC'), false);
  assert.equal(doPocketOptionPairsMatch('EUR/USD OTC', ''), false);

  assert.equal(parsePocketOptionLiveQuote('1.08425'), 1.08425);
  assert.equal(parsePocketOptionLiveQuote('96,420.50'), 96420.5);
  assert.equal(parsePocketOptionLiveQuote('no price'), null);
});

