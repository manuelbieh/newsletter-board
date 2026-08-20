import * as cheerio from 'cheerio';
import {
  STRONG_UNSUB_TEXT,
  WEAK_UNSUB_TEXT,
  UNSUB_HREF_TOKENS,
  normalizeText,
} from './patterns.ts';

export interface LinkCandidate {
  url: string;
  text: string;
  score: number;
}

const SCORE_STRONG_TEXT = 90;
const SCORE_WEAK_TEXT = 25;
const SCORE_HREF_TOKEN = 45;
/** Anchors carry more signal than a URL that merely sits near a keyword. */
const SCORE_HTML_BONUS = 10;
const SCORE_TEXT_PROXIMITY = 85;

const URL_PATTERN = /https?:\/\/[^\s<>"')\]]+/g;

function isHttp(url: string): boolean {
  const lower = url.toLowerCase();
  return lower.startsWith('http://') || lower.startsWith('https://');
}

function hrefScore(url: string): number {
  const lower = url.toLowerCase();
  return UNSUB_HREF_TOKENS.some((token) => lower.includes(token)) ? SCORE_HREF_TOKEN : 0;
}

function textScore(text: string): number {
  const normalized = normalizeText(text);
  if (!normalized) return 0;
  if (STRONG_UNSUB_TEXT.some((phrase) => normalized.includes(phrase))) return SCORE_STRONG_TEXT;
  if (WEAK_UNSUB_TEXT.some((phrase) => normalized.includes(phrase))) return SCORE_WEAK_TEXT;
  return 0;
}

function trimPunctuation(url: string): string {
  return url.replace(/[.,;:!?)\]}>'"]+$/, '');
}

function fromHtml(html: string): LinkCandidate[] {
  const $ = cheerio.load(html);
  const candidates: LinkCandidate[] = [];

  $('a[href]').each((_, element) => {
    const href = ($(element).attr('href') ?? '').trim();
    if (!href || !isHttp(href)) return;
    const text = $(element).text();
    const score = textScore(text) + hrefScore(href);
    if (score <= 0) return;
    candidates.push({ url: href, text: normalizeText(text), score: score + SCORE_HTML_BONUS });
  });

  return candidates;
}

/**
 * Plain-text bodies have no anchors, so proximity stands in for markup: a URL counts
 * only if an unsubscribe keyword appears on its line or on one of the two lines above.
 */
function fromText(text: string): LinkCandidate[] {
  const lines = text.split(/\r?\n/);
  const keywords = [...STRONG_UNSUB_TEXT, ...WEAK_UNSUB_TEXT];
  const candidates: LinkCandidate[] = [];

  lines.forEach((line, index) => {
    const normalized = normalizeText(line);
    if (!keywords.some((keyword) => normalized.includes(keyword))) return;

    for (let offset = 0; offset <= 2 && index + offset < lines.length; offset += 1) {
      const target = lines[index + offset]!;
      for (const match of target.match(URL_PATTERN) ?? []) {
        const url = trimPunctuation(match);
        if (!isHttp(url)) continue;
        candidates.push({
          url,
          text: normalized,
          score: SCORE_TEXT_PROXIMITY + hrefScore(url),
        });
      }
    }
  });

  return candidates;
}

/**
 * Find unsubscribe links in a message body, best candidate first.
 *
 * This is the last resort in the unsubscribe ladder: unlike the List-Unsubscribe
 * header, following a link out of a message body tells the sender the address is live.
 */
export function extractUnsubscribeLinks(
  html: string | undefined,
  text?: string | undefined,
): LinkCandidate[] {
  const candidates = [...(html ? fromHtml(html) : []), ...(text ? fromText(text) : [])];

  const best = new Map<string, LinkCandidate>();
  for (const candidate of candidates) {
    const existing = best.get(candidate.url);
    if (!existing || candidate.score > existing.score) best.set(candidate.url, candidate);
  }

  return [...best.values()].sort((a, b) => b.score - a.score);
}
