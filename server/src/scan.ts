import type { ImapFlow } from 'imapflow';
import type { NewsletterGroup } from './types.ts';
import type { Credentials, MailboxKind } from './imap.ts';
import { connect, resolveMailboxPath, fetchRecentHeaders, fetchBody } from './imap.ts';
import { groupMessages } from './detect.ts';
import { extractUnsubscribeLinks } from './unsubscribe/linkExtract.ts';
import { type Job, progress, log } from './jobs.ts';

export interface ScanOptions {
  mailbox: MailboxKind;
  limit: number;
  /** Read bodies of senders whose headers were inconclusive. Slower, finds more. */
  deepScan: boolean;
}

export interface ScanResult {
  groups: NewsletterGroup[];
  mailboxPath: string;
  scanned: number;
  totalSenders: number;
}

/**
 * Scan a mailbox and return one row per newsletter.
 *
 * Headers for every message, bodies for almost none: grouping happens first, so the
 * expensive body reads are bounded by the number of unrecognised senders rather than
 * by the number of messages.
 */
export async function runScan(
  credentials: Credentials,
  options: ScanOptions,
  job: Job,
): Promise<ScanResult> {
  let client: ImapFlow | null = null;

  try {
    log(job, 'Connecting to imap.gmail.com…');
    client = await connect(credentials);

    const mailboxPath = await resolveMailboxPath(client, options.mailbox);
    log(job, `Reading the last ${options.limit} messages from ${mailboxPath}…`);

    const messages = await fetchRecentHeaders(client, mailboxPath, options.limit, (done, total) => {
      progress(job, done, total, 'Reading message headers');
    });
    log(job, `Read ${messages.length} messages.`);

    const groups = groupMessages(messages);
    log(job, `Found ${groups.length} distinct senders.`);

    const unknown = groups.filter((group) => group.needsBodyScan);

    if (options.deepScan && unknown.length > 0) {
      log(job, `Checking bodies of ${unknown.length} senders with no unsubscribe header…`);

      for (const [index, group] of unknown.entries()) {
        progress(job, index + 1, unknown.length, `Reading body from ${group.address}`);

        const body = await fetchBody(client, mailboxPath, group.latestUid);
        const links = extractUnsubscribeLinks(body.html, body.text);
        if (links.length > 0) {
          group.bodyUrls = links.slice(0, 3).map((link) => link.url);
          group.method = 'body-link';
          group.isNewsletter = true;
        }
      }
    }

    const newsletters = groups.filter((group) => group.isNewsletter);
    log(job, `${newsletters.length} of ${groups.length} senders look like newsletters.`);

    return {
      groups: newsletters,
      mailboxPath,
      scanned: messages.length,
      totalSenders: groups.length,
    };
  } finally {
    await client?.logout().catch(() => {});
  }
}
