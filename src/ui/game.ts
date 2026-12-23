/** Ties the room, the 3D view, controls and sound together, once per drawn frame. */
import type { GameEvent, WeaponId } from '../game/types';
import type { Room } from '../net/room';
import { Stage } from '../view/stage';
import { Controls } from './controls';
import { sound } from './sound';
import { DEFAULT_LINES, saved, type Me } from './store';

export interface FeedItem { id: number; by: string; to: string; how: WeaponId | 'fall'; mine: boolean }
export interface Note { id: number; slot: number; text: string; at: number }
export interface Banner { id: number; slot: number; name: string; line: string }
/** How you were last smashed. By your own blast, by falling, or by someone. */
export interface Death { why: 'fall' | 'own' | 'smashed'; slot: number; name: string; line: string }
export interface Hud {
  hp: number; alive: boolean; weapon: WeaponId | null; ammo: number; timeLeft: number; live: boolean; rank: number;
  rows: { slot: number; name: string; score: number; team: 0 | 1; crown: boolean; away: boolean }[];
  teams: [number, number];
  ping: number; count: number; respawn: number; crownBy: number; fps: number;
}
const EMPTY: Hud = { hp: 100, alive: true, weapon: null, ammo: 0, timeLeft: 0, live: false, rank: 1, rows: [], teams: [0, 0], ping: -1, count: 0, respawn: 0, crownBy: -1, fps: 60 };

type Listener = () => void;

export class Game {
  readonly stage: Stage;
  readonly controls = new Controls();
  room: Room | null = null;
  hud: Hud = EMPTY;
  feed: FeedItem[] = [];
  chat: Note[] = [];
  /** The last driver you smashed, shown for a moment. */
  banner: Banner | null = null;
  death: Death | null = null;
  version = 0;
  me: Me;
  /** Menu backdrop framing: how far to push the kart sideways and up, and how close. */
  frame = { side: 0.2, lift: 0, close: 1 };
  bubbles: HTMLElement | null = null;
  private subs = new Set<Listener>();
  private last = performance.now();
  private hudAt = 0;
  private ids = 1;
  private deadAt = 0;
  private lastCount = 0;
  private lastArena: string | null = null;
  private lastRound = 0;
  private fps = 60;
  private keepAwake: { release(): Promise<void> } | null = null;
  private running = true;

  constructor(canvas: HTMLCanvasElement, me: Me) {
    this.me = me;
    this.stage = new Stage(canvas);
    this.stage.quality = saved.prefs().low ? 'low' : 'high';
    this.stage.onSound = (k, near, what) => sound.play(k, near, what);
    const size = () => this.stage.resize(innerWidth, innerHeight);
    size();
    addEventListener('resize', size);
    requestAnimationFrame(this.loop);
    // Keeps the match fair to others if this phone draws slowly.
    setInterval(() => this.room?.host?.update(), 16);
  }

  subscribe = (f: Listener) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  snapshot = () => this.version;
  changed() { this.version++; for (const f of this.subs) f(); }
  stop() { this.running = false; }

  enter(room: Room) {
    this.room = room;
    this.chat = []; this.feed = []; this.banner = null; this.death = null; this.hud = EMPTY;
    const c = room.client;
    c.onState = () => { this.sync(); this.changed(); };
    c.onEvents = (l) => l.forEach((e) => this.event(e));
    c.onChat = (slot, text) => {
      this.chat = [...this.chat, { id: this.ids++, slot, text, at: performance.now() }].slice(-60);
      sound.play('tap');
      this.changed();
    };
    c.onHorn = (slot) => {
      const p = c.state.players.find((x) => x.slot === slot);
      if (p) sound.horn(p.look.horn, c.media.get(slot)?.horn ?? '', slot === c.state.slot ? 1 : 0.8);
    };
    c.onMedia = () => { this.sync(); this.changed(); };
    // Sent even when empty, so a photo removed while away is gone for everyone.
    c.send({ t: 'media', face: this.me.face, horn: this.me.hornClip });
    this.changed();
  }
  leave() {
    this.room?.leave();
    this.room = null;
    this.lastArena = null;
    this.controls.active = false;
    this.stage.mirror = null;
    sound.drive(null);
    this.changed();
  }

