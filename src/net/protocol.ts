/** Messages on the sure channel. They always arrive, in order, as JSON. */
import type { ArenaId, GameEvent, Phase, Settings } from '../game/types';

export const VERSION = 4;

export interface Look {
  body: number;
  paint: number;
  hat: number;
  horn: number;
  /** Who is driving: a person, or one of the animals. */
  who: number;
  wheel: number;
  /** What sticks up at the back. */
  top: number;
  /** What bursts out when this player smashes someone or wins. */
  cheer: number;
}
/** How many choices there are for each part of a look. */
export const LOOKS: Record<keyof Look, number> = { body: 3, paint: 16, hat: 10, horn: 6, who: 8, wheel: 6, top: 7, cheer: 6 };
export const cleanLook = (l: Partial<Look> | undefined): Look => Object.fromEntries((Object.keys(LOOKS) as (keyof Look)[]).map((k) => [k, int(l?.[k], LOOKS[k] - 1)])) as unknown as Look;

export interface Profile {
  /** Random id made on the phone, so rivalry stats survive a name change. Everyone in the room can see it. */
  pid: string;
  name: string;
  look: Look;
  /** Lines shown when this player smashes someone. {name} becomes the other driver. */
  lines: string[];
}

export interface RoomPlayer extends Profile {
  slot: number;
  team: 0 | 1;
  bot: boolean;
  admin: boolean;
  away: boolean;
  /** Sitting out to watch. */
  watching: boolean;
  ping: number;
  /** Tournament points so far. */
  points: number;
}

export interface ResultRow {
  slot: number;
  pid: string;
  name: string;
  bot: boolean;
  team: 0 | 1;
  score: number;
  smashes: number;
  deaths: number;
  points: number;
  /** Longest run of smashes without being smashed, and how many were revenge. */
  streak: number;
  revenge: number;
}

export interface Results {
  id: string;
  at: number;
  mode: Settings['mode'];
  teams: boolean;
  arena: ArenaId;
  round: number;
  rounds: number;
  rows: ResultRow[];
  /** [who, whom, how many] by player id, people only. */
  grudges: [string, string, number][];
}

export type ToHost =
  /** `key` proves this is the same phone coming back. The host never passes it on. */
  | { t: 'hello'; v: number; me: Profile; key: string }
  | { t: 'media'; face?: string; horn?: string }
  | { t: 'chat'; text: string }
  | { t: 'horn' }
  | { t: 'team'; team: 0 | 1 }
  | { t: 'watch'; on: boolean }
  | { t: 'set'; settings: Partial<Settings> }
  | { t: 'start' }
  | { t: 'next' }
  | { t: 'stop' }
  | { t: 'kick'; slot: number }
  | { t: 'leave' };

export type FromHost =
  | { t: 'welcome'; slot: number; code: string }
  | { t: 'no'; why: string }
  | { t: 'room'; players: RoomPlayer[]; settings: Settings; phase: Phase; paused: boolean }
  | { t: 'media'; slot: number; face?: string; horn?: string }
  | { t: 'round'; arena: ArenaId; round: number; rounds: number; settings: Settings; startsIn: number }
  | { t: 'ev'; tick: number; list: GameEvent[] }
  | { t: 'chat'; slot: number; text: string }
  | { t: 'horn'; slot: number }
  | { t: 'results'; results: Results; nextIn: number }
  | { t: 'podium'; rows: ResultRow[] }
  | { t: 'bye'; why: string };

/** One player's connection, seen from either end. */
export interface Link {
  fast(data: Uint8Array): void;
  sure(text: string): void;
  onfast: (data: Uint8Array) => void;
  onsure: (text: string) => void;
  onclose: () => void;
  close(): void;
}

export const LIMITS = { name: 14, line: 60, lines: 6, chat: 120, face: 40_000, horn: 60_000 };

const clean = (s: unknown, max: number) =>
  typeof s === 'string' ? Array.from(s.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, ' ').replace(/\s+/g, ' ').trim()).slice(0, max).join('') : '';
export const cleanChat = (s: unknown) => clean(s, LIMITS.chat);
/** Keeps a number from another phone, or from old saved data, inside the choices that exist. */
const int = (n: unknown, max: number) => (Number.isInteger(n) && (n as number) >= 0 && (n as number) <= max ? (n as number) : 0);

export function cleanProfile(p: Partial<Profile> | undefined): Profile {
  return {
    pid: clean(p?.pid, 40) || `anon-${Math.random().toString(36).slice(2)}`,
    name: clean(p?.name, LIMITS.name) || 'Driver',
    look: cleanLook(p?.look),
    lines: (Array.isArray(p?.lines) ? p.lines : []).slice(0, LIMITS.lines).map((l) => clean(l, LIMITS.line)).filter(Boolean),
  };
}

export const cleanKey = (s: unknown) => clean(s, 64);

const FACE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const HORN = /^[A-Za-z0-9+/=]*$/;
export const okFace = (s: unknown): s is string => typeof s === 'string' && s.length <= LIMITS.face && (s === '' || FACE.test(s));
export const okHorn = (s: unknown): s is string => typeof s === 'string' && s.length <= LIMITS.horn && HORN.test(s);
