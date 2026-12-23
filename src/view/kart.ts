import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Look } from '../net/protocol';
import { Geo, shade, type V3 } from './geo';

/** Kart paints. Named so the garage can say them in words. */
export const PAINTS: { name: string; hex: string; trim: string }[] = [
  { name: 'Ignition', hex: '#ff5a1f', trim: '#ffffff' }, { name: 'Ember', hex: '#ee2f3d', trim: '#ffd23e' },
  { name: 'Cobalt', hex: '#1f6bff', trim: '#7df0ff' }, { name: 'Ultraviolet', hex: '#7a3cff', trim: '#ff9ad5' },
  { name: 'Circuit', hex: '#12b76a', trim: '#e9ff70' }, { name: 'Magenta', hex: '#ff2f86', trim: '#8cf5ff' },
  { name: 'Ice', hex: '#8fd8ff', trim: '#1f4fd8' }, { name: 'Volt', hex: '#c8f020', trim: '#26334d' },
  { name: 'Arctic', hex: '#f4f7fc', trim: '#ff5a1f' }, { name: 'Midnight', hex: '#26335c', trim: '#46e6ff' },
  { name: 'Copper', hex: '#c4683a', trim: '#ffe0b8' }, { name: 'Blush', hex: '#ff9dbb', trim: '#6a3cff' },
  { name: 'Carbon', hex: '#2b303b', trim: '#ffb400' }, { name: 'Teal', hex: '#00a99d', trim: '#ffe45c' },
  { name: 'Solar', hex: '#ffb400', trim: '#26334d' }, { name: 'Titanium', hex: '#a9b6c8', trim: '#ff3d5a' },
];
export const BODIES = ['Dart', 'Brute', 'Pod'];
export const HATS = ['None', 'Race helmet', 'Visor', 'Headset', 'Antennas', 'Mohawk', 'Cap', 'Horns', 'Goggles', 'Halo'];
export const DRIVERS = ['You', 'Astronaut', 'Robot', 'Alien', 'Cat', 'Ninja', 'Crash dummy', 'Dino'];
export const WHEELS = ['Street', 'Chrome', 'Off-road', 'Turbine', 'Light ring', 'Disc'];
export const TOPS = ['None', 'Pennant', 'Jets', 'Beacon', 'Radar', 'Speaker', 'Fin'];
export const CHEERS = ['Confetti', 'Sparks', 'Stars', 'Smoke', 'Bubbles', 'Fireworks'];
export const TEAM_NAMES = ['Blue', 'Red'];
export const TEAM_HEX = ['#1f6bff', '#ee2f3d'];
const TEAM_PAINT = [2, 1];

const SKIN = ['#c98a5a', '#a86b43', '#e0a878', '#8d5636'], HAIR = ['#241a24', '#3a2320', '#191426'];
const DARK = '#232b3d', RUBBER = '#1d222e', WHITE = '#f6f9fd', STEEL = '#aab7ca';

function wheelGeo(kind: number): THREE.BufferGeometry {
  const g = new Geo(), flat: V3 = [0, 0, Math.PI / 2];
  const rim = (r: number, c: string, w = 0.4, n = 18) => g.tube(r, r, w, c, [0, 0, 0], flat, n);
  const spokes = (n: number, r: number, w: number, c: string, t = 0.42) => { for (let i = 0; i < n; i++) g.box(t, r * 2, w, c, [0, 0, 0], [(i / n) * Math.PI, 0, 0]); };
  if (kind === 2) { g.tube(0.41, 0.41, 0.44, RUBBER, [0, 0, 0], flat, 14); for (let i = 0; i < 12; i++) { const t = (i / 12) * Math.PI * 2; g.box(0.47, 0.12, 0.13, '#343c4f', [0, Math.cos(t) * 0.4, Math.sin(t) * 0.4], [t, 0, 0]); } rim(0.2, '#ff8a2b', 0.46, 8); rim(0.08, WHITE, 0.49, 8); return g.bake(); }
  // A tyre with rounded shoulders.
  g.tube(0.37, 0.37, 0.26, RUBBER, [0, 0, 0], flat, 22); for (const x of [-1, 1]) g.tube(0.37, 0.31, 0.06, RUBBER, [x * 0.16, 0, 0], [0, 0, x * Math.PI / 2], 22);
  if (kind === 1) { rim(0.26, '#e9eef6'); rim(0.21, '#8793a8', 0.405); spokes(5, 0.23, 0.05, '#f7faff'); rim(0.07, '#f7faff', 0.44); }
  else if (kind === 3) { rim(0.26, DARK); for (let i = 0; i < 9; i++) g.box(0.41, 0.21, 0.035, STEEL, [0, Math.cos((i / 9) * 6.283) * 0.13, Math.sin((i / 9) * 6.283) * 0.13], [(i / 9) * 6.283 + 0.5, 0, 0]); rim(0.08, '#ffb400', 0.44); }
  else if (kind === 4) { rim(0.27, '#46e6ff', 0.39, 24); rim(0.22, DARK, 0.4, 20); spokes(2, 0.21, 0.05, '#46e6ff', 0.41); }
  else if (kind === 5) { rim(0.29, WHITE, 0.4, 24); rim(0.2, STEEL, 0.41, 20); rim(0.09, '#ff5a1f', 0.43, 14); }
  else { rim(0.24, STEEL, 0.4, 16); spokes(3, 0.21, 0.09, WHITE); rim(0.07, DARK, 0.44, 10); }
  return g.bake();
}
const sharedWheels = new Map<number, THREE.BufferGeometry>();
const wheelFor = (k: number) => { let g = sharedWheels.get(k); if (!g) { g = wheelGeo(k); g.userData.shared = true; sharedWheels.set(k, g); } return g; };

/** Kart paint. On good graphics it is glossy and mirrors the sky; on simple graphics it is plain. */
const gloss = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.26, metalness: 0.08, envMapIntensity: 1 });
const plain = new THREE.MeshLambertMaterial({ vertexColors: true });
/** Lights on the kart itself, and what is left after a smash. */
const lit = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
const burnt = new THREE.MeshLambertMaterial({ color: '#5d5a63', emissive: '#1d1410' });
/** Shown for a blink when a kart is hit. */
const struck = new THREE.MeshBasicMaterial({ color: '#ffffff' });
for (const m of [gloss, plain, lit, burnt, struck]) m.userData.shared = true;
let paintMat: THREE.Material = plain;
export function setPaint(high: boolean, sky: THREE.Texture | null) {
  gloss.envMap = sky;
  gloss.needsUpdate = true;
  paintMat = high && sky ? gloss : plain;
}

