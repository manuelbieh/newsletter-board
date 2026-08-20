import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startFixtureServer, type FixtureServer } from './fixtures/server.ts';
import { chooseConfirmControl } from '../src/unsubscribe/chooseControl.ts';
import { BrowserRunner } from '../src/unsubscribe/browser.ts';

describe('chooseConfirmControl', () => {
  it('picks an explicit unsubscribe button', () => {
    const choice = chooseConfirmControl(['Home', 'Unsubscribe'], 'newsletter page');
    expect(choice).toEqual({ kind: 'click', index: 1 });
  });

  it('picks the German confirm button', () => {
    const choice = chooseConfirmControl(['Jetzt abmelden'], 'newsletter seite');
    expect(choice).toEqual({ kind: 'click', index: 0 });
  });

  it('prefers a specific unsubscribe label over a generic one', () => {
    const choice = chooseConfirmControl(['Continue', 'Confirm unsubscribe'], 'page');
    expect(choice).toEqual({ kind: 'click', index: 1 });
  });

  it('refuses a generic control on a page containing a destructive action', () => {
    const choice = chooseConfirmControl(['Delete account', 'Confirm'], 'account settings delete account');
    expect(choice.kind).toBe('refuse');
  });

  it('still clicks a specific unsubscribe label on a page with a destructive action', () => {
    const choice = chooseConfirmControl(
      ['Delete account', 'Unsubscribe from newsletter'],
      'account settings delete account',
    );
    expect(choice).toEqual({ kind: 'click', index: 1 });
  });

  it('never selects the destructive control itself', () => {
    const choice = chooseConfirmControl(['Delete account'], 'delete account');
    expect(choice.kind).toBe('none');
  });

  it('returns none when there is nothing to click', () => {
    expect(chooseConfirmControl(['Home', 'About'], 'page').kind).toBe('none');
  });
});

describe('BrowserRunner', () => {
  let fixture: FixtureServer;
  let runner: BrowserRunner;

  beforeAll(async () => {
    fixture = await startFixtureServer();
    runner = new BrowserRunner();
  }, 60000);

  afterAll(async () => {
    await runner.close();
    await fixture.close();
  });

  it('clicks through an English confirmation page', async () => {
    const result = await runner.unsubscribe(`${fixture.url}/confirm-page`);
    expect(result.status).toBe('success');
  }, 60000);

  it('clicks through a German confirmation page', async () => {
    const result = await runner.unsubscribe(`${fixture.url}/german-confirm`);
    expect(result.status).toBe('success');
  }, 60000);

  it('reports success without clicking when the page already confirms', async () => {
    const result = await runner.unsubscribe(`${fixture.url}/success-get`);
    expect(result.status).toBe('success');
    expect(result.detail).toMatch(/already/i);
  }, 60000);

  it('refuses to click a generic button next to a destructive action', async () => {
    const result = await runner.unsubscribe(`${fixture.url}/destructive`);
    expect(result.status).toBe('refused');
  }, 60000);

  it('reports ambiguous when there is no control to click', async () => {
    const result = await runner.unsubscribe(`${fixture.url}/no-controls`);
    expect(result.status).toBe('ambiguous');
  }, 60000);

  it('reports failure for an unreachable page', async () => {
    const result = await runner.unsubscribe('http://127.0.0.1:1/nope');
    expect(result.status).toBe('failed');
  }, 60000);
});
