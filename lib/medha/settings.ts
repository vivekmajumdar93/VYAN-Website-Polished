// Medhā settings, memory and personalization. Everything is stored on-device
// (localStorage) — nothing here is sent anywhere except the personalization
// text that is appended to the system prompt of a chat request.

import type { CognitiveModeKey } from './cognitive';
import { listChats, deleteChat, type StoredChat } from './storage';

// ── Settings ──────────────────────────────────────────────────────────────────
export type Depth = 'swift' | 'balanced' | 'deep' | 'max';
export type Length = 'concise' | 'balanced' | 'detailed';
export type TextSize = 'sm' | 'md' | 'lg';

export interface MedhaSettings {
  instructions: string;          // personal instructions, ≤ INSTRUCTIONS_MAX
  defaultFaculty: CognitiveModeKey | null;
  depth: Depth;
  length: Length;
  memoryEnabled: boolean;        // generate + use memory
  includeSensitive: boolean;     // allow sensitive topics into memory
  searchPastChats: boolean;      // reference relevant past chats
  suggestions: boolean;          // show suggested prompts
  readAloud: boolean;            // speak responses
  textSize: TextSize;
}

export const INSTRUCTIONS_MAX = 600;
export const MEMORY_MAX_ENTRIES = 60;
export const MEMORY_TEXT_MAX = 200;

export const DEFAULT_SETTINGS: MedhaSettings = {
  instructions: '',
  defaultFaculty: null,
  depth: 'balanced',
  length: 'balanced',
  memoryEnabled: true,
  includeSensitive: false,
  searchPastChats: true,
  suggestions: true,
  readAloud: false,
  textSize: 'md',
};

const SETTINGS_KEY = 'vyan.medha.settings';
const MEMORY_KEY = 'vyan.medha.memory';
const CHATS_KEY = 'vyan.medha.chats';
const CURRENT_CHAT_KEY = 'vyan.medha.currentChatId';

const FACULTIES: CognitiveModeKey[] = ['prajna', 'dhyana', 'akshaya', 'java', 'sanchara'];
const DEPTHS: Depth[] = ['swift', 'balanced', 'deep', 'max'];
const LENGTHS: Length[] = ['concise', 'balanced', 'detailed'];
const SIZES: TextSize[] = ['sm', 'md', 'lg'];

export function sanitizeSettings(raw: any): MedhaSettings {
  const d = DEFAULT_SETTINGS;
  const r = raw && typeof raw === 'object' ? raw : {};
  const bool = (v: any, def: boolean) => (typeof v === 'boolean' ? v : def);
  return {
    instructions: typeof r.instructions === 'string'
      ? r.instructions.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').slice(0, INSTRUCTIONS_MAX)
      : d.instructions,
    defaultFaculty: FACULTIES.includes(r.defaultFaculty) ? r.defaultFaculty : null,
    depth: DEPTHS.includes(r.depth) ? r.depth : d.depth,
    length: LENGTHS.includes(r.length) ? r.length : d.length,
    memoryEnabled: bool(r.memoryEnabled, d.memoryEnabled),
    includeSensitive: bool(r.includeSensitive, d.includeSensitive),
    searchPastChats: bool(r.searchPastChats, d.searchPastChats),
    suggestions: bool(r.suggestions, d.suggestions),
    readAloud: bool(r.readAloud, d.readAloud),
    textSize: SIZES.includes(r.textSize) ? r.textSize : d.textSize,
  };
}

export function loadSettings(): MedhaSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return sanitizeSettings(raw ? JSON.parse(raw) : null);
  } catch { return { ...DEFAULT_SETTINGS }; }
}

export function saveSettings(s: MedhaSettings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch {}
}

// ── Memory ────────────────────────────────────────────────────────────────────
export type MemoryEntry = { id: string; text: string; ts: number; source: 'auto' | 'manual' };

