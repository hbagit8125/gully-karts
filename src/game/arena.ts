/**
 * Arenas are plain data: solid boxes and ramps to drive on or bump into, plus
 * decoration that only the 3D view reads. y is up, metres throughout.
 */
import type { ArenaId } from './types';

export type Paint = 'road' | 'floor' | 'wallA' | 'wallB' | 'wallC' | 'trim' | 'wood' | 'metal' | 'water' | 'roof' | 'dark';

export interface Solid {
  kind: 'box' | 'ramp';
  x: number;
  z: number;
  /** Full width along x and depth along z, before turning. */
  w: number;
  d: number;
  y0: number;
  /** Top of a box, or the high end of a ramp. */
  y1: number;
  /** Turn around y in radians. A ramp rises towards its local -z before turning. */
  rot: number;
  cos: number;
  sin: number;
  paint: Paint;
}

export interface Decor {
  kind: 'palm' | 'tank' | 'awning' | 'bulbs' | 'laundry' | 'pole' | 'stall' | 'boat' | 'crane' | 'dish' | 'pots' | 'bunting' | 'building' | 'container' | 'lighthouse' | 'sign';
  x: number;
  y: number;
  z: number;
  rot: number;
  s: number;
  /** Colour choice, or length for strings of bulbs and bunting. */
  v: number;
  text?: string;
}

export interface Pad {
  x: number;
  z: number;
  y: number;
  yaw: number;
}

export interface Arena {
  id: ArenaId;
  name: string;
  blurb: string;
  half: number;
  /** Anything below this has fallen off. */
  killY: number;
  solids: Solid[];
  decor: Decor[];
  spawns: { x: number; y: number; z: number; yaw: number }[];
  crates: { x: number; y: number; z: number }[];
  pads: Pad[];
  crown: { x: number; y: number; z: number };
  sky: { top: string; low: string; fog: string; sun: string };
}

class Builder {
  solids: Solid[] = [];
  decor: Decor[] = [];
  crates: { x: number; y: number; z: number }[] = [];
  spawns: { x: number; y: number; z: number; yaw: number }[] = [];
  pads: Pad[] = [];

  box(x: number, z: number, w: number, d: number, y0: number, y1: number, paint: Paint, rot = 0) {
    this.solids.push({ kind: 'box', x, z, w, d, y0, y1, rot, cos: Math.cos(rot), sin: Math.sin(rot), paint });
    return this;
  }
  ramp(x: number, z: number, w: number, d: number, y0: number, y1: number, paint: Paint, rot = 0) {
    this.solids.push({ kind: 'ramp', x, z, w, d, y0, y1, rot, cos: Math.cos(rot), sin: Math.sin(rot), paint });
    return this;
  }
  put(kind: Decor['kind'], x: number, z: number, o: Partial<Decor> = {}) {
    this.decor.push({ kind, x, z, y: 0, rot: 0, s: 1, v: 0, ...o });
    return this;
  }
  crate(x: number, z: number, y = 0) {
    this.crates.push({ x, y, z });
    return this;
  }
  /** Spawn facing the middle of the arena. */
  spawn(x: number, z: number, y = 0) {
    this.spawns.push({ x, y, z, yaw: Math.atan2(x, z) });
    return this;
  }
  pad(x: number, z: number, yaw: number, y = 0) {
    this.pads.push({ x, y, z, yaw });
    return this;
  }
}

