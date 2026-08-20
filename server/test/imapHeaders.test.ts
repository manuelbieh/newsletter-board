import { describe, it, expect } from 'vitest';
import { parseHeaderBlock, describeImapError } from '../src/imapHeaders.ts';

describe('parseHeaderBlock', () => {
  it('parses a single header', () => {
    expect(parseHeaderBlock('Subject: Hello\r\n')).toEqual({ subject: ['Hello'] });
  });

  it('lowercases header names', () => {
    expect(parseHeaderBlock('LIST-ID: <a.example.com>\r\n')).toEqual({
      'list-id': ['<a.example.com>'],
    });
  });

  it('unfolds a continuation line', () => {
    const raw = 'List-Unsubscribe: <https://example.com/a>,\r\n <mailto:b@example.com>\r\n';
    expect(parseHeaderBlock(raw)['list-unsubscribe']).toEqual([
      '<https://example.com/a>, <mailto:b@example.com>',
    ]);
  });

  it('unfolds a tab-indented continuation', () => {
    const raw = 'Subject: part one\r\n\tpart two\r\n';
    expect(parseHeaderBlock(raw).subject).toEqual(['part one part two']);
  });

  it('collects repeated headers into an array', () => {
    const raw = 'Received: a\r\nReceived: b\r\n';
    expect(parseHeaderBlock(raw).received).toEqual(['a', 'b']);
  });

  it('accepts a Buffer', () => {
    expect(parseHeaderBlock(Buffer.from('Subject: Hi\r\n'))).toEqual({ subject: ['Hi'] });
  });

  it('handles bare LF line endings', () => {
    expect(parseHeaderBlock('Subject: Hi\nFrom: a@b.c\n').from).toEqual(['a@b.c']);
  });

  it('returns an empty object for empty input', () => {
    expect(parseHeaderBlock('')).toEqual({});
  });

  it('ignores malformed lines with no colon', () => {
    expect(parseHeaderBlock('garbage\r\nSubject: Hi\r\n')).toEqual({ subject: ['Hi'] });
  });
});

describe('describeImapError', () => {
  it('explains an authentication failure in terms of App Passwords', () => {
    const message = describeImapError(new Error('Invalid credentials (Failure)'));
    expect(message).toMatch(/app password/i);
    expect(message).toMatch(/2-step|two-factor|2fa/i);
  });

  it('explains an AUTHENTICATIONFAILED response the same way', () => {
    expect(describeImapError(new Error('AUTHENTICATIONFAILED'))).toMatch(/app password/i);
  });

  it('passes other errors through', () => {
    expect(describeImapError(new Error('connection reset'))).toContain('connection reset');
  });
});