  private sync() {
    const c = this.room?.client;
    if (!c) return;
    const s = c.state;
    if (s.arena && s.phase !== 'lobby' && (s.arena !== this.lastArena || s.round !== this.lastRound)) {
      this.lastArena = s.arena; this.lastRound = s.round;
      this.stage.setArena(s.arena);
      this.stage.newRound();
      this.feed = []; this.banner = null; this.death = null; this.lastCount = 0;
      void this.awake(true);
    }
    if (s.phase === 'lobby' && this.lastArena) { this.lastArena = null; void this.awake(false); }
    if (this.lastArena) {
      const team = s.settings?.mode === 'team';
      this.stage.tiny = s.settings?.modifiers.includes('tiny') ?? false;
      this.stage.setDrivers(s.players.map((p) => ({ slot: p.slot, name: p.name, look: p.look, team: team ? p.team : null, face: c.media.get(p.slot)?.face ?? '' })));
    }
    if (s.results) saved.addMatch(s.results, s.players.find((p) => p.slot === s.slot)?.pid ?? '');
  }
  private async awake(on: boolean) {
    try {
      if (!on) { await this.keepAwake?.release(); this.keepAwake = null; }
      else this.keepAwake ??= (await (navigator as unknown as { wakeLock?: { request(t: string): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen')) ?? null;
    } catch { /* not supported here */ }
  }

  private event(e: GameEvent) {
    const c = this.room!.client, s = c.state, f = c.frame();
    this.stage.event(e, f, s.slot);
    if (e.t !== 'smash') return;
    const by = s.players.find((p) => p.slot === e.by), to = s.players.find((p) => p.slot === e.to);
    if (!to) return;
    this.feed = [...this.feed, { id: this.ids++, by: by?.name ?? '', to: to.name, how: e.how, mine: e.by === s.slot || e.to === s.slot }].slice(-4);
    const lines = by?.lines.length ? by.lines : DEFAULT_LINES;
    const line = by ? lines[e.line % lines.length].replaceAll('{name}', () => to.name) : '';
    if (e.to === s.slot) { this.deadAt = performance.now(); this.banner = null; this.death = { why: by ? 'smashed' : e.how === 'fall' ? 'fall' : 'own', slot: e.by, name: by?.name ?? '', line }; navigator.vibrate?.(180); }
    else if (e.by === s.slot) {
      const id = this.ids++;
      this.banner = { id, slot: e.to, name: to.name, line };
      setTimeout(() => { if (this.banner?.id === id) { this.banner = null; this.changed(); } }, 2400);
      navigator.vibrate?.(40);
    }
    this.changed();
  }

  private loop = (now: number) => {
    if (!this.running) return;
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (dt <= 0) return;
    this.fps += (1 / dt - this.fps) * 0.05;
    const c = this.room?.client;
    if (c) {
      this.room!.host?.update();
      c.update(this.controls.read);
      const f = c.state.phase !== 'lobby' && c.state.arena ? c.frame() : null;
      if (f) {
        const me = f.karts.find((k) => k.slot === c.state.slot);
        this.stage.setArena(c.state.arena!);
        this.stage.draw(f, c.state.slot, dt);
        sound.drive(me?.alive && c.state.phase === 'playing' && !c.state.paused ? Math.hypot(me.vx, me.vz) : null);
        this.placeBubbles();
        if (now - this.hudAt > 80) { this.hudAt = now; this.readHud(f, now); }
        return;
      }
      sound.drive(null);
      if (c.state.phase === 'countdown' || c.state.phase === 'playing') return;
    }
    this.stage.showcase(this.me.look, this.me.face, dt, this.frame.side, this.frame.lift, this.frame.close);
  };

  private readHud(f: NonNullable<ReturnType<Room['client']['frame']>>, now: number) {
    const c = this.room!.client, s = c.state, me = f.karts.find((k) => k.slot === s.slot);
    const rows = f.karts.map((k) => {
      const p = s.players.find((x) => x.slot === k.slot);
      return { slot: k.slot, name: p?.name ?? '', score: k.score, team: p?.team ?? (0 as const), crown: f.crown?.holder === k.slot, away: p?.away ?? false };
    }).sort((a, b) => b.score - a.score || a.slot - b.slot);
    const teams: [number, number] = [0, 0];
    for (const r of rows) teams[r.team] += r.score;
    const count = s.phase === 'countdown' ? Math.max(1, Math.ceil((s.startsAt - now) / 1000 - 0.5)) : 0;
    if (count !== this.lastCount) { if (count > 0 && count <= 3) sound.play('count'); else if (!count && this.lastCount) sound.play('go'); this.lastCount = count; }
    if (me?.alive && now - this.deadAt > 700) this.death = null;
    this.hud = {
      hp: me?.hp ?? 0, alive: me?.alive ?? true, weapon: me?.weapon ?? null, ammo: me?.ammo ?? 0, timeLeft: f.timeLeft, live: f.live,
      rank: rows.findIndex((r) => r.slot === s.slot) + 1, rows, teams, ping: Math.round(c.ping), count,
      respawn: me?.alive ? 0 : Math.min(3, Math.max(0, Math.ceil(3 - (now - this.deadAt) / 1000))), crownBy: f.crown ? f.crown.holder : -2, fps: Math.round(this.fps),
    };
    this.changed();
  }

  private placeBubbles() {
    if (!this.bubbles) return;
    for (const b of this.bubbles.children as HTMLCollectionOf<HTMLElement>) {
      const p = this.stage.project(Number(b.dataset.slot));
      b.style.visibility = p ? 'visible' : 'hidden';
      if (p) b.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`;
    }
  }
}