/** Tight lanes between painted houses, a tea-stall square in the middle, a raised roof to jump from. */
function gully(): Arena {
  const b = new Builder();
  const H = 44;
  b.box(0, 0, H * 2, H * 2, -2, 0, 'road');
  // Compound wall around the edge.
  b.box(0, -H - 0.75, H * 2 + 3, 1.5, 0, 3, 'wallB').box(0, H + 0.75, H * 2 + 3, 1.5, 0, 3, 'wallB');
  b.box(-H - 0.75, 0, 1.5, H * 2, 0, 3, 'wallC').box(H + 0.75, 0, 1.5, H * 2, 0, 3, 'wallC');
  // Four house blocks make the lanes.
  const houses: [number, number, number, number, number, Paint][] = [
    [-26, -27, 15, 13, 6, 'wallA'], [-26, -10, 15, 8, 4.5, 'wallC'],
    [26, -27, 15, 13, 5, 'wallB'], [26, -10, 15, 8, 6.5, 'wallA'],
    [-26, 27, 15, 13, 5, 'wallC'], [-26, 10, 15, 8, 6, 'wallB'],
    [26, 27, 15, 13, 6.5, 'wallA'], [26, 10, 15, 8, 4.5, 'wallC'],
  ];
  for (const [x, z, w, d, h, p] of houses) b.box(x, z, w, d, 0, h, p);
  // Raised rooftop through the middle, reached by ramps from north and south.
  b.box(0, -26, 12, 10, 0, 2.6, 'roof').ramp(0, -16, 9, 10, 0, 2.6, 'wood', 0).ramp(0, -36, 9, 10, 0, 2.6, 'wood', Math.PI);
  b.box(0, 26, 12, 10, 0, 2.6, 'roof').ramp(0, 16, 9, 10, 0, 2.6, 'wood', Math.PI).ramp(0, 36, 9, 10, 0, 2.6, 'wood', 0);
  // Square: a round-ish plinth with a banyan, low walls to hide behind.
  b.box(0, 0, 5, 5, 0, 1.3, 'trim').box(0, 0, 5, 5, 0, 1.3, 'trim', Math.PI / 4);
  for (const [x, z, r] of [[-9, -5, 0], [9, 5, 0], [-9, 5, Math.PI / 2], [9, -5, Math.PI / 2]] as const) b.box(x, z, 4, 1, 0, 1.2, 'wallC', r);
  // Decoration.
  b.put('palm', 0, 0, { y: 1.3, s: 1.5 });
  for (const [x, z, h] of [[-29, -29, 6], [27, -10, 6.5], [-24, 10, 6], [28, 28, 6.5]]) b.put('tank', x, z, { y: h });
  b.put('stall', -40, 0, { rot: Math.PI / 2, v: 0, text: 'CHAYA' }).put('stall', 40, 0, { rot: -Math.PI / 2, v: 1, text: 'TYRES' });
  for (const [x, z, r, v] of [[-18.4, -27, Math.PI / 2, 0], [18.4, -27, -Math.PI / 2, 1], [-18.4, 27, Math.PI / 2, 2], [18.4, 27, -Math.PI / 2, 0], [-18.4, 10, Math.PI / 2, 1], [18.4, -10, -Math.PI / 2, 2]] as const) b.put('awning', x, z, { rot: r, v, y: 2.7 });
  b.put('bulbs', 0, -10, { v: 36, y: 6 }).put('bulbs', 0, 10, { v: 36, y: 6 });
  b.put('bunting', 0, -27, { v: 36, y: 6.4 }).put('bunting', 0, 27, { v: 36, y: 6.4 });
  b.put('laundry', -26, -18.5, { v: 14, y: 5 }).put('laundry', 26, 18.5, { v: 14, y: 5 });
  for (const [x, z] of [[-12, -12], [12, 12], [-12, 12], [12, -12]]) b.put('pole', x * 1.35, z * 1.35);
  for (const [x, z] of [[-35, -42], [35, 42], [-42, 35], [42, -35]]) b.put('pots', x, z);
  for (let i = 0; i < 4; i++) for (let k = -2; k <= 2; k++) {
    const a = (i * Math.PI) / 2, o = k * 21 + (i % 2) * 6, r = H + 11 + ((k * 7 + i * 3) % 4);
    b.put('building', Math.cos(a) * r - Math.sin(a) * o, Math.sin(a) * r + Math.cos(a) * o, { s: 8 + ((i * 5 + k * 3 + 20) % 7), v: (i + k + 10) % 5, rot: a });
  }
  for (const s of [-1, 1]) {
    b.crate(0, 26 * s, 2.6).crate(-14 * s, 0).crate(14 * s, 14 * s).crate(-14 * s, 14 * s).crate(38 * s, 18).crate(38 * s, -18).crate(18 * s, 40).crate(18 * s, -40).crate(26 * s, 0);
    b.spawn(-39 * s, -39).spawn(39 * s, 39).spawn(38 * s, 4).spawn(-38 * s, -4).spawn(0, 41 * s).spawn(-14 * s, 24 * s);
    b.pad(38 * s, 30 * s, s > 0 ? 0 : Math.PI).pad(-38 * s, 30 * s, s > 0 ? 0 : Math.PI);
  }
  return {
    id: 'gully', name: 'Gully Street', blurb: 'Tight lanes, rooftop jumps', half: H, killY: -8, ...pick(b),
    crown: { x: 0, y: 0, z: 7 }, sky: { top: '#5fb9e8', low: '#ffe2b8', fog: '#f6d9bd', sun: '#fff0d2' },
  };
}

