/** Turns arena data into a bright, clean future. All textures are drawn here in code; there are no image files. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PAD } from '../game/kart';
import type { Arena, Decor, Paint, Solid } from '../game/arena';
import { rng } from '../game/match';
import type { ArenaId } from '../game/types';
import { Geo, shade } from './geo';

type Tex = 'panel' | 'plate' | 'turf' | 'rock' | 'ribs' | 'plain';
interface Theme {
  /** The colour of the light strips. */
  light: string;
  floor: string;
  panel: string;
  wall: string;
  turf: string;
  rock: string;
  mods: [string, string, string];
  /** What lies beyond the walls: ground, water or clouds. */
  beyond: { kind: 'ground' | 'water' | 'cloud'; y: number; a: string; b: string };
}
const base = { panel: '#fbfcfe', wall: '#f0f3f8', turf: '#74c063', rock: '#dc9a70', mods: ['#ff6a3d', '#2f7cf6', '#ffc22e'] as [string, string, string] };
export const THEMES: Record<ArenaId, Theme> = {
  plaza: { ...base, light: '#ff5a1f', floor: '#b6bdc4', beyond: { kind: 'ground', y: -0.5, a: '#b6c6da', b: '#b6c6da' } },
  deck: { ...base, light: '#00b4e6', floor: '#bcc3ca', beyond: { kind: 'cloud', y: -30, a: '#cfe0f6', b: '#ffffff' } },
  port: { ...base, light: '#ffb400', floor: '#a4adba', beyond: { kind: 'water', y: -7, a: '#0a5f86', b: '#1d9bc0' } },
  bowl: { ...base, light: '#ff2f6d', floor: '#b6bdc4', turf: '#6bbf5c', beyond: { kind: 'ground', y: -0.5, a: '#b6c6da', b: '#b6c6da' } },
  canyon: { ...base, light: '#00d3b4', floor: '#c9a98f', rock: '#dd9468', beyond: { kind: 'ground', y: -4, a: '#e0ab83', b: '#e0ab83' } },
  hydro: { ...base, light: '#8ede00', floor: '#bcc4cb', turf: '#6fc263', beyond: { kind: 'water', y: -2.2, a: '#0785b5', b: '#2cc3dc' } },
};

const ROUGH: Record<Tex, number> = { panel: 0.52, plate: 0.36, turf: 0.95, rock: 0.92, ribs: 0.48, plain: 0.42 };
const INK = '#26334d', WHITE = '#f6f9fd', STEEL = '#8b9bb3', GLASS = '#5b8fc4', LEAF = ['#3fa55a', '#58bb5f', '#2f9150'];

const textures = new Map<Tex, THREE.Texture>();
/** Pale, near-white surfaces eight metres across; the paint colour multiplies on top. */
function texture(kind: Tex): THREE.Texture {
  const had = textures.get(kind);
  if (had) return had;
  const S = 512, c = document.createElement('canvas'), M = S / 8;
  c.width = c.height = S;
  const g = c.getContext('2d')!, r = rng(kind.length * 91 + 7);
  g.fillStyle = '#fff';
  g.fillRect(0, 0, S, S);
  const dark = (x: number, y: number, w: number, h: number, a: number) => { g.fillStyle = `rgba(28,44,82,${a})`; g.fillRect(x, y, w, h); };
  const lit = (x: number, y: number, w: number, h: number, a: number) => { g.fillStyle = `rgba(255,255,255,${a})`; g.fillRect(x, y, w, h); };
  const seam = (x: number, y: number, w: number, h: number) => { dark(x, y, w, h, 0.34); if (w > h) lit(x, y + h, w, 2, 0.75); else lit(x + w, y, 2, h, 0.75); };
  if (kind === 'panel') {
    // Four metre slabs, one of them split, with fixings in the corners and faint wear.
    for (const [x, y, w, h] of [[0, 0, 4, 4], [4, 0, 4, 2], [4, 2, 4, 2], [0, 4, 2, 4], [2, 4, 2, 4], [4, 4, 4, 4]]) {
      dark(x * M, y * M, w * M, h * M, r() * 0.075);
      seam(x * M, y * M, w * M, 3); seam(x * M, y * M, 3, h * M);
      for (const [a, b] of [[0.22, 0.22], [w - 0.22, 0.22], [0.22, h - 0.22], [w - 0.22, h - 0.22]]) { g.fillStyle = 'rgba(28,44,82,.3)'; g.beginPath(); g.arc((x + a) * M, (y + b) * M, 3.4, 0, 7); g.fill(); }
    }
    dark(4.6 * M, 4.6 * M, 1.4 * M, 0.5 * M, 0.12); for (let i = 0; i < 6; i++) dark((4.68 + i * 0.22) * M, 4.66 * M, 0.1 * M, 0.38 * M, 0.25);
    for (let i = 0; i < 500; i++) dark(r() * S, r() * S, 1 + r() * 7, 1, 0.03 + r() * 0.05);
  } else if (kind === 'plate') {
    for (let i = 0; i < 4; i++) { dark(0, i * 2 * M, S, 2 * M, r() * 0.05); seam(0, i * 2 * M, S, 3); }
    seam(0, 0, 3, S); seam(4 * M, 0, 3, S);
  } else if (kind === 'turf') {
    dark(0, 0, S / 2, S, 0.1);
    for (let i = 0; i < 5200; i++) { g.fillStyle = i % 2 ? `rgba(20,70,30,${0.05 + r() * 0.12})` : `rgba(255,255,230,${0.05 + r() * 0.16})`; g.fillRect(r() * S, r() * S, 1.4, 3 + r() * 5); }
  } else if (kind === 'rock') {
    for (let y = 0; y < S;) { const h = 10 + r() * 34; dark(0, y, S, h, r() * 0.13); dark(0, y, S, 2, 0.1); y += h; }
    for (let i = 0; i < 1500; i++) { g.fillStyle = i % 2 ? `rgba(90,40,20,${0.04 + r() * 0.1})` : `rgba(255,240,220,${0.08 + r() * 0.16})`; g.fillRect(r() * S, r() * S, 2 + r() * 14, 1 + r() * 4); }
  } else if (kind === 'ribs') {
    for (let i = 0; i < 16; i++) { dark((i * S) / 16, 0, 9, S, 0.26); lit((i * S) / 16 + 9, 0, 3, S, 0.6); }
  }
  const x = new THREE.CanvasTexture(c);
  x.colorSpace = THREE.SRGBColorSpace;
  x.wrapS = x.wrapT = THREE.RepeatWrapping;
  x.anisotropy = 8;
  x.userData.shared = true;
  textures.set(kind, x);
  return x;
}

