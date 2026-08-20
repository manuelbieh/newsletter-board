/**
 * Keyword sets shared by link extraction, response classification and the browser
 * clicker. English and German, since those are the two languages the inbox uses.
 * All matching is done against lowercased, whitespace-collapsed text.
 */

/** Anchor text that means "this link unsubscribes you". */
export const STRONG_UNSUB_TEXT = [
  'unsubscribe',
  'un-subscribe',
  'opt out',
  'opt-out',
  'remove me',
  'cancel subscription',
  'cancel my subscription',
  'stop these emails',
  'stop receiving',
  'no longer wish to receive',
  'abbestellen',
  'abmelden',
  'austragen',
  'abmeldung',
  'newsletter kuendigen',
  'newsletter kündigen',
  'abo beenden',
  'keine e-mails mehr',
  'keine emails mehr',
  'keine mails mehr',
];

/** Anchor text that probably leads to a preference centre rather than a direct opt-out. */
export const WEAK_UNSUB_TEXT = [
  'manage preferences',
  'email preferences',
  'e-mail preferences',
  'manage subscription',
  'manage your subscription',
  'notification settings',
  'subscription settings',
  'einstellungen',
  'praeferenzen',
  'präferenzen',
  'newsletter verwalten',
  'abo verwalten',
];

/** Substrings in an href that mark it as an unsubscribe endpoint. */
export const UNSUB_HREF_TOKENS = [
  'unsubscribe',
  'unsub',
  'optout',
  'opt-out',
  'opt_out',
  'abmelden',
  'abbestellen',
  'austragen',
  'list-manage',
  'remove-subscriber',
  'removesubscriber',
  'cancel-subscription',
  '/u/',
];

/** Page text meaning the unsubscribe already went through. */
export const SUCCESS_TEXT = [
  'you have been unsubscribed',
  'you are unsubscribed',
  "you're unsubscribed",
  'successfully unsubscribed',
  'unsubscribe successful',
  'unsubscribed successfully',
  'you have been removed',
  'successfully removed',
  'removed from the list',
  'removed from our list',
  'no longer receive',
  'no longer subscribed',
  'subscription cancelled',
  'subscription canceled',
  'opt-out successful',
  'erfolgreich abgemeldet',
  'erfolgreich ausgetragen',
  'erfolgreich abbestellt',
  'abmeldung erfolgreich',
  'abmeldung bestaetigt',
  'abmeldung bestätigt',
  'sie wurden abgemeldet',
  'du wurdest abgemeldet',
  'wurden ausgetragen',
  'wurden erfolgreich',
  'abgemeldet',
  'ausgetragen',
  'abbestellt',
];

/** Labels on the button that finalises an unsubscribe. */
export const CONFIRM_CONTROL_TEXT = [
  'unsubscribe',
  'confirm unsubscribe',
  'confirm',
  'yes, unsubscribe',
  'yes',
  'submit',
  'continue',
  'proceed',
  'abbestellen',
  'abmelden',
  'jetzt abmelden',
  'jetzt abbestellen',
  'bestaetigen',
  'bestätigen',
  'ja',
  'absenden',
  'austragen',
  'weiter',
];

/**
 * Controls the browser must never click. Unsubscribe pages sometimes sit on the same
 * account screen as destructive actions, and a mis-click there is unrecoverable.
 */
export const DESTRUCTIVE_TEXT = [
  'delete account',
  'delete my account',
  'delete profile',
  'delete all',
  'close account',
  'deactivate account',
  'deactivate my account',
  'remove account',
  'konto loeschen',
  'konto löschen',
  'account loeschen',
  'account löschen',
  'profil loeschen',
  'profil löschen',
  'konto schliessen',
  'konto schließen',
  'konto deaktivieren',
  'alles loeschen',
  'alles löschen',
];

/** Lowercase and collapse whitespace so keyword matching is predictable. */
export function normalizeText(input: string): string {
  return input.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function matchesAny(haystack: string, needles: string[]): boolean {
  const text = normalizeText(haystack);
  return needles.some((needle) => text.includes(needle));
}