/** Rooftop terraces joined by planks. No walls at the edge, so the drop is a weapon too. */
function terrace(): Arena {
  const b = new Builder();
  const slab = (x: number, z: number, w: number, d: number, y: number, p: Paint) => b.box(x, z, w, d, y - 1.4, y, p);
  slab(0, 0, 34, 34, 0, 'floor');
  slab(-38, -8, 26, 40, 0, 'roof');
  slab(38, 8, 26, 40, 0, 'roof');
  slab(-8, 38, 40, 26, 0, 'floor');
  slab(8, -38, 40, 26, 0, 'floor');
  // Planks across the gaps.
  b.box(-21, 0, 9, 8, -0.5, 0, 'wood').box(21, 0, 9, 8, -0.5, 0, 'wood').box(0, 21, 8, 9, -0.5, 0, 'wood').box(0, -21, 8, 9, -0.5, 0, 'wood');
  b.box(-26.5, 27.5, 7, 7, -0.5, 0, 'wood', Math.PI / 4).box(26.5, -27.5, 7, 7, -0.5, 0, 'wood', Math.PI / 4);
  // Upper deck with four ramps up.
  b.box(0, 0, 11, 11, 0, 2.4, 'wallA');
  for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; b.ramp(Math.sin(a) * 9.5, Math.cos(a) * 9.5, 5.5, 8, 0, 2.4, 'wood', a); }
  // Stair rooms and parapets to hide behind.
  b.box(-44, -20, 7, 7, 0, 4, 'wallB').box(44, 20, 7, 7, 0, 4, 'wallC').box(-18, 44, 7, 6, 0, 4, 'wallC').box(18, -44, 7, 6, 0, 4, 'wallB');
  b.box(-38, 10.6, 14, 0.9, 0, 1.1, 'trim').box(38, -10.6, 14, 0.9, 0, 1.1, 'trim').box(10.6, 38, 0.9, 14, 0, 1.1, 'trim').box(-10.6, -38, 0.9, 14, 0, 1.1, 'trim');
  b.box(-37, -4, 5, 1, 0, 1.2, 'trim', 0.5).box(37, 4, 5, 1, 0, 1.2, 'trim', 0.5).box(-6, 37, 5, 1, 0, 1.2, 'trim', 1.1).box(6, -37, 5, 1, 0, 1.2, 'trim', 1.1);
  b.put('tank', -44, -20, { y: 4 }).put('tank', 44, 20, { y: 4 }).put('dish', -18, 44, { y: 4 }).put('dish', 18, -44, { y: 4 });
  b.put('laundry', -38, 2, { v: 16, y: 4.4 }).put('laundry', 38, -2, { v: 16, y: 4.4 });
  b.put('bunting', 0, 14, { v: 30, y: 6 }).put('bunting', 0, -14, { v: 30, y: 6 }).put('bulbs', -8, 32, { v: 36, y: 5 }).put('bulbs', 8, -32, { v: 36, y: 5 });
  for (const [x, z] of [[-15.5, -15.5], [15.5, 15.5], [-15.5, 15.5], [15.5, -15.5]]) b.put('pots', x, z);
  // The town far below.
  for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 66 + ((i * 17) % 40); b.put('building', Math.cos(a) * r, Math.sin(a) * r, { y: -30, s: 18 + ((i * 7) % 17), v: i % 5, rot: a }); }
  for (const s of [-1, 1]) {
    b.crate(0, 0, 2.4).crate(14 * s, 14 * s).crate(-14 * s, 14 * s).crate(40 * s, 0).crate(34 * s, 22 * s).crate(0, 41 * s).crate(-20 * s, 34 * s).crate(-46 * s, 4 * -s).crate(30 * s, 12 * s);
    b.spawn(44 * s, 8 * s).spawn(33 * s, 24 * s).spawn(-22 * s, 32 * s).spawn(4 * s, 47 * s).spawn(14 * s, -13 * s).spawn(34 * s, -7 * s);
    b.pad(-15.2 * s, 0, s > 0 ? Math.PI / 2 : -Math.PI / 2);
  }
  b.crates.splice(9, 1); // the middle crate was added twice
  return {
    id: 'terrace', name: 'Terrace', blurb: 'Open rooftops, mind the drop', half: 56, killY: -9, ...pick(b),
    crown: { x: 0, y: 2.4, z: 0 }, sky: { top: '#3f3a8c', low: '#ff9e7a', fog: '#e58f86', sun: '#ffd3a1' },
  };
}

