# Gmail Newsletter Unsubscribe Tool — Design

**Date:** 2026-08-20
**Status:** Approved, implementing

## Purpose

A local web tool that reads the last N messages from a Gmail mailbox, identifies
newsletters, deduplicates them by sender, and unsubscribes from selected ones
automatically in the background.

## Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Mail access | IMAP + Google App Password | Fully UI-configurable, no Google Cloud project, no weekly OAuth re-auth |
| Unsubscribe depth | Layered, fully automatic | Machine-readable paths first, browser automation only as fallback |
| `mailto:` unsubscribes | Sent via SMTP | Same App Password works for SMTP; this is the intended mechanism |
| Credential storage | macOS login Keychain | Never written to a file, per global secrets rule |
| Stack | Fastify + TS server, Vite + React + TS client | Typed across IMAP and unsubscribe layers |

### Credential handling caveat

`security(1)` offers no stdin path for the password — verified: `-w` given without a
value consumes the *next argument* as the password rather than reading stdin, and the
interactive prompt reads from the tty, not a pipe. The password is therefore passed in
`argv` via `execFile` (no shell involved). It is visible to `ps` for the few milliseconds
the `security` process lives. The alternative — a dotfile on disk — is strictly worse and
forbidden by the global rule. The Keychain remains the correct destination.

## Architecture

```
server/src/
  index.ts              Fastify: API routes + serves the built client
  config.ts             non-secret config (last used account, mailbox, limit)
  keychain.ts           App Password read/write/delete via `security`
  imap.ts               connect, fetch headers in bulk, fetch one body on demand
  smtp.ts               nodemailer transport for mailto: unsubscribes
  detect.ts             header parsing, newsletter classification, sender grouping
  jobs.ts               in-memory job registry + SSE event streams
  history.ts            append-only record of unsubscribe results
  unsubscribe/
    ladder.ts           strategy orchestration
    oneClick.ts         RFC 8058 POST
    httpGet.ts          plain GET + outcome classification
    mailto.ts           SMTP send
    browser.ts          Playwright confirm-click with destructive-action guard
    linkExtract.ts      EN/DE unsubscribe link extraction from message bodies
    patterns.ts         shared EN/DE keyword sets
client/src/
  App.tsx, api.ts, components/
```

## Flow

### 1. Session

`POST /api/session {email, password, remember}` validates by opening a real IMAP
connection. On success, the password goes to the Keychain (service `gmail-newsletter`,
account = email) and the email is recorded in `data/config.json` (not a secret).
`GET /api/session` reports whether a saved account exists so the UI can skip the
password field.

### 2. Scan

Fetch the last 500 sequence numbers, requesting only:

```
BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE LIST-UNSUBSCRIBE LIST-UNSUBSCRIBE-POST LIST-ID PRECEDENCE)]
```

Headers only — no bodies. The All Mail mailbox is located by its `\All` special-use flag
rather than by name, so it works on non-English Gmail accounts.

### 3. Group, then classify

Grouping happens **before** classification so body fetches are bounded by unique senders,
not by message count.

- **Group key**: `List-Id` when present, else the normalized From address (lowercased,
  `+tag` stripped). List-Id merges senders that rotate envelope addresses; `+tag`
  stripping merges VERP.
- **Header classification** (free): a group is a newsletter if any message has
  `List-Unsubscribe`, `List-Id`, or `Precedence: bulk|list`.
- **Body fallback** (bounded): only for groups matching none of the above, fetch the body
  of the single newest message and look for an unsubscribe link. Typically 50–150 fetches
  rather than 500.

### 4. Unsubscribe ladder

Per newsletter, first success wins:

| Step | Strategy | Precondition |
|---|---|---|
| a | POST `List-Unsubscribe=One-Click` | `List-Unsubscribe-Post` header present (RFC 8058) |
| b | GET the https URI, classify response text | https URI in `List-Unsubscribe` |
| c | SMTP send to the unsubscribe address | `mailto:` URI |
| d | Playwright: load, find confirm control, click | all above failed, or only a body link exists |

**Outcomes**: `success` · `likely` (clicked, no machine-readable confirmation) ·
`manual` (URL surfaced for the user) · `failed`. Screenshots are written to
`data/screenshots/` for anything not clean. Results append to `data/history.json`.

**Guards**: `http(s)` schemes only — anything else (`javascript:`, `file:`, `ftp:`) is
refused. Plain `http` is allowed rather than blocked, because a number of senders still
publish `http` unsubscribe endpoints and the request carries no credentials; the guard
exists to reject odd schemes, not to defend against a hostile network. 30s timeout per
attempt; concurrency 3; the browser step refuses to click a generic confirm control on any
page that also offers a destructive action (`delete account`, `Konto löschen`, …), and
never clicks the destructive control itself.

**Ordering rationale**: body links are last not only because they are least reliable —
fetching a tracked link in a message body confirms the address is live to the sender.
Header paths do not.

## Error handling

IMAP authentication failure returns a specific message about App Passwords requiring 2FA,
not a generic error. A failure on one newsletter never aborts the batch; each result is
recorded independently.

## Testing

Pure logic is unit-tested: `List-Unsubscribe` parsing (mailto, multiple angle-bracketed
URIs, malformed input), classification rules, sender normalization and grouping, and
EN/DE link extraction against fixture HTML.

The ladder is tested against a local fixture HTTP server exposing a one-click endpoint,
a confirm-page endpoint, and a dead endpoint. Tests never contact real senders.

The Playwright clicker runs against local fixture pages: English button, German button,
already-unsubscribed page, and a page carrying a destructive control that must not be
clicked.

The IMAP layer is a thin adapter, mocked in tests and verified by hand against the real
account.