/** The mesh for one solid, exactly as big as the thing karts hit. */
function solidGeometry(s: Solid): THREE.BufferGeometry {
  const h = s.y1 - s.y0;
  let g: THREE.BufferGeometry;
  if (s.kind === 'rim') {
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 14; i++) { const t = i / 14; pts.push(new THREE.Vector2(s.d / 2 + (s.w / 2 - s.d / 2) * t, h * t * t)); }
    pts.push(new THREE.Vector2(s.w / 2, h + 1.6), new THREE.Vector2(s.w / 2 + 1.6, h + 1.6), new THREE.Vector2(s.w / 2 + 1.6, -2));
    g = new THREE.LatheGeometry(pts, 96).translate(0, -h / 2, 0);
  } else if (s.kind === 'mound') g = new THREE.CylinderGeometry(s.d / 2, s.w / 2, h, 56, 1);
  else if (s.kind === 'drum') g = new THREE.CylinderGeometry(s.w / 2, s.w / 2, h, s.w > 12 ? 64 : 28, 1);
  else g = new THREE.BoxGeometry(s.w, h, s.d);
  if (s.kind === 'ramp') {
    // Squash the low end of a box down to the ground to make a wedge.
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0 && p.getZ(i) > 0) p.setY(i, -h / 2 + 0.02);
  }
  const smooth = s.kind === 'rim';
  if (smooth) g.computeVertexNormals();
  g = g.index ? g.toNonIndexed() : g;
  if (!smooth && s.kind !== 'drum' && s.kind !== 'mound') g.computeVertexNormals();
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), x = p.getX(i), y = p.getY(i) + h / 2 + s.y0, z = p.getZ(i);
    if (ny > 0.4) uv.setXY(i, (x + s.x) / 8, (z + s.z) / 8);
    else if (s.kind === 'drum' || s.kind === 'rim' || s.kind === 'mound') uv.setXY(i, (Math.atan2(z, x) * s.w) / 16, y / 8);
    else uv.setXY(i, (nx > 0.5 ? z + s.z : x + s.x) / 8, y / 8);
  }
  g.rotateY(s.rot);
  g.translate(s.x, s.y0 + h / 2, s.z);
  return g;
}

export interface World {
  root: THREE.Group;
  /** Things that move: water, blades, rings and arrows. */
  animate: (t: number) => void;
}

