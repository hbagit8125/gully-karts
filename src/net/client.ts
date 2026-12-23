/**
 * A player's side of the room. Predicts your own kart so it reacts at once, and
 * plays everyone else back slightly in the past so late messages don't show.
 */
import { ARENAS, type Arena } from '../game/arena';
import { handlingFor, stepKart, usualPace, type Handling } from '../game/kart';
import { DT, type ArenaId, type GameEvent, type Input, type KartBody, type Pace, type Phase, type Settings, type WeaponId } from '../game/types';
import { decodePing, decodeSnapshot, encodeInputs, encodePing, INPUT_HISTORY, MSG, roundInput, type SnapKart, type Snapshot, type SnapThing } from './codec';
import { VERSION, type FromHost, type Link, type Profile, type ResultRow, type Results, type RoomPlayer, type ToHost } from './protocol';

export interface ViewKart extends SnapKart {
  /** Set on your own kart, which is predicted rather than played back. */
  mine: boolean;
}

export interface Frame {
  karts: ViewKart[];
  things: SnapThing[];
  crates: boolean[];
  crown: Snapshot['crown'];
  flags: Snapshot['flags'];
  timeLeft: number;
  live: boolean;
}

export interface ClientState {
  status: 'joining' | 'in' | 'closed';
  why: string;
  slot: number;
  code: string;
  players: RoomPlayer[];
  settings: Settings | null;
  phase: Phase;
  paused: boolean;
  /** Nothing heard from the host for a while. */
  quiet: boolean;
  arena: ArenaId | null;
  round: number;
  rounds: number;
  /** When karts are let go, on this phone's clock. */
  startsAt: number;
  results: Results | null;
  nextAt: number;
  podium: ResultRow[] | null;
}

export class Client {
  state: ClientState = {
    status: 'joining', why: '', slot: -1, code: '', players: [], settings: null, phase: 'lobby', paused: false, quiet: false,
    arena: null, round: 1, rounds: 1, startsAt: 0, results: null, nextAt: 0, podium: null,
  };
  media = new Map<number, { face: string; horn: string }>();
  ping = -1;
  /** Recent round trips in ms, for the connection check. */
  pings: number[] = [];
  jitter = 4;
  /** Size of the last correction to your own kart, in metres. Tests watch this. */
  lastFix = 0;
  onState: () => void = () => {};
  onEvents: (list: GameEvent[]) => void = () => {};
  onChat: (slot: number, text: string) => void = () => {};
  onHorn: (slot: number) => void = () => {};
  onMedia: (slot: number) => void = () => {};

  private seq = 0;
  private pending: { seq: number; input: Input }[] = [];
  private body: KartBody | null = null;
  private err = { x: 0, y: 0, z: 0, yaw: 0 };
  private snaps: Snapshot[] = [];
  private events: { tick: number; list: GameEvent[] }[] = [];
  private offset: number | null = null;
  /** Height and heading one step ago, so turning and climbing are drawn as smoothly as driving ahead. */
  private was = { y: 0, yaw: 0 };
  private lastSample = 0;
  private acc = 0;
  private unsent = 0;
  private lastNow: number;
  private heardAt: number;
  private lastPing = 0;
  private arena: Arena | null = null;
  handling: Handling = handlingFor([]);
  private recent: Input[] = [];

  constructor(private link: Link, private now: () => number = () => performance.now()) {
    this.lastNow = this.heardAt = now();
    link.onsure = (t) => { this.heard(); this.hear(JSON.parse(t)); };
    link.onfast = (b) => {
      this.heard();
      if (b[0] === MSG.SNAP) this.snapshot(decodeSnapshot(b));
      else if (b[0] === MSG.PING) link.fast(encodePing(MSG.PONG, decodePing(b)));
      else if (b[0] === MSG.PONG) { const p = this.now() - decodePing(b); this.pings.push(p); if (this.pings.length > 240) this.pings.shift(); this.ping = this.ping < 0 ? p : this.ping * 0.75 + p * 0.25; }
    };
    link.onclose = () => this.end(this.state.why || 'Lost the connection to the host.');
  }

  /** Only the profile goes in here. Photos and recordings travel separately. */
  hello({ pid, name, look, lines }: Profile, key: string) { this.send({ t: 'hello', v: VERSION, me: { pid, name, look, lines }, key }); }
  send(m: ToHost) { if (this.state.status !== 'closed') this.link.sure(JSON.stringify(m)); }
  leave() { this.send({ t: 'leave' }); this.state = { ...this.state, status: 'closed', why: 'left' }; setTimeout(() => this.link.close(), 100); }

