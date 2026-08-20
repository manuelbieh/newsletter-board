import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { verifyCredentials, type MailboxKind } from './imap.ts';
import { savePassword, deletePassword } from './keychain.ts';
import { readConfig, writeConfig, DATA_DIR } from './config.ts';
import { getCredentials, setCredentials, clearCredentials } from './session.ts';
import { runScan, type ScanResult } from './scan.ts';
import { runUnsubscribe } from './unsubscribeRun.ts';
import { readHistory } from './history.ts';
import { createJob, getJob, finish, fail } from './jobs.ts';
import type { NewsletterGroup } from './types.ts';

const PORT = Number(process.env['PORT'] ?? 5174);
const CLIENT_DIR = path.resolve('dist/client');
const SCREENSHOT_NAME = /^[0-9a-f-]{36}\.png$/;

/** The most recent scan, so unsubscribe requests can refer to it by key. */
let lastScan: { groups: NewsletterGroup[]; mailbox: MailboxKind } | null = null;

const app = Fastify({ logger: false });

app.get('/api/session', async () => {
  const config = await readConfig();
  const credentials = await getCredentials();
  return {
    account: config.account ?? null,
    connected: credentials !== null,
    mailbox: config.mailbox,
    limit: config.limit,
  };
});

app.post<{
  Body: { email?: string; password?: string; mailbox?: MailboxKind; limit?: number };
}>('/api/session', async (request, reply) => {
  const { email, password, mailbox, limit } = request.body ?? {};
  if (!email || !password) {
    return reply.code(400).send({ error: 'Both an email address and an App Password are required.' });
  }

  try {
    await verifyCredentials({ email, password });
  } catch (error) {
    return reply.code(401).send({ error: error instanceof Error ? error.message : String(error) });
  }

  await savePassword(email, password);
  setCredentials({ email, password });

  const config = await readConfig();
  await writeConfig({
    ...config,
    account: email,
    mailbox: mailbox ?? config.mailbox,
    limit: limit ?? config.limit,
  });

  return { account: email, connected: true };
});

app.delete('/api/session', async () => {
  const config = await readConfig();
  if (config.account) await deletePassword(config.account);
  clearCredentials();
  await writeConfig({ ...config, account: undefined });
  lastScan = null;
  return { account: null, connected: false };
});

app.post<{ Body: { mailbox?: MailboxKind; limit?: number; deepScan?: boolean } }>(
  '/api/scan',
  async (request, reply) => {
    const credentials = await getCredentials();
    if (!credentials) return reply.code(401).send({ error: 'Not signed in.' });

    const config = await readConfig();
    const mailbox = request.body?.mailbox ?? config.mailbox;
    const limit = Math.min(Math.max(request.body?.limit ?? config.limit, 1), 2000);
    const deepScan = request.body?.deepScan ?? true;

    await writeConfig({ ...config, mailbox, limit });

    const job = createJob('scan');
    void (async () => {
      try {
        const result: ScanResult = await runScan(credentials, { mailbox, limit, deepScan }, job);
        lastScan = { groups: result.groups, mailbox };
        finish(job, result);
      } catch (error) {
        fail(job, error);
      }
    })();

    return { jobId: job.id };
  },
);

app.post<{ Body: { keys?: string[] } }>('/api/unsubscribe', async (request, reply) => {
  const credentials = await getCredentials();
  if (!credentials) return reply.code(401).send({ error: 'Not signed in.' });
  if (!lastScan) return reply.code(409).send({ error: 'Run a scan first.' });

  const keys = request.body?.keys ?? [];
  const groups = lastScan.groups.filter((group) => keys.includes(group.key));
  if (groups.length === 0) {
    return reply.code(400).send({ error: 'No matching newsletters in the last scan.' });
  }

  const job = createJob('unsubscribe');
  const mailbox = lastScan.mailbox;
  void (async () => {
    try {
      finish(job, await runUnsubscribe(credentials, groups, mailbox, job));
    } catch (error) {
      fail(job, error);
    }
  })();

  return { jobId: job.id };
});

app.get<{ Params: { id: string } }>('/api/jobs/:id', async (request, reply) => {
  const job = getJob(request.params.id);
  if (!job) return reply.code(404).send({ error: 'Unknown job.' });
  return { id: job.id, kind: job.kind, status: job.status, result: job.result, error: job.error };
});

/** Server-sent events: replay what already happened, then stream the rest. */
app.get<{ Params: { id: string } }>('/api/jobs/:id/events', (request, reply) => {
  const job = getJob(request.params.id);
  if (!job) {
    void reply.code(404).send({ error: 'Unknown job.' });
    return;
  }

  reply.hijack();
  reply.raw.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  const send = (event: unknown): void => {
    reply.raw.write(`data: ${JSON.stringify(event)}\n\n`);
  };

  for (const event of job.events) send(event);

  if (job.status !== 'running') {
    reply.raw.end();
    return;
  }

  const onEvent = (event: { type: string }): void => {
    send(event);
    if (event.type === 'done' || event.type === 'error') reply.raw.end();
  };

  job.emitter.on('event', onEvent);
  request.raw.on('close', () => job.emitter.off('event', onEvent));
});

app.get('/api/history', async () => readHistory());

app.get<{ Params: { name: string } }>('/api/screenshots/:name', async (request, reply) => {
  const { name } = request.params;
  if (!SCREENSHOT_NAME.test(name)) return reply.code(400).send({ error: 'Bad screenshot name.' });

  try {
    const file = await readFile(path.join(DATA_DIR, 'screenshots', name));
    return reply.type('image/png').send(file);
  } catch {
    return reply.code(404).send({ error: 'No such screenshot.' });
  }
});

if (existsSync(CLIENT_DIR)) {
  await app.register(fastifyStatic, { root: CLIENT_DIR });
}

await app.listen({ port: PORT, host: '127.0.0.1' });
console.log(`gmail-newsletter server listening on http://127.0.0.1:${PORT}`);
