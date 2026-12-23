/** What each mode allows, so the room, the match and the screens agree. */
import type { ModeId, ModifierId, Settings, WeaponId } from './types';

export interface ModeRule {
  /** Which ways a round can end. */
  ends: ('time' | 'score')[];
  /** Choices for the target, and the usual one. */
  targets: number[];
  usual: number;
  teams: 'choose' | 'always' | 'never';
  /** False when crates give no weapons of your choosing. */
  pickWeapons: boolean;
}

export const MODES: Record<ModeId, ModeRule> = {
  ffa: { ends: ['time', 'score'], targets: [5, 10, 15, 20, 30], usual: 10, teams: 'choose', pickWeapons: true },
  cell: { ends: ['time', 'score'], targets: [10, 20, 30, 50], usual: 20, teams: 'choose', pickWeapons: true },
  flag: { ends: ['score', 'time'], targets: [1, 2, 3, 5], usual: 3, teams: 'always', pickWeapons: true },
  crown: { ends: ['score', 'time'], targets: [20, 30, 45, 60, 90], usual: 30, teams: 'choose', pickWeapons: true },
  lives: { ends: ['score'], targets: [1, 2, 3, 5], usual: 3, teams: 'never', pickWeapons: true },
  ladder: { ends: ['score'], targets: [4, 6, 8, 12], usual: 6, teams: 'never', pickWeapons: false },
  titan: { ends: ['time', 'score'], targets: [5, 10, 15, 20], usual: 10, teams: 'never', pickWeapons: false },
  scrap: { ends: ['time', 'score'], targets: [15, 25, 40, 60], usual: 25, teams: 'choose', pickWeapons: true },
};
export const MODE_IDS = Object.keys(MODES) as ModeId[];
export const MINUTES = [1, 3, 6, 10];
/** Rounds played to a target still end, in case nobody gets there. */
export const LONGEST_MINUTES = 15;

/** The weapons to climb through in Weapon ladder, easiest to land first. */
export const LADDER: WeaponId[] = ['mg', 'rocket', 'grenade', 'turret', 'cannon', 'blades', 'sticky', 'drone', 'cryo', 'overdrive', 'mine', 'decoy'];

const CLASH: Partial<Record<ModifierId, ModifierId>> = { tiny: 'big', big: 'tiny' };
/** Turns a twist on or off, dropping any that cannot go with it. */
export const toggleTwist = (on: ModifierId[], m: ModifierId): ModifierId[] => (on.includes(m) ? on.filter((x) => x !== m) : [...on.filter((x) => x !== CLASH[m]), m]);

/** Changing the mode also moves the ending, target and teams to ones that mode has. */
export function fitMode(s: Settings): Settings {
  const r = MODES[s.mode];
  return {
    ...s,
    format: r.ends.includes(s.format) ? s.format : r.ends[0],
    target: r.targets.includes(s.target) ? s.target : r.usual,
    teams: r.teams === 'always' || (r.teams === 'choose' && s.teams),
    modifiers: s.modifiers.filter((m, i) => !s.modifiers.slice(0, i).some((x) => CLASH[x] === m)),
  };
}