  private heard() {
    this.heardAt = this.now();
    if (this.state.quiet) this.set({ quiet: false });
  }
  private set(s: Partial<ClientState>) {
    this.state = { ...this.state, ...s };
    this.onState();
  }
  private end(why: string) {
    if (this.state.status !== 'closed') this.set({ status: 'closed', why });
  }

  private hear(m: FromHost) {
    switch (m.t) {
      case 'welcome': this.set({ status: 'in', slot: m.slot, code: m.code }); break;
      case 'no': case 'bye': this.end(m.why); this.link.close(); break;
      case 'room': {
        const back = m.phase === 'lobby' && this.state.phase !== 'lobby';
        this.set({ players: m.players, settings: m.settings, phase: m.phase, paused: m.paused, ...(back ? { arena: null, results: null, podium: null } : {}) });
        break;
      }
      case 'media': this.media.set(m.slot, { face: m.face ?? '', horn: m.horn ?? '' }); this.onMedia(m.slot); break;
      case 'round':
        this.arena = ARENAS[m.arena];
        this.handling = handlingFor(m.settings.modifiers);
        this.snaps = []; this.events = []; this.pending = []; this.body = null; this.offset = null;
        this.set({ arena: m.arena, round: m.round, rounds: m.rounds, settings: m.settings, startsAt: this.now() + m.startsIn * 1000, results: null, podium: null });
        break;
      case 'ev': this.events.push({ tick: m.tick, list: m.list }); break;
      case 'chat': this.onChat(m.slot, m.text); break;
      case 'horn': this.onHorn(m.slot); break;
      case 'results': this.set({ results: m.results, nextAt: this.now() + m.nextIn * 1000 }); break;
      case 'podium': this.set({ podium: m.rows }); break;
    }
  }

  private snapshot(s: Snapshot) {
    const last = this.snaps[this.snaps.length - 1];
    if (last && s.tick <= last.tick) return; // late: a newer one already arrived
    this.snaps.push(s);
    if (this.snaps.length > 40) this.snaps.shift();
    const sample = s.tick * DT - this.now() / 1000;
    // A jump this big means the match was paused, not that a message was late.
    if (this.offset === null || Math.abs(sample - this.offset) > 0.6) { this.offset = sample; this.lastSample = sample; }
    else {
      this.jitter += (Math.abs(sample - this.lastSample) * 1000 - this.jitter) * 0.05;
      this.offset += (sample - this.offset) * (sample > this.offset ? 0.2 : 0.02);
    }
    this.lastSample = sample;
    this.reconcile(s);
  }

  /** Start from where the host says we were, then replay the controls it hasn't seen yet. */
  private reconcile(s: Snapshot) {
    while (this.pending.length && this.pending[0].seq <= s.ack) this.pending.shift();
    const me = s.karts.find((k) => k.slot === this.state.slot);
    if (!s.own || !me?.alive || !this.arena) { this.body = null; return; }
    const before = this.body;
    const b: KartBody = { ...s.own };
    if (s.live) for (const p of this.pending) stepKart(b, p.input, this.arena, this.handling, s.pace, DT);
    if (before) {
      const dx = before.x - b.x, dy = before.y - b.y, dz = before.z - b.z, d = Math.hypot(dx, dy, dz);
      this.lastFix = d;
      if (d < 6) {
        this.err.x += dx; this.err.y += dy; this.err.z += dz;
        this.err.yaw += wrap(before.yaw - b.yaw);
      } else this.err = { x: 0, y: 0, z: 0, yaw: 0 };
    } else this.err = { x: 0, y: 0, z: 0, yaw: 0 };
    this.body = b;
  }