function topper(kind: number, look: Look, e: Geo): THREE.BufferGeometry | null {
  if (!kind) return null;
  const g = new Geo(), p = PAINTS[look.paint] ?? PAINTS[0], t = p.trim;
  if (kind === 1) { g.tube(0.025, 0.035, 1.5, STEEL, [0, 0.75, 0], undefined, 6).add(new THREE.ConeGeometry(0.3, 0.85, 3).scale(1, 1, 0.12), t, [0, 1.25, 0.44], [Math.PI / 2, 0, Math.PI / 2]); }
  else if (kind === 2) for (const x of [-0.26, 0.26]) { g.tube(0.17, 0.2, 0.9, WHITE, [x, 0.22, 0.05], [Math.PI / 2, 0, 0], 14).add(new THREE.ConeGeometry(0.17, 0.32, 14), t, [x, 0.22, -0.55], [-Math.PI / 2, 0, 0]).tube(0.21, 0.17, 0.14, DARK, [x, 0.22, 0.54], [Math.PI / 2, 0, 0], 14); e.tube(0.13, 0.13, 0.03, '#7de8ff', [x, 0.22, 0.62], [Math.PI / 2, 0, 0], 12); }
  else if (kind === 3) { g.tube(0.24, 0.28, 0.14, DARK, [0, 0.07, 0], undefined, 16).tube(0.2, 0.2, 0.06, WHITE, [0, 0.5, 0], undefined, 16); e.tube(0.18, 0.18, 0.34, '#ffb400', [0, 0.3, 0], undefined, 14); }
  else if (kind === 4) { g.tube(0.05, 0.07, 0.6, STEEL, [0, 0.3, 0], undefined, 8).add(new THREE.SphereGeometry(0.42, 18, 7, 0, Math.PI * 2, 0, 1), WHITE, [0, 0.62, 0.12], [-Math.PI / 2 + 0.5, 0, 0], [1, 1, 1], true); e.ball(0.07, t === '#ffffff' ? p.hex : t, [0, 0.9, -0.26]); }
  else if (kind === 5) { g.soft(0.86, 0.6, 0.34, 0.08, DARK, [0, 0.36, 0.1]); for (const x of [-0.2, 0.2]) { g.tube(0.17, 0.17, 0.05, STEEL, [x, 0.36, 0.28], [Math.PI / 2, 0, 0], 16).tube(0.09, 0.09, 0.07, DARK, [x, 0.36, 0.29], [Math.PI / 2, 0, 0], 12); } e.box(0.8, 0.04, 0.03, '#46e6ff', [0, 0.09, 0.28]); }
  else { g.loft([[-0.5, 0.03, 0, 0.06], [0, 0.06, 0, 0.55], [0.4, 0.05, 0, 0.95], [0.62, 0.02, 0.3, 0.98]], p.hex); e.box(0.03, 0.04, 0.5, t, [0, 0.98, 0.42]); }
  return g.bake();
}

