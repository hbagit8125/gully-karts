import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Look } from '../net/protocol';
import { Geo, shade, type V3 } from './geo';

/** Kart paints. Named so the garage can say them in words. */
export const PAINTS: { name: string; hex: string; trim: string }[] = [
  { name: 'Marigold', hex: '#ffb01f', trim: '#e4405f' }, { name: 'Chilli', hex: '#e63b4e', trim: '#ffd25e' },
  { name: 'Peacock', hex: '#0f9fa8', trim: '#ffb01f' }, { name: 'Jamun', hex: '#7b3fc4', trim: '#ff9db5' },
  { name: 'Mango leaf', hex: '#3aa655', trim: '#ffe08a' }, { name: 'Rani pink', hex: '#ec3f93', trim: '#46d3c6' },
  { name: 'Monsoon', hex: '#2f6fd6', trim: '#ffd25e' }, { name: 'Tender grenade', hex: '#b9d94c', trim: '#7a4a28' },
  { name: 'Limewash', hex: '#f6ecf5', trim: '#e63b4e' }, { name: 'Night', hex: '#46305a', trim: '#46d3c6' },
  { name: 'Brick', hex: '#b5482e', trim: '#ffe08a' }, { name: 'Lotus', hex: '#ff9db5', trim: '#7b3fc4' },
  { name: 'Auto black', hex: '#2e2638', trim: '#ffc52e' }, { name: 'Parrot', hex: '#12a86b', trim: '#e63b4e' },
  { name: 'Turmeric', hex: '#e2a400', trim: '#5a2a4e' }, { name: 'Sky', hex: '#5fb9e8', trim: '#f6ecf5' },
];
export const BODIES = ['Racer', 'Auto', 'Jeep'];
export const HATS = ['None', 'Cap', 'Traffic cone', 'Helmet', 'Coconut', 'Towel', 'Party hat', 'Turban', 'Cooking pot', 'Flowers'];
export const DRIVERS = ['You', 'Tiger', 'Elephant', 'Crow', 'Goat', 'Robot', 'Frog', 'Monkey'];
export const WHEELS = ['Plain', 'Chrome', 'Off-road', 'Gold spokes', 'Flower', 'Neon'];
export const TOPS = ['None', 'Pennant', 'Pinwheel', 'Kite', 'Loudspeaker', 'Bananas', 'Umbrella'];
export const CHEERS = ['Confetti', 'Crackers', 'Flower shower', 'Colour powder', 'Bubbles', 'Fireworks'];
export const TEAM_NAMES = ['Peacocks', 'Chillies'];
export const TEAM_HEX = ['#0f9fa8', '#e63b4e'];
const TEAM_PAINT = [2, 1];

const SKIN = ['#c98a5a', '#a86b43', '#e0a878', '#8d5636'], HAIR = ['#2b1a2b', '#3a2320', '#1f1426'];

function wheelGeo(kind: number): THREE.BufferGeometry {
  const g = new Geo(), flat: V3 = [0, 0, Math.PI / 2], tyre = '#33203c';
  const rim = (r: number, c: string, n = 10) => g.tube(r, r, 0.37, c, [0, 0, 0], flat, n);
  const spokes = (n: number, r: number, w: number, c: string) => { for (let i = 0; i < n; i++) g.box(0.39, r * 2, w, c, [0, 0, 0], [(i / n) * Math.PI, 0, 0]); };
  if (kind === 2) { g.tube(0.4, 0.4, 0.42, tyre, [0, 0, 0], flat, 12); for (let i = 0; i < 12; i++) { const t = (i / 12) * Math.PI * 2; g.box(0.44, 0.13, 0.13, '#4a3358', [0, Math.cos(t) * 0.39, Math.sin(t) * 0.39], [t, 0, 0]); } rim(0.17, '#f06a2a', 6); g.box(0.45, 0.1, 0.1, '#ffe0c2', [0, 0, 0]); return g.bake(); }
  g.tube(0.36, 0.36, 0.34, tyre, [0, 0, 0], flat, 16);
  if (kind === 1) { rim(0.24, '#f4f6fb', 16); rim(0.1, '#9aa3b5'); spokes(3, 0.2, 0.05, '#c3cad8'); }
  else if (kind === 3) { rim(0.25, '#5a2a4e', 14); spokes(4, 0.24, 0.05, '#ffc52e'); g.tube(0.07, 0.07, 0.41, '#ffc52e', [0, 0, 0], flat, 8); }
  else if (kind === 4) { rim(0.25, '#fff3e4', 14); for (let i = 0; i < 6; i++) { const t = (i / 6) * Math.PI * 2; g.tube(0.08, 0.08, 0.39, i % 2 ? '#ec3f93' : '#ff7a3d', [0, Math.cos(t) * 0.14, Math.sin(t) * 0.14], flat, 8); } g.tube(0.07, 0.07, 0.41, '#ffc52e', [0, 0, 0], flat, 8); }
  else if (kind === 5) { rim(0.27, '#46d3c6', 18); rim(0.2, tyre, 14); g.tube(0.19, 0.19, 0.38, '#2a1a3a', [0, 0, 0], flat, 14); spokes(2, 0.18, 0.05, '#ff5fb0'); }
  else { rim(0.19, '#e9dfe8', 8); spokes(2, 0.15, 0.08, '#b9a7ba'); }
  return g.bake();
}
const sharedWheels = new Map<number, THREE.BufferGeometry>();
const wheelFor = (k: number) => { let g = sharedWheels.get(k); if (!g) { g = wheelGeo(k); g.userData.shared = true; sharedWheels.set(k, g); } return g; };

