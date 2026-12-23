import type { ArenaId, ModeId, ModifierId, WeaponId } from '../game/types';

export const WEAPON: Record<WeaponId, { name: string; how: string }> = {
  rocket: { name: 'Rockets', how: 'Three shots, straight and fast' },
  rapid: { name: 'Crackers', how: 'Hold to fire. Light hits, good for chasing' },
  gun: { name: 'Auto catapult', how: 'Hold to fire. It aims at the nearest kart by itself' },
  coconut: { name: 'Coconuts', how: 'Lobbed over walls, wide splash' },
  jack: { name: 'Jackfruit bomb', how: 'Hold longer to throw further. It sticks, then blows' },
  gundu: { name: 'Gundu', how: 'One slow, giant firecracker. Clears a whole corner' },
  gola: { name: 'Ice gola', how: 'Freezes a kart. Ram the ice to smash it' },
  spikes: { name: 'Rambutan ring', how: 'Six quick, spiky seconds. Touch to smash' },
  star: { name: 'Star power', how: 'Five seconds unbeatable. Ram everyone' },
  mine: { name: 'Chakri mines', how: 'Dropped behind you. One touch smashes' },
  fake: { name: 'Fake tiffin', how: 'Looks like a pickup, blows up' },
  crow: { name: 'Angry crow', how: 'Hovers and pecks at whoever comes near' },
};
export interface ModeWords { name: string; how: string; /** What the target counts, after a number. */ unit: string; /** Heading for the score column. */ score: string }
export const MODE: Record<ModeId, ModeWords> = {
  ffa: { name: 'Free for all', how: 'Most smashes wins. Driving off the edge costs a point', unit: 'smashes', score: 'Score' },
  mango: { name: 'Mango hunt', how: 'Collect more mangoes than anyone', unit: 'mangoes', score: 'Mangoes' },
  flag: { name: 'Flag run', how: 'Bring their flag home while yours is safe', unit: 'flags', score: 'Flags' },
  crown: { name: 'Keep the crown', how: 'A point for every second you hold it. It slows you down', unit: 'seconds', score: 'Seconds' },
  lives: { name: 'Last kart rolling', how: 'Everyone has a few lives. Outlast them all', unit: 'lives', score: 'Lives' },
  ladder: { name: 'Weapon ladder', how: 'Smash with your weapon to move up to the next', unit: 'weapons', score: 'Weapons' },
  roller: { name: 'Road roller', how: 'Grab the keys, become the roller, flatten everyone', unit: 'smashes', score: 'Flattened' },
  laddu: { name: 'Laddu rush', how: 'Collect laddus. Get smashed and you drop some', unit: 'laddus', score: 'Laddus' },
};
export const modeName = (m: ModeId, teams: boolean) => (m === 'ffa' && teams ? 'Team smash' : `${MODE[m].name}${teams && m !== 'flag' ? ', teams' : ''}`);
/** "1 life", "3 lives". */
export const count = (n: number, m: ModeId) => `${n} ${n === 1 ? { mangoes: 'mango', flags: 'flag', seconds: 'second', lives: 'life', weapons: 'weapon', smashes: 'smash', laddus: 'laddu' }[MODE[m].unit] : MODE[m].unit}`;
export const ARENA: Record<ArenaId | 'random', string> = { random: 'Surprise me', gully: 'Gully Street', terrace: 'Terrace', harbour: 'Harbour', maidan: 'Pooram Ground', tea: 'Tea Hills', backwater: 'Backwaters' };
export const MODIFIER: Record<ModifierId, { name: string; how: string }> = {
  tiny: { name: 'Tiny karts', how: 'Everyone shrinks' }, big: { name: 'Big karts', how: 'Everyone grows' },
  glass: { name: 'One hit', how: 'Any hit smashes you' }, speed: { name: 'Super speed', how: 'Faster karts' },
  lowgrav: { name: 'Moon jumps', how: 'Low gravity' }, ghost: { name: 'Shadows', how: 'Others are invisible except for their shadow' }, slippy: { name: 'Slippery', how: 'Karts slide through turns' },
};
/** Shouted when smashes come quickly one after another, and when a run goes on without being smashed. */
export const CHAIN = ['', '', 'Double parcel', 'Triple tadka', 'Full meals', 'Sadya special', 'Pooram'];
export const STREAK: Record<number, string> = { 3: 'On a roll', 5: 'Unstoppable', 8: 'Gully boss', 12: 'Street legend', 20: 'Legend of the gully' };
export const clock = (s: number) => `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}`;
export const place = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'}`;
export const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
