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
  soft(w: number, h: number, d: number, r: number, color: string, at: V3, turn?: V3) { return this.add(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), color, at, turn, [1, 1, 1], true); }
  tube(r0: number, r1: number, h: number, color: string, at: V3, turn?: V3, sides = 10) { return this.add(new THREE.CylinderGeometry(r0, r1, h, sides), color, at, turn); }
  ball(r: number, color: string, at: V3, scale?: V3, detail = 1) { return this.add(new THREE.IcosahedronGeometry(r, detail), color, at, [0, 0, 0], scale, detail > 1); }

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