/** Dockside with stacked containers, big ramps and water on two sides. */
function harbour(): Arena {
  const b = new Builder();
  b.box(0, 0, 76, 92, -3, 0, 'floor');
  // Piers over the water.
  b.box(-49, -22, 24, 13, -1, 0, 'wood').box(-49, 22, 24, 13, -1, 0, 'wood').box(-57, 0, 9, 34, -1, 0, 'wood');
  b.box(49, -22, 24, 13, -1, 0, 'wood').box(49, 22, 24, 13, -1, 0, 'wood').box(57, 0, 9, 34, -1, 0, 'wood');
  b.box(0, -46.75, 76, 1.5, 0, 3, 'wallA').box(0, 46.75, 76, 1.5, 0, 3, 'wallA');
  // Containers: low ones to drive over, tall ones to hide behind.
  const c = (x: number, z: number, r: number, h: number, p: Paint) => b.box(x, z, 5, 12, 0, h, p, r);
  c(-14, 0, 0, 2.8, 'wallB'); c(14, 0, 0, 2.8, 'wallC');
  c(-26, 32, Math.PI / 2, 5.6, 'wallA'); c(26, -32, Math.PI / 2, 5.6, 'wallB');
  c(-26, -32, 0.35, 2.8, 'wallC'); c(26, 32, 0.35, 2.8, 'wallA');
  c(-30, 0, 0, 5.6, 'wallC'); c(30, 0, 0, 5.6, 'wallA');
  // Jump line across the middle: up one container, fly the gap, land on the other.
  b.ramp(-14, 12, 5, 12, 0, 2.8, 'wood', 0).ramp(-14, -12, 5, 12, 0, 2.8, 'wood', Math.PI);
  b.ramp(14, 12, 5, 12, 0, 2.8, 'wood', 0).ramp(14, -12, 5, 12, 0, 2.8, 'wood', Math.PI);
  b.ramp(0, 26, 10, 8, 0, 2.2, 'metal', 0).ramp(0, -26, 10, 8, 0, 2.2, 'metal', Math.PI);
  b.box(0, 0, 3, 3, 0, 1, 'trim', Math.PI / 4);
  for (const [x, z] of [[-8, 38], [8, -38], [-34, 14], [34, -14]]) b.box(x, z, 2.4, 2.4, 0, 1.6, 'wood', 0.3);
  b.put('crane', -26, 32, { y: 5.6 }).put('lighthouse', 92, 58, { y: -4, s: 1.4 });
  b.put('boat', -50, 0, { y: -2.2, rot: 0.2, v: 0 }).put('boat', 50, 3, { y: -2.2, rot: 2.9, v: 1 }).put('boat', -76, 34, { y: -2.2, rot: 1.2, v: 2, s: 1.4 }).put('boat', 80, -30, { y: -2.2, rot: 0.7, v: 0, s: 1.4 });
  b.put('bunting', 0, 44, { v: 60, y: 6 }).put('bunting', 0, -44, { v: 60, y: 6 });
  for (const s of [-1, 1]) for (const x of [-34, -12, 12, 34]) b.put('pole', x, 45 * s);
  for (const [x, z] of [[-66, -60], [-40, -66], [44, 68], [70, 62], [-20, 70], [16, -70]]) b.put('palm', x, z, { y: -1.5, s: 1.6 });
  for (let i = -3; i <= 3; i++) b.put('building', i * 19, -62 - Math.abs(i % 2) * 5, { s: 9 + ((i * 5 + 20) % 6), v: (i + 6) % 5, rot: Math.PI / 2 }).put('building', i * 19 + 6, 62 + Math.abs(i % 2) * 5, { s: 8 + ((i * 3 + 20) % 6), v: (i + 8) % 5, rot: Math.PI / 2 });
  for (const s of [-1, 1]) {
    b.crate(14 * s, 0, 2.8).crate(0, 12 * s).crate(57 * s, 0).crate(49 * s, 22).crate(49 * s, -22).crate(22 * s, 41 * s).crate(-22 * s, 22 * s).crate(22 * s, 18 * s).crate(0, 38 * s);
    b.spawn(33 * s, 41 * s).spawn(-33 * s, 41 * s).spawn(57 * s, 12 * s).spawn(57 * s, -12 * s).spawn(12 * s, 32 * s).spawn(22 * s, -10 * s);
    b.pad(-22 * s, 8 * s, s > 0 ? 0 : Math.PI).pad(0, 36 * s, s > 0 ? 0 : Math.PI);
  }
  return {
    id: 'harbour', name: 'Harbour', blurb: 'Container jumps over the water', half: 62, killY: -2.4, ...pick(b),
    crown: { x: 0, y: 0, z: 6 }, sky: { top: '#2fa3c9', low: '#d9f3ee', fog: '#c5e8e6', sun: '#fff8e6' },
  };
}