export function buildWorld(a: Arena, high: boolean, env: THREE.Texture | null): World {
  const root = new THREE.Group(), th = THEMES[a.id], movers: ((t: number) => void)[] = [];
  const surface = (tex: Tex, more: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.Material => {
    const map = tex === 'plain' ? null : texture(tex);
    if (!high || !env) return new THREE.MeshLambertMaterial({ map, vertexColors: true, transparent: more.transparent, opacity: more.opacity });
    return new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: ROUGH[tex], metalness: 0, envMap: env, envMapIntensity: tex === 'turf' || tex === 'rock' ? 0.15 : 0.34, ...more });
  };
  const paint: Record<Exclude<Paint, 'none' | 'glass'>, [string, Tex]> = {
    floor: [th.floor, 'panel'], panel: [th.panel, 'panel'], wall: [th.wall, 'plate'], ramp: ['#c6d1e1', 'panel'], turf: [th.turf, 'turf'], rock: [th.rock, 'rock'], dark: ['#4a5875', 'plate'],
    accent: [th.light, 'plain'], modA: [th.mods[0], 'ribs'], modB: [th.mods[1], 'ribs'], modC: [th.mods[2], 'ribs'],
  };
  const byTex = new Map<Tex, THREE.BufferGeometry[]>(), clear: THREE.BufferGeometry[] = [], props = new Geo(), glow = new Geo(), flat = new Geo(), col = new THREE.Color();
  for (const s of a.solids) {
    if (s.paint === 'none') continue;
    const [hex, tex] = s.paint === 'glass' ? ['#d6f1ff', 'plain' as Tex] : paint[s.paint];
    const g = solidGeometry(s), n = g.getAttribute('position').count, arr = new Float32Array(n * 3), norm = g.getAttribute('normal');
    for (let i = 0; i < n; i++) {
      const up = norm.getY(i);
      col.set(hex);
      // The sides of decks are darker and slopes a shade apart, so heights read at a glance.
      if (up < 0.4 && (s.paint === 'floor' || s.paint === 'turf')) col.set(s.paint === 'turf' ? '#c5cfdd' : hex).multiplyScalar(0.78);
      else if (up < 0.4 && s.paint === 'panel') col.multiplyScalar(0.86);
      else if (up > 0.4 && up < 0.995 && s.kind !== 'ramp') col.multiplyScalar(0.94);
      arr.set([col.r, col.g, col.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    if (s.paint === 'glass') clear.push(g);
    else { if (!byTex.has(tex)) byTex.set(tex, []); byTex.get(tex)!.push(g); }
    trim(props, glow, s, th);
  }
  const join = (list: THREE.BufferGeometry[], m: THREE.Material, cast: boolean) => {
    const o = new THREE.Mesh(mergeGeometries(list)!, m);
    list.forEach((g) => g.dispose());
    o.castShadow = cast; o.receiveShadow = true;
    root.add(o);
    return o;
  };
  for (const [tex, list] of byTex) join(list, surface(tex), true);
  if (clear.length) join(clear, surface('plain', { transparent: true, opacity: 0.42, roughness: 0.06, metalness: 0.1, envMapIntensity: 1.3 }), false).renderOrder = 1;

  for (const d of a.decor) decorate({ g: props, e: glow, f: flat, root, movers, th, surface }, d);
  const pm = new THREE.Mesh(props.bake(), seeThrough(surface('plain', { roughness: 0.34, envMapIntensity: 0.45 })));
  pm.castShadow = pm.receiveShadow = true;
  // Light strips are drawn brighter than anything lit by the sun.
  const gm = new THREE.Mesh(glow.bake(), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  root.add(pm, gm);
  const marks = flat.bake();
  if (marks.getAttribute('position')) {
    const m = new THREE.Mesh(marks, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    root.add(m);
  }
  const pads = padMesh(a, th.light);
  if (pads) { root.add(pads.mesh); movers.push(pads.move); }
  root.add(sky(a));
  const out = beyond(th, a);
  root.add(out.mesh);
  if (out.move) movers.push(out.move);
  return { root, animate: (t) => { for (const f of movers) f(t); } };
}

/** Light strips along every edge you can drive off, frames under glass, and arrows up ramps. */
function trim(g: Geo, e: Geo, s: Solid, th: Theme) {
  const L = th.light, h = s.y1 - s.y0;
  if (s.kind === 'rim') {
    e.ring(s.w / 2 + 0.1, 0.13, L, [0, s.y1 + 1.66, 0], undefined, 96);
    for (const t of [0.12, 0.5, 0.86]) e.ring(s.d / 2 + (s.w / 2 - s.d / 2) * t, 0.07, t === 0.5 ? L : '#ffffff', [0, s.y0 + h * t * t + 0.03, 0], undefined, 96);
    return;
  }
  if (s.kind === 'drum' || s.kind === 'mound') {
    const r = s.kind === 'drum' ? s.w / 2 : s.d / 2;
    if (s.w < 6) { e.ring(r + 0.03, 0.08, L, [s.x, s.y1 - 0.7, s.z], undefined, 28); return; }
    e.ring(r - 0.14, 0.07, L, [s.x, s.y1 + 0.02, s.z], undefined, 72);
    if (s.kind === 'drum' && h > 2) { g.ring(r + 0.02, 0.26, WHITE, [s.x, s.y1 - 0.35, s.z], undefined, 72).tube(r * 0.72, r * 0.3, 3.4, '#9fb0c8', [s.x, s.y0 - 1.6, s.z], undefined, 32); e.ring(r * 0.72, 0.12, L, [s.x, s.y0 - 0.1, s.z], undefined, 48); }
    return;
  }
  g.group([s.x, s.y0, s.z], [0, s.rot, 0], 1, () => {
    e.group([s.x, s.y0, s.z], [0, s.rot, 0], 1, () => {
      const hw = s.w / 2, hd = s.d / 2;
      if (s.kind === 'ramp') {
        const a = Math.atan2(h, s.d), long = Math.hypot(h, s.d);
        for (const x of [-1, 1]) e.box(0.16, 0.08, long, L, [x * (hw - 0.14), h / 2 + 0.04, 0], [a, 0, 0]);
        const n = Math.max(2, Math.round(s.d / 4));
        for (let i = 0; i < n; i++) e.group([0, h * ((i + 0.5) / n) + 0.03, hd - s.d * ((i + 0.5) / n)], [a, 0, 0], 1, () => { for (const k of [-1, 1]) e.box(1.5, 0.03, 0.26, L, [k * 0.58, 0, 0], [0, -k * 0.6, 0]); });
        return;
      }
      const round = (y: number, inset: number, c: string, t = 0.14) => { for (const k of [-1, 1]) e.box(s.w - inset * 2, 0.07, t, c, [0, y, k * (hd - inset)]).box(t, 0.07, s.d - inset * 2, c, [k * (hw - inset), y, 0]); };
      if (s.paint === 'glass' && s.d < 0.5) {
        e.box(s.w, 0.07, 0.12, L, [0, h + 0.02, 0]);
        g.box(s.w, 0.12, 0.5, WHITE, [0, 0.06, 0]);
        for (let x = -hw; x <= hw + 0.01; x += s.w / Math.max(1, Math.round(s.w / 4))) g.box(0.12, h, 0.44, WHITE, [x, h / 2, 0]);
      } else if (s.paint === 'glass') {
        const along = s.w > s.d;
        for (const k of [-1, 1]) g.box(along ? s.w : 0.4, h + 0.06, along ? 0.4 : s.d, WHITE, along ? [0, h / 2, k * (hd - 0.2)] : [k * (hw - 0.2), h / 2, 0]);
        const n = Math.round((along ? s.w : s.d) / 4);
        for (let i = 0; i <= n; i++) { const q = -0.5 + i / n; g.box(along ? 0.24 : s.w, 0.2, along ? s.d : 0.24, '#c9d5e6', along ? [q * s.w * 0.99, h * 0.35, 0] : [0, h * 0.35, q * s.d * 0.99]); }
        for (const k of [-1, 1]) e.box(along ? s.w : 0.12, 0.06, along ? 0.12 : s.d, L, along ? [0, h + 0.06, k * (hd - 0.2)] : [k * (hw - 0.2), h + 0.06, 0]);
      } else if (s.paint === 'wall') {
        const along = s.w > s.d;
        g.box(along ? s.w : s.d * 0 + s.w + 0.24, 0.22, along ? s.d + 0.24 : s.d, WHITE, [0, h, 0]);
        for (const k of [-1, 1]) e.box(along ? s.w : 0.06, 0.16, along ? 0.06 : s.d, L, along ? [0, h - 0.75, k * (hd + 0.02)] : [k * (hw + 0.02), h - 0.75, 0]);
      } else if (s.paint === 'accent') {
        g.box(s.w + 0.16, 0.24, s.d + 0.16, INK, [0, 0.12, 0]).box(s.w + 0.08, 0.16, s.d + 0.08, WHITE, [0, h - 0.06, 0]);
      } else if (s.paint.startsWith('mod')) {
        for (const x of [-1, 1]) for (const z of [-1, 1]) g.box(0.36, h + 0.04, 0.36, WHITE, [x * (hw - 0.1), h / 2, z * (hd - 0.1)]);
        for (const y of [0.1, h - 0.1]) for (const k of [-1, 1]) g.box(s.w, 0.24, 0.3, WHITE, [0, y, k * (hd - 0.08)]).box(0.3, 0.24, s.d, WHITE, [k * (hw - 0.08), y, 0]);
        round(h + 0.04, 0.5, L);
      } else if (s.paint === 'panel' || (s.paint === 'rock' && h < 5)) {
        round(h + 0.02, 0.2, L);
        if (s.paint === 'rock') { for (const k of [-1, 1]) g.box(s.w + 0.1, 0.3, 0.6, WHITE, [0, h - 0.13, k * (hd - 0.28)]).box(0.6, 0.3, s.d + 0.1, WHITE, [k * (hw - 0.28), h - 0.13, 0]); }
      } else if (s.paint === 'floor' && s.y0 < -2.5) round(h + 0.02, 0.25, L, 0.2);
    });
  });
}

interface Kit { g: Geo; e: Geo; f: Geo; root: THREE.Group; movers: ((t: number) => void)[]; th: Theme; surface: (t: Tex, m?: Partial<THREE.MeshStandardMaterialParameters>) => THREE.Material }

/** A part that moves by itself, so it can't be joined to the rest. */
function moving(k: Kit, at: [number, number, number], build: (g: Geo, e: Geo) => void): THREE.Group {
  const g = new Geo(), e = new Geo(), o = new THREE.Group();
  build(g, e);
  const solid = g.bake(), lit = e.bake();
  if (solid.getAttribute('position')) { const m = new THREE.Mesh(solid, k.surface('plain', { roughness: 0.34 })); m.castShadow = true; o.add(m); }
  if (lit.getAttribute('position')) o.add(new THREE.Mesh(lit, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })));
  o.position.set(...at);
  k.root.add(o);
  return o;
}

function decorate(k: Kit, d: Decor) {
  const { g, e, f, th, movers } = k, L = th.light, r = rng(Math.round(d.x * 13 + d.z * 7) + 999), P = Math.PI;
  const both = (at: [number, number, number], turn: [number, number, number], s: number, fn: () => void) => g.group(at, turn, s, () => e.group(at, turn, s, fn));
  switch (d.kind) {
    case 'tower': {
      const h = d.s, w = 7 + r() * 5, tone = ['#eef3fa', '#dfe8f4', '#f7fafd', '#d3dfef'][d.v % 4];
      both([d.x, d.y, d.z], [0, d.rot, 0], 1, () => {
        const bands = (rad: number, from: number, to: number, box: boolean) => { for (let y = from; y < to; y += 2.6) if (box) g.box(rad * 2 + 0.16, 1.3, rad * 1.5 + 0.16, GLASS, [0, y, 0]); else g.tube(rad + 0.08, rad + 0.08, 1.3, GLASS, [0, y, 0], undefined, 18); };
        if (d.v % 4 === 1) { g.tube(w * 0.55, w * 0.62, h, tone, [0, h / 2, 0], undefined, 18); bands(w * 0.6, 3, h - 2, false); g.ring(w * 0.8, 0.5, WHITE, [0, h - 3, 0], undefined, 28); e.ring(w * 0.8, 0.14, L, [0, h - 2.4, 0], undefined, 28); }
        else if (d.v % 4 === 2) { for (const [x, q] of [[-w * 0.36, 1], [w * 0.4, 0.74]]) { g.soft(w * 0.6, h * q, w * 0.7, 1, tone, [x, (h * q) / 2, 0]); for (let y = 3; y < h * q - 2; y += 2.6) g.box(w * 0.6 + 0.16, 1.3, w * 0.7 - 1, GLASS, [x, y, 0]); } g.box(w * 0.8, 1.6, w * 0.4, WHITE, [0, h * 0.5, 0]); }
        else if (d.v % 4 === 3) { g.soft(w, h * 0.55, w * 0.8, 1, tone, [0, h * 0.275, 0]).soft(w * 0.7, h * 0.35, w * 0.6, 0.8, tone, [0, h * 0.7, 0]).soft(w * 0.4, h * 0.2, w * 0.4, 0.6, WHITE, [0, h * 0.94, 0]); for (let y = 3; y < h * 0.52; y += 2.6) g.box(w + 0.1, 1.3, w * 0.8 - 1.4, GLASS, [0, y, 0]); g.tube(0.1, 0.2, 7, STEEL, [0, h + 4, 0], undefined, 6); }
        else { g.soft(w, h, w * 0.8, 1.4, tone, [0, h / 2, 0]); bands(w / 2 - 0.5, 3, h - 2, true); for (const x of [-1, 1]) e.box(0.2, h - 2, 0.2, L, [x * (w / 2 + 0.02), h / 2, w * 0.4 + 0.02]); }
      });
      break;
    }
    case 'post':
      both([d.x, d.y, d.z], [0, Math.atan2(d.x, d.z), 0], d.s, () => {
        g.tube(0.34, 0.46, 0.5, WHITE, [0, 0.25, 0], undefined, 12).tube(0.1, 0.17, 6, WHITE, [0, 3.2, 0], undefined, 10).box(0.24, 0.14, 2, WHITE, [0, 6.2, -0.8]);
        e.box(0.14, 0.05, 1.7, '#fff6dd', [0, 6.11, -0.85]).ring(0.2, 0.05, L, [0, 1.3, 0], undefined, 14);
      });
      break;
    case 'planter':
      g.group([d.x, d.y, d.z], [0, 0, 0], 1, () => {
        g.tube(d.s, d.s * 0.86, 1.1, WHITE, [0, 0.55, 0], undefined, 28).tube(d.s * 0.92, d.s * 0.92, 0.1, '#6b4e3d', [0, 1.08, 0], undefined, 24);
        for (let i = 0; i < 7; i++) { const a = i * 2.4, q = d.s * (0.2 + 0.55 * r()); g.ball(0.7 + r() * 0.7, LEAF[i % 3], [Math.cos(a) * q, 1.5 + r() * 0.5, Math.sin(a) * q], [1, 0.85, 1], 1); }
        g.tube(0.12, 0.2, 2.6, '#8a6a52', [0, 2.2, 0], undefined, 8).ball(1.7, LEAF[1], [0, 4.3, 0], [1, 0.85, 1], 2).ball(1.1, LEAF[0], [0.9, 3.7, 0.4], undefined, 1);
      });
      e.ring(d.s + 0.02, 0.06, L, [d.x, d.y + 0.9, d.z], undefined, 36);
      break;
    case 'tree':
      g.group([d.x, d.y, d.z], [0, r() * 6, 0], d.s, () => { g.tube(0.1, 0.18, 2, '#8a6a52', [0, 1, 0], undefined, 8).ball(1.35, LEAF[0], [0, 2.8, 0], [1.1, 0.9, 1.1], 2).ball(0.8, LEAF[1], [0.75, 2.2, 0.3], undefined, 1).ball(0.7, LEAF[2], [-0.7, 2.3, -0.3], undefined, 1); });
      break;
    case 'halo': {
      const o = moving(k, [d.x, d.y, d.z], (a, b) => { a.ring(d.s, 0.42, WHITE, [0, 0, 0], undefined, 72); for (let i = 0; i < 6; i++) b.group([0, 0, 0], [0, (i / 6) * P * 2, 0], 1, () => b.ring(d.s - 0.42, 0.13, L, [0, 0, 0], undefined, 14, 0.72)); });
      movers.push((t) => { o.rotation.y = t * 0.16; o.position.y = d.y + Math.sin(t * 0.7) * 0.3; });
      break;
    }
    case 'gate':
      both([d.x, d.y, d.z], [0, d.rot, 0], d.s, () => {
        for (const x of [-1, 1]) { g.soft(1.4, 8.4, 2.2, 0.4, WHITE, [x * 7, 4.2, 0], [0, 0, x * 0.08]); e.box(0.14, 6, 0.1, L, [x * 6.6, 4, 1.13], [0, 0, x * 0.08]); }
        g.soft(14, 1.5, 2.2, 0.4, WHITE, [0, 8.6, 0]); e.box(11, 0.2, 0.1, L, [0, 8.2, 1.13]);
      });
      break;
    case 'dome':
      both([d.x, d.y, d.z], [0, 0, 0], d.s, () => {
        g.tube(1, 1.04, 0.3, WHITE, [0, 0.15, 0], undefined, 40).add(new THREE.SphereGeometry(0.94, 32, 12, 0, P * 2, 0, P / 2), d.v ? '#9fd0f2' : '#e3ebf6', [0, 0.28, 0], undefined, [1, 0.72, 1], true);
        for (let i = 0; i < 8; i++) g.add(new THREE.TorusGeometry(0.95, 0.018, 4, 18, P), WHITE, [0, 0.28, 0], [0, (i / 8) * P, 0], [1, 0.72, 1], true);
        e.ring(1.0, 0.018, L, [0, 0.31, 0], undefined, 48);
      });
      break;
    case 'ship': {
      const c = [th.mods[0], th.mods[1], th.mods[2], '#7b8fb0'][d.v % 4];
      const o = moving(k, [d.x, d.y, d.z], (a, b) => {
        a.loft([[-7, 0.3, 0.2, 0.7], [-5.4, 1.3, -0.5, 1.3], [-2, 1.9, -0.9, 1.7, 3.4], [3, 1.9, -0.9, 1.7, 3.4], [6, 1.4, -0.5, 1.4, 3], [7, 0.9, -0.1, 1]], WHITE);
        a.box(3.86, 0.5, 4, c, [0, 0.4, 0.4]).loft([[-5.2, 0.5, 0.9, 1.3], [-4, 0.9, 0.9, 1.9], [-2.4, 0.9, 1, 2.1]], '#3b6ea8');
        for (const x of [-1, 1]) { a.box(3, 0.24, 2.2, WHITE, [x * 2.6, 0.1, 2.6], [0, x * -0.3, 0]).tube(0.7, 0.8, 2.6, '#c9d5e6', [x * 3.6, 0.1, 3.2], [P / 2, 0, 0], 16); b.tube(0.55, 0.55, 0.1, '#8fe3ff', [x * 3.6, 0.1, 4.56], [P / 2, 0, 0], 16); }
        b.box(0.12, 0.12, 5, L, [1.94, 0.95, 0.4]).box(0.12, 0.12, 5, L, [-1.94, 0.95, 0.4]);
      });
      o.rotation.y = d.rot; o.scale.setScalar(d.s);
      movers.push((t) => { o.position.y = d.y + Math.sin(t * 0.5 + d.x) * 0.5; });
      break;
    }
    case 'balloon': {
      const c = ['#ff6a3d', '#2f7cf6', '#ffc22e', '#ff2f6d'][d.v % 4];
      const o = moving(k, [d.x, d.y, d.z], (a, b) => {
        a.loft([[-5, 0.1, -0.1, 0.1], [-4, 1.1, -1.1, 1.1], [-1.5, 1.9, -1.9, 1.9], [1.5, 1.8, -1.8, 1.8], [4, 0.9, -0.9, 0.9], [5, 0.1, -0.1, 0.1]], WHITE).box(3.7, 0.7, 2.4, c, [0, 0, 0], [0, 0, 0]).soft(0.9, 0.7, 2.4, 0.2, '#3b4b6b', [0, -2.2, -0.4]);
        for (let i = 0; i < 4; i++) a.box(0.12, 1.8, 1.5, c, [Math.sin((i * P) / 2) * 1.3, Math.cos((i * P) / 2) * 1.3, 4], [0, 0, (-i * P) / 2]);
        b.box(0.5, 0.06, 1.8, L, [0, -2.58, -0.4]);
      });
      o.rotation.y = d.rot; o.scale.setScalar(d.s);
      movers.push((t) => { o.position.y = d.y + Math.sin(t * 0.4 + d.z) * 0.8; });
      break;
    }
    case 'turbine': {
      g.tube(0.3, 0.6, 16, WHITE, [d.x, d.y + 8, d.z], undefined, 12);
      const o = moving(k, [d.x, d.y + 16, d.z], (a, b) => { a.soft(0.9, 0.9, 1.8, 0.3, WHITE, [0, 0, 0]); for (let i = 0; i < 3; i++) a.group([0, 0, -1.1], [0, 0, (i / 3) * P * 2], 1, () => a.box(0.5, 6, 0.14, WHITE, [0, 3.2, 0])); b.ball(0.3, L, [0, 0, -1.2]); });
      o.scale.setScalar(d.s); o.rotation.order = 'YXZ'; o.rotation.y = d.rot;
      movers.push((t) => { o.rotation.z = t * 0.9 + d.x; });
      break;
    }
    case 'dish': {
      g.tube(1.6, 2.1, 1.6, WHITE, [d.x, d.y + 0.8, d.z], undefined, 24);
      e.ring(1.9, 0.06, L, [d.x, d.y + 1.3, d.z], undefined, 28);
      const o = moving(k, [d.x, d.y + 1.6, d.z], (a, b) => { a.tube(0.3, 0.4, 2, STEEL, [0, 1, 0], undefined, 10).add(new THREE.SphereGeometry(2.6, 24, 8, 0, P * 2, 0, 0.95), WHITE, [0, 1.2, -0.4], [P / 2 + 0.5, 0, 0], [1, 1, 1], true).tube(0.05, 0.05, 2, STEEL, [0, 2.5, 0.9], [P / 2 + 0.5, 0, 0], 6); b.ball(0.18, L, [0, 3, 1.7]); });
      movers.push((t) => { o.rotation.y = t * 0.35; });
      break;
    }
    case 'tank':
      both([d.x, d.y, d.z], [0, 0, 0], d.s, () => { g.ball(3.6, WHITE, [0, 4.4, 0], undefined, 3).tube(4, 4, 0.5, '#c9d5e6', [0, 0.25, 0], undefined, 32); for (let i = 0; i < 6; i++) { const a = (i / 6) * P * 2; g.tube(0.16, 0.16, 4.4, STEEL, [Math.cos(a) * 3.4, 2.2, Math.sin(a) * 3.4], undefined, 8); } e.ring(3.66, 0.09, L, [0, 4.4, 0], undefined, 48); });
      break;
    case 'gantry':
      both([d.x, 0, d.z], [0, 0, 0], 1, () => {
        for (const x of [-68, 68]) { g.soft(2, 17, 2.4, 0.4, WHITE, [x, 7.5, 0]); e.box(0.16, 12, 0.16, L, [x - Math.sign(x) * 1.02, 8, 0]); }
        g.soft(138, 1.6, 2, 0.4, WHITE, [0, 16.4, 0]); e.box(130, 0.12, 0.12, L, [0, 15.56, 0]);
        const x = d.v ? -24 : 22; g.box(3, 1, 3, '#4a5875', [x, 15, 0]).tube(0.05, 0.05, 3.4, INK, [x - 1, 12.9, 0], undefined, 5).tube(0.05, 0.05, 3.4, INK, [x + 1, 12.9, 0], undefined, 5).box(7, 3, 3.4, th.mods[d.v ? 1 : 0], [x, 9.8, 0]).box(7.2, 0.3, 3.6, WHITE, [x, 11.2, 0]).box(7.2, 0.3, 3.6, WHITE, [x, 8.4, 0]);
      });
      break;
    case 'stand': {
      const crowd = ['#ff6a3d', '#2f7cf6', '#ffc22e', '#f6f9fd', '#ff2f6d', '#26334d'];
      both([d.x, d.y, d.z], [0, d.rot, 0], 1, () => {
        const s2 = Math.sign(Math.cos(d.rot) * d.z + Math.sin(d.rot) * d.x) || 1;
        for (let i = 0; i < 5; i++) {
          g.box(21, 1.5, 2, i % 2 ? '#dbe4f0' : WHITE, [0, 2 + i * 1.4, s2 * i * 2]);
          for (let q = 0; q < 14; q++) if (r() > 0.18) g.tube(0.22, 0.36, 0.95, crowd[Math.floor(r() * 6)], [-9.4 + q * 1.45, 3.2 + i * 1.4, s2 * (i * 2 + 0.2)], undefined, 6);
        }
        g.box(21.6, 0.5, 11, WHITE, [0, 15, s2 * 6], [s2 * -0.14, 0, 0]); for (const x of [-9, 9]) g.box(0.5, 13, 0.7, '#c9d5e6', [x, 8.4, s2 * 10.6]);
        e.box(20, 0.16, 0.16, L, [0, 14.1, s2 * 0.7]);
      });
      break;
    }
    case 'mesa': {
      const q = ['#dd9468', '#cf8157', '#e6a57c'];
      g.group([d.x, d.y, d.z], [0, d.rot, 0], 1, () => { let y = 0, w = d.s * 0.62; for (let i = 0; i < 6; i++) { const h = d.s * (0.14 + r() * 0.14); g.tube(w * (0.9 + r() * 0.08), w, h, q[(i + d.v) % 3], [0, y + h / 2, 0], [0, r() * 3, 0], 9); y += h; w *= 0.86 + r() * 0.12; } });
      break;
    }
    case 'cloud':
      for (let i = 0; i < 4; i++) g.ball(d.s * (0.75 - i * 0.12), WHITE, [d.x + (i - 1.5) * d.s * 0.8, d.y + (i % 2) * d.s * 0.18, d.z + (r() - 0.5) * d.s * 0.7], [1.25, 0.46, 1], 2);
      break;
    case 'line':
      f.group([d.x, d.y + 0.025, d.z], [0, d.rot, 0], 1, () => { const n = Math.round(d.v / 5); for (let i = 0; i < n; i++) f.box(2.6, 0.001, 0.28, '#ffffff', [(i + 0.5 - n / 2) * 5, 0, 0]); });
      break;
    case 'circle':
      f.add(new THREE.RingGeometry(d.v / 2 - 0.2, d.v / 2 + 0.2, 72).rotateX(-P / 2), '#ffffff', [d.x, d.y + 0.03, d.z]);
      break;
    case 'number': case 'board': k.root.add(sign(d, L)); break;
    case 'reactor':
      both([d.x, d.y, d.z], [0, 0, 0], d.s, () => {
        g.tube(1.9, 2.2, 1, WHITE, [0, 0.5, 0], undefined, 28).tube(1.7, 1.5, 0.9, WHITE, [0, 5.4, 0], undefined, 28); for (let i = 0; i < 4; i++) { const a = (i / 4) * P * 2 + 0.4; g.box(0.3, 4, 0.5, '#c9d5e6', [Math.cos(a) * 1.55, 3, Math.sin(a) * 1.55], [0, -a, 0]); }
        e.tube(0.8, 0.8, 4, L, [0, 3, 0], undefined, 20); for (const y of [1.6, 3, 4.4]) g.ring(1.15, 0.1, WHITE, [0, y, 0], undefined, 28);
      });
      break;
    case 'bubble':
      both([d.x, d.y, d.z], [0, 0, 0], d.s, () => { g.tube(6, 6.6, 1.6, WHITE, [0, 0, 0], undefined, 32).add(new THREE.SphereGeometry(5.4, 26, 10, 0, P * 2, 0, P / 2), '#a8dcf5', [0, 0.8, 0], undefined, [1, 0.9, 1], true); for (let i = 0; i < 6; i++) g.add(new THREE.TorusGeometry(5.45, 0.09, 4, 20, P), WHITE, [0, 0.8, 0], [0, (i / 6) * P, 0], [1, 0.9, 1], true); e.ring(6.1, 0.14, L, [0, 0.9, 0], undefined, 48); });
      break;
    default: break;
  }
}

/** Big numbers on the floor and lit names on the walls. */
function sign(d: Decor, light: string): THREE.Mesh {
  const floor = d.kind === 'number', c = document.createElement('canvas'), w = floor ? d.s : 15 * d.s, h = floor ? d.s : 2.6 * d.s;
  c.width = floor ? 256 : 1024; c.height = floor ? 256 : 178;
  const g = c.getContext('2d')!;
  if (!floor) { g.fillStyle = '#16213c'; g.beginPath(); g.roundRect(0, 0, c.width, c.height, 26); g.fill(); g.fillStyle = light; g.fillRect(26, c.height - 24, c.width - 52, 8); }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = floor ? 'rgba(255,255,255,.85)' : '#ffffff';
  g.font = `italic 900 ${floor ? 230 : 108}px "Saira Variable", "Arial Narrow", sans-serif`;
  g.fillText(floor ? String(d.v) : (d.text ?? ''), c.width / 2, c.height * (floor ? 0.56 : 0.5), c.width - 60);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: !floor, side: floor ? THREE.FrontSide : THREE.DoubleSide, polygonOffset: floor, polygonOffsetFactor: -2 }));
  m.rotation.order = 'YXZ';
  m.rotation.y = d.rot;
  if (floor) m.rotation.x = -Math.PI / 2;
  m.position.set(d.x, d.y + (floor ? 0.03 : h / 2 + 0.5), d.z);
  return m;
}

