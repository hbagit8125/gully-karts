/** Small binary messages for the fast channel. Everything here may be lost or arrive late. */
import { DRIFT_CHARGE } from '../game/kart';
import type { Match } from '../game/match';
import { ALL_WEAPONS, NOBODY, type Input, type KartBody, type Pace, type ThingKind, type WeaponId } from '../game/types';

export const MSG = { INPUT: 1, PING: 2, PONG: 3, SNAP: 4 } as const;
export const INPUT_HISTORY = 8;

const THINGS: ThingKind[] = ['rocket', 'bullet', 'grenade', 'mine', 'decoy', 'cannon', 'sticky', 'cryo', 'drone', 'cell', 'scrap', 'key'];
/** Most things one message carries. Things lying about always go; the oldest shots are left out first. */
const MOST = 130;
const POS = 240; // steps per metre: about 4 mm, reaching 136 m each way
const YAW = 10000;

export interface SnapKart {
  slot: number;
  alive: boolean;
  shield: boolean;
  overdrive: boolean;
  blades: boolean;
  frozen: boolean;
  titan: boolean;
  /** Out for the rest of the round. */
  out: boolean;
  grounded: boolean;
  boost: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  hp: number;
  weapon: WeaponId | null;
  ammo: number;
  score: number;
  /** 0 not drifting on purpose, 1 drifting, 3 for long enough to earn a push. */
  drift: number;
}

export interface SnapThing {
  id: number;
  kind: ThingKind;
  owner: number;
  x: number;
  y: number;
  z: number;
}

export interface Snapshot {
  tick: number;
  /** True while karts may move. */
  live: boolean;
  timeLeft: number;
  ack: number;
  /** Full-precision state of the receiver's own kart, for prediction. */
  own: KartBody | null;
  /** What the match is doing to the receiver's driving. */
  pace: Pace;
  karts: SnapKart[];
  things: SnapThing[];
  /** One flag per crate: true when it is there. */
  crates: boolean[];
  crown: { x: number; y: number; z: number; holder: number } | null;
  flags: { x: number; y: number; z: number; holder: number; home: boolean }[] | null;
}

export function encodeInputs(newest: number, inputs: Input[]): Uint8Array {
  const n = Math.min(inputs.length, INPUT_HISTORY);
  const v = new DataView(new ArrayBuffer(6 + n * 2));
  v.setUint8(0, MSG.INPUT);
  v.setUint32(1, newest);
  v.setUint8(5, n);
  for (let i = 0; i < n; i++) {
    const p = inputs[inputs.length - n + i];
    v.setInt8(6 + i * 2, Math.round(p.steer * 127));
    // Throttle in 6 bits, then drift and fire.
    v.setUint8(7 + i * 2, (Math.round((p.throttle + 1) * 31) << 2) | (p.drift ? 2 : 0) | (p.fire ? 1 : 0));
  }
  return new Uint8Array(v.buffer);
}

/** The exact values the host will see, so prediction uses the same numbers. */
export function roundInput(p: Input): Input {
  return { steer: Math.round(p.steer * 127) / 127, throttle: Math.round((p.throttle + 1) * 31) / 31 - 1, fire: p.fire, drift: !!p.drift };
}

export function decodeInputs(b: Uint8Array): { seq: number; input: Input }[] {
  const v = view(b);
  if (b.length < 6) return [];
  const newest = v.getUint32(1), n = Math.min(v.getUint8(5), INPUT_HISTORY);
  if (b.length < 6 + n * 2) return [];
  return Array.from({ length: n }, (_, i) => {
    const t = v.getUint8(7 + i * 2);
    return { seq: newest - n + 1 + i, input: { steer: Math.max(-1, v.getInt8(6 + i * 2) / 127), throttle: Math.min(1, (t >> 2) / 31 - 1), fire: (t & 1) === 1, drift: (t & 2) === 2 } };
  });
}

