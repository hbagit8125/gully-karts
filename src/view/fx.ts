/** Smoke, sparks and explosions: little solid balls for sparks and confetti, soft see-through clouds for smoke. */
import * as THREE from 'three';

interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; g: number; age: number; life: number; size: number; grow: number; c: THREE.Color; a: number }

const MAX = 520;
const CLOUDS = 420;
const m = new THREE.Matrix4(), v = new THREE.Vector3(), s = new THREE.Vector3(), q = new THREE.Quaternion();

export class Fx {
  readonly root = new THREE.Group();
  shake = 0;
  private puffs: Puff[] = [];
  private balls: THREE.InstancedMesh;
  private clouds: Puff[] = [];
  private smoke: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private rings: { mesh: THREE.Mesh; age: number; r: number }[] = [];
  private skids: THREE.InstancedMesh;
  private skidAt = 0;
  private colors = new Map<string, THREE.Color>();

  constructor() {
    this.balls = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshBasicMaterial(), MAX);
    this.balls.setColorAt(0, new THREE.Color());
    this.balls.frustumCulled = false;
    this.skids = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.28, 0.66).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#4a2540', transparent: true, opacity: 0.34, depthWrite: false }), 900);
    this.skids.count = 0;
    this.skids.frustumCulled = false;
    const quad = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    for (const [name, n] of [['at', 4], ['tint', 4]] as const) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(CLOUDS * n), n).setUsage(THREE.DynamicDrawUsage));
    this.smoke = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'attribute vec4 at, tint; varying vec2 p; varying vec4 c; void main(){ p = position.xy * 2.; c = tint; vec4 v = modelViewMatrix * vec4(at.xyz, 1.); v.xy += position.xy * at.w; gl_Position = projectionMatrix * v; }',
      // Round, thick in the middle, a little lighter towards the top as if lit from above.
      fragmentShader: 'varying vec2 p; varying vec4 c; void main(){ float r = dot(p, p); if (r > 1.) discard; float d = 1. - r; gl_FragColor = vec4(c.rgb * (.92 + .12 * p.y), c.a * d * (1.6 - .6 * d));\n#include <colorspace_fragment>\n}',
    }));
    this.smoke.frustumCulled = false;
    this.smoke.renderOrder = 3;
    this.root.add(this.balls, this.skids, this.smoke);
  }

  /** A soft cloud. `a` is how thick it starts, from 0 to 1. */
  cloud(x: number, y: number, z: number, o: { v?: [number, number, number]; spread?: number; life?: number; size?: number; grow?: number; a?: number; c: string }) {
    if (this.clouds.length >= CLOUDS) this.clouds.shift();
    const w = o.spread ?? 0, r = () => (Math.random() - 0.5) * 2 * w;
    this.clouds.push({ x, y, z, vx: (o.v?.[0] ?? 0) + r(), vy: (o.v?.[1] ?? 0) + r(), vz: (o.v?.[2] ?? 0) + r(), g: 0, age: 0, life: o.life ?? 0.8, size: o.size ?? 0.8, grow: o.grow ?? 1, c: this.color(o.c), a: o.a ?? 0.5 });
  }

  private color(h: string) {
    let c = this.colors.get(h);
    if (!c) this.colors.set(h, (c = new THREE.Color(h)));
    return c;
  }
  puff(x: number, y: number, z: number, o: { v?: [number, number, number]; spread?: number; g?: number; life?: number; size?: number; grow?: number; c: string }) {
    if (this.puffs.length >= MAX) this.puffs.shift();
    const w = o.spread ?? 0, r = () => (Math.random() - 0.5) * 2 * w;
    this.puffs.push({ x, y, z, vx: (o.v?.[0] ?? 0) + r(), vy: (o.v?.[1] ?? 0) + r(), vz: (o.v?.[2] ?? 0) + r(), g: o.g ?? 0, age: 0, life: o.life ?? 0.5, size: o.size ?? 0.5, grow: o.grow ?? 0, c: this.color(o.c), a: 1 });
  }
  boom(x: number, y: number, z: number, r: number) {
    for (let i = 0; i < 9; i++) this.puff(x, y + 0.5, z, { spread: r * 1.7, life: 0.42 + Math.random() * 0.2, size: r * 0.5, grow: r * 0.9, c: ['#fff3c4', '#ffb81f', '#ff7a3d', '#e63b4e'][i % 4] });
    for (let i = 0; i < 9; i++) this.cloud(x, y + 0.8, z, { spread: r * 1.2, v: [0, 3, 0], life: 1.1 + Math.random() * 0.6, size: r * 0.7, grow: r * 0.9, a: 0.6, c: i % 2 ? '#5b4660' : '#9c8a9a' });
    for (let i = 0; i < 14; i++) this.puff(x, y + 0.6, z, { spread: r * 4, v: [0, 6, 0], g: 18, life: 0.7, size: 0.22, c: ['#ffe08a', '#ff9db5', '#9af0e4'][i % 3] });
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff3c4', transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    mesh.position.set(x, y + 0.15, z);
    this.root.add(mesh);
    this.rings.push({ mesh, age: 0, r: r * 1.35 });
  }
  /** Each driver's own celebration. The numbers match CHEERS in the garage. */
  cheer(kind: number, x: number, y: number, z: number, few = false) {
    const n = few ? 0.5 : 1, mix = ['#ffb81f', '#ec3f93', '#0f9fa8', '#fff3e4', '#7b3fc4'];
    const many = (k: number, f: (i: number) => void) => { for (let i = 0; i < k * n; i++) f(i); };
    if (kind === 1) for (let b = 0; b < 4; b++) { const bx = x + (Math.random() - 0.5) * 5, bz = z + (Math.random() - 0.5) * 5, by = y + Math.random() * 2; many(12, (i) => this.puff(bx, by, bz, { spread: 7, g: 6, life: 0.5 + b * 0.1, size: 0.16, c: i % 3 ? '#ffe08a' : '#fff' })); this.puff(bx, by, bz, { life: 0.2, size: 1.1, c: '#fff6d8' }); }
    else if (kind === 2) many(44, (i) => this.puff(x + (Math.random() - 0.5) * 6, y + 5 + Math.random() * 3, z + (Math.random() - 0.5) * 6, { spread: 1, v: [0, -1, 0], g: 2.5, life: 2 + Math.random(), size: 0.3, c: ['#ff7a3d', '#ffd25e', '#ff9db5', '#fff3e4'][i % 4] }));
    else if (kind === 3) many(26, (i) => this.cloud(x, y + 0.6, z, { spread: 6, v: [0, 3, 0], life: 1.3 + Math.random() * 0.8, size: 1.4, grow: 3, a: 0.75, c: ['#ec3f93', '#ffd23e', '#22b5aa', '#7b3fc4', '#ff7a3d'][i % 5] }));
    else if (kind === 4) many(34, (i) => this.puff(x, y, z, { spread: 3.4, v: [0, 2.5, 0], g: -1.6, life: 1.8 + Math.random(), size: 0.18 + Math.random() * 0.32, c: ['#d6f6ff', '#ffe3f1', '#f3f0ff'][i % 3] }));
    else if (kind === 5) for (let b = 0; b < 3; b++) { const bx = x + (b - 1) * 3.5, by = y + 6 + (b % 2) * 2, c = mix[(b * 2 + Math.floor(Math.random() * 3)) % 5]; many(26, (i) => { const a = i * 2.4, e = 1 - (i / 26) * 2, r = Math.sqrt(1 - e * e); this.puff(bx, by, z, { v: [Math.cos(a) * r * 7, e * 7, Math.sin(a) * r * 7], g: 3, life: 0.9 + b * 0.25, size: 0.24, c: i % 4 ? c : '#fff' }); }); }
    else many(40, (i) => this.puff(x, y, z, { spread: 5, v: [0, 9, 0], g: 9, life: 2 + Math.random(), size: 0.26, c: mix[i % 5] }));
  }
  skid(x: number, y: number, z: number, yaw: number) {
    this.skids.setMatrixAt(this.skidAt, m.compose(v.set(x, y + 0.03 + (this.skidAt % 7) * 0.001, z), q.setFromAxisAngle(s.set(0, 1, 0), yaw), s.set(1, 1, 1)));
    this.skidAt = (this.skidAt + 1) % 900;
    this.skids.count = Math.max(this.skids.count, this.skidAt || 900);
    this.skids.instanceMatrix.needsUpdate = true;
  }
  update(dt: number, eye?: THREE.Vector3) {
    this.shake = Math.max(0, this.shake - dt * 2.2);
    this.puffs = this.puffs.filter((p) => (p.age += dt) < p.life);
    this.puffs.forEach((p, i) => {
      p.vy -= p.g * dt;
      const drag = p.g ? 1 : Math.exp(-dt * 4);
      p.vx *= drag; p.vz *= drag; if (!p.g) p.vy *= drag;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const k = p.age / p.life;
      let z = (p.size + p.grow * k) * (k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45);
      // Smoke right in front of the camera would hide the road, so it shrinks away.
      if (eye) z *= Math.min(1, Math.max(0, (Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z) - 2) / 7));
      this.balls.setMatrixAt(i, m.compose(v.set(p.x, p.y, p.z), q.identity(), s.set(z, z, z)));
      this.balls.setColorAt(i, p.c);
    });
    this.clouds = this.clouds.filter((p) => (p.age += dt) < p.life);
    const at = this.smoke.geometry.getAttribute('at') as THREE.InstancedBufferAttribute, tint = this.smoke.geometry.getAttribute('tint') as THREE.InstancedBufferAttribute;
    this.clouds.forEach((p, i) => {
      const drag = Math.exp(-dt * 2.6), k = p.age / p.life;
      p.vx *= drag; p.vz *= drag; p.vy *= drag;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      at.setXYZW(i, p.x, p.y, p.z, p.size + p.grow * Math.sqrt(k));
      tint.setXYZW(i, p.c.r, p.c.g, p.c.b, p.a * (1 - k) * (eye ? Math.min(1, Math.max(0, (Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z) - 2) / 5)) : 1));
    });
    at.needsUpdate = tint.needsUpdate = true;
    this.smoke.geometry.instanceCount = this.clouds.length;
    this.balls.count = this.puffs.length;
    this.balls.instanceMatrix.needsUpdate = true;
    this.balls.instanceColor!.needsUpdate = true;
    this.rings = this.rings.filter((r) => {
      r.age += dt;
      const k = r.age / 0.4;
      if (k >= 1) { r.mesh.geometry.dispose(); (r.mesh.material as THREE.Material).dispose(); r.mesh.removeFromParent(); return false; }
      r.mesh.scale.setScalar(0.4 + r.r * k);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - k;
      return true;
    });
  }
  clear() {
    this.puffs = [];
    this.clouds = [];
    this.skids.count = this.skidAt = 0;
    this.shake = 0;
  }
}
