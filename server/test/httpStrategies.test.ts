import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startFixtureServer, type FixtureServer } from './fixtures/server.ts';
import { oneClickUnsubscribe } from '../src/unsubscribe/oneClick.ts';
import { httpGetUnsubscribe } from '../src/unsubscribe/httpGet.ts';
import { classifyPage } from '../src/unsubscribe/classify.ts';

let fixture: FixtureServer;

beforeAll(async () => {
  fixture = await startFixtureServer();
});

afterAll(async () => {
  await fixture.close();
});

describe('oneClickUnsubscribe', () => {
  it('POSTs the RFC 8058 payload and reports success', async () => {
    const result = await oneClickUnsubscribe(`${fixture.url}/one-click`);
    expect(result.status).toBe('success');
    expect(fixture.oneClickBodies.at(-1)).toBe('List-Unsubscribe=One-Click');
    expect(fixture.oneClickHeaders.at(-1)?.['content-type']).toBe(
      'application/x-www-form-urlencoded',
    );
  });

  it('reports failure on a server error', async () => {
    const result = await oneClickUnsubscribe(`${fixture.url}/dead`);
    expect(result.status).toBe('failed');
  });

  it('reports failure when the endpoint rejects POST', async () => {
    const result = await oneClickUnsubscribe(`${fixture.url}/success-get`);
    expect(result.status).toBe('failed');
  });

  it('refuses a non-http URI', async () => {
    const result = await oneClickUnsubscribe('ftp://example.com/x');
    expect(result.status).toBe('failed');
    expect(result.detail).toMatch(/http/i);
  });
});

describe('httpGetUnsubscribe', () => {
  it('detects an English confirmation page', async () => {
    const result = await httpGetUnsubscribe(`${fixture.url}/success-get`);
    expect(result.status).toBe('success');
  });

  it('detects a German confirmation page', async () => {
    const result = await httpGetUnsubscribe(`${fixture.url}/german-success`);
    expect(result.status).toBe('success');
  });

  it('flags a page that still needs a click', async () => {
    const result = await httpGetUnsubscribe(`${fixture.url}/confirm-page`);
    expect(result.status).toBe('needs-click');
  });

  it('flags a German confirm page as needing a click', async () => {
    const result = await httpGetUnsubscribe(`${fixture.url}/german-confirm`);
    expect(result.status).toBe('needs-click');
  });

  it('reports an empty 200 as ambiguous rather than success', async () => {
    const result = await httpGetUnsubscribe(`${fixture.url}/empty`);
    expect(result.status).toBe('ambiguous');
  });

  it('reports failure on a server error', async () => {
    const result = await httpGetUnsubscribe(`${fixture.url}/dead`);
    expect(result.status).toBe('failed');
  });
});

describe('classifyPage', () => {
  it('treats a success phrase as success even alongside a form', () => {
    expect(
      classifyPage('<html><body>You have been unsubscribed.<form><button>ok</button></form></body></html>'),
    ).toBe('success');
  });

  it('treats a bare form with a confirm button as needing a click', () => {
    expect(classifyPage('<form><input type="submit" value="Abbestellen"></form>')).toBe(
      'needs-click',
    );
  });

  it('treats a link labelled unsubscribe as needing a click', () => {
    expect(classifyPage('<a href="/go">Unsubscribe</a>')).toBe('needs-click');
  });

  it('treats unrelated content as ambiguous', () => {
    expect(classifyPage('<p>Hello there</p>')).toBe('ambiguous');
  });

  it('treats an empty body as ambiguous', () => {
    expect(classifyPage('')).toBe('ambiguous');
  });
});