/** Kart paint. On good graphics it is glossy and mirrors the sky a little; on simple graphics it is plain. */
const gloss = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.05, envMapIntensity: 0.55 });
const plain = new THREE.MeshLambertMaterial({ vertexColors: true });
gloss.userData.shared = plain.userData.shared = true;
let paintMat: THREE.Material = plain;
export function setPaint(high: boolean, sky: THREE.Texture | null) {
  gloss.envMap = sky;
  gloss.needsUpdate = true;
  paintMat = high && sky ? gloss : plain;
}

function topper(kind: number, look: Look): THREE.BufferGeometry | null {
  if (!kind) return null;
  const g = new Geo(), p = PAINTS[look.paint] ?? PAINTS[0], pole = () => g.tube(0.03, 0.03, 1.5, '#d9cede', [0, 0.75, 0], undefined, 6);
  if (kind === 1) { pole(); g.add(new THREE.ConeGeometry(0.3, 0.85, 3).scale(1, 1, 0.12), p.trim, [0, 1.25, 0.44], [Math.PI / 2, 0, Math.PI / 2]); }
  else if (kind === 2) { pole(); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.add(new THREE.ConeGeometry(0.15, 0.46, 3).scale(1, 1, 0.25), ['#e63b4e', '#ffc52e', '#46d3c6'][i % 3], [Math.sin(a) * 0.24, 1.5 + Math.cos(a) * 0.24, 0.08], [0, 0, -a + Math.PI + 0.5]); } g.ball(0.08, '#fff3e4', [0, 1.5, 0.12]); }
  else if (kind === 3) { pole(); g.box(0.62, 0.62, 0.04, p.trim, [0, 1.75, 0.1], [0.3, 0, Math.PI / 4]).box(0.04, 0.9, 0.05, '#fff3e4', [0, 1.75, 0.07], [0.3, 0, 0]); for (let i = 0; i < 4; i++) g.box(0.16, 0.08, 0.04, i % 2 ? '#e63b4e' : '#ffc52e', [Math.sin(i) * 0.06, 1.2 - i * 0.15, 0.24], [0, 0, i % 2 ? 0.5 : -0.5]); }
  else if (kind === 4) { g.tube(0.05, 0.05, 0.6, '#5a2a4e', [0, 0.3, 0], undefined, 6); for (const t of [0, Math.PI]) g.group([0, 0.72, 0], [0, t, 0], 1, () => { g.tube(0.34, 0.09, 0.5, '#d9dfe8', [0, 0, 0.3], [Math.PI / 2, 0, 0], 14).tube(0.3, 0.3, 0.03, '#5a2a4e', [0, 0, 0.55], [Math.PI / 2, 0, 0], 14); }); }
  else if (kind === 5) { g.tube(0.05, 0.05, 0.9, '#7a5a34', [0, 0.45, 0], undefined, 6); for (let r = 0; r < 3; r++) for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2 + r * 0.4; g.tube(0.045, 0.06, 0.3, i % 3 ? '#ffd23e' : '#e8b820', [Math.cos(a) * 0.17, 0.4 + r * 0.22, Math.sin(a) * 0.17], [Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5], 6); } }
  else { pole(); g.add(new THREE.ConeGeometry(0.75, 0.42, 10), p.hex, [0, 1.6, 0]).tube(0.75, 0.75, 0.08, p.trim, [0, 1.38, 0], undefined, 10).ball(0.06, p.trim, [0, 1.85, 0]); }
  return g.bake();
}

