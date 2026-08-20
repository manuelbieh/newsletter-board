import type { NewsletterGroup, UnsubResult } from './types.ts';
import type { Credentials, MailboxKind } from './imap.ts';
import { connect, resolveMailboxPath, fetchBody } from './imap.ts';
import { createMailSender } from './smtp.ts';
import { BrowserRunner } from './unsubscribe/browser.ts';
import { runLadder } from './unsubscribe/ladder.ts';
import { appendHistory } from './history.ts';
import { mapPool } from './pool.ts';
import { type Job, progress, log, emit } from './jobs.ts';

/** Polite towards the senders, and keeps a batch of browser contexts manageable. */
const CONCURRENCY = 3;

/**
 * Unsubscribe from every selected newsletter, reporting each result as it lands.
 *
 * One failure never stops the batch — every sender gets its own recorded outcome.
 */
export async function runUnsubscribe(
  credentials: Credentials,
  groups: NewsletterGroup[],
  mailbox: MailboxKind,
  job: Job,
): Promise<UnsubResult[]> {
  const browser = new BrowserRunner();
  const client = await connect(credentials);
  const mailboxPath = await resolveMailboxPath(client, mailbox);
  const sender = createMailSender(credentials);

  let completed = 0;

  try {
    log(job, `Unsubscribing from ${groups.length} newsletter(s)…`);

    const results = await mapPool(groups, CONCURRENCY, async (group) => {
      const result = await runLadder(group, {
        from: credentials.email,
        sender,
        browser,
        loadBody: () => fetchBody(client, mailboxPath, group.latestUid),
      }).catch(
        (error: unknown): UnsubResult => ({
          key: group.key,
          name: group.name,
          address: group.address,
          status: 'failed',
          method: group.method,
          attempts: [],
          message: error instanceof Error ? error.message : String(error),
          finishedAt: new Date().toISOString(),
        }),
      );

      completed += 1;
      progress(job, completed, groups.length, `${result.status}: ${result.name}`);
      emit(job, { type: 'result', result });
      return result;
    });

    await appendHistory(results);
    return results;
  } finally {
    await browser.close().catch(() => {});
    await client.logout().catch(() => {});
  }
}
