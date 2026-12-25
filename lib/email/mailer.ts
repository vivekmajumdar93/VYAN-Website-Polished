import nodemailer, { type Transporter } from 'nodemailer';

// Server-side email via SMTP (Zoho Mail by default). Never throws: callers get
// `false` when email is not configured or sending fails, so a mail problem can
// never lose a customer's submission.
//
// Env: SMTP_USER, SMTP_PASS (required), SMTP_HOST (default smtppro.zoho.in),
//      SMTP_PORT (default 465), SMTP_SECURE (default: true for port 465),
//      SMTP_FROM (default SMTP_USER — Zoho only allows the mailbox or its aliases).

let cached: Transporter | null | undefined;

function getTransporter(): Transporter | null {
  if (cached !== undefined) return cached;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!user || !pass) { cached = null; return cached; }
  const port = parseInt(process.env.SMTP_PORT || '465', 10);
  const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465;
  cached = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtppro.zoho.in',
    port,
    secure,
    auth: { user, pass },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 12000,
  });
  return cached;
}

export function mailConfigured(): boolean { return getTransporter() !== null; }

export function fromAddress(): string {
  return process.env.SMTP_FROM || process.env.SMTP_USER || '';
}

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string
  ));
}

const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim().slice(0, 200);

// Display names come from visitors: strip anything that could fake an address.
const PLAIN_EMAIL = /^[^\s@"<>,;:]+@[^\s@"<>,;:]+\.[^\s@"<>,;:]+$/;
const cleanName = (s: string) => {
  const t = s.trim();
  if (t.length <= 254 && PLAIN_EMAIL.test(t)) return t; // a validated address, shown as-is
  return t.replace(/[\r\n"<>@,;:]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
};

export async function sendMail(opts: {
  to: string; subject: string; text: string; html?: string; replyTo?: string; fromName?: string;
}): Promise<boolean> {
  const t = getTransporter();
  if (!t) return false;
  try {
    await t.sendMail({
      from: opts.fromName && cleanName(opts.fromName)
        ? { name: cleanName(opts.fromName), address: fromAddress() }
        : fromAddress(),
      to: opts.to,
      subject: oneLine(opts.subject),
      text: opts.text,
      html: opts.html,
      replyTo: opts.replyTo,
    });
    return true;
  } catch (e: any) {
    console.error('[mail] send failed:', e?.code || e?.message || 'unknown error');
    return false;
  }
}
