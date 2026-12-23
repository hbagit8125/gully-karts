/** Turns arena data into painted streets. All textures are drawn here in code; there are no image files. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Arena, Decor, Paint, Solid } from '../game/arena';
import { rng } from '../game/match';
import type { ArenaId } from '../game/types';
import { Geo, shade } from './geo';

type Tex = 'plaster' | 'concrete' | 'tile' | 'wood' | 'corrugated' | 'grass' | 'asphalt';
type Theme = Partial<Record<Paint, [string, Tex]>> & { houses: boolean };

const THEMES: Record<ArenaId, Theme> = {
  gully: {
    houses: true, road: ['#9c8d92', 'asphalt'], floor: ['#d8b48e', 'concrete'], roof: ['#d4693f', 'tile'], wood: ['#c08a52', 'wood'], trim: ['#fbeedb', 'plaster'],
    wallA: ['#2fb3a8', 'plaster'], wallB: ['#ef6f91', 'plaster'], wallC: ['#f7c13d', 'plaster'], metal: ['#9fb0b8', 'corrugated'],
  },
  terrace: {
    houses: true, floor: ['#d97b58', 'tile'], roof: ['#a58ad6', 'tile'], wood: ['#a86b3d', 'wood'], trim: ['#ffe9cf', 'plaster'],
    wallA: ['#37a6a0', 'plaster'], wallB: ['#f2b13c', 'plaster'], wallC: ['#e4587f', 'plaster'], road: ['#d97b58', 'tile'], metal: ['#9fb0b8', 'corrugated'],
  },
  harbour: {
    houses: false, floor: ['#b9c6bd', 'concrete'], road: ['#b9c6bd', 'concrete'], roof: ['#d4693f', 'tile'], wood: ['#c79358', 'wood'], trim: ['#fff1d8', 'plaster'],
    wallA: ['#e8503f', 'corrugated'], wallB: ['#f5b531', 'corrugated'], wallC: ['#2b8fb8', 'corrugated'], metal: ['#8799a3', 'corrugated'],
  },
  maidan: {
    houses: true, floor: ['#e2bd8b', 'concrete'], road: ['#e2bd8b', 'concrete'], grass: ['#8cbc58', 'grass'], roof: ['#d4693f', 'tile'], wood: ['#c08a52', 'wood'], trim: ['#fff0dc', 'plaster'],
    wallA: ['#c94f3a', 'plaster'], wallB: ['#f2a53c', 'plaster'], wallC: ['#e5668a', 'plaster'], metal: ['#9fb0b8', 'corrugated'],
  },
  tea: {
    houses: true, floor: ['#cfa577', 'concrete'], road: ['#c79a6c', 'concrete'], grass: ['#7fb650', 'grass'], hedge: ['#3d8a41', 'grass'], roof: ['#d4693f', 'tile'], wood: ['#a9744a', 'wood'], trim: ['#fff0dc', 'plaster'],
    wallA: ['#e9e4d2', 'corrugated'], wallB: ['#c9b79c', 'plaster'], wallC: ['#b7a48b', 'plaster'], metal: ['#9fb0b8', 'corrugated'],
  },
  backwater: {
    houses: true, floor: ['#e6c896', 'concrete'], road: ['#e6c896', 'concrete'], grass: ['#86b954', 'grass'], roof: ['#d4693f', 'tile'], wood: ['#b98251', 'wood'], trim: ['#fff0dc', 'plaster'],
    wallA: ['#2fa79c', 'plaster'], wallB: ['#f2b13c', 'plaster'], wallC: ['#e5668a', 'plaster'], metal: ['#9fb0b8', 'corrugated'],
  },
};

const HOUSE = ['#ef6f91', '#2fb3a8', '#f7c13d', '#8f7bd0', '#f08a4b'];
const LEAF = '#2f9a56';

const textures = new Map<Tex, THREE.Texture>();
/** Pale, near-white surfaces eight metres across; the paint colour multiplies on top. */
function texture(kind: Tex): THREE.Texture {
  const had = textures.get(kind);
  if (had) return had;
  const S = 512, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!, r = rng(kind.length * 77);
  g.fillStyle = '#fff';
  g.fillRect(0, 0, S, S);
  const line = (x: number, y: number, w: number, h: number, a: number) => { g.fillStyle = `rgba(60,30,50,${a})`; g.fillRect(x, y, w, h); };
  if (kind === 'plaster' || kind === 'concrete') {
    for (let i = 0; i < 46; i++) {
      const x = r() * S, y = r() * S, q = 20 + r() * 70;
      for (const [ox, oy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) {
        const w = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, q);
        w.addColorStop(0, `rgba(80,45,60,${kind === 'plaster' ? 0.05 : 0.085})`);
        w.addColorStop(1, 'rgba(80,45,60,0)');
        g.fillStyle = w;
        g.fillRect(x + ox - q, y + oy - q, q * 2, q * 2);
      }
    }
    if (kind === 'concrete') {
      for (let i = 0; i < 900; i++) line(r() * S, r() * S, 1 + r() * 2, 1 + r() * 2, 0.05 + r() * 0.08);
      line(0, 0, S, 3, 0.14); line(0, 0, 3, S, 0.14); line(S / 2, 0, 2, S, 0.08); line(0, S / 2, S, 2, 0.08);
    }
  } else if (kind === 'asphalt') {
    // Fine grit, a few patched squares and hairline cracks.
    for (let i = 0; i < 5200; i++) line(r() * S, r() * S, 1 + r() * 1.6, 1 + r() * 1.6, 0.05 + r() * 0.13);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(255,255,255,${0.2 + r() * 0.4})`; g.fillRect(r() * S, r() * S, 1.5, 1.5); }
    for (let i = 0; i < 3; i++) line(r() * S * 0.7, r() * S * 0.7, 60 + r() * 90, 50 + r() * 70, 0.07);
    g.strokeStyle = 'rgba(60,30,50,.2)'; g.lineWidth = 1.4;
    for (let i = 0; i < 4; i++) { let x = r() * S, y = r() * S; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 9; k++) { x += (r() - 0.4) * 40; y += (r() - 0.5) * 44; g.lineTo(x, y); } g.stroke(); }
  } else if (kind === 'grass') {
    for (let i = 0; i < 60; i++) {
      const x = r() * S, y = r() * S, q = 24 + r() * 60;
      for (const [ox, oy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) { const w = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, q); w.addColorStop(0, 'rgba(40,70,20,.12)'); w.addColorStop(1, 'rgba(40,70,20,0)'); g.fillStyle = w; g.fillRect(x + ox - q, y + oy - q, q * 2, q * 2); }
    }
    g.lineCap = 'round';
    for (let i = 0; i < 2600; i++) { const x = r() * S, y = r() * S; g.strokeStyle = i % 3 ? `rgba(30,80,20,${0.1 + r() * 0.14})` : `rgba(255,255,220,${0.2 + r() * 0.25})`; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 5, y - 5 - r() * 7); g.stroke(); }
  } else if (kind === 'tile') {
    const n = 8, t = S / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { line(i * t, j * t, t, t, r() * 0.09); line(i * t, j * t, t, 3, 0.2); line(i * t, j * t, 3, t, 0.2); }
  } else if (kind === 'wood') {
    const n = 12, t = S / n;
    for (let j = 0; j < n; j++) {
      line(0, j * t, S, t, r() * 0.14); line(0, j * t, S, 4, 0.34);
      for (let k = 0; k < 5; k++) line(r() * S, j * t + 6 + r() * (t - 10), 40 + r() * 120, 1.5, 0.12);
      const x = ((j * 5) % 8) * 64; line(x, j * t, 3, t, 0.3);
    }
  } else {
    const n = 32, t = S / n;
    for (let i = 0; i < n; i++) { line(i * t, 0, t * 0.35, S, 0.2); line(i * t + t * 0.35, 0, t * 0.2, S, 0.07); }
    for (let i = 0; i < 40; i++) line(r() * S, r() * S, 6 + r() * 10, 2, 0.06);
  }
  const x = new THREE.CanvasTexture(c);
  x.colorSpace = THREE.SRGBColorSpace;
  x.wrapS = x.wrapT = THREE.RepeatWrapping;
  x.anisotropy = 8;
  x.userData.shared = true;
  textures.set(kind, x);
  return x;
}

function solidGeometry(s: Solid): THREE.BufferGeometry {
  const h = s.y1 - s.y0;
  let g: THREE.BufferGeometry = s.kind === 'mound' ? new THREE.CylinderGeometry(s.d / 2, s.w / 2, h, 30, 1) : new THREE.BoxGeometry(s.w, h, s.d);
  if (s.kind === 'ramp') {
    // Squash the low end of a box down to the ground to make a wedge.
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0 && p.getZ(i) > 0) p.setY(i, -h / 2 + 0.02);
  }
  g = g.toNonIndexed();
  g.computeVertexNormals();
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i));
    const x = p.getX(i), y = p.getY(i) + h / 2 + s.y0, z = p.getZ(i);
    if (ny > 0.4) uv.setXY(i, (x + s.x) / 8, (z + s.z) / 8);
    else uv.setXY(i, (nx > 0.5 ? z + s.z : x + s.x) / 8, y / 8);
  }
  g.rotateY(s.rot);
  g.translate(s.x, s.y0 + h / 2, s.z);
  return g;
}

export interface World {
  root: THREE.Group;
  /** Things that move: bulbs twinkling, water, laundry. */
  animate: (t: number) => void;
}

export function buildWorld(a: Arena, shadows: boolean): World {
  const root = new THREE.Group(), theme = THEMES[a.id];
  const byTex = new Map<Tex, THREE.BufferGeometry[]>();
  const props = new Geo();
  const col = new THREE.Color();
  for (const s of a.solids) {
    if (s.paint === 'none') continue;
    const [hex, tex] = theme[s.paint] ?? ['#cccccc', 'plaster'];
    const g = solidGeometry(s), n = g.getAttribute('position').count, arr = new Float32Array(n * 3), norm = g.getAttribute('normal');
    for (let i = 0; i < n; i++) {
      // Tops a little lighter, and the sides of floors darker, so edges read clearly.
      const up = norm.getY(i);
      col.set(hex);
      if (up < 0.4 && ['floor', 'roof', 'road', 'grass'].includes(s.paint)) col.multiplyScalar(0.72);
      // Slopes a shade apart from the flat, so a hill can be read from a distance.
      else if (up > 0.4 && up < 0.995 && s.paint === 'grass') col.multiplyScalar(0.9);
      arr.set([col.r, col.g, col.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    if (!byTex.has(tex)) byTex.set(tex, []);
    byTex.get(tex)!.push(g);
    dress(props, s, hex, theme);
  }
  for (const [tex, list] of byTex) {
    const m = new THREE.Mesh(mergeGeometries(list)!, new THREE.MeshLambertMaterial({ map: texture(tex), vertexColors: true }));
    list.forEach((g) => g.dispose());
    m.castShadow = m.receiveShadow = shadows;
    root.add(m);
  }

  const bulbs: THREE.Vector3[] = [], movers: ((t: number) => void)[] = [];
  for (const d of a.decor) decorate(props, d, bulbs, root, movers);
  for (const p of a.pads) props.group([p.x, p.y + 0.02, p.z], [0, p.yaw, 0], 1, () => {
    props.box(3.4, 0.05, 4, '#4a2350', [0, 0, 0]);
    for (const z of [1.1, 0, -1.1]) props.box(1.7, 0.05, 0.42, '#ffb81f', [-0.55, 0.03, z], [0, 0.62, 0]).box(1.7, 0.05, 0.42, '#ffb81f', [0.55, 0.03, z], [0, -0.62, 0]);
  });
  const pm = new THREE.Mesh(props.bake(), seeThrough(new THREE.MeshLambertMaterial({ vertexColors: true })));
  pm.castShadow = pm.receiveShadow = shadows;
  root.add(pm);

  if (bulbs.length) {
    const im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.16, 0), new THREE.MeshBasicMaterial(), bulbs.length);
    const m = new THREE.Matrix4(), shades = ['#ffe08a', '#ff9db5', '#9af0e4', '#ffd05c'].map((h) => new THREE.Color(h));
    bulbs.forEach((b, i) => { im.setMatrixAt(i, m.makeTranslation(b)); im.setColorAt(i, shades[i % 4]); });
    root.add(im);
    let step = -1;
    movers.push((t) => {
      const s = Math.floor(t * 2);
      if (s === step) return;
      step = s;
      for (let i = 0; i < bulbs.length; i++) im.setColorAt(i, col.copy(shades[i % 4]).multiplyScalar((i + s) % 4 === 0 ? 0.6 : 1));
      im.instanceColor!.needsUpdate = true;
    });
  }
  root.add(sky(a), groundArt(a));
  if (a.id === 'harbour' || a.id === 'backwater') { const w = water(a); root.add(w.mesh); movers.push(w.move); }
  const beyond = ({ gully: '#c99f7b', maidan: '#c8b27c', tea: '#86b660' } as Partial<Record<ArenaId, string>>)[a.id];
  if (beyond) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(290, 40).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: beyond }));
    m.position.y = -0.4;
    root.add(m);
  }
  return { root, animate: (t) => { for (const f of movers) f(t); } };
}

/** Dado bands, parapets, windows and doors on houses; frames on containers. */
function dress(g: Geo, s: Solid, hex: string, theme: Theme) {
  const h = s.y1 - s.y0, wall = s.paint.startsWith('wall');
  if (s.paint === 'wood' && s.kind === 'box' && s.w * s.d > 60) {
    // Posts and side beams under decks and bridges.
    const f = shade(hex, -0.16);
    g.group([s.x, s.y1, s.z], [0, s.rot, 0], 1, () => { for (const k of [-1, 1]) g.box(s.w > s.d ? s.w : 0.25, 0.34, s.w > s.d ? 0.25 : s.d, f, s.w > s.d ? [0, -0.2, k * s.d / 2] : [k * s.w / 2, -0.2, 0]); });
  }
  if (!wall || s.kind !== 'box') return;
  g.group([s.x, s.y0, s.z], [0, s.rot, 0], 1, () => {
    if (!theme.houses) {
      const f = shade(hex, -0.13);
      if (s.d < 2 || s.w < 2) { g.box(s.w + 0.1, 0.25, s.d + 0.1, f, [0, h, 0]); return; }
      for (let y = 0; y < h - 0.5; y += 2.8) {
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(0.26, 2.8, 0.26, f, [sx * (s.w / 2), y + 1.4, sz * (s.d / 2)]);
        for (const e of [0.12, 2.68]) for (const k of [-1, 1]) g.box(s.w + 0.2, 0.22, 0.24, f, [0, y + e, k * (s.d / 2)]).box(0.24, 0.22, s.d + 0.2, f, [k * (s.w / 2), y + e, 0]);
        for (const x of [-0.8, 0.8]) g.box(0.1, 2.3, 0.1, '#f3e6ee', [x, y + 1.4, s.d / 2 + 0.12]);
      }
      return;
    }
    const cap = h > 2.4 ? '#fff0dc' : shade(hex, -0.14);
    g.box(s.w + 0.3, 0.22, s.d + 0.3, cap, [0, h + 0.02, 0]);
    if (h < 2) return;
    g.box(s.w + 0.08, 0.95, s.d + 0.08, shade(hex, -0.17), [0, 0.475, 0]).box(s.w + 0.1, 0.1, s.d + 0.1, '#fff0dc', [0, 0.98, 0]);
    if (h < 3.5) return;
    // Openings along each side.
    const frame = '#fff0dc', trim = HOUSE[Math.abs(Math.round(s.x + s.z)) % HOUSE.length];
    for (const [len, off, turn] of [[s.w, s.d / 2, 0], [s.w, s.d / 2, Math.PI], [s.d, s.w / 2, Math.PI / 2], [s.d, s.w / 2, -Math.PI / 2]] as const) {
      g.group([0, 0, 0], [0, turn, 0], 1, () => {
        const n = Math.floor(len / 3.6);
        for (let i = 0; i < n; i++) {
          const x = (i - (n - 1) / 2) * 3.4;
          if (i === n >> 1 && turn === 0) {
            g.box(1.5, 2.4, 0.16, frame, [x, 1.2, off]).box(1.2, 2.2, 0.2, '#5a2a4e', [x, 1.1, off]).box(0.12, 0.12, 0.3, '#ffb81f', [x + 0.4, 1.1, off]);
          } else {
            g.box(1.5, 1.4, 0.16, frame, [x, 2.4, off]).box(1.2, 1.1, 0.2, '#4b2a63', [x, 2.4, off]);
            g.box(0.5, 1.25, 0.08, trim, [x - 1, 2.4, off + 0.07]).box(0.5, 1.25, 0.08, trim, [x + 1, 2.4, off + 0.07]);
            g.box(1.9, 0.12, 0.4, frame, [x, 3.22, off + 0.12]);
          }
          if (h > 5.5) g.box(1.2, 0.9, 0.16, frame, [x, 4.7, off]).box(0.95, 0.68, 0.2, '#4b2a63', [x, 4.7, off]);
        }
      });
    }
  });
}

function decorate(g: Geo, d: Decor, bulbs: THREE.Vector3[], root: THREE.Group, movers: ((t: number) => void)[]) {
  g.group([d.x, d.y, d.z], [0, d.rot, 0], d.s, () => {
    switch (d.kind) {
      case 'palm': {
        const lean = 0.09;
        for (let i = 0; i < 6; i++) g.tube(0.17 - i * 0.012, 0.2 - i * 0.012, 0.95, i % 2 ? '#a3744d' : '#8d6140', [i * i * lean * 0.12, 0.45 + i * 0.9, 0], [0, 0, -lean * i * 0.4], 7);
        const tx = 0.4, ty = 5.5;
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2, c = i % 2 ? LEAF : '#46b268';
          g.group([tx, ty, 0], [0, a, 0], 1, () => {
            g.box(1.5, 0.07, 0.62, c, [0.75, 0.18, 0], [0, 0, 0.18]).box(1.4, 0.07, 0.5, c, [2.05, 0.06, 0], [0, 0, -0.36]).box(0.9, 0.06, 0.3, c, [2.95, -0.55, 0], [0, 0, -0.85]);
          });
        }
        for (let i = 0; i < 4; i++) g.ball(0.24, '#7a4a28', [tx + Math.cos(i * 1.7) * 0.32, ty - 0.2, Math.sin(i * 1.7) * 0.32]);
        break;
      }
      case 'tank': {
        g.box(2, 0.3, 2, '#f1dfd0', [0, 0.35, 0]);
        for (const [x, z] of [[-0.8, -0.8], [0.8, 0.8], [-0.8, 0.8], [0.8, -0.8]]) g.box(0.2, 0.4, 0.2, '#b69a94', [x, 0.2, z]);
        for (let i = 0; i < 4; i++) g.tube(0.95, 0.95, 0.36, i % 2 ? '#3a2144' : '#4a2c55', [0, 0.7 + i * 0.38, 0], [0, 0, 0], 14);
        g.tube(0.4, 0.95, 0.35, '#4a2c55', [0, 2.35, 0], [0, 0, 0], 14).tube(0.36, 0.36, 0.14, '#3a2144', [0, 2.55, 0], [0, 0, 0], 12);
        break;
      }
      case 'awning': {
        const [a, b] = [['#e4405f', '#fff0dc'], ['#1f9d92', '#fff0dc'], ['#f29b1d', '#fff0dc']][d.v % 3];
        for (let i = 0; i < 8; i++) g.box(0.75, 0.08, 1.7, i % 2 ? b : a, [(i - 3.5) * 0.75, 0, 0.75], [0.38, 0, 0]).box(0.75, 0.3, 0.06, i % 2 ? b : a, [(i - 3.5) * 0.75, -0.44, 1.52]);
        break;
      }
      case 'bulbs': case 'bunting': {
        const n = Math.round(d.v / (d.kind === 'bulbs' ? 1.3 : 1.5)), cloth = ['#ff5f7e', '#ffc93d', '#22b5aa', '#fff0dc', '#9a7ce0'];
        let last: [number, number] | null = null;
        for (let i = 0; i <= n; i++) {
          const u = i / n, x = (u - 0.5) * d.v, y = -Math.sin(u * Math.PI) * d.v * 0.045 - Math.abs(Math.sin(u * Math.PI * 3)) * 0.3;
          if (last) { const lx = x - last[0], ly = y - last[1]; g.box(Math.hypot(lx, ly), 0.04, 0.04, '#4a2c55', [(x + last[0]) / 2, (y + last[1]) / 2, 0], [0, 0, Math.atan2(ly, lx)]); }
          last = [x, y];
          if (d.kind === 'bulbs') bulbs.push(new THREE.Vector3(x, y - 0.2, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), d.rot).add(new THREE.Vector3(d.x, d.y, d.z)));
          else if (i < n) g.add(new THREE.ConeGeometry(0.46, 0.85, 3).scale(1, 1, 0.12), cloth[i % 5], [x + 0.7, y - 0.42, 0], [Math.PI, 0, 0]);
        }
        break;
      }
      case 'laundry': {
        g.box(0.14, d.y, 0.14, '#8d6140', [-d.v / 2, -d.y / 2, 0]).box(0.14, d.y, 0.14, '#8d6140', [d.v / 2, -d.y / 2, 0]).box(d.v, 0.05, 0.05, '#4a2c55', [0, 0, 0]);
        const cloth = ['#ff7d98', '#fff3e4', '#36b9ae', '#ffd25e', '#8f7bd0', '#ff9a5a'];
        for (let i = 0, x = -d.v / 2 + 1; x < d.v / 2 - 1; i++) {
          const w = 0.9 + ((i * 7) % 4) * 0.28, h = 0.9 + ((i * 5) % 3) * 0.4;
          const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(0, -h / 2, 0), new THREE.MeshLambertMaterial({ color: cloth[(i + Math.abs(Math.round(d.z))) % 6], side: THREE.DoubleSide }));
          m.position.set(x + w / 2, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), d.rot).add(new THREE.Vector3(d.x, d.y, d.z));
          m.rotation.y = d.rot;
          root.add(m);
          const k = i;
          movers.push((t) => { m.rotation.x = Math.sin(t * 1.6 + k * 0.9) * 0.18; });
          x += w + 0.25;
        }
        break;
      }
      case 'sign': root.add(sign(d.text ?? '', '#2f7a4d', '#fff0dc', 9, 1.6, d, 0, 0)); break;
      case 'pole': {
        g.tube(0.12, 0.17, 7, '#6d4a5e', [0, 3.5, 0], undefined, 8).box(1.9, 0.12, 0.12, '#6d4a5e', [0, 6.4, 0]).box(1.3, 0.1, 0.1, '#6d4a5e', [0, 5.8, 0]);
        g.tube(0.28, 0.12, 0.3, '#ffe6a6', [0.95, 6.2, 0], undefined, 8);
        break;
      }
      case 'stall': {
        g.box(4.6, 1.1, 1.4, '#8d4f2c', [0, 0.55, 0]).box(4.8, 0.14, 1.7, '#fff0dc', [0, 1.15, 0]).box(4.6, 2.4, 0.15, d.v ? '#2b8fb8' : '#1f9d92', [0, 1.9, -0.9]);
        for (const x of [-2.3, 2.3]) g.box(0.14, 3.2, 0.14, '#5a2a4e', [x, 1.6, 0.7]).box(0.14, 3.2, 0.14, '#5a2a4e', [x, 1.6, -0.9]);
        for (let i = 0; i < 6; i++) g.box(0.82, 0.09, 2.7, i % 2 ? '#fff0dc' : d.v ? '#f29b1d' : '#e4405f', [(i - 2.5) * 0.82, 3.2, 0.1], [0.12, 0, 0]);
        if (d.v) for (let i = 0; i < 4; i++) g.add(new THREE.TorusGeometry(0.42, 0.17, 6, 12), '#3a2144', [-1.6 + i * 0.9, 1.65, 0], [Math.PI / 2 - 1.1, 0, 0]);
        else { g.tube(0.3, 0.36, 0.7, '#c9d3d9', [-1.4, 1.55, 0], undefined, 12).tube(0.1, 0.1, 0.2, '#3a2144', [-1.4, 2, 0]); for (let i = 0; i < 5; i++) g.tube(0.11, 0.08, 0.26, '#e08a3c', [-0.3 + i * 0.36, 1.35, 0.25], undefined, 8); }
        root.add(sign(d.text ?? '', d.v ? '#ffb81f' : '#ffffff', d.v ? '#2b1030' : '#d42e50', 4.4, 0.9, d, 3.75, 1.35));
        break;
      }
      case 'boat': {
        const c = ['#1f9d92', '#e4405f', '#f29b1d'][d.v % 3];
        g.box(3, 1.2, 8, c, [0, 0.3, 0]).add(new THREE.ConeGeometry(2.12, 3, 4).rotateY(Math.PI / 4).scale(1, 1, 0.42), c, [0, 0.44, -5.4], [-Math.PI / 2, 0, 0]);
        g.box(3.2, 0.2, 8.2, '#fff0dc', [0, 0.95, 0]).box(2.2, 1.7, 2.6, '#fff0dc', [0, 1.8, 1.8]).box(2.5, 0.2, 3, c, [0, 2.7, 1.8]).box(1.7, 0.7, 2.7, '#4b2a63', [0, 2, 1.8]).tube(0.09, 0.09, 4.4, '#6d4a5e', [0, 3, -1.6]);
        break;
      }
      case 'crane': {
        const y = '#f5b531';
        g.box(1.2, 14, 1.2, y, [0, 7, 0]).box(2.6, 2, 2.4, '#fff0dc', [0, 14.4, 0]).box(1, 1, 20, y, [0, 15.8, -6]).box(1.6, 1.4, 2.4, '#5a2a4e', [0, 15.2, 5]).box(0.1, 6, 0.1, '#4a2c55', [0, 12.4, -13]).box(3, 1.4, 1.4, '#2b8fb8', [0, 9, -13]);
        break;
      }
      case 'lighthouse': {
        for (let i = 0; i < 6; i++) g.tube(2.6 - i * 0.24, 2.84 - i * 0.24, 3, i % 2 ? '#fff0dc' : '#e8503f', [0, 1.5 + i * 3, 0], undefined, 14);
        g.tube(1.7, 1.7, 0.4, '#5a2a4e', [0, 18.2, 0], undefined, 14).tube(1, 1, 1.8, '#ffe6a6', [0, 19.2, 0], undefined, 10).tube(0.1, 1.4, 1.2, '#e8503f', [0, 20.7, 0], undefined, 14).ball(10, '#7f9a72', [0, -7.5, 0], [1.3, 0.8, 1.2]);
        break;
      }
      case 'dish': g.tube(0.1, 0.14, 1.2, '#b69a94', [0, 0.6, 0]).add(new THREE.SphereGeometry(1.1, 12, 5, 0, Math.PI * 2, 0, 1), '#fff0dc', [0, 0.8, 0.3], [-0.9, 0, 0]).tube(0.03, 0.03, 1, '#5a2a4e', [0, 1.5, 0.4], [0.7, 0, 0]); break;
      case 'pots': for (let i = 0; i < 4; i++) { const x = (i - 1.5) * 1.1; g.tube(0.42, 0.28, 0.65, i % 2 ? '#d4693f' : '#b9512f', [x, 0.33, 0], undefined, 9).ball(0.5, i % 2 ? LEAF : '#56bd70', [x, 0.98, 0], [1, 0.85, 1]).ball(0.13, ['#ff5f7e', '#ffc93d', '#fff', '#ff9a5a'][i], [x + 0.25, 1.25, 0.25]).ball(0.12, ['#ff5f7e', '#ffc93d', '#fff', '#ff9a5a'][i], [x - 0.2, 1.3, 0.1]); } break;
      case 'building': {
        const c = HOUSE[d.v % 5], s = d.s, k = 1 / s; // undo the group scale: s here is a height
        g.group([0, 0, 0], [0, 0, 0], k, () => {
          g.box(12, s, 13, c, [0, s / 2, 0]).box(12.5, 0.6, 13.5, '#fff0dc', [0, s, 0]).box(4, 2.4, 4, shade(c, -0.1), [2, s + 1.2, 1]);
          for (let y = 3; y < s - 1; y += 3.4) for (let i = -1; i <= 1; i++) for (const t of [0, 1, 2, 3]) g.group([0, y, 0], [0, (t * Math.PI) / 2, 0], 1, () => { g.box(1.7, 1.6, 0.1, '#4b2a63', [i * 3.6, 0, t % 2 ? 6.02 : 6.52]); });
        });
        break;
      }
      case 'line': g.box(d.v, 0.02, 0.24, '#f7efe4', [0, 0.015, 0]); break;
      case 'dash': for (let x = -d.v / 2 + 1; x < d.v / 2; x += 4) g.box(2, 0.02, 0.24, '#ffc93d', [x, 0.015, 0]); break;
      case 'zebra': for (let i = 0; i < 9; i++) g.box(3.4, 0.02, 0.7, '#f7efe4', [0, 0.015, (i - 4) * (d.v / 9)]); break;
      case 'tyres': for (const e of [-0.8, 0.8]) for (let i = 0; i < 7; i++) { const a = (i / 7 - 0.5) * 1.1; g.box(d.v / 6.4, 0.012, 0.28, '#5f5163', [Math.sin(a) * d.v * 0.9, 0.01, (1 - Math.cos(a)) * d.v * 0.9 + e], [0, -a, 0]); } break;
      case 'lamp': {
        g.tube(0.12, 0.18, 6.4, '#5b4668', [0, 3.2, 0], undefined, 8).box(1.7, 0.12, 0.14, '#5b4668', [0.7, 6.3, 0], [0, 0, 0.1]).soft(0.9, 0.2, 0.34, 0.08, '#ffe6a6', [1.4, 6.3, 0]).tube(0.3, 0.36, 0.5, '#46345a', [0, 0.25, 0], undefined, 8);
        break;
      }
      case 'rail': {
        const n = Math.max(2, Math.round(d.v / 2.6));
        for (let i = 0; i <= n; i++) g.box(0.16, 1, 0.16, '#8a5a36', [(i / n - 0.5) * d.v, 0.5, 0]);
        for (const y of [0.55, 0.95]) g.box(d.v, 0.1, 0.12, '#a9744a', [0, y, 0]);
        break;
      }
      case 'bus': {
        const c = d.v ? '#2b8fb8' : '#e4405f';
        g.soft(9, 2.1, 2.8, 0.3, c, [0, 1.55, 0]).soft(8.8, 0.4, 2.7, 0.2, '#fff0dc', [0, 2.85, 0]).box(8.2, 0.75, 2.86, '#3f2a55', [0.1, 2.1, 0]).box(9.04, 0.2, 2.84, '#ffc93d', [0, 1.35, 0]);
        for (let x = -3.4; x <= 3.5; x += 1.7) g.box(0.16, 0.8, 2.9, c, [x, 2.1, 0]);
        for (const x of [-2.9, 2.9]) for (const z of [-1.25, 1.25]) g.tube(0.52, 0.52, 0.36, '#2f2238', [x, 0.52, z], [Math.PI / 2, 0, 0], 14).tube(0.24, 0.24, 0.4, '#d9cede', [x, 0.52, z], [Math.PI / 2, 0, 0], 8);
        for (const z of [-0.9, 0.9]) g.ball(0.17, '#fff3c4', [4.5, 1, z], undefined, 2);
        g.box(2.4, 0.5, 1.8, '#8d6140', [-1.5, 3.2, 0]);
        break;
      }
      case 'elephant': {
        // Dressed for the festival: gold forehead plate, bells and a silk umbrella.
        const k = '#6f6472', dk = '#5d5362', gold = '#f2b632';
        g.soft(2.3, 2.1, 3.4, 0.7, k, [0, 2.35, 0.35]).soft(1.7, 1.7, 1.5, 0.55, k, [0, 2.95, -1.75]);
        for (const x of [-0.75, 0.75]) for (const z of [-0.7, 1.45]) g.tube(0.36, 0.4, 1.5, dk, [x, 0.75, z], undefined, 10).tube(0.43, 0.43, 0.14, gold, [x, 0.4, z], undefined, 10);
        for (let i = 0; i < 6; i++) g.tube(0.34 - i * 0.035, 0.37 - i * 0.035, 0.46, k, [0, 2.5 - i * 0.4, -2.45 - Math.sin(i * 0.55) * 0.35], [-0.12 + i * 0.1, 0, 0], 9);
        for (const x of [-1, 1]) g.soft(0.14, 1.5, 1.2, 0.07, dk, [x * 1.05, 2.95, -1.5], [0, x * 0.5, 0]).tube(0.05, 0.1, 1.1, '#fff6e6', [x * 0.45, 2.1, -2.75], [-1.05, 0, x * 0.12], 7).ball(0.09, '#2b1030', [x * 0.62, 3.15, -2.42]);
        g.soft(0.95, 1.7, 0.16, 0.07, gold, [0, 3.05, -2.55], [0.1, 0, 0]).soft(2.42, 0.9, 2.2, 0.2, d.v % 18 ? '#e4405f' : '#7b3fc4', [0, 2.95, 0.4]).box(2.46, 0.14, 2.24, gold, [0, 2.52, 0.4]);
        for (let i = 0; i < 5; i++) g.ball(0.12, '#e4405f', [0, 3.6 - i * 0.28, -2.68]);
        const u = ['#ec3f93', '#1f9d92', '#ffb81f'][d.v % 3];
        g.tube(0.05, 0.05, 2.2, '#d9b05a', [0, 4.4, 0.5], undefined, 6).add(new THREE.ConeGeometry(1.5, 0.8, 14), u, [0, 5.6, 0.5]).tube(1.5, 1.5, 0.22, gold, [0, 5.14, 0.5], undefined, 14).ball(0.14, gold, [0, 6.05, 0.5]);
        break;
      }
      case 'umbrella': {
        const u = [['#ec3f93', '#ffd25e'], ['#1f9d92', '#fff0dc'], ['#ff7a3d', '#fff0dc']][d.v % 3];
        g.tube(0.1, 0.12, 4.6, '#d9b05a', [0, 2.3, 0], undefined, 8);
        for (let i = 0; i < 3; i++) g.add(new THREE.ConeGeometry(2.2 - i * 0.6, 1, 16), u[i % 2], [0, 4.4 + i * 0.75, 0]).tube(2.2 - i * 0.6, 2.2 - i * 0.6, 0.24, u[(i + 1) % 2], [0, 3.84 + i * 0.75, 0], undefined, 16);
        break;
      }
      case 'canopy': {
        for (let i = 0; i < 3; i++) g.box(19 - i * 5, 0.5, 14 - i * 4, i % 2 ? '#e4405f' : '#ffc93d', [0, 0.3 + i * 0.9, 0]).box(18 - i * 5, 0.6, 13 - i * 4, '#c94f3a', [0, 0.75 + i * 0.9, 0]);
        g.tube(0.1, 0.5, 1.4, '#f2b632', [0, 3.6, 0], undefined, 10).ball(0.3, '#f2b632', [0, 4.4, 0], undefined, 2);
        for (let i = -4; i <= 4; i++) for (const z of [-7, 7]) g.ball(0.26, i % 2 ? '#ff7a3d' : '#ffc93d', [i * 2.1, -0.1 - (4 - Math.abs(i)) * 0.12, z]);
        break;
      }
      case 'arch': {
        for (const x of [-6, 6]) g.box(1.4, 8, 1.4, '#ffc93d', [x, 4, 0]).box(1.7, 0.4, 1.7, '#e4405f', [x, 6, 0]).ball(0.6, '#e4405f', [x, 8.6, 0], undefined, 2);
        g.box(14, 1.8, 1, '#7b3fc4', [0, 8.4, 0]);
        for (let i = 0; i < 9; i++) g.ball(0.34, i % 2 ? '#ffd25e' : '#ff9db5', [(i - 4) * 1.45, 9.6 + Math.cos((i - 4) * 0.4) * 0.8, 0]);
        root.add(sign('POORAM', '#7b3fc4', '#ffd25e', 9, 1.5, d, 8.4, 0.54));
        break;
      }
      case 'ferris': {
        const wheel = new Geo(), R = 13;
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2, x = Math.cos(a) * R, y = Math.sin(a) * R, n = a + Math.PI / 12;
          for (const z of [-1.4, 1.4]) wheel.box(R, 0.2, 0.2, '#fff0dc', [x / 2, y / 2, z], [0, 0, a]).box(R * 0.53, 0.28, 0.28, '#ffc93d', [Math.cos(n) * R * 0.966, Math.sin(n) * R * 0.966, z], [0, 0, n + Math.PI / 2]);
          wheel.box(0.2, 0.2, 2.8, '#b9a7ba', [x, y, 0]).soft(1.9, 1.7, 1.9, 0.3, ['#e4405f', '#1f9d92', '#ff7a3d', '#7b3fc4'][i % 4], [x, y - 1.2, 0]);
        }
        for (const z of [-2.4, 2.4]) for (const x of [-1, 1]) g.box(0.6, 17, 0.5, '#5b4668', [x * 3.6, 7.4, z], [0, 0, x * 0.45]);
        const m = new THREE.Mesh(wheel.bake(), new THREE.MeshLambertMaterial({ vertexColors: true })), at = new THREE.Group();
        at.position.set(d.x, 15 * d.s, d.z); at.rotation.y = d.rot; at.scale.setScalar(d.s); at.add(m); root.add(at);
        movers.push((t) => { m.rotation.z = t * 0.12; });
        break;
      }
      case 'bush': {
        const n = Math.max(2, Math.round(d.v / 1.5));
        for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * d.v; g.ball(0.92, i % 2 ? '#4a9a48' : '#3d8a41', [x, -0.1, 0], [1.05, 0.55, 0.95]).ball(0.4, '#9ad06a', [x + 0.2, 0.28, (i % 3 - 1) * 0.3], [1, 0.5, 1]); }
        break;
      }
      case 'hill': {
        const c = ['#7fae62', '#6fa05c', '#8fb96c'][d.v % 3], k = 1 / d.s;
        g.group([0, 0, 0], [0, 0, 0], k, () => { g.ball(d.s, c, [0, 0, 0], [1.25, 0.62, 1.25], 2); for (let i = 1; i < 5; i++) g.tube(d.s * 1.25 * Math.cos(i * 0.27) + 0.3, d.s * 1.25 * Math.cos(i * 0.27) + 0.8, 0.9, shade(c, -0.08), [0, d.s * 0.62 * Math.sin(i * 0.27), 0], undefined, 18); });
        break;
      }
      case 'houseboat': {
        const thatch = '#c79a5c', hull = d.v ? '#7a4a28' : '#5a3a2a';
g.soft(25, 1.4, 7.4, 0.5, hull, [0, 0.8, 0]);
        for (const x of [-1, 1]) {
          g.add(new THREE.ConeGeometry(2.7, 5, 5), hull, [x * 14, 1.6, 0], [0, 0, -x * 1.25], [1, 1, 1.1]);
          // A thatched cabin at each end. The deck between them is open, so karts drive across.
          g.group([x * 8.6, 0, 0], [0, 0, 0], 1, () => {
            g.box(6.6, 1.9, 5.8, '#8a5a36', [0, 2.3, 0]);
            for (const z of [-2.95, 2.95]) for (const w of [-2, 0, 2]) g.box(1.3, 1, 0.08, '#f6e3b8', [w, 2.5, z]);
            for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * 2.9; g.box(7.4, 0.3, 1.45, i % 2 ? thatch : shade(thatch, -0.05), [0, 2.9 + Math.cos(a) * 2, Math.sin(a) * 3.5], [a, 0, 0]); }
          });
        }
        break;
      }
      default: break;
    }
  });
}

function sign(text: string, back: string, ink: string, w: number, h: number, d: Decor, y: number, z: number) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = Math.round((512 * h) / w);
  const g = c.getContext('2d')!;
  g.fillStyle = back; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = ink; g.lineWidth = 6; g.strokeRect(9, 9, c.width - 18, c.height - 18);
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `${c.height * 0.66}px Shrikhand, serif`;
  g.fillText(text, c.width / 2, c.height * 0.54);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: t }));
  m.position.set(0, y, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), d.rot).add(new THREE.Vector3(d.x, d.y, d.z));
  m.rotation.y = d.rot;
  return m;
}

/** Paint on the ground: a flower carpet in the square, courts and dock markings elsewhere. */
function groundArt(a: Arena): THREE.Object3D {
  const S = 1024, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!, M = S / 2;
  let size = 17;
  const y = 0.03;
  if (a.id === 'gully') {
    const rings: [number, string, number][] = [[500, '#ffb01f', 40], [452, '#fff3e4', 36], [410, '#e63b4e', 32], [352, '#ff7a3d', 28], [300, '#ffd25e', 24], [250, '#7b3fc4', 20]];
    for (const [r, h, n] of rings) {
      g.fillStyle = h; g.beginPath();
      for (let i = 0; i <= n * 6; i++) { const t = (i / (n * 6)) * Math.PI * 2, q = r * (1 - 0.045 * Math.abs(Math.sin((t * n) / 2))); g.lineTo(M + Math.cos(t) * q, M + Math.sin(t) * q); }
      g.fill();
    }
    for (let i = 0; i < 16; i++) { g.save(); g.translate(M, M); g.rotate((i / 16) * Math.PI * 2); g.fillStyle = i % 2 ? '#3aa655' : '#fff3e4'; g.beginPath(); g.ellipse(0, -381, 20, 26, 0, 0, 7); g.fill(); g.restore(); }
  } else if (a.id === 'maidan') {
    size = 58;
    // A broad flower ring round the stage.
    for (const [r, h, n, w] of [[486, '#ff7a3d', 60, 18], [452, '#ffd25e', 56, 14], [424, '#ec3f93', 52, 12]] as const) {
      g.strokeStyle = h; g.lineWidth = w; g.beginPath();
      for (let i = 0; i <= n * 6; i++) { const t = (i / (n * 6)) * Math.PI * 2, q = r * (1 - 0.02 * Math.abs(Math.sin((t * n) / 2))); g.lineTo(M + Math.cos(t) * q, M + Math.sin(t) * q); }
      g.stroke();
    }
  } else if (a.id === 'tea' || a.id === 'backwater') {
    return new THREE.Group();
  } else if (a.id === 'terrace') {
    size = 42;
    g.strokeStyle = 'rgba(255,240,220,.75)'; g.lineWidth = 9;
    g.strokeRect(30, 30, S - 60, S - 60); g.beginPath(); g.arc(M, M, 330, 0, 7); g.stroke();
    for (const k of [30, S - 30]) { g.beginPath(); g.arc(k, k, 170, 0, 7); g.stroke(); g.beginPath(); g.arc(S - k, k, 170, 0, 7); g.stroke(); }
    g.clearRect(0, 0, 26, S); g.clearRect(S - 26, 0, 26, S); g.clearRect(0, 0, S, 26); g.clearRect(0, S - 26, S, 26);
  } else {
    size = 98;
    g.strokeStyle = 'rgba(255,184,31,.9)'; g.lineWidth = 6; g.setLineDash([38, 20]); g.strokeRect(26, 26, S - 52, S - 52); g.setLineDash([]);
    g.strokeStyle = 'rgba(255,250,240,.8)'; g.lineWidth = 5; g.beginPath(); g.arc(M, M, 78, 0, 7); g.stroke();
    g.font = '64px Shrikhand, serif'; g.fillStyle = 'rgba(255,250,240,.85)'; g.textAlign = 'center';
    g.fillText('DOCK 1', M, 200); g.save(); g.translate(M, S - 200); g.rotate(Math.PI); g.fillText('DOCK 2', 0, 0); g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.position.y = y;
  m.receiveShadow = true;
  return m;
}

/** Lamp posts, trees and signs thin out into dots when the camera is right beside them, so they never hide the road. */
export const fading = { value: 1 };
function seeThrough(m: THREE.MeshLambertMaterial) {
  m.onBeforeCompile = (s) => {
    s.uniforms.fading = fading;
    s.fragmentShader = `uniform float fading;\n${s.fragmentShader}`;
    s.fragmentShader = s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      float near = smoothstep(2.5, 6.5, 1. / gl_FragCoord.w);
      if (fading > .5 && near < fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715))))) discard;`);
  };
  return m;
}

