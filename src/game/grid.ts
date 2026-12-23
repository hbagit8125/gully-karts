/** Where karts can drive, as a coarse map of each arena. Bots find their way on it, and loose things land on it. */
import { groundAt, pushOut, type Arena } from './arena';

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
    if (y === -Infinity || y > 6.5) continue;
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
  // Look a few cells ahead, but never so far that the straight line there crosses a drop.
  const at = (c: number) => ({ x: (((c / n) | 0) + 0.5) * CELL - half, z: ((c % n) + 0.5) * CELL - half });
  const solid = (p: { x: number; z: number }) => {
    const d = Math.hypot(p.x - from.x, p.z - from.z), ux = (p.x - from.x) / (d || 1), uz = (p.z - from.z) / (d || 1);
    for (let q = 1; q < d; q += 1) for (const e of [-1.1, 1.1]) if (groundAt(a, from.x + ux * q - uz * e, from.z + uz * q + ux * e, 9) === -Infinity) return false;
    return true;
  };
  let c = start, best = next[start];
  for (let s = 0; s < ahead && c !== goal; s++) { c = next[c]; if (s === 0 || solid(at(c))) best = c; else break; }
  if (best === goal && groundAt(a, to.x, to.z, 9) > -Infinity) return { x: to.x, z: to.z };
  return at(best);
}

const spots = new WeakMap<Arena, { x: number; y: number; z: number }[]>();
/** Open ground with room around it that every spawn point can reach. */
export function openSpots(a: Arena): { x: number; y: number; z: number }[] {
  let list = spots.get(a);
  if (list) return list;
  const { n, half, h } = gridFor(a), ok = new Uint8Array(n * n), todo: number[] = [];
  // Spread out from the first spawn point over everything a kart can climb to or drop onto.
  const s0 = a.spawns[0], first = Math.floor((s0.x + half) / CELL) * n + Math.floor((s0.z + half) / CELL);
  ok[first] = 1;
  todo.push(first);
  while (todo.length) {
    const c = todo.pop()!;
    for (const m of [c + n, c - n, c + 1, c - 1]) if (m >= 0 && m < n * n && !ok[m] && h[m] - h[c] <= CLIMB) { ok[m] = 1; todo.push(m); }
  }
  list = [];
  for (let i = 2; i < n - 2; i++) for (let j = 2; j < n - 2; j++) {
    const y = h[i * n + j];
    if (!ok[i * n + j] || (i + j) % 2) continue;
    // Level with its neighbours, so nothing sits half in a ramp or on the lip of a roof.
    if ([[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([p, q]) => !(Math.abs(h[(i + p) * n + j + q] - y) < 0.3))) continue;
    const x = (i + 0.5) * CELL - half, z = (j + 0.5) * CELL - half;
    list.push({ x, y: groundAt(a, x, z, 9), z });
  }
  spots.set(a, list);
  return list;
}