/** The body goes into `g`, its lights into `e`. */
function buildBody(look: Look, team: 0 | 1 | null, g: Geo, e: Geo) {
  const p = PAINTS[team === null ? look.paint : TEAM_PAINT[team]] ?? PAINTS[0], c = p.hex, t = p.trim, deep = shade(c, -0.13);
  const head = '#f2fbff', tail = '#ff2a3c';
  if (look.body === 1) {
    // Brute: a high, armoured buggy with a roll cage.
    g.loft([[-1.42, 0.5, 0.5, 0.78, 4], [-1.1, 0.72, 0.38, 0.95, 4], [-0.35, 0.8, 0.34, 1.02, 4], [0.6, 0.8, 0.34, 1.02, 4], [1.25, 0.7, 0.42, 1.0, 4]], c);
    g.soft(1.0, 0.12, 0.8, 0.05, deep, [0, 1.0, -0.72]).soft(1.72, 0.2, 0.28, 0.08, DARK, [0, 0.52, -1.42]).soft(1.6, 0.2, 0.26, 0.08, DARK, [0, 0.55, 1.3]);
    for (const x of [-1, 1]) {
      g.soft(0.42, 0.13, 0.98, 0.05, deep, [x * 0.86, 0.86, -0.84]).soft(0.42, 0.13, 0.98, 0.05, deep, [x * 0.86, 0.86, 0.84]);
      g.tube(0.055, 0.055, 1.12, t, [x * 0.62, 1.5, -0.24], [-0.32, 0, 0], 8).tube(0.055, 0.055, 1.05, t, [x * 0.62, 1.5, 0.72], undefined, 8).tube(0.055, 0.055, 0.92, t, [x * 0.62, 2.02, 0.26], [Math.PI / 2, 0, 0], 8);
      e.box(0.42, 0.1, 0.05, head, [x * 0.42, 0.76, -1.37]).box(0.34, 0.1, 0.05, tail, [x * 0.44, 0.82, 1.27]);
    }
    for (const z of [-0.18, 0.72]) g.tube(0.055, 0.055, 1.24, t, [0, 2.02, z], [0, 0, Math.PI / 2], 8);
    g.soft(1.0, 0.09, 0.3, 0.04, DARK, [0, 2.13, -0.1]).soft(0.8, 0.9, 0.2, 0.08, DARK, [0, 1.12, 0.62], [-0.1, 0, 0]);
    for (let i = -1; i <= 1; i++) e.box(0.22, 0.07, 0.04, head, [i * 0.3, 2.13, -0.26]);
    g.tube(0.4, 0.4, 0.26, RUBBER, [0, 0.98, 1.44], [Math.PI / 2, 0, 0], 18).tube(0.22, 0.22, 0.28, t, [0, 0.98, 1.44], [Math.PI / 2, 0, 0], 14);
  } else if (look.body === 2) {
    // Pod: one smooth shell that covers the wheels.
    g.loft([[-1.48, 0.3, 0.36, 0.56], [-1.2, 0.74, 0.24, 0.78, 3], [-0.6, 0.96, 0.18, 0.94, 3], [0.2, 1.0, 0.18, 1.0, 3], [0.9, 0.94, 0.2, 1.0, 3], [1.32, 0.68, 0.3, 0.86, 2.8], [1.46, 0.36, 0.42, 0.7]], c);
    g.loft([[-0.9, 0.18, 0.84, 0.92], [-0.55, 0.52, 0.84, 1.1], [0.1, 0.62, 0.84, 1.14], [0.7, 0.56, 0.84, 1.12], [1.0, 0.3, 0.84, 1.0]], DARK);
    g.soft(0.72, 0.62, 0.18, 0.08, DARK, [0, 1.2, 0.62], [-0.16, 0, 0]).loft([[-1.44, 0.1, 0.52, 0.6], [-1.0, 0.2, 0.76, 0.86], [-0.72, 0.16, 0.86, 0.95]], t);
    for (const x of [-1, 1]) for (const z of [-0.84, 0.84]) g.tube(0.47, 0.47, 0.06, deep, [x * 0.97, 0.42, z], [0, 0, Math.PI / 2], 24);
    for (const x of [-1, 1]) e.box(0.44, 0.05, 0.05, head, [x * 0.4, 0.6, -1.34], [0, x * -0.42, 0]).box(0.05, 0.05, 0.9, t, [x * 1.0, 0.68, 0]);
    e.box(1.1, 0.06, 0.05, tail, [0, 0.72, 1.4]);
  } else {
    // Dart: a low, pointed racer with open wheels and a wing.
    g.loft([[-1.62, 0.1, 0.24, 0.34], [-1.2, 0.27, 0.22, 0.5], [-0.62, 0.42, 0.2, 0.7], [0, 0.5, 0.2, 0.74, 3], [0.7, 0.48, 0.22, 0.8, 3], [1.3, 0.3, 0.32, 0.7]], c);
    for (const x of [-1, 1]) {
      g.loft([[-0.4, 0.06, 0.28, 0.5], [-0.12, 0.2, 0.22, 0.6, 3], [0.36, 0.2, 0.22, 0.58, 3], [0.62, 0.08, 0.28, 0.48]], c, [x * 0.68, 0, 0]);
      g.loft([[-0.42, 0.04, 0.3, 0.46], [-0.4, 0.13, 0.27, 0.54, 3]], DARK, [x * 0.68, 0, 0]);
      g.soft(0.08, 0.26, 0.5, 0.03, t, [x * 0.84, 0.34, -1.4]).soft(0.07, 0.42, 0.52, 0.03, t, [x * 0.72, 1.26, 1.2]).soft(0.08, 0.6, 0.16, 0.03, DARK, [x * 0.36, 0.95, 1.18], [-0.2, 0, 0]);
      g.tube(0.11, 0.13, 0.5, STEEL, [x * 0.2, 0.62, 1.4], [Math.PI / 2 - 0.2, 0, 0], 12);
      e.tube(0.085, 0.085, 0.02, '#7de8ff', [x * 0.2, 0.67, 1.66], [Math.PI / 2 - 0.2, 0, 0], 12).box(0.05, 0.05, 0.66, t === '#ffffff' ? '#ffd9c7' : t, [x * 0.885, 0.46, 0.1]);
      e.box(0.2, 0.05, 0.05, head, [x * 0.2, 0.47, -1.24], [0, x * -0.6, 0]);
      for (const z of [-0.84, 0.84]) g.box(0.36, 0.06, 0.07, DARK, [x * 0.5, 0.36, z]);
    }
    g.soft(1.7, 0.06, 0.4, 0.03, c, [0, 0.24, -1.42]).soft(1.5, 0.07, 0.42, 0.03, c, [0, 1.42, 1.2], [0.16, 0, 0]).loft([[-1.3, 0.05, 0.48, 0.52], [-0.9, 0.11, 0.6, 0.66], [-0.52, 0.09, 0.7, 0.76]], t);
    g.soft(0.72, 0.8, 0.2, 0.09, DARK, [0, 0.96, 0.56], [-0.2, 0, 0]);
    e.box(1.1, 0.05, 0.04, tail, [0, 0.52, 1.33]).box(1.36, 0.035, 0.03, tail, [0, 1.4, 1.42]);
  }
}

function headGeometry(slot: number, look: Look, photo: boolean, hatOnly: boolean, e: Geo): THREE.BufferGeometry {
  const g = new Geo(), skin = SKIN[slot % 4], hair = HAIR[slot % 3], p = PAINTS[look.paint] ?? PAINTS[0], t = p.trim, glow = '#46e6ff';
  if (!hatOnly) {
    g.soft(0.92, 0.94, 0.84, 0.36, skin, [0, 0.47, 0]);
    if (!photo) for (const x of [-0.48, 0.48]) g.ball(0.12, skin, [x, 0.45, 0], undefined, 2);
    g.soft(0.98, 0.62, 0.62, 0.28, hair, [0, 0.66, 0.17]).soft(0.96, 0.26, 0.8, 0.12, hair, [0, 0.89, 0]);
  }
  switch (look.hat) {
    // Open at the front, so the face still shows.
    case 1: g.soft(1.12, 1.1, 0.86, 0.38, p.hex, [0, 0.62, 0.22]).soft(1.1, 0.42, 0.98, 0.2, p.hex, [0, 0.97, 0.09]).soft(0.24, 0.62, 1.06, 0.1, t, [0, 0.96, 0.14]).soft(1.04, 0.13, 0.2, 0.05, DARK, [0, 0.82, -0.42]); break;
    case 2: g.soft(1.1, 0.24, 0.96, 0.1, DARK, [0, 0.7, 0.02]); e.soft(0.96, 0.16, 0.1, 0.05, glow, [0, 0.68, -0.48]); break;
    case 3: g.add(new THREE.TorusGeometry(0.56, 0.06, 8, 24, Math.PI), DARK, [0, 0.55, 0.05]); for (const x of [-1, 1]) g.tube(0.23, 0.23, 0.18, p.hex, [x * 0.56, 0.5, 0.05], [0, 0, Math.PI / 2], 18); g.tube(0.025, 0.025, 0.5, DARK, [-0.46, 0.24, -0.28], [Math.PI / 2 - 0.3, 0, 0], 6); e.ball(0.06, glow, [-0.44, 0.16, -0.52]).tube(0.13, 0.13, 0.02, glow, [0.66, 0.5, 0.05], [0, 0, Math.PI / 2], 14); break;
    case 4: for (const x of [-1, 1]) { g.tube(0.03, 0.04, 0.6, DARK, [x * 0.28, 1.24, 0.05], [0, 0, -x * 0.35], 6); e.ball(0.11, t === '#ffffff' ? p.hex : t, [x * 0.39, 1.54, 0.05], undefined, 2); } g.soft(1.0, 0.12, 0.7, 0.05, DARK, [0, 0.98, 0.05]); break;
    case 5: for (let i = 0; i < 7; i++) g.add(new THREE.ConeGeometry(0.12, 0.55, 4).scale(0.6, 1, 1.3), i % 2 ? t : p.hex, [0, 1.08 + Math.sin((i / 6) * Math.PI) * 0.14, -0.36 + i * 0.14], [0.5 - i * 0.2, 0, 0]); break;
    case 6: g.soft(1.02, 0.42, 0.92, 0.2, p.hex, [0, 0.93, 0.03]).soft(0.8, 0.09, 0.5, 0.04, t, [0, 0.8, -0.6], [0.12, 0, 0]).box(0.3, 0.2, 0.03, t, [0, 0.98, -0.44]); break;
    case 7: g.soft(1.0, 0.16, 0.8, 0.07, DARK, [0, 0.94, 0.04]); for (const x of [-1, 1]) g.add(new THREE.ConeGeometry(0.13, 0.46, 10), WHITE, [x * 0.42, 1.18, 0], [0, 0, -x * 0.55]).add(new THREE.ConeGeometry(0.07, 0.3, 10), t, [x * 0.6, 1.4, 0], [0, 0, -x * 0.1]); break;
    case 8: g.soft(1.04, 0.16, 0.92, 0.07, DARK, [0, 0.94, 0.02]); for (const x of [-1, 1]) { g.tube(0.2, 0.22, 0.16, STEEL, [x * 0.22, 0.98, -0.44], [Math.PI / 2, 0, 0], 16); e.tube(0.15, 0.15, 0.02, '#ffb400', [x * 0.22, 0.98, -0.53], [Math.PI / 2, 0, 0], 16); } break;
    case 9: e.ring(0.42, 0.055, '#ffe07a', [0, 1.32, 0.03], undefined, 28); break;
    default: break;
  }
  return g.bake();
}

