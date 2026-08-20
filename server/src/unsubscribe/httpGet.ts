import { fetchWithTimeout, isFetchableUrl, describeError, type StrategyResult } from './http.ts';
import { classifyPage } from './classify.ts';

/**
 * Fetch a List-Unsubscribe URL and work out what the response means.
 *
 * A 200 is not success on its own — many endpoints answer with a page that still wants
 * a confirmation click, which is what escalates to the browser step.
 */
export async function httpGetUnsubscribe(url: string): Promise<StrategyResult> {
  if (!isFetchableUrl(url)) {
    return { status: 'failed', detail: 'not an http(s) URL', url };
  }

  try {
    const response = await fetchWithTimeout(url, { method: 'GET' });
    if (!response.ok) {
      return { status: 'failed', detail: `GET returned ${response.status}`, url };
    }

    const finalUrl = response.url || url;
    const body = await response.text();
    const verdict = classifyPage(body);

    if (verdict === 'success') {
      return { status: 'success', detail: 'page confirmed the unsubscribe', url: finalUrl };
    }
    if (verdict === 'needs-click') {
      return { status: 'needs-click', detail: 'page requires a confirmation click', url: finalUrl };
    }
    return {
      status: 'ambiguous',
      detail: `GET returned ${response.status} with no confirmation text`,
      url: finalUrl,
    };
  } catch (error) {
    return { status: 'failed', detail: describeError(error), url };
  }
}