/** Speed pads and lift pads, with arrows that flow the way they push. */
function padMesh(a: Arena, light: string) {
  if (!a.pads.length) return null;
  const list: THREE.BufferGeometry[] = [];
  for (const p of a.pads) {
    const g = p.lift ? new THREE.CircleGeometry(2.4, 40).rotateX(-Math.PI / 2) : new THREE.PlaneGeometry(PAD.wide * 2, PAD.long * 2).rotateX(-Math.PI / 2);
    const pos = g.getAttribute('position'), l = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) l.set([pos.getX(i), -pos.getZ(i), p.lift ? 1 : 0], i * 3);
    g.setAttribute('l', new THREE.BufferAttribute(l, 3));
    list.push(g.rotateY(p.yaw).translate(p.x, p.y + 0.05, p.z));
  }
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, uniforms: { t: { value: 0 }, c: { value: new THREE.Color(light) } },
    vertexShader: 'attribute vec3 l; varying vec3 p; void main(){ p = l; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float t; uniform vec3 c; varying vec3 p;
      void main(){ vec3 dark = vec3(.055,.075,.15); float on, a = .94;
      if (p.z > .5) { float r = length(p.xy); on = smoothstep(.5,.56,fract(r*.62 + t*1.5)) * step(r, 2.15) * step(.35, r); on = max(on, smoothstep(2.18,2.24,r)); }
      else { vec2 q = p.xy; float v = q.y - abs(q.x)*.75; on = step(.5, fract(v*.55 - t*1.7)) * step(abs(q.x), ${(PAD.wide - 0.45).toFixed(2)}); on = max(on * (.35 + .65*smoothstep(-2.7,2.,q.y)), step(${(PAD.wide - 0.16).toFixed(2)}, abs(q.x))); }
      gl_FragColor = vec4(mix(dark, c, on), a);
      #include <colorspace_fragment>
      }`,
  });
  return { mesh: new THREE.Mesh(mergeGeometries(list)!, m), move: (t: number) => { m.uniforms.t.value = t; } };
}

/** Posts, trees and signs thin out into dots when the camera is right beside them, so they never hide the road. */
export const fading = { value: 1 };
function seeThrough(m: THREE.Material) {
  m.onBeforeCompile = (s) => {
    s.uniforms.fading = fading;
    s.fragmentShader = `uniform float fading;\n${s.fragmentShader}`.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      float near = smoothstep(1.4, 3.6, 1. / gl_FragCoord.w);
      if (fading > .5 && near < fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715))))) discard;`);
  };
  return m;
}

