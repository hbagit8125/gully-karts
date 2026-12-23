/**
 * Arcade driving. Deterministic and side-effect free apart from the body it is
 * given, because each phone runs it to predict its own kart and the host runs it for real.
 */
import { groundAt, pushOut, type Arena } from './arena';
import type { Input, KartBody, ModifierId, Pace } from './types';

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
    maxSpeed: has('speed') ? 20 : 14.5,
    accel: has('speed') ? 17 : 11.5,
    grip: has('slippy') ? 1.2 : 5.4,
    gravity: has('lowgrav') ? 9 : 24,
    radius: has('tiny') ? 0.65 : has('big') ? 1.45 : 1,
  };
}

const REVERSE = 6;
const BRAKE = 24;
/** How quickly a kart slows with nothing pressed. */
const COAST = 5;
/** Radians a second at full lock. A full circle at speed takes a bit under three seconds. */
const TURN = 2.7;
/** How quickly the turn builds up and lets go. */
const TURN_IN = 9;
/** Drops smaller than this per tick keep the wheels on the ground. */
const SNAP = 0.22;

export const usualPace = (h: Handling): Pace => ({ speed: 1, size: h.radius, hold: false });

export function stepKart(b: KartBody, input: Input, a: Arena, h: Handling, pace: Pace, dt: number): number {
  const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw);
  let f = b.vx * fx + b.vz * fz;
  let s = b.vx * -fz + b.vz * fx;
  const steer = pace.hold ? 0 : Math.max(-1, Math.min(1, input.steer));
  const gas = pace.hold ? 0 : Math.max(-1, Math.min(1, input.throttle));

  const normal = h.maxSpeed * pace.speed;
  let top = normal, accel = h.accel * Math.max(0.7, pace.speed);
  if (b.boost > 0) {
    b.boost = Math.max(0, b.boost - dt);
    if (!pace.hold) { top = normal * 1.35; accel *= 1.8; }
  }

  if (b.grounded) {
    const want = b.boost > 0 && !pace.hold ? top : gas >= 0 ? gas * top : gas * REVERSE;
    const opposing = want * f < 0 || (gas !== 0 && Math.abs(want) < Math.abs(f));
    // The engine pulls hard from a standstill and tails off near top speed.
    const rate = gas === 0 && b.boost <= 0 ? (pace.hold ? 9 : COAST) : opposing ? (Math.abs(want) > 0 && want * f > 0 ? COAST * 1.6 : BRAKE) : accel * (1 - 0.55 * Math.min(1, Math.abs(f) / top));
    f += Math.max(-rate * dt, Math.min(rate * dt, want - f));
    // Hills: a little slower going up, a little faster coming down.
    const v = Math.abs(f);
    if (v > 1.5) f -= Math.sign(f) * h.gravity * 0.42 * Math.max(-0.5, Math.min(0.5, b.vy / v)) * dt;
    // Hard turns at speed loosen the back wheels, which is what makes a drift.
    const loose = 1 - 0.42 * Math.abs(steer) * Math.min(1, v / normal);
    s *= Math.exp(-h.grip * loose * dt);
  }
  const roll = Math.min(1, Math.abs(f) / 4.5) * (1 - 0.14 * Math.min(1, Math.abs(f) / normal));
  const turn = steer * TURN * roll * (f < -0.5 ? -1 : 1) * (b.grounded ? 1 : 0.4) * (pace.size > 1.6 ? 0.72 : 1);
  b.spin += (turn - b.spin) * (1 - Math.exp(-TURN_IN * dt));
  if (Math.abs(b.spin) < 1e-4) b.spin = 0;
  b.yaw -= b.spin * dt;
  if (b.yaw > Math.PI) b.yaw -= Math.PI * 2;
  else if (b.yaw < -Math.PI) b.yaw += Math.PI * 2;

  b.vx = f * fx + s * -fz;
  b.vz = f * fz + s * fx;
  b.x += b.vx * dt;
  b.z += b.vz * dt;

  const wall = pushOut(a, b, pace.size, 1.2);
  let bump = 0;
  if (wall) {
    const vn = b.vx * wall.nx + b.vz * wall.nz;
    if (vn < 0) {
      bump = -vn;
      b.vx -= vn * wall.nx * 1.25;
      b.vz -= vn * wall.nz * 1.25;
      // Scraping along a wall costs some speed too.
      if (bump > 3) { b.vx *= 0.94; b.vz *= 0.94; }
    }
  }

  const g = groundAt(a, b.x, b.z, b.y);
  if (b.grounded) {
    const rise = (g - b.y) / dt;
    if (b.y - g > SNAP || (b.vy > 2.2 && rise < b.vy * 0.4)) {
      // The road fell away or flattened out: fly with the speed of the climb.
      b.grounded = false;
      b.vy = Math.max(0, b.vy * 0.95);
    } else {
      b.vy = Math.max(-9, Math.min(12, rise));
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
    if (dx * dx + dz * dz < 4.8 && Math.abs(b.y - p.y) < 1 && b.boost < 0.5 && !pace.hold) {
      b.boost = 0.9;
      b.vx = b.vx * 0.5 - Math.sin(p.yaw) * h.maxSpeed * 0.62;
      b.vz = b.vz * 0.5 - Math.cos(p.yaw) * h.maxSpeed * 0.62;
    }
  }
  return bump;
}
