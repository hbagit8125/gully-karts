/** What this phone remembers: your driver, your rules and every match you played. Nothing leaves the phone except into a room. */
import { DEFAULT_SETTINGS, type Settings } from '../game/types';
import { mergeSettings } from '../net/host';
import { cleanLook, cleanProfile, LOOKS, okFace, okHorn, type Look, type Profile, type Results } from '../net/protocol';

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

export const DEFAULT_LINES = ['Parked on {name}', '{name} is spare parts now', 'Free flying lesson for {name}', 'Return to sender, {name}', 'That was not covered by insurance, {name}'];
/** Lines the first version came with. Anyone who never wrote their own gets the new ones. */
const FIRST_LINES = ['Served {name} a hot chaya', 'Sent {name} to the puncture shop', '{name} missed the last bus', 'Free coconut for {name}', 'Parked on {name}'];
export const QUICK = ['Catch me!', 'Behind you!', 'Nice one!', 'Wait for me', 'No way!', 'One more round'];

/** `setups` are three saved karts; `look` is always the one in use. */
export interface Me extends Profile { key: string; face: string; hornClip: string; setups: Look[]; setup: number }
export interface Prefs {
  /** 0 to 1. Nothing at all plays at 0. */
  volume: number;
  mirror: boolean;
  auto: boolean;
  quality: 'auto' | 'high' | 'low';
  fps: 30 | 60;
  camera: 'near' | 'normal' | 'wide';
  tilt: boolean;
  /** Shows only the top three and you. */
  small: boolean;
  /** Hides everything but the driving controls, for recording videos. */
  clean: boolean;
  meter: boolean;
  pad: boolean;
}
/** Totals from every match on this phone, with bots or without. */
export interface Totals { matches: number; wins: number; smashes: number; deaths: number; revenge: number; streak: number; last: string }
const NO_TOTALS: Totals = { matches: 0, wins: 0, smashes: 0, deaths: 0, revenge: 0, streak: 0, last: '' };
const xp = (t: Totals) => t.matches * 20 + t.wins * 50 + t.smashes * 5 + t.revenge * 5;
/** Every level needs a bit more than the one before. */
export function level(t: Totals) {
  const x = xp(t), n = Math.floor(Math.sqrt(x / 40)), from = n * n * 40, to = (n + 1) ** 2 * 40;
  return { level: n + 1, have: x - from, need: to - from };
}
export const BADGES: { name: string; how: string; got: (t: Totals) => boolean }[] = [
  { name: 'First smash', how: 'Smash someone', got: (t) => t.smashes >= 1 },
  { name: 'Winner', how: 'Win a match', got: (t) => t.wins >= 1 },
  { name: 'Paid back', how: 'Smash whoever smashed you last', got: (t) => t.revenge >= 1 },
  { name: 'Unstoppable', how: 'Five smashes in a row', got: (t) => t.streak >= 5 },
  { name: 'Untouchable', how: 'Twelve smashes in a row', got: (t) => t.streak >= 12 },
  { name: 'Regular', how: 'Play 25 matches', got: (t) => t.matches >= 25 },
  { name: 'Champion', how: 'Win 10 matches', got: (t) => t.wins >= 10 },
  { name: 'Smash hundred', how: '100 smashes in all', got: (t) => t.smashes >= 100 },
];
export const shuffled = (old: Look): Look => ({ ...(Object.fromEntries(Object.entries(LOOKS).map(([k, n]) => [k, Math.floor(Math.random() * n)])) as unknown as Look), horn: old.horn, who: old.who });
export interface Rule { name: string; settings: Settings }

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join(''));

