import { chromium, type Browser, type ElementHandle } from 'playwright';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chooseConfirmControl } from './chooseControl.ts';
import { hasSuccessText } from './classify.ts';
import { isFetchableUrl, describeError, USER_AGENT, type StrategyResult } from './http.ts';

const CONTROL_SELECTOR = 'button, input[type=submit], input[type=button], a[href], [role=button]';
const NAV_TIMEOUT_MS = 30_000;
const CLICK_TIMEOUT_MS = 10_000;
/** After clicking, give the page a moment to navigate or swap in a confirmation. */
const SETTLE_MS = 1_500;

export interface BrowserOutcome extends StrategyResult {
  screenshot?: string;
}

async function labelOf(handle: ElementHandle<SVGElement | HTMLElement>): Promise<string> {
  const text = await handle.innerText().catch(() => '');
  if (text.trim()) return text;
  const value = await handle.getAttribute('value').catch(() => null);
  if (value?.trim()) return value;
  const aria = await handle.getAttribute('aria-label').catch(() => null);
  return aria ?? '';
}

/**
 * The last rung of the ladder: open the page in a real browser and click the
 * confirmation control, which is the only thing that works for senders whose
 * unsubscribe endpoint is a form rather than an API.
 *
 * One browser is shared across a batch; call close() when the batch is done.
 */
export class BrowserRunner {
  private browser: Browser | null = null;

  constructor(private readonly screenshotDir = path.resolve('data/screenshots')) {}

  private async ensure(): Promise<Browser> {
    if (!this.browser) this.browser = await chromium.launch({ headless: true });
    return this.browser;
  }

  async close(): Promise<void> {
    await this.browser?.close();
    this.browser = null;
  }

  async unsubscribe(url: string): Promise<BrowserOutcome> {
    if (!isFetchableUrl(url)) return { status: 'failed', detail: 'not an http(s) URL', url };

    const browser = await this.ensure();
    const context = await browser.newContext({ userAgent: USER_AGENT, locale: 'de-DE' });
    const page = await context.newPage();

    const capture = async (): Promise<string | undefined> => {
      try {
        await mkdir(this.screenshotDir, { recursive: true });
        const name = `${randomUUID()}.png`;
        await page.screenshot({ path: path.join(this.screenshotDir, name), fullPage: false });
        return name;
      } catch {
        return undefined;
      }
    };

    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT_MS });

      const before = await page.innerText('body').catch(() => '');
      if (hasSuccessText(before)) {
        return { status: 'success', detail: 'page already confirmed the unsubscribe', url: page.url() };
      }

      const handles = await page.$$(CONTROL_SELECTOR);
      const labels = await Promise.all(handles.map(labelOf));
      const choice = chooseConfirmControl(labels, before);

      if (choice.kind === 'none') {
        return {
          status: 'ambiguous',
          detail: 'no confirmation control found on the page',
          url: page.url(),
          screenshot: await capture(),
        };
      }

      if (choice.kind === 'refuse') {
        return { status: 'refused', detail: choice.reason, url: page.url(), screenshot: await capture() };
      }

      const label = labels[choice.index]!.trim();
      await handles[choice.index]!.click({ timeout: CLICK_TIMEOUT_MS });
      await page.waitForLoadState('domcontentloaded').catch(() => {});
      await page.waitForTimeout(SETTLE_MS);

      const after = await page.innerText('body').catch(() => '');
      if (hasSuccessText(after)) {
        return { status: 'success', detail: `clicked "${label}"`, url: page.url() };
      }

      return {
        status: 'ambiguous',
        detail: `clicked "${label}" but the page showed no confirmation`,
        url: page.url(),
        screenshot: await capture(),
      };
    } catch (error) {
      return { status: 'failed', detail: describeError(error), url };
    } finally {
      await context.close().catch(() => {});
    }
  }
}
