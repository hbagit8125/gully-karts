/**
 * Arcade driving. Deterministic and side-effect free apart from the body it is
 * given, because each phone runs it to predict its own kart and the host runs it for real.
 */
import { groundAt, pushOut, type Arena } from './arena';
import type { Input, KartBody, ModifierId } from './types';

export interface Handling {
  maxSpeed: number;
  accel: number;
  grip: number;
  gravity: number;
  radius: number;
}

export function handlingFor(mods: ModifierId[]): Handling {
  const has = (m: ModifierId) => mods.includes(m);
  return {
    maxSpeed: has('speed') ? 28 : 21,
    accel: has('speed') ? 34 : 25,
    grip: has('slippy') ? 1.5 : 7,
    gravity: has('lowgrav') ? 10 : 27,
    radius: has('tiny') ? 0.65 : 1,
  };
}

const REVERSE = 10;
const BRAKE = 48;
const TURN = 2.75;
/** Drops smaller than this per tick keep the wheels on the ground. */
const SNAP = 0.22;

export function stepKart(b: KartBody, input: Input, a: Arena, h: Handling, star: boolean, dt: number): number {
  const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw);
  let f = b.vx * fx + b.vz * fz;
  let s = b.vx * -fz + b.vz * fx;
  const steer = Math.max(-1, Math.min(1, input.steer));
  const gas = Math.max(-1, Math.min(1, input.throttle));

  let top = h.maxSpeed * (star ? 1.22 : 1);
  let accel = h.accel;
  if (b.boost > 0) {
    b.boost = Math.max(0, b.boost - dt);
    top = Math.max(top, h.maxSpeed * 1.6);
    accel *= 3;
  }

  if (b.grounded) {
    const want = b.boost > 0 ? top : gas >= 0 ? gas * top : gas * REVERSE;
    const opposing = want * f < 0 || (gas !== 0 && Math.abs(want) < Math.abs(f));
    const rate = gas === 0 && b.boost <= 0 ? 12 : opposing ? BRAKE : accel * (1 - 0.45 * Math.min(1, Math.abs(f) / top));
    f += Math.max(-rate * dt, Math.min(rate * dt, want - f));
    // Hard turns at speed loosen the back wheels, which is what makes a drift.
    const loose = 1 - 0.42 * Math.abs(steer) * Math.min(1, Math.abs(f) / top);
    s *= Math.exp(-h.grip * loose * dt);
  }
  const pace = Math.min(1, Math.abs(f) / 6) * (1 - 0.28 * Math.min(1, Math.abs(f) / top));
  b.yaw -= steer * TURN * pace * (f < -0.5 ? -1 : 1) * (b.grounded ? 1 : 0.45) * dt;
  if (b.yaw > Math.PI) b.yaw -= Math.PI * 2;
  else if (b.yaw < -Math.PI) b.yaw += Math.PI * 2;

  b.vx = f * fx + s * -fz;
  b.vz = f * fz + s * fx;
  b.x += b.vx * dt;
  b.z += b.vz * dt;

  const wall = pushOut(a, b, h.radius, 1.2);
  let bump = 0;
  if (wall) {
    const vn = b.vx * wall.nx + b.vz * wall.nz;
    if (vn < 0) {
      bump = -vn;
      b.vx -= vn * wall.nx * 1.35;
      b.vz -= vn * wall.nz * 1.35;
    }
  }

  const g = groundAt(a, b.x, b.z, b.y);
  if (b.grounded) {
    const rise = (g - b.y) / dt;
    if (b.y - g > SNAP || (b.vy > 3.5 && rise < b.vy * 0.4)) {
      // The road fell away or flattened out: fly with the speed of the climb.
      b.grounded = false;
      b.vy = Math.max(0, b.vy * 0.85);
    } else {
      b.vy = Math.max(0, Math.min(12, rise));
      b.y = g;
    }
  }
  if (!b.grounded) {
    b.vy -= h.gravity * dt;
    b.y += b.vy * dt;
    const under = groundAt(a, b.x, b.z, b.y - b.vy * dt);
    if (b.vy <= 0 && b.y <= under) {
      b.y = under;
      b.vy = 0;
      b.grounded = true;
    }
  }

  for (const p of a.pads) {
    const dx = b.x - p.x, dz = b.z - p.z;
    if (dx * dx + dz * dz < 4.8 && Math.abs(b.y - p.y) < 1 && b.boost < 0.5) {
      b.boost = 0.8;
      b.vx = b.vx * 0.4 - Math.sin(p.yaw) * 16;
      b.vz = b.vz * 0.4 - Math.cos(p.yaw) * 16;
    }
  }
  return bump;
}