/** Everyone who isn't you. Each looks forward along -z and fits the same headgear. */
function crewGeometry(who: number, look: Look, e: Geo): THREE.BufferGeometry {
  const g = new Geo(), ink = '#1b2540', glow = '#46e6ff';
  const eyes = (x: number, y: number, z: number, r: number, c = ink) => { for (const k of [-1, 1]) g.ball(r, '#ffffff', [k * x, y, z], [1, 1.15, 0.6], 2).ball(r * 0.55, c, [k * x * 0.94, y, z - r * 0.42], undefined, 2); };
  if (who === 1) {
    g.ball(0.62, WHITE, [0, 0.52, 0.04], undefined, 3).soft(0.94, 0.66, 0.4, 0.2, '#ffb347', [0, 0.54, -0.4]).soft(0.8, 0.2, 0.12, 0.06, '#ffe0ac', [0, 0.7, -0.57]).ring(0.42, 0.09, STEEL, [0, 0.04, 0], undefined, 24);
    for (const x of [-1, 1]) g.tube(0.16, 0.16, 0.14, STEEL, [x * 0.62, 0.5, 0.04], [0, 0, Math.PI / 2], 14);
  } else if (who === 2) {
    g.soft(0.98, 0.84, 0.84, 0.14, '#dfe7f2', [0, 0.5, 0]).soft(0.82, 0.5, 0.1, 0.05, ink, [0, 0.54, -0.41]); for (const x of [-1, 1]) g.tube(0.14, 0.14, 0.14, STEEL, [x * 0.55, 0.5, 0], [0, 0, Math.PI / 2], 14);
    for (const x of [-1, 1]) e.soft(0.2, 0.22, 0.04, 0.02, glow, [x * 0.2, 0.6, -0.47]); e.box(0.34, 0.05, 0.03, glow, [0, 0.38, -0.47]);
  } else if (who === 3) {
    g.loft([[-0.42, 0.3, 0.2, 0.8], [-0.2, 0.5, 0.06, 1.0], [0.15, 0.56, 0.06, 1.12], [0.45, 0.36, 0.3, 1.0]], '#8fe36b').ball(0.05, '#3f8a35', [0.05, 0.36, -0.46]).ball(0.05, '#3f8a35', [-0.05, 0.36, -0.46]).box(0.24, 0.03, 0.03, '#3f8a35', [0, 0.24, -0.42]);
    for (const x of [-1, 1]) g.add(new THREE.SphereGeometry(0.2, 16, 12), ink, [x * 0.24, 0.6, -0.36], [0, 0, x * 0.5], [0.75, 1.15, 0.5], true).ball(0.05, '#ffffff', [x * 0.2, 0.7, -0.45]);
  } else if (who === 4) {
    const f = '#5d6a86';
    g.soft(0.98, 0.84, 0.82, 0.34, f, [0, 0.48, 0]).soft(0.46, 0.28, 0.2, 0.1, WHITE, [0, 0.32, -0.42]).ball(0.06, '#ff8aa0', [0, 0.42, -0.53]);
    for (const x of [-1, 1]) { g.add(new THREE.ConeGeometry(0.22, 0.42, 4), f, [x * 0.32, 1.0, 0.02], [0, 0.78, -x * 0.12]).add(new THREE.ConeGeometry(0.12, 0.26, 4), '#ff8aa0', [x * 0.32, 0.98, -0.09], [0, 0.78, -x * 0.12]); for (const y of [0.3, 0.38]) g.box(0.36, 0.015, 0.015, WHITE, [x * 0.44, y, -0.46], [0, 0, x * 0.12]); }
    eyes(0.23, 0.6, -0.38, 0.13, '#12b76a');
  } else if (who === 5) {
    g.soft(0.96, 0.96, 0.86, 0.38, ink, [0, 0.5, 0]).soft(0.8, 0.24, 0.1, 0.05, SKIN[2], [0, 0.6, -0.41]).soft(1.0, 0.13, 0.9, 0.05, (PAINTS[look.paint] ?? PAINTS[0]).hex, [0, 0.8, 0]).box(0.12, 0.5, 0.04, (PAINTS[look.paint] ?? PAINTS[0]).hex, [0.1, 0.62, 0.5], [0.5, 0, 0.2]).box(0.12, 0.42, 0.04, (PAINTS[look.paint] ?? PAINTS[0]).hex, [-0.08, 0.62, 0.5], [0.6, 0, -0.2]);
    for (const x of [-1, 1]) g.soft(0.2, 0.12, 0.05, 0.04, '#ffffff', [x * 0.2, 0.6, -0.45]).ball(0.05, ink, [x * 0.17, 0.6, -0.48]).box(0.24, 0.05, 0.05, ink, [x * 0.2, 0.7, -0.46], [0, 0, x * 0.3]);
  } else if (who === 6) {
    const y = '#ffcf33';
    g.soft(0.92, 0.96, 0.84, 0.36, y, [0, 0.5, 0]).soft(0.5, 0.05, 0.06, 0.02, ink, [0, 0.3, -0.42]);
    // The quartered target worn at the side of the head.
    for (const x of [-1, 1]) { g.tube(0.2, 0.2, 0.04, ink, [x * 0.46, 0.5, 0], [0, 0, Math.PI / 2], 18); for (const [a, b] of [[0.075, 0.075], [-0.075, -0.075]]) g.box(0.05, 0.14, 0.14, WHITE, [x * 0.462, 0.5 + a, b]); }
    for (const x of [-1, 1]) g.box(0.16, 0.05, 0.04, ink, [x * 0.2, 0.6, -0.42], [0, 0, 0.78]).box(0.16, 0.05, 0.04, ink, [x * 0.2, 0.6, -0.42], [0, 0, -0.78]);
  } else {
    const d = '#22b573';
    g.soft(0.84, 0.8, 0.84, 0.32, d, [0, 0.56, 0.04]).loft([[-0.86, 0.26, 0.14, 0.42, 3], [-0.6, 0.34, 0.1, 0.52, 3], [-0.2, 0.38, 0.1, 0.66, 3]], d).loft([[-0.84, 0.23, 0.06, 0.16, 3], [-0.2, 0.33, 0.04, 0.16, 3]], '#d9f7c4');
    for (let i = -2; i <= 2; i++) g.add(new THREE.ConeGeometry(0.035, 0.09, 4), '#ffffff', [i * 0.09, 0.14, -0.86], [Math.PI, 0, 0]); for (let i = 0; i < 4; i++) g.add(new THREE.ConeGeometry(0.1, 0.24, 4), '#ffb400', [0, 1.02 - i * 0.16, 0.18 + i * 0.12], [0.5 + i * 0.35, 0.78, 0]);
    for (const x of [-1, 1]) g.ball(0.03, ink, [x * 0.1, 0.4, -0.84]); eyes(0.26, 0.76, -0.34, 0.13);
  }
  if (!look.hat) return g.bake();
  const head = g.bake(), h = headGeometry(0, look, true, true, e);
  if (!h.getAttribute('position')) return head;
  const m = mergeGeometries([head, h]);
  head.dispose(); h.dispose();
  return m;
}

