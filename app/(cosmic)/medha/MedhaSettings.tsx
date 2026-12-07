'use client';

import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { COGNITIVE_MODES, CognitiveModeKey } from '@/lib/medha/cognitive';
import { listChats, deleteChat } from '@/lib/medha/storage';
import {
  INSTRUCTIONS_MAX, MEMORY_TEXT_MAX,
  addMemories, updateMemory, deleteMemory, resetMemory, searchChats, exportAllData,
  type MedhaSettings, type MemoryEntry, type Depth, type Length, type TextSize,
} from '@/lib/medha/settings';

type RGB = [number, number, number];
const F = 'var(--font-vyan)';
const rgba = (c: RGB, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

// ── Small controls ────────────────────────────────────────────────────────────
function Toggle({ on, onClick, c, disabled }: { on: boolean; onClick: () => void; c: RGB; disabled?: boolean }) {
  return (
    <button
      role="switch" aria-checked={on} disabled={disabled} onClick={onClick}
      style={{
        width: 36, height: 20, borderRadius: 10, padding: 0, flexShrink: 0,
        border: `1px solid ${on ? rgba(c, 0.7) : 'rgba(255,255,255,0.18)'}`,
        background: on ? rgba(c, 0.30) : 'rgba(255,255,255,0.05)',
        position: 'relative', cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.35 : 1, transition: 'background 0.2s, border-color 0.2s',
      }}
    >
      <span style={{
        position: 'absolute', top: 2, left: on ? 18 : 2, width: 14, height: 14, borderRadius: '50%',
        background: on ? rgba(c, 1) : 'rgba(255,255,255,0.55)',
        boxShadow: on ? `0 0 8px ${rgba(c, 0.8)}` : 'none', transition: 'left 0.2s, background 0.2s',
      }} />
    </button>
  );
}

function Row({ label, hint, children, c }: { label: string; hint?: string; children: React.ReactNode; c: RGB }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 0', borderBottom: `1px solid ${rgba(c, 0.07)}` }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.80)', letterSpacing: '0.03em', fontFamily: F }}>{label}</div>
        {hint && <div style={{ fontSize: 10, lineHeight: 1.45, color: 'rgba(255,255,255,0.38)', marginTop: 2, fontFamily: F }}>{hint}</div>}
      </div>
      {children}
    </div>
  );
}

function Label({ children, c }: { children: React.ReactNode; c: RGB }) {
  return (
    <p style={{
      fontSize: 8.5, letterSpacing: '0.22em', textTransform: 'uppercase', color: rgba(c, 0.55),
      fontFamily: F, margin: '16px 0 2px',
    }}>{children}</p>
  );
}

function Seg<T extends string>({ value, options, onChange, c }: {
  value: T | null; options: { v: T; label: string }[]; onChange: (v: T) => void; c: RGB;
}) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
      {options.map(o => {
        const active = o.v === value;
        return (
          <button key={o.v} onClick={() => onChange(o.v)} style={{
            padding: '4px 10px', borderRadius: 14, cursor: 'pointer', fontFamily: F,
            fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase',
            border: `1px solid ${active ? rgba(c, 0.7) : 'rgba(255,255,255,0.14)'}`,
            background: active ? rgba(c, 0.20) : 'transparent',
            color: active ? rgba(c, 1) : 'rgba(255,255,255,0.45)', transition: 'all 0.15s',
          }}>{o.label}</button>
        );
      })}
    </div>
  );
}

function Btn({ children, onClick, c, danger, disabled }: {
  children: React.ReactNode; onClick: () => void; c: RGB; danger?: boolean; disabled?: boolean;
}) {
  const col: RGB = danger ? [255, 90, 90] : c;
  return (
    <button onClick={onClick} disabled={disabled} style={{
      padding: '6px 12px', borderRadius: 14, cursor: disabled ? 'not-allowed' : 'pointer', fontFamily: F,
      fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase',
      border: `1px solid ${rgba(col, 0.45)}`, background: rgba(col, 0.08), color: rgba(col, 0.95),
      opacity: disabled ? 0.4 : 1,
    }}>{children}</button>
  );
}

const inputStyle = (c: RGB): React.CSSProperties => ({
  width: '100%', boxSizing: 'border-box', background: 'rgba(0,0,0,0.35)',
  border: `1px solid ${rgba(c, 0.22)}`, borderRadius: 10, padding: '8px 10px',
  color: 'rgba(255,235,210,0.9)', fontSize: 12, fontFamily: F, outline: 'none', letterSpacing: '0.02em',
});

const fmt = (ts: number) => new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

