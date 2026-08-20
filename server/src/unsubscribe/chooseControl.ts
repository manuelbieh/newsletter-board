import { isConfirmLabel, isDestructiveLabel } from './classify.ts';
import { DESTRUCTIVE_TEXT, normalizeText } from './patterns.ts';

/** Labels that can only mean "unsubscribe" — safe to click even on a busy page. */
const SPECIFIC_UNSUB_TOKENS = [
  'unsubscribe',
  'unsub',
  'opt out',
  'opt-out',
  'abmelden',
  'abmeldung',
  'abbestellen',
  'austragen',
];

export type ControlChoice =
  | { kind: 'click'; index: number }
  | { kind: 'refuse'; reason: string }
  | { kind: 'none' };

function isSpecific(label: string): boolean {
  const text = normalizeText(label);
  return SPECIFIC_UNSUB_TOKENS.some((token) => text.includes(token));
}

/**
 * Decide which control on an unsubscribe page may be clicked.
 *
 * Kept free of Playwright so the safety rules can be tested directly. The rule that
 * matters: a generic button ("Confirm", "Ja") is only clicked on a page with no
 * destructive action anywhere on it. If the page can also delete the account, we insist
 * on a label that unambiguously says unsubscribe, and otherwise hand it back to the user.
 */
export function chooseConfirmControl(labels: string[], pageText: string): ControlChoice {
  const candidates = labels
    .map((label, index) => ({ label, index }))
    .filter(({ label }) => isConfirmLabel(label) && !isDestructiveLabel(label));

  if (candidates.length === 0) return { kind: 'none' };

  const specific = candidates.find(({ label }) => isSpecific(label));
  if (specific) return { kind: 'click', index: specific.index };

  const normalizedPage = normalizeText(pageText);
  const destructive = DESTRUCTIVE_TEXT.find((phrase) => normalizedPage.includes(phrase));
  if (destructive) {
    return {
      kind: 'refuse',
      reason: `page offers a destructive action ("${destructive}") and only a generic confirm button`,
    };
  }

  return { kind: 'click', index: candidates[0]!.index };
}
