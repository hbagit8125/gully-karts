/** Smoke, sparks and explosions. One instanced mesh of little balls that shrink away. */
import * as THREE from 'three';

interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; g: number; age: number; life: number; size: number; grow: number; c: THREE.Color }

const MAX = 420;
const m = new THREE.Matrix4(), v = new THREE.Vector3(), s = new THREE.Vector3(), q = new THREE.Quaternion();

export class Fx {
  readonly root = new THREE.Group();
  shake = 0;
  private puffs: Puff[] = [];
  private balls: THREE.InstancedMesh;
  private rings: { mesh: THREE.Mesh; age: number; r: number }[] = [];
  private skids: THREE.InstancedMesh;
  private skidAt = 0;
  private colors = new Map<string, THREE.Color>();

  constructor() {
    this.balls = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshBasicMaterial(), MAX);
    this.balls.setColorAt(0, new THREE.Color());
    this.balls.frustumCulled = false;
    this.skids = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.26, 0.62).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#4a2540', transparent: true, opacity: 0.28, depthWrite: false }), 500);
    this.skids.count = 0;
    this.skids.frustumCulled = false;
    this.root.add(this.balls, this.skids);
  }

  private color(h: string) {
    let c = this.colors.get(h);
    if (!c) this.colors.set(h, (c = new THREE.Color(h)));
    return c;
  }
  puff(x: number, y: number, z: number, o: { v?: [number, number, number]; spread?: number; g?: number; life?: number; size?: number; grow?: number; c: string }) {
    if (this.puffs.length >= MAX) this.puffs.shift();
    const w = o.spread ?? 0, r = () => (Math.random() - 0.5) * 2 * w;
    this.puffs.push({ x, y, z, vx: (o.v?.[0] ?? 0) + r(), vy: (o.v?.[1] ?? 0) + r(), vz: (o.v?.[2] ?? 0) + r(), g: o.g ?? 0, age: 0, life: o.life ?? 0.5, size: o.size ?? 0.5, grow: o.grow ?? 0, c: this.color(o.c) });
  }
  boom(x: number, y: number, z: number, r: number) {
    for (let i = 0; i < 9; i++) this.puff(x, y + 0.5, z, { spread: r * 1.7, life: 0.42 + Math.random() * 0.2, size: r * 0.5, grow: r * 0.9, c: ['#fff3c4', '#ffb81f', '#ff7a3d', '#e63b4e'][i % 4] });
    for (let i = 0; i < 8; i++) this.puff(x, y + 0.8, z, { spread: r, v: [0, 2.5, 0], life: 0.8 + Math.random() * 0.4, size: r * 0.32, grow: r * 0.35, c: i % 2 ? '#7b5a78' : '#a58aa0' });
    for (let i = 0; i < 14; i++) this.puff(x, y + 0.6, z, { spread: r * 4, v: [0, 6, 0], g: 18, life: 0.7, size: 0.22, c: ['#ffe08a', '#ff9db5', '#9af0e4'][i % 3] });
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff3c4', transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    mesh.position.set(x, y + 0.15, z);
    this.root.add(mesh);
    this.rings.push({ mesh, age: 0, r: r * 1.35 });
  }
  confetti(x: number, y: number, z: number) {
    for (let i = 0; i < 40; i++) this.puff(x, y, z, { spread: 5, v: [0, 9, 0], g: 9, life: 2 + Math.random(), size: 0.26, c: ['#ffb81f', '#ec3f93', '#0f9fa8', '#fff3e4', '#7b3fc4'][i % 5] });
  }
  skid(x: number, y: number, z: number, yaw: number) {
    this.skids.setMatrixAt(this.skidAt, m.compose(v.set(x, y + 0.03 + (this.skidAt % 7) * 0.001, z), q.setFromAxisAngle(s.set(0, 1, 0), yaw), s.set(1, 1, 1)));
    this.skidAt = (this.skidAt + 1) % 500;
    this.skids.count = Math.max(this.skids.count, this.skidAt || 500);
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
    this.skids.count = this.skidAt = 0;
    this.shake = 0;
  }
}