export function encodePing(type: 2 | 3, time: number): Uint8Array {
  const v = new DataView(new ArrayBuffer(9));
  v.setUint8(0, type);
  v.setFloat64(1, time);
  return new Uint8Array(v.buffer);
}
export const decodePing = (b: Uint8Array) => (b.length >= 9 ? view(b).getFloat64(1) : 0);

const HEAD = 55;

/** Everything all players share. The per-player head is filled in by `addressSnapshot`. */
export function encodeSnapshot(m: Match, live: boolean): Uint8Array {
  const karts = [...m.karts.values()];
  let things = m.things;
  if (things.length > MOST) { const shots = things.filter((t) => t.kind === 'bullet'); things = [...things.filter((t) => t.kind !== 'bullet').slice(-MOST), ...shots].slice(0, MOST); }
  const v = new DataView(new ArrayBuffer(HEAD + 3 + karts.length * 19 + things.length * 9 + 1 + Math.ceil(m.crates.length / 8) + 8 + 17));
  let o = 0;
  v.setUint8(o, MSG.SNAP);
  v.setUint32(1, m.tick);
  v.setUint8(5, live ? 1 : 0);
  v.setUint16(6, Math.ceil(m.timeLeft * 10));
  o = HEAD;
  v.setUint8(o++, karts.length);
  for (const k of karts) {
    v.setUint8(o, k.slot);
    v.setUint8(o + 1, (k.alive ? 1 : 0) | (k.shield > 0 ? 2 : 0) | (k.overdrive > 0 ? 4 : 0) | (k.grounded ? 8 : 0) | (k.boost > 0 ? 16 : 0) | (k.blades > 0 ? 32 : 0) | (k.frozen > 0 ? 64 : 0) | (k.titan > 0 ? 128 : 0));
    pos(v, o + 2, k);
    v.setInt16(o + 8, Math.round(k.yaw * YAW));
    v.setInt8(o + 10, clamp(k.vx * 3, 127));
    v.setInt8(o + 11, clamp(k.vz * 3, 127));
    v.setUint8(o + 12, Math.max(0, Math.ceil(k.hp)));
    v.setUint8(o + 13, (k.weapon ? ALL_WEAPONS.indexOf(k.weapon) + 1 : 0) | (k.out ? 128 : 0));
    v.setUint8(o + 14, k.ammo);
    v.setInt16(o + 15, k.score);
    v.setUint8(o + 17, (k.drift > 0 ? 1 : 0) | (k.drift >= DRIFT_CHARGE ? 2 : 0));
    o += 18;
  }
  v.setUint8(o++, things.length);
  for (const t of things) {
    v.setUint16(o, t.id);
    v.setUint8(o + 2, (THINGS.indexOf(t.kind) << 4) | (t.owner & NOBODY));
    pos(v, o + 3, t);
    o += 9;
  }
  v.setUint8(o++, m.crates.length);
  for (let i = 0; i < m.crates.length; i += 8) {
    let bits = 0;
    for (let k = 0; k < 8 && i + k < m.crates.length; k++) if (m.crates[i + k].wait <= 0) bits |= 1 << k;
    v.setUint8(o++, bits);
  }
  v.setUint8(o++, m.crown ? 1 : 0);
  if (m.crown) {
    pos(v, o, m.crown);
    v.setInt8(o + 6, m.crown.holder);
    o += 7;
  }
  v.setUint8(o++, m.flags ? 1 : 0);
  for (const f of m.flags ?? []) {
    pos(v, o, f);
    v.setInt8(o + 6, f.holder);
    v.setUint8(o + 7, f.home ? 1 : 0);
    o += 8;
  }
  return new Uint8Array(v.buffer, 0, o);
}