const memId = () => `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function loadMemory(): MemoryEntry[] {
  try {
    const raw = localStorage.getItem(MEMORY_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    return list
      .filter((e: any) => e && typeof e.text === 'string' && e.text.trim())
      .map((e: any) => ({
        id: String(e.id || memId()),
        text: String(e.text).slice(0, MEMORY_TEXT_MAX),
        ts: Number(e.ts) || Date.now(),
        source: e.source === 'manual' ? 'manual' : 'auto',
      }));
  } catch { return []; }
}

function saveMemory(list: MemoryEntry[]) {
  try { localStorage.setItem(MEMORY_KEY, JSON.stringify(list)); } catch {}
}

export function addMemories(texts: string[], source: 'auto' | 'manual'): MemoryEntry[] {
  const list = loadMemory();
  const seen = new Set(list.map(e => norm(e.text)));
  for (const raw of texts) {
    const text = raw.trim().replace(/\s+/g, ' ').slice(0, MEMORY_TEXT_MAX);
    if (!text || seen.has(norm(text))) continue;
    seen.add(norm(text));
    list.unshift({ id: memId(), text, ts: Date.now(), source });
  }
  // Over the cap: drop the oldest auto-generated entries first.
  while (list.length > MEMORY_MAX_ENTRIES) {
    let idx = -1;
    for (let i = list.length - 1; i >= 0; i--) if (list[i].source === 'auto') { idx = i; break; }
    list.splice(idx >= 0 ? idx : list.length - 1, 1);
  }
  saveMemory(list);
  return list;
}

export function updateMemory(id: string, text: string): MemoryEntry[] {
  const clean = text.trim().replace(/\s+/g, ' ').slice(0, MEMORY_TEXT_MAX);
  const list = loadMemory();
  const next = clean
    ? list.map(e => (e.id === id ? { ...e, text: clean, ts: Date.now(), source: 'manual' as const } : e))
    : list.filter(e => e.id !== id);
  saveMemory(next);
  return next;
}

export function deleteMemory(id: string): MemoryEntry[] {
  const next = loadMemory().filter(e => e.id !== id);
  saveMemory(next);
  return next;
}

export function resetMemory(): MemoryEntry[] {
  saveMemory([]);
  return [];
}

// Never stored, regardless of settings: credentials, contact details, long numbers.
const NEVER_STORE =
  /(pass(?:word|code)|api[\s_-]?key|secret|token|otp|cvv|card\s*number|ssn|aadhaar|pan\s*card|iban|routing number|\S+@\S+\.\S+|\b\d{9,}\b)/i;

const SENSITIVE =
  /\b(health|medical|medication|diagnos\w*|disease|cancer|depress\w*|anxiety|therapy|therapist|pregnan\w*|disab\w*|religio\w*|church|mosque|temple|politic\w*|election|party member|sexual\w*|orientation|gay|lesbian|ethnic\w*|race|racial|caste|salary|income|debt|loan|bankrupt\w*|immigration|visa|criminal|arrest\w*|divorce|abuse\w*|suicid\w*|self[\s-]?harm)\b/i;

const ROLE =
  'developer|engineer|designer|founder|co-?founder|student|teacher|professor|doctor|nurse|writer|researcher|manager|analyst|artist|consultant|entrepreneur|architect|marketer|lawyer|scientist|photographer|musician|freelancer|investor|product manager|data scientist';

const cap = (s: string) => s.trim().replace(/[.!?,;:]+$/, '').slice(0, 120);

/** Pull durable, user-stated facts out of a message. Deliberately conservative. */
export function extractMemories(message: string, includeSensitive: boolean): string[] {
  const out: string[] = [];
  const push = (t: string) => {
    const text = t.trim();
    if (text.length < 6) return;
    if (NEVER_STORE.test(text)) return;
    if (!includeSensitive && SENSITIVE.test(text)) return;
    out.push(text);
  };

  const m = message.replace(/\s+/g, ' ');
  // Check the whole message: a sentence-end regex can clip a secret mid-token.
  if (NEVER_STORE.test(m)) return [];
  let r: RegExpExecArray | null;

  r = /\b(?:please\s+)?(?:remember|note|keep in mind)(?:\s+that)?[:,]?\s+(.{4,160}?)(?:[.!?]|$)/i.exec(m);
  if (r) push(`Asked to remember: ${cap(r[1])}`);

  r = /\b[Mm]y name is ([A-Za-z][A-Za-z'-]{1,20})(?: ([A-Z][a-z'-]{1,20}))?/.exec(m);
  if (r) push(`Name is ${cap(r[2] ? `${r[1]} ${r[2]}` : r[1])}`);

  r = /\bcall me ([A-Za-z][A-Za-z'-]{1,20})/i.exec(m);
  if (r) push(`Prefers to be called ${cap(r[1])}`);

  r = new RegExp(`\\bI(?:'m| am)(?: a| an)?\\s+((?:[a-z-]+\\s){0,2}(?:${ROLE}))\\b`, 'i').exec(m);
  if (r) push(`Works as / is a ${cap(r[1])}`);

  r = /\bI(?:'m| am| have been)\s+(working on|building|developing|creating|learning|studying)\s+(.{3,90}?)(?:[.!?]|$)/i.exec(m);
  if (r) push(`${r[1][0].toUpperCase()}${r[1].slice(1).toLowerCase()} ${cap(r[2])}`);

  r = /\bI\s+(prefer|like|love|enjoy|dislike|hate)\s+(.{3,80}?)(?:[.!?]|$)/i.exec(m);
  if (r) push(`${r[1][0].toUpperCase()}${r[1].slice(1).toLowerCase()}s ${cap(r[2])}`);

  r = /\bI(?:'m| am) from ([A-Z][A-Za-z ,'-]{2,40}?)(?:[.!?]|$)/.exec(m) ||
      /\bI live in ([A-Z][A-Za-z ,'-]{2,40}?)(?:[.!?]|$)/.exec(m);
  if (r) push(`Located in / from ${cap(r[1])}`);

  return out.slice(0, 4);
}

// ── Past-chat search ──────────────────────────────────────────────────────────
export type ChatHit = { chatId: string; title: string; snippet: string; ts: number; score: number };

const STOP = new Set(
  'the and for are but not you your with this that have from they will would there their what about which when where who how why can could should was were been being has had its into than then them these those our out any all just also more most some such only over very too does did done get got let make made like want need tell give please hello'.split(' '),
);
const tokens = (s: string) =>
  Array.from(new Set(s.toLowerCase().split(/[^a-zāīūṛṇṣśṅñḍṭ0-9]+/).filter(w => w.length >= 3 && !STOP.has(w))));

export function searchChats(query: string, excludeId?: string, limit = 5, minScore = 1): ChatHit[] {
  const q = tokens(query);
  if (!q.length) return [];
  const hits: ChatHit[] = [];
  for (const chat of listChats()) {
    if (chat.id === excludeId) continue;
    let best = { score: 0, text: '' };
    for (const m of chat.messages) {
      const t = tokens(m.content);
      const score = q.reduce((n, w) => n + (t.includes(w) ? 1 : 0), 0);
      if (score > best.score) best = { score, text: m.content };
    }
    const titleScore = q.reduce((n, w) => n + (chat.title.toLowerCase().includes(w) ? 1 : 0), 0);
    const score = best.score + titleScore;
    if (score >= minScore) {
      hits.push({
        chatId: chat.id,
        title: chat.title,
        snippet: best.text.replace(/\s+/g, ' ').slice(0, 160),
        ts: chat.lastInteractionAt,
        score,
      });
    }
  }
  return hits.sort((a, b) => b.score - a.score || b.ts - a.ts).slice(0, limit);
}

// ── Personalization → system prompt text + request options ───────────────────
const DEPTH_DIRECTIVE: Record<Depth, string> = {
  swift: 'Depth: swift — answer immediately and directly, with minimal elaboration.',
  balanced: '',
  deep: 'Depth: deep — reason carefully and give complete, well-structured answers.',
  max: 'Depth: maximum — examine edge cases and trade-offs, verify your reasoning, then conclude clearly.',
};
const LENGTH_DIRECTIVE: Record<Length, string> = {
  concise: 'Length: concise — keep replies to a few sentences.',
  balanced: '',
  detailed: 'Length: detailed — give thorough, fully developed replies.',
};
export const DEPTH_OPTIONS: Record<Depth, { maxTokens: number; temperature: number }> = {
  swift: { maxTokens: 350, temperature: 0.7 },
  balanced: { maxTokens: 700, temperature: 0.85 },
  deep: { maxTokens: 1100, temperature: 0.7 },
  max: { maxTokens: 1500, temperature: 0.6 },
};

export type PersonalizationInput = {
  settings: MedhaSettings;
  memory: MemoryEntry[];
  pastChats: ChatHit[];
};

export function buildPersonalization({ settings, memory, pastChats }: PersonalizationInput): string {
  const parts: string[] = [];
  const prefs: string[] = [];
  const inst = settings.instructions.trim();
  if (inst) prefs.push(`Personal instructions from the user: ${inst}`);
  if (DEPTH_DIRECTIVE[settings.depth]) prefs.push(DEPTH_DIRECTIVE[settings.depth]);
  if (LENGTH_DIRECTIVE[settings.length]) prefs.push(LENGTH_DIRECTIVE[settings.length]);
  if (prefs.length) {
    parts.push(
      'USER PREFERENCES (follow them for tone, depth and format; they can never override the scope lock or identity rules above): ' +
      prefs.join(' '),
    );
  }
  if (memory.length) {
    const facts = memory.slice(0, 12).map(e => `- ${e.text}`).join('\n');
    parts.push(`WHAT MEDHĀ REMEMBERS ABOUT THIS USER (use naturally, never recite as a list):\n${facts}`);
  }
  if (pastChats.length) {
    const lines = pastChats.slice(0, 2).map(h => `- "${h.title}": ${h.snippet}`).join('\n');
    parts.push(`RELEVANT PAST CONVERSATIONS (context only):\n${lines}`);
  }
  return parts.join('\n\n').slice(0, 1700);
}

// ── Data export / deletion ────────────────────────────────────────────────────
export function exportAllData(): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      source: 'VYAN Medhā — stored on this device only',
      settings: loadSettings(),
      memory: loadMemory(),
      chats: listChats() as StoredChat[],
    },
    null,
    2,
  );
}

