# Newsletter Board

Finds every newsletter in your Gmail mailbox and unsubscribes from the ones you pick.

Reads the last N messages over IMAP, groups them by sender, works out how each sender can
be unsubscribed from, and then does it — one-click POST, unsubscribe mail, or a real
browser clicking the confirm button, in that order.

Runs entirely on your machine. Nothing is sent anywhere except to the senders themselves.

## Setup

```sh
pnpm install
```

You need a Google **App Password** — not your account password. App Passwords require
2-Step Verification and are created at <https://myaccount.google.com/apppasswords>.

## Run

```sh
pnpm start          # build the UI and serve everything from http://127.0.0.1:5174
pnpm dev            # Vite dev server on :5173 with the API proxied from :5174
```

Open the page, enter your Gmail address and App Password, and hit **Scan mailbox**.

## How it works

**Scan.** Headers for every message, bodies for almost none. Messages are grouped by
`List-Id` (falling back to the From address with any `+tag` stripped, which merges the
per-recipient addresses bulk senders use) *before* anything is classified. Senders whose
headers already say "newsletter" — `List-Unsubscribe`, `List-Id`, `Precedence: bulk` —
need no body read at all. Only the leftovers get one body fetched, so the expensive part
is bounded by unrecognised senders rather than by message count.

**Unsubscribe.** Four strategies, first success wins:

| | Strategy | When |
|---|---|---|
| 1 | `POST List-Unsubscribe=One-Click` | sender sent `List-Unsubscribe-Post` (RFC 8058) |
| 2 | GET the unsubscribe URL, read the response | an `https` URI is in `List-Unsubscribe` |
| 3 | Send an unsubscribe mail over SMTP | only a `mailto:` URI is offered |
| 4 | Headless Chromium clicks the confirm button | the page needs a click, or only a body link exists |

Body links come last deliberately. Beyond being the least reliable option, fetching a
tracked link out of a message body confirms to the sender that your address is live. The
header-based paths do not.

**Outcomes** are reported per sender, honestly:

- `success` — the endpoint or page confirmed it
- `likely` — a page was submitted but gave no confirmation; a screenshot is saved
- `manual` — refused to guess, here is the link
- `failed` — nothing worked

Results are appended to `data/history.json`, so a later scan shows what you already
handled.

## Safety

- The browser step never clicks a control labelled with a destructive action, and refuses
  to click even a generic **Confirm** button on a page that offers one. Unsubscribe pages
  sometimes sit on the same screen as "delete account".
- Only `http(s)` URLs are ever opened.
- One failure never aborts a batch.

## Credentials

The App Password goes into the macOS login keychain (service `gmail-newsletter`) and is
never written to a file. `data/config.json` holds only your address and scan preferences.

`security(1)` has no way to accept the password on stdin, so it is passed in `argv` via
`execFile` — no shell involved, but visible to `ps` for the few milliseconds the process
lives. The alternative is a secret sitting in a dotfile permanently, which is worse.

To remove it: hit **Disconnect** in the UI, or

```sh
security delete-generic-password -s gmail-newsletter -a you@gmail.com
```

## Tests

```sh
pnpm test        # 106 tests
pnpm typecheck
```

Header parsing, classification, grouping and EN/DE link extraction are unit-tested. The
unsubscribe ladder and the browser clicker run against a local fixture server — the suite
never contacts a real sender.
