/** What this phone remembers: your driver, your rules and every match you played. Nothing leaves the phone except into a room. */
import { DEFAULT_SETTINGS, type Settings } from '../game/types';
import { mergeSettings } from '../net/host';
import { cleanProfile, okFace, okHorn, type Profile, type Results } from '../net/protocol';

function read<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(`gully.${key}`); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
function write(key: string, v: unknown) {
  try { localStorage.setItem(`gully.${key}`, JSON.stringify(v)); } catch { /* private mode or full: play on without saving */ }
}

// Saved data can be old, half written or edited by hand, so nothing from it is trusted as it is.
const object = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const list = (v: unknown) => (Array.isArray(v) ? v : []).filter((x) => x && typeof x === 'object') as Record<string, unknown>[];
const str = (v: unknown) => (typeof v === 'string' ? v : '');

export const DEFAULT_LINES = ['Served {name} a hot chaya', 'Sent {name} to the puncture shop', '{name} missed the last bus', 'Free coconut for {name}', 'Parked on {name}'];
export const QUICK = ['Catch me!', 'Behind you!', 'Nice one!', 'Wait for me', 'Machaane!', 'One more round'];

export interface Me extends Profile { key: string; face: string; hornClip: string }
export interface Prefs { sound: boolean; mirror: boolean; auto: boolean; low: boolean }
export interface Rule { name: string; settings: Settings }

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join(''));

export const saved = {
  me(): Me {
    const old = object(read<unknown>('me', null)), fresh = { pid: newId(), key: newId(), look: { body: 0, paint: 0, hat: 1, horn: 0 }, lines: [...DEFAULT_LINES] };
    const p = cleanProfile({ ...fresh, ...old, pid: str(old.pid) || fresh.pid, look: object(old.look) as never, lines: Array.isArray(old.lines) ? old.lines : fresh.lines });
    const m: Me = {
      ...p, look: old.look ? p.look : fresh.look, name: str(old.name) ? p.name : '', key: str(old.key) || fresh.key,
      face: okFace(old.face) ? old.face : '', hornClip: okHorn(old.hornClip) ? old.hornClip : '',
    };
    if (old.pid !== m.pid || old.key !== m.key) write('me', m);
    return m;
  },
  setMe: (m: Me) => write('me', m),
  prefs: (): Prefs => {
    const o = object(read<unknown>('prefs', {})), on = (k: string, d: boolean) => (typeof o[k] === 'boolean' ? (o[k] as boolean) : d);
    return { sound: on('sound', true), mirror: on('mirror', true), auto: on('auto', false), low: on('low', false) };
  },
  setPrefs: (p: Prefs) => write('prefs', p),
  rules: (): Rule[] => list(read<unknown>('rules', [])).filter((r) => str(r.name)).map((r) => ({ name: str(r.name), settings: mergeSettings(DEFAULT_SETTINGS, object(r.settings)) })),
  setRules: (r: Rule[]) => write('rules', r),
  matches: () => list(read<unknown>('matches', [])).filter((m) => Array.isArray(m.rows) && Array.isArray(m.grudges)) as unknown as Saved[],
  /** Keeps a match, if this player was in it and at least two people were. */
  addMatch(r: Results, pid: string) {
    const all = saved.matches();
    if (all.some((m) => m.id === r.id) || r.rows.filter((x) => !x.bot).length < 2 || !r.rows.some((x) => !x.bot && x.pid === pid)) return;
    write('matches', [...all, { ...r, rows: r.rows.filter((x) => !x.bot), won: winners(r) }].slice(-300));
  },
  clearMatches: () => write('matches', []),
};

/** A match as kept on the phone: people only, with who won worked out while the bots were still in the list. */
export type Saved = Results & { won?: string[] };

export function winners(r: Results): string[] {
  if (!(r.teams ?? (r.mode as string) === 'team')) return r.rows[0] && !r.rows[0].bot ? [r.rows[0].pid] : [];
  const t = [0, 1].map((k) => r.rows.filter((x) => x.team === k).reduce((s, x) => s + x.score, 0));
  return t[0] === t[1] ? [] : r.rows.filter((x) => !x.bot && x.team === (t[0] > t[1] ? 0 : 1)).map((x) => x.pid);
}

export const READY_RULES: Rule[] = [
  { name: 'Classic', settings: DEFAULT_SETTINGS },
  { name: 'Rockets only', settings: { ...DEFAULT_SETTINGS, weapons: ['rocket'] } },
  { name: 'Tiny and quick', settings: { ...DEFAULT_SETTINGS, modifiers: ['tiny', 'speed'] } },
  { name: 'Coconut moon', settings: { ...DEFAULT_SETTINGS, weapons: ['coconut', 'mine', 'star'], modifiers: ['lowgrav'], arena: 'terrace' } },
];

export interface Rival { pid: string; name: string; matches: number; wins: number; smashes: number; deaths: number; points: number }
export interface Grudge { a: string; b: string; ab: number; ba: number }

/** Totals across saved matches, using each person's latest name. */
export function rivalry(matches: Saved[]): { table: Rival[]; grudges: Grudge[] } {
  const t = new Map<string, Rival>(), g = new Map<string, Grudge>();
  for (const m of matches) {
    m.rows.forEach((r, i) => {
      const v = t.get(r.pid) ?? { pid: r.pid, name: r.name, matches: 0, wins: 0, smashes: 0, deaths: 0, points: 0 };
      v.name = r.name; v.matches++; v.smashes += r.smashes; v.deaths += r.deaths;
      if (m.won ? m.won.includes(r.pid) : i === 0) v.wins++;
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
