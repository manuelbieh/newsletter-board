import type { NewsletterGroup, UnsubResult, UnsubStatus, UnsubMethod } from '../types.ts';
import { oneClickUnsubscribe } from './oneClick.ts';
import { httpGetUnsubscribe } from './httpGet.ts';
import { mailtoUnsubscribe, type MailSender } from './mailto.ts';
import { extractUnsubscribeLinks } from './linkExtract.ts';
import type { BrowserRunner } from './browser.ts';
import type { StrategyResult } from './http.ts';

/** Following more than a handful of body links stops being an unsubscribe and starts being a crawl. */
const MAX_BODY_LINKS = 3;

export interface LadderContext {
  /** The user's own address — mailto: unsubscribes are sent from it. */
  from: string;
  sender: MailSender;
  browser: BrowserRunner;
  loadBody: (group: NewsletterGroup) => Promise<{ html?: string; text?: string }>;
}

interface LadderState {
  attempts: UnsubResult['attempts'];
  method: UnsubMethod;
  lastUrl?: string;
  screenshot?: string;
  sawLikely: boolean;
  sawRefused: boolean;
}

function record(state: LadderState, strategy: string, result: StrategyResult): void {
  state.attempts.push({ strategy, ok: result.status === 'success', detail: result.detail });
  if (result.url) state.lastUrl = result.url;
}

/**
 * Try to unsubscribe from one sender, stopping at the first strategy that works.
 *
 * The order is deliberate: machine-readable paths first, body links last. Beyond being
 * the least reliable, following a tracked link out of a message body tells the sender
 * the address is live — the header-based paths do not.
 */
export async function runLadder(
  group: NewsletterGroup,
  context: LadderContext,
): Promise<UnsubResult> {
  const state: LadderState = {
    attempts: [],
    method: group.method,
    sawLikely: false,
    sawRefused: false,
  };

  const finish = (status: UnsubStatus, message: string): UnsubResult => ({
    key: group.key,
    name: group.name,
    address: group.address,
    status,
    method: state.method,
    attempts: state.attempts,
    message,
    url: state.lastUrl,
    screenshot: state.screenshot,
    finishedAt: new Date().toISOString(),
  });

  /** Escalate a page that needs a human-style click to the browser. */
  const clickThrough = async (url: string): Promise<UnsubResult | null> => {
    const result = await context.browser.unsubscribe(url);
    record(state, 'browser', result);
    if (result.screenshot) state.screenshot = result.screenshot;

    if (result.status === 'success') return finish('success', result.detail);
    if (result.status === 'refused') state.sawRefused = true;
    if (result.status === 'ambiguous') state.sawLikely = true;
    return null;
  };

  // (a) RFC 8058 one-click.
  if (group.oneClick) {
    for (const url of group.httpUrls) {
      const result = await oneClickUnsubscribe(url);
      record(state, 'one-click', result);
      if (result.status === 'success') return finish('success', result.detail);
    }
  }

  // (b) Plain GET of the List-Unsubscribe URL, escalating to the browser if it asks for a click.
  for (const url of group.httpUrls) {
    const result = await httpGetUnsubscribe(url);
    record(state, 'http-get', result);
    if (result.status === 'success') return finish('success', result.detail);

    if (result.status === 'needs-click' || result.status === 'ambiguous') {
      const done = await clickThrough(result.url ?? url);
      if (done) return done;
    }
  }

  // (c) mailto: — send the unsubscribe mail the sender asked for.
  for (const uri of group.mailtos) {
    const result = await mailtoUnsubscribe(uri, context.from, context.sender);
    record(state, 'mailto', result);
    if (result.status === 'success') {
      state.method = 'mailto';
      return finish('success', result.detail);
    }
  }

  // (d) Last resort: dig an unsubscribe link out of the message body. The scan may have
  // already extracted them, in which case there is no reason to re-read the message.
  const candidates =
    group.bodyUrls.length > 0
      ? group.bodyUrls.slice(0, MAX_BODY_LINKS)
      : await (async () => {
          const body = await context.loadBody(group);
          return extractUnsubscribeLinks(body.html, body.text)
            .slice(0, MAX_BODY_LINKS)
            .map((link) => link.url);
        })();

  if (candidates.length > 0) state.method = 'body-link';

  for (const candidate of candidates) {
    const result = await httpGetUnsubscribe(candidate);
    record(state, 'body-link-get', result);
    if (result.status === 'success') return finish('success', result.detail);

    const done = await clickThrough(result.url ?? candidate);
    if (done) return done;
  }

  if (state.sawLikely) {
    return finish(
      'likely',
      'An unsubscribe page was submitted but gave no confirmation. Check the screenshot.',
    );
  }
  if (state.sawRefused) {
    return finish(
      'manual',
      'Stopped short of clicking: the page also offers a destructive action. Finish it yourself.',
    );
  }
  if (state.lastUrl) {
    return finish('manual', 'Automatic unsubscribe did not work. The link is here for you.');
  }
  return finish('failed', 'No unsubscribe mechanism found for this sender.');
}
