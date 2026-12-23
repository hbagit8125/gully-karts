/** Smoke, fire, sparks, blast rings and marks on the floor. Everything comes from fixed pools, so a big fight never slows down. */
import * as THREE from 'three';

interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; g: number; age: number; life: number; size: number; grow: number; c: THREE.Color; a: number; floor: number }
type V = [number, number, number];
interface Opts { v?: V; spread?: number; g?: number; life?: number; size?: number; grow?: number; a?: number; floor?: number; c: string }

const MAX = 520, CLOUDS = 420, FIRE = 160, SPARKS = 320, SKIDS = 1100, BURNS = 40, RINGS = 10;
const m = new THREE.Matrix4(), v = new THREE.Vector3(), s = new THREE.Vector3(), q = new THREE.Quaternion(), forward = new THREE.Vector3(0, 0, 1), up = new THREE.Vector3(0, 1, 0);

/** Soft round billboards, either see-through like smoke or glowing like fire. */
class Clouds {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  list: Bit[] = [];
  constructor(readonly most: number, glow: boolean) {
    const quad = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    for (const name of ['at', 'tint']) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: 'attribute vec4 at, tint; varying vec2 p; varying vec4 c; void main(){ p = position.xy * 2.; c = tint; vec4 v = modelViewMatrix * vec4(at.xyz, 1.); v.xy += position.xy * at.w; gl_Position = projectionMatrix * v; }',
      fragmentShader: glow
        ? 'varying vec2 p; varying vec4 c; void main(){ float r = dot(p, p); if (r > 1.) discard; float d = 1. - r; gl_FragColor = vec4(c.rgb * (d * d * 1.5 + pow(d, 8.) * 1.2), c.a);\n#include <colorspace_fragment>\n}'
        // Thick in the middle and lighter towards the top, as if lit by the sun.
        : 'varying vec2 p; varying vec4 c; void main(){ float r = dot(p, p); if (r > 1.) discard; float d = 1. - r; gl_FragColor = vec4(c.rgb * (.86 + .2 * p.y), c.a * d * (1.6 - .6 * d));\n#include <colorspace_fragment>\n}',
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = glow ? 4 : 3;
  }
  update(dt: number, eye?: THREE.Vector3) {
    this.list = this.list.filter((p) => (p.age += dt) < p.life);
    const at = this.mesh.geometry.getAttribute('at') as THREE.InstancedBufferAttribute, tint = this.mesh.geometry.getAttribute('tint') as THREE.InstancedBufferAttribute, drag = Math.exp(-dt * 2.8);
    this.list.forEach((p, i) => {
      const k = p.age / p.life;
      p.vx *= drag; p.vz *= drag; p.vy *= drag;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      // Smoke right in front of the camera would hide the road, so it thins out there.
      const near = eye ? Math.min(1, Math.max(0, (Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z) - 2) / 5)) : 1;
      at.setXYZW(i, p.x, p.y, p.z, p.size + p.grow * Math.sqrt(k));
      tint.setXYZW(i, p.c.r, p.c.g, p.c.b, p.a * (1 - k) * near);
    });
    at.needsUpdate = tint.needsUpdate = true;
    this.mesh.geometry.instanceCount = this.list.length;
  }
}

function scorchTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 18 + ((i * 17) % 30), x = 64 + Math.cos(a) * (i % 5) * 7, y = 64 + Math.sin(a) * (i % 5) * 7, w = g.createRadialGradient(x, y, 0, x, y, r); w.addColorStop(0, 'rgba(18,20,32,.34)'); w.addColorStop(1, 'rgba(18,20,32,0)'); g.fillStyle = w; g.fillRect(0, 0, 128, 128); }
  return new THREE.CanvasTexture(c);
}

export class Fx {
  readonly root = new THREE.Group();
  shake = 0;
  /** A shove to the camera, in metres, that springs back. */
  readonly kick = new THREE.Vector3();
  few = false;
  private bits: Bit[] = [];
  private balls: THREE.InstancedMesh;
  private sparks: Bit[] = [];
  private streaks: THREE.InstancedMesh;
  private smoke = new Clouds(CLOUDS, false);
  private fire = new Clouds(FIRE, true);
  private rings: { root: THREE.Group; edge: THREE.MeshBasicMaterial; fill: THREE.MeshBasicMaterial; age: number; r: number }[] = [];
  private skids: THREE.InstancedMesh;
  private skidAt = 0;
  private burns: THREE.InstancedMesh;
  private burnAt = 0;
  private flash = new THREE.PointLight('#ffb066', 0, 34, 1.6);
  private colors = new Map<string, THREE.Color>();

