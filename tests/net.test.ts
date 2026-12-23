import { describe, expect, it } from 'vitest';
import { Bot } from '../src/game/bots';
import { rng } from '../src/game/match';
import { DEFAULT_SETTINGS, NO_INPUT } from '../src/game/types';
import { Client } from '../src/net/client';
import { decodeInputs, encodeInputs, roundInput } from '../src/net/codec';
import { HostSession, mergeSettings } from '../src/net/host';
import { MODE_IDS, MODES } from '../src/game/modes';
import { pair, type Weather } from '../src/net/loopback';
import { cleanLook, type Results } from '../src/net/protocol';

/** A room on a pretend clock, so minutes of play run in a moment and always the same way. */
class Sim {
  t = 1000;
  jobs: { at: number; f: () => void }[] = [];
  rand = rng(42);
  now = () => this.t;
  weather = (delay: number, jitter: number, loss: number): Weather => ({ delay, jitter, loss, now: this.now, rand: this.rand, later: (f, ms) => { this.jobs.push({ at: this.t + ms, f }); } });
  host = new HostSession({ code: 'TESTS', now: this.now, rand: this.rand });
  clients: Client[] = [];
  drivers: Bot[] = [];
  /** A phone that draws slowly: it only gets a turn every so many ticks. */
  slow = new Map<Client, number>();
  private n = 0;

  join(name: string, w: Weather, admin = false, key = `k-${name}`, pid = `p-${name}`) {
    const [mine, theirs] = pair(w);
    this.host.connect(theirs, admin, admin);
    const c = new Client(mine, this.now);
    c.hello({ pid, name, look: cleanLook(undefined), lines: [] }, key);
    this.clients.push(c);
    return Object.assign(c, { mine });
  }
  run(ms: number, each?: () => void) {
    for (const end = this.t + ms; this.t < end;) {
      this.t += 1000 / 60;
      const due = this.jobs.filter((j) => j.at <= this.t).sort((a, b) => a.at - b.at);
      this.jobs = this.jobs.filter((j) => j.at > this.t);
      for (const j of due) j.f();
      this.host.update();
      this.n++;
      for (const c of this.clients) if (this.n % (this.slow.get(c) ?? 1) === 0) c.update(() => {
        const s = c.state.slot;
        if (!this.host.match || s < 0 || this.host.phase !== 'playing') return NO_INPUT;
        return (this.drivers[s] ??= new Bot(s, 0.8, this.rand)).input(this.host.match);
      });
      each?.();
    }
  }
}

const pct = (a: number[], p: number) => a.slice().sort((x, y) => x - y)[Math.floor(a.length * p)];

it('controls survive the trip and repeat recent ones in case of loss', () => {
  const list = [{ steer: -1, throttle: 1, fire: true }, { steer: 0.5, throttle: -1, fire: false }, { steer: 0, throttle: 0, fire: true }].map(roundInput);
  expect(decodeInputs(encodeInputs(9, list))).toEqual(list.map((input, i) => ({ seq: 7 + i, input })));
});

for (const fps of [30, 20, 15]) it(`a phone drawing ${fps} frames a second still drives without being pulled back`, () => {
  const s = new Sim();
  s.join('Host', s.weather(0, 0, 0), true);
  const c = s.join('Slow', s.weather(2, 6, 0.005));
  s.slow.set(c, 60 / fps);
  s.run(300);
  s.clients[0].send({ t: 'start' });
  s.run(8000);
  const fixes: number[] = [];
  s.run(60_000, () => { if (c.frame()) fixes.push(c.lastFix); });
  console.log(`${fps} fps: own-kart correction p50 ${pct(fixes, 0.5).toFixed(3)} p95 ${pct(fixes, 0.95).toFixed(3)} m`);
  expect(pct(fixes, 0.95)).toBeLessThan(0.1);
});

