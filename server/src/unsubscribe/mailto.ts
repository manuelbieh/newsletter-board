import { describeError, type StrategyResult } from './http.ts';

export interface MailtoParts {
  to: string;
  subject: string;
  body: string;
}

/** Anything that can send mail; nodemailer's transport satisfies this. */
export interface MailSender {
  sendMail(options: { from: string; to: string; subject: string; text: string }): Promise<unknown>;
}

/**
 * Parse a `mailto:` List-Unsubscribe URI.
 *
 * Most senders supply only an address, occasionally with a subject that their system
 * expects verbatim (it often carries the subscriber token), so any subject present is
 * used exactly as given.
 */
export function parseMailto(uri: string): MailtoParts | null {
  if (!uri.toLowerCase().startsWith('mailto:')) return null;

  const withoutScheme = uri.slice('mailto:'.length);
  const [rawTo = '', rawQuery = ''] = withoutScheme.split('?');
  const to = decodeURIComponent(rawTo).trim();
  if (!to) return null;

  const params = new URLSearchParams(rawQuery);
  return {
    to,
    subject: params.get('subject')?.trim() || 'unsubscribe',
    body: params.get('body')?.trim() || 'unsubscribe',
  };
}

/** Send the unsubscribe mail the sender asked for, from the user's own address. */
export async function mailtoUnsubscribe(
  uri: string,
  from: string,
  sender: MailSender,
): Promise<StrategyResult> {
  const parts = parseMailto(uri);
  if (!parts) return { status: 'failed', detail: `could not parse ${uri}`, url: uri };

  try {
    await sender.sendMail({
      from,
      to: parts.to,
      subject: parts.subject,
      text: parts.body,
    });
    return { status: 'success', detail: `unsubscribe mail sent to ${parts.to}`, url: uri };
  } catch (error) {
    return { status: 'failed', detail: describeError(error), url: uri };
  }
}