  constructor() {
    this.balls = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshBasicMaterial(), MAX);
    this.streaks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), SPARKS);
    this.skids = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.3, 0.7).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#141c30', transparent: true, opacity: 0.3, depthWrite: false }), SKIDS);
    this.burns = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: scorchTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), BURNS);
    for (const o of [this.balls, this.streaks]) o.setColorAt(0, new THREE.Color());
    for (const o of [this.balls, this.streaks, this.skids, this.burns]) { o.frustumCulled = false; o.count = 0; this.root.add(o); }
    for (let i = 0; i < RINGS; i++) {
      const edge = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }), fill = new THREE.MeshBasicMaterial({ color: '#ff7a2f', transparent: true, depthWrite: false, toneMapped: false });
      const root = new THREE.Group().add(new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 64).rotateX(-Math.PI / 2), edge), new THREE.Mesh(new THREE.CircleGeometry(0.93, 48).rotateX(-Math.PI / 2), fill), new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.9, 48, 1, true).translate(0, 0.45, 0), new THREE.MeshBasicMaterial({ color: '#ffd9a8', transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide })));
      root.visible = false;
      this.rings.push({ root, edge, fill, age: 9, r: 1 });
      this.root.add(root);
    }
    this.root.add(this.smoke.mesh, this.fire.mesh, this.flash);
  }

  private color(h: string) {
    let c = this.colors.get(h);
    if (!c) this.colors.set(h, (c = new THREE.Color(h)));
    return c;
  }
  private bit(x: number, y: number, z: number, o: Opts): Bit {
    const w = o.spread ?? 0, r = () => (Math.random() - 0.5) * 2 * w;
    return { x, y, z, vx: (o.v?.[0] ?? 0) + r(), vy: (o.v?.[1] ?? 0) + r(), vz: (o.v?.[2] ?? 0) + r(), g: o.g ?? 0, age: 0, life: o.life ?? 0.6, size: o.size ?? 0.5, grow: o.grow ?? 0, c: this.color(o.c), a: o.a ?? 0.5, floor: o.floor ?? -99 };
  }
  private add<T>(list: T[], most: number, b: T) { if (list.length >= most) list.shift(); list.push(b); }
  /** A small solid ball: confetti, crumbs, bubbles. */
  puff(x: number, y: number, z: number, o: Opts) { this.add(this.bits, MAX, this.bit(x, y, z, o)); }
  /** A soft cloud. `a` is how thick it starts, from 0 to 1. */
  cloud(x: number, y: number, z: number, o: Opts) { this.add(this.smoke.list, CLOUDS, this.bit(x, y, z, o)); }
  /** Fire and light. */
  glow(x: number, y: number, z: number, o: Opts) { this.add(this.fire.list, FIRE, this.bit(x, y, z, { a: 1, ...o })); }
  /** A bright streak that falls and bounces. */
  spark(x: number, y: number, z: number, o: Opts) { this.add(this.sparks, SPARKS, this.bit(x, y, z, { g: 22, size: 0.05, ...o })); }

  /** A blast. The ring stops exactly at `r`, the edge of the impact area. `ground` is the floor under it. */
  boom(x: number, y: number, z: number, r: number, ground = y) {
    const n = this.few ? 0.5 : 1, many = (k: number, f: (i: number) => void) => { for (let i = 0; i < k * n; i++) f(i); };
    this.glow(x, y + 0.6, z, { life: 0.14, size: r * 2.6, c: '#fff1d0' });
    many(12, (i) => this.glow(x + (Math.random() - 0.5) * r * 0.6, y + 0.4 + Math.random() * r * 0.25, z + (Math.random() - 0.5) * r * 0.6, { spread: r * 1.6, v: [0, r * 0.5, 0], life: 0.28 + Math.random() * 0.26, size: r * 0.4, grow: r * 0.5, a: 0.9, c: ['#ffb24a', '#ff7a1f', '#ff4a14'][i % 3] }));
    many(12, (i) => this.cloud(x + (Math.random() - 0.5) * r * 0.8, y + 0.8, z + (Math.random() - 0.5) * r * 0.8, { spread: r * 1.1, v: [0, 2.6 + r * 0.3, 0], life: 1.1 + Math.random() * 0.9, size: r * 0.5, grow: r * 0.95, a: 0.72, c: ['#2b2f3b', '#4b5060', '#737a8c'][i % 3] }));
    many(26, (i) => { const a = i * 2.4, k = 0.5 + Math.random(); this.spark(x, y + 0.5, z, { v: [Math.cos(a) * r * 3.4 * k, 4 + Math.random() * 7, Math.sin(a) * r * 3.4 * k], life: 0.5 + Math.random() * 0.5, floor: ground, c: i % 3 ? '#ffc24a' : '#fff4d6' }); });
    many(9, (i) => { const a = i * 2.4 + 1; this.puff(x, y + 0.5, z, { v: [Math.cos(a) * r * 1.8, 6 + Math.random() * 5, Math.sin(a) * r * 1.8], g: 22, life: 1.1, size: 0.16 + Math.random() * 0.16, floor: ground, c: i % 2 ? '#2b2f3b' : '#8a93a6' }); });
    const ring = this.rings.reduce((a, b) => (b.age > a.age ? b : a));
    Object.assign(ring, { age: 0, r });
    ring.root.position.set(x, ground + 0.12, z);
    if (ground > -90 && y - ground < 3) this.burn(x, ground, z, r * 1.5);
    this.flash.position.set(x, y + 1.6, z);
    this.flash.intensity = 60 + r * 22;
    this.flash.color.set('#ffb066');
  }
  /** Each driver's own celebration. The numbers match CHEERS in the garage. */
  cheer(kind: number, x: number, y: number, z: number, few = false) {
    const n = few ? 0.5 : 1, mix = ['#ff5a1f', '#1f6bff', '#ffc22e', '#ff2f86', '#12b76a'];
    const many = (k: number, f: (i: number) => void) => { for (let i = 0; i < k * n; i++) f(i); };
    if (kind === 1) many(60, (i) => this.spark(x, y, z, { spread: 7, v: [0, 8, 0], life: 0.7 + Math.random() * 0.5, c: i % 3 ? '#ffd873' : '#ffffff' }));
    else if (kind === 2) many(34, (i) => this.glow(x + (Math.random() - 0.5) * 4, y + Math.random() * 3, z + (Math.random() - 0.5) * 4, { v: [0, 1.6, 0], life: 0.6 + Math.random() * 0.8, size: 0.6, grow: -0.4, c: ['#ffe07a', '#8fe8ff', '#ffffff'][i % 3] }));
    else if (kind === 3) many(26, (i) => this.cloud(x, y + 0.4, z, { spread: 6, v: [0, 3, 0], life: 1.3 + Math.random() * 0.8, size: 1.4, grow: 3, a: 0.75, c: mix[i % 5] }));
    else if (kind === 4) many(34, (i) => this.puff(x, y, z, { spread: 3.4, v: [0, 2.5, 0], g: -1.6, life: 1.8 + Math.random(), size: 0.18 + Math.random() * 0.32, c: ['#d6f6ff', '#e3ecff', '#f3f0ff'][i % 3] }));
    else if (kind === 5) for (let b = 0; b < 3; b++) { const bx = x + (b - 1) * 3.5, by = y + 6 + (b % 2) * 2, c = mix[(b * 2 + Math.floor(Math.random() * 3)) % 5]; this.glow(bx, by, z, { life: 0.2, size: 5, c }); many(30, (i) => { const a = i * 2.4, e = 1 - (i / 30) * 2, r = Math.sqrt(1 - e * e); this.spark(bx, by, z, { v: [Math.cos(a) * r * 8, e * 8, Math.sin(a) * r * 8], g: 5, life: 0.8 + b * 0.25, size: 0.07, c: i % 4 ? c : '#ffffff' }); }); }
    else many(40, (i) => this.puff(x, y, z, { spread: 5, v: [0, 9, 0], g: 9, life: 2 + Math.random(), size: 0.24, c: mix[i % 5] }));
  }
  skid(x: number, y: number, z: number, yaw: number) {
    this.skids.setMatrixAt(this.skidAt, m.compose(v.set(x, y + 0.035 + (this.skidAt % 7) * 0.001, z), q.setFromAxisAngle(up, yaw), s.set(1, 1, 1)));
    this.skidAt = (this.skidAt + 1) % SKIDS;
    this.skids.count = Math.max(this.skids.count, this.skidAt || SKIDS);
    this.skids.instanceMatrix.needsUpdate = true;
  }
  private burn(x: number, y: number, z: number, wide: number) {
    this.burns.setMatrixAt(this.burnAt, m.compose(v.set(x, y + 0.045 + (this.burnAt % 9) * 0.002, z), q.setFromAxisAngle(up, Math.random() * 6), s.set(wide, 1, wide)));
    this.burnAt = (this.burnAt + 1) % BURNS;
    this.burns.count = Math.max(this.burns.count, this.burnAt || BURNS);
    this.burns.instanceMatrix.needsUpdate = true;
  }
  update(dt: number, eye?: THREE.Vector3) {
    this.shake = Math.max(0, this.shake - dt * 2.4);
    this.kick.multiplyScalar(Math.exp(-dt * 9));
    this.flash.intensity *= Math.exp(-dt * 13);
    const fall = (p: Bit) => {
      p.vy -= p.g * dt;
      const drag = p.g ? 1 : Math.exp(-dt * 4);
      p.vx *= drag; p.vz *= drag; if (!p.g) p.vy *= drag;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < p.floor + 0.05 && p.vy < 0) { p.y = p.floor + 0.05; p.vy *= -0.38; p.vx *= 0.6; p.vz *= 0.6; }
    };
    this.bits = this.bits.filter((p) => (p.age += dt) < p.life);
    this.bits.forEach((p, i) => {
      fall(p);
      const k = p.age / p.life;
      let z = (p.size + p.grow * k) * (k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45);
      if (eye) z *= Math.min(1, Math.max(0, (Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z) - 2) / 7));
      this.balls.setMatrixAt(i, m.compose(v.set(p.x, p.y, p.z), q.identity(), s.set(z, z, z)));
      this.balls.setColorAt(i, p.c);
    });
    this.sparks = this.sparks.filter((p) => (p.age += dt) < p.life);
    this.sparks.forEach((p, i) => {
      fall(p);
      const w = Math.hypot(p.vx, p.vy, p.vz) || 1, k = 1 - p.age / p.life;
      q.setFromUnitVectors(forward, v.set(p.vx / w, p.vy / w, p.vz / w));
      this.streaks.setMatrixAt(i, m.compose(v.set(p.x, p.y, p.z), q, s.set(p.size * k, p.size * k, 0.08 + w * 0.045)));
      this.streaks.setColorAt(i, p.c);
    });
    for (const [o, n] of [[this.balls, this.bits.length], [this.streaks, this.sparks.length]] as const) { o.count = n; o.instanceMatrix.needsUpdate = true; o.instanceColor!.needsUpdate = true; }
    this.smoke.update(dt, eye);
    this.fire.update(dt);
    for (const r of this.rings) {
      r.age += dt;
      r.root.visible = r.age < 0.55;
      if (!r.root.visible) continue;
      // Out to the edge in a fifth of a second, then it stays there long enough to be read.
      const k = Math.min(1, r.age / 0.2), out = r.r * (1 - (1 - k) ** 3), gone = Math.max(0, (r.age - 0.2) / 0.35);
      r.root.scale.set(out, 1 - gone, out);
      r.edge.opacity = 1 - gone;
      r.fill.opacity = 0.34 * (1 - gone);
    }
  }
  clear() {
    this.bits = []; this.sparks = [];
    this.smoke.list = []; this.fire.list = [];
    this.skids.count = this.skidAt = this.burns.count = this.burnAt = 0;
    this.shake = 0; this.kick.set(0, 0, 0); this.flash.intensity = 0;
    for (const r of this.rings) r.age = 9;
  }
}
