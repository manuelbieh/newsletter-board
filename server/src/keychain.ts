import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const SERVICE = 'gmail-newsletter';

/**
 * App Password storage in the macOS login keychain.
 *
 * `security(1)` has no way to read the password from stdin — given `-w` with no value it
 * consumes the next argument instead, and its interactive prompt reads the tty rather
 * than a pipe. So the password is passed in argv (via execFile, so no shell is involved),
 * where it is visible to `ps` for the few milliseconds the process lives. The alternative
 * is a secret sitting in a dotfile permanently, which is strictly worse.
 */
export async function savePassword(account: string, password: string): Promise<void> {
  await run('security', ['add-generic-password', '-U', '-s', SERVICE, '-a', account, '-w', password]);
}

export async function readPassword(account: string): Promise<string | null> {
  try {
    const { stdout } = await run('security', ['find-generic-password', '-s', SERVICE, '-a', account, '-w']);
    return stdout.replace(/\n$/, '');
  } catch {
    return null;
  }
}

export async function deletePassword(account: string): Promise<void> {
  await run('security', ['delete-generic-password', '-s', SERVICE, '-a', account]).catch(() => {});
}
