/**
 * One round, run only by whoever hosts it. Feed it everyone's controls each
 * tick; read karts, things in the air and events back out.
 */
import { ARENAS, groundAt, insideSolid, type Arena } from './arena';
import { openSpots } from './grid';
import { handlingFor, stepKart, usualPace, type Handling } from './kart';
import { LADDER, LONGEST_MINUTES } from './modes';
import { launch, THROW_GRAVITY } from './throw';
import { DT, NOBODY, type ArenaId, type Crate, type Flag, type GameEvent, type How, type Input, type Kart, type Pace, type Settings, type Thing, type ThingKind, type WeaponId } from './types';

/** Shots in each pickup. The star and the spiky ring count seconds instead. */
export const AMMO: Record<WeaponId, number> = { rocket: 3, rapid: 24, coconut: 4, mine: 3, fake: 2, star: 6, gun: 60, gundu: 1, jack: 2, spikes: 6, gola: 3, crow: 1 };
/** How often each weapon comes out of a crate. */
const LUCK: Record<WeaponId, number> = { rocket: 18, rapid: 15, coconut: 13, mine: 9, fake: 7, star: 5, gun: 12, gundu: 6, jack: 10, spikes: 8, gola: 10, crow: 8 };
/** Whoever is well behind finds these a little more often, so a round stays open. */
const STRONG = new Set<WeaponId>(['star', 'spikes', 'gundu', 'crow']);
const COOLDOWN: Record<WeaponId, number> = { rocket: 0.4, rapid: 0.1, coconut: 0.45, mine: 0.3, fake: 0.3, star: 0, gun: 0.085, gundu: 0.5, jack: 0.35, spikes: 0, gola: 0.45, crow: 0.5 };
const HOLD_TO_FIRE = new Set<WeaponId>(['rapid', 'gun']);

