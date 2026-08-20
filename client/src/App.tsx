import { useCallback, useEffect, useMemo, useState } from 'react';
import type { NewsletterGroup, UnsubResult } from '../../server/src/types.ts';
import {
  getSession,
  getHistory,
  login,
  logout,
  startScan,
  startUnsubscribe,
  subscribeJob,
  type MailboxKind,
  type ScanResult,
  type SessionInfo,
} from './api.ts';
import { SignIn } from './components/SignIn.tsx';
import { Board } from './components/Board.tsx';
import { Console } from './components/Console.tsx';
import { ConfirmDialog } from './components/ConfirmDialog.tsx';

type JobKind = 'scan' | 'unsubscribe';

interface JobState {
  kind: JobKind;
  logs: string[];
  progress: { done: number; total: number; label: string } | null;
}

const numberFormat = new Intl.NumberFormat('de-DE');

export function App() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [mailbox, setMailbox] = useState<MailboxKind>('inbox');
  const [limit, setLimit] = useState(500);
  const [deepScan, setDeepScan] = useState(true);

  const [scan, setScan] = useState<ScanResult | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [results, setResults] = useState<Map<string, UnsubResult>>(new Map());
  const [history, setHistory] = useState<Set<string>>(new Set());
  const [job, setJob] = useState<JobState | null>(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const info = await getSession();
        setSession(info);
        setMailbox(info.mailbox);
        setLimit(info.limit);

        const past = await getHistory();
        setHistory(
          new Set(
            past
              .filter((entry) => entry.status === 'success' || entry.status === 'likely')
              .map((entry) => entry.key),
          ),
        );
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    })();
  }, []);

  const appendLog = useCallback((message: string) => {
    setJob((current) => (current ? { ...current, logs: [...current.logs, message] } : current));
  }, []);

  const handleLogin = async (values: {
    email: string;
    password: string;
    mailbox: MailboxKind;
    limit: number;
  }) => {
    setBusy(true);
    setError(null);
    try {
      setSession(await login(values));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    try {
      setSession(await logout());
      setScan(null);
      setSelected(new Set());
      setResults(new Map());
    } finally {
      setBusy(false);
    }
  };

  const handleScan = async () => {
    setBusy(true);
    setError(null);
    setScan(null);
    setSelected(new Set());
    setResults(new Map());
    setJob({ kind: 'scan', logs: [], progress: null });

    try {
      const { jobId } = await startScan({ mailbox, limit, deepScan });
      subscribeJob(jobId, {
        onLog: appendLog,
        onProgress: (done, total, label) =>
          setJob((current) => (current ? { ...current, progress: { done, total, label } } : current)),
        onDone: (result) => {
          setScan(result as ScanResult);
          setJob(null);
          setBusy(false);
        },
        onError: (message) => {
          setError(message);
          setJob(null);
          setBusy(false);
        },
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setJob(null);
      setBusy(false);
    }
  };

  const handleUnsubscribe = async () => {
    setConfirming(false);
    setBusy(true);
    setError(null);
    setJob({ kind: 'unsubscribe', logs: [], progress: null });

    try {
      const { jobId } = await startUnsubscribe([...selected]);
      subscribeJob(jobId, {
        onLog: appendLog,
        onProgress: (done, total, label) =>
          setJob((current) => (current ? { ...current, progress: { done, total, label } } : current)),
        onResult: (result) => {
          setResults((current) => new Map(current).set(result.key, result));
          if (result.status === 'success' || result.status === 'likely') {
            setHistory((current) => new Set(current).add(result.key));
          }
        },
        onDone: () => {
          setSelected(new Set());
          setJob(null);
          setBusy(false);
        },
        onError: (message) => {
          setError(message);
          setJob(null);
          setBusy(false);
        },
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setJob(null);
      setBusy(false);
    }
  };

  const groups: NewsletterGroup[] = useMemo(() => scan?.groups ?? [], [scan]);
  const selectable = useMemo(() => groups.filter((group) => group.method !== 'none'), [groups]);
  const chosen = useMemo(
    () => groups.filter((group) => selected.has(group.key)),
    [groups, selected],
  );

  const toggle = (key: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const toggleAll = () =>
    setSelected((current) =>
      current.size === selectable.length
        ? new Set()
        : new Set(selectable.filter((group) => !history.has(group.key)).map((group) => group.key)),
    );

  return (
    <div className="app">
      <header className="masthead">
        <h1>
          Newsletter
          <br />
          <span className="thin">Board</span>
        </h1>
        <p className="tagline">Inbox triage · Gmail over IMAP · local only</p>
        <div className="rule" />
      </header>

      {session?.connected ? (
        <>
          <div className="strip">
            <div className="cell">
              <span className="k">Account</span>
              <span className="v">{session.account}</span>
            </div>
            <div className="cell">
              <span className="k">Scanned</span>
              <span className="v">{scan ? numberFormat.format(scan.scanned) : '—'}</span>
            </div>
            <div className="cell">
              <span className="k">Senders</span>
              <span className="v">{scan ? numberFormat.format(scan.totalSenders) : '—'}</span>
            </div>
            <div className="cell">
              <span className="k">Newsletters</span>
              <span className="v accent">{scan ? numberFormat.format(groups.length) : '—'}</span>
            </div>
            <div className="cell">
              <span className="k">Mailbox</span>
              <span className="v">{scan?.mailboxPath ?? '—'}</span>
            </div>
          </div>

          <div className="controls">
            <div className="field">
              <label htmlFor="mailbox">Scope</label>
              <select
                id="mailbox"
                value={mailbox}
                disabled={busy}
                onChange={(event) => setMailbox(event.target.value as MailboxKind)}
              >
                <option value="inbox">Inbox</option>
                <option value="all">All Mail</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="limit">Messages</label>
              <input
                id="limit"
                type="number"
                min={1}
                max={2000}
                step={50}
                value={limit}
                disabled={busy}
                onChange={(event) => setLimit(Number(event.target.value))}
              />
            </div>

            <label className="check">
              <input
                type="checkbox"
                checked={deepScan}
                disabled={busy}
                onChange={(event) => setDeepScan(event.target.checked)}
              />
              Read bodies of unknown senders
            </label>

            <button className="primary" onClick={handleScan} disabled={busy}>
              {busy && job?.kind === 'scan' ? 'Scanning…' : 'Scan mailbox'}
            </button>

            <button className="ghost" onClick={handleLogout} disabled={busy}>
              Disconnect
            </button>
          </div>

          {error ? <div className="error">{error}</div> : null}

          {groups.length > 0 ? (
            <Board
              groups={groups}
              selected={selected}
              results={results}
              history={history}
              busy={busy}
              onToggle={toggle}
              onToggleAll={toggleAll}
            />
          ) : (
            <div className="empty">
              <div className="big">{scan ? 'Nothing to show' : 'No scan yet'}</div>
              <p>
                {scan
                  ? 'No newsletters turned up in that window.'
                  : 'Scan the mailbox to list every newsletter in the last ' +
                    numberFormat.format(limit) +
                    ' messages.'}
              </p>
            </div>
          )}
        </>
      ) : (
        <>
          {error ? <div className="error">{error}</div> : null}
          <SignIn busy={busy} onSubmit={handleLogin} />
        </>
      )}

      {selected.size > 0 && !job ? (
        <div className="actionbar">
          <span>
            <span className="n">{selected.size}</span> selected
          </span>
          <button className="ghost" onClick={() => setSelected(new Set())}>
            Clear
          </button>
          <button className="danger" onClick={() => setConfirming(true)} disabled={busy}>
            Unsubscribe
          </button>
        </div>
      ) : null}

      {job ? (
        <Console
          label={job.kind === 'scan' ? 'Scanning mailbox' : 'Unsubscribing'}
          logs={job.logs}
          progress={job.progress}
        />
      ) : null}

      {confirming ? (
        <ConfirmDialog
          groups={chosen}
          onCancel={() => setConfirming(false)}
          onConfirm={handleUnsubscribe}
        />
      ) : null}
    </div>
  );
}
