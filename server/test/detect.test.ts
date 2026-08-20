import { describe, it, expect } from 'vitest';
import {
  parseListUnsubscribe,
  normalizeAddress,
  parseListId,
  isBulk,
  groupMessages,
} from '../src/detect.ts';
import type { RawMessage } from '../src/types.ts';

function msg(overrides: Partial<RawMessage> = {}): RawMessage {
  return {
    seq: 1,
    uid: 1,
    from: { name: 'Test Sender', address: 'sender@example.com' },
    subject: 'Hello',
    date: new Date('2026-08-01T10:00:00Z'),
    headers: {},
    ...overrides,
  };
}

describe('parseListUnsubscribe', () => {
  it('returns empty result for undefined', () => {
    expect(parseListUnsubscribe(undefined)).toEqual({ http: [], mailto: [] });
  });

  it('parses a single https URI in angle brackets', () => {
    expect(parseListUnsubscribe('<https://example.com/u/123>')).toEqual({
      http: ['https://example.com/u/123'],
      mailto: [],
    });
  });

  it('parses mailto and https together', () => {
    const raw = '<mailto:unsub@example.com?subject=unsubscribe>, <https://example.com/u/1>';
    expect(parseListUnsubscribe(raw)).toEqual({
      http: ['https://example.com/u/1'],
      mailto: ['mailto:unsub@example.com?subject=unsubscribe'],
    });
  });

  it('tolerates header folding whitespace inside brackets', () => {
    const raw = '<https://example.com/\r\n  u/123>';
    expect(parseListUnsubscribe(raw).http).toEqual(['https://example.com/u/123']);
  });

  it('accepts a bare URI without angle brackets', () => {
    expect(parseListUnsubscribe('https://example.com/unsub').http).toEqual([
      'https://example.com/unsub',
    ]);
  });

  it('ignores non-http, non-mailto schemes', () => {
    expect(parseListUnsubscribe('<ftp://example.com/x>')).toEqual({ http: [], mailto: [] });
  });

  it('keeps plain http but does not confuse it with https', () => {
    expect(parseListUnsubscribe('<http://example.com/u>').http).toEqual(['http://example.com/u']);
  });
});

describe('normalizeAddress', () => {
  it('lowercases', () => {
    expect(normalizeAddress('Sender@Example.COM')).toBe('sender@example.com');
  });

  it('strips +tag VERP suffixes', () => {
    expect(normalizeAddress('newsletter+abc123@example.com')).toBe('newsletter@example.com');
  });

  it('leaves a + in the domain alone', () => {
    expect(normalizeAddress('a@b+c.com')).toBe('a@b+c.com');
  });

  it('handles malformed input without throwing', () => {
    expect(normalizeAddress('not-an-address')).toBe('not-an-address');
  });
});

describe('parseListId', () => {
  it('extracts the bracketed id', () => {
    expect(parseListId('Some List <list.example.com>')).toBe('list.example.com');
  });

  it('accepts a bare id', () => {
    expect(parseListId('list.example.com')).toBe('list.example.com');
  });

  it('lowercases', () => {
    expect(parseListId('<List.Example.COM>')).toBe('list.example.com');
  });
});

describe('isBulk', () => {
  it('detects bulk precedence', () => {
    expect(isBulk({ precedence: ['bulk'] })).toBe(true);
  });

  it('detects list precedence', () => {
    expect(isBulk({ precedence: ['list'] })).toBe(true);
  });

  it('rejects normal mail', () => {
    expect(isBulk({})).toBe(false);
    expect(isBulk({ precedence: ['normal'] })).toBe(false);
  });
});