/** Daylight, a few soft clouds and a pale ringed planet. */
export function sky(a: Arena): THREE.Object3D {
  const g = new THREE.Group();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { hi: { value: new THREE.Color(a.sky.top) }, lo: { value: new THREE.Color(a.sky.low) }, sun: { value: new THREE.Color(a.sky.sun) } },
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `uniform vec3 hi, lo, sun; varying vec3 d;
      void main(){ vec3 n = normalize(d); vec3 c = mix(lo, hi, smoothstep(-.02, .62, n.y));
      vec3 f = normalize(vec3(.66,.36,-.66)), r = normalize(cross(f, vec3(0.,1.,0.))), u = cross(r, f);
      if (dot(n, f) > 0.) { vec2 q = vec2(dot(n, r), dot(n, u)); float R = .15, l = length(q);
        float lit = smoothstep(-.16, .14, dot(q, normalize(vec2(-.8,.6))) + .03);
        vec2 e = mat2(.94,.342,-.342,.94) * q; float k = length(vec2(e.x, e.y * 4.6));
        float ring = smoothstep(.2,.205,k) * (1. - smoothstep(.31,.315,k)) * (.55 + .45 * step(.5, fract(k * 34.)));
        c = mix(c, vec3(1.), .5 * lit * (1. - smoothstep(R - .002, R + .002, l)));
        c = mix(c, vec3(1.), .34 * ring * (1. - step(l, R) * step(0., e.y))); }
      float s = dot(n, normalize(vec3(-.55,.62,.5))); c = mix(c, sun, smoothstep(.9975,.9982,s)); c += sun * .22 * smoothstep(.8,1.,s);
      gl_FragColor = vec4(c,1.);
      #include <colorspace_fragment>
      }`,
  }));
  dome.renderOrder = -1;
  g.add(dome);
  const puffs = new Geo(), r = rng(a.name.length * 31);
  for (let i = 0; i < 9; i++) {
    const t = (i / 9) * Math.PI * 2 + r(), y = 62 + r() * 50, s = 8 + r() * 9;
    for (let k = 0; k < 4; k++) puffs.ball(s * (1 - k * 0.16), '#ffffff', [Math.cos(t) * 300 + (k - 1.5) * s * 1.2, y + (k % 2) * s * 0.18, Math.sin(t) * 300 + (k % 2) * s * 0.5], [1.5, 0.36, 1], 2);
  }
  g.add(new THREE.Mesh(puffs.bake(), new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false, transparent: true, opacity: 0.72 })));
  return g;
}

