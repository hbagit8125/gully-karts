/**
 * One round, run only by whoever hosts it. Feed it everyone's controls each
 * tick; read karts, things in the air and events back out.
 */
import { ARENAS, groundAt, insideSolid, type Arena } from './arena';
import { handlingFor, stepKart, type Handling } from './kart';
import { DT, type ArenaId, type Crate, type GameEvent, type Input, type Kart, type Settings, type Thing, type WeaponId } from './types';

export const AMMO: Record<WeaponId, number> = { rocket: 3, rapid: 24, coconut: 3, mine: 3, fake: 2, star: 1 };
/** How often each weapon comes out of a crate. */
const LUCK: Record<WeaponId, number> = { rocket: 24, rapid: 22, coconut: 18, mine: 15, fake: 11, star: 10 };
const COOLDOWN: Record<WeaponId, number> = { rocket: 0.35, rapid: 0.095, coconut: 0.45, mine: 0.3, fake: 0.3, star: 0 };

export const STAR_SECONDS = 6;
export const RESPAWN_SECONDS = 3;
export const SHIELD_SECONDS = 2.5;
export const CRATE_SECONDS = 5;
const CREDIT_SECONDS = 4;
const BUILD_LIMIT = 90;
/** A dropped crown nobody has picked up goes back to the middle, in case it fell somewhere awkward. */
const CROWN_SECONDS = 12;

