import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/firebase/admin';
import { sendMail, mailConfigured, esc } from '@/lib/email/mailer';

export const runtime = 'nodejs';

// ============================================================
// /api/sankalpa
// Stores product-request submissions in Firestore (collection
// `sankalpa_submissions`, one document per submission id).
// SMTP / 3rd-party CRM linking is documented inline — wiring point is at
// the `sendNotificationEmail()` call below. Drop in your SMTP creds or
// connect to Resend / SendGrid / SES and the route stays the same.
// ============================================================

export type SankalpaSubmission = {
  id: string;
  type: 'individual' | 'enterprise';
  name: string;
  email: string;
  company?: string;
  role?: string;
  phone?: string;
  productIntent: 'existing_as_is' | 'modify_combination' | 'fresh_other';
  productsOfInterest?: string[]; // when modify_combination
  usageRequirements: string;     // ALWAYS required
  desiredTimeline?: string;      // free-form; user requests, VYAN approves
  hearAboutUs?: string;
  status: 'received' | 'awaiting_approval' | 'approved' | 'declined';
  createdAt: number;
  // Hook points for backend integrations — populated by VYAN admin later:
  approvedBy?: string;
  approvedAt?: number;
  vyanDeliveryEstimate?: string;
  notes?: string;
};

function newId(): string { return `sk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`; }

// Best-effort per-instance throttle so the form can't be used to flood the
// database or to send confirmation emails to other people's addresses.
const hits = new Map<string, number[]>();
function tooMany(ip: string, max = 5, windowMs = 60 * 60 * 1000): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter(t => now - t < windowMs);
  if (recent.length >= max) { hits.set(ip, recent); return true; }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return false;
}

const INTENT_LABEL: Record<SankalpaSubmission['productIntent'], string> = {
  existing_as_is: 'An existing VYAN product, as is',
  modify_combination: 'A modified or combined set of VYAN products',
  fresh_other: 'Something new',
};

