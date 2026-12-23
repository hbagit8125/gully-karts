/**
 * Runs a room: who is in it, the rounds, and the real match. It works the same
 * inside the host's browser and inside the laptop server, because it only talks through Links.
 */
import { ARENA_IDS } from '../game/arena';
import { fitMode, MINUTES, MODE_IDS, MODES } from '../game/modes';
import { Bot, BOT_NAMES } from '../game/bots';
import { Match } from '../game/match';
import { ALL_MODIFIERS, ALL_WEAPONS, DEFAULT_SETTINGS, DT, MAX_PLAYERS, NO_INPUT, type ArenaId, type Input, type ModeId, type Phase, type Settings } from '../game/types';
import { addressSnapshot, decodeInputs, decodePing, encodePing, encodeSnapshot, MSG } from './codec';
import { cleanChat, cleanKey, cleanProfile, LOOKS, okFace, okHorn, VERSION, type FromHost, type Link, type Look, type Profile, type ResultRow, type Results, type RoomPlayer, type ToHost } from './protocol';

interface Player extends RoomPlayer {
  link: Link | null;
  key: string;
  /** Playing in the same page that runs the room. */
  local: boolean;
  face: string;
  hornClip: string;
  queue: { seq: number; input: Input }[];
  /** How many controls to keep in hand, in ticks, and when the last batch came. A phone that draws slowly sends them in bursts. */
  keep: number; batchAt: number;
  seq: number;
  last: Input;
  starved: number;
  owed: number;
  /** Spare ticks this player may use to catch up. Small, so sending faster never makes a kart faster. */
  spare: number;
  chatAt: number;
  driver: Bot | null;
  leftAt: number;
  heardAt: number;
  /** Best streak and revenge smashes this round. */
  streak: number;
  revenge: number;
}

const COUNTDOWN = 3.5;
const RESULTS_SECONDS = 15;
const SNAP_EVERY = 2;
const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
/** In the lobby an absent phone's seat is freed after this. During a match it is kept until the end. */
const REJOIN_MS = 30_000;
/** A phone this quiet has died, frozen or walked out of range, even if the browser hasn't noticed yet. */
const SILENT_MS = 5000;

export interface HostOptions {
  code: string;
  /** Laptop rooms: one person present is always in charge, and it passes on when they go. */
  sharedAdmin?: boolean;
  now?: () => number;
  rand?: () => number;
}

export class HostSession {
  readonly players = new Map<number, Player>();
  settings: Settings = { ...DEFAULT_SETTINGS };
  phase: Phase = 'lobby';
  match: Match | null = null;
  paused = false;
  bytesOut = 0;
  private round = 0;
  private wait = 0;
  private acc = 0;
  private lastNow = 0;
  private lastPing = 0;
  private results: Results | null = null;
  private podium: ResultRow[] | null = null;
  private grudges = new Map<string, number>();
  private lastArena: ArenaId | null = null;
  private now: () => number;
  private rand: () => number;
  private closed = false;
  /** Links of people who lost their place. They stay open a while, so a sleeping phone still gets the reason. */
  private leaving: { link: Link; at: number }[] = [];

  constructor(private opts: HostOptions) {
    this.now = opts.now ?? (() => performance.now());
    this.rand = opts.rand ?? Math.random;
    this.lastNow = this.now();
  }

