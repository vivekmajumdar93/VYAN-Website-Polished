'use client';
import React, { useState } from 'react';
import { CONTACT_SUBJECTS, CONTACT_SUBJECT_HINTS, OTHER_SUBJECT } from '@/lib/contact/subjects';

// "Write to VYAN" form shown in the footer's Contact panel. Posts to /api/contact.
export default function ContactForm() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState<string>('');
  const [customSubject, setCustomSubject] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // honeypot — real visitors never see it
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (state === 'sending') return;
    setError('');
    setState('sending');
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, phone, subject, customSubject, message, website }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setError(data.error || 'Something went wrong. Please try again.');
        setState('idle');
        return;
      }
      setState('sent');
    } catch {
      setError('We could not reach VYAN just now. Please try again, or write to admin@vyanlabs.com.');
      setState('idle');
    }
  };

  if (state === 'sent') {
    return (
      <div className="cf-done">
        <h3>Message sent</h3>
        <p>Thank you, {name.split(' ')[0] || 'friend'}. VYAN will reply to <strong>{email}</strong>.</p>
      </div>
    );
  }

  return (
    <form className="cf" onSubmit={submit} noValidate>
      <p className="cf-lead">Write to VYAN. Your message goes straight to our inbox.</p>

      <label className="cf-field">
        <span>Name</span>
        <input value={name} onChange={e => setName(e.target.value)} maxLength={120} autoComplete="name" required />
      </label>
      <label className="cf-field">
        <span>Your email</span>
        <input type="email" value={email} onChange={e => setEmail(e.target.value)} maxLength={240} autoComplete="email" required />
      </label>
      <label className="cf-field">
        <span>Phone <em>(optional)</em></span>
        <input type="tel" value={phone} onChange={e => setPhone(e.target.value)} maxLength={40} autoComplete="tel" />
      </label>
      <fieldset className="cf-fieldset">
        <legend>Subject</legend>
        {CONTACT_SUBJECTS.map(s => (
          <label key={s} className={`cf-radio${subject === s ? ' is-on' : ''}`}>
            <input type="radio" name="subject" value={s} checked={subject === s} onChange={() => setSubject(s)} />
            <span><strong>{s}.</strong> {CONTACT_SUBJECT_HINTS[s]}</span>
          </label>
        ))}
      </fieldset>
      {subject === OTHER_SUBJECT && (
        <label className="cf-field">
          <span>Type your subject</span>
          <input value={customSubject} onChange={e => setCustomSubject(e.target.value)} maxLength={120} autoFocus required />
        </label>
      )}
      <label className="cf-field">
        <span>Message</span>
        <textarea value={message} onChange={e => setMessage(e.target.value)} maxLength={4000} rows={6} required />
      </label>

      <input
        className="cf-hp" tabIndex={-1} autoComplete="off" aria-hidden="true"
        name="website" value={website} onChange={e => setWebsite(e.target.value)}
      />

      {error && <p className="cf-error" role="alert">{error}</p>}
      <button className="cf-send" type="submit" disabled={state === 'sending'}>
        {state === 'sending' ? 'Sending…' : 'Send message'}
      </button>
    </form>
  );
}