export const saved = {
  me(): Me {
    const old = object(read<unknown>('me', null)), fresh = { pid: newId(), key: newId(), look: cleanLook({ hat: 1 }), lines: [...DEFAULT_LINES] };
    const p = cleanProfile({ ...fresh, ...old, pid: str(old.pid) || fresh.pid, look: object(old.look) as never, lines: Array.isArray(old.lines) && old.lines.join() !== FIRST_LINES.join() ? old.lines : fresh.lines });
    const now = old.look ? p.look : fresh.look, setup = [0, 1, 2].includes(old.setup as number) ? (old.setup as number) : 0;
    const kept = list(old.setups).slice(0, 3).map((l) => cleanLook(l)), spare = [now, cleanLook({ body: 1, paint: 12, hat: 5, wheel: 1, top: 4 }), cleanLook({ body: 2, paint: 4, hat: 3, wheel: 2, top: 1, who: 1 })];
    const setups = [0, 1, 2].map((i) => (i === setup ? now : kept[i] ?? spare[i]));
    const m: Me = {
      ...p, look: now, setups, setup, name: str(old.name) ? p.name : '', key: str(old.key) || fresh.key,
      face: okFace(old.face) ? old.face : '', hornClip: okHorn(old.hornClip) ? old.hornClip : '',
    };
    if (old.pid !== m.pid || old.key !== m.key) write('me', m);
    return m;
  },
  setMe: (m: Me) => write('me', m),
  prefs: (): Prefs => {
    const o = object(read<unknown>('prefs', {})), on = (k: string, d: boolean) => (typeof o[k] === 'boolean' ? (o[k] as boolean) : d);
    const one = <T,>(k: string, all: readonly T[], d: T) => (all.includes(o[k] as T) ? (o[k] as T) : d);
    const v = typeof o.volume === 'number' && o.volume >= 0 && o.volume <= 1 ? o.volume : on('sound', true) ? 0.7 : 0;
    return {
      volume: v, mirror: on('rear', false), auto: on('auto', false), quality: one('quality', ['auto', 'high', 'low'] as const, on('low', false) ? 'low' : 'auto'), fps: one('fps', [30, 60] as const, 60),
      camera: one('camera', ['near', 'normal', 'wide'] as const, 'normal'), tilt: on('tilt', true), small: on('small', false), clean: on('clean', false), meter: on('meter', false), pad: on('pad', true),
    };
  },
  setPrefs: (p: Prefs) => write('prefs', { ...p, rear: p.mirror }),
  rules: (): Rule[] => list(read<unknown>('rules', [])).filter((r) => str(r.name)).map((r) => ({ name: str(r.name), settings: mergeSettings(DEFAULT_SETTINGS, object(r.settings)) })),
  setRules: (r: Rule[]) => write('rules', r),
  matches: () => list(read<unknown>('matches', [])).filter((m) => Array.isArray(m.rows) && Array.isArray(m.grudges)) as unknown as Saved[],
  /** Keeps a match, if this player was in it and at least two people were. */
  addMatch(r: Results, pid: string) {
    const all = saved.matches();
    if (all.some((m) => m.id === r.id) || r.rows.filter((x) => !x.bot).length < 2 || !r.rows.some((x) => !x.bot && x.pid === pid)) return;
    write('matches', [...all, { ...r, rows: r.rows.filter((x) => !x.bot), won: winners(r) }].slice(-300));
  },
  clearMatches: () => { write('matches', []); write('totals', NO_TOTALS); },
  totals: (): Totals => {
    const o = object(read<unknown>('totals', {})), n = (k: string) => (Number.isFinite(o[k]) && (o[k] as number) >= 0 ? Math.floor(o[k] as number) : 0);
    return { matches: n('matches'), wins: n('wins'), smashes: n('smashes'), deaths: n('deaths'), revenge: n('revenge'), streak: n('streak'), last: str(o.last) };
  },
  /** Adds one finished round to the totals. The same round never counts twice. */
  addTotals(r: Results, pid: string) {
    const t = saved.totals(), me = r.rows.find((x) => !x.bot && x.pid === pid);
    if (!me || t.last === r.id) return;
    write('totals', { matches: t.matches + 1, wins: t.wins + Number(winners(r).includes(pid)), smashes: t.smashes + me.smashes, deaths: t.deaths + me.deaths, revenge: t.revenge + me.revenge, streak: Math.max(t.streak, me.streak), last: r.id });
  },
};

/** A match as kept on the phone: people only, with who won worked out while the bots were still in the list. */
export type Saved = Results & { won?: string[] };

export function winners(r: Results): string[] {
  if (!(r.teams ?? (r.mode as string) === 'team')) return r.rows[0] && !r.rows[0].bot ? [r.rows[0].pid] : [];
  const t = [0, 1].map((k) => r.rows.filter((x) => x.team === k).reduce((s, x) => s + x.score, 0));
  return t[0] === t[1] ? [] : r.rows.filter((x) => !x.bot && x.team === (t[0] > t[1] ? 0 : 1)).map((x) => x.pid);
}

const rule = (name: string, o: Partial<Settings>): Rule => ({ name, settings: mergeSettings(DEFAULT_SETTINGS, o) });
export const READY_RULES: Rule[] = [
  rule('Classic', {}),
  rule('Rockets only', { weapons: ['rocket'] }),
  rule('Team flags', { mode: 'flag', arena: 'canyon' }),
  rule('Tiny and quick', { modifiers: ['tiny', 'speed'] }),
  rule('One hit, cloaked', { modifiers: ['glass', 'ghost'], arena: 'bowl' }),
  rule('Moon bombs', { weapons: ['grenade', 'sticky', 'mine', 'overdrive'], modifiers: ['lowgrav'], arena: 'deck' }),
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