  /** A new connection. It becomes a player once it says hello. */
  connect(link: Link, admin = false, local = false) {
    let me: Player | null = null;
    link.onsure = (text) => {
      let m: ToHost;
      try { m = JSON.parse(text); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (!me) {
        if (m.t !== 'hello') return;
        me = this.join(link, m, admin, local);
        return;
      }
      if (me.link === link) { this.awake(me); this.hear(me, m); }
    };
    link.onfast = (data) => {
      if (!me || me.link !== link || !data.length) return;
      this.awake(me);
      if (data[0] === MSG.INPUT) this.queueInputs(me, data);
      else if (data[0] === MSG.PING) link.fast(encodePing(MSG.PONG, decodePing(data)));
      else if (data[0] === MSG.PONG) {
        const p = Math.max(0, this.now() - decodePing(data));
        me.ping = me.ping < 0 ? p : me.ping * 0.7 + p * 0.3;
      }
    };
    link.onclose = () => { if (me && me.link === link) this.gone(me, false); };
  }

  private join(link: Link, m: Extract<ToHost, { t: 'hello' }>, admin: boolean, local: boolean): Player | null {
    const say = (f: FromHost) => link.sure(JSON.stringify(f));
    if (m.v !== VERSION) { say({ t: 'no', why: 'This phone has an older copy of the game. Refresh the page and try again.' }); return null; }
    const profile = cleanProfile(m.me), key = cleanKey(m.key);
    let p = [...this.players.values()].find((o) => !o.bot && o.pid === profile.pid);
    if (p && (!key || p.key !== key)) {
      // Someone is using another player's id. They get a seat of their own, never that player's.
      profile.pid = `${profile.pid.slice(0, 30)}-${Math.floor(this.rand() * 1e9).toString(36)}`;
      p = undefined;
    }
    if (p?.local) { say({ t: 'no', why: 'This phone is already hosting the room in another tab.' }); return null; }
    if (p) {
      // Same phone coming back: hand over the seat, whatever state the old link was in.
      if (p.link && p.link !== link) this.farewell(p, 'The game is open in another tab on this phone.');
      p.link = link;
      p.heardAt = this.now();
      p.away = false;
      p.driver = null;
      p.queue = [];
      p.seq = 0;
      Object.assign(p, profile);
    } else {
      // A full room gives the seat of whoever has been gone longest to someone who is here.
      if (this.people().length >= this.settings.maxPlayers) {
        const gone = this.people().filter((o) => o.away).sort((x, y) => x.leftAt - y.leftAt)[0];
        if (gone) this.release(gone, 'The room was full, so someone else took your place while this phone was away.');
      }
      if (this.people().length >= this.settings.maxPlayers) { say({ t: 'no', why: `The room is full (${this.settings.maxPlayers} players).` }); return null; }
      const bot = [...this.players.values()].find((o) => o.bot);
      if (this.players.size >= this.settings.maxPlayers && bot) this.drop(bot.slot);
      p = this.seat(profile, false);
      p.link = link;
      p.key = key;
      p.local = local;
      p.admin = admin;
      if (this.match && (this.phase === 'playing' || this.phase === 'countdown') && !this.match.over) this.match.add({ slot: p.slot, team: p.team });
    }
    say({ t: 'welcome', slot: p.slot, code: this.opts.code });
    for (const o of this.players.values()) if (o.face || o.hornClip) say({ t: 'media', slot: o.slot, face: o.face, horn: o.hornClip });
    this.shareRoom();
    if (this.lastArena && this.phase !== 'lobby') {
      say({ t: 'round', arena: this.lastArena, round: this.round, rounds: this.settings.rounds, settings: this.settings, startsIn: this.phase === 'countdown' ? Math.max(0, this.wait) : 0 });
      if (this.phase === 'results' && this.results) say({ t: 'results', results: this.results, nextIn: Math.max(0, this.wait) });
      if (this.phase === 'podium' && this.podium) say({ t: 'podium', rows: this.podium });
    }
    return p;
  }

  private seat(profile: Profile, bot: boolean): Player {
    let slot = 0;
    while (this.players.has(slot)) slot++;
    const count = [0, 0];
    for (const o of this.players.values()) count[o.team]++;
    const p: Player = {
      ...profile, slot, bot, team: count[1] < count[0] ? 1 : 0, admin: false, away: false, watching: false, ping: bot ? 0 : -1, points: 0, streak: 0, revenge: 0,
      link: null, key: '', local: false, face: '', hornClip: '', queue: [], keep: 2, batchAt: 0, seq: 0, last: NO_INPUT, starved: 0, owed: 0, spare: 0, chatAt: 0, driver: null, leftAt: 0, heardAt: this.now(),
    };
    if (bot) p.driver = new Bot(slot, 0.45 + this.rand() * 0.45, this.rand);
    this.players.set(slot, p);
    return p;
  }

  /** Any message proves a player is there; one who had gone quiet takes their kart back from the bot. */
  private awake(p: Player) {
    p.heardAt = this.now();
    if (!p.away) return;
    p.away = false;
    p.driver = null;
    p.queue = [];
    this.shareRoom();
  }

  private pickAdmin() {
    if (!this.opts.sharedAdmin) return;
    const here = this.people().filter((p) => !p.away), boss = here.find((p) => p.admin) ?? here[0];
    if (!boss) return;
    for (const p of this.players.values()) p.admin = p === boss;
  }

  private people() {
    return [...this.players.values()].filter((p) => !p.bot);
  }

  private gone(p: Player, forGood: boolean) {
    p.link = null;
    p.away = true;
    p.leftAt = this.now();
    if (forGood || this.phase === 'lobby') this.drop(p.slot);
    else p.driver = new Bot(p.slot, 0.5, this.rand); // keeps the kart moving until they are back
    this.shareRoom();
  }

  /** Tells a phone why it is out. It closes the link itself once it has read this. */
  private farewell(p: Player, why: string) {
    if (p.link) { this.tell(p, { t: 'bye', why }); this.leaving.push({ link: p.link, at: this.now() + 60_000 }); }
    p.link = null;
  }

  private release(p: Player, why: string) {
    this.farewell(p, why);
    this.drop(p.slot);
  }

  private drop(slot: number) {
    const p = this.players.get(slot);
    if (p && (p.face || p.hornClip)) this.share({ t: 'media', slot, face: '', horn: '' });
    this.players.delete(slot);
    this.match?.remove(slot);
  }

  private hear(p: Player, m: ToHost) {
    switch (m.t) {
      case 'hello': Object.assign(p, cleanProfile(m.me), { pid: p.pid }); this.shareRoom(); break;
      case 'media': {
        const { face, hornClip } = p;
        if (m.face !== undefined && okFace(m.face)) p.face = m.face;
        if (m.horn !== undefined && okHorn(m.horn)) p.hornClip = m.horn;
        if (p.face === face && p.hornClip === hornClip) break;
        this.share({ t: 'media', slot: p.slot, face: p.face, horn: p.hornClip });
        break;
      }
      case 'chat': {
        const text = cleanChat(m.text), now = this.now();
        if (!text || now - p.chatAt < 500) return;
        p.chatAt = now;
        this.share({ t: 'chat', slot: p.slot, text });
        break;
      }
      case 'horn': {
        const now = this.now();
        if (now - p.chatAt < 400) return;
        p.chatAt = now;
        this.share({ t: 'horn', slot: p.slot });
        break;
      }
      case 'team': if (this.phase === 'lobby' && (m.team === 0 || m.team === 1)) { p.team = m.team; this.shareRoom(); } break;
      case 'watch':
        // Changing your mind mid-match takes effect from the next one.
        if (this.settings.watch || !m.on) { p.watching = m.on === true; this.shareRoom(); }
        break;
      case 'leave': this.gone(p, true); break;
      default: if (p.admin) this.command(m); 
    }
  }

  private command(m: ToHost) {
    if (m.t === 'set' && this.phase === 'lobby') {
      this.settings = mergeSettings(this.settings, m.settings);
      this.settings.maxPlayers = Math.max(this.settings.maxPlayers, this.people().length);
      if (!this.settings.watch) for (const p of this.players.values()) p.watching = false;
      this.shareRoom();
    }
    else if (m.t === 'start' && this.phase === 'lobby') this.start();
    else if (m.t === 'next' && this.phase === 'results') this.wait = 0;
    else if (m.t === 'next' && this.phase === 'podium') this.toLobby();
    else if (m.t === 'stop' && this.phase !== 'lobby') this.toLobby();
    else if (m.t === 'kick') {
      const p = this.players.get(m.slot);
      if (p && !p.admin && !p.bot) { this.release(p, 'The host removed you from the room.'); this.shareRoom(); }
    }
  }

  private start() {
    this.round = 0;
    // Somebody has to drive.
    if (!this.settings.bots && [...this.players.values()].every((p) => p.watching)) for (const p of this.players.values()) p.watching = false;
    for (const p of this.players.values()) p.points = 0;
    if (this.settings.bots) {
      const names = BOT_NAMES.slice().sort(() => this.rand() - 0.5);
      while (this.players.size < this.settings.maxPlayers) {
        this.seat({ pid: '', name: names.pop() ?? 'Bot', lines: [], look: Object.fromEntries(Object.entries(LOOKS).map(([k, n]) => [k, Math.floor(this.rand() * n)])) as unknown as Look }, true);
      }
    }
    if (this.settings.teams) this.balance();
    this.nextRound();
  }

  /** Moves bots, never people, to even out the teams. */
  private balance() {
    const all = [...this.players.values()].filter((p) => !p.watching);
    for (const b of all.filter((p) => p.bot)) {
      const c = [0, 1].map((t) => all.filter((p) => p !== b && p.team === t).length);
      b.team = c[0] <= c[1] ? 0 : 1;
    }
  }

  private nextRound() {
    this.round++;
    const pick = this.settings.arena;
    const others = ARENA_IDS.filter((a) => a !== this.lastArena);
    const arena = pick !== 'random' && this.settings.rounds === 1 ? pick
      : pick !== 'random' && this.round === 1 ? pick : others[Math.floor(this.rand() * others.length)];
    this.lastArena = arena;
    this.grudges.clear();
    this.match = new Match(this.settings, arena, [...this.players.values()].filter((p) => !p.watching).map((p) => ({ slot: p.slot, team: p.team })), Math.floor(this.rand() * 1e9));
    for (const p of this.players.values()) { p.queue = []; p.owed = 0; p.starved = 0; p.streak = 0; p.revenge = 0; }
    this.phase = 'countdown';
    this.wait = COUNTDOWN;
    this.shareRoom();
    this.share({ t: 'round', arena, round: this.round, rounds: this.settings.rounds, settings: this.settings, startsIn: COUNTDOWN });
  }

  private endRound() {
    const m = this.match!;
    const order = m.ranking();
    order.forEach((k, i) => { const p = this.players.get(k.slot); if (p) p.points += POINTS[i] ?? 0; });
    const rows: ResultRow[] = order.flatMap((k) => {
      const p = this.players.get(k.slot);
      return p ? [{ slot: k.slot, pid: p.pid, name: p.name, bot: p.bot, team: k.team, score: k.score, smashes: k.smashes, deaths: k.deaths, points: p.points, streak: p.streak, revenge: p.revenge }] : [];
    });
    const results: Results = {
      id: `${this.opts.code}-${Math.floor(this.rand() * 1e9).toString(36)}`, at: Date.now(), mode: this.settings.mode, teams: this.settings.teams, arena: this.lastArena!, round: this.round, rounds: this.settings.rounds, rows,
      grudges: [...this.grudges].map(([k, n]) => { const [a, b] = k.split('>'); return [a, b, n]; }),
    };
    this.results = results;
    this.phase = 'results';
    this.wait = RESULTS_SECONDS;
    this.shareRoom();
    this.share({ t: 'results', results, nextIn: RESULTS_SECONDS });
  }

  private afterResults() {
    if (this.round < this.settings.rounds) { this.nextRound(); return; }
    if (this.settings.rounds > 1 && this.phase === 'results') {
      this.phase = 'podium';
      const rows = [...this.players.values()].filter((p) => !p.watching || p.points).sort((a, b) => b.points - a.points)
        .map((p) => ({ slot: p.slot, pid: p.pid, name: p.name, bot: p.bot, team: p.team, score: p.points, smashes: 0, deaths: 0, points: p.points, streak: 0, revenge: 0 }));
      this.podium = rows;
      this.shareRoom();
      this.share({ t: 'podium', rows });
      this.wait = 30;
      return;
    }
    this.toLobby();
  }

  private toLobby() {
    this.phase = 'lobby';
    this.match = null;
    for (const p of [...this.players.values()]) if (p.bot || p.away) this.release(p, 'The match ended while this phone was away. Join again to carry on.');
    this.shareRoom();
  }

  pause(on: boolean) {
    if (this.paused === on || this.closed) return;
    this.paused = on;
    this.sinceLast();
    this.shareRoom();
  }

  close(why = 'The host closed the room.') {
    if (this.closed) return;
    this.share({ t: 'bye', why });
    this.closed = true;
  }

  /** Milliseconds since this was last asked. If this page was asleep, the others' silence doesn't count against them. */
  private sinceLast() {
    const now = this.now(), slept = now - this.lastNow;
    if (slept > 1000) for (const p of this.players.values()) p.heardAt += slept;
    this.lastNow = now;
    return slept;
  }

  /** Call often. Runs as many 60ths of a second as have passed. */
  update() {
    const now = this.now(), gap = Math.min(0.25, this.sinceLast() / 1000);
    if (this.closed) return;
    if (now - this.lastPing > 1000) {
      this.lastPing = now;
      this.leaving = this.leaving.filter((l) => { if (now < l.at) return true; l.link.close(); return false; });
      for (const p of this.players.values()) {
        p.link?.fast(encodePing(MSG.PING, now));
        if (p.link && !p.local && !p.away && now - p.heardAt > SILENT_MS) { p.away = true; p.leftAt = now; p.driver = new Bot(p.slot, 0.5, this.rand); }
      }
      for (const p of [...this.players.values()]) if (p.away && this.phase === 'lobby' && now - p.leftAt > REJOIN_MS && !p.bot) this.release(p, 'This phone was away for a while, so its place was given up. Join again to carry on.');
      this.shareRoom();
    }
    if (this.paused || this.phase === 'lobby') return;
    this.acc += gap;
    while (this.acc >= DT) { this.acc -= DT; this.tick(); }
  }

  private tick() {
    if (this.phase === 'results' || this.phase === 'podium') {
      this.wait -= DT;
      if (this.wait <= 0) this.afterResults();
      return;
    }
    const m = this.match;
    if (!m) return;
    if (this.phase === 'countdown') {
      this.wait -= DT;
      for (const p of this.players.values()) this.take(p); // keep the queues short while waiting
      m.tick++;
      if (this.wait <= 0) { this.phase = 'playing'; this.shareRoom(); }
    } else {
      const bots = new Map<number, Input>();
      for (const p of this.players.values()) {
        if (p.driver) bots.set(p.slot, p.driver.input(m));
        else for (const i of this.take(p)) m.drive(p.slot, i);
      }
      m.step(bots);
      const list = m.takeEvents();
      for (const e of list) if (e.t === 'smash' && e.by >= 0) {
        const a = this.players.get(e.by), b = this.players.get(e.to);
        if (a) { a.streak = Math.max(a.streak, e.streak); if (e.revenge) a.revenge++; }
        if (a && b && !a.bot && !b.bot) { const k = `${a.pid}>${b.pid}`; this.grudges.set(k, (this.grudges.get(k) ?? 0) + 1); }
      }
      if (list.length) this.share({ t: 'ev', tick: m.tick, list });
    }
    if (m.tick % SNAP_EVERY === 0) {
      const shared = encodeSnapshot(m, this.phase === 'playing');
      for (const p of this.players.values()) {
        if (!p.link) continue;
        const k = m.karts.get(p.slot), b = addressSnapshot(shared, p.seq, k, k && m.pace(k));
        this.bytesOut += b.length;
        p.link.fast(b);
      }
    }
    if (m.over && this.phase === 'playing') this.endRound();
  }

  private queueInputs(p: Player, data: Uint8Array) {
    const now = this.now(), gap = (now - p.batchAt) / 1000 / DT;
    p.batchAt = now;
    if (gap < 12) p.keep = Math.max(2, Math.min(8, gap), p.keep - 0.01);
    for (const i of decodeInputs(data)) {
      if (i.seq <= p.seq || p.queue.some((q) => q.seq === i.seq)) continue;
      p.queue.push(i);
    }
    p.queue.sort((a, b) => a.seq - b.seq);
    if (p.queue.length > 30) { p.queue.splice(0, p.queue.length - 4); }
  }

  /**
   * Controls to apply this tick. Normally one. When a phone's message is late its last
   * controls repeat, and the late ones are then skipped so its kart gets no extra time.
   */
  private take(p: Player): Input[] {
    const out: Input[] = [];
    while (p.owed > 0 && p.queue.length > p.keep) { p.seq = p.queue.shift()!.seq; p.owed--; }
    const next = () => { const q = p.queue.shift()!; p.seq = q.seq; p.last = q.input; p.starved = 0; out.push(q.input); };
    if (p.queue.length) {
      next();
      p.spare = Math.min(4, p.spare + 0.02);
      if (p.queue.length > p.keep + 4 && p.spare >= 1) { p.spare--; next(); }
      while (p.queue.length > p.keep + 8) p.seq = p.queue.shift()!.seq;
    } else if (p.link) {
      p.starved++;
      p.owed = Math.min(p.owed + 1, 20);
      p.keep = Math.min(8, p.keep + 0.25);
      out.push(p.starved < 20 ? p.last : NO_INPUT);
    }
    return out;
  }

  private tell(p: Player, m: FromHost) {
    p.link?.sure(JSON.stringify(m));
  }
  private share(m: FromHost) {
    const s = JSON.stringify(m);
    for (const p of this.players.values()) p.link?.sure(s);
  }
  private shareRoom() {
    this.pickAdmin();
    this.share({
      t: 'room', settings: this.settings, phase: this.phase, paused: this.paused,
      players: [...this.players.values()].map(({ slot, pid, name, look, lines, team, bot, admin, away, watching, ping, points }) => ({ slot, pid, name, look, lines, team, bot, admin, away, watching, ping: Math.round(ping), points })),
    });
  }
}

const oneOf = <T,>(list: readonly T[], v: unknown, d: T) => (list.includes(v as T) ? (v as T) : d);

/** Takes over whatever makes sense from new settings, which may come from another phone or from old saved rules. */
export function mergeSettings(old: Settings, n: Partial<Settings> | undefined): Settings {
  const s = { ...old, ...(n ?? {}) }, was = (s.mode as string) === 'team'; // an older version had Team smash as a mode
  const mode = was ? 'ffa' : oneOf<ModeId>(MODE_IDS, s.mode, old.mode);
  // A new mode starts with its own usual ending, unless the message says otherwise.
  const fresh = mode !== old.mode;
  return fitMode({
    mode,
    arena: oneOf<ArenaId | 'random'>([...ARENA_IDS, 'random'], s.arena, old.arena),
    format: oneOf<Settings['format']>(['time', 'score'], fresh && !n?.format ? MODES[mode].ends[0] : s.format, old.format),
    minutes: oneOf(MINUTES, ({ 2: 3, 5: 6 } as Record<number, number>)[s.minutes] ?? s.minutes, old.minutes),
    target: Number(fresh && !n?.target ? MODES[mode].usual : s.target),
    teams: was || (s.teams === true && !(fresh && n?.teams === undefined && MODES[old.mode].teams === 'always')),
    maxPlayers: Math.max(2, Math.min(MAX_PLAYERS, Math.round(Number(s.maxPlayers)) || old.maxPlayers)),
    bots: s.bots === true,
    watch: s.watch !== false,
    // A saved list made of weapons that no longer exist means all of them, not none.
    weapons: Array.isArray(s.weapons) && (!s.weapons.length || s.weapons.some((w) => ALL_WEAPONS.includes(w))) ? ALL_WEAPONS.filter((w) => s.weapons.includes(w)) : old.weapons,
    modifiers: ALL_MODIFIERS.filter((m) => Array.isArray(s.modifiers) && s.modifiers.includes(m)),
    rounds: oneOf([1, 3, 5], s.rounds, old.rounds),
  });
}