// ── Panel ─────────────────────────────────────────────────────────────────────
type Tab = 'you' | 'memory' | 'chats' | 'privacy';

export interface MedhaSettingsPanelProps {
  rgb: RGB;
  settings: MedhaSettings;
  onChange: (patch: Partial<MedhaSettings>) => void;
  guest: boolean;
  incognito: boolean;
  onIncognito: (v: boolean) => void;
  useMemory: boolean;
  onUseMemory: (v: boolean) => void;
  memory: MemoryEntry[];
  onMemoryRefresh: () => void;
  chatId: string;
  onOpenChat: (id: string) => void;
  onNewChat: () => void;
  onClearConversation: () => void;
  onManageConsent: () => void;
  onDeleteAll: () => void;
  onClose: () => void;
  voiceSupported: boolean;
}

export default function MedhaSettingsPanel(p: MedhaSettingsPanelProps) {
  const c = p.rgb;
  const [tab, setTab] = useState<Tab>('you');
  const TABS: { k: Tab; label: string }[] = [
    { k: 'you', label: 'Your Medhā' }, { k: 'memory', label: 'Memory' },
    { k: 'chats', label: 'Chats' }, { k: 'privacy', label: 'Privacy' },
  ];

  return (
    <>
      <div onClick={p.onClose} style={{ position: 'fixed', inset: 0, zIndex: 79, background: 'rgba(0,0,0,0.45)' }} />
      <motion.div
        initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 40 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        style={{
          position: 'fixed', top: 52, right: 10, zIndex: 80,
          width: 'min(94vw, 392px)', maxHeight: 'calc(100svh - 70px)',
          display: 'flex', flexDirection: 'column',
          background: 'rgba(4,2,12,0.94)', border: `1px solid ${rgba(c, 0.24)}`,
          borderRadius: 16, backdropFilter: 'blur(20px)', boxShadow: `0 0 40px ${rgba(c, 0.12)}`,
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '13px 16px 8px' }}>
          <span style={{ fontSize: 9.5, letterSpacing: '0.30em', textTransform: 'uppercase', color: rgba(c, 0.75), fontFamily: F }}>
            Medhā · Settings
          </span>
          <button onClick={p.onClose} aria-label="Close settings" style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.4)', cursor: 'pointer', fontSize: 16, lineHeight: 1, padding: 4 }}>×</button>
        </div>

        {/* This chat */}
        <div style={{ margin: '0 14px 8px', padding: '2px 12px', borderRadius: 12, border: `1px solid ${rgba(c, 0.14)}`, background: rgba(c, 0.04) }}>
          <Row c={c} label="Incognito" hint={p.guest ? 'Guest sessions are already temporary.' : 'Nothing from here on is saved or remembered.'}>
            <Toggle c={c} on={p.incognito || p.guest} disabled={p.guest} onClick={() => p.onIncognito(!p.incognito)} />
          </Row>
          <Row c={c} label="Use memory in this chat" hint={p.guest || !p.settings.memoryEnabled ? 'Memory is off.' : undefined}>
            <Toggle c={c} on={p.useMemory && p.settings.memoryEnabled && !p.guest} disabled={p.guest || !p.settings.memoryEnabled || p.incognito}
              onClick={() => p.onUseMemory(!p.useMemory)} />
          </Row>
        </div>

        {/* Tabs */}
        <div style={{ display: 'flex', gap: 4, padding: '0 14px 8px', overflowX: 'auto' }}>
          {TABS.map(t => (
            <button key={t.k} onClick={() => setTab(t.k)} style={{
              flex: 1, padding: '6px 4px', borderRadius: 10, cursor: 'pointer', fontFamily: F,
              fontSize: 9.5, letterSpacing: '0.12em', textTransform: 'uppercase', whiteSpace: 'nowrap',
              border: `1px solid ${tab === t.k ? rgba(c, 0.55) : 'transparent'}`,
              background: tab === t.k ? rgba(c, 0.14) : 'transparent',
              color: tab === t.k ? rgba(c, 1) : 'rgba(255,255,255,0.42)',
            }}>{t.label}</button>
          ))}
        </div>

        {/* Scroll body — touch-action:none is global, so scroll manually on touch */}
        <div
          style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', padding: '0 16px 16px', scrollbarWidth: 'none' }}
          onTouchStart={e => { (e.currentTarget as any)._y = e.touches[0].clientY; }}
          onTouchMove={e => {
            const el = e.currentTarget as HTMLDivElement;
            const dy = (el as any)._y - e.touches[0].clientY;
            (el as any)._y = e.touches[0].clientY;
            el.scrollTop += dy;
          }}
        >
          {tab === 'you' && <YouTab {...p} />}
          {tab === 'memory' && <MemoryTab {...p} />}
          {tab === 'chats' && <ChatsTab {...p} />}
          {tab === 'privacy' && <PrivacyTab {...p} />}
        </div>
      </motion.div>
    </>
  );
}

