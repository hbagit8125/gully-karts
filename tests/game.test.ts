import { describe, expect, it } from 'vitest';
import { ARENAS, ARENA_IDS, groundAt, pushOut, type Arena } from '../src/game/arena';
import { Bot } from '../src/game/bots';
import { nextStep, openSpots } from '../src/game/grid';
import { DRIFT_CHARGE, handlingFor, stepKart, usualPace } from '../src/game/kart';
import { blastDamage, WEAPONS } from '../src/game/weapons';
import { fitMode, LADDER, MODE_IDS } from '../src/game/modes';
import { Match, rng } from '../src/game/match';
import { throwPath } from '../src/game/throw';
import { DEFAULT_SETTINGS, DT, type Input, type KartBody, type Settings } from '../src/game/types';

const body = (o: Partial<KartBody> = {}): KartBody => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, spin: 0, grounded: true, boost: 0, drift: 0, ...o });
const go: Input = { steer: 0, throttle: 1, fire: false };
const set = (o: Partial<Settings> = {}): Settings => fitMode({ ...DEFAULT_SETTINGS, ...o });

describe('arenas', () => {
  for (const id of ARENA_IDS) {
    const a = ARENAS[id];
    it(`${a.name}: has 12 clear spawns and every crate on the ground`, () => {
      expect(a.spawns.length).toBeGreaterThanOrEqual(12);
      for (const s of [...a.spawns, ...a.crates, a.crown, ...a.bases]) {
        expect(Math.abs(groundAt(a, s.x, s.z, s.y) - s.y), `ground at ${s.x},${s.z}`).toBeLessThan(0.05);
        const p = { ...s };
        expect(pushOut(a, p, 1, 1.2), `clear at ${s.x},${s.z}`).toBeNull();
      }
    });
    it(`${a.name}: every crate can be driven to from every spawn`, () => {
      for (const s of a.spawns) for (const c of [...a.crates, a.crown, ...a.bases]) expect(nextStep(a, s, c), `${s.x},${s.z} to ${c.x},${c.z}`).not.toBeNull();
    });
  }
});

