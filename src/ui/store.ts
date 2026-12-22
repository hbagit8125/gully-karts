/** What this phone remembers: your driver, your rules and every match you played. Nothing leaves the phone except into a room. */
import { DEFAULT_SETTINGS, type Settings } from '../game/types';
import type { Profile, Results } from '../net/protocol';

function read<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(`gully.${key}`); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
function write(key: string, v: unknown) {
  try { localStorage.setItem(`gully.${key}`, JSON.stringify(v)); } catch { /* private mode or full: play on without saving */ }
}

export const DEFAULT_LINES = ['Served {name} a hot chaya', 'Sent {name} to the puncture shop', '{name} missed the last bus', 'Free coconut for {name}', 'Parked on {name}'];
export const QUICK = ['Catch me!', 'Behind you!', 'Nice one!', 'Wait for me', 'Machaane!', 'One more round'];

export interface Me extends Profile { key: string; face: string; hornClip: string }
export interface Prefs { sound: boolean; mirror: boolean; auto: boolean; low: boolean }
export interface Rule { name: string; settings: Settings }

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join(''));

export const saved = {
  me(): Me {
    const d: Me = { pid: newId(), key: newId(), name: '', look: { body: 0, paint: 0, hat: 1, horn: 0 }, lines: [...DEFAULT_LINES], face: '', hornClip: '' };
    const m = { ...d, ...read<Partial<Me>>('me', {}) };
    if (!read<Partial<Me> | null>('me', null)?.key) write('me', m);
    return m;
  },
  setMe: (m: Me) => write('me', m),
  prefs: (): Prefs => ({ sound: true, mirror: true, auto: false, low: false, ...read<Partial<Prefs>>('prefs', {}) }),
  setPrefs: (p: Prefs) => write('prefs', p),
  rules: () => read<Rule[]>('rules', []),
  setRules: (r: Rule[]) => write('rules', r),
  matches: () => read<Results[]>('matches', []),
  addMatch(r: Results) {
    const all = saved.matches();
    if (all.some((m) => m.id === r.id) || r.rows.filter((x) => !x.bot).length < 2) return;
    write('matches', [...all, { ...r, rows: r.rows.filter((x) => !x.bot) }].slice(-300));
  },
  clearMatches: () => write('matches', []),
};

export const READY_RULES: Rule[] = [
  { name: 'Classic', settings: DEFAULT_SETTINGS },
  { name: 'Rockets only', settings: { ...DEFAULT_SETTINGS, weapons: ['rocket'] } },
  { name: 'Tiny and quick', settings: { ...DEFAULT_SETTINGS, modifiers: ['tiny', 'speed'] } },
  { name: 'Coconut moon', settings: { ...DEFAULT_SETTINGS, weapons: ['coconut', 'mine', 'star'], modifiers: ['lowgrav'], arena: 'terrace' } },
];

export interface Rival { pid: string; name: string; matches: number; wins: number; smashes: number; deaths: number; points: number }
export interface Grudge { a: string; b: string; ab: number; ba: number }

/** Totals across saved matches, using each person's latest name. */
export function rivalry(matches: Results[]): { table: Rival[]; grudges: Grudge[] } {
  const t = new Map<string, Rival>(), g = new Map<string, Grudge>();
  for (const m of matches) {
    m.rows.forEach((r, i) => {
      const v = t.get(r.pid) ?? { pid: r.pid, name: r.name, matches: 0, wins: 0, smashes: 0, deaths: 0, points: 0 };
      v.name = r.name; v.matches++; v.smashes += r.smashes; v.deaths += r.deaths;
      if (i === 0) v.wins++;
      t.set(r.pid, v);
    });
    for (const [a, b, n] of m.grudges) {
      const [x, y] = a < b ? [a, b] : [b, a], k = `${x}|${y}`, v = g.get(k) ?? { a: x, b: y, ab: 0, ba: 0 };
      if (a === x) v.ab += n; else v.ba += n;
      g.set(k, v);
    }
  }
  return {
    table: [...t.values()].sort((a, b) => b.wins - a.wins || b.smashes - a.smashes),
    grudges: [...g.values()].map((x) => (x.ab >= x.ba ? x : { a: x.b, b: x.a, ab: x.ba, ba: x.ab })).sort((a, b) => b.ab + b.ba - a.ab - a.ba),
  };
}