// ── Your Medhā ────────────────────────────────────────────────────────────────
function YouTab(p: MedhaSettingsPanelProps) {
  const c = p.rgb; const s = p.settings;
  const [draft, setDraft] = useState(s.instructions);
  const dirty = draft !== s.instructions;
  return (
    <>
      <Label c={c}>Personal instructions</Label>
      <textarea
        value={draft} maxLength={INSTRUCTIONS_MAX} rows={4}
        onChange={e => setDraft(e.target.value)}
        placeholder="How should Medhā address you and shape her replies? e.g. “Call me Arjun. Prefer plain language.”"
        style={{ ...inputStyle(c), resize: 'none', lineHeight: 1.5, marginTop: 6 }}
      />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
        <span style={{ fontSize: 9.5, color: 'rgba(255,255,255,0.35)', fontFamily: F }}>{draft.length}/{INSTRUCTIONS_MAX}</span>
        <Btn c={c} disabled={!dirty} onClick={() => p.onChange({ instructions: draft.trim() })}>{dirty ? 'Save' : 'Saved'}</Btn>
      </div>

      <Label c={c}>Cognition</Label>
      <div style={{ padding: '8px 0', borderBottom: `1px solid ${rgba(c, 0.07)}` }}>
        <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.8)', fontFamily: F, marginBottom: 7 }}>Default faculty</div>
        <Seg c={c} value={s.defaultFaculty} onChange={(v: CognitiveModeKey) => p.onChange({ defaultFaculty: v })}
          options={COGNITIVE_MODES.map(m => ({ v: m.key, label: m.name }))} />
      </div>
      <div style={{ padding: '8px 0', borderBottom: `1px solid ${rgba(c, 0.07)}` }}>
        <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.8)', fontFamily: F, marginBottom: 2 }}>Depth</div>
        <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.38)', fontFamily: F, marginBottom: 7 }}>Swift answers fast; Max reasons hardest and may take longer.</div>
        <Seg c={c} value={s.depth} onChange={(v: Depth) => p.onChange({ depth: v })}
          options={[{ v: 'swift', label: 'Swift' }, { v: 'balanced', label: 'Balanced' }, { v: 'deep', label: 'Deep' }, { v: 'max', label: 'Max' }]} />
      </div>
      <div style={{ padding: '8px 0', borderBottom: `1px solid ${rgba(c, 0.07)}` }}>
        <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.8)', fontFamily: F, marginBottom: 7 }}>Response length</div>
        <Seg c={c} value={s.length} onChange={(v: Length) => p.onChange({ length: v })}
          options={[{ v: 'concise', label: 'Concise' }, { v: 'balanced', label: 'Balanced' }, { v: 'detailed', label: 'Detailed' }]} />
      </div>

      <Label c={c}>Capabilities</Label>
      <Row c={c} label="Read responses aloud" hint="Speaks each reply using your device’s voice.">
        <Toggle c={c} on={s.readAloud} onClick={() => p.onChange({ readAloud: !s.readAloud })} />
      </Row>
      <Row c={c} label="Prompt suggestions" hint="Shows starter prompts above the input.">
        <Toggle c={c} on={s.suggestions} onClick={() => p.onChange({ suggestions: !s.suggestions })} />
      </Row>
      <div style={{ padding: '8px 0' }}>
        <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.8)', fontFamily: F, marginBottom: 7 }}>Void text size</div>
        <Seg c={c} value={s.textSize} onChange={(v: TextSize) => p.onChange({ textSize: v })}
          options={[{ v: 'sm', label: 'Small' }, { v: 'md', label: 'Medium' }, { v: 'lg', label: 'Large' }]} />
      </div>
      <p style={{ fontSize: 9.5, color: 'rgba(255,255,255,0.3)', fontFamily: F, margin: '4px 0 0', lineHeight: 1.5 }}>
        Voice input: {p.voiceSupported ? 'available — tap the mic in the input bar.' : 'not supported by this browser.'}
      </p>
    </>
  );
}

