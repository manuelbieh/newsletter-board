import { describe, it, expect } from 'vitest';
import { parseMailto, mailtoUnsubscribe, type MailSender } from '../src/unsubscribe/mailto.ts';

describe('parseMailto', () => {
  it('parses a bare address and defaults the subject', () => {
    expect(parseMailto('mailto:unsub@example.com')).toEqual({
      to: 'unsub@example.com',
      subject: 'unsubscribe',
      body: 'unsubscribe',
    });
  });

  it('honours an explicit subject', () => {
    expect(parseMailto('mailto:u@example.com?subject=Unsubscribe%20me')?.subject).toBe(
      'Unsubscribe me',
    );
  });

  it('honours an explicit body', () => {
    expect(parseMailto('mailto:u@example.com?subject=x&body=please%20remove')?.body).toBe(
      'please remove',
    );
  });

  it('keeps multiple recipients', () => {
    expect(parseMailto('mailto:a@example.com,b@example.com')?.to).toBe(
      'a@example.com,b@example.com',
    );
  });

  it('decodes a plus-encoded subject', () => {
    expect(parseMailto('mailto:u@example.com?subject=remove+me')?.subject).toBe('remove me');
  });

  it('rejects a non-mailto URI', () => {
    expect(parseMailto('https://example.com/u')).toBeNull();
  });

  it('rejects a mailto with no recipient', () => {
    expect(parseMailto('mailto:?subject=x')).toBeNull();
  });
});

describe('mailtoUnsubscribe', () => {
  const sender = (impl: MailSender['sendMail']): MailSender => ({ sendMail: impl });

  it('sends the unsubscribe mail and reports success', async () => {
    const sent: unknown[] = [];
    const result = await mailtoUnsubscribe(
      'mailto:unsub@example.com?subject=stop',
      'me@gmail.com',
      sender(async (options) => {
        sent.push(options);
        return {};
      }),
    );
    expect(result.status).toBe('success');
    expect(sent).toEqual([
      { from: 'me@gmail.com', to: 'unsub@example.com', subject: 'stop', text: 'unsubscribe' },
    ]);
  });

  it('reports failure when sending throws', async () => {
    const result = await mailtoUnsubscribe(
      'mailto:unsub@example.com',
      'me@gmail.com',
      sender(async () => {
        throw new Error('smtp refused');
      }),
    );
    expect(result.status).toBe('failed');
    expect(result.detail).toContain('smtp refused');
  });

  it('reports failure for an unparseable URI', async () => {
    const result = await mailtoUnsubscribe(
      'https://example.com',
      'me@gmail.com',
      sender(async () => ({})),
    );
    expect(result.status).toBe('failed');
  });
});
