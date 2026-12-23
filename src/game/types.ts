/** Shared types for the match engine. Nothing in src/game may touch the DOM or graphics. */

export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const MAX_PLAYERS = 12;

export type WeaponId = 'rocket' | 'mg' | 'grenade' | 'mine' | 'decoy' | 'overdrive' | 'turret' | 'cannon' | 'sticky' | 'blades' | 'cryo' | 'drone';
export type ModeId = 'ffa' | 'crown' | 'cell' | 'scrap' | 'flag' | 'lives' | 'ladder' | 'titan';
export type ArenaId = 'plaza' | 'deck' | 'port' | 'bowl' | 'canyon' | 'hydro';
export type ModifierId = 'tiny' | 'big' | 'glass' | 'speed' | 'lowgrav' | 'ghost' | 'slippy';
export type Phase = 'lobby' | 'countdown' | 'playing' | 'results' | 'podium';

/** One tick of a player's controls. Steer: -1 left to 1 right. Throttle: -1 back to 1 forward. */
export interface Input {
  steer: number;
  throttle: number;
  fire: boolean;
  /** Held to slide on purpose. */
  drift?: boolean;
}

export const NO_INPUT: Input = { steer: 0, throttle: 0, fire: false };

/** The part of a kart that driving changes. Clients predict exactly this. */
export interface KartBody {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  /** How fast the kart is turning, in radians a second. It builds up and dies away, which gives the kart weight. */
  spin: number;
  grounded: boolean;
  /** Seconds left of extra speed from a speed pad or a good drift. */
  boost: number;
  /** Seconds of sliding with the drift key held. */
  drift: number;
}

/** What the match does to a kart's driving right now. The host works it out and phones use the same numbers. */
export interface Pace {
  /** Multiplies top speed. */
  speed: number;
  /** Size of the kart, as its radius in metres. */
  size: number;
  /** Frozen: slides to a stop whatever the driver does. */
  hold: boolean;
}

export interface Kart extends KartBody {
  slot: number;
  alive: boolean;
  hp: number;
  weapon: WeaponId | null;
  ammo: number;
  /** Seconds until the next shot is allowed. */
  cooldown: number;
  /** Fire must be let go before single-shot weapons fire again. */
  fireHeld: boolean;
  /** Seconds left of spawn protection. */
  shield: number;
  /** Seconds left of the overdrive. */
  overdrive: number;
  /** Seconds left of the spiky ring. */
  blades: number;
  /** Seconds left inside a block of ice. */
  frozen: number;
  /** Seconds left as the road titan. */
  titan: number;
  /** How long fire has been held for a weapon that is thrown further the longer you hold. */
  charge: number;
  /** Lost the last life. Such a kart stays out until the round ends. */
  out: boolean;
  /** When it went out, so the last ones out rank higher. */
  outAt: number;
  lives: number;
  respawn: number;
  score: number;
  smashes: number;
  deaths: number;
  streak: number;
  crownTime: number;
  team: 0 | 1;
  lastHitBy: number;
  lastHitAt: number;
  /** Smashes in quick succession, and when the last one was. */
  chain: number;
  chainAt: number;
  /** Who smashed this kart last, for revenge. */
  owes: number;
}

export type ThingKind = 'rocket' | 'bullet' | 'grenade' | 'mine' | 'decoy' | 'cannon' | 'sticky' | 'cryo' | 'drone' | 'cell' | 'scrap' | 'key';
/** Things lying about that anyone may collect belong to nobody. */
export const NOBODY = 15;

export interface Thing {
  id: number;
  kind: ThingKind;
  owner: number;
  /** The weapon it came from, for whoever gets smashed. */
  how: WeaponId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Seconds left before it disappears. */
  life: number;
  /** Seconds before a trap becomes live. */
  arm: number;
  /** Slot of the kart it is stuck to, -2 when stuck to the ground or a wall, -1 while flying. */
  stuck: number;
}

export interface Flag {
  x: number;
  y: number;
  z: number;
  holder: number;
  home: boolean;
  idle: number;
}

export interface Crate {
  x: number;
  y: number;
  z: number;
  /** Seconds until it comes back; 0 means it is there now. */
  wait: number;
}

export interface Settings {
  mode: ModeId;
  arena: ArenaId | 'random';
  /** Play until the clock runs out, or until someone reaches the target. Some modes only have one of these. */
  format: 'time' | 'score';
  minutes: number;
  /** Smashes, mangoes, flags, seconds, lives or weapons, depending on the mode. */
  target: number;
  teams: boolean;
  maxPlayers: number;
  bots: boolean;
  /** Whether people may sit out and watch. */
  watch: boolean;
  weapons: WeaponId[];
  modifiers: ModifierId[];
  /** 1 means a single match; more means a tournament. */
  rounds: number;
}

export const ALL_WEAPONS: WeaponId[] = ['rocket', 'mg', 'grenade', 'mine', 'decoy', 'overdrive', 'turret', 'cannon', 'sticky', 'blades', 'cryo', 'drone'];
export const ALL_MODIFIERS: ModifierId[] = ['tiny', 'big', 'glass', 'speed', 'lowgrav', 'ghost', 'slippy'];

export const DEFAULT_SETTINGS: Settings = {
  mode: 'ffa',
  arena: 'plaza',
  format: 'time',
  minutes: 3,
  target: 10,
  teams: false,
  maxPlayers: 8,
  bots: true,
  watch: true,
  weapons: [...ALL_WEAPONS],
  modifiers: [],
  rounds: 1,
};

/** How a kart was smashed. */
export type How = WeaponId | 'fall' | 'titan';

export type GameEvent =
  /** `chain` counts smashes in quick succession, `streak` those since the smasher was last smashed. */
  | { t: 'smash'; by: number; to: number; how: How; line: number; chain: number; streak: number; revenge: boolean; /** Which way the wreck is thrown. */ dx: number; dz: number }
  | { t: 'boom'; x: number; y: number; z: number; r: number; how: WeaponId }
  /** `dx, dz` points the way the hit was travelling. */
  | { t: 'hit'; to: number; by: number; dmg: number; how: WeaponId; dx: number; dz: number }
  /** Two karts ran into each other this fast. */
  | { t: 'bump'; a: number; b: number; v: number }
  | { t: 'pick'; slot: number; weapon: WeaponId }
  | { t: 'fire'; slot: number; weapon: WeaponId }
  | { t: 'spawn'; slot: number }
  | { t: 'extra' }
  | { t: 'crown'; slot: number }
  | { t: 'grab'; slot: number; kind: ThingKind }
  | { t: 'freeze'; slot: number }
  | { t: 'throw'; slot: number; kind: ThingKind }
  /** A flag was taken, dropped, sent home or scored. `team` is whose flag it is. */
  | { t: 'flag'; what: 'taken' | 'dropped' | 'home' | 'scored'; team: 0 | 1; slot: number };
