import { useState, type FormEvent } from 'react';
import type { MailboxKind } from '../api.ts';

interface SignInProps {
  busy: boolean;
  onSubmit: (values: { email: string; password: string; mailbox: MailboxKind; limit: number }) => void;
}

export function SignIn({ busy, onSubmit }: SignInProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!email || !password) return;
    onSubmit({ email, password, mailbox: 'inbox', limit: 500 });
  };

  return (
    <form className="signin" onSubmit={submit}>
      <h2>Connect a mailbox</h2>
      <p>
        This uses IMAP with a Google <strong>App Password</strong> — not your account
        password. App Passwords require 2-Step Verification and can be created at{' '}
        <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">
          myaccount.google.com/apppasswords
        </a>
        . It is stored in your macOS Keychain, never in a file.
      </p>

      <div className="field">
        <label htmlFor="email">Gmail address</label>
        <input
          id="email"
          type="email"
          autoComplete="username"
          placeholder="you@gmail.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </div>

      <div className="field">
        <label htmlFor="password">App Password</label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          placeholder="xxxx xxxx xxxx xxxx"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </div>

      <button className="primary" type="submit" disabled={busy || !email || !password}>
        {busy ? 'Checking…' : 'Connect'}
      </button>
    </form>
  );
}
