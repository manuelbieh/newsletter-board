import type { Credentials } from './imap.ts';
import { readConfig } from './config.ts';
import { readPassword } from './keychain.ts';

/**
 * The App Password is held in memory for the life of the process and otherwise only in
 * the keychain. Nothing writes it to disk.
 */
let current: Credentials | null = null;

export function setCredentials(credentials: Credentials): void {
  current = credentials;
}

export function clearCredentials(): void {
  current = null;
}

/** Fall back to the keychain so a restart does not force the password to be retyped. */
export async function getCredentials(): Promise<Credentials | null> {
  if (current) return current;

  const config = await readConfig();
  if (!config.account) return null;

  const password = await readPassword(config.account);
  if (!password) return null;

  current = { email: config.account, password };
  return current;
}