/** Drawn face for drivers without a photo. Each seat gets its own eyebrows. */
export function drawFace(slot: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = SKIN[slot % 4];
  g.fillRect(0, 0, 128, 128);
  g.lineCap = 'round';
  for (const s of [-1, 1]) {
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(64 + s * 24, 58, 15, 18, 0, 0, 7); g.fill();
    g.fillStyle = '#1b2540'; g.beginPath(); g.arc(64 + s * 22, 60, 8, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(64 + s * 22 + 3, 56, 2.6, 0, 7); g.fill();
    g.strokeStyle = HAIR[slot % 3]; g.lineWidth = 7; g.beginPath(); g.moveTo(64 + s * 12, 34 + (slot % 3) * 2); g.lineTo(64 + s * 38, 32 - (slot % 2) * 5); g.stroke();
  }
  g.strokeStyle = '#7a3340'; g.lineWidth = 5; g.beginPath();
  g.arc(64, 84, 17, 0.25, Math.PI - 0.25); g.stroke();
  return c;
}

/** A gently curved patch that carries the face, so a flat photo still looks like a head. */
const faceGeo = () => {
  const g = new THREE.PlaneGeometry(0.84, 0.84, 8, 8), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, -(x * x * 0.55 + y * y * 0.35)); }
  g.rotateY(Math.PI);
  return g;
};

/** One saw of the blade ring, lying flat. */
export function bladeGeometry(): THREE.BufferGeometry {
  const g = new Geo();
  g.tube(0.46, 0.46, 0.07, '#dbe4ef', [0, 0, 0], undefined, 24).tube(0.2, 0.2, 0.13, '#ff3d4d', [0, 0, 0], undefined, 16);
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; g.add(new THREE.ConeGeometry(0.16, 0.34, 3).scale(1, 1, 0.24), '#f7faff', [Math.cos(a) * 0.52, 0, Math.sin(a) * 0.52], [Math.PI / 2, 0, -a + 0.4]); }
  return g.bake();
}

/** The titan: an armoured crusher with a glowing core. */
function titanGeometry(e: Geo): THREE.BufferGeometry {
  const g = new Geo(), y = '#ffb400';
  g.loft([[-0.5, 1.0, 0.9, 1.8, 4], [0, 1.2, 0.8, 2.2, 4], [1.6, 1.2, 0.8, 2.3, 4], [2.3, 0.9, 1.0, 2.0, 4]], '#3a4660').soft(1.7, 0.22, 1.5, 0.08, y, [0, 2.34, 1.0]);
  for (const x of [-1, 1]) g.box(0.26, 0.4, 2.5, y, [x * 1.36, 1.15, -0.72]).soft(0.5, 0.9, 1.7, 0.12, y, [x * 1.3, 1.7, 1.0]).tube(0.16, 0.2, 1.1, STEEL, [x * 0.86, 2.7, 1.9], undefined, 12).box(0.12, 1.2, 0.12, WHITE, [x * 0.8, 2.9, 0.1]).box(0.12, 1.2, 0.12, WHITE, [x * 0.8, 2.9, 1.5]);
  g.soft(2.0, 0.18, 2.0, 0.08, WHITE, [0, 3.55, 0.8]);
  for (const x of [-1, 1]) e.box(0.5, 0.14, 0.06, '#fff3cf', [x * 0.6, 1.72, -0.48]).tube(0.13, 0.13, 0.04, '#ff6a1f', [x * 0.86, 3.27, 1.9], undefined, 12);
  e.tube(0.34, 0.34, 0.06, '#ff6a1f', [0, 1.5, 2.3], [Math.PI / 2, 0, 0], 20).box(1.9, 0.06, 0.06, '#ff6a1f', [0, 3.44, -0.2]);
  return g.bake();
}
function drumGeometry(r: number, w: number): THREE.BufferGeometry {
  const g = new Geo();
  g.tube(r, r, w, '#8f9db4', [0, 0, 0], [0, 0, Math.PI / 2], 26).tube(r * 0.55, r * 0.55, w + 0.08, '#ffb400', [0, 0, 0], [0, 0, Math.PI / 2], 16);
  for (let i = 0; i < 9; i++) for (let k = 0; k < 4; k++) { const a = (i / 9) * Math.PI * 2 + k * 0.35; g.add(new THREE.ConeGeometry(0.13, 0.22, 4), '#e6edf6', [(k - 1.5) * w * 0.24, Math.cos(a) * r, Math.sin(a) * r], [a, 0, 0]); }
  return g.bake();
}

