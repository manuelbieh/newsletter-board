import { ImapFlow, type ListResponse } from 'imapflow';
import { simpleParser } from 'mailparser';
import type { RawMessage } from './types.ts';
import { parseHeaderBlock, describeImapError } from './imapHeaders.ts';

export type MailboxKind = 'inbox' | 'all';

export interface Credentials {
  email: string;
  password: string;
}

/** Only the headers classification needs. Bodies are fetched later, and only if needed. */
const HEADER_FIELDS = ['list-unsubscribe', 'list-unsubscribe-post', 'list-id', 'precedence'];

export async function connect(credentials: Credentials): Promise<ImapFlow> {
  const client = new ImapFlow({
    host: 'imap.gmail.com',
    port: 993,
    secure: true,
    auth: { user: credentials.email, pass: credentials.password },
    logger: false,
    emitLogs: false,
  });

  try {
    await client.connect();
  } catch (error) {
    throw new Error(describeImapError(error));
  }
  return client;
}

/** Open and immediately close a connection, purely to check the credentials work. */
export async function verifyCredentials(credentials: Credentials): Promise<void> {
  const client = await connect(credentials);
  await client.logout().catch(() => {});
}

/**
 * Find the mailbox to scan.
 *
 * All Mail is located by its `\All` special-use flag rather than by name, because on a
 * German account it is called "[Gmail]/Alle Nachrichten".
 */
export async function resolveMailboxPath(client: ImapFlow, kind: MailboxKind): Promise<string> {
  if (kind === 'inbox') return 'INBOX';
  const boxes: ListResponse[] = await client.list();
  const all = boxes.find((box) => box.specialUse === '\\All');
  return all?.path ?? '[Gmail]/All Mail';
}

/**
 * Fetch the most recent `limit` messages, headers only.
 *
 * Sequence numbers are used rather than UIDs because "the last 500" is inherently
 * positional: the newest message is always at the highest sequence number.
 */
export async function fetchRecentHeaders(
  client: ImapFlow,
  mailboxPath: string,
  limit: number,
  onProgress?: (done: number, total: number) => void,
): Promise<RawMessage[]> {
  const lock = await client.getMailboxLock(mailboxPath);
  try {
    const box = client.mailbox;
    if (!box || box.exists === 0) return [];

    const start = Math.max(1, box.exists - limit + 1);
    const total = box.exists - start + 1;
    const messages: RawMessage[] = [];

    for await (const message of client.fetch(
      `${start}:${box.exists}`,
      { uid: true, envelope: true, headers: HEADER_FIELDS },
      { uid: false },
    )) {
      const sender = message.envelope?.from?.[0];
      messages.push({
        seq: message.seq,
        uid: message.uid,
        from: { name: sender?.name ?? '', address: sender?.address ?? '' },
        subject: message.envelope?.subject ?? '(no subject)',
        date: message.envelope?.date ?? new Date(0),
        headers: parseHeaderBlock(message.headers ?? ''),
      });
      onProgress?.(messages.length, total);
    }

    return messages;
  } finally {
    lock.release();
  }
}

/** Fetch and parse one message body — the expensive call the scan works hard to avoid. */
export async function fetchBody(
  client: ImapFlow,
  mailboxPath: string,
  uid: number,
): Promise<{ html?: string; text?: string }> {
  const lock = await client.getMailboxLock(mailboxPath);
  try {
    const message = await client.fetchOne(String(uid), { source: true }, { uid: true });
    if (!message || !message.source) return {};
    const parsed = await simpleParser(message.source);
    return {
      html: typeof parsed.html === 'string' ? parsed.html : undefined,
      text: parsed.text,
    };
  } catch {
    return {};
  } finally {
    lock.release();
  }
}
