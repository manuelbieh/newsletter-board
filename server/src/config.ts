import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import type { MailboxKind } from './imap.ts';

export const DATA_DIR = path.resolve('data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

/** Non-secret preferences only. The App Password lives in the keychain, never here. */
export interface AppConfig {
  account?: string;
  mailbox: MailboxKind;
  limit: number;
}

const DEFAULTS: AppConfig = { mailbox: 'inbox', limit: 500 };

export async function readConfig(): Promise<AppConfig> {
  try {
    const raw = await readFile(CONFIG_FILE, 'utf8');
    return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<AppConfig>) };
  } catch {
    return { ...DEFAULTS };
  }
}

export async function writeConfig(config: AppConfig): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(CONFIG_FILE, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
}