describe('driving', () => {
  const h = handlingFor([]), p = usualPace(h);
  /** A huge empty floor, so only the driving is tested. */
  const empty: Arena = { ...ARENAS.plaza, half: 400, solids: [{ kind: 'box', x: 0, z: 0, w: 800, d: 800, y0: -1, y1: 0, rot: 0, cos: 1, sin: 0, paint: 'floor' }], pads: [] };
  const walled: Arena = { ...empty, solids: [...empty.solids, { kind: 'box', x: 0, z: -21, w: 200, d: 2, y0: 0, y1: 3, rot: 0, cos: 1, sin: 0, paint: 'wall' }] };
  const run = (b: KartBody, i: Input, ticks: number, a = empty, each?: () => void) => { for (let n = 0; n < ticks; n++) { stepKart(b, i, a, h, p, DT); each?.(); } };
  const speed = (b: KartBody) => Math.hypot(b.vx, b.vz);
  const slide = (b: KartBody) => Math.abs(Math.atan2(b.vx * Math.cos(b.yaw) - b.vz * Math.sin(b.yaw), -b.vx * Math.sin(b.yaw) - b.vz * Math.cos(b.yaw)));

  it('is near top speed in about 1.2 seconds, and rolls to a stop', () => {
    const b = body();
    run(b, go, 72);
    expect(speed(b)).toBeGreaterThan(12);
    const c = body(); run(c, go, 40); expect(speed(c)).toBeLessThan(11);
    run(b, go, 180);
    expect(speed(b)).toBeCloseTo(14.5, 0);
    run(b, { ...go, throttle: 0 }, 60);
    expect(speed(b)).toBeGreaterThan(6);
    run(b, { ...go, throttle: 0 }, 180);
    expect(speed(b)).toBeLessThan(0.2);
  });
  it('answers the wheel within a tenth of a second', () => {
    const b = body();
    run(b, go, 120);
    run(b, { ...go, steer: 1 }, 6);
    expect(b.spin).toBeGreaterThan(2.7 * 0.6);
  });
  it('small turns grip, and holding the turn slides', () => {
    const b = body();
    run(b, go, 150);
    run(b, { ...go, steer: 0.35 }, 40);
    expect(slide(b)).toBeLessThan(0.16);
    let turned = 0, ticks = 0, slip = 0, last = b.yaw;
    while (turned < Math.PI * 2 && ticks < 600) {
      run(b, { ...go, steer: 1 }, 1);
      let d = last - b.yaw; if (d < -Math.PI) d += Math.PI * 2;
      turned += d; last = b.yaw; ticks++; slip = Math.max(slip, slide(b));
    }
    console.log(`full circle ${(ticks / 60).toFixed(2)} s at ${speed(b).toFixed(1)} m/s, slides ${(slip * 57.3).toFixed(0)} degrees`);
    expect(ticks / 60).toBeGreaterThan(2.1); expect(ticks / 60).toBeLessThan(3.2);
    expect(slip).toBeGreaterThan(0.4); expect(slip).toBeLessThan(0.8);
    expect(speed(b)).toBeGreaterThan(10);
  });
  it('the drift key turns tighter, and a long drift pays out a push', () => {
    const plain = body(), hand = body();
    run(plain, go, 150); run(hand, go, 150);
    run(plain, { ...go, steer: 1 }, 76); run(hand, { ...go, steer: 1, drift: true }, 76);
    expect(slide(hand)).toBeGreaterThan(slide(plain) + 0.15);
    
    expect(hand.drift).toBeGreaterThanOrEqual(DRIFT_CHARGE);
    run(hand, go, 1);
    expect(hand.boost).toBeGreaterThan(0.5); expect(hand.drift).toBe(0);
    const brief = body();
    run(brief, go, 150); run(brief, { ...go, steer: 1, drift: true }, 20); run(brief, go, 1);
    expect(brief.boost).toBe(0);
  });
  it('a glancing wall turns the kart along it and keeps its speed, a straight one bounces it', () => {
    const b = body({ z: -8, yaw: -1 });
    run(b, go, 40, walled);
    run(b, go, 150, walled);
    expect(speed(b)).toBeGreaterThan(11);
    expect(Math.abs(b.yaw + Math.PI / 2)).toBeLessThan(0.12);
    const c = body({ z: 0 });
    let back = 0;
    run(c, go, 110, walled, () => { back = Math.max(back, c.vz); });
    expect(back).toBeGreaterThan(2.5); expect(c.z).toBeGreaterThan(-20);
  });
  it('a speed pad helps along its arrows and does nothing the other way', () => {
    const a: Arena = { ...empty, pads: [{ x: 0, y: 0, z: -20, yaw: 0, lift: 0 }] };
    const along = body(), against = body({ z: -40, yaw: Math.PI }), bare = body({ z: -40, yaw: Math.PI });
    let top = 0;
    run(along, go, 120, a, () => { top = Math.max(top, speed(along)); });
    expect(top).toBeGreaterThan(17);
    // The old bug: a kart coming the other way was thrown back and pushed on again for ever.
    let boosted = 0, turnedBack = false;
    run(against, go, 400, a, () => { boosted = Math.max(boosted, against.boost); turnedBack ||= against.vz < -0.1; });
    run(bare, go, 400);
    expect(boosted).toBe(0); expect(turnedBack).toBe(false);
    expect(against.z).toBeCloseTo(bare.z, 3);
  });
  it('braking cancels a push, and nothing drives a kart that is not asking', () => {
    const a: Arena = { ...empty, pads: [{ x: 0, y: 0, z: -20, yaw: 0, lift: 0 }] }, b = body();
    run(b, go, 400, a, () => { if (b.boost > 0) return; });
    const c = body({ z: -19, vz: -8 });
    run(c, { ...go, throttle: 0 }, 1, a); expect(c.boost).toBeGreaterThan(0);
    run(c, { ...go, throttle: -1 }, 1, a); expect(c.boost).toBe(0);
    run(c, { ...go, throttle: 0 }, 300, a); expect(speed(c)).toBeLessThan(0.2);
  });
  it('a lift pad throws a kart up onto the bridge', () => {
    const b = body({ x: -6, z: 20, yaw: Math.PI });
    let high = 0;
    run(b, go, 110, ARENAS.plaza, () => { high = Math.max(high, b.y); if (b.z > 45) b.vx = b.vz = 0; });
    run(b, { ...go, throttle: 0 }, 60, ARENAS.plaza);
    expect(high).toBeGreaterThan(4); expect(b.y).toBeCloseTo(3.6, 1);
  });
  it('climbs a ramp onto a corner deck, and is stopped by the wall behind', () => {
    const b = body({ x: 41, z: 6, yaw: Math.PI });
    run(b, go, 300, ARENAS.plaza);
    expect(b.y).toBeCloseTo(3.6, 1); expect(b.z).toBeLessThan(58);
  });
  it('falls off the deck', () => {
    const b = body({ x: 20, z: 6, yaw: -Math.PI / 4 });
    run(b, go, 300, ARENAS.deck);
    expect(b.y).toBeLessThan(ARENAS.deck.killY);
  });
  it('rides up the wall of the bowl and is kept in by it', () => {
    const b = body({ x: 20, z: 0, yaw: -Math.PI / 2 });
    let high = 0;
    run(b, go, 400, ARENAS.bowl, () => { high = Math.max(high, b.y); });
    expect(high).toBeGreaterThan(4); expect(Math.hypot(b.x, b.z)).toBeLessThanOrEqual(61.01);
  });
  it('drives under the bridge in the canyon as well as over it', () => {
    const b = body({ x: 3, z: 12 });
    run(b, go, 160, ARENAS.canyon);
    expect(b.z).toBeLessThan(-8); expect(b.y).toBeLessThan(0.1);
    const c = body({ x: 20, z: 0, y: 3, yaw: Math.PI / 2 });
    run(c, go, 200, ARENAS.canyon);
    expect(c.x).toBeLessThan(-14); expect(c.y).toBeCloseTo(3, 1);
  });
});

