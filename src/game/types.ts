/** Shared types for the match engine. Nothing in src/game may touch the DOM or graphics. */

export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const MAX_PLAYERS = 12;

export type WeaponId = 'rocket' | 'rapid' | 'coconut' | 'mine' | 'fake' | 'star';
export type ModeId = 'ffa' | 'team' | 'crown';
export type ArenaId = 'gully' | 'terrace' | 'harbour';
export type ModifierId = 'tiny' | 'speed' | 'lowgrav' | 'slippy';
export type Phase = 'lobby' | 'countdown' | 'playing' | 'results' | 'podium';

/** One tick of a player's controls. Steer: -1 left to 1 right. Throttle: -1 back to 1 forward. */
export interface Input {
  steer: number;
  throttle: number;
  fire: boolean;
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
  grounded: boolean;
  /** Seconds left of extra speed from a boost pad. */
  boost: number;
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
  /** Seconds left of the star. */
  star: number;
  respawn: number;
  score: number;
  smashes: number;
  deaths: number;
  streak: number;
  crownTime: number;
  team: 0 | 1;
  lastHitBy: number;
  lastHitAt: number;
}

export interface Thing {
  id: number;
  kind: 'rocket' | 'bullet' | 'coconut' | 'mine' | 'fake';
  owner: number;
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
  minutes: number;
  maxPlayers: number;
  bots: boolean;
  weapons: WeaponId[];
  modifiers: ModifierId[];
  /** 1 means a single match; more means a tournament. */
  rounds: number;
}

export const ALL_WEAPONS: WeaponId[] = ['rocket', 'rapid', 'coconut', 'mine', 'fake', 'star'];

export const DEFAULT_SETTINGS: Settings = {
  mode: 'ffa',
  arena: 'gully',
  minutes: 3,
  maxPlayers: 8,
  bots: true,
  weapons: [...ALL_WEAPONS],
  modifiers: [],
  rounds: 1,
};

export type GameEvent =
  | { t: 'smash'; by: number; to: number; how: WeaponId | 'fall'; line: number }
  | { t: 'boom'; x: number; y: number; z: number; r: number }
  | { t: 'hit'; to: number; by: number; dmg: number }
  | { t: 'pick'; slot: number; weapon: WeaponId }
  | { t: 'fire'; slot: number; weapon: WeaponId }
  | { t: 'spawn'; slot: number }
  | { t: 'crown'; slot: number };
