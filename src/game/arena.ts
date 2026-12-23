/**
 * Arenas are plain data: solid shapes to drive on or bump into, plus decoration
 * that only the 3D view reads. y is up, metres throughout.
 */
import type { ArenaId } from './types';

/** What a surface is made of. 'none' is solid but not drawn, for things the decoration draws. */
export type Paint = 'floor' | 'panel' | 'wall' | 'glass' | 'ramp' | 'turf' | 'rock' | 'dark' | 'accent' | 'modA' | 'modB' | 'modC' | 'none';

export interface Solid {
  /**
   * box and ramp are what they say. A mound is a round hill with a flat top: w is its width at the
   * ground, d its width at the top. A drum is a round block, w across. A rim is the opposite of a
   * mound: flat inside d, curving up to y1 at w, with a wall beyond.
   */
  kind: 'box' | 'ramp' | 'mound' | 'drum' | 'rim';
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
  kind: 'tower' | 'post' | 'tree' | 'planter' | 'holo' | 'gate' | 'dome' | 'ship' | 'turbine' | 'dish' | 'tank' | 'gantry' | 'stand' | 'halo' | 'mesa' | 'cloud' | 'line' | 'circle' | 'number' | 'chevrons' | 'board' | 'balloon' | 'reactor' | 'bubble';
  x: number;
  y: number;
  z: number;
  rot: number;
  s: number;
  /** Colour choice, or a length or width for lines and circles. */
  v: number;
  text?: string;
}

export interface Pad {
  x: number;
  z: number;
  y: number;
  yaw: number;
  /** A lift pad throws karts up this fast. 0 is an ordinary speed pad. */
  lift: number;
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