describe('match', () => {
  const duel = (o: Partial<Settings> = {}) => {
    const m = new Match(set(o), 'plaza', [{ slot: 0, team: 0 }, { slot: 1, team: o.teams ? 0 : 1 }], 3);
    const a = m.karts.get(0)!, b = m.karts.get(1)!;
    Object.assign(a, { x: 46, y: 0, z: 12, yaw: 0, shield: 0 });
    Object.assign(b, { x: 46, y: 0, z: 2, yaw: 0, shield: 0 });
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
    const { m, a, b } = duel({ teams: true });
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
  it('an overdrive kart smashes by touching and takes no damage', () => {
    const { m, a, b } = duel();
    Object.assign(a, { weapon: 'overdrive', ammo: 1 });
    press(m, 1, () => true);
    Object.assign(b, { x: a.x, z: a.z - 1.5 });
    press(m, 1, () => false);
    expect(b.alive).toBe(false);
    expect(a.score).toBe(1);
  });
  it('smashed karts come back with full health and a shield', () => {
    const { m, b } = duel();
    b.y = -50; b.x = 200;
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
    a.y = -50; a.x = 200;
    press(m, 1, () => false);
    expect(m.crown!.holder).toBe(-1);
    expect(m.crown!.x).toBe(m.arena.crown.x);
  });
  it('a crown left lying somewhere goes home by itself', () => {
    const { m } = duel({ mode: 'crown' });
    Object.assign(m.crown!, { x: 36, z: 12 });
    press(m, 13 * 60, () => false);
    expect(m.crown!.x).toBe(m.arena.crown.x);
  });

  // The weapons and modes added in the second big update.
  it('the auto turret finds a kart beside you', () => {
    const { m, a, b } = duel();
    Object.assign(a, { weapon: 'turret', ammo: 60 });
    Object.assign(b, { x: 40, z: 14 });
    press(m, 260, () => true);
    expect(b.deaths + Number(b.hp < 60)).toBeGreaterThan(0);
  });
  it('a cannon clears everyone near where it lands, but not from far away', () => {
    const { m, a, b } = duel();
    Object.assign(a, { weapon: 'cannon', ammo: 1, z: 18 }); Object.assign(b, { z: 0 });
    press(m, 120, (i) => i === 0);
    expect(b.deaths).toBe(1);
    expect(a.hp).toBe(100);
  });
  it('a sticky bomb goes further the longer fire is held, and sticks', () => {
    const land = (hold: number) => {
      const { m, a, b } = duel();
      Object.assign(a, { weapon: 'sticky', ammo: 2, x: 48, z: 16, yaw: 0 }); Object.assign(b, { x: -40, z: 0 });
      press(m, 130, (i) => i < hold);
      const t = m.things.find((x) => x.kind === 'sticky')!;
      expect(t.stuck).toBe(-2);
      return a.z - t.z;
    };
    const near = land(3), far = land(70);
    expect(near).toBeGreaterThan(4); expect(near).toBeLessThan(11);
    expect(far).toBeGreaterThan(near + 8);
  });
  it('the cryo gun freezes, and ramming the ice smashes it', () => {
    const { m, a, b } = duel();
    Object.assign(a, { weapon: 'cryo', ammo: 3 });
    press(m, 40, (i) => i === 0);
    expect(b.frozen).toBeGreaterThan(0); expect(b.alive).toBe(true);
    m.drive(1, go);
    expect(Math.hypot(b.vx, b.vz)).toBeLessThan(0.5);
    Object.assign(a, { x: b.x, z: b.z + 1.5 });
    press(m, 1, () => false);
    expect(b.alive).toBe(false); expect(a.score).toBe(1);
  });
  it('the blade ring smashes on touch, and two rings smash each other', () => {
    const { m, a, b } = duel();
    Object.assign(a, { weapon: 'blades', ammo: 6 });
    press(m, 1, () => true);
    Object.assign(b, { x: a.x, z: a.z - 2.3 });
    press(m, 1, () => false);
    expect(b.alive).toBe(false);
    const two = duel();
    Object.assign(two.a, { blades: 5 }); Object.assign(two.b, { blades: 5, x: two.a.x, z: two.a.z - 2 });
    press(two.m, 1, () => false);
    expect([two.a.alive, two.b.alive]).toEqual([false, false]);
  });
  it('the attack drone hovers and shoots a rival by itself', () => {
    const { m, a, b } = duel();
    Object.assign(a, { weapon: 'drone', ammo: 1 });
    Object.assign(b, { z: -4 });
    press(m, 500, (i) => i === 0);
    expect(b.deaths + Number(b.hp < 80)).toBeGreaterThan(0);
  });
  it('a score target ends the round, for teams on their total', () => {
    const { m, a } = duel({ format: 'score', target: 5 });
    a.score = 4; press(m, 1, () => false); expect(m.over).toBe(false);
    a.score = 5; press(m, 1, () => false); expect(m.over).toBe(true);
    const t = duel({ format: 'score', target: 5, teams: true });
    t.a.score = 3; t.b.score = 2; press(t.m, 1, () => false);
    expect(t.m.over).toBe(true);
  });
  it('the last one with lives left wins, and stays out once out', () => {
    const { m, a, b } = duel({ mode: 'lives', target: 1 });
    Object.assign(a, { weapon: 'rocket', ammo: 3 });
    press(m, 90, (i) => i % 30 < 5);
    expect(b.out).toBe(true); expect(m.over).toBe(true); expect(m.ranking()[0]).toBe(a);
  });
  it('the weapon ladder only counts the weapon of the moment', () => {
    const { m, a, b } = duel({ mode: 'ladder' });
    Object.assign(a, { weapon: 'rocket', ammo: 3 });
    press(m, 90, (i) => i % 30 < 5);
    expect(b.deaths).toBe(1); expect(a.score).toBe(LADDER[0] === 'rocket' ? 1 : 0);
    Object.assign(b, { alive: true, hp: 1, shield: 0, x: a.x, z: a.z - 8 });
    Object.assign(a, { weapon: LADDER[0], ammo: 10, fireHeld: false, cooldown: 0 });
    press(m, 60, () => true);
    expect(a.score).toBe(1);
  });
  it('the keys turn a kart into a titan that flattens others', () => {
    const { m, a, b } = duel({ mode: 'titan' });
    press(m, 120, () => false);
    const key = m.things.find((t) => t.kind === 'key')!;
    Object.assign(a, { x: key.x, y: key.y, z: key.z });
    press(m, 1, () => false);
    expect(a.titan).toBeGreaterThan(10);
    Object.assign(b, { x: a.x, y: a.y, z: a.z - 2.5, shield: 0 });
    press(m, 1, () => false);
    expect(b.alive).toBe(false); expect(a.score).toBe(1);
  });
  it('power cells count, and a smashed kart drops some of its scrap', () => {
    const { m, a } = duel({ mode: 'cell' });
    press(m, 1, () => false);
    const t = m.things.find((x) => x.kind === 'cell')!;
    Object.assign(a, { x: t.x, y: t.y, z: t.z });
    press(m, 1, () => false);
    expect(a.score).toBe(1);
    const l = duel({ mode: 'scrap' });
    l.b.score = 9; Object.assign(l.a, { weapon: 'rocket', ammo: 3 });
    press(l.m, 90, (i) => i % 30 < 5);
    expect(l.b.score).toBeLessThan(9);
    expect(l.m.things.filter((x) => x.kind === 'scrap').length).toBeGreaterThan(3);
  });
  it('a blast hurts less further out, and not at all outside its ring', () => {
    const B = WEAPONS.rocket.blast!;
    expect(blastDamage(B, 0)).toBe(B.near); expect(blastDamage(B, B.r)).toBeCloseTo(B.far); expect(blastDamage(B, B.r + 0.1)).toBe(0);
    expect(blastDamage(B, B.r * 0.7)).toBeLessThan(blastDamage(B, B.r * 0.4));
  });
  it('your own blast throws you but never hurts you', () => {
    const { m, a, b } = duel();
    Object.assign(b, { z: a.z - 2.6 }); Object.assign(a, { weapon: 'rocket', ammo: 1 });
    press(m, 12, (i) => i === 0);
    expect(b.hp).toBeLessThan(60); expect(a.hp).toBe(100); expect(Math.hypot(a.vx, a.vz)).toBeGreaterThan(1);
  });
  it('a hit throws a kart the way the shot was going, and says so', () => {
    const { m, a, b } = duel();
    Object.assign(a, { weapon: 'rocket', ammo: 1 });
    press(m, 30, (i) => i === 0);
    expect(b.vz).toBeLessThan(-3); expect(b.grounded && b.y === 0).toBe(false);
    const hit = m.takeEvents().find((e) => e.t === 'hit');
    expect(hit).toMatchObject({ to: 1, by: 0, how: 'rocket', dmg: 65 });
    expect((hit as { dz: number }).dz).toBeLessThan(-0.9);
  });
  it('a faster kart shoves a slower one, and a side hit spins it', () => {
    const { m, a, b } = duel();
    Object.assign(a, { z: 6, vz: -14 }); Object.assign(b, { z: 3.8, yaw: Math.PI / 2, x: a.x + 0.4 });
    press(m, 2, () => false);
    expect(b.vz).toBeLessThan(-7); expect(a.vz).toBeGreaterThan(-6); expect(Math.abs(b.spin)).toBeGreaterThan(0.5);
    expect(m.takeEvents().some((e) => e.t === 'bump')).toBe(true);
  });
  it('a flag scores only when carried home while your own is there', () => {
    const { m, a, b } = duel({ mode: 'flag' }), [home, away] = [m.arena.bases[a.team], m.arena.bases[1 - a.team]];
    Object.assign(b, { x: 36, z: 36, shield: 0 });
    Object.assign(a, away); press(m, 1, () => false);
    expect(m.flags![1 - a.team].holder).toBe(0);
    m.flags![a.team].home = false; m.flags![a.team].x = 30;
    Object.assign(a, home); press(m, 1, () => false);
    expect(a.score).toBe(0);
    m.flags![a.team].home = true; press(m, 1, () => false);
    expect(a.score).toBe(1); expect(m.flags![1 - a.team].home).toBe(true);
  });
  it('one-hit karts go with any hit, and a revenge smash is marked', () => {
    const { m, a, b } = duel({ modifiers: ['glass'] });
    a.hp = b.hp = 1; a.owes = 1;
    Object.assign(a, { weapon: 'mg', ammo: 24 });
    press(m, 60, () => true);
    expect(b.deaths).toBe(1);
    expect(m.takeEvents().find((e) => e.t === 'smash')).toMatchObject({ revenge: true, chain: 1, streak: 1 });
  });
  it('every arena has plenty of open ground for things to collect', () => {
    for (const id of ARENA_IDS) { const n = openSpots(ARENAS[id]).length; console.log(`${id}: ${n} open spots, ${ARENAS[id].solids.length} solids, ${ARENAS[id].crates.length} crates`); expect(n).toBeGreaterThan(150); }
  });
});

describe('bots', () => {
  const plays = [...ARENA_IDS.flatMap((id) => (['ffa', 'crown'] as const).map((mode) => [id, mode] as const)), ...MODE_IDS.filter((m) => m !== 'ffa' && m !== 'crown').flatMap((mode, i) => [[ARENA_IDS[i % 6], mode] as const, [ARENA_IDS[(i + 3) % 6], mode] as const])];
  for (const [id, mode] of plays) {
    it(`12 bots play a full ${mode} round on ${id}`, () => {
      const rand = rng(11), teams = mode === 'crown';
      const m = new Match(set({ mode, format: 'time', minutes: mode === 'flag' ? 6 : 3, teams }), id, Array.from({ length: 12 }, (_, i) => ({ slot: i, team: (i % 2) as 0 | 1 })), 5);
      const bots = Array.from({ length: 12 }, (_, i) => new Bot(i, 0.7, rand));
      let falls = 0, smashes = 0, still = 0, ticks = 0;
      const how: Record<string, number> = {};
      while (!m.over && ticks++ < 15 * 3600) {
        m.step(new Map(bots.map((b) => [b.slot, b.input(m)])));
        for (const e of m.takeEvents()) if (e.t === 'smash') { smashes++; how[e.how] = (how[e.how] ?? 0) + 1; if (e.how === 'fall' && e.by < 0) falls++; }
        for (const k of m.karts.values()) { if (!Number.isFinite(k.x + k.y + k.z + k.yaw)) throw new Error('kart left reality'); if (k.alive && !k.frozen && Math.hypot(k.vx, k.vz) < 1) still++; }
      }
      const total = m.ranking().reduce((s, k) => s + k.score, 0);
      console.log(`${id}/${mode}: ${(ticks / 60).toFixed(0)} s, ${smashes} smashes, ${falls} own falls, still ${((still / ticks / 12) * 100).toFixed(0)}%, scores ${m.ranking().map((k) => k.score).join(' ')}, by ${Object.entries(how).sort((a, b) => b[1] - a[1]).map(([w, n]) => `${w} ${n}`).join(' ')}`);
      if (mode === 'lives') expect(m.ranking().filter((k) => !k.out).length).toBe(1);
      else expect(total).toBeGreaterThan(mode === 'flag' ? 0 : mode === 'titan' ? 4 : 8);
      expect(falls).toBeLessThan(Math.max(6, smashes * 0.45));
      expect(still / ticks / 12).toBeLessThan(0.2);
    }, 60_000);
  }
});

describe('extra time and throws', () => {
  const round = (scores: number[], more = {}) => {
    const m = new Match({ ...DEFAULT_SETTINGS, minutes: 1, ...more }, 'plaza', scores.map((_, slot) => ({ slot, team: (slot % 2) as 0 | 1 })));
    scores.forEach((n, i) => { m.karts.get(i)!.score = n; });
    m.timeLeft = 0.01;
    return m;
  };
  it('a clear leader wins when the clock runs out', () => {
    const m = round([3, 2, 1]);
    m.step();
    expect([m.over, m.extra]).toEqual([true, false]);
  });
  it('level leaders play on until the next point', () => {
    const m = round([3, 3, 1]);
    m.step();
    expect([m.over, m.extra]).toEqual([false, true]);
    expect(m.takeEvents().some((e) => e.t === 'extra')).toBe(true);
    for (let i = 0; i < 60; i++) m.step();
    expect(m.over).toBe(false);
    m.karts.get(1)!.score++;
    m.step();
    expect(m.over).toBe(true);
    expect(m.ranking()[0].slot).toBe(1);
  });
  it('extra time runs out once, and then it is a draw', () => {
    const m = round([2, 2]);
    let n = 0;
    while (!m.over && n < 5000) { m.step(); n++; }
    expect(n / 60).toBeCloseTo(30, 0);
  });
  it('teams that are level get extra time too', () => {
    const m = round([1, 2, 2, 1], { teams: true });
    m.step();
    expect(m.extra).toBe(true);
  });
  it('a throw lands where the dotted line says', () => {
    for (const pull of [0.2, 0.6, 1]) {
      const m = new Match({ ...DEFAULT_SETTINGS }, 'bowl', [{ slot: 0, team: 0 }]), k = m.karts.get(0)!;
      Object.assign(k, { x: 30, z: 30, y: 0, yaw: 0.6, vx: 4, vz: -5 });
      const path = throwPath(m.arena, k, m.handling.radius, pull);
      m.give(k, 'sticky'); k.cooldown = 0; k.charge = pull - 0.001; k.fireHeld = true;
      m.step(new Map([[0, { steer: 0, throttle: 0, fire: false }]]));
      let t = m.things.find((x) => x.kind === 'sticky')!;
      expect(t).toBeTruthy();
      for (let i = 0; i < 200 && t.stuck === -1; i++) { m.step(); t = m.things.find((x) => x.kind === 'sticky') ?? t; }
      expect(Math.hypot(t.x - path[path.length - 3], t.z - path[path.length - 1])).toBeLessThan(0.8);
    }
  });
});