// ── Memory ────────────────────────────────────────────────────────────────────
function MemoryTab(p: MedhaSettingsPanelProps) {
  const c = p.rgb; const s = p.settings;
  const [adding, setAdding] = useState('');
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const off = p.guest;

  return (
    <>
      <Label c={c}>What Medhā remembers</Label>
      <Row c={c} label="Generate memory from chats"
        hint={off ? 'Grant consent to enable memory.' : s.memoryEnabled ? 'Durable facts you share are saved on this device.' : 'Paused — existing memory is kept but not used or added to.'}>
        <Toggle c={c} on={s.memoryEnabled && !off} disabled={off} onClick={() => p.onChange({ memoryEnabled: !s.memoryEnabled })} />
      </Row>
      <Row c={c} label="Include sensitive topics" hint="Health, finances, beliefs and similar. Off by default. Passwords and contact details are never stored.">
        <Toggle c={c} on={s.includeSensitive} disabled={off || !s.memoryEnabled} onClick={() => p.onChange({ includeSensitive: !s.includeSensitive })} />
      </Row>

      <Label c={c}>Your memory · {p.memory.length}</Label>
      <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
        <input value={adding} maxLength={MEMORY_TEXT_MAX} onChange={e => setAdding(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && adding.trim()) { addMemories([adding], 'manual'); setAdding(''); p.onMemoryRefresh(); } }}
          placeholder="Add something for Medhā to remember" style={inputStyle(c)} />
        <Btn c={c} disabled={!adding.trim() || off} onClick={() => { addMemories([adding], 'manual'); setAdding(''); p.onMemoryRefresh(); }}>Add</Btn>
      </div>

      <div style={{ marginTop: 8 }}>
        {p.memory.length === 0 && (
          <p style={{ fontSize: 11, color: 'rgba(255,255,255,0.35)', fontFamily: F, lineHeight: 1.6 }}>
            Nothing yet. Tell Medhā things like “my name is…”, “I’m building…” or “remember that…” and they will appear here.
          </p>
        )}
        {p.memory.map(m => (
          <div key={m.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '8px 0', borderBottom: `1px solid ${rgba(c, 0.07)}` }}>
            {editing?.id === m.id ? (
              <input autoFocus value={editing.text} maxLength={MEMORY_TEXT_MAX}
                onChange={e => setEditing({ id: m.id, text: e.target.value })}
                onKeyDown={e => {
                  if (e.key === 'Enter') { updateMemory(m.id, editing.text); setEditing(null); p.onMemoryRefresh(); }
                  if (e.key === 'Escape') setEditing(null);
                }}
                style={{ ...inputStyle(c), flex: 1 }} />
            ) : (
              <div style={{ flex: 1, fontSize: 11.5, lineHeight: 1.5, color: 'rgba(255,235,210,0.82)', fontFamily: F }}>
                {m.text}
                <span style={{ display: 'block', fontSize: 9, color: 'rgba(255,255,255,0.28)', marginTop: 2 }}>
                  {fmt(m.ts)} · {m.source === 'manual' ? 'added by you' : 'from chat'}
                </span>
              </div>
            )}
            {editing?.id === m.id ? (
              <button onClick={() => { updateMemory(m.id, editing.text); setEditing(null); p.onMemoryRefresh(); }} style={miniBtn(c)}>Save</button>
            ) : (
              <button onClick={() => setEditing({ id: m.id, text: m.text })} style={miniBtn(c)}>Edit</button>
            )}
            <button onClick={() => { deleteMemory(m.id); p.onMemoryRefresh(); }} style={miniBtn([255, 90, 90])}>Delete</button>
          </div>
        ))}
      </div>

      {p.memory.length > 0 && (
        <div style={{ marginTop: 12 }}>
          {confirmReset ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 10.5, color: 'rgba(255,160,160,0.8)', fontFamily: F }}>Delete all memory?</span>
              <Btn c={c} danger onClick={() => { resetMemory(); setConfirmReset(false); p.onMemoryRefresh(); }}>Yes, reset</Btn>
              <Btn c={c} onClick={() => setConfirmReset(false)}>Cancel</Btn>
            </div>
          ) : <Btn c={c} danger onClick={() => setConfirmReset(true)}>Reset memory</Btn>}
        </div>
      )}
    </>
  );
}

const miniBtn = (c: RGB): React.CSSProperties => ({
  background: 'none', border: 'none', cursor: 'pointer', fontFamily: F, fontSize: 9,
  letterSpacing: '0.1em', textTransform: 'uppercase', color: rgba(c, 0.7), padding: '2px 3px', flexShrink: 0,
});

