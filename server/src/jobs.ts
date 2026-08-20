import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';

export interface JobEvent {
  type: 'progress' | 'log' | 'result' | 'done' | 'error';
  [key: string]: unknown;
}

export interface Job {
  id: string;
  kind: 'scan' | 'unsubscribe';
  status: 'running' | 'done' | 'error';
  startedAt: string;
  /** Replayed to any client that connects after the job started. */
  events: JobEvent[];
  emitter: EventEmitter;
  result?: unknown;
  error?: string;
}

/** Long-lived enough for the UI to reconnect, short enough not to leak. */
const MAX_RETAINED_JOBS = 20;
const jobs = new Map<string, Job>();

export function createJob(kind: Job['kind']): Job {
  const job: Job = {
    id: randomUUID(),
    kind,
    status: 'running',
    startedAt: new Date().toISOString(),
    events: [],
    emitter: new EventEmitter(),
  };
  job.emitter.setMaxListeners(50);
  jobs.set(job.id, job);

  while (jobs.size > MAX_RETAINED_JOBS) {
    const oldest = jobs.keys().next().value;
    if (oldest === undefined) break;
    jobs.delete(oldest);
  }

  return job;
}

export function getJob(id: string): Job | undefined {
  return jobs.get(id);
}

export function emit(job: Job, event: JobEvent): void {
  job.events.push(event);
  job.emitter.emit('event', event);
}

export function progress(job: Job, done: number, total: number, label: string): void {
  emit(job, { type: 'progress', done, total, label });
}

export function log(job: Job, message: string): void {
  emit(job, { type: 'log', message });
}

export function finish(job: Job, result: unknown): void {
  job.status = 'done';
  job.result = result;
  emit(job, { type: 'done', result });
}

export function fail(job: Job, error: unknown): void {
  job.status = 'error';
  job.error = error instanceof Error ? error.message : String(error);
  emit(job, { type: 'error', error: job.error });
}
