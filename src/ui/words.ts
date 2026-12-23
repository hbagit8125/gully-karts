import type { ArenaId, How, ModeId, ModifierId, WeaponId } from '../game/types';
import { WEAPONS } from '../game/weapons';

export const WEAPON: Record<WeaponId, { name: string; how: string }> = {
  rocket: { name: 'Rocket launcher', how: 'Flies straight and fast. Bursts on whatever it meets' },
  mg: { name: 'Machine gun', how: 'Hold to fire. Best on the tail of someone running' },
  turret: { name: 'Auto turret', how: 'Hold to fire. It turns to the nearest kart by itself' },
  grenade: { name: 'Grenade launcher', how: 'Lobs over walls and bounces until the fuse ends' },
  sticky: { name: 'Sticky bomb', how: 'Hold longer to throw further. It clings on, then blows' },
  cannon: { name: 'Siege cannon', how: 'One slow shell that empties a whole corner' },
  cryo: { name: 'Cryo gun', how: 'Freezes a kart. Ram the ice to smash it' },
  blades: { name: 'Blade ring', how: 'Blades spin round you. A touch smashes' },
  overdrive: { name: 'Overdrive', how: 'Nothing hurts you, and ramming smashes' },
  mine: { name: 'Proximity mines', how: 'Dropped behind you. They go off when a kart comes near' },
  decoy: { name: 'Decoy crate', how: 'Looks like a pickup, but it blows up' },
  drone: { name: 'Attack drone', how: 'Hovers where you leave it and shoots whoever comes near' },
};
/** What finished someone, in the middle of a sentence: "Smashed by Nova's rocket". */
export const BY: Record<Exclude<How, 'fall'>, string> = {
  rocket: 'rocket', mg: 'machine gun', turret: 'auto turret', grenade: 'grenade', sticky: 'sticky bomb', cannon: 'siege cannon', cryo: 'cryo gun',
  blades: 'blade ring', overdrive: 'overdrive', mine: 'mine', decoy: 'decoy crate', drone: 'attack drone', titan: 'titan',
};
/** Seconds or shots in a pickup, in words. */
export const amount = (w: WeaponId) => { const r = WEAPONS[w]; return r.timed ? `${r.ammo} seconds` : w === 'drone' ? '1 drone' : `${r.ammo} ${r.ammo === 1 ? 'shot' : 'shots'}`; };

export interface ModeWords { name: string; how: string; /** What the target counts, after a number. */ unit: string; /** Heading for the score column. */ score: string }
export const MODE: Record<ModeId, ModeWords> = {
  ffa: { name: 'Free for all', how: 'Most smashes wins. Driving off the edge costs a point', unit: 'smashes', score: 'Score' },
  cell: { name: 'Power cells', how: 'Collect more cells than anyone', unit: 'cells', score: 'Cells' },
  flag: { name: 'Capture the flag', how: 'Bring their flag home while yours is safe', unit: 'flags', score: 'Flags' },
  crown: { name: 'Hold the core', how: 'A point for every second you carry it. It slows you down', unit: 'seconds', score: 'Seconds' },
  lives: { name: 'Last kart standing', how: 'Everyone has a few lives. Outlast them all', unit: 'lives', score: 'Lives' },
  ladder: { name: 'Weapon ladder', how: 'Smash with your weapon to move up to the next', unit: 'weapons', score: 'Weapons' },
  titan: { name: 'Titan', how: 'Grab the key, become the titan, flatten everyone', unit: 'smashes', score: 'Flattened' },
  scrap: { name: 'Scrap rush', how: 'Collect scrap. Get smashed and you drop some', unit: 'scrap', score: 'Scrap' },
};
export const modeName = (m: ModeId, teams: boolean) => (m === 'ffa' && teams ? 'Team smash' : `${MODE[m].name}${teams && m !== 'flag' ? ', teams' : ''}`);
/** "1 life", "3 lives". */
export const count = (n: number, m: ModeId) => `${n} ${n === 1 ? { cells: 'cell', flags: 'flag', seconds: 'second', lives: 'life', weapons: 'weapon', smashes: 'smash', scrap: 'scrap' }[MODE[m].unit] : MODE[m].unit}`;
export const ARENA: Record<ArenaId | 'random', string> = { random: 'Surprise me', plaza: 'Skyline Plaza', deck: 'Cloud Deck', port: 'Cargo Port', bowl: 'The Bowl', canyon: 'Canyon Base', hydro: 'Hydro Station' };
export const PLACE: Record<ArenaId | 'random', string> = {
  random: 'A different arena every round', plaza: 'Open square with a mound in the middle and corner decks', deck: 'High above the clouds. Mind the edges', port: 'Tight lanes between stacked containers',
  bowl: 'Round stadium with a banked wall to ride', canyon: 'Two levels of rock, joined by ramps', hydro: 'Islands and bridges over deep water',
};
export const MODIFIER: Record<ModifierId, { name: string; how: string }> = {
  tiny: { name: 'Tiny karts', how: 'Everyone shrinks' }, big: { name: 'Big karts', how: 'Everyone grows' },
  glass: { name: 'One hit', how: 'Any hit smashes you' }, speed: { name: 'Super speed', how: 'Faster karts' },
  lowgrav: { name: 'Low gravity', how: 'Long, floating jumps' }, ghost: { name: 'Cloaked', how: 'Others are invisible except for their shadow' }, slippy: { name: 'Slippery', how: 'Karts slide through turns' },
};
/** Shown when smashes come quickly one after another, and when a run goes on without being smashed. */
export const CHAIN = ['', '', 'Double smash', 'Triple smash', 'Quad smash', 'Rampage', 'Total wipeout'];
export const STREAK: Record<number, string> = { 3: 'On a roll', 5: 'Unstoppable', 8: 'Arena boss', 12: 'Untouchable', 20: 'Legend' };
export const clock = (s: number) => `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}`;
export const place = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'}`;
export const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
