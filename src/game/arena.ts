/**
 * Arenas are plain data: solid boxes and ramps to drive on or bump into, plus
 * decoration that only the 3D view reads. y is up, metres throughout.
 */
import type { ArenaId } from './types';

/** 'none' is solid but not drawn, for things like trees that the decoration draws. */
export type Paint = 'road' | 'floor' | 'grass' | 'hedge' | 'wallA' | 'wallB' | 'wallC' | 'trim' | 'wood' | 'metal' | 'water' | 'roof' | 'dark' | 'none';

export interface Solid {
  /** A mound is a round hill with a flat top: w is its width at the ground, d its width at the top. */
  kind: 'box' | 'ramp' | 'mound';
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
  kind: 'palm' | 'tank' | 'awning' | 'bulbs' | 'laundry' | 'pole' | 'stall' | 'boat' | 'crane' | 'dish' | 'pots' | 'bunting' | 'building' | 'container' | 'lighthouse' | 'sign' | 'elephant' | 'ferris' | 'canopy' | 'umbrella' | 'bush' | 'hill' | 'houseboat' | 'arch' | 'bus' | 'lamp' | 'rail' | 'line' | 'dash' | 'zebra' | 'tyres';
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
  /** Where each team keeps its flag. */
  bases: [{ x: number; y: number; z: number }, { x: number; y: number; z: number }];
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
  mound(x: number, z: number, wide: number, top: number, h: number, paint: Paint) {
    this.solids.push({ kind: 'mound', x, z, w: wide, d: top, y0: 0, y1: h, rot: 0, cos: 1, sin: 0, paint });
    return this;
  }
  /** Ground that curls up towards a wall. `a` points outwards the way a ramp's turn does. */
  bank(x: number, z: number, long: number, a: number, paint: Paint) {
    const sx = -Math.sin(a), sz = -Math.cos(a);
    // Three strips, each steeper than the last, going out from x, z.
    for (const [at, run, lo, hi] of [[1.75, 3.5, 0, 0.6], [5, 3, 0.6, 1.8], [7.6, 2.2, 1.8, 3.4]]) {
      this.ramp(x + sx * at, z + sz * at, long, run + 0.02, lo, hi, paint, a);
      if (lo) this.box(x + sx * at, z + sz * at, long, run, 0, lo, paint, a);
    }
    return this;
  }
  /** A tree or pole you can bump into. */
  tree(kind: Decor['kind'], x: number, z: number, o: Partial<Decor> = {}) {
    const y = o.y ?? 0;
    return this.box(x, z, 0.8, 0.8, y, y + 5, 'none').put(kind, x, z, o);
  }
  put(kind: Decor['kind'], x: number, z: number, o: Partial<Decor> = {}) {
    const d: Decor = { kind, x, z, y: 0, rot: 0, s: 1, v: 0, ...o };
    // Strings sag more the longer they are. Keep the lowest point clear of the camera.
    if (kind === 'bulbs' || kind === 'bunting') d.y = Math.max(d.y, 7.4 + d.v * 0.05);
    else if (kind === 'laundry') d.y = Math.max(d.y, 8);
    this.decor.push(d);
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

/** Lanes between painted houses, a tea-stall square in the middle, raised roofs to jump from. */
function gully(): Arena {
  const b = new Builder();
  const H = 64;
  b.box(0, 0, H * 2, H * 2, -2, 0, 'road');
  // Compound wall around the edge.
  b.box(0, -H - 0.75, H * 2 + 3, 1.5, 0, 3, 'wallB').box(0, H + 0.75, H * 2 + 3, 1.5, 0, 3, 'wallB');
  b.box(-H - 0.75, 0, 1.5, H * 2, 0, 3, 'wallC').box(H + 0.75, 0, 1.5, H * 2, 0, 3, 'wallC');
  // Everything comes in pairs, turned half way round, so neither side has it better.
  for (const s of [-1, 1]) {
    const back = s > 0 ? Math.PI : 0, front = Math.PI - back;
    b.box(48.5 * s, 24.5 * s, 17, 15, 0, 6, 'wallA').box(24.5 * s, 48.5 * s, 15, 17, 0, 5, 'wallC').box(48.5 * s, 48.5 * s, 17, 17, 0, 6.5, 'wallB');
    b.box(24.5 * s, -24.5 * s, 15, 15, 0, 5.5, 'wallB').box(48.5 * s, -24.5 * s, 17, 15, 0, 4.5, 'wallA').box(48.5 * s, -48.5 * s, 17, 17, 0, 6, 'wallC');
    // A low roof reached from the square, with a drop into the lane behind.
    b.box(24.5 * s, 27.5 * s, 15, 9, 0, 2.6, 'roof').ramp(24.5 * s, 18 * s, 8, 10, 0, 2.6, 'wood', back);
    // The long roof up the main street.
    b.box(0, 38 * s, 13, 12, 0, 2.6, 'roof').ramp(0, 25.5 * s, 10, 13, 0, 2.6, 'wood', back).ramp(0, 50.5 * s, 10, 13, 0, 2.6, 'wood', front);
    // Market yard with low walls to weave through.
    b.box(20.5 * s, -44 * s, 5, 1, 0, 1.2, 'wallC').box(29 * s, -53 * s, 5, 1, 0, 1.2, 'wallA').box(24.5 * s, -48.5 * s, 1, 4, 0, 1.2, 'wallB');
    // Side streets: a planted strip, and a parked bus.
    b.box(36 * s, 5 * s, 9, 1.6, 0, 1, 'trim').box(40 * s, -7 * s, 9, 2.8, 0, 3, 'none').put('bus', 40 * s, -7 * s, { v: s > 0 ? 0 : 1 });
    for (const [x, z, r] of [[13, 7, 0], [13, -7, Math.PI / 2]] as const) b.box(x * s, z * s, 4.5, 1, 0, 1.2, 'wallC', r);
    b.crate(0, 38 * s, 2.6).crate(24.5 * s, 28 * s, 2.6).crate(36 * s, 24 * s).crate(36 * s, -24 * s).crate(24.5 * s, -56 * s).crate(60 * s, 26 * s).crate(60 * s, -26 * s).crate(24 * s, 60.5 * s).crate(46 * s, 1 * s).crate(12 * s, -14 * s).crate(36 * s, 48 * s).crate(20 * s, 0);
    b.spawn(60 * s, 60 * s).spawn(60 * s, -60 * s).spawn(60 * s, 11 * s).spawn(60 * s, -11 * s).spawn(12 * s, 60 * s).spawn(-12 * s, 60 * s).spawn(36 * s, 36 * s).spawn(36 * s, -36 * s);
    b.pad(60 * s, 42 * s, back - Math.PI).pad(12 * s, -38 * s, front);
    b.put('tank', 46 * s, 22 * s, { y: 6 }).put('tank', 51 * s, -51 * s, { y: 6 }).put('stall', -61.5 * s, 18 * s, { rot: (s * Math.PI) / 2, v: s > 0 ? 0 : 1, text: s > 0 ? 'CHAYA' : 'TYRES' });
    for (const [x, z, r, v] of [[16.4, -24.5, -Math.PI / 2, 1], [32.6, -24.5, Math.PI / 2, 2], [39.4, 24.5, -Math.PI / 2, 0], [39.4, -48.5, -Math.PI / 2, 2]] as const) b.put('awning', x * s, z * s, { rot: s > 0 ? r : r + Math.PI, v, y: 2.7 });
    b.put('bulbs', 0, 16 * s, { v: 36, y: 6 }).put('bunting', 0, 38 * s, { v: 34, y: 7 }).put('bunting', 0, 57 * s, { v: 34, y: 7 }).put('laundry', 48.5 * s, 36.5 * s, { v: 15, y: 5 }).put('laundry', 24.5 * s, -36.5 * s, { v: 14, y: 5 });
    b.put('bulbs', 36 * s, 0, { v: 30, y: 6, rot: Math.PI / 2 }).tree('lamp', 18 * s, 14 * s).tree('lamp', 18 * s, -14 * s).tree('lamp', 33 * s, 57.5 * s).tree('lamp', 33 * s, -57.5 * s);
    for (const [x, z] of [[62, 34], [-20, 62.5], [62, -40]]) b.put('pots', x * s, z * s, { rot: Math.abs(x) > 60 ? Math.PI / 2 : 0 });
  }
  // Painted road: edge lines round every block, a dashed middle, and zebra crossings into the square.
  for (const s of [-1, 1]) for (const t of [-1, 1]) {
    for (const x of [15.4, 33.6, 38.4, 58.6]) b.put('line', x * s, 37 * t, { v: 43, rot: Math.PI / 2 });
    for (const z of [15.4, 33.2, 38.6, 58.6]) b.put('line', 37 * s, z * t, { v: 43 });
    b.put('dash', 61.4 * s, 31 * t, { v: 54, rot: Math.PI / 2 }).put('dash', 31 * s, 61.4 * t, { v: 54 }).put('dash', 36 * s, 38 * t, { v: 40, rot: Math.PI / 2 });
  }
  for (const s of [-1, 1]) b.put('zebra', 24 * s, 0, { v: 26 }).put('dash', 46 * s, 0, { v: 22 }).put('tyres', 11 * s, 16 * s, { v: 14, rot: 0.6 }).put('tyres', 59 * s, 52 * s, { v: 16, rot: 1.9 }).put('tyres', 36 * s, -12 * s, { v: 12, rot: 1.4 });
  // Square: a round-ish plinth with a banyan.
  b.box(0, 0, 5, 5, 0, 1.3, 'trim').box(0, 0, 5, 5, 0, 1.3, 'trim', Math.PI / 4).put('palm', 0, 0, { y: 1.3, s: 1.5 });
  for (let i = 0; i < 4; i++) for (let k = -3; k <= 3; k++) {
    const a = (i * Math.PI) / 2, o = k * 21 + (i % 2) * 6, r = H + 11 + ((k * 7 + i * 3 + 21) % 4);
    b.put('building', Math.cos(a) * r - Math.sin(a) * o, Math.sin(a) * r + Math.cos(a) * o, { s: 8 + ((i * 5 + k * 3 + 20) % 7), v: (i + k + 10) % 5, rot: a });
  }
  return {
    id: 'gully', name: 'Gully Street', blurb: 'Lanes, corners, rooftop jumps', half: H, killY: -8, ...pick(b),
    crown: { x: 0, y: 0, z: 8 }, bases: [{ x: -58, y: 0, z: 0 }, { x: 58, y: 0, z: 0 }], sky: { top: '#5fb9e8', low: '#ffe2b8', fog: '#f6d9bd', sun: '#fff0d2' },
  };
}

/** Rooftop terraces joined by planks. No walls at the edge, so the drop is a weapon too. */
function terrace(): Arena {
  const b = new Builder();
  const slab = (x: number, z: number, w: number, d: number, y: number, p: Paint) => b.box(x, z, w, d, y - 1.4, y, p);
  slab(0, 0, 46, 46, 0, 'floor');
  // Upper deck with four ramps up.
  b.box(0, 0, 14, 14, 0, 2.4, 'wallA');
  for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; b.ramp(Math.sin(a) * 12.5, Math.cos(a) * 12.5, 7, 11, 0, 2.4, 'wood', a); }
  for (const s of [-1, 1]) {
    slab(54 * s, 12 * s, 38, 54, 0, 'roof');
    slab(-12 * s, 54 * s, 54, 38, 0, 'floor');
    // Planks across the gaps.
    b.box(29 * s, 0, 14, 9, -0.5, 0, 'wood').box(0, 29 * s, 9, 14, -0.5, 0, 'wood').box(29 * s, 17 * s, 14, 6.5, -0.5, 0, 'wood').box(-17 * s, 29 * s, 6.5, 14, -0.5, 0, 'wood').box(37 * s, -25 * s, 8.5, 22, -0.5, 0, 'wood');
    // Stair rooms, parapets and a second low deck.
    b.box(64 * s, 30 * s, 9, 9, 0, 4, 'wallC').box(-28 * s, 65 * s, 9, 8, 0, 4, 'wallB');
    b.box(56 * s, -14.4 * s, 20, 0.9, 0, 1.1, 'trim').box(14.4 * s, 58 * s, 0.9, 20, 0, 1.1, 'trim').box(72.4 * s, 4 * s, 0.9, 22, 0, 1.1, 'trim').box(-6 * s, 72.4 * s, 22, 0.9, 0, 1.1, 'trim');
    b.box(52 * s, 6 * s, 6, 1, 0, 1.2, 'trim', 0.5).box(-6 * s, 52 * s, 6, 1, 0, 1.2, 'trim', 1.1);
    b.box(47 * s, 32 * s, 9, 8, 0, 2, 'wallB').ramp(47 * s, 22.5 * s, 7, 11, 0, 2, 'wood', s > 0 ? Math.PI : 0);
    b.put('tank', 64 * s, 30 * s, { y: 4 }).put('dish', -28 * s, 65 * s, { y: 4 }).put('laundry', 60 * s, -4 * s, { v: 18, y: 4.4 });
    b.put('bunting', 0, 18.5 * s, { v: 40, y: 6 }).put('bulbs', -12 * s, 44 * s, { v: 46, y: 5 }).put('bulbs', 44 * s, 12 * s, { v: 46, y: 5, rot: Math.PI / 2 });
    b.put('pots', 21 * s, 21 * s).put('pots', -21 * s, 21 * s).put('pots', 70 * s, -10 * s, { rot: Math.PI / 2 });
    b.crate(19 * s, 14 * s).crate(-19 * s, 14 * s).crate(58 * s, 14 * s).crate(47 * s, 33 * s, 2).crate(0, 60 * s).crate(-28 * s, 50 * s).crate(66 * s, -2 * s).crate(41 * s, 5 * s).crate(-34 * s, 64 * s).crate(8 * s, 44 * s).crate(29 * s, 0);
    b.spawn(62 * s, 10 * s).spawn(40 * s, 34 * s).spawn(-32 * s, 44 * s).spawn(6 * s, 66 * s).spawn(19 * s, -18 * s).spawn(48 * s, -8 * s).spawn(68 * s, 20 * s).spawn(-18 * s, 56 * s);
    b.pad(-20.5 * s, 0, s > 0 ? Math.PI / 2 : -Math.PI / 2);
  }
  b.crate(0, 0, 2.4);
  // The town far below.
  for (let i = 0; i < 30; i++) { const a = i * 2.4, r = 92 + ((i * 17) % 46); b.put('building', Math.cos(a) * r, Math.sin(a) * r, { y: -30, s: 18 + ((i * 7) % 17), v: i % 5, rot: a }); }
  return {
    id: 'terrace', name: 'Terrace', blurb: 'Open rooftops, mind the drop', half: 76, killY: -9, ...pick(b),
    crown: { x: 0, y: 2.4, z: 0 }, bases: [{ x: -66, y: 0, z: -14 }, { x: 66, y: 0, z: 14 }], sky: { top: '#3f3a8c', low: '#ff9e7a', fog: '#e58f86', sun: '#ffd3a1' },
  };
}

/** Dockside with stacked containers, big ramps and water on two sides. */
function harbour(): Arena {
  const b = new Builder();
  b.box(0, 0, 104, 126, -3, 0, 'floor').box(0, 0, 3.4, 3.4, 0, 1, 'trim', Math.PI / 4);
  // Containers: low ones to drive over, tall ones to hide behind.
  const c = (x: number, z: number, r: number, h: number, p: Paint) => b.box(x, z, 5, 12, 0, h, p, r);
  for (const s of [-1, 1]) {
    const back = s > 0 ? Math.PI : 0, front = Math.PI - back, P = (i: number): Paint => (['wallA', 'wallB', 'wallC'] as Paint[])[(i + (s > 0 ? 1 : 0)) % 3];
    b.box(0, 63.75 * s, 104, 1.5, 0, 3, 'wallA');
    // Piers over the water.
    b.box(67 * s, -30 * s, 32, 15, -1, 0, 'wood').box(67 * s, 30 * s, 32, 15, -1, 0, 'wood').box(78 * s, 0, 11, 48, -1, 0, 'wood');
    // Jump line across the middle: up, over the container, and down the other side.
    c(18 * s, 0, 0, 2.8, P(1)); b.ramp(18 * s, 13 * s, 5, 14, 0, 2.8, 'wood', front).ramp(18 * s, -13 * s, 5, 14, 0, 2.8, 'wood', back);
    c(38 * s, 0, 0, 5.6, P(2)); c(-34 * s, 46 * s, Math.PI / 2, 5.6, P(0)); c(34 * s, 46 * s, 0.35, 2.8, P(2)); c(44 * s, 18 * s, 0, 2.8, P(0)); c(-6 * s, 52 * s, Math.PI / 2, 2.8, P(1)); c(-44 * s, 24 * s, 0, 5.6, P(1)); c(28 * s, 27 * s, Math.PI / 2, 2.8, P(1));
    b.ramp(0, 34 * s, 12, 11, 0, 2.3, 'metal', front);
    for (const [x, z] of [[-10, 24], [46, -46], [-20, 57]]) b.box(x * s, z * s, 2.4, 2.4, 0, 1.6, 'wood', 0.3);
    b.put('bunting', 0, 60 * s, { v: 80, y: 6 });
    for (const x of [-48, -16, 16, 48]) b.tree('lamp', x * s, 61 * s);
    b.put('boat', 66 * s, 2 * s, { y: -2.2, rot: 0.2 + back, v: s > 0 ? 0 : 1 }).put('boat', 104 * s, -36 * s, { y: -2.2, rot: 1.2, v: 2, s: 1.4 });
    b.crate(18 * s, 0, 2.8).crate(0, 14 * s).crate(78 * s, 0).crate(67 * s, 30 * s).crate(67 * s, -30 * s).crate(28 * s, 56 * s).crate(-28 * s, 32 * s).crate(30 * s, 12 * s).crate(0, 46 * s).crate(-48 * s, 40 * s).crate(46 * s, 32 * s);
    b.spawn(47 * s, 57 * s).spawn(-47 * s, 57 * s).spawn(78 * s, 17 * s).spawn(78 * s, -17 * s).spawn(14 * s, 44 * s).spawn(28 * s, -14 * s).spawn(48 * s, 4 * s).spawn(-16 * s, 34 * s);
    b.pad(-28 * s, 12 * s, back - Math.PI).pad(0, 57 * s, back - Math.PI);
  }
  for (const s of [-1, 1]) for (const x of [-26, 0, 26]) b.put('dash', x, 58 * s, { v: 22 });
  for (const s of [-1, 1]) b.put('line', 50.4 * s, 0, { v: 118, rot: Math.PI / 2 }).put('dash', 27 * s, 0, { v: 60, rot: Math.PI / 2 }).put('tyres', 10 * s, 22 * s, { v: 18, rot: 1.2 }).put('tyres', -40 * s, 8 * s, { v: 14, rot: 0.3 });
  b.put('crane', -34, 46, { y: 5.6 }).put('lighthouse', 122, 78, { y: -4, s: 1.5 });
  for (const [x, z] of [[-86, -80], [-56, -88], [58, 90], [92, 84], [-26, 92], [20, -92]]) b.put('palm', x, z, { y: -1.5, s: 1.6 });
  for (let i = -3; i <= 3; i++) b.put('building', i * 19, -80 - Math.abs(i % 2) * 5, { s: 9 + ((i * 5 + 20) % 6), v: (i + 6) % 5, rot: Math.PI / 2 }).put('building', i * 19 + 6, 80 + Math.abs(i % 2) * 5, { s: 8 + ((i * 3 + 20) % 6), v: (i + 8) % 5, rot: Math.PI / 2 });
  return {
    id: 'harbour', name: 'Harbour', blurb: 'Container jumps over the water', half: 86, killY: -2.4, ...pick(b),
    crown: { x: 0, y: 0, z: 7 }, bases: [{ x: -78, y: 0, z: 6 }, { x: 78, y: 0, z: -6 }], sky: { top: '#2fa3c9', low: '#d9f3ee', fog: '#c5e8e6', sun: '#fff8e6' },
  };
}

/** Temple festival ground: wide and open, with curved banks round the edge and elephants lined up. */
function maidan(): Arena {
  const b = new Builder();
  const W = 66, D = 56;
  b.box(0, 0, W * 2 + 2, D * 2 + 2, -2, 0, 'floor');
  b.box(0, -D - 0.75, W * 2 + 3, 1.5, 0, 5, 'wallC').box(0, D + 0.75, W * 2 + 3, 1.5, 0, 5, 'wallC').box(-W - 0.75, 0, 1.5, D * 2, 0, 5, 'wallB').box(W + 0.75, 0, 1.5, D * 2, 0, 5, 'wallB');
  b.bank(0, -D + 8.7, W * 2, 0, 'grass').bank(0, D - 8.7, W * 2, Math.PI, 'grass').bank(-W + 8.7, 0, D * 2, Math.PI / 2, 'grass').bank(W - 8.7, 0, D * 2, -Math.PI / 2, 'grass');
  // The stage, with a ramp up each side and a canopy over it.
  b.box(0, 0, 18, 13, 0, 2.2, 'wallA');
  for (const [x, z, w, a] of [[0, 12, 10, 0], [0, -12, 10, Math.PI], [14.5, 0, 8, Math.PI / 2], [-14.5, 0, 8, -Math.PI / 2]]) b.ramp(x, z, w, 11, 0, 2.2, 'wood', a);
  for (const [x, z] of [[8, 5.5], [-8, 5.5], [8, -5.5], [-8, -5.5]]) b.box(x, z, 0.8, 0.8, 2.2, 7, 'trim');
  b.put('canopy', 0, 0, { y: 7 });
  for (const s of [-1, 1]) {
    b.mound(38 * s, -22 * s, 24, 7, 2.8, 'grass').mound(36 * s, 24 * s, 17, 4, 1.9, 'grass');
    // Five elephants a side, facing the stage.
    for (const x of [-18, -9, 0, 9, 18]) b.box(x, 31 * s, 2.6, 4.8, 0, 3.6, 'none').put('elephant', x, 31 * s, { rot: s > 0 ? 0 : Math.PI, v: Math.abs(x) });
    for (const [x, z, v] of [[-24, 13, 0], [24, 13, 1], [-52, 18, 2], [52, -34, 1]] as const) b.tree('umbrella', x * s, z * s, { v });
    b.box(-50 * s, 36 * s, 5, 2.4, 0, 3, 'none').put('stall', -50 * s, 36 * s, { rot: s > 0 ? Math.PI : 0, v: s > 0 ? 0 : 1, text: s > 0 ? 'SWEETS' : 'BALLOONS' });
    b.box(20 * s, -20 * s, 6, 1, 0, 1.1, 'trim', 0.7).box(-30 * s, 9 * s, 1, 6, 0, 1.1, 'trim');
    b.put('bunting', 0, 41 * s, { v: 90, y: 8 }).put('bulbs', 32 * s, 0, { v: 70, y: 8, rot: Math.PI / 2 }).put('arch', 0, 54 * s, { rot: s > 0 ? Math.PI : 0 });
    b.crate(6 * s, 0, 2.2).crate(38 * s, -22 * s, 2.8).crate(36 * s, 24 * s, 1.9).crate(13.5 * s, 31 * s).crate(-13.5 * s, 31 * s).crate(26 * s, 4 * s).crate(52 * s, 8 * s).crate(-46 * s, 26 * s).crate(20 * s, 42 * s).crate(-24 * s, 42 * s).crate(14 * s, -20 * s).crate(52 * s, -10 * s);
    b.spawn(50 * s, 38 * s).spawn(-40 * s, 41 * s).spawn(53 * s, 0).spawn(26 * s, -40 * s).spawn(0, 42 * s).spawn(22 * s, 20 * s).spawn(-34 * s, 10 * s).spawn(54 * s, -20 * s);
    b.pad(46 * s, 12 * s, s > 0 ? 0 : Math.PI).pad(-10 * s, 42 * s, s > 0 ? Math.PI / 2 : -Math.PI / 2);
  }
  for (const s of [-1, 1]) b.put('tyres', 30 * s, 10 * s, { v: 20, rot: 0.5 }).put('tyres', -20 * s, 22 * s, { v: 16, rot: 2.2 });
  b.put('ferris', 84, -46, { rot: -0.9, s: 1.3 });
  for (const [x, z] of [[-80, -40], [-84, 10], [-78, 52], [30, -70], [-30, -72], [40, 72], [80, 30]]) b.put('palm', x, z, { s: 2 });
  for (let i = 0; i < 18; i++) { const a = i * 2.4, r = 96 + ((i * 13) % 26); b.put('building', Math.cos(a) * r, Math.sin(a) * r, { s: 7 + ((i * 7) % 6), v: i % 5, rot: a }); }
  return {
    id: 'maidan', name: 'Pooram Ground', blurb: 'Wide open, curved banks to ride', half: 68, killY: -8, ...pick(b),
    crown: { x: 0, y: 2.2, z: 0 }, bases: [{ x: -54, y: 0, z: -2 }, { x: 54, y: 0, z: 2 }], sky: { top: '#3d8fd6', low: '#ffe9b0', fog: '#f3dcae', sun: '#fff4d0' },
  };
}

/** Tea estate on three levels: a valley, two shelves joined by a bridge, and a hilltop on each side. */
function tea(): Arena {
  const b = new Builder();
  const H = 66;
  b.box(0, 0, H * 2 + 2, H * 2 + 2, -2, 0, 'grass');
  for (const [x, z, w, d] of [[0, -H - 0.75, H * 2 + 3, 1.5], [0, H + 0.75, H * 2 + 3, 1.5], [-H - 0.75, 0, 1.5, H * 2], [H + 0.75, 0, 1.5, H * 2]]) b.box(x, z, w, d, 0, 7.6, 'wallC');
  // The bridge between the shelves. The valley road runs underneath.
  b.box(0, 0, 50, 9, 2.55, 3, 'wood').put('rail', 0, 4.4, { y: 3, v: 50 }).put('rail', 0, -4.4, { y: 3, v: 50 });
  for (const s of [-1, 1]) {
    const back = s > 0 ? Math.PI : 0, front = Math.PI - back, out = s > 0 ? -Math.PI / 2 : Math.PI / 2;
    b.box(45 * s, 0, 42, H * 2, 0, 3, 'grass');
    // Two roads up from the valley, and one more up to the hilltop.
    b.ramp(16.5 * s, 28 * s, 12, 15.2, 0, 3, 'road', out).ramp(16.5 * s, -34 * s, 12, 15.2, 0, 3, 'road', out);
    b.box(53 * s, 38 * s, 26, 36, 3, 6, 'grass').ramp(53 * s, 12.5 * s, 11, 15.2, 3, 6, 'road', back);
    b.ramp(35 * s, 46 * s, 10, 10.2, 3, 6, 'road', out);
    // Rows of tea to weave between.
    const row = (x: number, z: number, w: number, y: number, r = 0) => b.box(x * s, z * s, w, 1.5, y, y + 1, 'hedge', r).put('bush', x * s, z * s, { y: y + 1, v: w, rot: r });
    for (const z of [-20, -28, -36]) row(48, z, 16, 3); row(36, -52, 12, 3); row(54, -52, 10, 3); row(33, 12, 10, 3, Math.PI / 2);
    row(-9, 14, 9, 0); row(8, 14, 5, 0, Math.PI / 2); row(-6, 46, 10, 0); row(56, 47, 12, 6); row(56, 30, 9, 6);
    b.box(0, 58 * s, 15, 9, 0, 5, 'wallA').put('sign', 0, (58 - 4.6) * s, { y: 3.6, rot: s > 0 ? Math.PI : 0, text: s > 0 ? 'TEA FACTORY' : 'HILL VIEW' });
    b.tree('lamp', 26 * s, 8 * s, { y: 3 }).tree('lamp', 26 * s, -20 * s, { y: 3 }).tree('palm', 14 * s, 50 * s, { s: 1.2 }).tree('umbrella', 62 * s, -8 * s, { y: 3, v: s > 0 ? 0 : 1 });
    b.crate(0, 20 * s).crate(17 * s, 14 * s).crate(-14 * s, 45 * s).crate(12 * s, 0, 3).crate(48 * s, -24 * s, 3).crate(48 * s, -32 * s, 3).crate(60 * s, -44 * s, 3).crate(34 * s, 24 * s, 3).crate(47 * s, 38 * s, 6).crate(60 * s, 54 * s, 6).crate(28 * s, 60 * s, 3).crate(60 * s, 4 * s, 3).crate(28 * s, -44 * s, 3);
    b.spawn(4 * s, 48 * s).spawn(-18 * s, 52 * s).spawn(17 * s, 12 * s).spawn(60 * s, -60 * s, 3).spawn(30 * s, -60 * s, 3).spawn(42 * s, 4 * s, 3).spawn(44 * s, 52 * s, 6).spawn(30 * s, 34 * s, 3);
    b.pad(0, 36 * s, back - Math.PI).pad(62 * s, -30 * s, front, 3);
  }
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, r = 118 + ((i * 37) % 30); b.put('hill', Math.cos(a) * r, Math.sin(a) * r, { y: -4, s: 30 + ((i * 11) % 16), v: i % 3 }); }
  return {
    id: 'tea', name: 'Tea Hills', blurb: 'Three levels and a bridge', half: H + 2, killY: -8, ...pick(b),
    crown: { x: 0, y: 3, z: 0 }, bases: [{ x: -60, y: 3, z: 50 }, { x: 60, y: 3, z: -50 }], sky: { top: '#6fb7dc', low: '#e8f3df', fog: '#d3e6d8', sun: '#fffbe0' },
  };
}