  /** Call once per drawn frame with the current controls. */
  update(read: () => Input) {
    const now = this.now();
    const real = now - this.lastNow, gap = Math.min(0.2, real / 1000);
    this.lastNow = now;
    // This phone was asleep, so the silence was ours.
    if (real > 1000) this.heardAt = now;
    if (!this.state.quiet && this.state.status === 'in' && now - this.heardAt > 3000) this.set({ quiet: true });
    if (this.state.status !== 'in') return;
    if (now - this.lastPing > 250) { this.lastPing = now; this.link.fast(encodePing(MSG.PING, now)); }
    const playing = this.state.phase === 'playing' || this.state.phase === 'countdown';
    if (!playing || this.state.paused) { this.acc = 0; return; }
    const latest = this.snaps[this.snaps.length - 1];
    const pace: Pace = latest?.pace ?? usualPace(this.handling);
    this.acc += gap;
    let sent = false;
    while (this.acc >= DT) {
      this.acc -= DT;
      const input = roundInput(read());
      this.seq++;
      this.pending.push({ seq: this.seq, input });
      this.recent.push(input);
      if (this.recent.length > INPUT_HISTORY) this.recent.shift();
      if (this.pending.length > 90) this.pending.shift();
      if (this.body) { this.was.y = this.body.y; this.was.yaw = this.body.yaw; }
      if (this.body && this.arena && latest?.live) stepKart(this.body, input, this.arena, this.handling, pace, DT);
      // Two controls or more to a message. A phone that draws slowly has more to send each time.
      if (++this.unsent >= INPUT_HISTORY || (this.unsent >= 2 && this.acc < DT)) { this.link.fast(encodeInputs(this.seq, this.recent)); this.unsent = 0; sent = true; }
    }
    if (sent) { const e = Math.exp(-gap * 12); this.err.x *= e; this.err.y *= e; this.err.z *= e; this.err.yaw *= e; }
    const t = this.playTick();
    while (this.events.length && this.events[0].tick <= t + 1) this.onEvents(this.events.shift()!.list);
  }

  /** How far behind the newest news we draw other karts: two messages plus some slack for jitter. */
  get delay() {
    return Math.min(0.2, 0.045 + (this.jitter / 1000) * 1.6);
  }
  private playTick() {
    return this.offset === null ? 0 : (this.now() / 1000 + this.offset - this.delay) / DT;
  }

  frame(): Frame | null {
    const n = this.snaps.length;
    if (!n) return null;
    const t = this.playTick();
    let i = n - 1;
    while (i > 0 && this.snaps[i].tick > t) i--;
    const a = this.snaps[i], b = this.snaps[Math.min(i + 1, n - 1)], newest = this.snaps[n - 1];
    // Past the newest message, keep things rolling for up to a tenth of a second.
    const q = b === a ? 0 : Math.max(0, Math.min(1, (t - a.tick) / (b.tick - a.tick)));
    const over = b === a ? Math.max(0, Math.min(6, t - a.tick)) * DT : 0;
    const mix = (p: number, r: number) => p + (r - p) * q;
    const karts: ViewKart[] = a.karts.map((k) => {
      const mine = k.slot === this.state.slot;
      const me = mine ? newest.karts.find((o) => o.slot === k.slot) : undefined;
      if (mine && me && this.body && newest.own) {
        // Screens rarely draw exactly on a step, so carry every movement on by the time left over.
        const left = this.acc, v = this.body, on = left / DT, dy = v.y - this.was.y, dyaw = wrap(v.yaw - this.was.yaw);
        return { ...me, mine, x: v.x + this.err.x + v.vx * left, y: v.y + this.err.y + (Math.abs(dy) < 0.6 ? dy * on : 0), z: v.z + this.err.z + v.vz * left, yaw: v.yaw + this.err.yaw + (Math.abs(dyaw) < 0.3 ? dyaw * on : 0), vx: v.vx, vz: v.vz, grounded: v.grounded, boost: v.boost > 0 };
      }
      const o = b.karts.find((p) => p.slot === k.slot);
      if (!o || !o.alive || !k.alive || Math.hypot(o.x - k.x, o.z - k.z) > 8) return { ...(q > 0.5 && o ? o : k), mine };
      return { ...o, mine, x: mix(k.x, o.x) + k.vx * over, y: mix(k.y, o.y), z: mix(k.z, o.z) + k.vz * over, yaw: k.yaw + wrap(o.yaw - k.yaw) * q };
    });
    const things = a.things.map((k) => {
      const o = b.things.find((p) => p.id === k.id);
      return o ? { ...k, x: mix(k.x, o.x), y: mix(k.y, o.y), z: mix(k.z, o.z) } : k;
    });
    return { karts, things, crates: newest.crates, crown: b.crown ? { ...b.crown } : null, flags: b.flags, timeLeft: newest.timeLeft, live: newest.live };
  }

  get weapon(): { id: WeaponId | null; ammo: number } {
    const k = this.snaps[this.snaps.length - 1]?.karts.find((o) => o.slot === this.state.slot);
    return { id: k?.weapon ?? null, ammo: k?.ammo ?? 0 };
  }
}

function wrap(a: number) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