export function sky(a: Arena): THREE.Object3D {
  const g = new THREE.Group();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(420, 24, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { hi: { value: new THREE.Color(a.sky.top) }, lo: { value: new THREE.Color(a.sky.low) }, sun: { value: new THREE.Color(a.sky.sun) } },
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `uniform vec3 hi, lo, sun; varying vec3 d;
      void main(){ vec3 n = normalize(d); vec3 c = mix(lo, hi, smoothstep(-.05, .55, n.y));
      float s = dot(n, normalize(vec3(-.55,.42,-.6))); c = mix(c, sun, smoothstep(.985,.99,s) + .35*smoothstep(.75,1.,s));
      gl_FragColor = vec4(c,1.);
      #include <colorspace_fragment>
      }`,
  }));
  dome.renderOrder = -1;
  g.add(dome);
  const puffs = new Geo(), r = rng(a.name.length * 31);
  for (let i = 0; i < 12; i++) {
    const t = (i / 12) * Math.PI * 2 + r(), y = 50 + r() * 40, s = 7 + r() * 8;
    for (let k = 0; k < 4; k++) puffs.ball(s * (1 - k * 0.14), '#ffffff', [Math.cos(t) * 260 + (k - 1.5) * s, y + (k % 2) * s * 0.25, Math.sin(t) * 260 + (k % 2) * s * 0.5], [1.2, 0.5, 1]);
  }
  g.add(new THREE.Mesh(puffs.bake(), new THREE.MeshBasicMaterial({ color: new THREE.Color(a.sky.low).lerp(new THREE.Color('#fff'), 0.6), fog: false, transparent: true, opacity: 0.85 })));
  return g;
}

function water(a: Arena) {
  const m = new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, fog: { value: new THREE.Color(a.sky.fog) } },
    vertexShader: 'varying vec3 w; varying float z; void main(){ vec4 p = modelMatrix * vec4(position,1.); w = p.xyz; vec4 v = viewMatrix * p; z = -v.z; gl_Position = projectionMatrix * v; }',
    fragmentShader: `uniform float t; uniform vec3 fog; varying vec3 w; varying float z;
      void main(){ vec2 p = w.xz * .16;
      float a = sin(p.x*2.1 + sin(p.y*1.7 + t*.7)*1.4 + t*.5) + sin(p.y*2.6 + sin(p.x*1.3 - t*.6)*1.6 - t*.4);
      vec3 c = mix(vec3(.02,.32,.42), vec3(.05,.47,.53), smoothstep(-1.,1.2,a)); c = mix(c, vec3(.62,.9,.88), smoothstep(1.5,1.62,a));
      gl_FragColor = vec4(mix(c, fog, smoothstep(90.,330.,z)),1.);
      #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(410, 40).rotateX(-Math.PI / 2), m);
  mesh.position.y = -2.2;
  return { mesh, move: (t: number) => { m.uniforms.t.value = t; } };
}