// Alerts the VYAN team and confirms receipt to the customer. Never throws.
async function sendNotificationEmail(sub: SankalpaSubmission): Promise<void> {
  if (!mailConfigured()) {
    console.warn('[sankalpa] SMTP not configured — no notification emails sent.');
    return;
  }
  // Lead alerts go to ADMIN_EMAIL (else the login mailbox). Customers see mail from
  // SMTP_FROM, but their replies go to REPLY_TO_EMAIL (else the same admin inbox).
  const admin = process.env.ADMIN_EMAIL || process.env.SMTP_USER || '';
  const replyTo = process.env.REPLY_TO_EMAIL || admin;
  const rows: [string, string][] = [
    ['Email', sub.email], ['Name', sub.name], ['Type', sub.type],
    ['Company', sub.company || '—'], ['Role', sub.role || '—'], ['Phone', sub.phone || '—'],
    ['Wants', INTENT_LABEL[sub.productIntent]],
    ['Products of interest', (sub.productsOfInterest || []).join(', ') || '—'],
    ['Timeline', sub.desiredTimeline || '—'], ['Heard about us via', sub.hearAboutUs || '—'],
    ['Reference', sub.id],
  ];
  const adminText = rows.map(([k, v]) => `${k}: ${v}`).join('\n') + `\n\nUsage requirements:\n${sub.usageRequirements}`;
  const adminHtml =
    '<table cellpadding="6" style="font-family:sans-serif;font-size:14px">' +
    rows.map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td>${esc(v)}</td></tr>`).join('') +
    `</table><p style="font-family:sans-serif;font-size:14px"><b>Usage requirements</b><br>${esc(sub.usageRequirements).replace(/\n/g, '<br>')}</p>`;

  const first = sub.name.split(' ')[0] || 'there';
  const custText =
    `Hello ${first},\n\nYour Saṅkalpa has reached VYAN. We will review your intent and reply with a delivery commitment.\n\n` +
    `Reference: ${sub.id}\n\nYou can reply to this email to add details.\n\n— VYAN Technologies`;
  const custHtml =
    `<div style="font-family:sans-serif;font-size:14px;line-height:1.6"><p>Hello ${esc(first)},</p>` +
    `<p>Your Saṅkalpa has reached VYAN. We will review your intent and reply with a delivery commitment.</p>` +
    `<p style="color:#666">Reference: ${esc(sub.id)}<br>You can reply to this email to add details.</p><p>— VYAN Technologies</p></div>`;

  const send = Promise.allSettled([
    admin ? sendMail({ to: admin, fromName: `${sub.name} via VYAN`, subject: `Saṅkalpa — ${sub.name} <${sub.email}> (${sub.type})`, text: adminText, html: adminHtml, replyTo: sub.email }) : Promise.resolve(false),
    sendMail({ to: sub.email, subject: 'Your Saṅkalpa has reached VYAN', text: custText, html: custHtml, replyTo: replyTo || undefined }),
  ]);
  // Stay inside the host's function time limit even if the mail server is slow.
  await Promise.race([send, new Promise(r => setTimeout(r, 9000))]);
}

function sanitize(s: unknown, maxLen = 2000): string {
  if (typeof s !== 'string') return '';
  return s.trim().slice(0, maxLen).replace(/<[^>]+>/g, '');
}
function looksLikeEmail(s: string): boolean { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s); }

export async function POST(req: NextRequest) {
  try {
    const ip = (req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || 'unknown').split(',')[0].trim();
    if (tooMany(ip)) {
      return NextResponse.json({ ok: false, error: 'Too many requests — please try again in a little while.' }, { status: 429 });
    }
    const body = await req.json().catch(() => ({}));
    const type = (body.type === 'enterprise') ? 'enterprise' : 'individual';
    const name = sanitize(body.name, 120);
    const email = sanitize(body.email, 240);
    const company = sanitize(body.company, 200);
    const role = sanitize(body.role, 120);
    const phone = sanitize(body.phone, 40);
    const productIntent = ['existing_as_is', 'modify_combination', 'fresh_other'].includes(body.productIntent)
      ? body.productIntent : 'fresh_other';
    const productsOfInterest: string[] = Array.isArray(body.productsOfInterest)
      ? body.productsOfInterest.map((p: unknown) => sanitize(p, 50)).slice(0, 10)
      : [];
    const usageRequirements = sanitize(body.usageRequirements, 4000);
    const desiredTimeline = sanitize(body.desiredTimeline, 200);
    const hearAboutUs = sanitize(body.hearAboutUs, 200);

    if (!name || !email) return NextResponse.json({ ok: false, error: 'name and email required' }, { status: 400 });
    if (!looksLikeEmail(email)) return NextResponse.json({ ok: false, error: 'invalid email' }, { status: 400 });
    if (!usageRequirements || usageRequirements.length < 12) {
      return NextResponse.json({ ok: false, error: 'please describe your usage requirements (≥12 characters)' }, { status: 400 });
    }
    if (type === 'enterprise' && !company) {
      return NextResponse.json({ ok: false, error: 'company is required for enterprise submissions' }, { status: 400 });
    }

    const sub: SankalpaSubmission = {
      id: newId(),
      type, name, email, company, role, phone,
      productIntent, productsOfInterest, usageRequirements, desiredTimeline, hearAboutUs,
      status: 'received',
      createdAt: Date.now(),
    };

    const db = await getDb();
    if (db) {
      await db.collection('sankalpa_submissions').doc(sub.id).set(sub);
    } else {
      console.warn('[sankalpa] Firebase not configured — submission accepted but NOT persisted.');
    }
    await sendNotificationEmail(sub);

    return NextResponse.json({
      ok: true,
      id: sub.id,
      message: 'Saṅkalpa received. VYAN will review your intent and respond with a delivery commitment.',
    });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'submission failed' }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({ ok: true, service: 'sankalpa', accepts: 'POST' });
}
