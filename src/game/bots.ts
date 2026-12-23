/** Computer drivers. They find their way on a coarse grid and use the same controls as people. */
import { groundAt } from './arena';
import { nextStep } from './grid';
import type { Match } from './match';
import { DT, NO_INPUT, NOBODY, type Input, type Kart } from './types';

export class Bot {
  private think = 0;
  private aim: { x: number; z: number } | null = null;
  private stuck = 0;
  private back = 0;
  private wobble: number;
  private trap = 0;
  private side = 0;
  /** Seconds spent circling a rival without getting a shot, and seconds left of driving off to try again. */
  private dizzy = 0;
  private off = 0;
  private away: { x: number; z: number } | null = null;

  constructor(readonly slot: number, private skill = 0.7, private rand: () => number = Math.random) {
    this.wobble = rand() * 10;
  }

  input(m: Match): Input {
    const me = m.karts.get(this.slot);
    if (!me || !me.alive || me.frozen > 0) { this.aim = null; this.stuck = 0; return NO_INPUT; }
    this.wobble += DT;
    this.think -= DT;
    const foe = this.nearestFoe(m, me);
    const close = foe && Math.hypot(foe.x - me.x, foe.z - me.z) < 10 && Math.abs(turnTo(me, foe)) > 0.7;
    this.dizzy = close ? this.dizzy + DT : Math.max(0, this.dizzy - DT);
    this.off -= DT;
    if (this.dizzy > 1.8) {
      this.dizzy = 0;
      this.off = 1.2 + this.rand() * 1.8;
      this.away = m.arena.spawns[Math.floor(this.rand() * m.arena.spawns.length)];
    }
    if (this.think <= 0) {
      this.think = 0.25 + this.rand() * 0.2;
      const goal = this.off > 0 && !me.overdrive && !me.blades && !me.titan ? this.away : this.goal(m, me, foe);
      this.aim = goal ? nextStep(m.arena, me, goal) : null;
    }
    const speed = Math.hypot(me.vx, me.vz);
    this.stuck = speed < 1.5 ? this.stuck + DT : 0;
    if (this.stuck > 0.9) { this.back = 0.7; this.stuck = 0; }
    if (this.back > 0) {
      this.back -= DT;
      const s = this.side || (this.slot % 2 ? 1 : -1);
      if (this.back <= 0) this.side = 0;
      // Don't reverse off the other side.
      const clear = groundAt(m.arena, me.x + Math.sin(me.yaw) * 3, me.z + Math.cos(me.yaw) * 3, me.y + 0.5) > -Infinity;
      return { steer: s, throttle: clear ? -1 : 0, fire: false };
    }
    if (!this.aim) return { steer: 0, throttle: 0.5, fire: false };
    const err = turnTo(me, this.aim) + Math.sin(this.wobble * 1.7) * 0.12 * (1 - this.skill);
    const steer = Math.max(-1, Math.min(1, err * 2.4));
    let throttle = Math.abs(err) > 1.2 ? 0.35 : Math.abs(err) > 0.7 ? 0.65 : 1;
    // Lift off before a drop.
    for (const t of [0.25, 0.5, 0.75]) {
      if (me.grounded && groundAt(m.arena, me.x + me.vx * t, me.z + me.vz * t, me.y + 0.5) === -Infinity) { throttle = speed > 2.5 ? -1 : 0.3; break; }
    }
    // Nose already at the edge: back up and turn, instead of creeping over it.
    if (me.grounded && speed < 6 && groundAt(m.arena, me.x - Math.sin(me.yaw) * 2.6, me.z - Math.cos(me.yaw) * 2.6, me.y + 0.5) === -Infinity) { this.back = 0.7; this.side = -Math.sign(err) || 1; }
    return { steer, throttle, fire: this.wantsToFire(m, me, foe) };
  }

