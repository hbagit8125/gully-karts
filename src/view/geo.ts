import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export type V3 = [number, number, number];
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();

/** Collects simple shapes and bakes them into one flat-coloured mesh, so a whole street is one draw call. */
export class Geo {
  private parts: THREE.BufferGeometry[] = [];
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];

  /** Everything added inside `f` is moved, turned and scaled together. */
  group(at: V3, turn: V3, scale: number, f: () => void) {
    const top = this.stack[this.stack.length - 1];
    this.stack.push(top.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(scale, scale, scale))));
    f();
    this.stack.pop();
    return this;
  }
  add(g: THREE.BufferGeometry, color: string, at: V3 = [0, 0, 0], turn: V3 = [0, 0, 0], scale: V3 = [1, 1, 1], smooth = false) {
    let n = g.index ? g.toNonIndexed() : g.clone();
    g.dispose();
    m4.compose(new THREE.Vector3(...at), q.setFromEuler(e.set(...turn)), new THREE.Vector3(...scale));
    n.applyMatrix4(m4).applyMatrix4(this.stack[this.stack.length - 1]);
    if (!smooth) n.computeVertexNormals();
    c.set(color);
    const count = n.getAttribute('position').count, col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) col.set([c.r, c.g, c.b], i * 3);
    n.setAttribute('color', new THREE.BufferAttribute(col, 3));
    n.deleteAttribute('uv');
    this.parts.push(n);
    return this;
  }
  box(w: number, h: number, d: number, color: string, at: V3, turn?: V3) { return this.add(new THREE.BoxGeometry(w, h, d), color, at, turn); }
  /** Rounded box. Only pieces the size of a kart's body get the finer corners; on a tower or a bolt nobody could tell. */
  soft(w: number, h: number, d: number, r: number, color: string, at: V3, turn?: V3) { return this.add(new RoundedBoxGeometry(w, h, d, r > 0.12 && Math.max(w, h, d) < 3 ? 2 : 1, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), color, at, turn, [1, 1, 1], true); }
  tube(r0: number, r1: number, h: number, color: string, at: V3, turn?: V3, sides = 10) { return this.add(new THREE.CylinderGeometry(r0, r1, h, sides), color, at, turn); }
  ball(r: number, color: string, at: V3, scale?: V3, detail = 1) { return this.add(new THREE.IcosahedronGeometry(r, detail), color, at, [0, 0, 0], scale, detail > 1); }

  /** A torus lying flat. */
  ring(r: number, thick: number, color: string, at: V3, turn: V3 = [0, 0, 0], sides = 40, arc = Math.PI * 2) { return this.add(new THREE.TorusGeometry(r, thick, 6, sides, arc).rotateX(Math.PI / 2), color, at, turn, [1, 1, 1], true); }
  /**
   * A smooth hull pulled through a row of rounded slices from front to back.
   * Each slice is [z, half width, bottom, top, squareness]; squareness 2 is an ellipse, 4 nearly a box.
   */
  loft(slices: [number, number, number, number, number?][], color: string, at: V3 = [0, 0, 0], turn?: V3) {
    const n = 18, pos: number[] = [], idx: number[] = [];
    for (const [z, w, lo, hi, sq = 2.6] of slices) for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, c = Math.cos(a), k = Math.sin(a), e = 2 / sq;
      pos.push(Math.sign(c) * Math.abs(c) ** e * w, (lo + hi) / 2 + (Math.sign(k) * Math.abs(k) ** e * (hi - lo)) / 2, z);
    }
    const m = slices.length;
    for (let j = 0; j < m - 1; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + ((i + 1) % n), c = a + n, d = b + n; idx.push(a, b, c, b, d, c); }
    for (const [j, flip] of [[0, true], [m - 1, false]] as const) {
      const [z, , lo, hi] = slices[j], mid = pos.length / 3;
      pos.push(0, (lo + hi) / 2, z);
      for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + ((i + 1) % n); idx.push(...(flip ? [mid, b, a] : [mid, a, b])); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return this.add(g, color, at, turn, [1, 1, 1], true);
  }

  bake(): THREE.BufferGeometry {
    const g = this.parts.length ? mergeGeometries(this.parts) : new THREE.BufferGeometry();
    for (const p of this.parts) p.dispose();
    this.parts = [];
    return g!;
  }
}

export function shade(hex: string, by: number): string {
  const k = new THREE.Color(hex), h = { h: 0, s: 0, l: 0 };
  k.getHSL(h);
  return '#' + k.setHSL(h.h, h.s, Math.max(0, Math.min(1, h.l + by))).getHexString();
}

/** Lets go of everything a scene branch was holding on the graphics chip. */
export function dispose(o: THREE.Object3D) {
  o.traverse((n) => {
    const m = n as THREE.Mesh;
    m.geometry?.dispose();
    for (const mat of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) {
      const t = (mat as THREE.MeshBasicMaterial).map;
      if (t && !t.userData.shared) t.dispose();
      if (!mat.userData.shared) mat.dispose();
    }
  });
  o.removeFromParent();
}