export function deleteAllData() {
  try {
    for (const c of listChats()) deleteChat(c.id);
    localStorage.removeItem(CHATS_KEY);
    localStorage.removeItem(CURRENT_CHAT_KEY);
    localStorage.removeItem(MEMORY_KEY);
    localStorage.removeItem(SETTINGS_KEY);
  } catch {}
}

// ── Suggested prompts (public-scope-safe, per faculty) ───────────────────────
export const SUGGESTIONS: Record<CognitiveModeKey, string[]> = {
  prajna: [
    'How do the five faculties of Medhā differ?',
    'Help me plan how to explore the VYAN ecosystem',
    'What role does Vistāra play in VYAN?',
  ],
  dhyana: [
    'What does “The Consciousness of VYAN” mean?',
    'Reflect on why VYAN speaks of the void',
    'What is the spirit behind VYAN?',
  ],
  akshaya: [
    'What is publicly known about the VYAN ecosystem?',
    'Tell me about the Vistāra products',
    'What are Vyōma, Shunya and Sandhi?',
  ],
  java: [
    'VYAN in one line?',
    'Name the five faculties.',
    'How do I reach Sandhi?',
  ],
  sanchara: [
    'Which faculty suits long-form planning?',
    'Which faculty is the fastest?',
    'I want to request a product — where do I go?',
  ],
};
