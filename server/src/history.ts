import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR } from './config.ts';
import type { UnsubResult } from './types.ts';

const HISTORY_FILE = path.join(DATA_DIR, 'history.json');

export async function readHistory(): Promise<UnsubResult[]> {
  try {
    const raw = await readFile(HISTORY_FILE, 'utf8');
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as UnsubResult[]) : [];
  } catch {
    return [];
  }
}

/** Append results so a later scan can show what you already dealt with. */
export async function appendHistory(results: UnsubResult[]): Promise<void> {
  if (results.length === 0) return;
  const existing = await readHistory();
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(HISTORY_FILE, `${JSON.stringify([...existing, ...results], null, 2)}\n`, 'utf8');
}