function pick(b: Builder) {
  return { solids: b.solids, decor: b.decor, crates: b.crates, spawns: b.spawns, pads: b.pads };
}

export const ARENAS: Record<ArenaId, Arena> = { gully: gully(), terrace: terrace(), harbour: harbour() };
export const ARENA_IDS: ArenaId[] = ['gully', 'terrace', 'harbour'];

/** How far above its own wheels a kart can climb without a ramp. */
export const STEP = 0.55;

function rampTop(s: Solid, lz: number) {
  const t = Math.min(1, Math.max(0, 0.5 - lz / s.d));
  return s.y0 + (s.y1 - s.y0) * t;
}

/** Height of the highest surface at or just above `y`, or -Infinity over a drop. */
export function groundAt(a: Arena, x: number, z: number, y: number): number {
  let best = -Infinity;
  for (const s of a.solids) {
    const dx = x - s.x, dz = z - s.z;
    const lx = dx * s.cos - dz * s.sin, lz = dx * s.sin + dz * s.cos;
    if (Math.abs(lx) > s.w / 2 || Math.abs(lz) > s.d / 2) continue;
    const top = s.kind === 'ramp' ? rampTop(s, lz) : s.y1;
    if (top <= y + STEP && top > best) best = top;
  }
  return best;
}

/** True when a point is inside something solid. Used by shots. */
export function insideSolid(a: Arena, x: number, y: number, z: number): boolean {
  for (const s of a.solids) {
    if (y > s.y1 || y < s.y0) continue;
    const dx = x - s.x, dz = z - s.z;
    const lx = dx * s.cos - dz * s.sin, lz = dx * s.sin + dz * s.cos;
    if (Math.abs(lx) > s.w / 2 || Math.abs(lz) > s.d / 2) continue;
    if (s.kind === 'box' || y < rampTop(s, lz)) return true;
  }
  return false;
}

/** Pushes a circle out of every solid it overlaps at this height. Returns the push direction, if any. */
export function pushOut(a: Arena, p: { x: number; y: number; z: number }, r: number, height: number): { nx: number; nz: number } | null {
  let hit: { nx: number; nz: number } | null = null;
  for (const s of a.solids) {
    if (p.y + STEP >= s.y1 || p.y + height <= s.y0) continue;
    const dx = p.x - s.x, dz = p.z - s.z;
    let lx = dx * s.cos - dz * s.sin, lz = dx * s.sin + dz * s.cos;
    const hw = s.w / 2, hd = s.d / 2;
    if (Math.abs(lx) > hw + r || Math.abs(lz) > hd + r) continue;
    const cx = Math.max(-hw, Math.min(hw, lx)), cz = Math.max(-hd, Math.min(hd, lz));
    if (s.kind === 'ramp' && rampTop(s, cz) <= p.y + STEP) continue;
    let ox = lx - cx, oz = lz - cz;
    const dist = Math.hypot(ox, oz);
    if (dist >= r) continue;
    let push: number;
    if (dist > 1e-6) {
      ox /= dist; oz /= dist; push = r - dist;
    } else {
      // Centre is inside: leave by the nearest side.
      const px = hw - Math.abs(lx), pz = hd - Math.abs(lz);
      if (px < pz) { ox = Math.sign(lx) || 1; oz = 0; push = px + r; } else { ox = 0; oz = Math.sign(lz) || 1; push = pz + r; }
    }
    const nx = ox * s.cos + oz * s.sin, nz = -ox * s.sin + oz * s.cos;
    p.x += nx * push;
    p.z += nz * push;
    hit = { nx, nz };
  }
  return hit;
}