/** Islands in the backwaters, joined by low bridges and a moored houseboat. */
function backwater(): Arena {
  const b = new Builder();
  const isle = (x: number, z: number, w: number, d: number) => b.box(x, z, w, d, -3, 0, 'grass');
  isle(0, 0, 44, 42);
  b.mound(0, 0, 21, 7, 2.4, 'floor');
  for (const s of [-1, 1]) {
    const back = s > 0 ? Math.PI : 0, east = s > 0 ? -Math.PI / 2 : Math.PI / 2;
    isle(48 * s, 42 * s, 42, 36); isle(48 * s, -42 * s, 42, 36); isle(68 * s, 0, 24, 26);
    // Bridges out to the far islands, humped ones between the corners.
    b.box(39 * s, 0, 36, 9, -0.5, 0, 'wood').box(62 * s, 18.5 * s, 9, 13, -0.5, 0, 'wood').box(62 * s, -18.5 * s, 9, 13, -0.5, 0, 'wood');
    b.box(24.5 * s, 22.5 * s, 13, 9, -0.5, 0, 'wood', -Math.PI / 4).box(24.5 * s, -22.5 * s, 13, 9, -0.5, 0, 'wood', Math.PI / 4);
    b.ramp(-21 * s, 42 * s, 9, 14.2, 0, 2, 'wood', s > 0 ? -Math.PI / 2 : Math.PI / 2).ramp(21 * s, 42 * s, 9, 14.2, 0, 2, 'wood', s > 0 ? Math.PI / 2 : -Math.PI / 2).box(0, 42 * s, 28, 9, -0.5, 2, 'wood');
    for (const e of [-1, 1]) b.box(8.6 * e, 25 * s, 7, 6.6, 0, 3, 'none');
    b.put('rail', 39 * s, 4.4, { v: 32 }).put('rail', 39 * s, -4.4, { v: 32 }).put('rail', 0, 46.4 * s, { y: 2, v: 28 }).put('rail', -9 * s, 37.6 * s, { y: 2, v: 9 }).put('rail', 9 * s, 37.6 * s, { y: 2, v: 9 });
    // The houseboat is a way up to the high bridge.
    b.box(0, 24 * s, 9, 8, -1, 0.35, 'wood').ramp(0, 33 * s, 8, 10.2, 0.35, 2, 'wood', back).put('houseboat', 0, 25 * s, { y: -1.4, v: s > 0 ? 0 : 1 });
    b.mound(52 * s, 46 * s, 16, 5, 1.9, 'floor').box(50 * s, -46 * s, 12, 9, 0, 4.6, 'wallA').box(36 * s, -34 * s, 6, 1, 0, 1.1, 'trim', 0.5).box(38 * s, 34 * s, 1, 6, 0, 1.1, 'trim', 0.4);
    b.box(68 * s, 9.5 * s, 8, 1, 0, 1.1, 'trim');
    for (const [x, z] of [[17, -16], [-17, -16], [65, 57], [31, 56], [31, -56], [66, -30], [77, -10], [66, 28]]) b.tree('palm', x * s, z * s, { s: 1.1, rot: x + z });
    b.put('pots', 50 * s, -52 * s).put('boat', 24 * s, 62 * s, { y: -2.2, rot: 1.4, v: s > 0 ? 0 : 2 }).put('boat', 96 * s, -26 * s, { y: -2.2, rot: 0.4, v: 1, s: 1.3 }).put('bulbs', 48 * s, 26 * s, { v: 36, y: 5 });
    b.crate(0, 42 * s, 2).crate(68 * s, 0).crate(39 * s, 0).crate(52 * s, 46 * s, 1.9).crate(34 * s, 50 * s).crate(62 * s, 34 * s).crate(38 * s, -48 * s).crate(60 * s, -34 * s).crate(16 * s, 8 * s).crate(-16 * s, 8 * s).crate(48 * s, -30 * s).crate(0, 24 * s, 0.35);
    b.spawn(60 * s, 56 * s).spawn(34 * s, 40 * s).spawn(62 * s, -54 * s).spawn(34 * s, -42 * s).spawn(76 * s, 4 * s).spawn(17 * s, 0).spawn(6 * s, -17 * s).spawn(48 * s, 32 * s);
    b.pad(24 * s, 0, east);
  }
  b.crate(0, 0, 2.4);
  for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 104 + ((i * 17) % 30); b.put('palm', Math.cos(a) * r, Math.sin(a) * r, { y: -1.5, s: 1.7 + (i % 3) * 0.3, rot: i }); }
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2 + 0.2, r = 132; b.put('hill', Math.cos(a) * r, Math.sin(a) * r, { y: -9, s: 24 + ((i * 7) % 12), v: i % 3 }); }
  return {
    id: 'backwater', name: 'Backwaters', blurb: 'Islands, bridges and a houseboat', half: 82, killY: -2.4, ...pick(b),
    crown: { x: 0, y: 2.4, z: 0 }, bases: [{ x: -72, y: 0, z: 0 }, { x: 72, y: 0, z: 0 }], sky: { top: '#4b9fd0', low: '#ffe3bd', fog: '#e3dcc3', sun: '#fff1cf' },
  };
}

