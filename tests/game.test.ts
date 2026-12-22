import { describe, expect, it } from 'vitest';
import { ARENAS, ARENA_IDS, groundAt, pushOut } from '../src/game/arena';
import { Bot, nextStep } from '../src/game/bots';
import { handlingFor, stepKart } from '../src/game/kart';
import { Match, rng } from '../src/game/match';
import { DEFAULT_SETTINGS, DT, type Input, type KartBody, type Settings } from '../src/game/types';

const body = (o: Partial<KartBody> = {}): KartBody => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, grounded: true, boost: 0, ...o });
const go: Input = { steer: 0, throttle: 1, fire: false };
const set = (o: Partial<Settings> = {}): Settings => ({ ...DEFAULT_SETTINGS, ...o });

describe('arenas', () => {
  for (const id of ARENA_IDS) {
    const a = ARENAS[id];
    it(`${a.name}: has 12 clear spawns and every crate on the ground`, () => {
      expect(a.spawns.length).toBeGreaterThanOrEqual(12);
      for (const s of [...a.spawns, ...a.crates, a.crown]) {
        expect(Math.abs(groundAt(a, s.x, s.z, s.y) - s.y), `ground at ${s.x},${s.z}`).toBeLessThan(0.05);
        const p = { ...s };
        expect(pushOut(a, p, 1, 1.2), `clear at ${s.x},${s.z}`).toBeNull();
      }
    });
    it(`${a.name}: every crate can be driven to from every spawn`, () => {
      for (const s of a.spawns) for (const c of [...a.crates, a.crown]) expect(nextStep(a, s, c), `${s.x},${s.z} to ${c.x},${c.z}`).not.toBeNull();
    });
  }
});

describe('driving', () => {
  it('reaches top speed and turns right when steering right', () => {
    const b = body({ x: 36, z: 42 }), h = handlingFor([]);
    for (let i = 0; i < 120; i++) stepKart(b, go, ARENAS.gully, h, false, DT);
    expect(Math.hypot(b.vx, b.vz)).toBeGreaterThan(19);
    const x = b.x;
    for (let i = 0; i < 20; i++) stepKart(b, { ...go, steer: 1 }, ARENAS.gully, h, false, DT);
    expect(b.x).toBeGreaterThan(x);
  });
  it('climbs a ramp onto the roof and flies off the end', () => {
    const b = body({ x: 0, z: -8 }), h = handlingFor([]);
    let high = 0, flew = false;
    for (let i = 0; i < 150; i++) { stepKart(b, go, ARENAS.gully, h, false, DT); high = Math.max(high, b.y); flew ||= !b.grounded; }
    expect(high).toBeGreaterThan(2.6);
    expect(flew).toBe(true);
  });
  it('is stopped by walls', () => {
    const b = body({ x: 38, z: -30 }), h = handlingFor([]);
    for (let i = 0; i < 200; i++) stepKart(b, go, ARENAS.gully, h, false, DT);
    expect(b.z).toBeGreaterThan(-44);
  });
  it('falls off the terrace', () => {
    const b = body({ x: 14, z: 0, yaw: -Math.PI / 4 }), h = handlingFor([]);
    for (let i = 0; i < 240; i++) stepKart(b, go, ARENAS.terrace, h, false, DT);
    expect(b.y).toBeLessThan(ARENAS.terrace.killY);
  });
});