function bodyGeometry(look: Look, team: 0 | 1 | null): THREE.BufferGeometry {
  const p = PAINTS[team === null ? look.paint : TEAM_PAINT[team]] ?? PAINTS[0], c = p.hex, t = p.trim, dark = '#3a2446', steel = '#cdbfce', deep = shade(c, -0.12);
  const g = new Geo();
  g.box(1.15, 0.14, 2.3, dark, [0, 0.3, 0]);
  if (look.body === 1) {
    // Three-wheeler cab: round nose, windscreen, canvas roof on posts.
    g.soft(1.5, 0.6, 1.3, 0.2, c, [0, 0.62, 0.42]).soft(1.1, 0.75, 0.85, 0.3, c, [0, 0.62, -0.72]).soft(0.7, 0.35, 0.5, 0.15, t, [0, 0.42, -1.12]);
    g.box(1.3, 0.09, 0.1, t, [0, 1.02, -0.72]);
    for (const x of [-0.64, 0.64]) g.box(0.09, 1.05, 0.09, t, [x, 1.5, -0.5], [-0.22, 0, 0]).box(0.09, 1.15, 0.09, t, [x, 1.5, 0.92]);
    g.soft(1.56, 0.2, 1.85, 0.1, c, [0, 2.06, 0.2]).soft(1.6, 0.1, 1.9, 0.05, t, [0, 1.96, 0.2]).box(1.4, 0.34, 0.12, deep, [0, 0.95, 1.02]);
    g.ball(0.15, '#fff3c4', [0, 0.78, -1.17], undefined, 2).box(0.34, 0.12, 0.06, '#ff5f7e', [-0.5, 0.66, 1.08]).box(0.34, 0.12, 0.06, '#ff5f7e', [0.5, 0.66, 1.08]);
  } else if (look.body === 2) {
    g.soft(1.5, 0.55, 2.35, 0.08, c, [0, 0.62, 0]).soft(1.36, 0.22, 0.95, 0.06, deep, [0, 0.95, -0.72]).box(1.1, 0.42, 0.08, dark, [0, 0.64, -1.18]);
    for (let i = -2; i <= 2; i++) g.box(0.08, 0.34, 0.1, steel, [i * 0.18, 0.64, -1.2]);
    for (const x of [-0.58, 0.58]) g.tube(0.14, 0.14, 0.1, '#fff3c4', [x, 0.7, -1.2], [Math.PI / 2, 0, 0], 10).soft(0.34, 0.16, 0.95, 0.06, dark, [x * 1.42, 0.82, -0.72]).soft(0.34, 0.16, 0.95, 0.06, dark, [x * 1.42, 0.82, 0.72]);
    g.box(1.42, 0.08, 0.08, t, [0, 1.02, -0.34]).box(1.42, 0.07, 0.07, t, [0, 1.4, -0.24]).box(0.07, 0.4, 0.07, t, [-0.68, 1.21, -0.29]).box(0.07, 0.4, 0.07, t, [0.68, 1.21, -0.29]);
    for (const x of [-0.62, 0.62]) g.box(0.1, 1.05, 0.1, t, [x, 1.38, 0.72]);
    g.box(1.34, 0.1, 0.1, t, [0, 1.9, 0.72]).tube(0.38, 0.38, 0.24, '#33203c', [0, 0.86, 1.3], [Math.PI / 2, 0, 0], 12).tube(0.2, 0.2, 0.27, t, [0, 0.86, 1.3], [Math.PI / 2, 0, 0], 8);
  } else {
    g.soft(0.92, 0.3, 1.3, 0.13, c, [0, 0.52, -0.78], [0.12, 0, 0]).soft(1.5, 0.14, 0.4, 0.06, t, [0, 0.34, -1.35]).soft(0.36, 0.12, 0.8, 0.05, t, [0, 0.69, -0.86], [0.12, 0, 0]);
    for (const x of [-0.62, 0.62]) g.soft(0.36, 0.36, 1.05, 0.13, c, [x, 0.5, 0.12]).box(0.06, 0.12, 0.7, t, [x * 1.3, 0.52, 0.12]);
    g.soft(0.78, 0.85, 0.2, 0.08, dark, [0, 0.85, 0.58], [-0.16, 0, 0]).soft(0.78, 0.16, 0.7, 0.06, dark, [0, 0.46, 0.3]);
    g.soft(0.86, 0.4, 0.5, 0.08, steel, [0, 0.62, 0.98]);
    for (const x of [-0.3, 0.3]) g.tube(0.11, 0.14, 0.7, '#7c6a80', [x, 0.92, 1.16], [0.7, 0, 0], 8).tube(0.13, 0.13, 0.08, t, [x, 1.17, 1.38], [0.7, 0, 0], 8);
    g.box(1.5, 0.07, 0.38, c, [0, 1.34, 1.02], [0.14, 0, 0]);
    for (const x of [-0.74, 0.74]) g.box(0.07, 0.3, 0.46, t, [x, 1.36, 1.02]);
    for (const x of [-0.45, 0.45]) g.box(0.06, 0.6, 0.1, dark, [x, 1.05, 1]);
  }
  return g.bake();
}

