import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  type ParsedBrowserCookie,
  type PocketOptionAccountType,
  type PocketOptionSessionMode,
  type PocketOptionStatusSnapshot,
  type PocketOptionTradeExecution,
  detectPocketOptionAccountType,
  detectPocketOptionAuthState,
  doPocketOptionPairsMatch,
  getPreferredPocketOptionCabinetUrl,
  isAllowedPocketOptionDomain,
  mapAssetToPocketOptionSearch,
  maskEmail,
  normalizeCookiesForPocketOption,
  normalizePocketOptionPair,
  parseCookieInput,
  parsePocketOptionLiveQuote,
} from './pocketOptionSessionHelpers.ts';

const POCKET_OPTION_LOGIN_URL = 'https://pocketoption.com/en/login/';
const POCKET_OPTION_GUEST_DEMO_URL = 'https://pocketoption.com/en/cabinet/try-demo/';

interface CdpPending {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

class MinimalCdpClient {
  private ws: WebSocket;
  private nextId = 1;
  private pending = new Map<number, CdpPending>();
  private closed = false;

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.addEventListener('message', (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as {
          id?: number;
          result?: unknown;
          error?: { message?: string };
        };
        if (typeof msg.id === 'number') {
          const entry = this.pending.get(msg.id);
          if (!entry) return;
          this.pending.delete(msg.id);
          clearTimeout(entry.timer);
          if (msg.error) {
            entry.reject(new Error(msg.error.message || 'CDP command failed'));
          } else {
            entry.resolve(msg.result);
          }
        }
      } catch {
        // Ignore malformed frame
      }
    });

