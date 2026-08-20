/**
 * Parse a raw RFC 5322 header block into lowercased name -> values.
 *
 * imapflow hands back the header block verbatim, so folding (a header continued on the
 * next line with leading whitespace) has to be undone here — List-Unsubscribe is long
 * and gets folded constantly.
 */
export function parseHeaderBlock(raw: string | Buffer): Record<string, string[]> {
  const text = typeof raw === 'string' ? raw : raw.toString('utf8');
  const headers: Record<string, string[]> = {};
  if (!text.trim()) return headers;

  const unfolded: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line) continue;
    if (/^[ \t]/.test(line) && unfolded.length > 0) {
      unfolded[unfolded.length - 1] += ` ${line.trim()}`;
      continue;
    }
    unfolded.push(line);
  }

  for (const line of unfolded) {
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    (headers[name] ??= []).push(value);
  }

  return headers;
}

const AUTH_FAILURE_MARKERS = ['invalid credentials', 'authenticationfailed', 'auth failed'];

/**
 * Gmail answers a bad App Password with a generic "Invalid credentials", which sends
 * people looking for a typo in their normal account password. Say what it actually means.
 */
export function describeImapError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const lower = message.toLowerCase();

  if (AUTH_FAILURE_MARKERS.some((marker) => lower.includes(marker))) {
    return (
      'Gmail rejected the credentials. This tool needs a Google App Password, not your ' +
      'normal account password — and App Passwords only exist once 2-Step Verification ' +
      '(2FA) is switched on. Create one at https://myaccount.google.com/apppasswords and ' +
      'paste the 16-character value here.'
    );
  }

  return message;
}