  private add(kind: Solid['kind'], x: number, z: number, w: number, d: number, y0: number, y1: number, paint: Paint, rot = 0) {
    this.solids.push({ kind, x, z, w, d, y0, y1, rot, cos: Math.cos(rot), sin: Math.sin(rot), paint });
    return this;
  }
  box(x: number, z: number, w: number, d: number, y0: number, y1: number, paint: Paint, rot = 0) { return this.add('box', x, z, w, d, y0, y1, paint, rot); }
  ramp(x: number, z: number, w: number, d: number, y0: number, y1: number, paint: Paint, rot = 0) { return this.add('ramp', x, z, w, d, y0, y1, paint, rot); }
  mound(x: number, z: number, wide: number, top: number, h: number, paint: Paint) { return this.add('mound', x, z, wide, top, 0, h, paint); }
  drum(x: number, z: number, wide: number, y0: number, y1: number, paint: Paint) { return this.add('drum', x, z, wide, wide, y0, y1, paint); }
  rim(wide: number, flat: number, h: number, paint: Paint) { return this.add('rim', 0, 0, wide, flat, 0, h, paint); }
  /** A low glass barrier. */
  rail(x: number, z: number, long: number, rot = 0, y = 0) { return this.box(x, z, long, 0.35, y, y + 1.1, 'glass', rot); }
  /** Glass barriers round part of a round deck, from angle a to b. */
  arc(x: number, z: number, r: number, a: number, b: number, y = 0) {
    const n = Math.max(1, Math.round((Math.abs(b - a) * r) / 5));
    for (let i = 0; i < n; i++) { const t = a + ((i + 0.5) / n) * (b - a); this.rail(x + Math.cos(t) * r, z + Math.sin(t) * r, (Math.abs(b - a) * r) / n + 0.3, Math.PI / 2 - t, y); }
    return this;
  }
  /** Something thin you can bump into. */
  tree(kind: Decor['kind'], x: number, z: number, o: Partial<Decor> = {}, wide = 0.9) {
    const y = o.y ?? 0;
    return this.drum(x, z, wide, y, y + 6, 'none').put(kind, x, z, o);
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
  /** Speed pad pointing along yaw, or with `lift` a pad that throws karts up. */
  pad(x: number, z: number, yaw: number, y = 0, lift = 0) {
    this.pads.push({ x, y, z, yaw, lift });
    return this;
  }
  /** A ring of towers beyond the walls. */
  skyline(from: number, n: number, y = 0) {
    for (let i = 0; i < n; i++) { const a = i * 2.39996, r = from + ((i * 29) % 46); this.put('tower', Math.cos(a) * r, Math.sin(a) * r, { y, s: 14 + ((i * 17) % 30), v: i % 4, rot: a }); }
    return this;
  }
}

const N = 0, S = Math.PI, E = -Math.PI / 2, W = Math.PI / 2; // directions a ramp climbs or a pad points: towards -z, +z, +x and -x

/** An open city square: a round stage in the middle and raised corners joined by glass bridges. */
function plaza(): Arena {
  const b = new Builder(), H = 58, UP = 3.6;
  b.box(0, 0, H * 2 + 4, H * 2 + 4, -2, 0, 'floor');
  for (const s of [-1, 1]) b.box(0, (H + 1) * s, H * 2 + 4, 2, 0, UP + 2, 'wall').box((H + 1) * s, 0, 2, H * 2, 0, UP + 2, 'wall');
  b.mound(0, 0, 42, 20, 2.8, 'panel').put('circle', 0, 0, { v: 52 }).put('halo', 0, 0, { y: 13, s: 9 });
  // Everything comes in pairs, turned half way round, so neither side has it better.
  for (const s of [-1, 1]) {
    const out = s > 0 ? S : N, side = s > 0 ? E : W, back = s > 0 ? W : E;
    b.box(43 * s, 43 * s, 30, 30, 0, UP, 'panel').box(-43 * s, 43 * s, 30, 30, 0, UP, 'panel');
    b.box(0, 45 * s, 56.2, 9, UP - 0.6, UP, 'glass').rail(0, 40.7 * s, 30, 0, UP).rail(0, 49.3 * s, 56, 0, UP);
    // One ramp up to each corner from the square, and one from the side street.
    b.ramp(41 * s, 21.4 * s, 11, 13.2, 0, UP, 'ramp', out).ramp(-21.4 * s, 38 * s, 11, 13.2, 0, UP, 'ramp', back);
    b.box(27 * s, 1.5 * s, 1.6, 13, 0, 1.4, 'accent').box(7 * s, 30 * s, 13, 1.6, 0, 1.4, 'accent');
    b.tree('post', 22 * s, 22 * s, { s: 1.2 }).tree('post', -22 * s, 22 * s, { s: 1.2 });
    b.drum(53 * s, 53 * s, 7, UP, UP + 2.4, 'none').put('planter', 53 * s, 53 * s, { y: UP, s: 3.4 }).drum(-53 * s, 53 * s, 7, UP, UP + 2.4, 'none').put('planter', -53 * s, 53 * s, { y: UP, s: 3.4 });
    b.pad(-6 * s, 34 * s, out, 0, 14.5);
    b.pad(52 * s, 12 * s, s > 0 ? N : S).pad(-28 * s, 14 * s, side);
    b.put('number', 40 * s, 0, { v: s > 0 ? 1 : 2, rot: s > 0 ? -W : W, s: 9 }).put('line', 46 * s, 0, { v: 60, rot: W }).put('gate', 0, 57.6 * s, { rot: s > 0 ? S : 0, s: 1 }).put('board', 57.6 * s, 0, { y: 5.6, rot: s > 0 ? E : W, text: s > 0 ? 'SKYLINE' : 'PLAZA' });
    b.crate(6 * s, 0, 2.8).crate(41 * s, 38 * s, UP).crate(-41 * s, 38 * s, UP).crate(34 * s, 50 * s, UP).crate(10 * s, 45 * s, UP).crate(-10 * s, 45 * s, UP).crate(0, 24 * s).crate(33 * s, 8 * s).crate(33 * s, -10 * s).crate(52 * s, 0).crate(18 * s, 38 * s).crate(52 * s, -18 * s);
    b.spawn(52 * s, 24 * s).spawn(-52 * s, 24 * s).spawn(40 * s, 0).spawn(17 * s, 28 * s).spawn(-14 * s, 26 * s).spawn(32 * s, 14 * s).spawn(46 * s, 42 * s, UP).spawn(-34 * s, 33 * s, UP);
  }
  b.skyline(92, 34);
  b.put('ship', 60, -110, { y: 46, s: 2.4, rot: 0.6 }).put('ship', -120, 40, { y: 60, s: 3, rot: 2.2, v: 1 });
  return {
    id: 'plaza', name: 'Skyline Plaza', blurb: 'Open square, high corners, glass bridges', half: H + 2, killY: -8, ...pick(b),
    crown: { x: 0, y: 2.8, z: 0 }, bases: [{ x: -47, y: 0, z: -1 }, { x: 47, y: 0, z: 1 }], sky: { top: '#2f86e6', low: '#d3ecff', fog: '#cfe5f7', sun: '#fff6e6' },
  };
}

/** Round decks above the clouds. There is a long way down. */
function deck(): Arena {
  const b = new Builder(), UP = 2.6, P = Math.PI;
  b.drum(0, 0, 52, -3, 0, 'floor').put('circle', 0, 0, { v: 12 }).put('halo', 0, 0, { y: 14, s: 12 });
  b.box(0, 8, 7, 1.5, 0, 1.3, 'accent').box(0, -8, 7, 1.5, 0, 1.3, 'accent');
  for (const s of [-1, 1]) {
    const flip = s > 0 ? 0 : P;
    b.drum(52 * s, 0, 36, -3, 0, 'floor').drum(0, 53 * s, 36, UP - 3, UP, 'panel').drum(47 * s, 47 * s, 30, UP - 3, UP, 'panel').drum(-47 * s, 47 * s, 30, UP - 3, UP, 'panel');
    // Flat bridges to the side decks, ramps to the high ones, and a high road round the outside.
    b.box(30 * s, 0, 14, 11, -0.6, 0, 'glass').ramp(0, 30.6 * s, 11, 12, 0, UP, 'ramp', s > 0 ? S : N).box(0, 37.2 * s, 11, 2, UP - 0.6, UP, 'glass');
    for (const e of [-1, 1]) {
      b.box(25 * e, 50 * s, 26, 10, UP - 0.6, UP, 'glass', -0.13 * e * s).ramp(50 * e, 24.4 * s, 10, 17, 0, UP, 'ramp', s > 0 ? S : N);
      b.tree('post', 12 * e, 60 * s, { y: UP });
    }
    // Barriers on the far side of each deck. The near sides are open.
    b.arc(52 * s, 0, 17.2, flip - 0.75, flip + 0.75).arc(0, 53 * s, 17.2, (P / 2) * s - 0.7, (P / 2) * s + 0.7, UP);
    for (const e of [-1, 1]) { const a = Math.atan2(47 * s, 47 * e); b.arc(47 * e, 47 * s, 14.2, a - 0.85, a + 0.85, UP); }
    b.box(52 * s, 6 * s, 1.5, 6, 0, 1.3, 'accent', 0.5).box(-5 * s, 55 * s, 6, 1.5, UP, UP + 1.3, 'accent', 0.4);
    b.tree('post', 16 * s, 16 * s).tree('post', -16 * s, 16 * s);
    b.pad(18 * s, 0, s > 0 ? E : W).put('number', 60 * s, 0, { v: s > 0 ? 1 : 2, rot: s > 0 ? -W : W, s: 7 });
    b.crate(4 * s, 0).crate(14 * s, -9 * s).crate(30 * s, 0).crate(56 * s, 0).crate(50 * s, -9 * s).crate(0, 50 * s, UP).crate(9 * s, 56 * s, UP).crate(47 * s, 47 * s, UP).crate(-47 * s, 47 * s, UP).crate(25 * s, 50 * s, UP).crate(-25 * s, 50 * s, UP);
    b.spawn(60 * s, 6 * s).spawn(45 * s, -6 * s).spawn(0, 62 * s, UP).spawn(52 * s, 52 * s, UP).spawn(-42 * s, 52 * s, UP).spawn(9 * s, 17 * s).spawn(-18 * s, 7 * s);
  }
  for (let i = 0; i < 46; i++) { const a = i * 2.39996, r = 30 + ((i * 37) % 170); b.put('cloud', Math.cos(a) * r, Math.sin(a) * r, { y: -20 - ((i * 13) % 14), s: 9 + ((i * 7) % 12), rot: a }); }
  for (let i = 0; i < 9; i++) { const a = (i / 9) * P * 2 + 0.3; b.put(i % 3 ? 'balloon' : 'ship', Math.cos(a) * (110 + (i % 4) * 14), Math.sin(a) * (110 + (i % 4) * 14), { y: 8 + ((i * 11) % 26), s: 2 + (i % 3) * 0.6, rot: a, v: i % 4 }); }
  return {
    id: 'deck', name: 'Cloud Deck', blurb: 'Round decks, long drops', half: 70, killY: -11, ...pick(b),
    crown: { x: 0, y: 0, z: 0 }, bases: [{ x: -57, y: 0, z: -3 }, { x: 57, y: 0, z: 3 }], sky: { top: '#3d7fe0', low: '#e9f3ff', fog: '#dceafb', sun: '#fff3dd' },
  };
}

/** A landing port full of cargo modules, open to the drop on two sides. */
function port(): Arena {
  const b = new Builder(), X = 66, Z = 52, UP = 3;
  b.box(0, 0, X * 2, Z * 2 + 4, -3, 0, 'floor');
  // The middle: two modules with a gap to jump.
  b.box(-10, 0, 11, 10, 0, UP, 'modA').box(10, 0, 11, 10, 0, UP, 'modB').box(0, 0, 9, 6, UP - 0.5, UP, 'glass');
  for (const s of [-1, 1]) {
    const out = s > 0 ? S : N;
    b.box(0, (Z + 1) * s, X * 2, 2, 0, UP + 2, 'wall');
    b.ramp(22 * s, 0, 9, 13.2, 0, UP, 'ramp', s > 0 ? W : E);
    // The raised quay along each wall.
    b.box(0, 45 * s, 66, 14, 0, UP, 'panel').ramp(39.5 * s, 45 * s, 12, 13.2, 0, UP, 'ramp', s > 0 ? W : E).ramp(-39.5 * s, 45 * s, 12, 13.2, 0, UP, 'ramp', s > 0 ? E : W);
    b.ramp(14 * s, 31.5 * s, 10, 13.2, 0, UP, 'ramp', out).pad(-14 * s, 33 * s, out, 0, 14);
    b.box(-26 * s, 44.5 * s, 9, 6, UP, UP + 3, 'modC').box(26 * s, 47.5 * s, 9, 6, UP, UP + 3, 'modA');
    // Loose modules to weave through.
    b.box(38 * s, 19 * s, 15, 6, 0, 3, 'modC', 0.35).box(40 * s, -20 * s, 6, 15, 0, 3, 'modB').box(-4 * s, 19 * s, 6, 13, 0, 3, 'modA', 0.2).box(54 * s, 2 * s, 6, 12, 0, 3, 'modA').box(22 * s, -19 * s, 12, 6, 0, 3, 'modC', -0.3);
    b.rail((X - 0.4) * s, 34 * s, 26, W).rail((X - 0.4) * s, -32 * s, 22, W);
    b.tree('post', 58 * s, 28 * s, { s: 1.2 }).tree('post', 30 * s, -34 * s, { s: 1.2 }).put('gantry', 0, 22 * s, { s: 1, v: s > 0 ? 0 : 1 }).put('tank', 58 * s, 47 * s, { s: 1, v: 1 }).drum(58 * s, 47 * s, 8, 0, 6, 'none');
    b.pad(60 * s, 12 * s, s > 0 ? N : S).pad(-28 * s, 28 * s, s > 0 ? E : W);
    b.put('number', 30 * s, 6 * s, { v: s > 0 ? 3 : 4, rot: s > 0 ? -W : W, s: 7 }).put('line', 47 * s, 0, { v: 66, rot: W }).put('board', 0, 51.9 * s, { y: 5, rot: s > 0 ? S : 0, text: s > 0 ? 'CARGO PORT' : 'BAY 4' }).put('ship', 96 * s, 12 * s, { y: -1, s: 3.4, rot: 0.1, v: s > 0 ? 0 : 1 });
    b.crate(10 * s, 0, UP).crate(0, 41 * s, UP).crate(18 * s, 48 * s, UP).crate(-18 * s, 44 * s, UP).crate(30 * s, 0).crate(47 * s, 12 * s).crate(47 * s, -14 * s).crate(12 * s, 16 * s).crate(-15 * s, 24 * s).crate(60 * s, -24 * s).crate(50 * s, 34 * s).crate(30 * s, -26 * s);
    b.spawn(60 * s, 22 * s).spawn(60 * s, -42 * s).spawn(48 * s, 28 * s).spawn(28 * s, 30 * s).spawn(-52 * s, 36 * s).spawn(0, 30 * s).spawn(32 * s, 10 * s).spawn(6 * s, 48 * s, UP);
  }
  b.skyline(118, 20, -6);
  b.put('ship', -40, 130, { y: 38, s: 3, rot: 1.2 });
  return {
    id: 'port', name: 'Cargo Port', blurb: 'Modules to weave, two open edges', half: X + 2, killY: -5, ...pick(b),
    crown: { x: 0, y: UP, z: 0 }, bases: [{ x: -61, y: 0, z: 4 }, { x: 61, y: 0, z: -4 }], sky: { top: '#2a93cf', low: '#dcf5f7', fog: '#cdebef', sun: '#fff8ea' },
  };
}

/** A round stadium. The edge curves up, so you can ride the wall. */
function bowl(): Arena {
  const b = new Builder(), R = 62, FLAT = 43;
  b.drum(0, 0, R * 2 + 4, -2, 0, 'turf').rim(R * 2, FLAT * 2, 6.5, 'panel');
  b.mound(0, 0, 34, 12, 3, 'floor').put('halo', 0, 0, { y: 17, s: 15 }).put('circle', 0, 0, { v: 60 }).put('circle', 0, 0, { v: 82 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.26, x = Math.cos(a), z = Math.sin(a);
    b.drum(x * 27, z * 27, 4.4, 0, 5, 'panel').put('post', x * 27, z * 27, { y: 5, s: 0.7 });
    b.box(Math.cos(a + 0.52) * 33, Math.sin(a + 0.52) * 33, 8, 1.6, 0, 1.4, 'accent', Math.PI / 2 - a - 0.52);
  }
  for (const s of [-1, 1]) {
    for (const [r, a] of [[21.5, 0.4], [21.5, 1.9], [38, 0], [38, 0.78], [38, 1.57], [38, 2.36], [51, 0.5], [51, 1.2], [51, 2.0], [51, 2.7]]) {
      const x = Math.cos(a) * r * s, z = Math.sin(a) * r * s, t = Math.max(0, (r - FLAT) / (R - FLAT));
      b.crate(x, z, 6.5 * t * t);
    }
    b.crate(3 * s, 0, 3);
    for (const a of [0.18, 0.6, 1.05, 1.42, 1.78, 2.2, 2.75]) b.spawn(Math.cos(a) * 41 * s, Math.sin(a) * 41 * s);
    b.pad(0, 40 * s, s > 0 ? W : E).pad(40 * s, 0, s > 0 ? S : N);
    b.put('board', 0, (R + 1) * s, { y: 9, s: 1.6, rot: s > 0 ? S : 0, text: s > 0 ? 'THE BOWL' : 'RIDE THE WALL' });
  }
  for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; b.put('stand', Math.cos(a) * (R + 9), Math.sin(a) * (R + 9), { rot: Math.PI / 2 - a, y: 5, v: i % 4 }); }
  b.skyline(112, 22);
  return {
    id: 'bowl', name: 'The Bowl', blurb: 'Round, with walls you can ride', half: R + 2, killY: -8, ...pick(b),
    crown: { x: 0, y: 3, z: 0 }, bases: [{ x: -39, y: 0, z: 9 }, { x: 39, y: 0, z: -9 }], sky: { top: '#3a8ae8', low: '#e4f2ff', fog: '#d6e8f8', sun: '#fff4e0' },
  };
}

/** A research base in a canyon on three levels: a valley, two shelves joined by a bridge, and a hilltop on each side. */
function canyon(): Arena {
  const b = new Builder(), H = 66;
  b.box(0, 0, H * 2 + 2, H * 2 + 2, -2, 0, 'floor');
  for (const [x, z, w, d] of [[0, -H - 2, H * 2 + 8, 4], [0, H + 2, H * 2 + 8, 4], [-H - 2, 0, 4, H * 2], [H + 2, 0, 4, H * 2]]) b.box(x, z, w, d, 0, 8.4, 'rock');
  // The bridge between the shelves. The valley road runs underneath.
  b.box(0, 0, 50, 10, 2.45, 3, 'glass').rail(0, 4.8, 48, 0, 3).rail(0, -4.8, 48, 0, 3);
  for (const s of [-1, 1]) {
    const back = s > 0 ? S : N, front = s > 0 ? N : S, out = s > 0 ? E : W;
    b.box(45 * s, 0, 42, H * 2, 0, 3, 'rock');
    // Two roads up from the valley, and one more up to the hilltop.
    b.ramp(16.5 * s, 28 * s, 12, 15.2, 0, 3, 'ramp', out).ramp(16.5 * s, -34 * s, 12, 15.2, 0, 3, 'ramp', out);
    b.box(53 * s, 38 * s, 26, 36, 3, 6, 'panel').ramp(53 * s, 12.5 * s, 11, 15.2, 3, 6, 'ramp', back).ramp(35 * s, 46 * s, 10, 10.2, 3, 6, 'ramp', out);
    const low = (x: number, z: number, w: number, y: number, r = 0) => b.box(x * s, z * s, w, 1.6, y, y + 1.3, 'accent', r);
    low(48, -21, 14, 3); low(50, -36, 14, 3); low(36, -52, 11, 3); low(33, 12, 9, 3, Math.PI / 2); low(-8, 15, 9, 0); low(-6, 46, 10, 0); low(56, 47, 10, 6);
    b.drum(0, 60 * s, 17, 0, 6, 'none').put('dome', 0, 60 * s, { s: 8.5, v: s > 0 ? 0 : 1 }).put('board', 0, 51.2 * s, { y: 1.6, s: 0.8, rot: s > 0 ? S : 0, text: s > 0 ? 'CANYON BASE' : 'LAB 2' });
    b.tree('post', 26 * s, 9 * s, { y: 3 }).tree('post', 26 * s, -20 * s, { y: 3 }).drum(62 * s, -9 * s, 5, 3, 7, 'none').put('dish', 62 * s, -9 * s, { y: 3, rot: s }).drum(44 * s, 26 * s, 3.4, 6, 10, 'none').put('reactor', 44 * s, 26 * s, { y: 6, s: 0.8 });
    b.crate(0, 20 * s).crate(17 * s, 14 * s).crate(-14 * s, 45 * s).crate(12 * s, 0, 3).crate(48 * s, -27 * s, 3).crate(38 * s, -32 * s, 3).crate(60 * s, -45 * s, 3).crate(34 * s, 24 * s, 3).crate(47 * s, 38 * s, 6).crate(60 * s, 54 * s, 6).crate(28 * s, 60 * s, 3).crate(60 * s, 4 * s, 3).crate(28 * s, -44 * s, 3);
    b.spawn(4 * s, 46 * s).spawn(-18 * s, 52 * s).spawn(17 * s, 12 * s).spawn(60 * s, -60 * s, 3).spawn(30 * s, -60 * s, 3).spawn(42 * s, 4 * s, 3).spawn(48 * s, 52 * s, 6).spawn(30 * s, 34 * s, 3);
    b.pad(0, 34 * s, front).pad(62 * s, -30 * s, front, 3);
  }
  for (let i = 0; i < 26; i++) { const a = i * 2.39996, r = 96 + ((i * 37) % 60); b.put('mesa', Math.cos(a) * r, Math.sin(a) * r, { y: -4, s: 16 + ((i * 11) % 20), v: i % 3, rot: a }); }
  b.put('ship', -70, -120, { y: 40, s: 2.6, rot: 0.9 });
  return {
    id: 'canyon', name: 'Canyon Base', blurb: 'Three levels and a glass bridge', half: H + 2, killY: -8, ...pick(b),
    crown: { x: 0, y: 3, z: 0 }, bases: [{ x: -60, y: 3, z: 50 }, { x: 60, y: 3, z: -50 }], sky: { top: '#3f8fd8', low: '#ffeedb', fog: '#f0dcc8', sun: '#fff0d4' },
  };
}

/** Round islands joined by low bridges over bright water. */
function hydro(): Arena {
  const b = new Builder(), P = Math.PI;
  b.drum(0, 0, 54, -3, 0, 'turf').mound(0, 0, 24, 9, 2.4, 'panel').put('circle', 0, 0, { v: 40 }).put('halo', 0, 0, { y: 13, s: 8 });
  for (const s of [-1, 1]) {
    const east = s > 0 ? E : W, back = s > 0 ? S : N;
    b.drum(66 * s, 0, 32, -3, 0, 'floor');
    for (const e of [-1, 1]) {
      const side = e > 0 ? E : W;
      b.drum(48 * e, 44 * s, 42, -3, 0, e * s > 0 ? 'turf' : 'floor');
      // Bridges from the middle to every corner, and round the outside.
      b.box(27 * e, 25 * s, 18, 10, -0.6, 0, 'glass', -Math.atan2(44 * s, 48 * e)).box(61 * e, 21 * s, 10, 16, -0.6, 0, 'glass', e * s * 0.25);
      b.ramp(21 * e, 46 * s, 10, 14.2, 0, 2.4, 'ramp', e > 0 ? W : E).rail(9 * e, 51 * s, 10, 0, 2.4).rail(9 * e, 41 * s, 10, 0, 2.4);
      b.put('tree', 56 * e, 57 * s, { s: 1.5 }).put('tree', 60 * e, 53 * s, { s: 1.1 }).drum(58 * e, 55 * s, 5, 0, 5, 'none');
      b.crate(40 * e, 50 * s).crate(56 * e, 40 * s).spawn(50 * e, 57 * s).spawn(36 * e, 38 * s).pad(26 * e, 0, side);
    }
    b.box(0, 46 * s, 28.2, 10, 1.8, 2.4, 'glass').box(39 * s, 0, 24, 11, -0.6, 0, 'glass').rail(39 * s, 5.4, 20).rail(39 * s, -5.4, 20);
    b.box(0, 32.6 * s, 10, 16.4, -0.6, 0, 'glass').ramp(0, 36.8 * s, 9, 8.6, 0, 2.4, 'ramp', back);
    b.arc(66 * s, 0, 15.2, (s > 0 ? 0 : P) - 0.8, (s > 0 ? 0 : P) + 0.8);
    b.drum(48 * s, 44 * s, 9, 0, 5, 'none').put('dome', 48 * s, 44 * s, { s: 4.5, v: 1 }).drum(-48 * s, 44 * s, 5, 0, 7, 'none').put('reactor', -48 * s, 44 * s, { s: 1.2 });
    b.box(15 * s, 14 * s, 7, 1.6, 0, 1.3, 'accent', -0.8).box(-15 * s, 14 * s, 7, 1.6, 0, 1.3, 'accent', 0.8);
    b.put('number', 70 * s, 0, { v: s > 0 ? 1 : 2, rot: s > 0 ? -W : W, s: 7 }).put('turbine', 24 * s, 76 * s, { y: -3, s: 1.2, rot: 0.4 }).put('turbine', 94 * s, 30 * s, { y: -3, s: 1.5, rot: 1 }).put('ship', 88 * s, -40 * s, { y: -2.2, s: 1.6, rot: 0.4, v: 1 });
    b.crate(0, 46 * s, 2.4).crate(66 * s, 0).crate(39 * s, 0).crate(18 * s, 0).crate(0, 19 * s).crate(27 * s, 25 * s);
    b.spawn(72 * s, 6 * s).spawn(20 * s, 6 * s).spawn(6 * s, -20 * s);
    b.pad(66 * s, -10 * s, east + P / 2);
  }
  b.crate(0, 0, 2.4);
  b.skyline(170, 22, -3);
  for (let i = 0; i < 10; i++) { const a = i * 2.39996 + 0.5, r = 104 + ((i * 17) % 30); b.put(i % 2 ? 'bubble' : 'turbine', Math.cos(a) * r, Math.sin(a) * r, { y: -3, s: 1.4 + (i % 3) * 0.5, v: i % 4, rot: a }); }
  return {
    id: 'hydro', name: 'Hydro Station', blurb: 'Islands and bridges over bright water', half: 84, killY: -2.4, ...pick(b),
    crown: { x: 0, y: 2.4, z: 0 }, bases: [{ x: -71, y: 0, z: 0 }, { x: 71, y: 0, z: 0 }], sky: { top: '#2b8fdd', low: '#dff6ff', fog: '#cdeaf4', sun: '#fff6e0' },
  };
}

function pick(b: Builder) {
  return { solids: b.solids, decor: b.decor, crates: b.crates, spawns: b.spawns, pads: b.pads };
}

export const ARENAS: Record<ArenaId, Arena> = { plaza: plaza(), deck: deck(), port: port(), bowl: bowl(), canyon: canyon(), hydro: hydro() };
export const ARENA_IDS: ArenaId[] = ['plaza', 'deck', 'port', 'bowl', 'canyon', 'hydro'];

/** How far above its own wheels a kart can climb without a ramp. */
export const STEP = 0.55;
/** How far the wall above a rim goes up. */
const WALL = 5;

function rampTop(s: Solid, lz: number) {
  const t = Math.min(1, Math.max(0, 0.5 - lz / s.d));
  return s.y0 + (s.y1 - s.y0) * t;
}
function moundTop(s: Solid, dist: number) {
  const t = Math.min(1, Math.max(0, (s.w / 2 - dist) / (s.w / 2 - s.d / 2)));
  return s.y0 + (s.y1 - s.y0) * t;
}

function rimTop(s: Solid, dist: number) {
  const t = Math.min(1, Math.max(0, (dist - s.d / 2) / (s.w / 2 - s.d / 2)));
  return s.y0 + (s.y1 - s.y0) * t * t;
}
const round = (s: Solid) => s.kind === 'mound' || s.kind === 'drum' || s.kind === 'rim';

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
      const w = Math.abs(s.cos) * s.w / 2 + Math.abs(s.sin) * (round(s) ? s.w : s.d) / 2 + REACH, d = Math.abs(s.sin) * s.w / 2 + Math.abs(s.cos) * (round(s) ? s.w : s.d) / 2 + REACH;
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
    if (round(s)) {
      const q = Math.hypot(dx, dz);
      if (q > s.w / 2 || (s.kind === 'rim' && q < s.d / 2)) continue;
      const top = s.kind === 'drum' ? s.y1 : s.kind === 'rim' ? rimTop(s, q) : moundTop(s, q);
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
    const dx = x - s.x, dz = z - s.z;
    if (s.kind === 'rim') { const q = Math.hypot(dx, dz); if (q > s.d / 2 && y < rimTop(s, q)) return true; if (q > s.w / 2 && y < s.y1 + WALL) return true; continue; }
    if (y > s.y1 || y < s.y0) continue;
    if (round(s)) { const q = Math.hypot(dx, dz); if (q < s.w / 2 && (s.kind === 'drum' || y < moundTop(s, q))) return true; continue; }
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
    const dx = p.x - s.x, dz = p.z - s.z;
    if (s.kind === 'rim') {
      // The wall beyond the curve keeps everyone in.
      const q = Math.hypot(dx, dz), over = q + r - s.w / 2;
      if (over > 0 && p.y < s.y1 + WALL) { const nx = -dx / q, nz = -dz / q; p.x += nx * over; p.z += nz * over; hit = { nx, nz }; }
      continue;
    }
    if (p.y + STEP >= s.y1 || p.y + height <= s.y0) continue;
    if (s.kind === 'mound') continue; // always gentle enough to drive up
    if (s.kind === 'drum') {
      const q = Math.hypot(dx, dz), over = s.w / 2 + r - q;
      if (over > 0) { const nx = q > 1e-6 ? dx / q : 1, nz = q > 1e-6 ? dz / q : 0; p.x += nx * over; p.z += nz * over; hit = { nx, nz }; }
      continue;
    }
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
