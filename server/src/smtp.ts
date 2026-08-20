import nodemailer from 'nodemailer';
import type { Credentials } from './imap.ts';
import type { MailSender } from './unsubscribe/mailto.ts';

/** Gmail SMTP with the same App Password that IMAP uses. */
export function createMailSender(credentials: Credentials): MailSender {
  const transport = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: credentials.email, pass: credentials.password },
  });

  return {
    sendMail: (options) => transport.sendMail(options),
  };
}
