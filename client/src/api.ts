import type { NewsletterGroup, UnsubResult } from '../../server/src/types.ts';

export type MailboxKind = 'inbox' | 'all';

export interface SessionInfo {
  account: string | null;
  connected: boolean;
  mailbox: MailboxKind;
  limit: number;
}

export interface ScanResult {
  groups: NewsletterGroup[];
  mailboxPath: string;
  scanned: number;
  totalSenders: number;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      payload && typeof payload === 'object' && 'error' in payload
        ? String((payload as { error: unknown }).error)
        : `Request failed (${response.status})`;
    throw new Error(message);
  }
  return payload as T;
}

export const getSession = (): Promise<SessionInfo> => request('/api/session');

export const login = (body: {
  email: string;
  password: string;
  mailbox: MailboxKind;
  limit: number;
}): Promise<SessionInfo> =>
  request('/api/session', { method: 'POST', body: JSON.stringify(body) });

export const logout = (): Promise<SessionInfo> => request('/api/session', { method: 'DELETE' });

export const startScan = (body: {
  mailbox: MailboxKind;
  limit: number;
  deepScan: boolean;
}): Promise<{ jobId: string }> =>
  request('/api/scan', { method: 'POST', body: JSON.stringify(body) });

export const startUnsubscribe = (keys: string[]): Promise<{ jobId: string }> =>
  request('/api/unsubscribe', { method: 'POST', body: JSON.stringify({ keys }) });

export const getHistory = (): Promise<UnsubResult[]> => request('/api/history');

export interface JobHandlers {
  onProgress?: (done: number, total: number, label: string) => void;
  onLog?: (message: string) => void;
  onResult?: (result: UnsubResult) => void;
  onDone?: (result: unknown) => void;
  onError?: (error: string) => void;
}

/** Subscribe to a job's SSE stream. Returns an unsubscribe function. */
export function subscribeJob(jobId: string, handlers: JobHandlers): () => void {
  const source = new EventSource(`/api/jobs/${jobId}/events`);
  let settled = false;

  source.onmessage = (event: MessageEvent<string>) => {
    const payload = JSON.parse(event.data) as Record<string, unknown>;
    switch (payload['type']) {
      case 'progress':
        handlers.onProgress?.(
          Number(payload['done']),
          Number(payload['total']),
          String(payload['label']),
        );
        break;
      case 'log':
        handlers.onLog?.(String(payload['message']));
        break;
      case 'result':
        handlers.onResult?.(payload['result'] as UnsubResult);
        break;
      case 'done':
        settled = true;
        source.close();
        handlers.onDone?.(payload['result']);
        break;
      case 'error':
        settled = true;
        source.close();
        handlers.onError?.(String(payload['error']));
        break;
    }
  };

  source.onerror = () => {
    if (settled) return;
    settled = true;
    source.close();
    handlers.onError?.('Lost the connection to the job stream.');
  };

  return () => {
    settled = true;
    source.close();
  };
}