describe('12 phones on one hotspot', () => {
  for (const [name, d, j, l] of [['good', 2, 6, 0.005], ['poor', 8, 45, 0.04]] as const) {
    it(`a full round in ${name} Wi-Fi stays smooth`, () => {
      const s = new Sim();
      for (let i = 0; i < 12; i++) s.join(`P${i}`, i ? s.weather(d, j, l) : s.weather(0, 0, 0), i === 0);
      s.run(300);
      s.clients[0].send({ t: 'set', settings: { maxPlayers: 12, minutes: 3, arena: 'plaza' } });
      s.run(1300);
      // The room starts at 8 places, so the last four had to wait for the host to raise it.
      s.clients = s.clients.filter((c) => c.state.status === 'in');
      expect(s.clients.length).toBe(8);
      for (let i = s.clients.length; i < 12; i++) s.join(`Q${i}`, s.weather(d, j, l));
      s.run(500);
      expect(s.host.players.size).toBe(12);
      s.clients[0].send({ t: 'start' });
      s.run(4500);
      const fixes: number[] = [], jumps: number[] = [];
      const seen = new Map<string, { x: number; z: number }>();
      const bytes = s.host.bytesOut, t0 = s.t;
      s.run(170_000, () => {
        for (const c of s.clients.slice(1)) {
          fixes.push(c.lastFix);
          const f = c.frame();
          for (const k of f?.karts ?? []) {
            const key = `${c.state.slot}:${k.slot}`, was = seen.get(key);
            if (was && k.alive) { const m = Math.hypot(k.x - was.x, k.z - was.z); if (m < 12) jumps.push(m); }
            if (k.alive) seen.set(key, { x: k.x, z: k.z }); else seen.delete(key);
          }
        }
      });
      const rate = (s.host.bytesOut - bytes) / ((s.t - t0) / 1000) / 1000;
      const ping = Math.max(...s.clients.slice(1).map((c) => c.ping));
      console.log(`${name}: own-kart correction p50 ${pct(fixes, 0.5).toFixed(3)} p95 ${pct(fixes, 0.95).toFixed(3)} p99 ${pct(fixes, 0.99).toFixed(2)} m; per-frame move p50 ${pct(jumps, 0.5).toFixed(2)} p99.9 ${pct(jumps, 0.999).toFixed(2)} m; host sends ${rate.toFixed(0)} KB/s; worst ping ${ping.toFixed(0)} ms`);
      expect(pct(fixes, 0.5)).toBeLessThan(name === 'good' ? 0.05 : 0.2);
      expect(pct(fixes, 0.95)).toBeLessThan(name === 'good' ? 0.5 : 1);
      expect(pct(jumps, 0.999)).toBeLessThan(1.6);
      s.run(12_000);
      const r = s.clients.map((c) => c.state.results?.id);
      expect(new Set(r).size).toBe(1);
      expect(r[0]).toBeTruthy();
      expect(s.clients[3].state.results!.grudges.length).toBeGreaterThan(5);
    }, 120_000);
  }
});