let blob: THREE.Texture | null = null;
/** A soft, kart-shaped patch of dark right under the kart. */
function shadowTexture() {
  if (blob) return blob;
  const c = document.createElement('canvas');
  c.width = 96; c.height = 128;
  const g = c.getContext('2d')!;
  // Brightness is what counts here, so the background must be painted black, not left empty.
  g.fillStyle = '#000';
  g.fillRect(0, 0, 96, 128);
  g.filter = 'blur(7px)';
  g.fillStyle = '#fff';
  g.beginPath(); g.roundRect(24, 20, 48, 88, 14); g.fill();
  g.beginPath(); g.roundRect(17, 26, 62, 20, 8); g.fill();
  g.beginPath(); g.roundRect(16, 80, 64, 22, 8); g.fill();
  blob = new THREE.CanvasTexture(c);
  blob.userData.shared = true;
  return blob;
}

export interface Pose {
  x: number; y: number; z: number; yaw: number; vx: number; vz: number; grounded: boolean;
  shield: boolean; overdrive: boolean; boost: boolean; blades: boolean; frozen: boolean; titan: boolean; crowned: boolean;
  /** 0 not drifting on purpose, 3 for long enough to earn a push. */
  drift: number;
  /** Only the shadow shows. */
  ghost: boolean;
  scale: number; groundY: number;
  /** The lie of the ground: nose up, and leaning over to the right. */
  slope: number; bank: number;
}

export class KartModel {
  readonly root = new THREE.Group();
  /** Everything but the shadow. */
  readonly solid = new THREE.Group();
  readonly body = new THREE.Group();
  readonly head = new THREE.Group();
  private kart = new THREE.Group();
  private wheels: THREE.Mesh[] = [];
  private shadow: THREE.Mesh;
  private shield: THREE.Mesh;
  private flame: THREE.Mesh;
  private crown: THREE.Group;
  private ring = new THREE.Group();
  private ice: THREE.Mesh;
  private gear = new THREE.Group();
  private gearIs = '';
  private machine: { root: THREE.Group; drums: THREE.Mesh[] } | null = null;
  private roll = 0;
  private pitch = 0;
  private lean = 0;
  private dive = 0;
  private spin = 0;
  private lastYaw = 0;
  private lastSpeed = 0;
  private lastY = 0;
  private sink = 0;
  private sinkSpeed = 0;
  private flying = false;
  private steer = 0;
  private seat: THREE.Vector3;
  private state: 'ok' | 'hit' | 'wreck' = 'ok';
  private flashFor = 0;