function beyond(th: Theme, a: Arena): { mesh: THREE.Mesh; move?: (t: number) => void } {
  const b = th.beyond, disc = new THREE.CircleGeometry(412, 48).rotateX(-Math.PI / 2);
  if (b.kind === 'ground') { const mesh = new THREE.Mesh(disc, new THREE.MeshLambertMaterial({ color: b.a })); mesh.position.y = b.y; return { mesh }; }
  const cloud = b.kind === 'cloud';
  const m = new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, fog: { value: new THREE.Color(a.sky.fog) }, a: { value: new THREE.Color(b.a) }, b: { value: new THREE.Color(b.b) } },
    vertexShader: 'varying vec3 w; varying float z; void main(){ vec4 p = modelMatrix * vec4(position,1.); w = p.xyz; vec4 v = viewMatrix * p; z = -v.z; gl_Position = projectionMatrix * v; }',
    fragmentShader: `uniform float t; uniform vec3 fog, a, b; varying vec3 w; varying float z;
      void main(){ vec2 p = w.xz * ${cloud ? '.035' : '.17'}; float s = t * ${cloud ? '.12' : '1.'};
      float k = sin(p.x*2.1 + sin(p.y*1.7 + s*.7)*1.4 + s*.5) + sin(p.y*2.6 + sin(p.x*1.3 - s*.6)*1.6 - s*.4);
      vec3 c = mix(a, b, smoothstep(-1.3,1.3,k)); ${cloud ? '' : 'c = mix(c, vec3(.86,.98,1.), .8*smoothstep(1.5,1.62,k));'}
      gl_FragColor = vec4(mix(c, fog, smoothstep(100.,340.,z)),1.);
      #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(disc, m);
  mesh.position.y = b.y;
  return { mesh, move: (t) => { m.uniforms.t.value = t; } };
}

export { shade };
