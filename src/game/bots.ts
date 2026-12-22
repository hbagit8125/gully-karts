/** Computer drivers. They find their way on a coarse grid and use the same controls as people. */
import { groundAt, pushOut, type Arena } from './arena';
import type { Match } from './match';
import { DT, NO_INPUT, type Input, type Kart } from './types';

const CELL = 2;
const CLIMB = 0.9;

interface Grid { n: number; half: number; h: Float32Array }
const grids = new WeakMap<Arena, Grid>();

function gridFor(a: Arena): Grid {
  let g = grids.get(a);
  if (g) return g;
  const n = Math.ceil((a.half * 2) / CELL) + 2, half = (n * CELL) / 2;
  const h = new Float32Array(n * n).fill(NaN);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = (i + 0.5) * CELL - half, z = (j + 0.5) * CELL - half;
    const y = groundAt(a, x, z, 9);
    if (y === -Infinity || y > 3.2) continue;
    const p = { x, y, z };
    if (pushOut(a, p, 1.1, 1.2)) continue;
    // Keep a wheel's width away from any drop.
    if ([[1.7, 0], [-1.7, 0], [0, 1.7], [0, -1.7]].some(([dx, dz]) => groundAt(a, x + dx, z + dz, y + 1) === -Infinity)) continue;
    h[i * n + j] = y;
  }
  g = { n, half, h };
  grids.set(a, g);
  return g;
}

/** Next point to drive at on the way from one place to another, or null when there is no way. */
export function nextStep(a: Arena, from: { x: number; y: number; z: number }, to: { x: number; z: number }, ahead = 4): { x: number; z: number } | null {
  const g = gridFor(a), { n, half, h } = g;
  const cell = (x: number, z: number) => {
    const ci = Math.floor((x + half) / CELL), cj = Math.floor((z + half) / CELL);
    let best = -1, bd = 1e9;
    for (let i = ci - 2; i <= ci + 2; i++) for (let j = cj - 2; j <= cj + 2; j++) {
      if (i < 0 || j < 0 || i >= n || j >= n || Number.isNaN(h[i * n + j])) continue;
      const d = (i - ci) ** 2 + (j - cj) ** 2;
      if (d < bd) { bd = d; best = i * n + j; }
    }
    return best;
  };
  const start = cell(from.x, from.z), goal = cell(to.x, to.z);
  if (start < 0 || goal < 0) return null;
  // Search back from the goal, so following "next" from the start leads there.
  const next = new Int32Array(n * n).fill(-1);
  const queue = new Int32Array(n * n);
  let head = 0, tail = 0;
  queue[tail++] = goal;
  next[goal] = goal;
  while (head < tail && next[start] < 0) {
    const c = queue[head++], i = (c / n) | 0, j = c % n;
    for (let k = 0; k < 8; k++) {
      const di = [1, -1, 0, 0, 1, 1, -1, -1][k], dj = [0, 0, 1, -1, 1, -1, 1, -1][k];
      const a2 = i + di, b2 = j + dj;
      if (a2 < 0 || b2 < 0 || a2 >= n || b2 >= n) continue;
      const m = a2 * n + b2;
      if (next[m] >= 0 || Number.isNaN(h[m]) || h[c] - h[m] > CLIMB) continue;
      if (k > 3 && (Number.isNaN(h[i * n + b2]) || Number.isNaN(h[a2 * n + j]))) continue;
      next[m] = c;
      queue[tail++] = m;
    }
  }
  if (next[start] < 0) return null;
  let c = start;
  for (let s = 0; s < ahead && c !== goal; s++) c = next[c];
  if (c === goal && groundAt(a, to.x, to.z, 9) > -Infinity) return { x: to.x, z: to.z };
  return { x: (((c / n) | 0) + 0.5) * CELL - half, z: ((c % n) + 0.5) * CELL - half };
}

export class Bot {
  private think = 0;
  private aim: { x: number; z: number } | null = null;
  private stuck = 0;
  private back = 0;
  private wobble: number;
  private trap = 0;

  constructor(readonly slot: number, private skill = 0.7, private rand: () => number = Math.random) {
    this.wobble = rand() * 10;
  }

