export const REQUEST_TIMEOUT_MS = 30_000;

/** A plain desktop UA: some senders serve a stripped page to unknown clients. */
export const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';

export type StrategyStatus = 'success' | 'needs-click' | 'ambiguous' | 'failed' | 'refused';

export interface StrategyResult {
  status: StrategyStatus;
  detail: string;
  url?: string;
}

/**
 * Only http(s) is ever fetched. URLs come from the user's own mail, so this guards
 * against odd schemes (javascript:, file:, ftp:) rather than against a hostile network.
 */
export function isFetchableUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export async function fetchWithTimeout(url: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, {
    redirect: 'follow',
    ...init,
    headers: { 'user-agent': USER_AGENT, ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}

export function describeError(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === 'TimeoutError') return `timed out after ${REQUEST_TIMEOUT_MS / 1000}s`;
    return error.message;
  }
  return String(error);
}
