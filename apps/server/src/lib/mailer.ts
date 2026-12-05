import nodemailer from 'nodemailer';

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface Mailer {
  send(mail: Mail): Promise<void>;
}

/** SMTP via nodemailer (AUTH-7). Dev: Mailpit (`docker compose --profile email up -d`, :1025). */
export function createSmtpMailer(opts: {
  host: string;
  port: number;
  user?: string | undefined;
  pass?: string | undefined;
  from: string;
}): Mailer {
  const transport = nodemailer.createTransport({
    host: opts.host,
    port: opts.port,
    secure: opts.port === 465,
    ...(opts.user ? { auth: { user: opts.user, pass: opts.pass ?? '' } } : {}),
  });
  return {
    async send(mail) {
      await transport.sendMail({ from: opts.from, ...mail });
    },
  };
}

/** "RotationLab <no-reply@example.com>" → { name, email }; a bare address has no name. */
export function parseSender(from: string): { name?: string; email: string } {
  const m = /^\s*(?:"?([^"<]*?)"?\s*)?<([^<>\s]+@[^<>\s]+)>\s*$/.exec(from);
  if (m?.[2]) return m[1] ? { name: m[1], email: m[2] } : { email: m[2] };
  return { email: from.trim() };
}

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

/**
 * Brevo's transactional email API over HTTPS (AUTH-7), for hosts that block outbound SMTP
 * ports (Render's free plan blocks 25 / 465 / 587). No SDK: one POST with `fetch`. The
 * sender (`from`) must be verified in Brevo. Throws on any non-2xx so the caller can log it.
 */
export function createBrevoMailer(opts: {
  apiKey: string;
  from: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Mailer {
  const sender = parseSender(opts.from);
  const doFetch = opts.fetchImpl ?? fetch;
  return {
    async send(mail) {
      const res = await doFetch(BREVO_URL, {
        method: 'POST',
        headers: {
          'api-key': opts.apiKey,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          sender,
          to: [{ email: mail.to }],
          subject: mail.subject,
          htmlContent: mail.html,
          textContent: mail.text,
        }),
        signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
      });
      if (!res.ok) {
        // Brevo answers { code, message }; never echo the API key or the mail itself
        const detail = await res.text().catch(() => '');
        throw new Error(`Brevo send failed: HTTP ${res.status} ${detail.slice(0, 200)}`);
      }
    },
  };
}

/** Keeps mail in memory — tests read `sent`. */
export function createMemoryMailer(): Mailer & { sent: Mail[] } {
  const sent: Mail[] = [];
  return {
    sent,
    send(mail) {
      sent.push(mail);
      return Promise.resolve();
    },
  };
}

/** HTML-escapes text placed in an email body (user-controlled values never become markup). */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
