import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startFixtureServer, type FixtureServer } from './fixtures/server.ts';
import { runLadder, type LadderContext } from '../src/unsubscribe/ladder.ts';
import { BrowserRunner } from '../src/unsubscribe/browser.ts';
import type { NewsletterGroup } from '../src/types.ts';

let fixture: FixtureServer;
let browser: BrowserRunner;
const sent: unknown[] = [];

function group(overrides: Partial<NewsletterGroup> = {}): NewsletterGroup {
  return {
    key: 'addr:news@example.com',
    name: 'Example News',
    address: 'news@example.com',
    count: 3,
    latestDate: '2026-08-01T00:00:00.000Z',
    latestUid: 42,
    subjects: ['Weekly digest'],
    method: 'none',
    httpUrls: [],
    mailtos: [],
    bodyUrls: [],
    oneClick: false,
    isNewsletter: true,
    needsBodyScan: false,
    ...overrides,
  };
}

function context(body: { html?: string; text?: string } = {}): LadderContext {
  return {
    from: 'me@gmail.com',
    sender: {
      sendMail: async (options) => {
        sent.push(options);
        return {};
      },
    },
    browser,
    loadBody: async () => body,
  };
}

beforeAll(async () => {
  fixture = await startFixtureServer();
  browser = new BrowserRunner();
}, 60000);

afterAll(async () => {
  await browser.close();
  await fixture.close();
});

describe('runLadder', () => {
  it('succeeds via one-click POST without touching the browser', async () => {
    const result = await runLadder(
      group({ method: 'one-click', oneClick: true, httpUrls: [`${fixture.url}/one-click`] }),
      context(),
    );
    expect(result.status).toBe('success');
    expect(result.attempts.map((a) => a.strategy)).toEqual(['one-click']);
  }, 60000);

  it('succeeds via a plain GET when the page confirms', async () => {
    const result = await runLadder(
      group({ method: 'http', httpUrls: [`${fixture.url}/success-get`] }),
      context(),
    );
    expect(result.status).toBe('success');
    expect(result.attempts.map((a) => a.strategy)).toEqual(['http-get']);
  }, 60000);

  it('escalates a confirm page to the browser and succeeds', async () => {
    const result = await runLadder(
      group({ method: 'http', httpUrls: [`${fixture.url}/confirm-page`] }),
      context(),
    );
    expect(result.status).toBe('success');
    expect(result.attempts.map((a) => a.strategy)).toEqual(['http-get', 'browser']);
  }, 60000);

  it('falls back to one-click failure then GET on the same URL', async () => {
    const result = await runLadder(
      group({ method: 'one-click', oneClick: true, httpUrls: [`${fixture.url}/success-get`] }),
      context(),
    );
    expect(result.status).toBe('success');
    expect(result.attempts.map((a) => a.strategy)).toEqual(['one-click', 'http-get']);
  }, 60000);

  it('sends a mailto unsubscribe when there is no http URI', async () => {
    const result = await runLadder(
      group({ method: 'mailto', mailtos: ['mailto:unsub@example.com?subject=stop'] }),
      context(),
    );
    expect(result.status).toBe('success');
    expect(result.method).toBe('mailto');
    expect(sent.at(-1)).toMatchObject({ to: 'unsub@example.com', from: 'me@gmail.com' });
  }, 60000);

  it('digs an unsubscribe link out of the message body as a last resort', async () => {
    const result = await runLadder(
      group({ method: 'none' }),
      context({ html: `<a href="${fixture.url}/confirm-page">Unsubscribe</a>` }),
    );
    expect(result.status).toBe('success');
    expect(result.method).toBe('body-link');
  }, 60000);

  it('returns manual when the page offers a destructive action', async () => {
    const result = await runLadder(
      group({ method: 'http', httpUrls: [`${fixture.url}/destructive`] }),
      context(),
    );
    expect(result.status).toBe('manual');
    expect(result.screenshot).toBeTruthy();
  }, 60000);

  it('returns likely when a click produced no confirmation', async () => {
    const result = await runLadder(
      group({ method: 'http', httpUrls: [`${fixture.url}/no-controls`] }),
      context(),
    );
    expect(result.status).toBe('likely');
  }, 60000);

  it('reuses body links found during the scan instead of re-reading the message', async () => {
    let bodyReads = 0;
    const ctx = {
      ...context(),
      loadBody: async () => {
        bodyReads += 1;
        return {};
      },
    };

    const result = await runLadder(
      group({ method: 'body-link', bodyUrls: [`${fixture.url}/success-get`] }),
      ctx,
    );
    expect(result.status).toBe('success');
    expect(bodyReads).toBe(0);
  }, 60000);

  it('fails cleanly when there is no mechanism at all', async () => {
    const result = await runLadder(group({ method: 'none' }), context());
    expect(result.status).toBe('failed');
    expect(result.message).toMatch(/no unsubscribe mechanism/i);
  }, 60000);
});
