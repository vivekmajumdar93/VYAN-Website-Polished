import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/firebase/admin';
import { sendMail, mailConfigured, esc } from '@/lib/email/mailer';
import { CONTACT_SUBJECTS, OTHER_SUBJECT } from '@/lib/contact/subjects';
import { tooMany, clientIp } from '@/lib/security/throttle';

export const runtime = 'nodejs';

// ============================================================
// /api/contact — "write to VYAN" form. Delivers to the admin inbox with the
// visitor's email as the sender name and Reply-To, so replying goes straight to
// them. A copy is saved in Firestore (`contact_messages`) as a safety net.
// ============================================================

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clean = (s: unknown, max: number) =>
  typeof s === 'string' ? s.trim().slice(0, max).replace(/<[^>]+>/g, '') : '';
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();

export async function POST(req: NextRequest) {
  try {
    if (tooMany(`contact:${clientIp(req.headers)}`)) {
      return NextResponse.json({ ok: false, error: 'Too many messages — please try again in a little while.' }, { status: 429 });
    }
    const body = await req.json().catch(() => ({}));

    // Hidden field only bots fill in: pretend success, do nothing.
    if (typeof body.website === 'string' && body.website.trim()) return NextResponse.json({ ok: true });

    const name = oneLine(clean(body.name, 120));
    const email = clean(body.email, 240).toLowerCase();
    const phone = oneLine(clean(body.phone, 40));
    const message = clean(body.message, 4000);
    const preset = (CONTACT_SUBJECTS as readonly string[]).includes(body.subject) ? (body.subject as string) : '';
    const custom = oneLine(clean(body.customSubject, 120));

    if (!name) return NextResponse.json({ ok: false, error: 'Please enter your name.' }, { status: 400 });
    if (!EMAIL_RE.test(email)) return NextResponse.json({ ok: false, error: 'Please enter a valid email address.' }, { status: 400 });
    if (!preset) return NextResponse.json({ ok: false, error: 'Please choose a subject.' }, { status: 400 });
    if (preset === OTHER_SUBJECT && custom.length < 3) {
      return NextResponse.json({ ok: false, error: 'Please type your subject.' }, { status: 400 });
    }
    if (message.length < 10) return NextResponse.json({ ok: false, error: 'Please write a little more in your message.' }, { status: 400 });

    const subject = preset === OTHER_SUBJECT ? custom : preset;
    const id = `ct_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;

    let saved = false;
    const db = getDb();
    if (db) {
      try {
        await db.collection('contact_messages').doc(id).set({ id, name, email, phone, subject, message, createdAt: Date.now() });
        saved = true;
      } catch (e: any) { console.error('[contact] save failed:', e?.code || e?.message); }
    }

    let sent = false;
    if (mailConfigured()) {
      const admin = process.env.ADMIN_EMAIL || process.env.SMTP_USER || '';
      const text = `Name: ${name}\nEmail: ${email}\nPhone: ${phone || '—'}\n\n${message}`;
      const html =
        `<table cellpadding="4" style="font-family:sans-serif;font-size:14px">` +
        `<tr><td><b>Name</b></td><td>${esc(name)}</td></tr>` +
        `<tr><td><b>Email</b></td><td>${esc(email)}</td></tr>` +
        `<tr><td><b>Phone</b></td><td>${esc(phone || '—')}</td></tr></table>` +
        `<p style="font-family:sans-serif;font-size:14px;line-height:1.6">${esc(message).replace(/\n/g, '<br>')}</p>`;
      sent = await Promise.race([
        sendMail({ to: admin, subject, text, html, replyTo: email, fromName: email }),
        new Promise<boolean>(r => setTimeout(() => r(false), 9000)),
      ]);
    }

    if (!sent && !saved) {
      console.warn('[contact] neither email nor storage is configured — message dropped.');
      return NextResponse.json({ ok: false, error: 'We could not deliver your message just now. Please write to admin@vyanlabs.com.' }, { status: 503 });
    }
    return NextResponse.json({ ok: true, id });
  } catch {
    return NextResponse.json({ ok: false, error: 'Something went wrong. Please try again.' }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({ ok: true, service: 'contact', accepts: 'POST' });
}
