import type { RawMessage, NewsletterGroup, UnsubMethod } from './types.ts';

/**
 * Parse a List-Unsubscribe header into its https and mailto URIs.
 *
 * Real-world headers are messier than RFC 2369 suggests: some senders omit the
 * angle brackets entirely, and header folding can drop CRLF + whitespace into the
 * middle of a URI. Both are handled here.
 */
export function parseListUnsubscribe(raw: string | undefined): { http: string[]; mailto: string[] } {
  const http: string[] = [];
  const mailto: string[] = [];
  if (!raw) return { http, mailto };

  const bracketed = [...raw.matchAll(/<([^>]*)>/g)].map((m) => m[1] ?? '');
  const candidates = bracketed.length > 0 ? bracketed : [raw];

  for (const candidate of candidates) {
    const uri = candidate.replace(/\s+/g, '');
    const lower = uri.toLowerCase();
    if (lower.startsWith('https://') || lower.startsWith('http://')) {
      if (!http.includes(uri)) http.push(uri);
    } else if (lower.startsWith('mailto:')) {
      if (!mailto.includes(uri)) mailto.push(uri);
    }
  }
  return { http, mailto };
}

/**
 * Lowercase an address and drop any `+tag` suffix.
 *
 * Bulk senders use VERP (`news+7f3a91@example.com`) to track individual recipients,
 * which would otherwise scatter one newsletter across dozens of groups.
 */
export function normalizeAddress(addr: string): string {
  const trimmed = (addr ?? '').trim().toLowerCase();
  const at = trimmed.lastIndexOf('@');
  if (at < 0) return trimmed;
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  const plus = local.indexOf('+');
  return `${plus >= 0 ? local.slice(0, plus) : local}@${domain}`;
}

/** Extract the id from a List-Id header, which may or may not carry a display phrase. */
export function parseListId(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const match = raw.match(/<([^>]+)>/);
  const id = (match ? match[1]! : raw).replace(/\s+/g, ' ').trim().toLowerCase();
  return id || undefined;
}

/** True when Precedence marks the message as bulk or list traffic. */
export function isBulk(headers: Record<string, string[]>): boolean {
  const value = headers['precedence']?.[0]?.trim().toLowerCase();
  return value === 'bulk' || value === 'list';
}

function pickMethod(group: {
  oneClick: boolean;
  httpUrls: string[];
  mailtos: string[];
}): UnsubMethod {
  if (group.httpUrls.length > 0) return group.oneClick ? 'one-click' : 'http';
  if (group.mailtos.length > 0) return 'mailto';
  return 'none';
}

/**
 * Collapse messages into one group per sender or mailing list.
 *
 * Grouping runs before classification on purpose: everything downstream that costs
 * a network round trip (body fetches, unsubscribe attempts) is then bounded by the
 * number of distinct senders rather than the number of messages.
 */
export function groupMessages(messages: RawMessage[]): NewsletterGroup[] {
  const groups = new Map<string, NewsletterGroup>();
  const latestSeen = new Map<string, number>();

  for (const message of messages) {
    const listId = parseListId(message.headers['list-id']?.[0]);
    const address = normalizeAddress(message.from.address);
    const key = listId ? `list:${listId}` : `addr:${address}`;

    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        name: message.from.name || address,
        address,
        listId,
        count: 0,
        latestDate: message.date.toISOString(),
        latestUid: message.uid,
        subjects: [],
        method: 'none',
        httpUrls: [],
        mailtos: [],
        bodyUrls: [],
        oneClick: false,
        isNewsletter: false,
        needsBodyScan: true,
      };
      groups.set(key, group);
      latestSeen.set(key, -Infinity);
    }

    group.count += 1;

    const stamp = message.date.getTime();
    if (stamp > (latestSeen.get(key) ?? -Infinity)) {
      latestSeen.set(key, stamp);
      group.latestUid = message.uid;
      group.latestDate = message.date.toISOString();
      group.name = message.from.name || address;
      group.subjects.unshift(message.subject);
    } else if (group.subjects.length < 5) {
      group.subjects.push(message.subject);
    }
    group.subjects = group.subjects.slice(0, 5);

    for (const rawHeader of message.headers['list-unsubscribe'] ?? []) {
      const { http, mailto } = parseListUnsubscribe(rawHeader);
      for (const url of http) if (!group.httpUrls.includes(url)) group.httpUrls.push(url);
      for (const url of mailto) if (!group.mailtos.includes(url)) group.mailtos.push(url);
    }

    const post = message.headers['list-unsubscribe-post']?.[0]?.toLowerCase() ?? '';
    if (post.includes('one-click')) group.oneClick = true;

    if (listId || isBulk(message.headers)) group.isNewsletter = true;
  }

  const result = [...groups.values()];
  for (const group of result) {
    group.method = pickMethod(group);
    if (group.method !== 'none') group.isNewsletter = true;
    group.needsBodyScan = group.method === 'none';
  }

  return result.sort(
    (a, b) => b.count - a.count || Date.parse(b.latestDate) - Date.parse(a.latestDate),
  );
}