function pick(b: Builder) {
  return { solids: b.solids, decor: b.decor, crates: b.crates, spawns: b.spawns, pads: b.pads };
}

export const ARENAS: Record<ArenaId, Arena> = { gully: gully(), terrace: terrace(), harbour: harbour(), maidan: maidan(), tea: tea(), backwater: backwater() };
export const ARENA_IDS: ArenaId[] = ['gully', 'terrace', 'harbour', 'maidan', 'tea', 'backwater'];

/** How far above its own wheels a kart can climb without a ramp. */
export const STEP = 0.55;

function rampTop(s: Solid, lz: number) {
  const t = Math.min(1, Math.max(0, 0.5 - lz / s.d));
  return s.y0 + (s.y1 - s.y0) * t;
}
function moundTop(s: Solid, dist: number) {
  const t = Math.min(1, Math.max(0, (s.w / 2 - dist) / (s.w / 2 - s.d / 2)));
  return s.y0 + (s.y1 - s.y0) * t;
}

/** The big maps have a hundred solids or more, so each square of ground remembers which ones touch it. */
const TILE = 8, REACH = 2.6;
const tiles = new WeakMap<Arena, { n: number; half: number; list: Solid[][] }>();
const NONE: Solid[] = [];
function nearby(a: Arena, x: number, z: number): Solid[] {
  let t = tiles.get(a);
  if (!t) {
    const half = Math.ceil((a.half + 12) / TILE) * TILE, n = (half * 2) / TILE;
    t = { n, half, list: Array.from({ length: n * n }, () => []) };
    for (const s of a.solids) {
      const w = Math.abs(s.cos) * s.w / 2 + Math.abs(s.sin) * (s.kind === 'mound' ? s.w : s.d) / 2 + REACH, d = Math.abs(s.sin) * s.w / 2 + Math.abs(s.cos) * (s.kind === 'mound' ? s.w : s.d) / 2 + REACH;
      const cell = (v: number) => Math.max(0, Math.min(n - 1, Math.floor((v + half) / TILE)));
      for (let i = cell(s.x - w); i <= cell(s.x + w); i++) for (let j = cell(s.z - d); j <= cell(s.z + d); j++) t.list[i * n + j].push(s);
    }
    tiles.set(a, t);
  }
  const i = Math.floor((x + t.half) / TILE), j = Math.floor((z + t.half) / TILE);
  return i < 0 || j < 0 || i >= t.n || j >= t.n ? NONE : t.list[i * t.n + j];
}

