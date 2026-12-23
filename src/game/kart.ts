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
    accel: has('speed') ? 26 : 20,
    grip: has('slippy') ? 1.6 : 9.5,
    gravity: has('lowgrav') ? 9 : 24,
    radius: has('tiny') ? 0.65 : has('big') ? 1.45 : 1,
  };
}

const REVERSE = 7;
const BRAKE = 32;
/** How quickly a kart slows with nothing pressed. */
const COAST = 6;
/** Radians a second at full lock. A full circle at speed takes about two and a half seconds. */
const TURN = 2.7;
/** How quickly the turn builds up and lets go. */
const TURN_IN = 14;
/** The drift key: turns this much tighter, and lets the back wheels go. */
const DRIFT_TURN = 1.12;
const DRIFT_GRIP = 0.27;
const DRIFT_KEEP = 0.75;
/** Slide this long with the drift key and letting go gives a push. */
export const DRIFT_CHARGE = 0.8;
/** Drops smaller than this per tick keep the wheels on the ground. */
const SNAP = 0.22;
/** Half the length and width of a speed pad. */
export const PAD = { long: 2.7, wide: 2 };

export const usualPace = (h: Handling): Pace => ({ speed: 1, size: h.radius, hold: false });
const wrap = (a: number) => (a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a);

/** Throws a kart: sideways, up into the air and spinning. */
export function shove(b: KartBody, vx: number, vz: number, up: number, spin = 0) {
  b.vx += vx; b.vz += vz; b.spin += spin;
  if (up > 0.5) { b.vy = Math.max(b.vy, up); b.grounded = false; }
}

/** Moves a kart by one tick. Returns how hard it hit a wall, in metres a second. */
export function stepKart(b: KartBody, input: Input, a: Arena, h: Handling, pace: Pace, dt: number): number {
  const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw);
  let f = b.vx * fx + b.vz * fz;
  let s = b.vx * -fz + b.vz * fx;
  const steer = pace.hold ? 0 : Math.max(-1, Math.min(1, input.steer));
  const gas = pace.hold ? 0 : Math.max(-1, Math.min(1, input.throttle));

  const normal = h.maxSpeed * pace.speed;
  let top = normal, accel = h.accel * Math.max(0.7, pace.speed);
  if (b.boost > 0) {
    // Extra speed is only there for the taking: braking, backing up or being frozen ends it.
    b.boost = gas < 0 || pace.hold ? 0 : Math.max(0, b.boost - dt);
    if (b.boost > 0) { top = normal * 1.35; accel *= 1.7; }
  }

  const drifting = !!input.drift && b.grounded && gas > 0 && Math.abs(steer) > 0.25 && f > 6;
  if (b.grounded) {
    const want = gas >= 0 ? gas * top : gas * REVERSE;
    const opposing = want * f < 0 || (gas !== 0 && Math.abs(want) < Math.abs(f));
    // The engine pulls hard from a standstill and tails off near top speed.
    const rate = gas === 0 ? (pace.hold ? 9 : COAST) : opposing ? (want * f > 0 ? COAST * 1.6 : BRAKE) : accel * (1 - 0.6 * Math.min(1, Math.abs(f) / top));
    f += Math.max(-rate * dt, Math.min(rate * dt, want - f));
    // Hills: a little slower going up, a little faster coming down.
    const v = Math.abs(f);
    if (v > 1.5) f -= Math.sign(f) * h.gravity * 0.42 * Math.max(-0.5, Math.min(0.5, b.vy / v)) * dt;
    // Small turns grip. Holding a hard turn at speed loosens the back wheels, which is what makes a slide.
    const k = Math.min(1, Math.abs(b.spin) / TURN) * Math.min(1, v / normal);
    const keep = Math.exp(-h.grip * (drifting ? DRIFT_GRIP : 1 - 0.71 * k * k) * dt), was = Math.abs(s);
    s *= keep;
    // Tyres turn part of what a slide loses into going forward, so corners don't kill your speed.
    if (gas > 0 && f > 0 && f < top) f = Math.min(top, f + (was - Math.abs(s)) * (drifting ? DRIFT_KEEP : 0.3));
    // But going sideways is never a way to go faster.
    const over = Math.hypot(f, s) - top;
    if (over > 0 && f > 0) f -= Math.min(over, 45 * dt);
  }
  if (drifting && Math.abs(s) > 1.5) b.drift = Math.min(2, b.drift + dt);
  else if (b.drift > 0) {
    if (!input.drift && b.drift >= DRIFT_CHARGE && b.grounded && gas > 0) { b.boost = Math.max(b.boost, 0.6); f += 3; b.drift = 0; }
    else b.drift = input.drift ? Math.max(0, b.drift - dt * 2) : 0;
  }
  const roll = Math.min(1, Math.abs(f) / 4) * (1 - 0.1 * Math.min(1, Math.abs(f) / normal));
  const turn = steer * TURN * (drifting ? DRIFT_TURN : 1) * roll * (f < -0.5 ? -1 : 1) * (b.grounded ? 1 : 0.45) * (pace.size > 1.6 ? 0.72 : 1);
  b.spin += (turn - b.spin) * (1 - Math.exp(-(b.grounded ? TURN_IN : 4) * dt));
  if (Math.abs(b.spin) < 1e-4) b.spin = 0;
  b.yaw = wrap(b.yaw - b.spin * dt);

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
      const v = Math.hypot(b.vx, b.vz), head = bump / Math.max(0.01, v);
      // A straight hit bounces back. A glancing one slides along and brings the nose round with it.
      const bounce = 1 + (head > 0.8 && bump > 2.5 ? 0.38 : 0);
      b.vx -= vn * wall.nx * bounce;
      b.vz -= vn * wall.nz * bounce;
      if (head <= 0.92 && v > 1.5) {
        let tx = -wall.nz, tz = wall.nx;
        if (b.vx * tx + b.vz * tz < 0) { tx = -tx; tz = -tz; }
        if (f < 0) { tx = -tx; tz = -tz; }
        const off = wrap(Math.atan2(-tx, -tz) - b.yaw);
        if (Math.abs(off) < 1.45) { b.yaw = wrap(b.yaw + off * (1 - Math.exp(-11 * dt))); b.spin *= 0.8; }
      }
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
    if (dx * dx + dz * dz > 12 || Math.abs(b.y - p.y) > 1 || pace.hold) continue;
    const px = -Math.sin(p.yaw), pz = -Math.cos(p.yaw);
    if (Math.abs(dx * px + dz * pz) > PAD.long || Math.abs(dx * pz - dz * px) > PAD.wide) continue;
    if (p.lift) {
      if (b.grounded) { b.vy = p.lift * Math.sqrt(h.gravity / 24); b.grounded = false; }
      continue;
    }
    // Helps you the way you are already going, and only along its arrows. From the other side it does nothing.
    const hx = -Math.sin(b.yaw), hz = -Math.cos(b.yaw), go = b.vx * hx + b.vz * hz;
    if (gas < 0 || go < 1 || hx * px + hz * pz < 0.35 || b.boost > 0.6) continue;
    b.boost = 0.9;
    const add = Math.max(0, normal * 1.3 - go) * 0.7;
    b.vx += hx * add; b.vz += hz * add;
  }
  return bump;
}