describe('match', () => {
  const duel = (o: Partial<Settings> = {}) => {
    const m = new Match(set(o), 'gully', [{ slot: 0, team: 0 }, { slot: 1, team: o.mode === 'team' ? 0 : 1 }], 3);
    const a = m.karts.get(0)!, b = m.karts.get(1)!;
    Object.assign(a, { x: 38, z: 10, yaw: 0, shield: 0 });
    Object.assign(b, { x: 38, z: 0, yaw: 0, shield: 0 });
    return { m, a, b };
  };
  const press = (m: Match, n: number, f: (i: number) => boolean) => { for (let i = 0; i < n; i++) m.step(new Map([[0, { steer: 0, throttle: 0, fire: f(i) }]])); };

  it('two rockets smash a kart and give the point', () => {
    const { m, a, b } = duel();
    Object.assign(a, { weapon: 'rocket', ammo: 3 });
    press(m, 100, (i) => i % 30 < 5);
    expect(b.deaths).toBe(1);
    expect(a.score).toBe(1);
    expect(m.takeEvents().some((e) => e.t === 'smash' && e.by === 0 && e.to === 1 && e.how === 'rocket')).toBe(true);
  });
  it('team mates cannot hurt each other', () => {
    const { m, a, b } = duel({ mode: 'team' });
    Object.assign(a, { weapon: 'rocket', ammo: 3 });
    press(m, 100, (i) => i % 30 < 5);
    expect(b.hp).toBe(100);
  });
  it('a mine smashes the kart that drives over it', () => {
    const { m, a, b } = duel();
    Object.assign(a, { weapon: 'mine', ammo: 1 });
    press(m, 60, (i) => i === 0);
    Object.assign(b, { x: a.x, z: a.z + 2.4, vx: 0, vz: 0 });
    press(m, 2, () => false);
    expect(b.alive).toBe(false);
  });
  it('a star kart smashes by touching and takes no damage', () => {
    const { m, a, b } = duel();
    Object.assign(a, { weapon: 'star', ammo: 1 });
    press(m, 1, () => true);
    Object.assign(b, { x: a.x, z: a.z - 1.5 });
    press(m, 1, () => false);
    expect(b.alive).toBe(false);
    expect(a.score).toBe(1);
  });
  it('smashed karts come back with full health and a shield', () => {
    const { m, b } = duel();
    b.y = -50;
    press(m, 2, () => false);
    expect(b.alive).toBe(false);
    press(m, 200, () => false);
    expect(b.alive).toBe(true);
    expect(b.hp).toBe(100);
  });
  it('holding the crown scores a point a second, and falling returns it', () => {
    const { m, a } = duel({ mode: 'crown' });
    Object.assign(a, m.arena.crown);
    press(m, 125, () => false);
    expect(a.score).toBe(2);
    a.y = -50;
    press(m, 1, () => false);
    expect(m.crown!.holder).toBe(-1);
    expect(m.crown!.x).toBe(m.arena.crown.x);
  });
  it('a crown left lying somewhere goes home by itself', () => {
    const { m } = duel({ mode: 'crown' });
    Object.assign(m.crown!, { x: 30, z: 0 });
    press(m, 13 * 60, () => false);
    expect(m.crown!.x).toBe(m.arena.crown.x);
  });
});

describe('bots', () => {
  for (const id of ARENA_IDS) for (const mode of ['ffa', 'team', 'crown'] as const) {
    it(`12 bots play a full ${mode} round on ${id}`, () => {
      const rand = rng(11);
      const m = new Match(set({ mode, minutes: 2 }), id, Array.from({ length: 12 }, (_, i) => ({ slot: i, team: (i % 2) as 0 | 1 })), 5);
      const bots = Array.from({ length: 12 }, (_, i) => new Bot(i, 0.7, rand));
      let falls = 0, smashes = 0;
      while (!m.over) {
        m.step(new Map(bots.map((b) => [b.slot, b.input(m)])));
        for (const e of m.takeEvents()) if (e.t === 'smash') { smashes++; if (e.how === 'fall' && e.by < 0) falls++; }
        for (const k of m.karts.values()) if (!Number.isFinite(k.x + k.y + k.z + k.yaw)) throw new Error('kart left reality');
      }
      const total = m.ranking().reduce((s, k) => s + k.score, 0);
      console.log(`${id}/${mode}: ${smashes} smashes, ${falls} own falls, scores ${m.ranking().map((k) => k.score).join(' ')}`);
      expect(total).toBeGreaterThan(8);
      expect(falls).toBeLessThan(smashes * 0.4);
    });
  }
});