  constructor(readonly slot: number, look: Look, team: 0 | 1 | null, face: CanvasImageSource | null) {
    this.root.add(this.solid);
    this.solid.add(this.body, this.kart);
    const g = new Geo(), e = new Geo();
    buildBody(look, team, g, e);
    // The driver: a race suit with piping, gloves and a square wheel.
    const suit = team === null ? (look.body === 0 ? '#eef2f8' : DARK) : TEAM_HEX[team], pipe = (PAINTS[look.paint] ?? PAINTS[0]).hex;
    g.soft(0.64, 0.6, 0.42, 0.18, suit, [0, 0.9, 0.26]).soft(0.12, 0.5, 0.44, 0.05, pipe, [0, 0.9, 0.255]);
    for (const x of [-1, 1]) g.soft(0.17, 0.17, 0.62, 0.08, suit, [x * 0.35, 1.0, -0.02], [0.25, x * 0.32, 0] as V3).ball(0.115, pipe, [x * 0.22, 1.05, -0.36], undefined, 2);
    g.soft(0.5, 0.26, 0.06, 0.03, DARK, [0, 1.03, -0.42], [-0.5, 0, 0]);
    const paint = (geo: THREE.BufferGeometry) => { const m = new THREE.Mesh(geo, paintMat); m.castShadow = true; return m; };
    const shine = (geo: THREE.BufferGeometry) => { const m = new THREE.Mesh(geo, lit); m.userData.light = true; return m; };
    this.body.add(paint(g.bake()), shine(e.bake()));

    this.seat = new THREE.Vector3(0, look.body === 1 ? 1.2 : 1.16, 0.2);
    this.head.position.copy(this.seat);
    const he = new Geo();
    if (look.who) this.head.add(paint(crewGeometry(look.who, look, he)));
    else {
      this.head.add(paint(headGeometry(slot, look, !!face, false, he)));
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const x = c.getContext('2d')!;
      x.beginPath(); x.roundRect(2, 2, 124, 124, 46); x.clip();
      x.drawImage(face ?? drawFace(slot), 0, 0, 128, 128);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      const fm = new THREE.Mesh(faceGeo(), new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.5 }));
      fm.position.set(0, 0.47, -0.435);
      fm.userData.light = true;
      this.head.add(fm);
    }
    const hl = he.bake();
    if (hl.getAttribute('position')) this.head.add(shine(hl));
    if (look.body === 1) this.head.scale.setScalar(0.84);
    this.body.add(this.head);

    const te = new Geo(), top = topper(look.top, look, te);
    if (top) {
      const m = paint(top), l = te.bake();
      if (l.getAttribute('position')) m.add(shine(l));
      m.position.set(look.top === 1 ? 0.5 : 0, [1.44, 2.18, 1.1][look.body], [1.16, 0.4, 1.02][look.body]);
      this.body.add(m);
    }
    this.gear.position.set(look.body === 1 ? 0 : -0.66, [1.62, 2.55, 1.5][look.body], [0.9, 0.4, 0.75][look.body]);
    this.body.add(this.gear);

    const wheel = wheelFor(look.wheel), wide = look.body === 2 ? 0.84 : 0.78;
    for (const s of [[-wide, 0.37, -0.84], [wide, 0.37, -0.84], [-wide - 0.02, 0.37, 0.84], [wide + 0.02, 0.37, 0.84]] as V3[]) { const w = paint(wheel); w.position.set(...s); w.rotation.order = 'YXZ'; if (look.body === 1) w.scale.set(1.15, 1.12, 1.12); this.wheels.push(w); this.kart.add(w); }

    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 3.7).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#0f1a38', alphaMap: shadowTexture(), transparent: true, opacity: 0.45, depthWrite: false }));
    this.shield = new THREE.Mesh(new THREE.IcosahedronGeometry(1.8, 3), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { c: { value: new THREE.Color('#7deaff') }, a: { value: 1 } },
      // Clear in the middle, bright at the rim, like a bubble.
      vertexShader: 'varying float f; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); f = 1. - abs(dot(normalize(normalMatrix * normal), normalize(-p.xyz))); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform vec3 c; uniform float a; varying float f; void main(){ gl_FragColor = vec4(c, a * (.08 + .8 * f * f * f));\n#include <colorspace_fragment>\n}',
    }));
    this.shield.position.y = 0.9;
    this.flame = new THREE.Mesh(mergeGeometries([-0.24, 0.24].map((x) => new THREE.ConeGeometry(0.2, 1.7, 12).rotateX(Math.PI / 2).translate(x, 0.66, 2.3)))!, new THREE.MeshBasicMaterial({ color: '#6fe6ff', transparent: true, opacity: 0.85, toneMapped: false }));
    this.ice = new THREE.Mesh(new THREE.IcosahedronGeometry(1.75, 1).scale(0.95, 0.9, 1.15), new THREE.MeshLambertMaterial({ color: '#c9f3ff', emissive: '#3d9fd0', emissiveIntensity: 0.35, transparent: true, opacity: 0.6, flatShading: true, depthWrite: false }));
    this.ice.position.y = 1.1;
    this.crown = KartModel.crownMesh();
    this.crown.scale.setScalar(0.62);
    this.crown.position.y = look.hat ? 1.75 : 1.5;
    this.head.add(this.crown);
    this.crown.visible = this.shield.visible = this.flame.visible = this.ice.visible = this.ring.visible = false;
    this.root.add(this.shadow, this.shield, this.flame, this.ice, this.ring);
  }

  /** The power core that Hold the core is about. */
  static crownMesh(): THREE.Group {
    const o = new THREE.Group(), g = new Geo();
    for (const [a, b] of [[0, 0], [Math.PI / 2, 0], [Math.PI / 2, Math.PI / 2]] as const) g.add(new THREE.TorusGeometry(0.62, 0.07, 6, 28), '#f7faff', [0, 0, 0], [a, b, 0]);
    const c = new Geo();
    c.ball(0.4, '#ffd23e', [0, 0, 0], undefined, 3);
    const frame = new THREE.Mesh(g.bake(), paintMat), core = new THREE.Mesh(c.bake(), lit);
    core.userData.light = true;
    o.add(frame, core);
    return o;
  }

  /** Shows the weapon this kart is carrying, so others can see what is coming. */
  carry(id: string, make: () => THREE.Object3D | null) {
    if (id === this.gearIs) return;
    this.gearIs = id;
    this.gear.clear();
    const m = id ? make() : null;
    if (m) this.gear.add(m);
  }

  /** Turns white for a blink. */
  flash() { if (this.state !== 'wreck') { this.flashFor = 0.09; this.wear('hit'); } }

  /** Swaps every painted part between its own paint, white and burnt black. */
  private wear(s: 'ok' | 'hit' | 'wreck') {
    if (s === this.state) return;
    this.state = s;
    for (const part of [this.body, this.kart]) part.traverse((n) => {
      const m = n as THREE.Mesh;
      if (!m.isMesh) return;
      if (m.userData.light) { m.visible = s !== 'wreck'; return; }
      m.userData.own ??= m.material;
      m.material = s === 'ok' ? (m.userData.own as THREE.Material) : s === 'hit' ? struck : burnt;
    });
  }

  private become(titan: boolean) {
    this.kart.visible = !titan;
    for (const c of this.body.children) if (c !== this.head) c.visible = !titan;
    if (titan && !this.machine) {
      const root = new THREE.Group(), front = new THREE.Mesh(drumGeometry(1.1, 2.4), paintMat), rear = new THREE.Mesh(drumGeometry(0.75, 2.1), paintMat), e = new Geo(), hull = new THREE.Mesh(titanGeometry(e), paintMat), l = new THREE.Mesh(e.bake(), lit);
      l.userData.light = true;
      front.position.set(0, 1.1, -1.55); rear.position.set(0, 0.75, 1.35);
      root.add(hull, l, front, rear);
      for (const m of [hull, front, rear]) m.castShadow = true;
      this.machine = { root, drums: [front, rear] };
      this.body.add(root);
    }
    if (this.machine) this.machine.root.visible = titan;
    if (titan) this.head.position.set(0, 2.35, 0.7); else this.head.position.copy(this.seat);
  }

  /** One small piece in each material a kart only wears for a moment. */
  static wornOut() { const g = new THREE.Group(), box = new THREE.BoxGeometry(0.1, 0.1, 0.1); for (const m of [struck, burnt]) { const o = new THREE.Mesh(box, m); o.castShadow = o.receiveShadow = true; g.add(o); } return g; }

  /** A burnt-out kart, wherever the crash has thrown it. */
  wreck(o: { x: number; y: number; z: number; yaw: number; rx: number; rz: number; groundY: number; scale: number }) {
    if (this.machine?.root.visible) this.become(false);
    this.wear('wreck');
    this.root.position.set(o.x, o.y, o.z);
    this.root.rotation.set(0, o.yaw, 0, 'YXZ');
    this.root.scale.setScalar(o.scale);
    this.solid.visible = true;
    // Tumbles about its middle, not its wheels.
    this.solid.rotation.set(o.rx, 0, o.rz);
    this.solid.position.set(0, 0.7, 0).sub(new THREE.Vector3(0, 0.7, 0).applyEuler(this.solid.rotation));
    this.shield.visible = this.flame.visible = this.ice.visible = this.ring.visible = this.crown.visible = false;
    this.gear.visible = false;
    this.shadow.position.set(0, (o.groundY - o.y) / o.scale + 0.05, 0);
    this.shadow.visible = o.groundY > -1e6;
    this.lastYaw = o.yaw;
  }

  pose(o: Pose, t: number, dt: number) {
    if (this.state === 'wreck') { this.wear('ok'); this.solid.rotation.set(0, 0, 0); this.solid.position.set(0, 0, 0); this.gear.visible = true; this.sink = this.sinkSpeed = 0; this.lastY = o.y; }
    if (this.state === 'hit' && (this.flashFor -= dt) <= 0) this.wear('ok');
    const speed = -(o.vx * Math.sin(o.yaw) + o.vz * Math.cos(o.yaw));
    let turn = o.yaw - this.lastYaw;
    if (turn > Math.PI) turn -= Math.PI * 2; else if (turn < -Math.PI) turn += Math.PI * 2;
    this.lastYaw = o.yaw;
    const rate = dt > 0 ? Math.max(-3.4, Math.min(3.4, turn / dt)) : 0, k = 1 - Math.exp(-dt * 12);
    this.steer += (rate * 0.18 - this.steer) * k;
    // Weight: the body leans out of a turn, dips under braking and sits back when pulling away.
    this.roll += (rate * speed * 0.0068 - this.roll) * k;
    const push = dt > 0 ? Math.max(-34, Math.min(34, (speed - this.lastSpeed) / dt)) : 0;
    this.lastSpeed = speed;
    this.dive += (push * 0.0046 - this.dive) * (1 - Math.exp(-dt * 8));
    this.pitch += ((o.grounded ? o.slope : 0.1) - this.pitch) * k;
    this.lean += ((o.grounded ? o.bank : 0) - this.lean) * k;
    // Springs: a landing pushes the body down, and it bobs back up.
    if (o.grounded && this.flying) this.sinkSpeed -= Math.min(4, Math.max(0, (this.lastY - o.y) / Math.max(dt, 0.008)) * 0.38);
    this.flying = !o.grounded;
    this.lastY = o.y;
    const h = Math.min(dt, 0.04);
    this.sinkSpeed += (-this.sink * 230 - this.sinkSpeed * 13) * h;
    this.sink = Math.max(-0.2, Math.min(0.18, this.sink + this.sinkSpeed * h));
    this.spin += (speed * dt) / 0.37;
    this.root.position.set(o.x, o.y, o.z);
    this.root.rotation.set(this.pitch, o.yaw, this.lean, 'YXZ');
    this.root.scale.setScalar(o.scale);
    this.solid.visible = !o.ghost;
    if (o.titan !== !!this.machine?.root.visible) this.become(o.titan);
    this.body.rotation.z = -this.roll;
    this.body.rotation.x = this.dive;
    this.body.position.y = this.sink + (o.grounded ? Math.sin(t * 34 + this.slot) * 0.007 * Math.min(1, Math.abs(speed) / 8) : 0.05);
    this.head.rotation.set(-this.dive * 1.4, this.steer * 0.9, this.roll * 1.4);
    this.wheels.forEach((w, i) => w.rotation.set(-this.spin, i < 2 ? this.steer * 1.25 : 0, 0));
    this.machine?.drums.forEach((d, i) => { d.rotation.x = -this.spin * (i ? 0.48 : 0.33); });
    this.gear.rotation.y = Math.sin(t * 1.7) * 0.12;
    this.shadow.position.set(0, (o.groundY - o.y) / o.scale + 0.05, 0);
    this.shadow.visible = o.groundY > -1e6;
    this.shadow.rotation.x = this.pitch * (o.grounded ? 0 : -1);
    const fall = Math.max(0, o.y - o.groundY), wide = o.titan ? 1.7 : 1;
    this.shadow.scale.set(wide * (1 + fall * 0.05), 1, wide * (1 + fall * 0.05));
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = 0.6 * Math.max(0.25, 1 - fall * 0.12) * (o.ghost ? 1.3 : 1);
    this.shield.visible = (o.shield || o.overdrive) && !o.ghost;
    if (this.shield.visible) {
      const m = (this.shield.material as THREE.ShaderMaterial).uniforms;
      if (o.overdrive) (m.c.value as THREE.Color).setHSL(0.09 + Math.sin(t * 9) * 0.04, 1, 0.58); else (m.c.value as THREE.Color).set('#7deaff');
      m.a.value = o.overdrive ? 1.5 : 0.8 + 0.25 * Math.sin(t * 12);
      this.shield.scale.setScalar((o.titan ? 1.8 : 1) * (1 + Math.sin(t * 9) * 0.02));
    }
    this.flame.visible = (o.boost || o.overdrive) && !o.ghost && !o.titan;
    this.flame.scale.set(1, 1, 0.85 + Math.sin(t * 70) * 0.16);
    this.ice.visible = o.frozen;
    this.crown.visible = o.crowned;
    this.crown.rotation.y = t * 1.5;
    this.ring.visible = o.blades;
    if (o.blades && !this.ring.children.length) for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(blade(), paintMat), a = (i / 5) * Math.PI * 2; m.castShadow = true; m.position.set(Math.cos(a) * 1.95, 0.7, Math.sin(a) * 1.95); m.scale.setScalar(1.25); this.ring.add(m); }
    if (o.blades) { this.ring.rotation.y = t * 6; for (const m of this.ring.children) m.rotation.y = -t * 22; }
  }

  dispose() {
    this.root.traverse((n) => {
      const m = n as THREE.Mesh;
      if (m.geometry && !m.geometry.userData.shared) m.geometry.dispose();
      const mat = m.material as THREE.MeshBasicMaterial | undefined;
      if (mat && !mat.userData.shared) { mat.map?.dispose(); mat.dispose(); }
    });
    this.root.removeFromParent();
  }
}

let sharedBlade: THREE.BufferGeometry | null = null;
const blade = () => { sharedBlade ??= bladeGeometry(); sharedBlade.userData.shared = true; return sharedBlade; };