function headGeometry(slot: number, look: Look, photo: boolean, hatOnly = false): THREE.BufferGeometry {
  const g = new Geo(), skin = SKIN[slot % 4], hair = HAIR[slot % 3], p = PAINTS[look.paint] ?? PAINTS[0];
  if (!hatOnly) {
    g.soft(0.92, 0.94, 0.84, 0.36, skin, [0, 0.47, 0]);
    if (!photo) for (const x of [-0.48, 0.48]) g.ball(0.13, skin, [x, 0.45, 0], undefined, 2);
    g.soft(0.98, 0.62, 0.62, 0.28, hair, [0, 0.66, 0.17]).soft(0.96, 0.26, 0.8, 0.12, hair, [0, 0.89, 0]);
  }
  const top = 0.98;
  switch (look.hat) {
    case 1: g.soft(1.02, 0.42, 0.92, 0.2, p.trim, [0, 0.93, 0.03]).soft(0.8, 0.09, 0.5, 0.04, p.hex, [0, 0.8, -0.6], [0.12, 0, 0]).ball(0.07, p.hex, [0, 1.15, 0.03]); break;
    case 2: g.box(0.95, 0.08, 0.95, '#f06a2a', [0, top, 0]).tube(0.07, 0.36, 0.95, '#f06a2a', [0, top + 0.48, 0], undefined, 14).tube(0.2, 0.27, 0.2, '#fff3e4', [0, top + 0.5, 0], undefined, 14); break;
    case 3: g.soft(1.12, 0.72, 1.06, 0.34, p.hex, [0, 0.82, 0.06]).soft(0.2, 0.74, 1.08, 0.08, p.trim, [0, 0.83, 0.06]).soft(1.0, 0.1, 0.3, 0.04, '#3a2446', [0, 0.72, -0.48]); break;
    case 4: g.add(new THREE.SphereGeometry(0.58, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#7a4a28', [0, 0.74, 0.02]).tube(0.59, 0.59, 0.07, '#fff3e4', [0, 0.75, 0.02], undefined, 14); for (let i = 0; i < 3; i++) g.ball(0.06, '#3a2320', [Math.cos(i * 2.1) * 0.14, 1.3, Math.sin(i * 2.1) * 0.14]); break;
    case 5: g.add(new THREE.TorusGeometry(0.43, 0.17, 7, 14), '#fff3e4', [0, 0.92, 0.02], [Math.PI / 2, 0.12, 0]).add(new THREE.TorusGeometry(0.3, 0.16, 7, 12), '#ffe0d2', [0.03, 1.08, 0.02], [Math.PI / 2, -0.2, 0]).box(0.28, 0.5, 0.08, '#fff3e4', [0.32, 0.72, 0.5], [0.2, 0, 0.15]).box(0.28, 0.08, 0.09, '#e63b4e', [0.37, 0.52, 0.56], [0.2, 0, 0.15]); break;
    case 6: g.tube(0.02, 0.34, 0.85, p.trim, [0, top + 0.36, 0], undefined, 12).ball(0.12, '#fff3e4', [0, top + 0.82, 0]); for (let i = 0; i < 5; i++) g.ball(0.055, p.hex, [Math.cos(i * 1.6) * (0.27 - i * 0.04), top + 0.1 + i * 0.14, Math.sin(i * 1.6) * (0.27 - i * 0.04)]); break;
    case 7: g.add(new THREE.TorusGeometry(0.4, 0.2, 7, 14), p.trim, [0, 0.95, 0.02], [Math.PI / 2, 0.15, 0]).add(new THREE.TorusGeometry(0.28, 0.2, 7, 12), p.hex, [0, 1.16, 0.02], [Math.PI / 2, -0.2, 0]).ball(0.2, p.trim, [0, 1.32, 0]).add(new THREE.ConeGeometry(0.14, 0.5, 5).scale(1, 1, 0.3), p.hex, [0.1, 1.5, 0.05], [0, 0, -0.3]).ball(0.1, '#ffc52e', [0, 1.02, -0.56]); break;
    case 8: g.tube(0.56, 0.52, 0.62, '#c9d3de', [0, 1.02, 0.02], undefined, 16).tube(0.6, 0.6, 0.07, '#9aa8b8', [0, 0.74, 0.02], undefined, 16).box(0.42, 0.08, 0.14, '#3a2446', [0.78, 0.86, 0.02]).box(0.42, 0.08, 0.14, '#3a2446', [-0.78, 0.86, 0.02]); break;
    case 9: for (let i = 0; i < 12; i++) { const t = (i / 12) * Math.PI * 2; g.ball(0.17, ['#ff7a3d', '#ffd25e', '#ec3f93'][i % 3], [Math.cos(t) * 0.5, 0.92 + Math.sin(t) * 0.05, Math.sin(t) * 0.46 + 0.02]); } break;
    default: break;
  }
  return g.bake();
}

/** The animals. Each looks forward along -z and fits the same hats as a person. */
function animalGeometry(who: number, look: Look): THREE.BufferGeometry {
  const g = new Geo(), ink = '#2b1030', white = '#ffffff';
  const eyes = (x: number, y: number, z: number, r: number, c = ink) => { for (const k of [-1, 1]) g.ball(r, white, [k * x, y, z], [1, 1.15, 0.6], 2).ball(r * 0.55, c, [k * x * 0.94, y, z - r * 0.42], undefined, 2); };
  if (who === 1) {
    const o = '#f08a2c';
    g.soft(1.02, 0.9, 0.86, 0.36, o, [0, 0.48, 0]).soft(0.62, 0.4, 0.34, 0.16, '#fff3e4', [0, 0.28, -0.4]).ball(0.09, '#8a3a4a', [0, 0.42, -0.58]);
    for (const x of [-1, 1]) { g.ball(0.17, o, [x * 0.4, 0.92, 0.05], [1, 1, 0.5]).ball(0.09, '#fff3e4', [x * 0.4, 0.92, -0.04]); for (const y of [0.3, 0.48, 0.66]) g.box(0.05, 0.07, 0.3, ink, [x * 0.5, y, 0]); }
    for (const x of [-0.16, 0, 0.16]) g.box(0.07, 0.07, 0.3, ink, [x, 0.9, -0.12]);
    eyes(0.24, 0.62, -0.4, 0.13);
  } else if (who === 2) {
    const k = '#8f8a9c';
    g.soft(0.92, 0.92, 0.84, 0.36, k, [0, 0.5, 0]);
    for (const x of [-1, 1]) g.soft(0.62, 0.74, 0.12, 0.06, k, [x * 0.68, 0.5, 0.06], [0, x * 0.45, 0]).soft(0.42, 0.52, 0.12, 0.06, '#d8a8b4', [x * 0.67, 0.48, 0.0], [0, x * 0.45, 0]).tube(0.04, 0.08, 0.4, '#fff6e6', [x * 0.26, 0.12, -0.52], [-0.9, 0, 0], 7);
    for (let i = 0; i < 5; i++) g.tube(0.16 - i * 0.018, 0.17 - i * 0.018, 0.2, i % 2 ? k : '#827d90', [0, 0.36 - i * 0.14, -0.48 - i * 0.05], [0.25, 0, 0], 9);
    eyes(0.25, 0.66, -0.36, 0.11);
  } else if (who === 3) {
    g.ball(0.52, '#2c2438', [0, 0.5, 0], undefined, 2).add(new THREE.ConeGeometry(0.2, 0.75, 8), '#5b5468', [0, 0.42, -0.72], [-Math.PI / 2 - 0.12, 0, 0], [1, 1, 0.9]).add(new THREE.ConeGeometry(0.1, 0.4, 5), '#2c2438', [0, 1.02, 0.12], [0.5, 0, 0]);
    g.soft(0.8, 0.34, 0.66, 0.15, '#6c6480', [0, 0.1, 0.06]);
    eyes(0.25, 0.62, -0.4, 0.14);
  } else if (who === 4) {
    const w = '#f3e9df';
    g.soft(0.78, 0.86, 0.8, 0.32, w, [0, 0.52, 0]).soft(0.5, 0.44, 0.5, 0.18, '#e0c6b2', [0, 0.32, -0.46]).add(new THREE.ConeGeometry(0.12, 0.4, 6), '#d9c7b6', [0, -0.02, -0.5], [Math.PI, 0, 0]);
    for (const x of [-1, 1]) g.soft(0.42, 0.18, 0.1, 0.05, '#c99a86', [x * 0.54, 0.6, 0.02], [0, 0, -x * 0.4]).tube(0.05, 0.1, 0.42, '#8d7466', [x * 0.22, 1.08, 0.1], [0.5, 0, -x * 0.2], 7).ball(0.035, ink, [x * 0.1, 0.36, -0.72]);
    eyes(0.25, 0.66, -0.36, 0.11, '#7a4a18');
  } else if (who === 5) {
    g.soft(0.98, 0.86, 0.82, 0.12, '#b9c4d2', [0, 0.48, 0]).soft(0.8, 0.52, 0.1, 0.05, '#22304a', [0, 0.52, -0.4]).tube(0.03, 0.03, 0.36, '#7a879a', [0, 1.05, 0], undefined, 6).ball(0.09, '#ff5f7e', [0, 1.26, 0], undefined, 2);
    for (const x of [-1, 1]) g.box(0.17, 0.2, 0.04, '#5ff0e0', [x * 0.2, 0.6, -0.46]).tube(0.13, 0.13, 0.14, '#7a879a', [x * 0.54, 0.5, 0], [0, 0, Math.PI / 2], 10);
    for (let i = -2; i <= 2; i++) g.box(0.07, 0.07 + (i % 2 ? 0.05 : 0), 0.04, '#5ff0e0', [i * 0.1, 0.36, -0.46]);
  } else if (who === 6) {
    g.soft(1.08, 0.72, 0.9, 0.32, '#5cb84a', [0, 0.38, 0]).soft(0.86, 0.3, 0.3, 0.12, '#cfe88a', [0, 0.2, -0.36]).box(0.72, 0.05, 0.06, '#2f6b2c', [0, 0.36, -0.46]);
    for (const x of [-1, 1]) g.ball(0.24, '#5cb84a', [x * 0.3, 0.78, -0.12], undefined, 2).ball(0.17, white, [x * 0.3, 0.8, -0.24], undefined, 2).ball(0.09, ink, [x * 0.29, 0.8, -0.38], undefined, 2);
  } else {
    const b = '#7a4a34';
    g.soft(0.94, 0.94, 0.84, 0.38, b, [0, 0.5, 0]).soft(0.72, 0.42, 0.3, 0.15, '#e8b98c', [0, 0.62, -0.36]).soft(0.6, 0.42, 0.42, 0.2, '#e8b98c', [0, 0.28, -0.38]).box(0.32, 0.04, 0.04, '#6d2438', [0, 0.2, -0.6]);
    for (const x of [-1, 1]) g.ball(0.2, b, [x * 0.54, 0.54, 0.02], [0.6, 1, 1]).ball(0.13, '#e8b98c', [x * 0.6, 0.54, -0.02], [0.5, 1, 1]).ball(0.03, ink, [x * 0.07, 0.36, -0.6]);
    eyes(0.19, 0.62, -0.5, 0.11);
  }
  return look.hat ? mergeHat(g.bake(), look) : g.bake();
}
function mergeHat(head: THREE.BufferGeometry, look: Look) {
  const h = headGeometry(0, look, true, true);
  const m = mergeGeometries([head, h]);
  head.dispose(); h.dispose();
  return m;
}

/** Drawn face for drivers without a photo. Each seat gets its own eyebrows and moustache. */
export function drawFace(slot: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = SKIN[slot % 4];
  g.fillRect(0, 0, 128, 128);
  g.lineCap = 'round';
  for (const s of [-1, 1]) {
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(64 + s * 24, 58, 15, 18, 0, 0, 7); g.fill();
    g.fillStyle = '#2b1030'; g.beginPath(); g.arc(64 + s * 22, 60, 8, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(64 + s * 22 + 3, 56, 2.6, 0, 7); g.fill();
    g.strokeStyle = HAIR[slot % 3]; g.lineWidth = 7; g.beginPath(); g.moveTo(64 + s * 12, 34 + (slot % 3) * 2); g.lineTo(64 + s * 38, 32 - (slot % 2) * 5); g.stroke();
  }
  g.strokeStyle = '#6d2438'; g.lineWidth = 5; g.beginPath();
  g.arc(64, 84, 17, 0.25, Math.PI - 0.25); g.stroke();
  if (slot % 3 !== 1) { g.strokeStyle = HAIR[slot % 3]; g.lineWidth = slot % 3 ? 8 : 12; g.beginPath(); g.moveTo(42, 84); g.quadraticCurveTo(56, 74, 64, 81); g.quadraticCurveTo(72, 74, 86, 84); g.stroke(); }
  return c;
}

/** A gently curved patch that carries the face, so a flat photo still looks like a head. */
const faceGeo = () => {
  const g = new THREE.PlaneGeometry(0.84, 0.84, 8, 8), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, -(x * x * 0.55 + y * y * 0.35)); }
  g.rotateY(Math.PI);
  return g;
};

/** Rambutans on the spiky ring: red balls with green-tipped hair. */
export function rambutan(): THREE.BufferGeometry {
  const g = new Geo();
  g.ball(0.3, '#d42e44', [0, 0, 0], undefined, 2);
  for (let i = 0; i < 26; i++) {
    const y = 1 - (i / 25) * 2, r = Math.sqrt(1 - y * y), a = i * 2.4, x = Math.cos(a) * r, z = Math.sin(a) * r, q = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x, y, z)));
    g.add(new THREE.ConeGeometry(0.05, 0.22, 4), i % 2 ? '#a8c948' : '#ff6a55', [x * 0.37, y * 0.37, z * 0.37], [q.x, q.y, q.z]);
  }
  return g.bake();
}