// ── Chats ─────────────────────────────────────────────────────────────────────
function ChatsTab(p: MedhaSettingsPanelProps) {
  const c = p.rgb; const s = p.settings;
  const [q, setQ] = useState('');
  const [tick, setTick] = useState(0);
  const rows = useMemo(() => {
    void tick;
    if (q.trim()) return searchChats(q, undefined, 12);
    return listChats().slice(0, 12).map(ch => ({
      chatId: ch.id, title: ch.title, ts: ch.lastInteractionAt,
      snippet: ch.messages.filter(m => m.role === 'user').slice(-1)[0]?.content.slice(0, 120) ?? '', score: 0,
    }));
  }, [q, tick]);

  return (
    <>
      <Label c={c}>Past chats</Label>
      <Row c={c} label="Search & reference chats" hint={p.guest ? 'Guest sessions keep no history.' : 'Medhā can draw on relevant earlier chats when you ask.'}>
        <Toggle c={c} on={s.searchPastChats && !p.guest} disabled={p.guest} onClick={() => p.onChange({ searchPastChats: !s.searchPastChats })} />
      </Row>
      <div style={{ display: 'flex', gap: 6, margin: '10px 0 4px' }}>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search your chats" style={inputStyle(c)} />
        <Btn c={c} onClick={() => { p.onNewChat(); }}>New</Btn>
      </div>
      {rows.length === 0 && (
        <p style={{ fontSize: 11, color: 'rgba(255,255,255,0.35)', fontFamily: F, lineHeight: 1.6 }}>
          {q ? 'No chats match.' : 'No saved chats yet.'}
        </p>
      )}
      {rows.map(r => (
        <div key={r.chatId} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '8px 0', borderBottom: `1px solid ${rgba(c, 0.07)}` }}>
          <button onClick={() => p.onOpenChat(r.chatId)} style={{ flex: 1, minWidth: 0, textAlign: 'left', background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontFamily: F }}>
            <div style={{ fontSize: 11.5, color: r.chatId === p.chatId ? rgba(c, 1) : 'rgba(255,235,210,0.85)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {r.title || 'Untitled'}{r.chatId === p.chatId ? ' · current' : ''}
            </div>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.33)', marginTop: 2, lineHeight: 1.4, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
              {fmt(r.ts)}{r.snippet ? ` · ${r.snippet}` : ''}
            </div>
          </button>
          <button onClick={() => { deleteChat(r.chatId); setTick(t => t + 1); if (r.chatId === p.chatId) p.onNewChat(); }} style={miniBtn([255, 90, 90])}>Delete</button>
        </div>
      ))}
    </>
  );
}

// ── Privacy ───────────────────────────────────────────────────────────────────
function PrivacyTab(p: MedhaSettingsPanelProps) {
  const c = p.rgb;
  const [confirmDel, setConfirmDel] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const doExport = () => {
    try {
      const blob = new Blob([exportAllData()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `vyan-medha-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {}
  };

  return (
    <>
      <Label c={c}>Consent</Label>
      <Row c={c} label={p.guest ? 'Guest session' : 'Consent granted'}
        hint={p.guest ? 'Conversations are temporary and nothing is saved.' : 'Chats, memory and settings are stored on this device only.'}>
        <Btn c={c} onClick={p.onManageConsent}>{p.guest ? 'Consent' : 'Review'}</Btn>
      </Row>

      <Label c={c}>Your data</Label>
      <Row c={c} label="Export my data" hint="Download settings, memory and chats as JSON.">
        <Btn c={c} onClick={doExport}>Export</Btn>
      </Row>
      <Row c={c} label="Clear this conversation" hint="Empties this chat, including its saved copy.">
        {confirmClear
          ? <Btn c={c} danger onClick={() => { p.onClearConversation(); setConfirmClear(false); }}>Confirm</Btn>
          : <Btn c={c} onClick={() => setConfirmClear(true)}>Clear</Btn>}
      </Row>
      <Row c={c} label="Delete all my data" hint="Removes every chat, all memory and all settings from this device.">
        {confirmDel
          ? <div style={{ display: 'flex', gap: 6 }}>
              <Btn c={c} danger onClick={() => { p.onDeleteAll(); setConfirmDel(false); }}>Delete</Btn>
              <Btn c={c} onClick={() => setConfirmDel(false)}>No</Btn>
            </div>
          : <Btn c={c} danger onClick={() => setConfirmDel(true)}>Delete</Btn>}
      </Row>
      <p style={{ fontSize: 9.5, color: 'rgba(255,255,255,0.3)', fontFamily: F, margin: '12px 0 0', lineHeight: 1.6 }}>
        Chats expire automatically after 30 days. Replies are generated by an external language model; only the
        message text and your preferences are sent to produce them.
      </p>
    </>
  );
}
