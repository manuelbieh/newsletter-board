import { fetchWithTimeout, isFetchableUrl, describeError, type StrategyResult } from './http.ts';

/**
 * RFC 8058 one-click unsubscribe.
 *
 * The cleanest path by far: a single POST, no page to parse, no link in a message body
 * to follow. Only valid when the sender advertised List-Unsubscribe-Post.
 */
export async function oneClickUnsubscribe(url: string): Promise<StrategyResult> {
  if (!isFetchableUrl(url)) {
    return { status: 'failed', detail: 'not an http(s) URL', url };
  }

  try {
    const response = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'List-Unsubscribe=One-Click',
    });

    if (response.ok) {
      return { status: 'success', detail: `one-click POST returned ${response.status}`, url };
    }
    return { status: 'failed', detail: `one-click POST returned ${response.status}`, url };
  } catch (error) {
    return { status: 'failed', detail: describeError(error), url };
  }
}
