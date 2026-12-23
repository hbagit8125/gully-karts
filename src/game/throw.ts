/** Throwing the sticky bomb. The match uses it to throw, the screen to show where it will land. */
import { insideSolid, type Arena } from './arena';
import { DT } from './types';

export const THROW_GRAVITY = 20;
interface From { x: number; y: number; z: number; vx: number; vz: number; yaw: number }

/** Where a sticky bomb starts and how fast it leaves. `pull` is how long fire was held, from 0 to 1. */
export function launch(k: From, radius: number, pull: number) {
  const fx = -Math.sin(k.yaw), fz = -Math.cos(k.yaw), speed = 7 + pull * 13;
  return {
    x: k.x + fx * (radius + 0.5), y: k.y + 1.4, z: k.z + fz * (radius + 0.5),
    vx: fx * speed + k.vx * 0.35, vy: 6 + pull * 3, vz: fz * speed + k.vz * 0.35,
  };
}

/** Points along the throw, one every three ticks, as x, y, z after each other. The last is where it lands. */
export function throwPath(arena: Arena, k: From, radius: number, pull: number, out: number[] = []): number[] {
  const p = launch(k, radius, pull);
  out.length = 0;
  for (let i = 1; i < 240; i++) {
    p.vy -= THROW_GRAVITY * DT;
    p.x += p.vx * DT; p.y += p.vy * DT; p.z += p.vz * DT;
    const down = insideSolid(arena, p.x, p.y, p.z) || p.y < arena.killY;
    if (down || i % 3 === 0) out.push(p.x, p.y, p.z);
    if (down) break;
  }
  return out;
}