describe('rooms', () => {
  const small = () => {
    const s = new Sim(), w = s.weather(3, 5, 0);
    const a = s.join('Asha', s.weather(0, 0, 0), true), b = s.join('Biju', w);
    s.run(200);
    return { s, w, a, b };
  };

  it('keeps your seat and score when your phone drops out and comes back', () => {
    const { s, w, a, b } = small();
    a.send({ t: 'start' });
    s.run(6000);
    const slot = b.state.slot;
    s.host.match!.karts.get(slot)!.score = 7;
    b.mine.close();
    s.run(2000);
    expect(s.host.players.get(slot)!.away).toBe(true);
    const again = s.join('Biju', w);
    s.run(1000);
    expect(again.state.slot).toBe(slot);
    expect(again.state.arena).toBe('plaza');
    expect(s.host.match!.karts.get(slot)!.score).toBeGreaterThanOrEqual(7);
  });
  it('hands a frozen phone to a bot, and back when it wakes', () => {
    const { s, a, b } = small();
    a.send({ t: 'start' });
    s.run(5000);
    const slot = b.state.slot, hear = b.mine.onfast, away = () => s.host.players.get(slot)!;
    s.clients = [a];
    b.mine.onfast = () => {};
    s.run(8000);
    expect(away().away).toBe(true);
    expect(away().driver).not.toBeNull();
    b.mine.onfast = hear;
    s.clients = [a, b];
    s.run(1500);
    expect(away().away).toBe(false);
    expect(away().driver).toBeNull();
    expect(b.state.status).toBe('in');
  });
  it('forgets a photo when its owner leaves', () => {
    const { s, a, b } = small();
    b.send({ t: 'media', face: 'data:image/png;base64,AAAA', horn: 'AAAA' });
    s.run(200);
    const slot = b.state.slot;
    expect(a.media.get(slot)!.face).toContain('AAAA');
    b.leave();
    s.run(300);
    expect(s.host.players.has(slot)).toBe(false);
    expect(a.media.get(slot)).toEqual({ face: '', horn: '' });
  });
  it('someone who joins between rounds sees the results, not an empty lobby', () => {
    const { s, w, a } = small();
    a.send({ t: 'set', settings: { minutes: 1, rounds: 3 } });
    a.send({ t: 'start' });
    s.run(4500);
    s.host.match!.karts.get(a.state.slot)!.score = 5; // Level leaders would get extra time.
    s.host.match!.timeLeft = 0.1;
    s.run(500);
    const c = s.join('Cyril', w);
    s.run(300);
    expect(c.state.phase).toBe('results');
    expect(c.state.results!.round).toBe(1);
    s.run(16_000);
    expect(c.state.phase).toBe('countdown');
    expect(s.host.match!.karts.has(c.state.slot)).toBe(true);
  });
  it('sending controls twice as fast does not make a kart twice as fast', () => {
    const { s, a, b } = small();
    a.send({ t: 'start' });
    s.run(5000);
    let steps = 0;
    const m = s.host.match!, drive = m.drive.bind(m), slot = b.state.slot;
    m.drive = (n, i) => { if (n === slot) steps++; drive(n, i); };
    s.clients = [a];
    let seq = 100_000;
    const go = Array.from({ length: 8 }, () => ({ steer: 0, throttle: 1, fire: false }));
    s.run(5000, () => { b.mine.fast(encodeInputs((seq += 2), go)); });
    expect(steps).toBeLessThan(300 * 1.06);
  });
  it('other karts pick up smoothly after a long pause', () => {
    const { s, a, b } = small();
    a.send({ t: 'start' });
    s.run(6000);
    s.host.pause(true);
    s.run(20_000);
    s.host.pause(false);
    s.run(700);
    const newest = s.host.match!.tick, seen = (b as unknown as { playTick(): number }).playTick();
    expect(newest - seen).toBeGreaterThan(0);
    expect(newest - seen).toBeLessThan(20);
  });
  it('a shared room always has exactly one person in charge', () => {
    const s = new Sim(), w = s.weather(3, 5, 0);
    s.host = new HostSession({ code: 'LAN', now: s.now, rand: s.rand, sharedAdmin: true });
    const join = (n: string) => { const [m, t] = pair(w); s.host.connect(t); const c = new Client(m, s.now); c.hello({ pid: n, name: n, look: cleanLook(undefined), lines: [] }, n); s.clients.push(c); return Object.assign(c, { mine: m }); };
    const bosses = () => [...s.host.players.values()].filter((p) => p.admin).map((p) => p.name);
    const a = join('A'), b = join('B');
    s.run(300);
    expect(bosses()).toEqual(['A']);
    a.send({ t: 'start' });
    s.run(5000);
    a.mine.close(); b.mine.close();
    s.clients = [];
    s.run(300);
    join('C');
    s.run(300);
    expect(bosses()).toEqual(['C']);
    join('A');
    s.run(1500);
    expect(bosses()).toEqual(['C']);
  });
  it('keeps a dropped player\'s score for the whole match, but gives the seat away if the room is full', () => {
    const { s, w, a, b } = small();
    a.send({ t: 'set', settings: { maxPlayers: 2, minutes: 6 } });
    a.send({ t: 'start' });
    s.run(6000);
    s.host.match!.karts.get(1)!.score = 9;
    b.mine.close();
    s.run(150_000);
    expect(s.host.match!.karts.get(1)!.score).toBeGreaterThanOrEqual(9);
    const c = s.join('Cyril', w);
    s.run(500);
    expect(c.state.status).toBe('in');
    expect(s.host.players.size).toBe(2);
  });
  it('says so when the host goes silent, and clears it when they return', () => {
    const { s, b } = small();
    const fast = b.mine.onfast, sure = b.mine.onsure;
    b.mine.onfast = b.mine.onsure = () => {};
    s.run(4000);
    expect(b.state.quiet).toBe(true);
    Object.assign(b.mine, { onfast: fast, onsure: sure });
    s.run(1500);
    expect(b.state.quiet).toBe(false);
  });
  it('shows a photo removed while away as removed', () => {
    const { s, w, a, b } = small();
    b.send({ t: 'media', face: 'data:image/png;base64,AAAA', horn: '' });
    a.send({ t: 'start' });
    s.run(5000);
    b.mine.close();
    s.run(500);
    const again = s.join('Biju', w);
    again.send({ t: 'media', face: '', horn: '' });
    s.run(500);
    expect(a.media.get(again.state.slot)!.face).toBe('');
  });
  it('drives normally straight after waking from a long silence', () => {
    const { s, a, b } = small();
    a.send({ t: 'set', settings: { bots: false } });
    a.send({ t: 'start' });
    s.run(5000);
    const slot = b.state.slot, m = s.host.match!, hear = b.mine.onfast, sure = b.mine.onsure;
    s.clients = [a];
    b.mine.onfast = b.mine.onsure = () => {};
    s.run(30_000);
    Object.assign(b.mine, { onfast: hear, onsure: sure });
    s.clients = [a, b];
    s.run(1000);
    Object.assign(m.karts.get(slot)!, { x: 38, z: 25, y: 0, yaw: 0, vx: 0, vy: 0, vz: 0, grounded: true, alive: true, hp: 100, shield: 9 });
    s.drivers[slot] = { input: () => ({ steer: 0, throttle: 1, fire: false }) } as unknown as Bot;
    let steps = 0;
    const drive = m.drive.bind(m);
    m.drive = (n, i) => { if (n === slot) steps++; drive(n, i); };
    s.run(1000);
    expect(steps).toBeGreaterThan(50);
    expect(25 - m.karts.get(slot)!.z).toBeGreaterThan(4);
  });
  it('nobody is marked away because the host page was asleep', () => {
    const { s, a, b } = small();
    a.send({ t: 'start' });
    s.run(6000);
    let away = 0;
    s.t += 60_000;
    s.run(3000, () => { if (s.host.players.get(b.state.slot)!.away) away++; });
    expect(away).toBe(0);
  });
  it('nobody is marked away when the host comes back from a frozen page', () => {
    const { s, a, b } = small();
    a.send({ t: 'start' });
    s.run(6000);
    let away = 0;
    s.host.pause(true);
    s.t += 60_000;
    s.host.pause(false);
    if (s.host.players.get(b.state.slot)!.away) away++;
    s.run(3000, () => { if (s.host.players.get(b.state.slot)!.away) away++; });
    expect(away).toBe(0);
  });
  it('a sleeping phone that lost its place learns why when it wakes', () => {
    for (const how of ['match ended', 'took your place', 'for a while'] as const) {
      const { s, w, a, b } = small();
      if (how === 'took your place') a.send({ t: 'set', settings: { maxPlayers: 2 } });
      s.run(100);
      if (how !== 'for a while') a.send({ t: 'start' });
      s.run(6000);
      // Asleep: it neither sends nor reads, but the link is still there.
      const { onsure, onfast } = b.mine, missed: string[] = [];
      Object.assign(b.mine, { onsure: (t: string) => { missed.push(t); }, onfast() {} });
      s.clients = [a];
      s.run(how === 'for a while' ? 40_000 : 8000);
      if (how === 'match ended') a.send({ t: 'stop' });
      if (how === 'took your place') s.join('Cyril', w);
      s.run(500);
      expect([...s.host.players.values()].some((p) => p.pid === 'p-Biju')).toBe(false);
      Object.assign(b.mine, { onsure, onfast });
      missed.forEach((t) => b.mine.onsure(t));
      expect(b.state.status).toBe('closed');
      expect(b.state.why).toContain(how);
      s.run(61_000);
      expect(a.state.status).toBe('in');
    }
  });
  it('nobody can take over a seat with an id they saw in the room', () => {
    const { s, w, a, b } = small();
    for (const victim of ['p-Asha', 'p-Biju']) {
      const thief = s.join('Thief', w, false, 'guess', victim);
      s.run(300);
      expect(thief.state.slot).toBeGreaterThan(1);
      expect(thief.state.players.find((p) => p.slot === thief.state.slot)!.admin).toBe(false);
    }
    expect([a.state.status, b.state.status]).toEqual(['in', 'in']);
    expect(JSON.stringify(a.state.players)).not.toContain('k-Asha');
  });
  it('a second tab on the host phone cannot close the room', () => {
    const { s, w, a } = small();
    const tab = s.join('Asha', w);
    s.run(300);
    expect(tab.state.why).toContain('already hosting');
    expect(a.state.status).toBe('in');
  });
  it('only the host can change settings or start', () => {
    const { s, b } = small();
    b.send({ t: 'set', settings: { minutes: 6 } });
    b.send({ t: 'start' });
    s.run(200);
    expect(s.host.settings.minutes).toBe(3);
    expect(s.host.phase).toBe('lobby');
  });
  it('turns away a player when the room is full, in words', () => {
    const { s, w, a } = small();
    a.send({ t: 'set', settings: { maxPlayers: 2 } });
    s.run(100);
    const c = s.join('Cyril', w);
    s.run(200);
    expect(c.state.status).toBe('closed');
    expect(c.state.why).toContain('full');
  });
  it('ignores rubbish and trims long text', () => {
    const { s, a, b } = small();
    const got: string[] = [];
    a.onChat = (_, t) => got.push(t);
    b.mine.sure('not json');
    b.mine.sure('null');
    b.mine.fast(new Uint8Array([1, 0]));
    b.mine.fast(new Uint8Array([1, 0, 0, 0, 9, 200]));
    b.send({ t: 'chat', text: 'x'.repeat(500) });
    b.send({ t: 'media', face: 'javascript:alert(1)' });
    s.run(300);
    expect(got[0].length).toBe(120);
    expect(s.host.players.get(1)!.face).toBe('');
  });
  it('plays a three-round tournament to a podium and back to the lobby', () => {
    const { s, a } = small();
    a.send({ t: 'set', settings: { rounds: 3, minutes: 1, arena: 'random' } });
    a.send({ t: 'start' });
    const arenas = new Set<string>();
    let last: Results | null = null;
    // A level round gets extra time, so wait for the podium rather than counting seconds.
    for (let i = 0; i < 400 && !a.state.podium; i++) s.run(1000, () => { if (a.state.arena) arenas.add(a.state.arena); last = a.state.results ?? last; });
    expect(arenas.size).toBeGreaterThan(1);
    expect(last!.round).toBe(3);
    expect(a.state.podium!.length).toBe(8);
    expect(a.state.podium![0].points).toBeGreaterThanOrEqual(a.state.podium![1].points);
    s.run(31_000);
    expect(a.state.phase).toBe('lobby');
    expect(s.host.players.size).toBe(2);
  }, 60_000);
  it('stops the clock while the host is away', () => {
    const { s, a } = small();
    a.send({ t: 'start' });
    s.run(6000);
    const left = s.host.match!.timeLeft;
    s.host.pause(true);
    s.run(5000);
    expect(s.host.match!.timeLeft).toBe(left);
    s.host.pause(false);
    s.run(1000);
    expect(s.host.match!.timeLeft).toBeLessThan(left);
  });
  it('every mode plays from start to results across the network', () => {
    for (const mode of MODE_IDS) {
      const { s, a, b } = small();
      a.send({ t: 'set', settings: { mode, format: 'time', minutes: 1, target: MODES[mode].targets[0], arena: 'random' } });
      s.run(200);
      a.send({ t: 'start' });
      let carried = false;
      s.run(5000);
      for (let i = 0; i < 200 && !a.state.results; i++) s.run(1000, () => { const f = b.frame(); carried ||= !!f?.karts.some((k) => k.titan || k.frozen || k.blades) || !!f?.flags?.some((x) => x.holder >= 0) || !!f?.things.some((t) => t.kind === 'cell' || t.kind === 'scrap'); });
      expect(a.state.results?.mode, mode).toBe(mode);
      expect(b.state.results?.id, mode).toBe(a.state.results!.id);
      if (mode === 'flag' || mode === 'cell' || mode === 'scrap' || mode === 'titan') expect(carried, mode).toBe(true);
    }
  }, 120_000);
  it('someone watching has no kart, and joins the next match', () => {
    const { s, a, b } = small();
    b.send({ t: 'watch', on: true });
    s.run(200);
    a.send({ t: 'start' });
    s.run(5000);
    expect(s.host.match!.karts.has(b.state.slot)).toBe(false);
    expect(b.frame()!.karts.length).toBeGreaterThan(3);
    b.send({ t: 'watch', on: false });
    a.send({ t: 'stop' });
    s.run(300);
    a.send({ t: 'start' });
    s.run(5000);
    expect(s.host.match!.karts.has(b.state.slot)).toBe(true);
  });
  it('old saved rules still open', () => {
    const s = mergeSettings(DEFAULT_SETTINGS, { mode: 'team' as never, minutes: 5, weapons: ['rocket'], modifiers: ['tiny', 'big', 'speed'] });
    expect(s).toMatchObject({ mode: 'ffa', teams: true, minutes: 6, weapons: ['rocket'], modifiers: ['tiny', 'speed'], watch: true });
    expect(mergeSettings(s, { mode: 'lives' })).toMatchObject({ mode: 'lives', format: 'score', target: 3, teams: false });
    expect(mergeSettings(mergeSettings(DEFAULT_SETTINGS, { mode: 'flag' }), { mode: 'ffa' }).teams).toBe(false);
  });
});
