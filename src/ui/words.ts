import type { ArenaId, ModeId, ModifierId, WeaponId } from '../game/types';

export const WEAPON: Record<WeaponId, { name: string; how: string }> = {
  rocket: { name: 'Rockets', how: 'Three shots, straight and fast' },
  rapid: { name: 'Crackers', how: 'Hold to fire. Light hits, good for chasing' },
  coconut: { name: 'Coconuts', how: 'Lobbed over walls, wide splash' },
  mine: { name: 'Chakri mines', how: 'Dropped behind you. One touch smashes' },
  fake: { name: 'Fake tiffin', how: 'Looks like a pickup, blows up' },
  star: { name: 'Star power', how: 'Six seconds unbeatable. Ram everyone' },
};
export const MODE: Record<ModeId, { name: string; how: string }> = {
  ffa: { name: 'Free for all', how: 'Most smashes wins' },
  team: { name: 'Team smash', how: 'Peacocks against Chillies' },
  crown: { name: 'Keep the crown', how: 'A point for every second you hold it' },
};
export const ARENA: Record<ArenaId | 'random', string> = { gully: 'Gully Street', terrace: 'Terrace', harbour: 'Harbour', random: 'Surprise me' };
export const MODIFIER: Record<ModifierId, string> = { tiny: 'Tiny karts', speed: 'Super speed', lowgrav: 'Moon jumps', slippy: 'Slippery' };
export const clock = (s: number) => `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}`;
export const place = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'}`;
export const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