/** The road titan you become with the keys: a big drum in front and a yellow engine behind. */
function rollerGeometry(): THREE.BufferGeometry {
  const g = new Geo(), y = '#ffc52e', d = '#4a3558';
  g.soft(1.9, 1.3, 2.4, 0.2, y, [0, 1.55, 0.95]).box(1.94, 0.2, 2.44, d, [0, 1.1, 0.95]).soft(1.5, 0.3, 1, 0.1, d, [0, 2.3, 1.5]);
  for (const x of [-1.28, 1.28]) g.box(0.2, 0.36, 2.4, y, [x, 1.15, -0.75]);
  for (const x of [-0.85, 0.85]) g.box(0.1, 1.7, 0.1, d, [x, 3, 0.1]).box(0.1, 1.7, 0.1, d, [x, 3, 1.7]);
  g.soft(2.1, 0.16, 2.1, 0.08, y, [0, 3.85, 0.9]);
  for (let i = -3; i <= 3; i++) g.box(0.14, 0.18, 0.03, i % 2 ? d : '#fff3e4', [i * 0.24, 1.55, -0.27]);
  g.tube(0.09, 0.11, 0.9, '#7c6a80', [0.7, 2.6, 1.95], undefined, 8);
  for (const x of [-0.6, 0.6]) g.ball(0.16, '#fff3c4', [x, 1.9, -0.28], undefined, 2);
  return g.bake();
}
function drumGeometry(r: number, w: number): THREE.BufferGeometry {
  const g = new Geo();
  g.tube(r, r, w, '#9aa3ad', [0, 0, 0], [0, 0, Math.PI / 2], 22).tube(r * 0.55, r * 0.55, w + 0.06, '#5b5468', [0, 0, 0], [0, 0, Math.PI / 2], 10);
  for (let i = 0; i < 4; i++) g.box(w + 0.02, r * 1.98, 0.05, '#858e99', [0, 0, 0], [(i / 4) * Math.PI, 0, 0]);
  return g.bake();
}