    ws.addEventListener('close', () => {
      this.closed = true;
      for (const [, entry] of this.pending) {
        clearTimeout(entry.timer);
        entry.reject(new Error('CDP WebSocket closed'));
      }
      this.pending.clear();
    });
  }

  static async connect(wsUrl: string, timeoutMs = 10_000): Promise<MinimalCdpClient> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      const timer = setTimeout(() => {
        try {
          ws.close();
        } catch {
          // ignore
        }
        reject(new Error('Timed out connecting to Chromium DevTools'));
      }, timeoutMs);

      ws.addEventListener('open', () => {
        clearTimeout(timer);
        resolve(new MinimalCdpClient(ws));
      });
      ws.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('Failed to open CDP WebSocket'));
      });
    });
  }

  isOpen(): boolean {
    return !this.closed && this.ws.readyState === WebSocket.OPEN;
  }

  send<T = unknown>(
    method: string,
    params: Record<string, unknown> = {},
    timeoutMs = 20_000
  ): Promise<T> {
    if (!this.isOpen()) {
      return Promise.reject(new Error('Browser CDP session is not connected'));
    }
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout on ${method}`));
      }, timeoutMs);

      this.pending.set(id, {
        resolve: resolve as (v: unknown) => void,
        reject,
        timer,
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate<T = unknown>(expression: string, awaitPromise = true): Promise<T> {
    const res = await this.send<{
      result?: { value?: T; description?: string };
      exceptionDetails?: { text?: string; exception?: { description?: string } };
    }>('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise,
    });
    if (res.exceptionDetails) {
      const msg =
        res.exceptionDetails.exception?.description ||
        res.exceptionDetails.text ||
        'Page evaluation failed';
      throw new Error(msg);
    }
    return res.result?.value as T;
  }

  close() {
    this.closed = true;
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

export function findChromiumExecutable(): string | null {
  const candidates: string[] = [];
  if (process.env.CHROME_EXECUTABLE_PATH) {
    candidates.push(process.env.CHROME_EXECUTABLE_PATH);
  }
  candidates.push(
    '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell',
    '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome'
  );

  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }

  // Dynamic fallback inside /ms-playwright
  try {
    if (fs.existsSync('/ms-playwright')) {
      const dirs = fs.readdirSync('/ms-playwright');
      for (const dir of dirs) {
        if (!dir.startsWith('chromium')) continue;
        const sub1 = path.join('/ms-playwright', dir, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
        if (fs.existsSync(sub1)) return sub1;
        const sub2 = path.join('/ms-playwright', dir, 'chrome-linux', 'chrome');
        if (fs.existsSync(sub2)) return sub2;
      }
    }
  } catch {
    // ignore
  }

  return null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface CaptureResult {
  ok: boolean;
  buffer: Buffer | null;
  dataUrl: string | null;
  mode: PocketOptionSessionMode;
  accountType?: PocketOptionAccountType;
  pairText: string | null;
  pairVerified?: boolean;
  liveQuote?: number | null;
  accountLabel: string | null;
  payoutPct: string | null;
  balanceText: string | null;
  serverTimeText: string | null;
  capturedAt: string | null;
  note: string;
}

class PocketOptionBrowserManager {
  private proc: ChildProcess | null = null;
  private pageCdp: MinimalCdpClient | null = null;
  private targetId: string | null = null;
  private debugBaseUrl: string | null = null;
  private profileDir = path.join(os.tmpdir(), 'pocketpulse-po-profile');

  private mode: PocketOptionSessionMode = 'disconnected';
  private accountType: PocketOptionAccountType = 'UNKNOWN';
  private emailMasked: string | null = null;
  private accountLabel: string | null = null;
  private activePairOnSite: string | null = null;
  private payoutPct: string | null = null;
  private balanceText: string | null = null;
  private serverTimeText: string | null = null;
  private lastCapturedAt: string | null = null;
  private lastScreenshotBuffer: Buffer | null = null;
  private lastScreenshotDataUrl: string | null = null;
  private lastError: string | null = null;
  private lastNote: string | null = null;
  private recentTrades: PocketOptionTradeExecution[] = [];
  private savedSessionCookies: ParsedBrowserCookie[] = [];
  private opQueue: Promise<unknown> = Promise.resolve();

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.opQueue.then(fn, fn);
    this.opQueue = next.catch(() => undefined);
    return next;
  }

  getStatus(): PocketOptionStatusSnapshot {
    const execPath = findChromiumExecutable();
    const envConfigured = Boolean(
      (process.env.POCKET_OPTION_COOKIE ?? '').trim() ||
        ((process.env.POCKET_OPTION_EMAIL ?? '').trim() &&
          (process.env.POCKET_OPTION_PASSWORD ?? '').trim())
    );
    return {
      mode: this.mode,
      accountType: this.accountType,
      emailMasked:
        this.emailMasked ??
        maskEmail((process.env.POCKET_OPTION_EMAIL ?? '').trim() || null),
      accountLabel: this.accountLabel,
      activePairOnSite: this.activePairOnSite,
      payoutPct: this.payoutPct,
      balanceText: this.balanceText,
      serverTimeText: this.serverTimeText,
      lastCapturedAt: this.lastCapturedAt,
      lastScreenshotDataUrl: this.lastScreenshotDataUrl,
      lastError: this.lastError,
      chromiumAvailable: Boolean(execPath),
      envConfigured,
      note: this.lastNote,
      lastTradeExecution: this.recentTrades[0] ?? null,
      recentTrades: this.recentTrades.slice(0, 15),
    };
  }

  private async ensurePageSession(): Promise<MinimalCdpClient> {
    if (this.pageCdp && this.pageCdp.isOpen() && this.proc && !this.proc.killed) {
      return this.pageCdp;
    }

    await this.closeBrowserOnly();

    const execPath = findChromiumExecutable();
    if (!execPath) {
      throw new Error('Headless Chromium binary not found on server.');
    }

    fs.mkdirSync(this.profileDir, { recursive: true });

    const args = [
      '--headless',
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-blink-features=AutomationControlled',
      '--window-size=1440,900',
      '--remote-debugging-port=0',
      `--user-data-dir=${this.profileDir}`,
      'about:blank',
    ];

    const child = spawn(execPath, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
    });
    this.proc = child;

    const wsBrowserUrl = await new Promise<string>((resolve, reject) => {
      let stderrBuf = '';
      const timer = setTimeout(() => {
        reject(new Error(`Timed out waiting for Chromium DevTools (${stderrBuf.slice(-200)})`));
      }, 12_000);

      const onData = (chunk: Buffer) => {
        const text = chunk.toString('utf8');
        stderrBuf += text;
        const match = stderrBuf.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:(\d+)[^\s]+)/);
        if (match) {
          clearTimeout(timer);
          this.debugBaseUrl = `http://127.0.0.1:${match[2]}`;
          resolve(match[1]);
        }
      };

      child.stderr?.on('data', onData);
      child.stdout?.on('data', onData);
      child.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Chromium exited prematurely (code ${code ?? 'unknown'})`));
      });
    });

    // Fetch open page target or create one
    const base = this.debugBaseUrl!;
    let pageWsUrl: string | null = null;
    try {
      const listRes = await fetch(`${base}/json/list`);
      const targets = (await listRes.json()) as Array<{
        id: string;
        type: string;
        webSocketDebuggerUrl?: string;
      }>;
      const pageTarget = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (pageTarget?.webSocketDebuggerUrl) {
        this.targetId = pageTarget.id;
        pageWsUrl = pageTarget.webSocketDebuggerUrl;
      }
    } catch {
      // Fallback below
    }

    if (!pageWsUrl) {
      const newRes = await fetch(`${base}/json/new?about:blank`, { method: 'PUT' });
      const created = (await newRes.json()) as { id: string; webSocketDebuggerUrl?: string };
      this.targetId = created.id;
      pageWsUrl = created.webSocketDebuggerUrl ?? wsBrowserUrl;
    }

    const client = await MinimalCdpClient.connect(pageWsUrl);
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Network.enable');
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await client.send('Network.setUserAgentOverride', {
      userAgent:
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
    });

    this.pageCdp = client;
    return client;
  }

  private async closeBrowserOnly(): Promise<void> {
    try {
      this.pageCdp?.close();
    } catch {
      // ignore
    }
    this.pageCdp = null;
    this.targetId = null;
    this.debugBaseUrl = null;
    if (this.proc && !this.proc.killed) {
      try {
        this.proc.kill('SIGTERM');
      } catch {
        // ignore
      }
    }
    this.proc = null;
  }

  private async navigateAndWait(cdp: MinimalCdpClient, url: string, settleMs = 4200): Promise<void> {
    await cdp.send('Page.navigate', { url });
    await sleep(settleMs);
  }

  private async inspectPageState(cdp: MinimalCdpClient): Promise<{
    url: string;
    bodyText: string;
    hasRecaptcha: boolean;
    hasSignInButton: boolean;
    balanceText: string | null;
    accountLabel: string | null;
    isRealBalanceVisible: boolean;
    isDemoBalanceVisible: boolean;
    pairText: string | null;
  }> {
    return cdp.evaluate<{
      url: string;
      bodyText: string;
      hasRecaptcha: boolean;
      hasSignInButton: boolean;
      balanceText: string | null;
      accountLabel: string | null;
      isRealBalanceVisible: boolean;
      isDemoBalanceVisible: boolean;
      pairText: string | null;
    }>(`(() => {
      const isVisible = (el) => {
        if (!(el instanceof HTMLElement)) return false;
        const st = window.getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return st.display !== 'none' && st.visibility !== 'hidden' && Number(st.opacity || '1') > 0 && r.width > 0 && r.height > 0;
      };
      const firstVisible = (sels) => {
        for (const s of sels) {
          const all = Array.from(document.querySelectorAll(s));
          const vis = all.find(isVisible);
          if (vis) return vis;
        }
        return null;
      };
      const url = window.location.href;
      const bodyText = (document.body?.innerText || '').slice(0, 6000);
      const hasRecaptcha = Boolean(
        document.querySelector('iframe[src*="recaptcha"], .g-recaptcha, [data-sitekey]')
      );
      const signInEl = Array.from(document.querySelectorAll('a, button')).find((el) => {
        const href = (el.getAttribute('href') || '').toLowerCase();
        const txt = (el.textContent || '').trim().toLowerCase();
        return href.includes('/login') || txt === 'sign in';
      });
      const realBalEl = firstVisible(['.js-balance-real', '[data-type="real"] .balance-info-block__balance']);
      const demoBalEl = firstVisible(['.js-balance-demo', '[data-type="demo"] .balance-info-block__balance']);
      const balanceEl =
        realBalEl ||
        demoBalEl ||
        firstVisible(['.balance-info-block__balance', '[class*="balance-info-block__balance"]']) ||
        document.querySelector('.balance-info-block__balance, .js-balance-real, .js-balance-demo');
      const labelEl =
        firstVisible(['.balance-info-block__label', '.user-account-type', '.balance-info-block__type']) ||
        document.querySelector('.balance-info-block__label, .user-account-type');
      const pairEl =
        firstVisible(['.current-symbol', '.pair-number-wrap .pair', '.pair-number-wrap__name', '[class*="current-symbol"]']) ||
        document.querySelector('.current-symbol, .pair-number-wrap .pair, .pair-number-wrap__name, [class*="current-symbol"]');
      const labelTxt = labelEl ? (labelEl.textContent || '').replace(/\\s+/g, ' ').trim() : '';
      const balTxt = balanceEl ? (balanceEl.textContent || '').replace(/\\s+/g, ' ').trim() : '';
      const combinedLower = (labelTxt + ' ' + balTxt).toLowerCase();
      return {
        url,
        bodyText,
        hasRecaptcha,
        hasSignInButton: Boolean(signInEl),
        balanceText: balTxt || null,
        accountLabel: labelTxt || null,
        isRealBalanceVisible: Boolean(realBalEl) || (combinedLower.includes('real') && !combinedLower.includes('demo')),
        isDemoBalanceVisible: Boolean(demoBalEl) || (combinedLower.includes('demo') && !combinedLower.includes('real')),
        pairText: pairEl ? (pairEl.textContent || '').trim() : null,
      };
    })()`);
  }

  private async clickPoint(cdp: MinimalCdpClient, x: number, y: number): Promise<void> {
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x,
      y,
      button: 'none',
      clickCount: 0,
    }).catch(() => undefined);
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x,
      y,
      button: 'left',
      clickCount: 1,
    }).catch(() => undefined);
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x,
      y,
      button: 'left',
      clickCount: 1,
    }).catch(() => undefined);
  }

  private async prepareChartScreen(cdp: MinimalCdpClient, assetSymbol?: string): Promise<{
    pairText: string | null;
    pairVerified: boolean;
    liveQuote: number | null;
    accountLabel: string | null;
    payoutPct: string | null;
    balanceText: string | null;
    serverTimeText: string | null;
  }> {
    // 1. Dismiss onboarding tour / promo modals if visible
    await cdp.evaluate(`(() => {
      const selectors = [
        '.tutorial-v1__close-icon',
        '.js-exit',
        '.modal-close',
        '.popup__close',
        '[aria-label="Close"]'
      ];
      for (const sel of selectors) {
        const els = document.querySelectorAll(sel);
        for (const el of els) {
          if (el instanceof HTMLElement && el.offsetParent !== null) {
            el.click();
          }
        }
      }
      return true;
    })()`);
    await sleep(600);

    // 2. Switch chart type from Line/Area to Candles and guarantee the popup closes afterward
    const chartTypeOpen = await cdp.evaluate<boolean>(`(() => {
      const typeBtn = document.querySelector('.items__link--chart-type');
      if (typeBtn instanceof HTMLElement) {
        const text = (typeBtn.textContent || '').toLowerCase();
        if (!text.includes('candle')) {
          typeBtn.click();
          return true;
        }
      }
      return false;
    })()`);

    if (chartTypeOpen) {
      await sleep(350);
      await cdp.evaluate(`(() => {
        const els = Array.from(document.querySelectorAll('.drop-down-modal--chart-type li a, .drop-down-modal--chart-type li, .drop-down-modal--chart-type a, .drop-down-modal--chart-type button')).filter((el) => {
          if (!(el instanceof HTMLElement)) return false;
          const txt = (el.textContent || '').trim().toLowerCase();
          return txt === 'candles' || txt === 'candlesticks';
        });
        const target = els.find((el) => el.tagName === 'A') ?? els[0];
        if (target instanceof HTMLElement) {
          target.click();
        }
        return true;
      })()`);
      await sleep(350);

      // Explicitly dismiss .drop-down-modal--chart-type if still visible via getBoundingClientRect
      const isChartModalOpen = () =>
        cdp.evaluate<boolean>(`(() => {
          const modal = document.querySelector('.drop-down-modal--chart-type');
          if (!(modal instanceof HTMLElement)) return false;
          const style = window.getComputedStyle(modal);
          const rect = modal.getBoundingClientRect();
          return (
            style.display !== 'none' &&
            style.visibility !== 'hidden' &&
            Number(style.opacity || '1') > 0 &&
            rect.width > 50 &&
            rect.height > 50
          );
        })()`);

      if (await isChartModalOpen()) {
        await this.clickPoint(cdp, 705, 450);
        await sleep(300);
      }
      if (await isChartModalOpen()) {
        await this.clickPoint(cdp, 400, 32);
        await sleep(300);
      }
      if (await isChartModalOpen()) {
        await cdp.evaluate(`(() => {
          const btn = document.querySelector('.items__link--chart-type');
          if (btn instanceof HTMLElement) btn.click();
          return true;
        })()`);
        await sleep(300);
      }
    }
    await sleep(350);

    // 3. Switch asset pair reliably using canonical normalization + native pointer click + verification retry
    if (assetSymbol) {
      const mapped = mapAssetToPocketOptionSearch(assetSymbol);
      const requestedNorm = normalizePocketOptionPair(assetSymbol);
      const readCurrentPair = () =>
        cdp.evaluate<string | null>(`(() => {
          const sels = ['.current-symbol', '.pair-number-wrap .pair', '.pair-number-wrap__name', '[class*="current-symbol"]'];
          for (const s of sels) {
            const vis = Array.from(document.querySelectorAll(s)).find((n) => {
              if (!(n instanceof HTMLElement)) return false;
              const r = n.getBoundingClientRect();
              return r.width > 0 && r.height > 0 && window.getComputedStyle(n).display !== 'none';
            });
            if (vis) return (vis.textContent || '').replace(/\\s+/g, ' ').trim();
          }
          const el = document.querySelector('.current-symbol, .pair-number-wrap .pair, .pair-number-wrap__name');
          return el ? (el.textContent || '').replace(/\\s+/g, ' ').trim() : null;
        })()`);

      let currentInfo = await readCurrentPair();
      const queriesToTry = [
        mapped.query,
        mapped.query.replace(/\s*\(?OTC\)?$/i, '').trim(),
      ].filter((q, idx, arr) => q.length > 0 && arr.indexOf(q) === idx);

      for (let attempt = 0; attempt < 2 && !doPocketOptionPairsMatch(assetSymbol, currentInfo); attempt++) {
        const searchStr = queriesToTry[Math.min(attempt, queriesToTry.length - 1)] || mapped.query;

        const triggerBox = await cdp.evaluate<{ found: boolean; x: number; y: number; hasBox: boolean }>(`(() => {
          const sels = ['.pair-number-wrap', '.current-symbol', '.pair-number-wrap .pair', '.pair-number-wrap__name', '[class*="current-symbol"]'];
          let el = null;
          for (const s of sels) {
            const foundEl = Array.from(document.querySelectorAll(s)).find((node) => {
              if (!(node instanceof HTMLElement)) return false;
              const r = node.getBoundingClientRect();
              return r.width > 10 && r.height > 10 && window.getComputedStyle(node).display !== 'none';
            });
            if (foundEl) { el = foundEl; break; }
          }
          if (!(el instanceof HTMLElement)) return { found: false, x: 0, y: 0, hasBox: false };
          const r = el.getBoundingClientRect();
          if (r.width > 10 && r.height > 10) {
            return { found: true, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), hasBox: true };
          }
          el.click();
          return { found: true, x: 0, y: 0, hasBox: false };
        })()`);

        if (triggerBox.found && triggerBox.hasBox) {
          await this.clickPoint(cdp, triggerBox.x, triggerBox.y);
        }
        await sleep(550);

        await cdp.evaluate(`((queryStr) => {
          const searchInput = document.querySelector('.assets-block__search input, input[placeholder*="Search" i], input[type="search"]');
          if (searchInput instanceof HTMLInputElement) {
            searchInput.focus();
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
            if (setter) setter.call(searchInput, queryStr);
            else searchInput.value = queryStr;
            searchInput.dispatchEvent(new Event('input', { bubbles: true }));
            searchInput.dispatchEvent(new Event('change', { bubbles: true }));
          }
          return true;
        })(${JSON.stringify(searchStr)})`);
        await sleep(600);

        const candidates = await cdp.evaluate<
          Array<{ idx: number; text: string; x: number; y: number; hasBox: boolean }>
        >(`(() => {
          const items = Array.from(document.querySelectorAll('.alist__item, .asset-item, [class*="alist"] a, [class*="alist"] li'));
          return items
            .map((el, idx) => {
              if (!(el instanceof HTMLElement)) return null;
              const st = window.getComputedStyle(el);
              if (st.display === 'none' || st.visibility === 'hidden') return null;
              const r = el.getBoundingClientRect();
              const text = (el.textContent || '').replace(/\\s+/g, ' ').trim();
              if (!text) return null;
              return {
                idx,
                text,
                x: Math.round(r.left + r.width / 2),
                y: Math.round(r.top + r.height / 2),
                hasBox: r.width > 10 && r.height > 10,
              };
            })
            .filter(Boolean)
            .slice(0, 60);
        })()`);

        let bestCandidate: { idx: number; text: string; x: number; y: number; hasBox: boolean; score: number } | null = null;
        for (const item of candidates) {
          const itemNorm = normalizePocketOptionPair(item.text);
          const txtLower = item.text.toLowerCase();
          let score = 0;
          if (itemNorm && requestedNorm && itemNorm === requestedNorm) {
            score = 100;
          } else if (doPocketOptionPairsMatch(assetSymbol, item.text)) {
            score = 92;
          } else if (txtLower.includes(mapped.exactLabel.toLowerCase())) {
            score = 75;
          } else if (txtLower.includes(searchStr.toLowerCase())) {
            score = requestedNorm.endsWith('_OTC') && !itemNorm.endsWith('_OTC') ? 35 : 55;
          }
          if (score > 0 && (!bestCandidate || score > bestCandidate.score)) {
            bestCandidate = { ...item, score };
          }
        }

        if (bestCandidate) {
          if (bestCandidate.hasBox) {
            await this.clickPoint(cdp, bestCandidate.x, bestCandidate.y);
          } else {
            await cdp.evaluate(`((targetIdx) => {
              const items = Array.from(document.querySelectorAll('.alist__item, .asset-item, [class*="alist"] a, [class*="alist"] li'));
              const el = items[targetIdx];
              if (el instanceof HTMLElement) el.click();
              return true;
            })(${bestCandidate.idx})`);
          }
        }

        await sleep(950);
        currentInfo = await readCurrentPair();
        if (!doPocketOptionPairsMatch(assetSymbol, currentInfo)) {
          await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape' }).catch(() => undefined);
          await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape' }).catch(() => undefined);
          await sleep(300);
        }
      }
    }

    // Dismiss any remaining dropdown modal safely
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape' }).catch(() => undefined);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape' }).catch(() => undefined);
    const anyModalOpen = await cdp.evaluate<boolean>(`(() => {
      const modal = document.querySelector('.drop-down-modal--chart-type');
      if (!(modal instanceof HTMLElement)) return false;
      const r = modal.getBoundingClientRect();
      return r.width > 50 && r.height > 50 && window.getComputedStyle(modal).display !== 'none';
    })()`);
    if (anyModalOpen) {
      await this.clickPoint(cdp, 705, 450);
    }
    await sleep(350);

    const domMeta = await cdp.evaluate<{
      pairText: string | null;
      accountLabel: string | null;
      payoutPct: string | null;
      balanceText: string | null;
      serverTimeText: string | null;
      rawQuoteText: string | null;
    }>(`(() => {
      const isVisible = (el) => {
        if (!(el instanceof HTMLElement)) return false;
        const st = window.getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return st.display !== 'none' && st.visibility !== 'hidden' && r.width > 0 && r.height > 0;
      };
      const firstVisible = (sels) => {
        for (const s of sels) {
          const vis = Array.from(document.querySelectorAll(s)).find(isVisible);
          if (vis) return vis;
        }
        return document.querySelector(sels[0]);
      };
      const clean = (el) => (el ? (el.textContent || '').replace(/\\s+/g, ' ').trim() : '');
      const pairEl = firstVisible([
        '.current-symbol',
        '.pair-number-wrap .pair',
        '.pair-number-wrap__name',
        '[class*="current-symbol"]',
      ]);
      const balEl = firstVisible(['.js-balance-real', '.js-balance-demo', '.balance-info-block__balance']);
      const labelEl = firstVisible(['.balance-info-block__label', '.user-account-type']);
      const payoutEl = document.querySelector('.pair-number-wrap .value, .payout, .profit-percent, [class*="payout"]');
      const timeEl = document.querySelector('.time-block__time, .current-time, .server-time, [class*="time"] time');
      const quoteEl = firstVisible([
        '.chart-price',
        '.current-price',
        '.quote-price',
        '[class*="current-price"]',
        '[class*="price-line"]',
        '.tooltip-price',
      ]);

      const pairText = clean(pairEl) || null;
      const balanceText = clean(balEl) || null;
      const lbl = clean(labelEl);
      const accountLabel = [lbl, balanceText].filter(Boolean).join(' · ') || null;

      let payoutPct = clean(payoutEl) || null;
      if (payoutPct) {
        const matchPct = payoutPct.match(/\\d{2,3}%/);
        payoutPct = matchPct ? matchPct[0] : payoutPct.slice(0, 12);
      }
      let serverTimeText = clean(timeEl) || null;
      if (!serverTimeText) {
        serverTimeText = new Date().toISOString().slice(11, 19) + ' UTC';
      }
      const rawQuoteText = clean(quoteEl) || null;
      return { pairText, accountLabel, payoutPct, balanceText, serverTimeText, rawQuoteText };
    })()`);

    const pairVerified = assetSymbol
      ? doPocketOptionPairsMatch(assetSymbol, domMeta.pairText)
      : Boolean(domMeta.pairText);

    return {
      pairText: domMeta.pairText,
      pairVerified,
      liveQuote: parsePocketOptionLiveQuote(domMeta.rawQuoteText),
      accountLabel: domMeta.accountLabel,
      payoutPct: domMeta.payoutPct,
      balanceText: domMeta.balanceText,
      serverTimeText: domMeta.serverTimeText,
    };
  }

  private async takePngScreenshot(cdp: MinimalCdpClient): Promise<{ buffer: Buffer; dataUrl: string }> {
    const shot = await cdp.send<{ data: string }>('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
    });
    const buffer = Buffer.from(shot.data, 'base64');
    const dataUrl = `data:image/png;base64,${shot.data}`;
    return { buffer, dataUrl };
  }

  private async captureCookiesFromCdp(cdp: MinimalCdpClient): Promise<void> {
    try {
      const res = await cdp.send<{
        cookies?: Array<{
          name: string;
          value: string;
          domain: string;
          path: string;
          secure: boolean;
          httpOnly: boolean;
        }>;
      }>('Network.getAllCookies');
      const list = (res.cookies ?? [])
        .filter((c) => isAllowedPocketOptionDomain(c.domain) && c.name && c.value)
        .slice(0, 60)
        .map((c) => ({
          name: c.name,
          value: c.value,
          domain: c.domain,
          path: c.path || '/',
          secure: Boolean(c.secure),
          httpOnly: Boolean(c.httpOnly),
        }));
      if (list.length > 0) {
        this.savedSessionCookies = normalizeCookiesForPocketOption(list);
      }
    } catch {
      // ignore if Network.getAllCookies unavailable
    }
  }

  private async ensureAuthenticatedAccountMode(
    cdp: MinimalCdpClient,
    wantLiveAccount: boolean
  ): Promise<void> {
    let info = await this.inspectPageState(cdp);
    const urlLower = info.url.toLowerCase();
    const targetUrl = getPreferredPocketOptionCabinetUrl(wantLiveAccount, info.url);
    const onDemoUrl = urlLower.includes('demo-quick-high-low') || urlLower.includes('try-demo');
    const onRealUrl = urlLower.includes('/quick-high-low') && !onDemoUrl;

    if (!urlLower.includes('/cabinet') || (wantLiveAccount && !onRealUrl) || (!wantLiveAccount && !onDemoUrl)) {
      await this.navigateAndWait(cdp, targetUrl, 4800);
      info = await this.inspectPageState(cdp);
    }

    for (let attempt = 0; attempt < 2; attempt++) {
      const needSwitchToReal =
        wantLiveAccount && (info.isDemoBalanceVisible || info.url.toLowerCase().includes('demo'));
      const needSwitchToDemo =
        !wantLiveAccount && (info.isRealBalanceVisible || (!info.url.toLowerCase().includes('demo') && !info.isDemoBalanceVisible));

      if (!needSwitchToReal && !needSwitchToDemo) break;

      const triggerBox = await cdp
        .evaluate<{ found: boolean; x: number; y: number; hasBox: boolean }>(`(() => {
          const sels = ['.balance-info-block', '.balance-info-block__balance', '.js-hd .balance-info-block'];
          for (const sel of sels) {
            const trigger = Array.from(document.querySelectorAll(sel)).find((node) => {
              if (!(node instanceof HTMLElement)) return false;
              const r = node.getBoundingClientRect();
              return r.width > 8 && r.height > 8 && window.getComputedStyle(node).display !== 'none';
            });
            if (trigger instanceof HTMLElement) {
              const r = trigger.getBoundingClientRect();
              return {
                found: true,
                x: Math.round(r.left + r.width / 2),
                y: Math.round(r.top + r.height / 2),
                hasBox: r.width > 8 && r.height > 8,
              };
            }
          }
          return { found: false, x: 0, y: 0, hasBox: false };
        })()`)
        .catch(() => ({ found: false, x: 0, y: 0, hasBox: false }));

      if (triggerBox.found) {
        if (triggerBox.hasBox) {
          await this.clickPoint(cdp, triggerBox.x, triggerBox.y);
        } else {
          await cdp.evaluate(`(() => {
            const trigger = document.querySelector('.balance-info-block, .balance-info-block__balance, .js-hd .balance-info-block');
            if (trigger instanceof HTMLElement) trigger.click();
            return true;
          })()`).catch(() => false);
        }
        await sleep(650);

        const targetBox = await cdp
          .evaluate<{ found: boolean; x: number; y: number; hasBox: boolean }>(`((wantReal) => {
            const candidates = Array.from(
              document.querySelectorAll(
                '.balance-info-block__menu a, .balance-info-block__menu li, .account-list a, .account-list li, [class*="balance"] a, [class*="balance"] li, [class*="account"] a, [class*="account"] button'
              )
            );
            const target = candidates.find((el) => {
              if (!(el instanceof HTMLElement)) return false;
              const st = window.getComputedStyle(el);
              if (st.display === 'none' || st.visibility === 'hidden') return false;
              const txt = (el.textContent || '').replace(/\\s+/g, ' ').trim().toLowerCase();
              const href = (el.getAttribute('href') || '').toLowerCase();
              const dtype = (el.getAttribute('data-type') || '').toLowerCase();
              if (wantReal) {
                return (
                  dtype === 'real' ||
                  (href.includes('quick-high-low') && !href.includes('demo')) ||
                  ((txt.includes('qt real') || txt.includes('real account') || txt.startsWith('real')) && !txt.includes('demo'))
                );
              }
              return (
                dtype === 'demo' ||
                href.includes('demo-quick-high-low') ||
                ((txt.includes('qt demo') || txt.includes('demo account') || txt.startsWith('demo')) && !txt.includes('real'))
              );
            });
            if (!(target instanceof HTMLElement)) return { found: false, x: 0, y: 0, hasBox: false };
            const r = target.getBoundingClientRect();
            if (r.width > 8 && r.height > 8) {
              return { found: true, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), hasBox: true };
            }
            target.click();
            return { found: true, x: 0, y: 0, hasBox: false };
          })(${JSON.stringify(wantLiveAccount)})`)
          .catch(() => ({ found: false, x: 0, y: 0, hasBox: false }));

        if (targetBox.found) {
          if (targetBox.hasBox) {
            await this.clickPoint(cdp, targetBox.x, targetBox.y);
          }
          await sleep(3400);
          info = await this.inspectPageState(cdp);
        }
      }
    }
  }

  private async tryAutoConnectFromEnv(wantLiveAccount: boolean): Promise<boolean> {
    if (this.mode === 'authenticated' && this.pageCdp?.isOpen()) {
      return true;
    }

    const envCookie = (process.env.POCKET_OPTION_COOKIE ?? '').trim();
    const rawCookies =
      this.savedSessionCookies.length > 0
        ? this.savedSessionCookies
        : envCookie
        ? parseCookieInput(envCookie)
        : [];
    const cookies = normalizeCookiesForPocketOption(rawCookies);
    if (cookies.length > 0) {
      const domainHint = rawCookies.find((c) => c.domain && isAllowedPocketOptionDomain(c.domain))?.domain;
      try {
        const cdp = await this.ensurePageSession();
        await cdp.send('Network.clearBrowserCookies').catch(() => undefined);
        await cdp.send('Network.setCookies', { cookies });
        await this.navigateAndWait(cdp, getPreferredPocketOptionCabinetUrl(wantLiveAccount, domainHint), 5200);
        const initialInfo = await this.inspectPageState(cdp);
        if (detectPocketOptionAuthState(initialInfo) === 'authenticated') {
          await this.ensureAuthenticatedAccountMode(cdp, wantLiveAccount);
          const info = await this.inspectPageState(cdp);
          this.savedSessionCookies = cookies;
          this.mode = 'authenticated';
          this.accountType = detectPocketOptionAccountType({
            url: info.url,
            accountLabel: info.accountLabel,
            balanceText: info.balanceText,
            mode: 'authenticated',
            isRealBalanceVisible: info.isRealBalanceVisible,
            isDemoBalanceVisible: info.isDemoBalanceVisible,
          });
          this.balanceText = info.balanceText ?? this.balanceText;
          return true;
        }
      } catch {
        // Fall through
      }
    }
    return false;
  }

  async loginWithCredentials(
    email: string,
    password: string,
    activeAsset?: string,
    allowLiveAccount = true
  ): Promise<CaptureResult> {
    return this.enqueue(async () => {
      const cleanEmail = email.trim();
      const cleanPassword = password;
      if (!cleanEmail || !cleanPassword) {
        return {
          ok: false,
          buffer: null,
          dataUrl: null,
          mode: 'invalid_credentials',
          pairText: null,
          accountLabel: null,
          payoutPct: null,
          balanceText: null,
          serverTimeText: null,
          capturedAt: null,
          note: 'Email and password are required to connect your Pocket Option account.',
        };
      }

      this.mode = 'connecting';
      this.emailMasked = maskEmail(cleanEmail);
      this.lastError = null;

      try {
        const cdp = await this.ensurePageSession();
        await this.navigateAndWait(cdp, POCKET_OPTION_LOGIN_URL, 3500);

        // Fill email and password securely via DOM evaluation without logging values
        const filled = await cdp.evaluate<boolean>(`((em, pw) => {
          const emailInput = document.querySelector('input[type="email"], input[name="email"]');
          const passInput = document.querySelector('input[type="password"], input[name="password"]');
          if (!(emailInput instanceof HTMLInputElement) || !(passInput instanceof HTMLInputElement)) {
            return false;
          }
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
          const setVal = (el, val) => {
            el.focus();
            if (setter) setter.call(el, val);
            else el.value = val;
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
          };
          setVal(emailInput, em);
          setVal(passInput, pw);
          const rem = document.querySelector('input[type="checkbox"]');
          if (rem instanceof HTMLInputElement && !rem.checked) rem.click();
          return true;
        })(${JSON.stringify(cleanEmail)}, ${JSON.stringify(cleanPassword)})`);

        if (!filled) {
          throw new Error('Could not locate Pocket Option login fields.');
        }

        await sleep(500);
        await cdp.evaluate(`(() => {
          const btn = Array.from(document.querySelectorAll('button[type="submit"], button')).find((b) =>
            (b.textContent || '').toLowerCase().includes('sign in')
          );
          if (btn instanceof HTMLElement) btn.click();
          return true;
        })()`);

        await sleep(5000);
        let stateInfo = await this.inspectPageState(cdp);
        let detected = detectPocketOptionAuthState(stateInfo);

        // If reCAPTCHA appeared on login, allow brief settle then re-check
        if (detected === 'captcha_required') {
          await sleep(1000);
          stateInfo = await this.inspectPageState(cdp);
          detected = detectPocketOptionAuthState(stateInfo);
        }

        if (detected === 'authenticated') {
          await this.navigateAndWait(cdp, getPreferredPocketOptionCabinetUrl(allowLiveAccount), 5000);
          await this.ensureAuthenticatedAccountMode(cdp, allowLiveAccount);
          const meta = await this.prepareChartScreen(cdp, activeAsset);
          const afterState = await this.inspectPageState(cdp);
          await this.captureCookiesFromCdp(cdp);
          const { buffer, dataUrl } = await this.takePngScreenshot(cdp);
          this.mode = 'authenticated';
          this.accountType = detectPocketOptionAccountType({
            url: afterState.url,
            accountLabel: meta.accountLabel ?? afterState.accountLabel,
            balanceText: meta.balanceText ?? afterState.balanceText,
            mode: 'authenticated',
            isRealBalanceVisible: afterState.isRealBalanceVisible,
            isDemoBalanceVisible: afterState.isDemoBalanceVisible,
          });
          this.accountLabel = meta.accountLabel ?? `Pocket Option ${this.accountType} Account`;
          this.activePairOnSite = meta.pairText ?? activeAsset ?? 'EUR/USD OTC';
          this.payoutPct = meta.payoutPct;
          this.balanceText = meta.balanceText;
          this.serverTimeText = meta.serverTimeText;
          this.lastScreenshotBuffer = buffer;
          this.lastScreenshotDataUrl = dataUrl;
          this.lastCapturedAt = new Date().toISOString();
          this.lastError = null;
          this.lastNote =
            allowLiveAccount && this.accountType !== 'REAL'
              ? `Signed into Pocket Option (${this.emailMasked}), lekin abhi ${this.accountType} mode show ho raha hai — Real Account active karein.`
              : `Logged into Pocket Option ${this.accountType} (${this.emailMasked}) and captured live website chart.`;
          return {
            ok: true,
            buffer,
            dataUrl,
            mode: this.mode,
            accountType: this.accountType,
            pairText: this.activePairOnSite,
            accountLabel: this.accountLabel,
            payoutPct: this.payoutPct,
            balanceText: this.balanceText,
            serverTimeText: this.serverTimeText,
            capturedAt: this.lastCapturedAt,
            note: this.lastNote,
          };
        }

        // Capture current screen (e.g. reCAPTCHA / 2FA prompt) for transparent diagnostics
        const { buffer, dataUrl } = await this.takePngScreenshot(cdp);
        this.mode = detected;
        this.lastScreenshotBuffer = buffer;
        this.lastScreenshotDataUrl = dataUrl;
        this.lastCapturedAt = new Date().toISOString();

        if (detected === 'captcha_required') {
          this.lastError = 'Google reCAPTCHA challenge required by Pocket Option login.';
          this.lastNote =
            'Pocket Option showed Google reCAPTCHA ("I\'m not a robot"). Paste your Pocket Option session cookie (ci_session) from your logged-in browser to attach account screenshots, or use Live PO Web Terminal capture immediately.';
        } else if (detected === 'two_factor_required') {
          this.lastError = 'Email verification / 2FA code required by Pocket Option.';
          this.lastNote =
            'Pocket Option requested 2FA / email verification. Paste your logged-in session cookie after verifying in browser.';
        } else if (detected === 'invalid_credentials') {
          this.lastError = 'Invalid Pocket Option email or password.';
          this.lastNote = 'Pocket Option rejected email/password. Double-check login details.';
        } else {
          this.lastError = 'Pocket Option did not complete automated sign-in.';
          this.lastNote =
            'Login stayed on sign-in screen. Use Session Cookie Import for your account or Capture Live PO Web Terminal.';
        }

        return {
          ok: false,
          buffer,
          dataUrl,
          mode: this.mode,
          pairText: stateInfo.pairText,
          accountLabel: null,
          payoutPct: null,
          balanceText: stateInfo.balanceText,
          serverTimeText: null,
          capturedAt: this.lastCapturedAt,
          note: this.lastNote,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Pocket Option login failed';
        this.mode = 'error';
        this.lastError = msg;
        this.lastNote = msg;
        return {
          ok: false,
          buffer: null,
          dataUrl: null,
          mode: 'error',
          pairText: null,
          accountLabel: null,
          payoutPct: null,
          balanceText: null,
          serverTimeText: null,
          capturedAt: null,
          note: msg,
        };
      }
    });
  }

  async connectWithCookieString(
    rawCookieInput: string,
    emailHint?: string,
    activeAsset?: string,
    allowLiveAccount = true
  ): Promise<CaptureResult> {
    return this.enqueue(async () => {
      const parsedCookies = parseCookieInput(rawCookieInput);
      const cookies = normalizeCookiesForPocketOption(parsedCookies);
      if (cookies.length === 0) {
        return {
          ok: false,
          buffer: null,
          dataUrl: null,
          mode: 'error',
          pairText: null,
          accountLabel: null,
          payoutPct: null,
          balanceText: null,
          serverTimeText: null,
          capturedAt: null,
          note: 'Invalid or empty Pocket Option cookies. Paste your Cookie header, ci_session=..., raw ci_session token, or JSON cookie export.',
        };
      }

      this.mode = 'connecting';
      if (emailHint?.trim()) {
        this.emailMasked = maskEmail(emailHint.trim());
      }
      this.lastError = null;

      try {
        const domainHint = parsedCookies.find((c) => c.domain && isAllowedPocketOptionDomain(c.domain))?.domain;
        const cdp = await this.ensurePageSession();
        await cdp.send('Network.clearBrowserCookies');
        await cdp.send('Network.setCookies', { cookies });
        await this.navigateAndWait(cdp, getPreferredPocketOptionCabinetUrl(allowLiveAccount, domainHint), 5500);

        const stateInfo = await this.inspectPageState(cdp);
        const detected = detectPocketOptionAuthState(stateInfo);

        if (detected !== 'authenticated') {
          const { buffer, dataUrl } = await this.takePngScreenshot(cdp);
          this.mode = detected;
          this.savedSessionCookies = [];
          this.lastScreenshotBuffer = buffer;
          this.lastScreenshotDataUrl = dataUrl;
          this.lastCapturedAt = new Date().toISOString();
          this.lastError = 'Session cookie did not authenticate into Pocket Option cabinet.';
          this.lastNote =
            'Pocket Option redirected away from the logged-in cabinet (cookie may be expired). Re-copy fresh cookies from your logged-in pocketoption.com tab and paste again.';
          return {
            ok: false,
            buffer,
            dataUrl,
            mode: this.mode,
            accountType: 'UNKNOWN',
            pairText: stateInfo.pairText,
            accountLabel: null,
            payoutPct: null,
            balanceText: stateInfo.balanceText,
            serverTimeText: null,
            capturedAt: this.lastCapturedAt,
            note: this.lastNote,
          };
        }

        await this.ensureAuthenticatedAccountMode(cdp, allowLiveAccount);
        const meta = await this.prepareChartScreen(cdp, activeAsset);
        const afterState = await this.inspectPageState(cdp);
        this.savedSessionCookies = cookies;
        await this.captureCookiesFromCdp(cdp);
        const { buffer, dataUrl } = await this.takePngScreenshot(cdp);
        this.mode = 'authenticated';
        this.accountType = detectPocketOptionAccountType({
          url: afterState.url,
          accountLabel: meta.accountLabel ?? afterState.accountLabel,
          balanceText: meta.balanceText ?? afterState.balanceText,
          mode: 'authenticated',
          isRealBalanceVisible: afterState.isRealBalanceVisible,
          isDemoBalanceVisible: afterState.isDemoBalanceVisible,
        });
        this.accountLabel = meta.accountLabel ?? `Authenticated Pocket Option ${this.accountType} Account`;
        this.activePairOnSite = meta.pairText ?? activeAsset ?? 'EUR/USD OTC';
        this.payoutPct = meta.payoutPct;
        this.balanceText = meta.balanceText;
        this.serverTimeText = meta.serverTimeText;
        this.lastScreenshotBuffer = buffer;
        this.lastScreenshotDataUrl = dataUrl;
        this.lastCapturedAt = new Date().toISOString();
        this.lastError = null;
        this.lastNote =
          allowLiveAccount && this.accountType !== 'REAL'
            ? `Cookie authenticated hui lekin PO abhi ${this.accountType} mode show kar raha hai (${this.accountLabel}). Browser me Real Account active karke fresh cookie paste karein.`
            : `Authenticated Pocket Option ${this.accountType} session active (${this.accountLabel}).`;

        return {
          ok: true,
          buffer,
          dataUrl,
          mode: 'authenticated',
          accountType: this.accountType,
          pairText: this.activePairOnSite,
          accountLabel: this.accountLabel,
          payoutPct: this.payoutPct,
          balanceText: this.balanceText,
          serverTimeText: this.serverTimeText,
          capturedAt: this.lastCapturedAt,
          note: this.lastNote,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Cookie connection failed';
        this.mode = 'error';
        this.lastError = msg;
        this.lastNote = msg;
        return {
          ok: false,
          buffer: null,
          dataUrl: null,
          mode: 'error',
          pairText: null,
          accountLabel: null,
          payoutPct: null,
          balanceText: null,
          serverTimeText: null,
          capturedAt: null,
          note: msg,
        };
      }
    });
  }

  async connectGuestTerminal(activeAsset?: string): Promise<CaptureResult> {
    return this.enqueue(async () => {
      return this.captureGuestInternal(activeAsset);
    });
  }

  private async captureGuestInternal(activeAsset?: string): Promise<CaptureResult> {
    this.mode = 'connecting';
    this.lastError = null;
    try {
      const cdp = await this.ensurePageSession();
      const stateBefore = await this.inspectPageState(cdp);
      if (!stateBefore.url.includes('/cabinet/try-demo')) {
        await this.navigateAndWait(cdp, POCKET_OPTION_GUEST_DEMO_URL, 5500);
      }
      const meta = await this.prepareChartScreen(cdp, activeAsset);
      const { buffer, dataUrl } = await this.takePngScreenshot(cdp);
      this.mode = 'guest_demo';
      this.accountLabel = meta.accountLabel ?? 'Pocket Option Live Web Terminal (QT Demo)';
      this.activePairOnSite = meta.pairText ?? activeAsset ?? 'EUR/USD OTC';
      this.payoutPct = meta.payoutPct;
      this.balanceText = meta.balanceText;
      this.serverTimeText = meta.serverTimeText;
      this.lastScreenshotBuffer = buffer;
      this.lastScreenshotDataUrl = dataUrl;
      this.lastCapturedAt = new Date().toISOString();
      this.lastError = null;
      this.lastNote = `Captured real Pocket Option website screen (${this.activePairOnSite}).`;

      return {
        ok: true,
        buffer,
        dataUrl,
        mode: 'guest_demo',
        pairText: this.activePairOnSite,
        pairVerified: meta.pairVerified,
        liveQuote: meta.liveQuote,
        accountLabel: this.accountLabel,
        payoutPct: this.payoutPct,
        balanceText: this.balanceText,
        serverTimeText: this.serverTimeText,
        capturedAt: this.lastCapturedAt,
        note: this.lastNote,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Live Pocket Option website capture failed';
      this.mode = 'error';
      this.lastError = msg;
      this.lastNote = msg;
      return {
        ok: false,
        buffer: null,
        dataUrl: null,
        mode: 'error',
        pairText: null,
        pairVerified: false,
        liveQuote: null,
        accountLabel: null,
        payoutPct: null,
        balanceText: null,
        serverTimeText: null,
        capturedAt: null,
        note: msg,
      };
    }
  }

  async captureLiveScreenshot(
    assetSymbol: string,
    allowGuestFallback = true,
    allowLiveAccount = true,
    strictRealOnly = false
  ): Promise<CaptureResult> {
    return this.enqueue(async () => {
      const enforceRealOnly = allowLiveAccount && (strictRealOnly || allowGuestFallback === false);
      await this.tryAutoConnectFromEnv(allowLiveAccount);

      if (this.mode === 'authenticated' && this.pageCdp?.isOpen()) {
        try {
          await this.ensureAuthenticatedAccountMode(this.pageCdp, allowLiveAccount);
          const meta = await this.prepareChartScreen(this.pageCdp, assetSymbol);
          const afterState = await this.inspectPageState(this.pageCdp);
          const detectedAccountType = detectPocketOptionAccountType({
            url: afterState.url,
            accountLabel: meta.accountLabel ?? afterState.accountLabel,
            balanceText: meta.balanceText ?? afterState.balanceText,
            mode: 'authenticated',
            isRealBalanceVisible: afterState.isRealBalanceVisible,
            isDemoBalanceVisible: afterState.isDemoBalanceVisible,
          });
          this.accountType = detectedAccountType;
          this.activePairOnSite = meta.pairText ?? assetSymbol;
          this.accountLabel = meta.accountLabel ?? this.accountLabel;
          this.payoutPct = meta.payoutPct;
          this.balanceText = meta.balanceText;
          this.serverTimeText = meta.serverTimeText;

          if (enforceRealOnly && detectedAccountType !== 'REAL') {
            this.lastNote = `Real-Only Safety Guard: Pocket Option abhi ${detectedAccountType} mode mein hai (Real Account verified nahi hua). Demo screenshot & trade blocked hai — Real Account cookie connect karein.`;
            return {
              ok: false,
              buffer: null,
              dataUrl: null,
              mode: this.mode,
              accountType: detectedAccountType,
              pairText: this.activePairOnSite,
              pairVerified: meta.pairVerified,
              liveQuote: meta.liveQuote,
              accountLabel: this.accountLabel,
              payoutPct: this.payoutPct,
              balanceText: this.balanceText,
              serverTimeText: this.serverTimeText,
              capturedAt: this.lastCapturedAt,
              note: this.lastNote,
            };
          }

          const { buffer, dataUrl } = await this.takePngScreenshot(this.pageCdp);
          this.lastScreenshotBuffer = buffer;
          this.lastScreenshotDataUrl = dataUrl;
          this.lastCapturedAt = new Date().toISOString();
          this.lastNote = `Captured logged-in Pocket Option ${this.accountType} screenshot (${this.activePairOnSite}).`;
          return {
            ok: true,
            buffer,
            dataUrl,
            mode: 'authenticated',
            accountType: this.accountType,
            pairText: this.activePairOnSite,
            pairVerified: meta.pairVerified,
            liveQuote: meta.liveQuote,
            accountLabel: this.accountLabel,
            payoutPct: this.payoutPct,
            balanceText: this.balanceText,
            serverTimeText: this.serverTimeText,
            capturedAt: this.lastCapturedAt,
            note: this.lastNote,
          };
        } catch {
          // Recover below
        }
      }

      if (enforceRealOnly || !allowGuestFallback) {
        const blockMsg =
          'Pocket Option Real Account connected nahi hai! Demo screenshot & trade safety ke liye block kiya gaya hai. PO panel me Session Cookie (ci_session) ya Real Login connect karein.';
        this.lastNote = blockMsg;
        return {
          ok: false,
          buffer: null,
          dataUrl: null,
          mode: this.mode,
          accountType: this.accountType,
          pairText: this.activePairOnSite,
          pairVerified: false,
          liveQuote: null,
          accountLabel: this.accountLabel,
          payoutPct: this.payoutPct,
          balanceText: this.balanceText,
          serverTimeText: this.serverTimeText,
          capturedAt: this.lastCapturedAt,
          note: blockMsg,
        };
      }

      return this.captureGuestInternal(assetSymbol);
    });
  }

  async executeTrade(params: {
    asset: string;
    direction: 'CALL' | 'PUT';
    timeframe: 'M1' | 'M3' | 'M5';
    stakeAmount: number;
    allowGuestFallback?: boolean;
    allowLiveAccount?: boolean;
    strictRealOnly?: boolean;
    strictPairMatch?: boolean;
    isMartingale?: boolean;
  }): Promise<{
    ok: boolean;
    trade: PocketOptionTradeExecution;
    buffer: Buffer | null;
    dataUrl: string | null;
    accountType: PocketOptionAccountType;
    pairText: string | null;
    pairVerified: boolean;
    liveQuote: number | null;
    payoutPct: string | null;
    balanceText: string | null;
    serverTimeText: string | null;
    note: string;
  }> {
    return this.enqueue(async () => {
      const stake = Math.max(1, Math.min(5000, Number(params.stakeAmount) || 10));
      const stakeFormatted = Number.isInteger(stake) ? String(stake) : stake.toFixed(2);
      const tfLabel = params.timeframe === 'M3' ? 'M3' : params.timeframe === 'M5' ? 'M5' : 'M1';
      const tradeId = `potrade-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      const failResult = (
        status: 'BLOCKED' | 'FAILED',
        note: string,
        accountType: PocketOptionAccountType = this.accountType,
        balanceBefore: string | null = this.balanceText,
        onSitePair: string | null = this.activePairOnSite,
        liveQuote: number | null = null,
        suppressMismatchedScreenshot = false
      ) => {
        const pairVerified = doPocketOptionPairsMatch(params.asset, onSitePair);
        const trade: PocketOptionTradeExecution = {
          id: tradeId,
          asset: params.asset,
          direction: params.direction,
          timeframe: tfLabel,
          stakeAmount: stake,
          accountType,
          sessionMode: this.mode,
          balanceBefore,
          balanceAfter: balanceBefore,
          openDealsCount: 0,
          status,
          isMartingale: Boolean(params.isMartingale),
          onSitePair,
          liveQuote,
          note,
          executedAt: new Date().toISOString(),
        };
        this.recentTrades = [trade, ...this.recentTrades].slice(0, 30);
        this.lastNote = note;
        return {
          ok: false,
          trade,
          buffer: suppressMismatchedScreenshot ? null : this.lastScreenshotBuffer,
          dataUrl: suppressMismatchedScreenshot ? null : this.lastScreenshotDataUrl,
          accountType,
          pairText: onSitePair,
          pairVerified,
          liveQuote,
          payoutPct: this.payoutPct,
          balanceText: balanceBefore,
          serverTimeText: this.serverTimeText,
          note,
        };
      };

      try {
        const wantLiveAccount = params.allowLiveAccount !== false;
        const enforceRealOnly = wantLiveAccount && (params.strictRealOnly === true || params.allowGuestFallback === false);

        // 1. Ensure an active Pocket Option terminal page (authenticated Real/Demo or Guest QT Demo fallback)
        await this.tryAutoConnectFromEnv(wantLiveAccount);

        let cdp: MinimalCdpClient;
        if (this.mode === 'authenticated' && this.pageCdp?.isOpen()) {
          cdp = this.pageCdp;
          await this.ensureAuthenticatedAccountMode(cdp, wantLiveAccount);
        } else {
          if (enforceRealOnly || params.allowGuestFallback === false) {
            return failResult(
              'BLOCKED',
              'Pocket Option Real Account connected nahi hai! Demo fallback safety ke liye block kiya gaya hai. PO panel me Session Cookie (ci_session) ya Login connect karein.'
            );
          }
          cdp = await this.ensurePageSession();
          const stateBefore = await this.inspectPageState(cdp);
          if (!stateBefore.url.includes('/cabinet/try-demo')) {
            await this.navigateAndWait(cdp, POCKET_OPTION_GUEST_DEMO_URL, 5000);
          }
          this.mode = 'guest_demo';
        }

        // 2. Switch to requested pair & clean up any chart-type modal
        const metaBefore = await this.prepareChartScreen(cdp, params.asset);
        const pageState = await this.inspectPageState(cdp);
        const accountType = detectPocketOptionAccountType({
          url: pageState.url,
          accountLabel: metaBefore.accountLabel ?? pageState.accountLabel,
          balanceText: metaBefore.balanceText ?? pageState.balanceText,
          mode: this.mode,
          isRealBalanceVisible: pageState.isRealBalanceVisible,
          isDemoBalanceVisible: pageState.isDemoBalanceVisible,
        });
        this.accountType = accountType;
        this.accountLabel = metaBefore.accountLabel ?? (this.mode === 'guest_demo' ? 'QT Demo · $50,000' : this.accountLabel);
        this.balanceText = metaBefore.balanceText ?? this.balanceText;

        if (accountType === 'REAL' && params.allowLiveAccount === false) {
          return failResult(
            'BLOCKED',
            'Blocked REAL-money trade safety guard: switch Pocket Option to Demo or enable "Real Account: ON" in the Pocket Option panel.',
            accountType,
            metaBefore.balanceText
          );
        }

        if (enforceRealOnly && (this.mode !== 'authenticated' || accountType !== 'REAL')) {
          return failResult(
            'BLOCKED',
            `Real-Only Safety Guard: Pocket Option abhi ${accountType} mode mein hai (Real Account verified nahi hua). Trade block kiya gaya hai — Real balance switch ya fresh ci_session cookie connect karein.`,
            accountType,
            metaBefore.balanceText,
            metaBefore.pairText,
            metaBefore.liveQuote
          );
        }

        const enforcePairMatch = params.strictPairMatch !== false;
        if (enforcePairMatch && !metaBefore.pairVerified) {
          const seenPair = metaBefore.pairText || 'Unknown Pair';
          this.activePairOnSite = seenPair;
          return failResult(
            'BLOCKED',
            `Pair Lock Guard: Requested ${params.asset} lekin Pocket Option terminal "${seenPair}" par stuck hai. Wrong-market trade aur mismatched screenshot block kar diya gaya hai.`,
            accountType,
            metaBefore.balanceText,
            seenPair,
            metaBefore.liveQuote,
            true
          );
        }

        // 3. Select exact expiration timeframe (M1 / M3 / M5)
        await cdp.evaluate(`(() => {
          const el = document.querySelector('.block--expiration-inputs .value__val, .block--expiration-inputs .control__value');
          if (el instanceof HTMLElement) el.click();
          return true;
        })()`);
        await sleep(380);

        await cdp.evaluate(`((tf) => {
          const items = Array.from(document.querySelectorAll('.expiration-inputs-list-modal .dops__timeframes-item'));
          const match = items.find((el) => (el.textContent || '').trim().toUpperCase() === tf);
          if (match instanceof HTMLElement) match.click();
          return Boolean(match);
        })(${JSON.stringify(tfLabel)})`);
        await sleep(250);
        await this.clickPoint(cdp, 705, 450);
        await sleep(200);

        // 4. Set exact stake amount in .block--bet-amount input
        await cdp.evaluate(`((amtStr) => {
          const inp = document.querySelector('.block--bet-amount input');
          if (!(inp instanceof HTMLInputElement)) return false;
          inp.focus();
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
          if (setter) setter.call(inp, amtStr);
          else inp.value = amtStr;
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          inp.dispatchEvent(new Event('change', { bubbles: true }));
          inp.blur();
          return true;
        })(${JSON.stringify(stakeFormatted)})`);
        await sleep(220);

        const balanceBefore = metaBefore.balanceText ?? this.balanceText;

        // 5. Locate Buy (a.btn.btn-call) or Sell (a.btn.btn-put) and click once via native pointer coordinates
        const btnInfo = await cdp.evaluate<{
          found: boolean;
          x: number;
          y: number;
          hasBox: boolean;
        }>(`((dir) => {
          const selectors = dir === 'CALL' ? ['a.btn.btn-call', '.btn-call'] : ['a.btn.btn-put', '.btn-put'];
          const isVisible = (el) => {
            if (!(el instanceof HTMLElement)) return false;
            const st = window.getComputedStyle(el);
            const r = el.getBoundingClientRect();
            return st.display !== 'none' && st.visibility !== 'hidden' && r.width > 10 && r.height > 10;
          };
          let btn = null;
          for (const sel of selectors) {
            btn = Array.from(document.querySelectorAll(sel)).find(isVisible) || document.querySelector(sel);
            if (btn) break;
          }
          if (!(btn instanceof HTMLElement)) return { found: false, x: 0, y: 0, hasBox: false };
          btn.scrollIntoView({ block: 'center', inline: 'center' });
          const rect = btn.getBoundingClientRect();
          if (rect.width > 10 && rect.height > 10) {
            return {
              found: true,
              x: Math.round(rect.left + rect.width / 2),
              y: Math.round(rect.top + rect.height / 2),
              hasBox: true,
            };
          }
          btn.click();
          return { found: true, x: 0, y: 0, hasBox: false };
        })(${JSON.stringify(params.direction)})`);

        if (!btnInfo.found) {
          return failResult(
            'FAILED',
            `Could not locate Pocket Option ${params.direction === 'CALL' ? 'Buy' : 'Sell'} button on terminal.`,
            accountType,
            balanceBefore
          );
        }

        if (btnInfo.hasBox) {
          await this.clickPoint(cdp, btnInfo.x, btnInfo.y);
        }

        await sleep(1800);

        // 6. Inspect updated balance, open deals count, any error toast, and take post-trade screenshot
        const afterInfo = await cdp.evaluate<{
          balanceText: string | null;
          expText: string | null;
          amtVal: string | null;
          openDealsCount: number;
          pairText: string | null;
          errorToast: string | null;
        }>(`(() => {
          const isVisible = (el) => {
            if (!(el instanceof HTMLElement)) return false;
            const st = window.getComputedStyle(el);
            const r = el.getBoundingClientRect();
            return st.display !== 'none' && st.visibility !== 'hidden' && r.width > 0 && r.height > 0;
          };
          const bal = Array.from(document.querySelectorAll('.js-balance-real, .js-balance-demo, .balance-info-block__balance')).find(isVisible) || document.querySelector('.balance-info-block__balance');
          const exp = document.querySelector('.block--expiration-inputs .value__val');
          const amt = document.querySelector('.block--bet-amount input');
          const pairEl =
            Array.from(document.querySelectorAll('.current-symbol, .pair-number-wrap .pair, .pair-number-wrap__name, [class*="current-symbol"]')).find(isVisible) ||
            document.querySelector('.current-symbol, .pair-number-wrap .pair, .pair-number-wrap__name');
          const errEl = Array.from(document.querySelectorAll('.toast-error, .alert-danger, .noty_type__error, [class*="toast-message"]')).find((el) => {
            if (!isVisible(el)) return false;
            const t = (el.textContent || '').toLowerCase();
            return t.includes('insufficient') || t.includes('minimum') || t.includes('error') || t.includes('closed') || t.includes('balance') || t.includes('deposit');
          });
          const openDealsCount = document.querySelectorAll('.deals-list__item, .trades-list__item, [class*="deal-list"] [class*="item"], .counter-value, .badge').length;
          return {
            balanceText: bal ? (bal.textContent || '').replace(/\\s+/g, ' ').trim() : null,
            expText: exp ? (exp.textContent || '').trim() : null,
            amtVal: amt instanceof HTMLInputElement ? amt.value : null,
            openDealsCount,
            pairText: pairEl ? (pairEl.textContent || '').trim() : null,
            errorToast: errEl ? (errEl.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 140) : null,
          };
        })()`);

        if (afterInfo.errorToast) {
          const { buffer, dataUrl } = await this.takePngScreenshot(cdp);
          this.lastScreenshotBuffer = buffer;
          this.lastScreenshotDataUrl = dataUrl;
          this.lastCapturedAt = new Date().toISOString();
          this.lastError = afterInfo.errorToast;
          return failResult(
            'FAILED',
            `Pocket Option rejected ${accountType} trade: ${afterInfo.errorToast}`,
            accountType,
            afterInfo.balanceText ?? balanceBefore
          );
        }

        const { buffer, dataUrl } = await this.takePngScreenshot(cdp);
        const balanceAfter = afterInfo.balanceText ?? balanceBefore;
        const confirmed =
          afterInfo.openDealsCount > 0 ||
          (balanceBefore && balanceAfter && balanceBefore !== balanceAfter);

        const finalPair = afterInfo.pairText ?? metaBefore.pairText ?? params.asset;
        const finalPairVerified = doPocketOptionPairsMatch(params.asset, finalPair);
        this.activePairOnSite = finalPair;
        this.payoutPct = metaBefore.payoutPct ?? this.payoutPct;
        this.balanceText = balanceAfter;
        this.serverTimeText = metaBefore.serverTimeText;
        this.lastScreenshotBuffer = buffer;
        this.lastScreenshotDataUrl = dataUrl;
        this.lastCapturedAt = new Date().toISOString();
        this.lastError = null;

        const actionVerb = params.direction === 'CALL' ? 'BUY (CALL)' : 'SELL (PUT)';
        const mtgTag = params.isMartingale ? ' [MTG Recovery]' : '';
        const guestHint =
          this.mode === 'guest_demo' && params.allowLiveAccount !== false
            ? ' (Guest Demo fallback — connect PO Cookie/Login to trade Real balance)'
            : '';
        const note = confirmed
          ? `Executed ${actionVerb}${mtgTag} on ${this.activePairOnSite} (${tfLabel}, $${stakeFormatted}, ${accountType}) · Bal: ${balanceAfter || 'updated'}${guestHint}`
          : `Sent ${actionVerb}${mtgTag} click on ${this.activePairOnSite} (${tfLabel}, $${stakeFormatted}, ${accountType})${guestHint}`;
        this.lastNote = note;

        const trade: PocketOptionTradeExecution = {
          id: tradeId,
          asset: params.asset,
          direction: params.direction,
          timeframe: tfLabel,
          stakeAmount: stake,
          accountType,
          sessionMode: this.mode,
          balanceBefore,
          balanceAfter,
          openDealsCount: afterInfo.openDealsCount,
          status: 'PLACED',
          isMartingale: Boolean(params.isMartingale),
          onSitePair: finalPair,
          liveQuote: metaBefore.liveQuote,
          note,
          executedAt: this.lastCapturedAt,
        };
        this.recentTrades = [trade, ...this.recentTrades].slice(0, 30);

        return {
          ok: true,
          trade,
          buffer,
          dataUrl,
          accountType,
          pairText: finalPair,
          pairVerified: finalPairVerified,
          liveQuote: metaBefore.liveQuote,
          payoutPct: this.payoutPct,
          balanceText: balanceAfter,
          serverTimeText: this.serverTimeText,
          note,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Pocket Option trade execution failed';
        this.lastError = msg;
        return failResult('FAILED', msg);
      }
    });
  }

  async disconnect(): Promise<void> {
    return this.enqueue(async () => {
      await this.closeBrowserOnly();
      try {
        fs.rmSync(this.profileDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
      this.mode = 'disconnected';
      this.accountType = 'UNKNOWN';
      this.savedSessionCookies = [];
      this.emailMasked = null;
      this.accountLabel = null;
      this.activePairOnSite = null;
      this.payoutPct = null;
      this.balanceText = null;
      this.serverTimeText = null;
      this.lastCapturedAt = null;
      this.lastScreenshotBuffer = null;
      this.lastScreenshotDataUrl = null;
      this.lastError = null;
      this.lastNote = 'Disconnected Pocket Option browser session.';
    });
  }
}

export const pocketOptionBrowser = new PocketOptionBrowserManager();
