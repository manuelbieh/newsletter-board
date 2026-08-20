# Newsletter Board

Finds every newsletter in your Gmail mailbox and unsubscribes from the ones you pick.

![Newsletter Board](docs/screenshot.png)

Reads the last N messages over IMAP, groups them by sender, works out how each sender can
be unsubscribed from, and then does it — a one-click POST, an unsubscribe mail, or a real
browser clicking the confirm button, in that order.

Runs entirely on your machine. Nothing is sent anywhere except to the senders themselves.

## Requirements

- **macOS** — credentials are stored in the login keychain via `security(1)`
- **Node 20+** and **pnpm**
- A Gmail account with **2-Step Verification** enabled, so you can create an App Password

## Setup

```sh
pnpm install
```

You need a Google **App Password** — not your account password. App Passwords only exist
once 2-Step Verification is on, and are created at
<https://myaccount.google.com/apppasswords>.

## Run

```sh
pnpm start          # build the UI and serve everything from http://127.0.0.1:5174
pnpm dev            # Vite dev server on :5173 with the API proxied from :5174
```

Open the page, enter your Gmail address and App Password, and hit **Scan mailbox**.

## How it works

### Scanning

Headers for every message, bodies for almost none.

Messages are grouped by `List-Id` — falling back to the From address with any `+tag`
stripped, which merges the per-recipient addresses bulk senders use — *before* anything is
classified. Senders whose headers already say "newsletter" (`List-Unsubscribe`, `List-Id`,
`Precedence: bulk`) need no body read at all. Only the leftovers get a single body fetched.

The result is that the expensive part scales with the number of unrecognised senders
rather than with the number of messages: typically 50–150 body reads for a 500-message
window instead of 500.

### Unsubscribing

Four strategies, first success wins:

| | Strategy | When |
|---|---|---|
| 1 | `POST List-Unsubscribe=One-Click` | sender sent `List-Unsubscribe-Post` ([RFC 8058](https://www.rfc-editor.org/rfc/rfc8058)) |
| 2 | GET the unsubscribe URL, read the response | an `https` URI is in `List-Unsubscribe` |
| 3 | Send an unsubscribe mail over SMTP | only a `mailto:` URI is offered |
| 4 | Headless Chromium clicks the confirm button | the page needs a click, or only a body link exists |

Body links come last deliberately. Beyond being the least reliable option, fetching a
tracked link out of a message body confirms to the sender that your address is live. The
header-based paths do not.

Confirmation pages are matched in **English and German** — `Unsubscribe`, `Abbestellen`,
`Jetzt abmelden`, `Bestätigen`, and friends.

### Outcomes

Reported per sender, honestly:

| Status | Meaning |
|---|---|
| `success` | the endpoint or page confirmed it |
| `likely` | a page was submitted but gave no confirmation — a screenshot is saved |
| `manual` | refused to guess; the link is surfaced for you |
| `failed` | nothing worked |

Results are appended to `data/history.json`, so a later scan shows what you already
handled.

## Safety

- The browser step **never clicks a control labelled with a destructive action**, and
  refuses to click even a generic *Confirm* button on a page that offers one. Unsubscribe
  pages sometimes sit on the same screen as "delete account".
- Only `http(s)` URLs are ever opened — `javascript:`, `file:` and friends are rejected.
- One failure never aborts a batch; every sender gets its own recorded outcome.
- 30s timeout per attempt, three senders at a time.

## Credentials

The App Password goes into the macOS login keychain (service `gmail-newsletter`) and is
never written to a file. `data/config.json` holds only your address and scan preferences,
and `data/` is git-ignored in full.

One caveat worth stating plainly: `security(1)` has no way to accept a password on stdin —
given `-w` with no value it consumes the *next argument* instead, and its interactive
prompt reads the tty rather than a pipe. So the password is passed in `argv` via
`execFile` (no shell involved), where it is visible to `ps` for the few milliseconds the
process lives. The alternative is a secret sitting in a dotfile permanently, which is
worse.

To remove it — hit **Disconnect** in the UI, or:

```sh
security delete-generic-password -s gmail-newsletter -a you@gmail.com
```

## Tests

```sh
pnpm test        # 106 tests
pnpm typecheck
```

Header parsing, newsletter classification, sender grouping and EN/DE link extraction are
unit-tested. The unsubscribe ladder and the browser clicker run against a local fixture
server, including a page that must *not* be clicked — the suite never contacts a real
sender.

## License

[MIT](LICENSE) © Manuel Bieh