export interface Driver {
  slot: number;
  team: 0 | 1;
}

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Match {
  readonly arena: Arena;
  readonly handling: Handling;
  readonly karts = new Map<number, Kart>();
  things: Thing[] = [];
  crates: Crate[];
  events: GameEvent[] = [];
  crown: { x: number; y: number; z: number; holder: number } | null = null;
  tick = 0;
  timeLeft: number;
  private crownIdle = 0;
  private nextId = 1;
  private rand: () => number;

  constructor(readonly settings: Settings, arenaId: ArenaId, drivers: Driver[], seed = 1) {
    this.arena = ARENAS[arenaId];
    this.handling = handlingFor(settings.modifiers);
    this.rand = rng(seed);
    this.timeLeft = settings.minutes * 60;
    this.crates = this.arena.crates.map((c) => ({ ...c, wait: 0 }));
    if (settings.mode === 'crown') this.crown = { ...this.arena.crown, holder: -1 };
    for (const d of drivers) this.add(d);
  }

  get over() {
    return this.timeLeft <= 0;
  }

  add(d: Driver) {
    const k: Kart = {
      slot: d.slot, team: d.team, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, grounded: true, boost: 0,
      alive: true, hp: 100, weapon: null, ammo: 0, cooldown: 0, fireHeld: false, shield: 0, star: 0, respawn: 0,
      score: 0, smashes: 0, deaths: 0, streak: 0, crownTime: 0, lastHitBy: -1, lastHitAt: -999,
    };
    this.karts.set(d.slot, k);
    this.place(k);
  }

  remove(slot: number) {
    const k = this.karts.get(slot);
    if (!k) return;
    this.dropCrown(k);
    this.karts.delete(slot);
    this.things = this.things.filter((t) => t.owner !== slot);
  }

  /** Puts a kart on the spawn point furthest from everyone else. */
  private place(k: Kart) {
    let best = this.arena.spawns[0], bestScore = -1;
    for (const s of this.arena.spawns) {
      let near = 1e9;
      for (const o of this.karts.values()) if (o !== k && o.alive) near = Math.min(near, Math.hypot(o.x - s.x, o.z - s.z));
      const score = Math.min(near, 60) + this.rand() * 12;
      if (score > bestScore) { bestScore = score; best = s; }
    }
    Object.assign(k, { x: best.x, y: best.y, z: best.z, yaw: best.yaw, vx: 0, vy: 0, vz: 0, grounded: true, boost: 0, alive: true, hp: 100, weapon: null, ammo: 0, cooldown: 0, star: 0, shield: SHIELD_SECONDS, respawn: 0, lastHitBy: -1 });
    this.events.push({ t: 'spawn', slot: k.slot });
  }

  /** Advances one kart by one input. The host calls this once per input it has received. */
  drive(slot: number, input: Input) {
    const k = this.karts.get(slot);
    if (!k || !k.alive || this.over) return;
    stepKart(k, input, this.arena, this.handling, k.star > 0, DT);
    this.trigger(k, input.fire);
  }

  /** One tick for everything else. Bots' controls can be passed in here. */
  step(inputs?: Map<number, Input>) {
    if (this.over) return;
    this.tick++;
    this.timeLeft = Math.max(0, this.timeLeft - DT);
    if (inputs) for (const [slot, input] of inputs) this.drive(slot, input);
    for (const k of this.karts.values()) {
      k.cooldown = Math.max(0, k.cooldown - DT);
      if (!k.alive) {
        k.respawn -= DT;
        if (k.respawn <= 0) this.place(k);
        continue;
      }
      k.shield = Math.max(0, k.shield - DT);
      k.star = Math.max(0, k.star - DT);
      if (k.y < this.arena.killY) this.smash(k, this.recentHitter(k), 'fall');
    }
    this.bumpKarts();
    this.pickUps();
    this.moveThings();
    this.runCrown();
  }

  private recentHitter(k: Kart) {
    return this.tick * DT - k.lastHitAt < CREDIT_SECONDS ? k.lastHitBy : -1;
  }

  private friendly(a: number, b: Kart) {
    const o = this.karts.get(a);
    return this.settings.mode === 'team' && !!o && o !== b && o.team === b.team;
  }

  private trigger(k: Kart, fire: boolean) {
    if (!fire) { k.fireHeld = false; return; }
    if (!k.weapon || k.cooldown > 0 || (k.fireHeld && k.weapon !== 'rapid')) return;
    k.fireHeld = true;
    const w = k.weapon;
    const fx = -Math.sin(k.yaw), fz = -Math.cos(k.yaw);
    const r = this.handling.radius;
    k.cooldown = COOLDOWN[w];
    k.shield = 0;
    const shoot = (kind: Thing['kind'], ahead: number, up: number, speed: number, vy: number, life: number, arm = 0, side = 0) =>
      this.things.push({
        id: this.nextId++ & 0xffff, kind, owner: k.slot, arm, life,
        x: k.x + fx * ahead - fz * side, y: k.y + up, z: k.z + fz * ahead + fx * side,
        vx: fx * speed + k.vx * 0.35, vy, vz: fz * speed + k.vz * 0.35,
      });
    if (w === 'rocket') shoot('rocket', r + 0.8, 0.75, 38, 0, 2.2);
    else if (w === 'rapid') shoot('bullet', r + 0.6, 0.7, 52, 0, 0.9, 0, k.ammo % 2 ? 0.45 : -0.45);
    else if (w === 'coconut') shoot('coconut', r + 0.4, 1.3, 17, 9.5, 5);
    else if (w === 'mine') shoot('mine', -r - 1.3, 0.1, 0, 0, BUILD_LIMIT, 0.7);
    else if (w === 'fake') shoot('fake', -r - 1.5, 0.1, 0, 0, BUILD_LIMIT, 0.7);
    else k.star = STAR_SECONDS;
    if (w === 'mine' || w === 'fake') {
      // Traps stay where they are dropped, on whatever is underneath.
      const t = this.things[this.things.length - 1];
      t.vx = t.vz = 0;
      const g = groundAt(this.arena, t.x, t.z, k.y + 0.3);
      if (g === -Infinity) t.life = 0; else t.y = g;
    }
    this.events.push({ t: 'fire', slot: k.slot, weapon: w });
    if (--k.ammo <= 0) { k.weapon = null; k.ammo = 0; }
  }

  private bumpKarts() {
    const list = [...this.karts.values()].filter((k) => k.alive);
    const reach = this.handling.radius * 2;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d >= reach || Math.abs(a.y - b.y) > 1.3) continue;
      const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0;
      if (a.star > 0 !== b.star > 0) {
        const hero = a.star > 0 ? a : b, other = hero === a ? b : a;
        if (!this.friendly(hero.slot, other) && other.shield <= 0) { this.smash(other, hero.slot, 'star'); continue; }
      }
      const push = (reach - d) / 2;
      a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
      const rel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
      if (rel < 0) {
        const imp = -rel * 0.8;
        a.vx -= nx * imp; a.vz -= nz * imp; b.vx += nx * imp; b.vz += nz * imp;
        // A shove counts, so knocking someone off a roof earns the smash.
        if (-rel > 5) { a.lastHitBy = b.slot; b.lastHitBy = a.slot; a.lastHitAt = b.lastHitAt = this.tick * DT; }
      }
    }
  }

  private roll(): WeaponId | null {
    const on = this.settings.weapons;
    let n = this.rand() * on.reduce((s, w) => s + LUCK[w], 0);
    for (const w of on) if ((n -= LUCK[w]) <= 0) return w;
    return on[0] ?? null;
  }

  private pickUps() {
    for (const c of this.crates) {
      if (c.wait > 0) { c.wait = Math.max(0, c.wait - DT); continue; }
      for (const k of this.karts.values()) {
        if (!k.alive || k.weapon || k.star > 0 || Math.hypot(k.x - c.x, k.z - c.z) > this.handling.radius + 0.9 || Math.abs(k.y - c.y) > 1.8) continue;
        const w = this.roll();
        c.wait = CRATE_SECONDS;
        if (w) {
          k.weapon = w;
          k.ammo = AMMO[w];
          k.cooldown = 0.25;
          this.events.push({ t: 'pick', slot: k.slot, weapon: w });
        }
        break;
      }
    }
  }

  private moveThings() {
    const r = this.handling.radius;
    const blasts: [Thing, number, number, number][] = [];
    for (const t of this.things) {
      t.life -= DT;
      t.arm = Math.max(0, t.arm - DT);
      if (t.kind === 'mine' || t.kind === 'fake') {
        if (t.arm > 0 || t.life <= 0) continue;
        for (const k of this.karts.values()) {
          if (!k.alive || k.shield > 0 || Math.hypot(k.x - t.x, k.z - t.z) > r + 0.85 || Math.abs(k.y - t.y) > 1.4) continue;
          if (this.friendly(t.owner, k)) continue;
          blasts.push([t, 3.4, 170, 50]); // whoever touches it is always smashed
          break;
        }
        continue;
      }
      if (t.kind === 'coconut') t.vy -= 20 * DT;
      t.x += t.vx * DT; t.y += t.vy * DT; t.z += t.vz * DT;
      if (t.kind !== 'coconut') {
        // Rockets and pellets hug slopes so ramps don't swallow them.
        const g = groundAt(this.arena, t.x, t.z, t.y);
        if (g > -Infinity && t.y - g < 0.6) t.y += Math.min(0.25, 0.7 - (t.y - g));
      }
      let done = t.life <= 0 || t.y < this.arena.killY;
      let struck: Kart | null = null;
      if (!done) for (const k of this.karts.values()) {
        if (!k.alive || k.slot === t.owner || this.friendly(t.owner, k)) continue;
        if (Math.hypot(k.x - t.x, k.z - t.z) < r + 0.35 && t.y > k.y - 0.3 && t.y < k.y + 1.9) { struck = k; done = true; break; }
      }
      if (!done && insideSolid(this.arena, t.x, t.y, t.z)) done = true;
      if (!done) continue;
      t.life = 0;
      if (t.kind === 'bullet') { if (struck) this.hurt(struck, 7, t.owner, 'rapid'); }
      else if (t.y >= this.arena.killY) blasts.push(t.kind === 'rocket' ? [t, 3.2, 60, 25] : [t, 4.6, 78, 30]);
    }
    for (const [t, radius, near, far] of blasts) { t.life = 0; this.blast(t, radius, near, far); }
    this.things = this.things.filter((t) => t.life > 0);
  }

  private blast(t: Thing, radius: number, near: number, far: number) {
    this.events.push({ t: 'boom', x: t.x, y: t.y, z: t.z, r: radius });
    const how: WeaponId = t.kind === 'bullet' ? 'rapid' : t.kind;
    for (const k of [...this.karts.values()]) {
      if (!k.alive || this.friendly(t.owner, k)) continue;
      const dx = k.x - t.x, dz = k.z - t.z, d = Math.hypot(dx, dz);
      if (d > radius || Math.abs(k.y - t.y) > radius) continue;
      const q = d / radius;
      if (k.star <= 0 && k.shield <= 0) {
        const n = d > 0.05 ? 1 / d : 0;
        k.vx += dx * n * 9 * (1 - q * 0.6);
        k.vz += dz * n * 9 * (1 - q * 0.6);
        k.vy = 6 * (1 - q * 0.5);
        k.grounded = false;
      }
      // Your own blast shoves you but only stings.
      this.hurt(k, (near + (far - near) * q) * (k.slot === t.owner ? 0.35 : 1), t.owner, how);
    }
  }

  private hurt(k: Kart, dmg: number, by: number, how: WeaponId) {
    if (!k.alive || k.star > 0 || k.shield > 0) return;
    k.hp -= dmg;
    if (by !== k.slot) { k.lastHitBy = by; k.lastHitAt = this.tick * DT; }
    this.events.push({ t: 'hit', to: k.slot, by, dmg: Math.round(dmg) });
    if (k.hp <= 0) this.smash(k, by === k.slot ? this.recentHitter(k) : by, how);
  }

  private smash(k: Kart, by: number, how: WeaponId | 'fall') {
    if (!k.alive) return;
    this.dropCrown(k, how === 'fall');
    k.alive = false;
    k.hp = 0;
    k.weapon = null;
    k.ammo = 0;
    k.star = 0;
    k.deaths++;
    k.streak = 0;
    k.respawn = RESPAWN_SECONDS;
    const o = by >= 0 && by !== k.slot ? this.karts.get(by) : undefined;
    if (o) {
      o.smashes++;
      o.streak++;
      if (this.settings.mode !== 'crown') o.score++;
    }
    this.events.push({ t: 'smash', by: o ? o.slot : -1, to: k.slot, how, line: Math.floor(this.rand() * 256) });
  }

  private dropCrown(k: Kart, fell = false) {
    if (!this.crown || this.crown.holder !== k.slot) return;
    this.crown = fell ? { ...this.arena.crown, holder: -1 } : { x: k.x, y: k.y, z: k.z, holder: -1 };
    this.events.push({ t: 'crown', slot: -1 });
  }

  private runCrown() {
    const c = this.crown;
    if (!c) return;
    if (c.holder >= 0) {
      const k = this.karts.get(c.holder);
      if (!k) { c.holder = -1; return; }
      c.x = k.x; c.y = k.y; c.z = k.z;
      k.crownTime += DT;
      k.score = Math.floor(k.crownTime);
      this.crownIdle = 0;
      return;
    }
    this.crownIdle += DT;
    if (this.crownIdle > CROWN_SECONDS) { this.crownIdle = 0; Object.assign(c, this.arena.crown); }
    for (const k of this.karts.values()) {
      if (!k.alive || Math.hypot(k.x - c.x, k.z - c.z) > this.handling.radius + 0.9 || Math.abs(k.y - c.y) > 1.8) continue;
      c.holder = k.slot;
      this.events.push({ t: 'crown', slot: k.slot });
      break;
    }
  }

  /** Best first. Ties go to whoever was smashed less. */
  ranking(): Kart[] {
    return [...this.karts.values()].sort((a, b) => b.score - a.score || b.smashes - a.smashes || a.deaths - b.deaths || a.slot - b.slot);
  }

  teamScores(): [number, number] {
    const s: [number, number] = [0, 0];
    for (const k of this.karts.values()) s[k.team] += k.score;
    return s;
  }

  takeEvents(): GameEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }
}
