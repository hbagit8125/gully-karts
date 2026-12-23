/**
 * Every number about weapons, in one place. The match, the rules page, the ring drawn
 * around a blast and the throwing line all read it, so what you see is what hits you.
 */
import type { WeaponId } from './types';

export interface Blast {
  /** Reach of the blast in metres: the impact area. */
  r: number;
  /** Damage in the middle and at the edge. */
  near: number;
  far: number;
}
export interface WeaponRule {
  /** Shots in each pickup, or seconds for the two that run on a timer. */
  ammo: number;
  /** Damage when it strikes a kart itself. */
  hit: number;
  blast: Blast | null;
  /** Seconds between shots. */
  cooldown: number;
  /** How often crates hold it, compared with the others. */
  luck: number;
  /** Fires for as long as the button is held. */
  hold?: boolean;
  /** Runs for a time instead of firing. */
  timed?: boolean;
}

const b = (r: number, near: number, far: number): Blast => ({ r, near, far });
export const WEAPONS: Record<WeaponId, WeaponRule> = {
  rocket: { ammo: 3, hit: 65, blast: b(4, 50, 15), cooldown: 0.55, luck: 18 },
  mg: { ammo: 40, hit: 6, blast: null, cooldown: 0.08, luck: 16, hold: true },
  turret: { ammo: 60, hit: 3, blast: null, cooldown: 0.085, luck: 12, hold: true },
  grenade: { ammo: 3, hit: 75, blast: b(5, 70, 20), cooldown: 0.5, luck: 13 },
  sticky: { ammo: 2, hit: 0, blast: b(6, 110, 35), cooldown: 0.35, luck: 10 },
  cannon: { ammo: 1, hit: 130, blast: b(9, 130, 45), cooldown: 0.5, luck: 6 },
  cryo: { ammo: 3, hit: 12, blast: null, cooldown: 0.45, luck: 10 },
  mine: { ammo: 3, hit: 0, blast: b(4, 110, 40), cooldown: 0.3, luck: 7 },
  decoy: { ammo: 2, hit: 0, blast: b(4.5, 110, 40), cooldown: 0.3, luck: 5 },
  drone: { ammo: 1, hit: 8, blast: null, cooldown: 0.5, luck: 8 },
  blades: { ammo: 6, hit: 0, blast: null, cooldown: 0, luck: 8, timed: true },
  overdrive: { ammo: 5, hit: 0, blast: null, cooldown: 0, luck: 5, timed: true },
};

/** Damage at a distance: full in the inner third, then falling evenly to the edge. */
export function blastDamage(b: Blast, d: number): number {
  if (d > b.r) return 0;
  return b.near + (b.far - b.near) * Math.max(0, (d - b.r / 3) / (b.r * (2 / 3)));
}