  private nearestFoe(m: Match, me: Kart): Kart | null {
    let best: Kart | null = null, bd = 1e9;
    for (const k of m.karts.values()) {
      if (k === me || !k.alive || (m.settings.teams && k.team === me.team)) continue;
      const d = Math.hypot(k.x - me.x, k.z - me.z);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  }

  private goal(m: Match, me: Kart, foe: Kart | null): { x: number; z: number } | null {
    const mode = m.settings.mode, far = (p: { x: number; z: number }) => Math.hypot(p.x - me.x, p.z - me.z);
    const closest = <T extends { x: number; y: number; z: number }>(list: T[]) => list.reduce<T | null>((b, p) => (!b || far(p) + Math.abs(p.y - me.y) * 5 < far(b) + Math.abs(b.y - me.y) * 5 ? p : b), null);
    if (me.overdrive > 0 || me.blades > 0 || me.titan > 0) return foe;
    if (m.crown && m.crown.holder !== me.slot && (m.crown.holder < 0 || me.weapon)) return m.crown;
    if (m.flags) {
      const own = m.flags[me.team], theirs = m.flags[1 - me.team], base = m.arena.bases[me.team];
      if (theirs.holder === me.slot) return base;
      // One in three stays back to look after their own flag.
      if (!own.home && (own.holder < 0 || me.slot % 3 === 0 || me.weapon)) return own;
      if (theirs.holder < 0 && (me.weapon || me.slot % 3)) return theirs;
    }
    if (mode === 'titan') {
      const boss = [...m.karts.values()].find((k) => k.titan > 0 && k !== me), key = m.things.find((t) => t.kind === 'key');
      if (key) return key;
      if (boss) {
        // Run for whichever corner is furthest from the titan but not past it.
        return m.arena.spawns.reduce((b, p) => { const v = Math.hypot(p.x - boss.x, p.z - boss.z) * 1.5 - far(p); return v > b.v ? { p, v } : b; }, { p: m.arena.spawns[0], v: -1e9 }).p;
      }
    }
    const loot = mode === 'cell' || mode === 'scrap' ? closest(m.things.filter((t) => t.owner === NOBODY)) : null;
    if (!me.weapon) {
      const box = closest(m.crates.filter((c) => c.wait <= 1));
      if (loot && (!box || far(loot) < far(box) * 1.5)) return loot;
      if (box) return box;
    }
    if (loot) return loot;
    return foe && { x: foe.x + foe.vx * 0.35, z: foe.z + foe.vz * 0.35 };
  }

  private wantsToFire(m: Match, me: Kart, foe: Kart | null): boolean {
    const w = me.weapon;
    if (!w || me.overdrive > 0 || me.blades > 0) return false;
    const d = foe ? Math.hypot(foe.x - me.x, foe.z - me.z) : 1e9;
    // Already winding up a throw: let go once it will reach.
    if (w === 'sticky' && me.charge > 0) return me.charge < Math.max(0.05, Math.min(0.98, (d - 7) / 17));
    if (me.fireHeld && w !== 'mg' && w !== 'turret') return false;
    if (w === 'mine' || w === 'decoy') {
      this.trap -= DT;
      if (this.trap > 0) return false;
      this.trap = 0.8 + this.rand() * 2.2;
      return true;
    }
    if (!foe || foe.shield > 0) return false;
    if (w === 'overdrive' || w === 'blades') return d < 16;
    if (w === 'turret') return d < 22;
    if (w === 'drone') return d < 20 && this.rand() < 0.05;
    const speed = { grenade: 17, sticky: 16, cannon: 20, cryo: 29 }[w as string] ?? 33, lead = d / speed;
    const off = Math.abs(turnTo(me, { x: foe.x + foe.vx * lead, z: foe.z + foe.vz * lead }));
    if (this.rand() > this.skill * 0.35 || m.tick < 60) return false;
    if (w === 'grenade') return off < 0.18 && d > 11 && d < 20;
    if (w === 'sticky') return off < 0.3 && d < 24;
    if (w === 'cannon') return off < 0.35 && d > 9 && d < 40;
    return off < 0.1 + 1.6 / Math.max(d, 4) && d < (w === 'cryo' ? 20 : 34) && Math.abs(foe.y - me.y) < 2.5;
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