  input(m: Match): Input {
    const me = m.karts.get(this.slot);
    if (!me || !me.alive) { this.aim = null; return NO_INPUT; }
    this.wobble += DT;
    this.think -= DT;
    const foe = this.nearestFoe(m, me);
    if (this.think <= 0) {
      this.think = 0.25 + this.rand() * 0.2;
      const goal = this.goal(m, me, foe);
      this.aim = goal ? nextStep(m.arena, me, goal) : null;
    }
    const speed = Math.hypot(me.vx, me.vz);
    this.stuck = speed < 1.5 ? this.stuck + DT : 0;
    if (this.stuck > 0.9) { this.back = 0.7; this.stuck = 0; }
    if (this.back > 0) {
      this.back -= DT;
      return { steer: this.slot % 2 ? 1 : -1, throttle: -1, fire: false };
    }
    if (!this.aim) return { steer: 0, throttle: 0.5, fire: false };
    const err = turnTo(me, this.aim) + Math.sin(this.wobble * 1.7) * 0.12 * (1 - this.skill);
    const steer = Math.max(-1, Math.min(1, err * 2.4));
    let throttle = Math.abs(err) > 1.2 ? 0.3 : Math.abs(err) > 0.6 ? 0.6 : 1;
    // Lift off before a drop.
    for (const t of [0.25, 0.45, 0.65]) {
      if (me.grounded && groundAt(m.arena, me.x + me.vx * t, me.z + me.vz * t, me.y + 0.5) === -Infinity) { throttle = speed > 7 ? -1 : 0.3; break; }
    }
    return { steer, throttle, fire: this.wantsToFire(m, me, foe) };
  }

  private nearestFoe(m: Match, me: Kart): Kart | null {
    let best: Kart | null = null, bd = 1e9;
    for (const k of m.karts.values()) {
      if (k === me || !k.alive || (m.settings.mode === 'team' && k.team === me.team)) continue;
      const d = Math.hypot(k.x - me.x, k.z - me.z);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  }

  private goal(m: Match, me: Kart, foe: Kart | null): { x: number; z: number } | null {
    if (m.crown && m.crown.holder !== me.slot && (m.crown.holder < 0 || me.weapon)) return m.crown;
    if (!me.weapon && me.star <= 0) {
      let best = null, bd = 1e9;
      for (const c of m.crates) {
        if (c.wait > 1) continue;
        const d = Math.hypot(c.x - me.x, c.z - me.z) + Math.abs(c.y - me.y) * 5;
        if (d < bd) { bd = d; best = c; }
      }
      if (best) return best;
    }
    if (!foe) return null;
    return { x: foe.x + foe.vx * 0.35, z: foe.z + foe.vz * 0.35 };
  }

  private wantsToFire(m: Match, me: Kart, foe: Kart | null): boolean {
    if (!me.weapon || me.fireHeld && me.weapon !== 'rapid') return false;
    if (me.weapon === 'mine' || me.weapon === 'fake') {
      this.trap -= DT;
      if (this.trap > 0) return false;
      this.trap = 0.8 + this.rand() * 2.2;
      return true;
    }
    if (!foe || foe.shield > 0) return false;
    const d = Math.hypot(foe.x - me.x, foe.z - me.z);
    if (me.weapon === 'star') return d < 22;
    const lead = d / (me.weapon === 'coconut' ? 20 : 42);
    const off = Math.abs(turnTo(me, { x: foe.x + foe.vx * lead, z: foe.z + foe.vz * lead }));
    if (this.rand() > this.skill * 0.35) return false;
    if (me.weapon === 'coconut') return off < 0.16 && d > 13 && d < 23;
    return off < 0.1 + 1.6 / Math.max(d, 4) && d < 34 && Math.abs(foe.y - me.y) < 2.5 && m.tick > 60;
  }
}

/** Signed angle to turn right (+) or left (-) to face a point. */
export function turnTo(k: { x: number; z: number; yaw: number }, p: { x: number; z: number }) {
  let e = k.yaw - Math.atan2(-(p.x - k.x), -(p.z - k.z));
  while (e > Math.PI) e -= Math.PI * 2;
  while (e < -Math.PI) e += Math.PI * 2;
  return e;
}

export const BOT_NAMES = ['Kuttan', 'Ammini', 'Chakku', 'Pinky', 'Sasi', 'Molu', 'Jango', 'Thanku', 'Bablu', 'Chinnu', 'Rocky', 'Minnal'];
