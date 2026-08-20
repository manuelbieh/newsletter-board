/** A single message, reduced to the headers we actually fetch. */
export interface RawMessage {
  seq: number;
  uid: number;
  from: { name: string; address: string };
  subject: string;
  date: Date;
  /** Header names are lowercased; a name may legitimately repeat. */
  headers: Record<string, string[]>;
}

/**
 * How we can unsubscribe from a sender, best option first.
 * `none` means nothing was found — neither headers nor body link.
 */
export type UnsubMethod = 'one-click' | 'http' | 'mailto' | 'body-link' | 'none';

/** Messages from one sender/list, collapsed into a single row in the UI. */
export interface NewsletterGroup {
  key: string;
  name: string;
  address: string;
  listId?: string;
  count: number;
  latestDate: string;
  latestUid: number;
  subjects: string[];
  method: UnsubMethod;
  httpUrls: string[];
  mailtos: string[];
  bodyUrls: string[];
  oneClick: boolean;
  isNewsletter: boolean;
  /** True when headers alone were inconclusive and the body still has to be read. */
  needsBodyScan: boolean;
}

export type UnsubStatus = 'success' | 'likely' | 'manual' | 'failed' | 'skipped';

export interface UnsubResult {
  key: string;
  name: string;
  address: string;
  status: UnsubStatus;
  method: UnsubMethod;
  /** Which ladder steps ran, in order, for transparency in the UI. */
  attempts: { strategy: string; ok: boolean; detail: string }[];
  message: string;
  url?: string;
  screenshot?: string;
  finishedAt: string;
}