/** Height of the highest surface at or just above `y`, or -Infinity over a drop. */
export function groundAt(a: Arena, x: number, z: number, y: number): number {
  let best = -Infinity;
  for (const s of nearby(a, x, z)) {
    const dx = x - s.x, dz = z - s.z;
    if (s.kind === 'mound') {
      const q = Math.hypot(dx, dz);
      if (q > s.w / 2) continue;
      const top = moundTop(s, q);
      if (top <= y + STEP && top > best) best = top;
      continue;
    }
    const lx = dx * s.cos - dz * s.sin, lz = dx * s.sin + dz * s.cos;
    if (Math.abs(lx) > s.w / 2 || Math.abs(lz) > s.d / 2) continue;
    const top = s.kind === 'ramp' ? rampTop(s, lz) : s.y1;
    if (top <= y + STEP && top > best) best = top;
  }
  return best;
}

/** True when a point is inside something solid. Used by shots. */
export function insideSolid(a: Arena, x: number, y: number, z: number): boolean {
  for (const s of nearby(a, x, z)) {
    if (y > s.y1 || y < s.y0) continue;
    const dx = x - s.x, dz = z - s.z;
    if (s.kind === 'mound') { const q = Math.hypot(dx, dz); if (q < s.w / 2 && y < moundTop(s, q)) return true; continue; }
    const lx = dx * s.cos - dz * s.sin, lz = dx * s.sin + dz * s.cos;
    if (Math.abs(lx) > s.w / 2 || Math.abs(lz) > s.d / 2) continue;
    if (s.kind === 'box' || y < rampTop(s, lz)) return true;
  }
  return false;
}

/** Pushes a circle out of every solid it overlaps at this height. Returns the push direction, if any. */
export function pushOut(a: Arena, p: { x: number; y: number; z: number }, r: number, height: number): { nx: number; nz: number } | null {
  let hit: { nx: number; nz: number } | null = null;
  for (const s of nearby(a, p.x, p.z)) {
    if (p.y + STEP >= s.y1 || p.y + height <= s.y0) continue;
    const dx = p.x - s.x, dz = p.z - s.z;
    if (s.kind === 'mound') continue; // always gentle enough to drive up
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