let blob: THREE.Texture | null = null;
/** A soft, kart-shaped shadow. */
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
  private crown: THREE.Mesh;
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

  constructor(readonly slot: number, look: Look, team: 0 | 1 | null, face: CanvasImageSource | null) {
    this.root.add(this.solid);
    this.solid.add(this.body, this.kart);
    this.body.add(new THREE.Mesh(bodyGeometry(look, team), paintMat));
    const driver = new Geo(), shirt = team === null ? (PAINTS[look.paint] ?? PAINTS[0]).trim : TEAM_HEX[team];
    const hands = [SKIN[slot % 4], '#f08a2c', '#8f8a9c', '#2c2438', '#f3e9df', '#b9c4d2', '#5cb84a', '#7a4a34'][look.who] ?? SKIN[0];
    driver.soft(0.66, 0.6, 0.42, 0.18, shirt, [0, 0.86, 0.26]);
    for (const x of [-1, 1]) driver.soft(0.17, 0.17, 0.62, 0.08, shirt, [x * 0.35, 0.98, -0.02], [0.25, x * 0.32, 0] as V3).ball(0.11, hands, [x * 0.22, 1.02, -0.36]);
    driver.add(new THREE.TorusGeometry(0.22, 0.045, 6, 14), '#3a2446', [0, 1, -0.42], [-0.5, 0, 0]);
    this.body.add(new THREE.Mesh(driver.bake(), paintMat));

    this.seat = look.body === 1 ? new THREE.Vector3(0, 1.04, 0.1) : new THREE.Vector3(0, 1.12, 0.2);
    this.head.position.copy(this.seat);
    if (look.who) this.head.add(new THREE.Mesh(animalGeometry(look.who, look), paintMat));
    else {
      this.head.add(new THREE.Mesh(headGeometry(slot, look, !!face), paintMat));
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d')!;
      g.beginPath(); g.roundRect(2, 2, 124, 124, 46); g.clip();
      g.drawImage(face ?? drawFace(slot), 0, 0, 128, 128);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      const fm = new THREE.Mesh(faceGeo(), new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.5 }));
      fm.position.set(0, 0.47, -0.435);
      this.head.add(fm);
    }
    if (look.body === 1) this.head.scale.setScalar(0.86);
    this.body.add(this.head);

    const top = topper(look.top, look);
    if (top) { const m = new THREE.Mesh(top, paintMat); m.position.set(look.body === 1 ? 0.5 : 0.52, look.body === 1 ? 2.14 : look.body === 2 ? 1.92 : 1.36, look.body === 1 ? 0.8 : look.body === 2 ? 0.72 : 1.1); if (look.body === 1) m.scale.setScalar(0.8); this.body.add(m); }
    this.gear.position.set(look.body === 1 ? -0.3 : -0.62, look.body === 1 ? 2.5 : look.body === 2 ? 2.2 : 1.72, look.body === 1 ? 0.7 : 1.05);
    this.body.add(this.gear);

    const wheel = wheelFor(look.wheel);
    const spots: V3[] = look.body === 1 ? [[0, 0.36, -1.02], [-0.72, 0.36, 0.78], [0.72, 0.36, 0.78]] : [[-0.76, 0.36, -0.84], [0.76, 0.36, -0.84], [-0.8, 0.36, 0.84], [0.8, 0.36, 0.84]];
    for (const s of spots) { const w = new THREE.Mesh(wheel, paintMat); w.position.set(...s); w.rotation.order = 'YXZ'; this.wheels.push(w); this.kart.add(w); }

    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 3.7).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#2a1030', alphaMap: shadowTexture(), transparent: true, opacity: 0.45, depthWrite: false }));
    this.shield = new THREE.Mesh(new THREE.IcosahedronGeometry(1.75, 2), new THREE.MeshBasicMaterial({ color: '#9af0e4', transparent: true, opacity: 0.22, depthWrite: false }));
    this.shield.position.y = 0.9;
    this.flame = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.3, 8).rotateX(Math.PI / 2).translate(0, 0.62, 1.9), new THREE.MeshBasicMaterial({ color: '#ffd05c' }));
    this.ice = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.5, 3, 1, 1, 1), new THREE.MeshBasicMaterial({ color: '#a6e4f7', transparent: true, opacity: 0.5, depthWrite: false }));
    this.ice.position.y = 1.2;
    const cg = new Geo();
    cg.tube(0.42, 0.38, 0.22, '#ffc52e', [0, 0, 0], undefined, 12);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; cg.add(new THREE.ConeGeometry(0.14, 0.34, 5), '#ffc52e', [Math.cos(a) * 0.36, 0.24, Math.sin(a) * 0.36]).ball(0.07, '#e63b4e', [Math.cos(a) * 0.38, 0.44, Math.sin(a) * 0.38]); }
    this.crown = new THREE.Mesh(cg.bake(), paintMat);
    this.crown.position.y = look.hat ? 1.5 : 1.2;
    this.head.add(this.crown);
    this.crown.visible = this.shield.visible = this.flame.visible = this.ice.visible = this.ring.visible = false;
    this.root.add(this.shadow, this.shield, this.flame, this.ice, this.ring);
  }

  static crownMesh() {
    const k = new KartModel(0, { body: 0, paint: 0, hat: 0, horn: 0, who: 0, wheel: 0, top: 0, cheer: 0 }, null, null), m = k.crown;
    m.removeFromParent();
    k.dispose();
    m.visible = true;
    m.scale.setScalar(1.6);
    return m;
  }

  /** Shows the weapon this kart is carrying, so others can see what is coming. */
  carry(id: string, make: () => THREE.Object3D | null) {
    if (id === this.gearIs) return;
    this.gearIs = id;
    this.gear.clear();
    const m = id ? make() : null;
    if (m) this.gear.add(m);
  }

  private become(titan: boolean) {
    this.kart.visible = !titan;
    for (const c of this.body.children) if (c !== this.head) c.visible = !titan;
    if (titan && !this.machine) {
      const root = new THREE.Group(), front = new THREE.Mesh(drumGeometry(1.1, 2.4), paintMat), rear = new THREE.Mesh(drumGeometry(0.75, 2.1), paintMat);
      front.position.set(0, 1.1, -1.55); rear.position.set(0, 0.75, 1.35);
      root.add(new THREE.Mesh(rollerGeometry(), paintMat), front, rear);
      this.machine = { root, drums: [front, rear] };
      this.body.add(root);
    }
    if (this.machine) this.machine.root.visible = titan;
    if (titan) this.head.position.set(0, 2.45, 0.7); else this.head.position.copy(this.seat);
  }

  pose(o: Pose, t: number, dt: number) {
    const speed = -(o.vx * Math.sin(o.yaw) + o.vz * Math.cos(o.yaw));
    let turn = o.yaw - this.lastYaw;
    if (turn > Math.PI) turn -= Math.PI * 2; else if (turn < -Math.PI) turn += Math.PI * 2;
    this.lastYaw = o.yaw;
    const rate = dt > 0 ? Math.max(-3, Math.min(3, turn / dt)) : 0, k = 1 - Math.exp(-dt * 10);
    this.steer += (rate * 0.18 - this.steer) * k;
    // Weight: the body leans out of a turn, dips under braking and sits back when pulling away.
    this.roll += (rate * speed * 0.0062 - this.roll) * k;
    const push = dt > 0 ? Math.max(-30, Math.min(30, (speed - this.lastSpeed) / dt)) : 0;
    this.lastSpeed = speed;
    this.dive += (push * 0.0052 - this.dive) * (1 - Math.exp(-dt * 7));
    this.pitch += ((o.grounded ? o.slope : 0.1) - this.pitch) * k;
    this.lean += ((o.grounded ? o.bank : 0) - this.lean) * k;
    // Springs: a landing pushes the body down, and it bobs back up.
    if (o.grounded && this.flying) this.sinkSpeed -= Math.min(3.4, Math.max(0, (this.lastY - o.y) / Math.max(dt, 0.008)) * 0.34);
    this.flying = !o.grounded;
    this.lastY = o.y;
    const h = Math.min(dt, 0.04);
    this.sinkSpeed += (-this.sink * 230 - this.sinkSpeed * 15) * h;
    this.sink = Math.max(-0.2, Math.min(0.16, this.sink + this.sinkSpeed * h));
    this.spin += (speed * dt) / 0.36;
    this.root.position.set(o.x, o.y, o.z);
    this.root.rotation.set(this.pitch, o.yaw, this.lean, 'YXZ');
    this.root.scale.setScalar(o.scale);
    this.solid.visible = !o.ghost;
    if (o.titan !== !!this.machine?.root.visible) this.become(o.titan);
    this.body.rotation.z = -this.roll;
    this.body.rotation.x = this.dive;
    this.body.position.y = this.sink + (o.grounded ? Math.sin(t * 31 + this.slot) * 0.01 * Math.min(1, Math.abs(speed) / 8) : 0.05);
    this.head.rotation.set(-this.dive * 1.4, this.steer * 0.9, this.roll * 1.4);
    this.wheels.forEach((w, i) => w.rotation.set(-this.spin, i < this.wheels.length - 2 ? this.steer * 1.2 : 0, 0));
    this.machine?.drums.forEach((d, i) => { d.rotation.x = -this.spin * (i ? 0.48 : 0.33); });
    this.gear.rotation.y = Math.sin(t * 1.7) * 0.25;
    this.shadow.position.set(0.1, (o.groundY - o.y) / o.scale + 0.05, 0.08);
    this.shadow.visible = o.groundY > -1e6;
    this.shadow.rotation.x = this.pitch * (o.grounded ? 0 : -1);
    const fall = Math.max(0, o.y - o.groundY), wide = o.titan ? 1.7 : 1;
    this.shadow.scale.set(wide * (1 + fall * 0.05), 1, wide * (1 + fall * 0.05));
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = 0.62 * Math.max(0.25, 1 - fall * 0.12) * (o.ghost ? 1.25 : 1);
    this.shield.visible = (o.shield || o.overdrive) && !o.ghost;
    if (this.shield.visible) {
      const m = this.shield.material as THREE.MeshBasicMaterial;
      if (o.overdrive) m.color.setHSL((t * 1.4) % 1, 0.95, 0.62); else m.color.set('#9af0e4');
      m.opacity = o.overdrive ? 0.34 : 0.16 + 0.08 * Math.sin(t * 12);
      this.shield.scale.setScalar(1 + Math.sin(t * 9) * 0.03);
    }
    this.flame.visible = (o.boost || o.overdrive) && !o.ghost && !o.titan;
    this.flame.scale.set(1, 1, 0.8 + Math.sin(t * 60) * 0.25);
    this.ice.visible = o.frozen;
    this.crown.visible = o.crowned;
    this.crown.rotation.y = t * 1.5;
    this.ring.visible = o.blades;
    if (o.blades && !this.ring.children.length) for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(ramb(), paintMat), a = (i / 5) * Math.PI * 2; m.position.set(Math.cos(a) * 1.95, 0.75, Math.sin(a) * 1.95); m.scale.setScalar(1.25); this.ring.add(m); }
    if (o.blades) { this.ring.rotation.y = t * 5; for (const m of this.ring.children) m.rotation.x = t * 4; }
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

let sharedRamb: THREE.BufferGeometry | null = null;
const ramb = () => { sharedRamb ??= rambutan(); sharedRamb.userData.shared = true; return sharedRamb; };
