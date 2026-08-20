import * as cheerio from 'cheerio';
import { SUCCESS_TEXT, CONFIRM_CONTROL_TEXT, DESTRUCTIVE_TEXT, normalizeText } from './patterns.ts';

export type PageVerdict = 'success' | 'needs-click' | 'ambiguous';

/**
 * Short confirm labels ("ja", "yes") only count as an exact match — as substrings they
 * would fire on any page containing "Januar" or "yesterday".
 */
const LONG_PHRASE_MIN = 8;
const LONG_CONFIRM_PHRASES = CONFIRM_CONTROL_TEXT.filter((t) => t.length >= LONG_PHRASE_MIN);

export function isConfirmLabel(label: string): boolean {
  const text = normalizeText(label);
  if (!text) return false;
  if (CONFIRM_CONTROL_TEXT.includes(text)) return true;
  return LONG_CONFIRM_PHRASES.some((phrase) => text.includes(phrase));
}

export function isDestructiveLabel(label: string): boolean {
  const text = normalizeText(label);
  return DESTRUCTIVE_TEXT.some((phrase) => text.includes(phrase));
}

export function hasSuccessText(text: string): boolean {
  const normalized = normalizeText(text);
  return SUCCESS_TEXT.some((phrase) => normalized.includes(phrase));
}

/**
 * Decide what an unsubscribe endpoint's response actually means.
 *
 * Success text wins over a visible form: plenty of pages confirm the opt-out and then
 * offer an unrelated form ("tell us why you left").
 */
export function classifyPage(html: string): PageVerdict {
  if (!html || !html.trim()) return 'ambiguous';

  const $ = cheerio.load(html);
  if (hasSuccessText($('body').text() || $.root().text())) return 'success';

  let needsClick = false;
  $('button, input[type=submit], input[type=button], a').each((_, element) => {
    if (needsClick) return;
    const node = $(element);
    const label = node.text() || node.attr('value') || node.attr('aria-label') || '';
    if (isConfirmLabel(label)) needsClick = true;
  });

  return needsClick ? 'needs-click' : 'ambiguous';
}