/** Copies the shared snapshot and adds what only one player needs: their last input seen and exact kart. */
export function addressSnapshot(shared: Uint8Array, ack: number, own?: KartBody, pace?: Pace): Uint8Array {
  const b = shared.slice();
  const v = view(b);
  v.setUint32(8, ack);
  v.setUint8(12, own ? 1 | (own.grounded ? 2 : 0) | (pace?.hold ? 4 : 0) : 0);
  if (pace) { v.setUint8(13, Math.round(pace.speed * 100)); v.setUint8(14, Math.round(pace.size * 100)); }
  if (own) [own.x, own.y, own.z, own.vx, own.vy, own.vz, own.yaw, own.spin, own.boost, own.drift].forEach((n, i) => v.setFloat32(15 + i * 4, n));
  return b;
}

export function decodeSnapshot(b: Uint8Array): Snapshot {
  const v = view(b);
  const f = v.getUint8(12), n = (i: number) => v.getFloat32(15 + i * 4);
  const s: Snapshot = {
    tick: v.getUint32(1), live: v.getUint8(5) === 1, timeLeft: v.getUint16(6) / 10, ack: v.getUint32(8),
    own: f & 1 ? { x: n(0), y: n(1), z: n(2), vx: n(3), vy: n(4), vz: n(5), yaw: n(6), spin: n(7), boost: n(8), drift: n(9), grounded: (f & 2) !== 0 } : null,
    pace: { speed: v.getUint8(13) / 100, size: v.getUint8(14) / 100, hold: (f & 4) !== 0 },
    karts: [], things: [], crates: [], crown: null, flags: null,
  };
  let o = HEAD;
  for (let i = v.getUint8(o++); i > 0; i--) {
    const g = v.getUint8(o + 1), w = v.getUint8(o + 13) & 127;
    s.karts.push({
      slot: v.getUint8(o), alive: (g & 1) !== 0, shield: (g & 2) !== 0, overdrive: (g & 4) !== 0, grounded: (g & 8) !== 0, boost: (g & 16) !== 0,
      blades: (g & 32) !== 0, frozen: (g & 64) !== 0, titan: (g & 128) !== 0, out: (v.getUint8(o + 13) & 128) !== 0,
      ...unpos(v, o + 2), yaw: v.getInt16(o + 8) / YAW, vx: v.getInt8(o + 10) / 3, vz: v.getInt8(o + 11) / 3,
      hp: v.getUint8(o + 12), weapon: w ? ALL_WEAPONS[w - 1] : null, ammo: v.getUint8(o + 14), score: v.getInt16(o + 15), drift: v.getUint8(o + 17) & 3,
    });
    o += 18;
  }
  for (let i = v.getUint8(o++); i > 0; i--) {
    const k = v.getUint8(o + 2);
    s.things.push({ id: v.getUint16(o), kind: THINGS[k >> 4], owner: k & 15, ...unpos(v, o + 3) });
    o += 9;
  }
  const c = v.getUint8(o++);
  for (let i = 0; i < c; i++) s.crates.push(((v.getUint8(o + (i >> 3)) >> (i & 7)) & 1) === 1);
  o += Math.ceil(c / 8);
  if (v.getUint8(o++)) { s.crown = { ...unpos(v, o), holder: v.getInt8(o + 6) }; o += 7; }
  if (v.getUint8(o++)) s.flags = [0, 8].map((k) => ({ ...unpos(v, o + k), holder: v.getInt8(o + k + 6), home: v.getUint8(o + k + 7) === 1 }));
  return s;
}

const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const clamp = (n: number, m: number) => Math.max(-m, Math.min(m, Math.round(n)));
function pos(v: DataView, o: number, p: { x: number; y: number; z: number }) {
  v.setInt16(o, clamp(p.x * POS, 32767));
  v.setInt16(o + 2, clamp(p.y * POS, 32767));
  v.setInt16(o + 4, clamp(p.z * POS, 32767));
}
const unpos = (v: DataView, o: number) => ({ x: v.getInt16(o) / POS, y: v.getInt16(o + 2) / POS, z: v.getInt16(o + 4) / POS });