describe('groupMessages', () => {
  it('groups two messages from the same sender into one entry', () => {
    const groups = groupMessages([
      msg({ uid: 1, subject: 'First' }),
      msg({ uid: 2, subject: 'Second', date: new Date('2026-08-02T10:00:00Z') }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.count).toBe(2);
  });

  it('merges VERP-tagged addresses into one group', () => {
    const groups = groupMessages([
      msg({ uid: 1, from: { name: 'N', address: 'news+aaa@example.com' } }),
      msg({ uid: 2, from: { name: 'N', address: 'news+bbb@example.com' } }),
    ]);
    expect(groups).toHaveLength(1);
  });

  it('merges rotating envelope addresses that share a List-Id', () => {
    const groups = groupMessages([
      msg({ uid: 1, from: { name: 'N', address: 'bounce1@mail.example.com' }, headers: { 'list-id': ['<news.example.com>'] } }),
      msg({ uid: 2, from: { name: 'N', address: 'bounce2@mail.example.com' }, headers: { 'list-id': ['<news.example.com>'] } }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.listId).toBe('news.example.com');
  });

  it('keeps distinct senders separate', () => {
    const groups = groupMessages([
      msg({ uid: 1, from: { name: 'A', address: 'a@example.com' } }),
      msg({ uid: 2, from: { name: 'B', address: 'b@example.com' } }),
    ]);
    expect(groups).toHaveLength(2);
  });

  it('reports the newest message uid and date for the group', () => {
    const groups = groupMessages([
      msg({ uid: 1, date: new Date('2026-08-01T10:00:00Z') }),
      msg({ uid: 9, date: new Date('2026-08-05T10:00:00Z') }),
      msg({ uid: 4, date: new Date('2026-08-03T10:00:00Z') }),
    ]);
    expect(groups[0]!.latestUid).toBe(9);
    expect(groups[0]!.latestDate).toBe(new Date('2026-08-05T10:00:00Z').toISOString());
  });

  it('marks one-click when List-Unsubscribe-Post is present', () => {
    const groups = groupMessages([
      msg({
        headers: {
          'list-unsubscribe': ['<https://example.com/u/1>'],
          'list-unsubscribe-post': ['List-Unsubscribe=One-Click'],
        },
      }),
    ]);
    expect(groups[0]!.method).toBe('one-click');
    expect(groups[0]!.isNewsletter).toBe(true);
  });

  it('marks http when only an https unsubscribe URI is present', () => {
    const groups = groupMessages([
      msg({ headers: { 'list-unsubscribe': ['<https://example.com/u/1>'] } }),
    ]);
    expect(groups[0]!.method).toBe('http');
  });

  it('marks mailto when only a mailto URI is present', () => {
    const groups = groupMessages([
      msg({ headers: { 'list-unsubscribe': ['<mailto:u@example.com>'] } }),
    ]);
    expect(groups[0]!.method).toBe('mailto');
    expect(groups[0]!.mailtos).toEqual(['mailto:u@example.com']);
  });

  it('treats List-Id alone as a newsletter needing a body scan', () => {
    const groups = groupMessages([msg({ headers: { 'list-id': ['<news.example.com>'] } })]);
    expect(groups[0]!.isNewsletter).toBe(true);
    expect(groups[0]!.method).toBe('none');
    expect(groups[0]!.needsBodyScan).toBe(true);
  });

  it('does not classify ordinary mail as a newsletter', () => {
    const groups = groupMessages([msg()]);
    expect(groups[0]!.isNewsletter).toBe(false);
    expect(groups[0]!.needsBodyScan).toBe(true);
  });

  it('sorts groups by message count descending', () => {
    const groups = groupMessages([
      msg({ uid: 1, from: { name: 'A', address: 'a@example.com' } }),
      msg({ uid: 2, from: { name: 'B', address: 'b@example.com' } }),
      msg({ uid: 3, from: { name: 'B', address: 'b@example.com' } }),
    ]);
    expect(groups[0]!.address).toBe('b@example.com');
  });

  it('collects unsubscribe URIs across all messages in the group', () => {
    const groups = groupMessages([
      msg({ uid: 1, headers: { 'list-unsubscribe': ['<https://example.com/u/1>'] } }),
      msg({ uid: 2, headers: { 'list-unsubscribe': ['<mailto:u@example.com>'] } }),
    ]);
    expect(groups[0]!.httpUrls).toContain('https://example.com/u/1');
    expect(groups[0]!.mailtos).toContain('mailto:u@example.com');
    expect(groups[0]!.method).toBe('http');
  });
});
