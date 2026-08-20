import { describe, it, expect } from 'vitest';
import { extractUnsubscribeLinks } from '../src/unsubscribe/linkExtract.ts';

const wrap = (body: string) => `<html><body>${body}</body></html>`;

describe('extractUnsubscribeLinks (HTML)', () => {
  it('finds a plain English unsubscribe anchor', () => {
    const html = wrap('<p>Bye</p><a href="https://example.com/unsub/1">Unsubscribe</a>');
    const links = extractUnsubscribeLinks(html);
    expect(links[0]!.url).toBe('https://example.com/unsub/1');
  });

  it('finds the German "Hier abbestellen"', () => {
    const html = wrap('<a href="https://example.com/x/9">Hier abbestellen</a>');
    expect(extractUnsubscribeLinks(html)[0]!.url).toBe('https://example.com/x/9');
  });

  it('finds "Newsletter abmelden"', () => {
    const html = wrap('<a href="https://example.com/n/2">Newsletter abmelden</a>');
    expect(extractUnsubscribeLinks(html)[0]!.url).toBe('https://example.com/n/2');
  });

  it('finds "vom Newsletter abmelden" with surrounding punctuation', () => {
    const html = wrap('<a href="https://example.com/n/3">&raquo; Vom Newsletter abmelden &laquo;</a>');
    expect(extractUnsubscribeLinks(html)[0]!.url).toBe('https://example.com/n/3');
  });

  it('finds a link by href when the anchor wraps an image with no text', () => {
    const html = wrap('<a href="https://example.com/unsubscribe?id=5"><img src="x.png"></a>');
    expect(extractUnsubscribeLinks(html)[0]!.url).toBe('https://example.com/unsubscribe?id=5');
  });

  it('ignores unrelated links', () => {
    const html = wrap('<a href="https://example.com/article">Read more</a>');
    expect(extractUnsubscribeLinks(html)).toEqual([]);
  });

  it('ignores non-http schemes', () => {
    const html = wrap('<a href="mailto:unsub@example.com">Unsubscribe</a>');
    expect(extractUnsubscribeLinks(html)).toEqual([]);
  });

  it('deduplicates repeated URLs', () => {
    const html = wrap(
      '<a href="https://example.com/u">Unsubscribe</a><a href="https://example.com/u">Abbestellen</a>',
    );
    expect(extractUnsubscribeLinks(html)).toHaveLength(1);
  });

  it('ranks an explicit unsubscribe link above a preferences link', () => {
    const html = wrap(
      '<a href="https://example.com/prefs">Manage preferences</a>' +
        '<a href="https://example.com/unsub">Unsubscribe</a>',
    );
    const links = extractUnsubscribeLinks(html);
    expect(links[0]!.url).toBe('https://example.com/unsub');
    expect(links[1]!.url).toBe('https://example.com/prefs');
  });

  it('ranks a matching href above a weak preferences anchor', () => {
    const html = wrap(
      '<a href="https://example.com/settings">E-Mail-Einstellungen</a>' +
        '<a href="https://example.com/unsubscribe/abc"><img src="p.gif"></a>',
    );
    expect(extractUnsubscribeLinks(html)[0]!.url).toBe('https://example.com/unsubscribe/abc');
  });

  it('recognises common ESP unsubscribe paths', () => {
    const html = wrap('<a href="https://x.us2.list-manage.com/unsubscribe?u=1&id=2">Klick</a>');
    expect(extractUnsubscribeLinks(html)).toHaveLength(1);
  });

  it('returns an empty list for empty input', () => {
    expect(extractUnsubscribeLinks('')).toEqual([]);
    expect(extractUnsubscribeLinks(undefined)).toEqual([]);
  });
});

describe('extractUnsubscribeLinks (plain text)', () => {
  it('finds a URL on the same line as the keyword', () => {
    const text = 'Thanks for reading.\nUnsubscribe: https://example.com/u/42\n';
    expect(extractUnsubscribeLinks(undefined, text)[0]!.url).toBe('https://example.com/u/42');
  });

  it('finds a URL on the line after a German keyword', () => {
    const text = 'Newsletter abbestellen:\nhttps://example.com/de/999\n';
    expect(extractUnsubscribeLinks(undefined, text)[0]!.url).toBe('https://example.com/de/999');
  });

  it('ignores URLs far away from any keyword', () => {
    const text = 'Read our blog: https://example.com/blog\n\n\n\n\nSomething else entirely.';
    expect(extractUnsubscribeLinks(undefined, text)).toEqual([]);
  });

  it('strips trailing punctuation from a URL', () => {
    const text = 'To unsubscribe visit https://example.com/u/7.';
    expect(extractUnsubscribeLinks(undefined, text)[0]!.url).toBe('https://example.com/u/7');
  });

  it('prefers HTML candidates when both are supplied', () => {
    const html = wrap('<a href="https://example.com/html-link">Unsubscribe</a>');
    const text = 'Unsubscribe: https://example.com/text-link';
    expect(extractUnsubscribeLinks(html, text)[0]!.url).toBe('https://example.com/html-link');
  });
});