export const STAR_SECONDS = 5;
export const SPIKES_SECONDS = 6;
export const FROZEN_SECONDS = 2.6;
export const ROLLER_SECONDS = 12;
export const RESPAWN_SECONDS = 3;
export const SHIELD_SECONDS = 2.5;
export const CRATE_SECONDS = 6;
/** Played when the clock runs out with the leaders level. The next point wins. */
export const EXTRA_SECONDS = 30;
/** Hold fire this long to throw as far as it goes. */
export const FULL_CHARGE = 1;
const CREDIT_SECONDS = 4;
/** Smashes this close together make a chain. */
const CHAIN_SECONDS = 4;
const BUILD_LIMIT = 90;
/** A dropped crown or flag nobody has picked up goes home, in case it fell somewhere awkward. */
const CROWN_SECONDS = 12;
const ROLLER_SIZE = 1.9;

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
  flags: [Flag, Flag] | null = null;
  tick = 0;
  timeLeft: number;
  /** Set when someone reaches the target or only one is left. */
  done = false;
  /** The clock ran out with the leaders level, so the next point wins. */
  extra = false;
  private crownIdle = 0;
  /** How many there were at the start, so a lone driver doesn't win at once. */
  private began: number;
  private keyWait = 0;
  private nextId = 1;
  private rand: () => number;

  constructor(readonly settings: Settings, arenaId: ArenaId, drivers: Driver[], seed = 1) {
    this.arena = ARENAS[arenaId];
    this.handling = handlingFor(settings.modifiers);
    this.rand = rng(seed);
    this.timeLeft = (settings.format === 'score' ? LONGEST_MINUTES : settings.minutes) * 60;
    // The road roller mode has no weapons at all, and with every weapon switched off there is nothing to pick up.
    const empty = settings.mode === 'roller' || (settings.mode !== 'ladder' && !settings.weapons.length);
    this.crates = this.arena.crates.map((c) => ({ ...c, wait: empty ? 1e9 : 0 }));
    if (settings.mode === 'crown') this.crown = { ...this.arena.crown, holder: -1 };
    if (settings.mode === 'flag') this.flags = [0, 1].map((t) => ({ ...this.arena.bases[t], holder: -1, home: true, idle: 0 })) as [Flag, Flag];
    this.began = drivers.length;
    for (const d of drivers) this.add(d);
  }

  get over() {
    return this.done || this.timeLeft <= 0;
  }

  /** What the match is doing to this kart's driving at the moment. */
  pace(k: Kart): Pace {
    const p = usualPace(this.handling);
    if (k.star > 0) p.speed = 1.2;
    else if (k.spikes > 0) p.speed = 1.25;
    if (k.roller > 0) { p.speed = 1.1; p.size = ROLLER_SIZE; }
    if (this.carrying(k)) p.speed *= 0.9;
    p.hold = k.frozen > 0;
    return p;
  }
  /** Holding the crown or a flag: a little slower, and no picking up weapons. */
  private carrying(k: Kart) {
    return this.crown?.holder === k.slot || !!this.flags?.some((f) => f.holder === k.slot);
  }
  /** In Weapon ladder everyone has a set weapon. */
  private rung(k: Kart): WeaponId {
    return LADDER[Math.min(k.score, this.settings.target - 1, LADDER.length - 1)];
  }

  add(d: Driver) {
    // Joining late in a lives match: as many lives as whoever has the fewest.
    const left = [...this.karts.values()].filter((k) => !k.out).map((k) => k.lives);
    const lives = this.settings.mode === 'lives' ? Math.min(this.settings.target, ...(this.tick > 0 ? left : [])) : 0;
    const k: Kart = {
      slot: d.slot, team: d.team, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, spin: 0, grounded: true, boost: 0,
      alive: true, hp: 100, weapon: null, ammo: 0, cooldown: 0, fireHeld: false, shield: 0, star: 0, spikes: 0, frozen: 0, roller: 0, charge: 0,
      out: false, outAt: 0, lives, respawn: 0, score: lives, smashes: 0, deaths: 0, streak: 0, crownTime: 0, lastHitBy: -1, lastHitAt: -999, chain: 0, chainAt: -999, owes: -1,
    };
    this.karts.set(d.slot, k);
    this.place(k);
  }

  remove(slot: number) {
    const k = this.karts.get(slot);
    if (!k) return;
    this.letGo(k);
    this.karts.delete(slot);
    this.things = this.things.filter((t) => t.owner !== slot);
  }

  /** Puts a kart on the spawn point furthest from everyone else, on its own side when there are flags. */
  private place(k: Kart) {
    let best = this.arena.spawns[0], bestScore = -1e9;
    const far = (s: { x: number; z: number }, p: { x: number; z: number }) => Math.hypot(p.x - s.x, p.z - s.z);
    for (const s of this.arena.spawns) {
      let near = 1e9;
      for (const o of this.karts.values()) if (o !== k && o.alive) near = Math.min(near, far(s, o));
      let score = Math.min(near, 60) + this.rand() * 12;
      if (this.flags) score -= (far(s, this.arena.bases[k.team]) - far(s, this.arena.bases[1 - k.team])) * 0.6 + (near < 5 ? 200 : 0);
      if (score > bestScore) { bestScore = score; best = s; }
    }
    Object.assign(k, { x: best.x, y: best.y, z: best.z, yaw: best.yaw, vx: 0, vy: 0, vz: 0, spin: 0, grounded: true, boost: 0, alive: true, hp: this.fullHealth, weapon: null, ammo: 0, cooldown: 0, star: 0, spikes: 0, frozen: 0, roller: 0, charge: 0, shield: SHIELD_SECONDS, respawn: 0, lastHitBy: -1 });
    this.events.push({ t: 'spawn', slot: k.slot });
  }
  private get fullHealth() {
    return this.settings.modifiers.includes('glass') ? 1 : 100;
  }

  /** Advances one kart by one input. The host calls this once per input it has received. */
  drive(slot: number, input: Input) {
    const k = this.karts.get(slot);
    if (!k || !k.alive || this.over) return;
    stepKart(k, input, this.arena, this.handling, this.pace(k), DT);
    this.trigger(k, input.fire && k.frozen <= 0);
  }

  /** One tick for everything else. Bots' controls can be passed in here. */
  step(inputs?: Map<number, Input>) {
    if (this.over) return;
    this.tick++;
    this.timeLeft = Math.max(0, this.timeLeft - DT);
    if (this.timeLeft <= 0 && !this.extra && this.settings.format === 'time' && this.level()) {
      this.extra = true;
      this.timeLeft = EXTRA_SECONDS;
      this.events.push({ t: 'extra' });
    }
    if (inputs) for (const [slot, input] of inputs) this.drive(slot, input);
    for (const k of this.karts.values()) {
      k.cooldown = Math.max(0, k.cooldown - DT);
      if (!k.alive) {
        if (k.out) continue;
        k.respawn -= DT;
        if (k.respawn <= 0) this.place(k);
        continue;
      }
      k.shield = Math.max(0, k.shield - DT);
      k.frozen = Math.max(0, k.frozen - DT);
      if (k.star > 0 || k.spikes > 0) {
        k.star = Math.max(0, k.star - DT);
        k.spikes = Math.max(0, k.spikes - DT);
        k.ammo = Math.ceil(Math.max(k.star, k.spikes));
        if (!k.ammo) k.weapon = null;
      }
      if (k.roller > 0 && (k.roller -= DT) <= 0) k.roller = 0;
      if (k.y < this.arena.killY) this.smash(k, this.recentHitter(k), 'fall');
    }
    this.bumpKarts();
    this.pickUps();
    this.scatter();
    this.moveThings();
    this.runCrown();
    this.runFlags();
    this.judge();
  }

  /** Ends the round as soon as somebody has won it. */
  private judge() {
    const s = this.settings, all = [...this.karts.values()];
    if (s.mode === 'lives') { this.done = this.began > 1 && all.filter((k) => !k.out).length <= 1; return; }
    if (this.extra) { this.done = !this.level(); return; }
    if (s.format !== 'score' || !all.length) return;
    this.done = s.teams ? Math.max(...this.teamScores()) >= s.target : all.some((k) => k.score >= s.target);
  }

  /** Whether two or more share first place. */
  private level() {
    const top = (this.settings.teams ? this.teamScores() : [...this.karts.values()].map((k) => k.score)).sort((a, b) => b - a);
    return top.length > 1 && top[0] === top[1];
  }

  private recentHitter(k: Kart) {
    return this.tick * DT - k.lastHitAt < CREDIT_SECONDS ? k.lastHitBy : -1;
  }

  private friendly(a: number, b: Kart) {
    const o = this.karts.get(a);
    return this.settings.teams && !!o && o !== b && o.team === b.team;
  }

  private trigger(k: Kart, fire: boolean) {
    const w = k.weapon;
    if (!fire && !(w === 'jack' && k.charge > 0)) { k.fireHeld = false; k.charge = 0; return; }
    if (!w || k.cooldown > 0 || k.star > 0 || k.spikes > 0 || k.roller > 0 || (k.fireHeld && !HOLD_TO_FIRE.has(w) && w !== 'jack')) return;
    if (w === 'jack') {
      // The longer it is held, the further it goes. It leaves when the button is let go, or by itself at full stretch.
      if (k.fireHeld && !k.charge) return;
      if (fire && (k.charge += DT) < FULL_CHARGE) { k.fireHeld = true; return; }
    }
    k.fireHeld = fire;
    const fx = -Math.sin(k.yaw), fz = -Math.cos(k.yaw);
    const r = this.handling.radius;
    k.cooldown = COOLDOWN[w];
    k.shield = 0;
    const shoot = (kind: ThingKind, ahead: number, up: number, speed: number, vy: number, life: number, arm = 0, side = 0) =>
      this.toss({
        kind, owner: k.slot, how: w, arm, life,
        x: k.x + fx * ahead - fz * side, y: k.y + up, z: k.z + fz * ahead + fx * side,
        vx: fx * speed + k.vx * 0.35, vy, vz: fz * speed + k.vz * 0.35,
      });
    if (w === 'rocket') shoot('rocket', r + 0.8, 0.75, 29, 0, 2.6);
    else if (w === 'rapid') shoot('bullet', r + 0.6, 0.7, 40, 0, 1, 0, k.ammo % 2 ? 0.45 : -0.45);
    else if (w === 'coconut') shoot('coconut', r + 0.4, 1.3, 14, 9, 5);
    else if (w === 'mine') shoot('mine', -r - 1.3, 0.1, 0, 0, BUILD_LIMIT, 0.7);
    else if (w === 'fake') shoot('fake', -r - 1.5, 0.1, 0, 0, BUILD_LIMIT, 0.7);
    else if (w === 'gundu') shoot('gundu', r + 1.2, 0.95, 17, 0, 4.5);
    else if (w === 'gola') shoot('gola', r + 0.7, 0.8, 26, 1.6, 1.1);
    else if (w === 'jack') { const q = Math.min(1, k.charge / FULL_CHARGE); this.toss({ kind: 'jack', owner: k.slot, how: w, arm: 0.5, life: 8, ...launch(k, r, q) }); }
    else if (w === 'crow') shoot('crow', r + 0.8, 1.6, 13, 6, 13, 0.8);
    else if (w === 'gun') {
      const foe = this.nearest(k, k, 26), t = this.toss({ kind: 'bullet', owner: k.slot, how: w, arm: 0, life: 0.9, x: k.x, y: k.y + 1.25, z: k.z, vx: 0, vy: 0, vz: 0 });
      this.aim(t, foe ?? { x: k.x + fx * 20, y: k.y, z: k.z + fz * 20, vx: 0, vz: 0 }, 38, 0.09);
      t.x += (t.vx / 38) * (r + 0.4); t.z += (t.vz / 38) * (r + 0.4);
    } else {
      if (w === 'star') k.star = STAR_SECONDS; else k.spikes = SPIKES_SECONDS;
      this.events.push({ t: 'fire', slot: k.slot, weapon: w });
      return; // keeps showing until it runs out
    }
    if (w === 'mine' || w === 'fake') {
      // Traps stay where they are dropped, on whatever is underneath.
      const t = this.things[this.things.length - 1];
      t.vx = t.vz = 0;
      const g = groundAt(this.arena, t.x, t.z, k.y + 0.3);
      if (g === -Infinity) t.life = 0; else t.y = g;
    }
    k.charge = 0;
    this.events.push({ t: 'fire', slot: k.slot, weapon: w });
    if (--k.ammo <= 0) { k.weapon = null; k.ammo = 0; }
  }

  private toss(t: Omit<Thing, 'id' | 'stuck'>): Thing {
    const n: Thing = { ...t, id: this.nextId++ & 0xffff, stuck: -1 };
    this.things.push(n);
    return n;
  }

  /** The closest kart this one may shoot at. */
  private nearest(k: { slot: number }, from: { x: number; y: number; z: number }, reach: number): Kart | null {
    let best: Kart | null = null, bd = reach;
    for (const o of this.karts.values()) {
      if (!o.alive || o.slot === k.slot || o.shield > 0 || this.friendly(k.slot, o)) continue;
      const d = Math.hypot(o.x - from.x, o.z - from.z);
      if (d < bd && Math.abs(o.y - from.y) < 6) { bd = d; best = o; }
    }
    return best;
  }
  private aim(t: Thing, at: { x: number; y: number; z: number; vx: number; vz: number }, speed: number, spread: number) {
    const d = Math.max(1, Math.hypot(at.x - t.x, at.z - t.z)), lead = d / speed;
    const a = Math.atan2(at.x + at.vx * lead - t.x, at.z + at.vz * lead - t.z) + (this.rand() - 0.5) * 2 * spread;
    t.vx = Math.sin(a) * speed; t.vz = Math.cos(a) * speed; t.vy = ((at.y + 0.7 - t.y) / d) * speed;
  }

  private bumpKarts() {
    const list = [...this.karts.values()].filter((k) => k.alive);
    const size = (k: Kart) => (k.roller > 0 ? ROLLER_SIZE : this.handling.radius);
    /** Who flattens whom on contact. Higher beats lower; ordinary karts are 0. */
    const might = (k: Kart) => (k.star > 0 ? 3 : k.roller > 0 ? 2 : k.spikes > 0 ? 1 : 0);
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if (!a.alive || !b.alive) continue;
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), spiky = a.spikes > 0 || b.spikes > 0 ? 0.55 : 0;
      const reach = size(a) + size(b);
      if (d >= reach + spiky || Math.abs(a.y - b.y) > 1.3 * Math.max(1, reach / 2)) continue;
      const ma = might(a), mb = might(b), foes = !this.friendly(a.slot, b);
      if (foes && (ma || mb)) {
        const how = (k: Kart): How => (k.star > 0 ? 'star' : k.roller > 0 ? 'roller' : 'spikes');
        if (ma > mb && b.shield <= 0) { this.smash(b, a.slot, how(a)); continue; }
        if (mb > ma && a.shield <= 0) { this.smash(a, b.slot, how(b)); continue; }
        // Two spiky rings meeting: both lose.
        if (ma === 1 && mb === 1 && d < reach + 0.3) { this.smash(a, b.slot, 'spikes'); this.smash(b, a.slot, 'spikes'); continue; }
      }
      if (d >= reach) continue;
      // A frozen kart breaks when a rival drives into it.
      if (foes && a.frozen > 0 !== b.frozen > 0) {
        const ice = a.frozen > 0 ? a : b, other = ice === a ? b : a;
        if (ice.shield <= 0 && ice.star <= 0) { this.smash(ice, other.slot, 'gola'); continue; }
      }
      const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0, push = (reach - d) / 2;
      a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
      const rel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
      if (rel < 0) {
        const imp = -rel * 0.75;
        a.vx -= nx * imp; a.vz -= nz * imp; b.vx += nx * imp; b.vz += nz * imp;
        // A shove counts, so knocking someone off a roof earns the smash.
        if (-rel > 4) { a.lastHitBy = b.slot; b.lastHitBy = a.slot; a.lastHitAt = b.lastHitAt = this.tick * DT; }
      }
    }
  }

  private roll(k: Kart): WeaponId | null {
    const on = this.settings.weapons, behind = Math.max(...[...this.karts.values()].map((o) => o.score)) - k.score >= 3;
    const luck = (w: WeaponId) => LUCK[w] * (behind && STRONG.has(w) ? 1.6 : 1);
    let n = this.rand() * on.reduce((s, w) => s + luck(w), 0);
    for (const w of on) if ((n -= luck(w)) <= 0) return w;
    return on[0] ?? null;
  }

  give(k: Kart, w: WeaponId) {
    k.weapon = w;
    k.ammo = AMMO[w];
    k.cooldown = 0.25;
    k.charge = 0;
    this.events.push({ t: 'pick', slot: k.slot, weapon: w });
  }

  private pickUps() {
    for (const c of this.crates) {
      if (c.wait > 0) { c.wait = Math.max(0, c.wait - DT); continue; }
      for (const k of this.karts.values()) {
        if (!k.alive || k.weapon || k.star > 0 || k.frozen > 0 || Math.hypot(k.x - c.x, k.z - c.z) > this.handling.radius + 0.75 || Math.abs(k.y - c.y) > 1.8 || this.carrying(k)) continue;
        const w = this.settings.mode === 'ladder' ? this.rung(k) : this.roll(k);
        c.wait = CRATE_SECONDS;
        if (w) this.give(k, w);
        break;
      }
    }
  }

  /** Things to collect: mangoes, laddus and the road roller's keys. */
  private scatter() {
    const mode = this.settings.mode, lying = (kind: ThingKind) => this.things.filter((t) => t.kind === kind).length;
    const drop = (kind: ThingKind) => {
      const spots = openSpots(this.arena);
      for (let i = 0; i < 12; i++) {
        const p = spots[Math.floor(this.rand() * spots.length)];
        if (this.things.some((t) => t.owner === NOBODY && Math.hypot(t.x - p.x, t.z - p.z) < 7) || this.arena.crates.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 3)) continue;
        this.toss({ kind, owner: NOBODY, how: 'mine', x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, life: BUILD_LIMIT, arm: 0 });
        return;
      }
    };
    if (mode === 'mango' && lying('mango') < 5 + this.karts.size) drop('mango');
    if (mode === 'laddu' && lying('laddu') < 8 + this.karts.size && this.tick % 12 === 0) drop('laddu');
    if (mode === 'roller' && !lying('key') && ![...this.karts.values()].some((k) => k.roller > 0)) {
      this.keyWait += DT;
      if (this.keyWait > 1.5) { this.keyWait = 0; drop('key'); }
    }
  }

  private collect(t: Thing, k: Kart) {
    t.life = 0;
    if (t.kind === 'key') { Object.assign(k, { roller: ROLLER_SECONDS, frozen: 0, weapon: null, ammo: 0 }); }
    else k.score++;
    this.events.push({ t: 'grab', slot: k.slot, kind: t.kind });
  }

  private moveThings() {
    const r = this.handling.radius;
    const blasts: [Thing, number, number, number][] = [];
    const JACK: [number, number, number] = [6, 115, 40];
    for (const t of [...this.things]) {
      t.life -= DT;
      t.arm = Math.max(0, t.arm - DT);
      if (t.owner === NOBODY) {
        if (t.vy !== 0 || t.vx !== 0) {
          // Laddus thrown out of a smashed kart bounce to a stop.
          t.vy -= 20 * DT; t.x += t.vx * DT; t.y += t.vy * DT; t.z += t.vz * DT;
          const g = groundAt(this.arena, t.x, t.z, t.y + 0.4);
          if (insideSolid(this.arena, t.x, t.y + 0.6, t.z)) t.vx = t.vz = 0;
          if (t.y <= g) { t.y = g; t.vx = t.vy = t.vz = 0; }
          if (t.y < this.arena.killY) t.life = 0;
        }
        if (t.arm > 0 || t.life <= 0) continue;
        for (const k of this.karts.values()) if (k.alive && k.frozen <= 0 && Math.hypot(k.x - t.x, k.z - t.z) < r + 0.8 && Math.abs(k.y - t.y) < 1.8) { this.collect(t, k); break; }
        continue;
      }
      if (t.kind === 'mine' || t.kind === 'fake') {
        if (t.arm > 0 || t.life <= 0) continue;
        for (const k of this.karts.values()) {
          if (!k.alive || k.shield > 0 || Math.hypot(k.x - t.x, k.z - t.z) > r + 0.75 || Math.abs(k.y - t.y) > 1.4) continue;
          if (this.friendly(t.owner, k)) continue;
          blasts.push([t, 3.4, 170, 50]); // whoever touches it is always smashed
          break;
        }
        continue;
      }
      if (t.kind === 'crow' && t.stuck === -2) {
        // Hovering: pecks at the nearest rival until it gets bored.
        if (t.life > 0 && t.arm <= 0) {
          const foe = this.nearest({ slot: t.owner }, t, 22);
          if (foe) {
            t.arm = 0.36;
            const p = this.toss({ kind: 'bullet', owner: t.owner, how: 'crow', arm: 0, life: 0.8, x: t.x, y: t.y - 0.2, z: t.z, vx: 0, vy: 0, vz: 0 });
            this.aim(p, foe, 34, 0.06);
          }
        }
        continue;
      }
      if (t.stuck !== -1) {
        // A jackfruit that has stuck: goes off when a rival comes close, or by itself.
        const on = t.stuck >= 0 ? this.karts.get(t.stuck) : null;
        if (on) { t.x = on.x; t.y = on.y + 1.1; t.z = on.z; if (!on.alive) t.life = 0; }
        const close = t.arm <= 0 && !on && [...this.karts.values()].some((k) => k.alive && k.shield <= 0 && k.slot !== t.owner && !this.friendly(t.owner, k) && Math.hypot(k.x - t.x, k.z - t.z) < 3.4 && Math.abs(k.y - t.y) < 3);
        if (t.life <= 0 || close) blasts.push([t, ...JACK]);
        continue;
      }
      const lobbed = t.kind === 'coconut' || t.kind === 'jack' || t.kind === 'crow' || t.kind === 'gola';
      if (lobbed) t.vy -= (t.kind === 'gola' ? 6 : THROW_GRAVITY) * DT;
      t.x += t.vx * DT; t.y += t.vy * DT; t.z += t.vz * DT;
      if (t.kind === 'crow') {
        const g = groundAt(this.arena, t.x, t.z, t.y);
        // It stops to hover on the way down, about two metres above whatever is there.
        if (t.vy < 0 && (t.y - (g > -Infinity ? g : 0) < 3 || t.vy < -7)) { t.stuck = -2; t.vx = t.vy = t.vz = 0; t.arm = 0.4; continue; }
        if (insideSolid(this.arena, t.x, t.y, t.z)) { t.x -= t.vx * DT * 2; t.z -= t.vz * DT * 2; t.vx = t.vz = 0; }
      } else if (!lobbed && t.how !== 'gun' && t.how !== 'crow') {
        // Rockets and pellets hug slopes so ramps don't swallow them.
        const g = groundAt(this.arena, t.x, t.z, t.y);
        if (g > -Infinity && t.y - g < 0.6) t.y += Math.min(0.25, 0.7 - (t.y - g));
      }
      let done = t.life <= 0 || t.y < this.arena.killY;
      let struck: Kart | null = null;
      const fat = t.kind === 'gundu' ? 0.8 : 0.35;
      if (!done) for (const k of this.karts.values()) {
        if (!k.alive || k.slot === t.owner || this.friendly(t.owner, k) || t.kind === 'crow') continue;
        if (Math.hypot(k.x - t.x, k.z - t.z) < (k.roller > 0 ? ROLLER_SIZE : r) + fat && t.y > k.y - 0.3 && t.y < k.y + 1.9) { struck = k; done = true; break; }
      }
      if (!done && insideSolid(this.arena, t.x, t.y, t.z)) done = true;
      if (!done) continue;
      if (t.kind === 'jack' && t.y >= this.arena.killY && t.life > 0) {
        // It stays where it hits, kart or ground, and waits.
        t.stuck = struck ? struck.slot : -2;
        t.x -= t.vx * DT; t.z -= t.vz * DT;
        const g = groundAt(this.arena, t.x, t.z, t.y + 0.5);
        if (!struck && g > -Infinity && g > t.y - 1) t.y = g + 0.35;
        t.vx = t.vy = t.vz = 0; t.arm = 0.5; t.life = struck ? 1.3 : 5;
        continue;
      }
      t.life = 0;
      if (t.kind === 'bullet') { if (struck) this.hurt(struck, t.how === 'gun' ? 3 : t.how === 'crow' ? 8 : 7, t.owner, t.how); }
      else if (t.kind === 'gola') { this.events.push({ t: 'throw', slot: struck?.slot ?? -1, kind: 'gola' }); if (struck) this.freeze(struck, t.owner); }
      else if (t.y >= this.arena.killY && t.kind !== 'crow') blasts.push(t.kind === 'rocket' ? [t, 3.2, 60, 25] : t.kind === 'gundu' ? [t, 9, 150, 55] : t.kind === 'jack' ? [t, ...JACK] : [t, 4.6, 78, 30]);
    }
    for (const [t, radius, near, far] of blasts) { t.life = 0; this.blast(t, radius, near, far); }
    this.things = this.things.filter((t) => t.life > 0);
  }

  private freeze(k: Kart, by: number) {
    if (k.star > 0 || k.shield > 0 || k.roller > 0) return;
    this.hurt(k, 12, by, 'gola');
    if (!k.alive) return;
    k.frozen = FROZEN_SECONDS;
    k.charge = 0;
    this.events.push({ t: 'freeze', slot: k.slot });
  }

  private blast(t: Thing, radius: number, near: number, far: number) {
    this.events.push({ t: 'boom', x: t.x, y: t.y, z: t.z, r: radius });
    for (const k of [...this.karts.values()]) {
      if (!k.alive || this.friendly(t.owner, k)) continue;
      const dx = k.x - t.x, dz = k.z - t.z, d = Math.hypot(dx, dz);
      if (d > radius || Math.abs(k.y - t.y) > radius) continue;
      const q = d / radius;
      if (k.star <= 0 && k.shield <= 0) {
        const n = d > 0.05 ? 1 / d : 0, heavy = k.roller > 0 ? 0.3 : 1;
        k.vx += dx * n * 8 * (1 - q * 0.6) * heavy;
        k.vz += dz * n * 8 * (1 - q * 0.6) * heavy;
        k.vy = 5.5 * (1 - q * 0.5) * heavy;
        k.grounded = false;
      }
      // Your own blast shoves you but only stings.
      this.hurt(k, (near + (far - near) * q) * (k.slot === t.owner ? 0.35 : 1), t.owner, t.how);
    }
  }

  private hurt(k: Kart, dmg: number, by: number, how: WeaponId) {
    if (!k.alive || k.star > 0 || k.shield > 0) return;
    k.hp -= dmg * (k.spikes > 0 ? 0.9 : 1);
    if (by !== k.slot) { k.lastHitBy = by; k.lastHitAt = this.tick * DT; }
    this.events.push({ t: 'hit', to: k.slot, by, dmg: Math.round(dmg) });
    if (k.hp <= 0) this.smash(k, by === k.slot ? this.recentHitter(k) : by, how);
  }

  private smash(k: Kart, by: number, how: How) {
    if (!k.alive) return;
    const mode = this.settings.mode, now = this.tick * DT;
    this.letGo(k, how === 'fall');
    Object.assign(k, { alive: false, hp: 0, weapon: null, ammo: 0, star: 0, spikes: 0, frozen: 0, roller: 0, charge: 0, streak: 0, chain: 0, respawn: RESPAWN_SECONDS });
    k.deaths++;
    const o = by >= 0 && by !== k.slot ? this.karts.get(by) : undefined;
    let revenge = false;
    if (o) {
      o.smashes++;
      o.streak++;
      o.chain = now - o.chainAt < CHAIN_SECONDS ? o.chain + 1 : 1;
      o.chainAt = now;
      revenge = o.owes === k.slot;
      if (revenge) o.owes = -1;
      k.owes = o.slot;
      if (mode === 'ffa' || (mode === 'roller' && how === 'roller')) o.score++;
      // Climb a rung only with the weapon of the moment.
      if (mode === 'ladder' && how === this.rung(o)) { o.score++; if (o.star <= 0 && o.spikes <= 0) { o.weapon = null; o.ammo = 0; } }
    } else if (mode === 'ffa' && how === 'fall') k.score = Math.max(0, k.score - 1); // driving off costs a point
    if (mode === 'lives') {
      k.score = --k.lives;
      if (k.lives <= 0) { k.out = true; k.outAt = now; }
    }
    if (mode === 'laddu') {
      const n = Math.min(6, Math.ceil(k.score / 3));
      k.score -= n;
      if (how !== 'fall') for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + this.rand();
        this.toss({ kind: 'laddu', owner: NOBODY, how: 'mine', x: k.x, y: k.y + 0.8, z: k.z, vx: Math.cos(a) * 5, vy: 7, vz: Math.sin(a) * 5, life: 25, arm: 0.8 });
      }
    }
    this.events.push({ t: 'smash', by: o ? o.slot : -1, to: k.slot, how, line: Math.floor(this.rand() * 256), chain: o?.chain ?? 0, streak: o?.streak ?? 0, revenge });
  }

  /** Leaves the crown or flag behind. */
  private letGo(k: Kart, fell = false) {
    if (this.crown?.holder === k.slot) {
      this.crown = fell ? { ...this.arena.crown, holder: -1 } : { x: k.x, y: k.y, z: k.z, holder: -1 };
      this.events.push({ t: 'crown', slot: -1 });
    }
    this.flags?.forEach((f, i) => {
      if (f.holder !== k.slot) return;
      if (fell) this.sendHome(i as 0 | 1);
      else { Object.assign(f, { x: k.x, y: Math.max(k.y, groundAt(this.arena, k.x, k.z, k.y + 1)), z: k.z, holder: -1, home: false, idle: 0 }); this.events.push({ t: 'flag', what: 'dropped', team: i as 0 | 1, slot: k.slot }); }
    });
  }

  private sendHome(team: 0 | 1, slot = -1) {
    Object.assign(this.flags![team], this.arena.bases[team], { holder: -1, home: true, idle: 0 });
    this.events.push({ t: 'flag', what: 'home', team, slot });
  }

  private runFlags() {
    if (!this.flags) return;
    this.flags.forEach((f, i) => {
      const team = i as 0 | 1;
      if (f.holder >= 0) {
        const k = this.karts.get(f.holder), own = this.flags![1 - team], base = this.arena.bases[1 - team];
        if (!k) { this.sendHome(team); return; }
        f.x = k.x; f.y = k.y; f.z = k.z;
        // Home with it, and only counts while your own flag is there too.
        if (own.home && Math.hypot(k.x - base.x, k.z - base.z) < 3.6 && Math.abs(k.y - base.y) < 2) {
          k.score++;
          Object.assign(f, this.arena.bases[team], { holder: -1, home: true, idle: 0 });
          this.events.push({ t: 'flag', what: 'scored', team, slot: k.slot });
        }
        return;
      }
      if (!f.home && (f.idle += DT) > CROWN_SECONDS) { this.sendHome(team); return; }
      for (const k of this.karts.values()) {
        if (!k.alive || k.frozen > 0 || Math.hypot(k.x - f.x, k.z - f.z) > this.handling.radius + 1.3 || Math.abs(k.y - f.y) > 2) continue;
        if (k.team !== team) { f.holder = k.slot; f.home = false; f.idle = 0; this.events.push({ t: 'flag', what: 'taken', team, slot: k.slot }); break; }
        if (!f.home) { this.sendHome(team, k.slot); break; }
      }
    });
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
    const t = this.settings.teams ? this.teamScores() : [0, 0];
    return [...this.karts.values()].sort((a, b) => t[b.team] - t[a.team] || Number(a.out) - Number(b.out) || b.outAt - a.outAt || b.score - a.score || b.smashes - a.smashes || a.deaths - b.deaths || a.slot - b.slot);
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
