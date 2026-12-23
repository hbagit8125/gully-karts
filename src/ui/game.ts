/** Ties the room, the 3D view, controls and sound together, once per drawn frame. */
import type { GameEvent, How, ModifierId, WeaponId } from '../game/types';
import type { Room } from '../net/room';
import { Stage } from '../view/stage';
import { Controls } from './controls';
import { sound } from './sound';
import { DEFAULT_LINES, saved, type Me } from './store';
import { CHAIN, STREAK } from './words';
import type { ArenaId } from '../game/types';

/** Damage you just did, floating where it landed. Quick hits on the same kart add up in one number. */
export interface Pop { id: number; to: number; dmg: number; at: number; x: number; y: number; z: number }

export interface FeedItem { id: number; by: string; to: string; how: How; mine: boolean }
export interface Note { id: number; slot: number; text: string; at: number }
export interface Banner { id: number; slot: number; name: string; line: string; /** 'Triple smash', 'On a roll', 'Revenge' and so on. */ title: string }
/** A line of news for everyone, such as a flag being taken. */
export interface News { id: number; text: string }
/** How you were last smashed. By your own blast, by falling, or by someone. */
export interface Death { why: 'fall' | 'own' | 'smashed'; how: How; slot: number; name: string; line: string }
export interface Hud {
  hp: number; alive: boolean; weapon: WeaponId | null; ammo: number; timeLeft: number; live: boolean; rank: number;
  /** False while watching, or once out of lives. */
  driving: boolean;
  /** Whose kart the camera is on when that isn't yours. */
  watching: number;
  frozen: boolean; titan: boolean; carrying: boolean;
  /** Share of a full throw while fire is held. */
  charge: number;
  rows: { slot: number; name: string; score: number; team: 0 | 1; crown: boolean; flag: boolean; titan: boolean; out: boolean; away: boolean }[];
  /** Each team's flag: at home, carried by a slot, or lying about. */
  flags: { home: boolean; holder: number }[] | null;
  teams: [number, number];
  ping: number; count: number; respawn: number; crownBy: number; fps: number;
}
const EMPTY: Hud = { hp: 100, alive: true, weapon: null, ammo: 0, timeLeft: 0, live: false, rank: 1, driving: true, watching: -1, frozen: false, titan: false, carrying: false, charge: 0, flags: null, rows: [], teams: [0, 0], ping: -1, count: 0, respawn: 0, crownBy: -2, fps: 60 };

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
  news: News | null = null;
  pops: Pop[] = [];
  /** Where the last hits on you came from, in degrees clockwise from straight ahead. */
  hurts: { id: number; turn: number; at: number; big: boolean }[] = [];
  popLayer: HTMLElement | null = null;
  /** What the menus show: your kart, an arena from the air, or the winner. */
  scene: { show: 'kart' } | { show: 'arena'; arena: ArenaId } = { show: 'kart' };
  /** Draws at most this many times a second. */
  maxFps = 60;
  /** The kart to follow while not driving. It starts on whoever leads. */
  private pick = -1;
  /** When fire went down on a throw, and with how many left. A changed count means it has already gone. */
  private wind = { at: 0, ammo: -1 };
  /** Extra time is on: the next point wins. */
  extra = false;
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
    this.stage.quality = saved.prefs().quality === 'low' ? 'low' : 'high';
    this.stage.onSound = (k, near, what) => sound.play(k as 'boom', near, what);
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
    this.chat = []; this.fresh(); this.hud = EMPTY;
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

  private fresh() { this.feed = []; this.banner = null; this.death = null; this.news = null; this.pick = -1; this.pops = []; this.hurts = []; }

  private sync() {
    const c = this.room?.client;
    if (!c) return;
    const s = c.state;
    if (s.arena && s.phase !== 'lobby' && (s.arena !== this.lastArena || s.round !== this.lastRound)) {
      this.lastArena = s.arena; this.lastRound = s.round;
      this.stage.setArena(s.arena);
      this.stage.newRound();
      this.fresh(); this.lastCount = 0; this.extra = false;
      void this.awake(true);
    }
    if (s.phase === 'lobby' && this.lastArena) { this.lastArena = null; void this.awake(false); }
    if (this.lastArena) {
      const team = s.settings?.teams ?? false, twist = (m: ModifierId) => s.settings?.modifiers.includes(m) ?? false;
      this.stage.size0 = twist('tiny') ? 0.65 : twist('big') ? 1.45 : 1;
      this.stage.ghost = twist('ghost');
      this.stage.setDrivers(s.players.map((p) => ({ slot: p.slot, name: p.name, look: p.look, team: team ? p.team : null, face: c.media.get(p.slot)?.face ?? '' })));
    }
    if (s.results) { const pid = s.players.find((p) => p.slot === s.slot)?.pid ?? ''; saved.addMatch(s.results, pid); saved.addTotals(s.results, pid); }
  }
  private async awake(on: boolean) {
    try {
      if (!on) { await this.keepAwake?.release(); this.keepAwake = null; }
      else this.keepAwake ??= (await (navigator as unknown as { wakeLock?: { request(t: string): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen')) ?? null;
    } catch { /* not supported here */ }
  }

  /** Moves the camera to the next or previous driver while watching. */
  look(step: 1 | -1) {
    const up = this.hud.rows.filter((r) => !r.out);
    if (!up.length) return;
    const i = up.findIndex((r) => r.slot === this.hud.watching);
    this.pick = up[(i + step + up.length) % up.length].slot;
  }

  private tell(text: string) {
    const id = this.ids++;
    this.news = { id, text };
    setTimeout(() => { if (this.news?.id === id) { this.news = null; this.changed(); } }, 2600);
  }

  private event(e: GameEvent) {
    const c = this.room!.client, s = c.state, f = c.frame(), eye = this.hud.driving ? s.slot : this.hud.watching;
    this.stage.event(e, f, eye);
    const name = (slot: number) => (slot === s.slot ? 'You' : s.players.find((p) => p.slot === slot)?.name ?? 'Someone');
    if (e.t === 'flag') {
      const mine = s.players.find((p) => p.slot === s.slot)?.team === e.team, whose = mine ? 'your' : 'their';
      this.tell(e.what === 'taken' ? `${name(e.slot)} took ${whose} flag` : e.what === 'scored' ? `${name(e.slot)} brought ${whose} flag home and scored` : e.what === 'dropped' ? `${mine ? 'Your' : 'Their'} flag was dropped` : `${mine ? 'Your' : 'Their'} flag is back home`);
      this.changed();
    } else if (e.t === 'grab' && e.kind === 'key') { this.tell(e.slot === s.slot ? 'You are the titan. Flatten them' : `${name(e.slot)} is the titan. Run`); this.changed(); }
    if (e.t === 'extra') { this.extra = true; sound.play('go'); this.tell('Level. The next point wins'); this.changed(); }
    if (e.t === 'hit') { this.hit(e, f, s.slot); return; }
    if (e.t !== 'smash') return;
    const by = s.players.find((p) => p.slot === e.by), to = s.players.find((p) => p.slot === e.to);
    if (!to) return;
    this.feed = [...this.feed, { id: this.ids++, by: by?.name ?? '', to: to.name, how: e.how, mine: e.by === s.slot || e.to === s.slot }].slice(-4);
    const lines = by?.lines.length ? by.lines : DEFAULT_LINES;
    const line = by ? lines[e.line % lines.length].replaceAll('{name}', () => to.name) : '';
    if (e.to === s.slot) { this.deadAt = performance.now(); this.banner = null; this.hurts = []; this.death = { why: by ? 'smashed' : e.how === 'fall' ? 'fall' : 'own', how: e.how, slot: e.by, name: by?.name ?? '', line }; navigator.vibrate?.(180); }
    else if (e.by === s.slot) {
      const id = this.ids++, title = e.chain > 1 ? CHAIN[Math.min(e.chain, CHAIN.length - 1)] : STREAK[e.streak] ?? (e.revenge ? 'Revenge' : '');
      this.banner = { id, slot: e.to, name: to.name, line, title };
      if (title) sound.play('chain');
      setTimeout(() => { if (this.banner?.id === id) { this.banner = null; this.changed(); } }, 2400);
      navigator.vibrate?.(40);
    } else if (by && STREAK[e.streak] && e.streak >= 5) this.tell(`${by.name}: ${STREAK[e.streak]}, ${e.streak} in a row`);
    this.changed();
  }

  /** Numbers for damage you do, and an arc towards whoever hits you. */
  private hit(e: Extract<GameEvent, { t: 'hit' }>, f: ReturnType<Room['client']['frame']>, me: number) {
    const now = performance.now(), k = f?.karts.find((x) => x.slot === e.to), my = f?.karts.find((x) => x.slot === me);
    if (e.by === me && e.to !== me && k) {
      const last = this.pops.find((p) => p.to === e.to && now - p.at < 550), at = { x: k.x, y: k.y + 1.7, z: k.z, at: now };
      this.pops = last ? this.pops.map((p) => (p === last ? { ...p, ...at, dmg: p.dmg + e.dmg } : p)) : [...this.pops, { id: this.ids++, to: e.to, dmg: e.dmg, ...at }].slice(-8);
      this.changed();
    } else if (e.to === me && my && Math.hypot(e.dx, e.dz) > 0.01) {
      // The hit was travelling along dx, dz, so it came from the other way.
      const s = Math.sin(my.yaw), c = Math.cos(my.yaw), ahead = e.dx * s + e.dz * c, right = -e.dx * c + e.dz * s;
      const turn = (Math.atan2(right, ahead) * 180) / Math.PI, same = this.hurts.find((h) => now - h.at < 260 && Math.abs(((h.turn - turn + 540) % 360) - 180) < 40);
      if (same) { same.at = now; same.turn = turn; } else this.hurts = [...this.hurts.filter((h) => now - h.at < 700), { id: this.ids++, turn, at: now, big: e.dmg >= 25 }].slice(-3);
      if (e.dmg >= 25) navigator.vibrate?.(60);
      this.changed();
    }
  }

  private loop = (now: number) => {
    if (!this.running) return;
    requestAnimationFrame(this.loop);
    // Skip frames when asked for 30 a second. A little slack keeps an even beat on a 60 Hz screen.
    if (this.maxFps < 60 && now - this.last < 1000 / this.maxFps - 4) return;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (dt <= 0) return;
    this.fps += (1 / dt - this.fps) * 0.05;
    const c = this.room?.client;
    if (c) {
      this.room!.host?.update();
      c.update(this.controls.read);
      const f = c.state.phase !== 'lobby' && c.state.arena ? c.frame() : null;
      const done = c.state.podium?.[0] ?? c.state.results?.rows[0], won = done && c.state.players.find((p) => p.slot === done.slot);
      if (won) {
        // The winner's kart, close up beside the table.
        sound.drive(null);
        this.stage.showcase(won.look, c.media.get(won.slot)?.face ?? '', dt, this.frame.side, this.frame.lift, this.frame.close, true);
        return;
      }
      if (f) {
        const me = f.karts.find((k) => k.slot === c.state.slot);
        this.stage.setArena(c.state.arena!);
        const own = !!me && !me.out;
        let eye = c.state.slot;
        if (!own) {
          const on = (n: number) => f.karts.some((k) => k.slot === n && !k.out);
          eye = on(this.pick) ? this.pick : f.karts.filter((k) => !k.out).sort((a, b) => b.score - a.score || a.slot - b.slot)[0]?.slot ?? c.state.slot;
          this.pick = eye;
        }
        const pull = this.pull(me, now);
        this.stage.aim = own && pull ? { pull, radius: c.handling.radius } : null;
        this.stage.behind = own && !!me?.alive && this.controls.behind;
        this.stage.draw(f, eye, dt);
        sound.drive(me?.alive && c.state.phase === 'playing' && !c.state.paused ? Math.hypot(me.vx, me.vz) : null);
        this.placeBubbles();
        if (now - this.hudAt > 80) { this.hudAt = now; this.readHud(f, now, own, eye); }
        return;
      }
      sound.drive(null);
      if (c.state.phase === 'countdown' || c.state.phase === 'playing') return;
    }
    if (this.scene.show === 'arena') this.stage.flyover(this.scene.arena, dt, this.frame.side, this.frame.lift);
    else this.stage.showcase(this.me.look, this.me.face, dt, this.frame.side, this.frame.lift, this.frame.close);
  };

  /** How far a throw is pulled back, from 0 to 1. */
  private pull(me: { weapon: string | null; alive: boolean; frozen: boolean; ammo: number } | undefined, now: number) {
    if (me?.weapon !== 'sticky' || !me.alive || me.frozen || !this.controls.firing) { this.wind = { at: 0, ammo: -1 }; return 0; }
    if (this.wind.ammo < 0) this.wind = { at: now, ammo: me.ammo };
    return this.wind.ammo === me.ammo ? Math.min(1, Math.max(0.01, (now - this.wind.at) / 1000)) : 0;
  }

  private readHud(f: NonNullable<ReturnType<Room['client']['frame']>>, now: number, own: boolean, eye: number) {
    const c = this.room!.client, s = c.state, me = f.karts.find((k) => k.slot === s.slot);
    const rows = f.karts.map((k) => {
      const p = s.players.find((x) => x.slot === k.slot);
      return { slot: k.slot, name: p?.name ?? '', score: k.score, team: p?.team ?? (0 as const), crown: f.crown?.holder === k.slot, flag: !!f.flags?.some((x) => x.holder === k.slot), titan: k.titan, out: k.out, away: p?.away ?? false };
    }).sort((a, b) => Number(a.out) - Number(b.out) || b.score - a.score || a.slot - b.slot);
    const teams: [number, number] = [0, 0];
    for (const r of rows) teams[r.team] += r.score;
    const count = s.phase === 'countdown' ? Math.max(1, Math.ceil((s.startsAt - now) / 1000 - 0.5)) : 0;
    if (count !== this.lastCount) { if (count > 0 && count <= 3) sound.play('count'); else if (!count && this.lastCount) sound.play('go'); this.lastCount = count; }
    if (me?.alive && now - this.deadAt > 700) this.death = null;
    this.hud = {
      driving: own, watching: own ? -1 : eye, frozen: me?.frozen ?? false, titan: me?.titan ?? false, carrying: !!me && (f.crown?.holder === me.slot || !!f.flags?.some((x) => x.holder === me.slot)),
      charge: this.pull(me, now), flags: f.flags,
      hp: me?.hp ?? 0, alive: me?.alive ?? true, weapon: me?.weapon ?? null, ammo: me?.ammo ?? 0, timeLeft: f.timeLeft, live: f.live,
      rank: rows.findIndex((r) => r.slot === s.slot) + 1, rows, teams, ping: Math.round(c.ping), count,
      respawn: me?.alive ? 0 : Math.min(3, Math.max(0, Math.ceil(3 - (now - this.deadAt) / 1000))), crownBy: f.crown ? f.crown.holder : -2, fps: Math.round(this.fps),
    };
    this.changed();
  }

  private placeBubbles() {
    const now = performance.now();
    for (const b of (this.popLayer?.children ?? []) as HTMLCollectionOf<HTMLElement>) {
      const q = this.pops.find((x) => x.id === Number(b.dataset.id)), age = q ? (now - q.at) / 1000 : 9, p = q && age < 0.9 ? this.stage.projectPoint(q.x, q.y + Math.min(1.5, age * 3.4), q.z) : null;
      b.style.visibility = p ? 'visible' : 'hidden';
      if (p) { b.style.opacity = String(Math.min(1, (0.9 - age) * 4)); b.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%) scale(${1 + Math.max(0, 0.12 - age) * 4})`; }
    }
    if (!this.bubbles) return;
    for (const b of this.bubbles.children as HTMLCollectionOf<HTMLElement>) {
      const p = this.stage.project(Number(b.dataset.slot));
      b.style.visibility = p ? 'visible' : 'hidden';
      if (p) b.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`;
    }
  }
}
