import * as THREE from 'three';
import type { Look } from '../net/protocol';
import { Geo, shade, type V3 } from './geo';

/** Kart paints. Named so the garage can say them in words. */
export const PAINTS: { name: string; hex: string; trim: string }[] = [
  { name: 'Marigold', hex: '#ffb01f', trim: '#e4405f' }, { name: 'Chilli', hex: '#e63b4e', trim: '#ffd25e' },
  { name: 'Peacock', hex: '#0f9fa8', trim: '#ffb01f' }, { name: 'Jamun', hex: '#7b3fc4', trim: '#ff9db5' },
  { name: 'Mango leaf', hex: '#3aa655', trim: '#ffe08a' }, { name: 'Rani pink', hex: '#ec3f93', trim: '#46d3c6' },
  { name: 'Monsoon', hex: '#2f6fd6', trim: '#ffd25e' }, { name: 'Tender coconut', hex: '#b9d94c', trim: '#7a4a28' },
  { name: 'Limewash', hex: '#f6ecf5', trim: '#e63b4e' }, { name: 'Night', hex: '#46305a', trim: '#46d3c6' },
];
export const BODIES = ['Racer', 'Auto', 'Jeep'];
export const HATS = ['None', 'Cap', 'Traffic cone', 'Helmet', 'Coconut', 'Towel', 'Party hat'];
export const TEAM_NAMES = ['Peacocks', 'Chillies'];
export const TEAM_HEX = ['#0f9fa8', '#e63b4e'];
const TEAM_PAINT = [2, 1];

const SKIN = ['#c98a5a', '#a86b43', '#e0a878', '#8d5636'], HAIR = ['#2b1a2b', '#3a2320', '#1f1426'];

const wheelGeo = () => {
  const g = new Geo();
  g.tube(0.36, 0.36, 0.34, '#33203c', [0, 0, 0], [0, 0, Math.PI / 2], 14).tube(0.19, 0.19, 0.37, '#e9dfe8', [0, 0, 0], [0, 0, Math.PI / 2], 8);
  g.box(0.39, 0.3, 0.08, '#b9a7ba', [0, 0, 0]).box(0.39, 0.08, 0.3, '#b9a7ba', [0, 0, 0]);
  return g.bake();
};
let sharedWheel: THREE.BufferGeometry | null = null;
const paintMat = new THREE.MeshLambertMaterial({ vertexColors: true });
paintMat.userData.shared = true;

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

function headGeometry(slot: number, look: Look, photo: boolean): THREE.BufferGeometry {
  const g = new Geo(), skin = SKIN[slot % 4], hair = HAIR[slot % 3], p = PAINTS[look.paint] ?? PAINTS[0];
  g.soft(0.92, 0.94, 0.84, 0.36, skin, [0, 0.47, 0]);
  if (!photo) for (const x of [-0.48, 0.48]) g.ball(0.13, skin, [x, 0.45, 0], undefined, 2);
  g.soft(0.98, 0.62, 0.62, 0.28, hair, [0, 0.66, 0.17]).soft(0.96, 0.26, 0.8, 0.12, hair, [0, 0.89, 0]);
  const top = 0.98;
  switch (look.hat) {
    case 1: g.soft(1.02, 0.42, 0.92, 0.2, p.trim, [0, 0.93, 0.03]).soft(0.8, 0.09, 0.5, 0.04, p.hex, [0, 0.8, -0.6], [0.12, 0, 0]).ball(0.07, p.hex, [0, 1.15, 0.03]); break;
    case 2: g.box(0.95, 0.08, 0.95, '#f06a2a', [0, top, 0]).tube(0.07, 0.36, 0.95, '#f06a2a', [0, top + 0.48, 0], undefined, 14).tube(0.2, 0.27, 0.2, '#fff3e4', [0, top + 0.5, 0], undefined, 14); break;
    case 3: g.soft(1.12, 0.72, 1.06, 0.34, p.hex, [0, 0.82, 0.06]).soft(0.2, 0.74, 1.08, 0.08, p.trim, [0, 0.83, 0.06]).soft(1.0, 0.1, 0.3, 0.04, '#3a2446', [0, 0.72, -0.48]); break;
    case 4: g.add(new THREE.SphereGeometry(0.58, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#7a4a28', [0, 0.74, 0.02]).tube(0.59, 0.59, 0.07, '#fff3e4', [0, 0.75, 0.02], undefined, 14); for (let i = 0; i < 3; i++) g.ball(0.06, '#3a2320', [Math.cos(i * 2.1) * 0.14, 1.3, Math.sin(i * 2.1) * 0.14]); break;
    case 5: g.add(new THREE.TorusGeometry(0.43, 0.17, 7, 14), '#fff3e4', [0, 0.92, 0.02], [Math.PI / 2, 0.12, 0]).add(new THREE.TorusGeometry(0.3, 0.16, 7, 12), '#ffe0d2', [0.03, 1.08, 0.02], [Math.PI / 2, -0.2, 0]).box(0.28, 0.5, 0.08, '#fff3e4', [0.32, 0.72, 0.5], [0.2, 0, 0.15]).box(0.28, 0.08, 0.09, '#e63b4e', [0.37, 0.52, 0.56], [0.2, 0, 0.15]); break;
    case 6: g.tube(0.02, 0.34, 0.85, p.trim, [0, top + 0.36, 0], undefined, 12).ball(0.12, '#fff3e4', [0, top + 0.82, 0]); for (let i = 0; i < 5; i++) g.ball(0.055, p.hex, [Math.cos(i * 1.6) * (0.27 - i * 0.04), top + 0.1 + i * 0.14, Math.sin(i * 1.6) * (0.27 - i * 0.04)]); break;
    default: break;
  }
  return g.bake();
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

export class KartModel {
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();
  readonly head = new THREE.Group();
  private wheels: THREE.Mesh[] = [];
  private shadow: THREE.Mesh;
  private shield: THREE.Mesh;
  private flame: THREE.Mesh;
  private crown: THREE.Mesh;
  private roll = 0;
  private pitch = 0;
  private spin = 0;
  private lastYaw = 0;
  private steer = 0;

  constructor(readonly slot: number, look: Look, team: 0 | 1 | null, face: CanvasImageSource | null) {
    this.root.add(this.body);
    this.body.add(new THREE.Mesh(bodyGeometry(look, team), paintMat));
    const driver = new Geo(), shirt = team === null ? (PAINTS[look.paint] ?? PAINTS[0]).trim : TEAM_HEX[team];
    driver.soft(0.66, 0.6, 0.42, 0.18, shirt, [0, 0.86, 0.26]);
    for (const x of [-1, 1]) driver.soft(0.17, 0.17, 0.62, 0.08, shirt, [x * 0.35, 0.98, -0.02], [0.25, x * 0.32, 0] as V3).ball(0.11, SKIN[slot % 4], [x * 0.22, 1.02, -0.36]);
    driver.add(new THREE.TorusGeometry(0.22, 0.045, 6, 14), '#3a2446', [0, 1, -0.42], [-0.5, 0, 0]);
    this.body.add(new THREE.Mesh(driver.bake(), paintMat));

    this.head.position.set(0, 1.12, 0.2);
    if (look.body === 1) this.head.position.set(0, 1.04, 0.1);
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
    if (look.body === 1) this.head.scale.setScalar(0.86);
    this.body.add(this.head);

    sharedWheel ??= wheelGeo();
    const spots: V3[] = look.body === 1 ? [[0, 0.36, -1.02], [-0.72, 0.36, 0.78], [0.72, 0.36, 0.78]] : [[-0.76, 0.36, -0.84], [0.76, 0.36, -0.84], [-0.8, 0.36, 0.84], [0.8, 0.36, 0.84]];
    for (const s of spots) { const w = new THREE.Mesh(sharedWheel, paintMat); w.position.set(...s); w.rotation.order = 'YXZ'; this.wheels.push(w); this.root.add(w); }

    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(1.35, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#3a1430', transparent: true, opacity: 0.3, depthWrite: false }));
    this.shield = new THREE.Mesh(new THREE.IcosahedronGeometry(1.75, 2), new THREE.MeshBasicMaterial({ color: '#9af0e4', transparent: true, opacity: 0.22, depthWrite: false }));
    this.shield.position.y = 0.9;
    this.flame = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.5, 8).rotateX(Math.PI / 2).translate(0, 0.62, 2), new THREE.MeshBasicMaterial({ color: '#ffd05c' }));
    const cg = new Geo();
    cg.tube(0.42, 0.38, 0.22, '#ffc52e', [0, 0, 0], undefined, 12);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; cg.add(new THREE.ConeGeometry(0.14, 0.34, 5), '#ffc52e', [Math.cos(a) * 0.36, 0.24, Math.sin(a) * 0.36]).ball(0.07, '#e63b4e', [Math.cos(a) * 0.38, 0.44, Math.sin(a) * 0.38]); }
    this.crown = new THREE.Mesh(cg.bake(), paintMat);
    this.crown.position.y = look.hat ? 1.5 : 1.15;
    this.head.add(this.crown);
    this.crown.visible = this.shield.visible = this.flame.visible = false;
    this.root.add(this.shadow, this.shield, this.flame);
  }

  static crownMesh() {
    const k = new KartModel(0, { body: 0, paint: 0, hat: 0, horn: 0 }, null, null), m = k.crown;
    m.removeFromParent();
    k.dispose();
    m.visible = true;
    m.scale.setScalar(1.8);
    return m;
  }

  pose(o: { x: number; y: number; z: number; yaw: number; vx: number; vz: number; grounded: boolean; shield: boolean; star: boolean; boost: boolean; crowned: boolean; scale: number; groundY: number; slope: number }, t: number, dt: number) {
    const speed = -(o.vx * Math.sin(o.yaw) + o.vz * Math.cos(o.yaw));
    let turn = o.yaw - this.lastYaw;
    if (turn > Math.PI) turn -= Math.PI * 2; else if (turn < -Math.PI) turn += Math.PI * 2;
    this.lastYaw = o.yaw;
    const rate = dt > 0 ? Math.max(-3, Math.min(3, turn / dt)) : 0, k = 1 - Math.exp(-dt * 10);
    this.steer += (rate * 0.16 - this.steer) * k;
    this.roll += (rate * speed * 0.0035 - this.roll) * k;
    this.pitch += ((o.grounded ? o.slope : 0.1) - this.pitch) * k;
    this.spin += (speed * dt) / 0.36;
    this.root.position.set(o.x, o.y, o.z);
    this.root.rotation.set(this.pitch, o.yaw, 0, 'YXZ');
    this.root.scale.setScalar(o.scale);
    this.body.rotation.z = -this.roll;
    this.body.position.y = o.grounded ? Math.sin(t * 34 + this.slot) * 0.012 * Math.min(1, Math.abs(speed) / 8) : 0.05;
    this.head.rotation.set(0, this.steer * 0.9, this.roll * 1.5);
    this.wheels.forEach((w, i) => w.rotation.set(-this.spin, i < this.wheels.length - 2 ? this.steer : 0, 0));
    this.shadow.position.y = (o.groundY - o.y) / o.scale + 0.05;
    this.shadow.visible = o.groundY > -1e6;
    this.shadow.rotation.x = -this.pitch;
    const fall = Math.max(0, o.y - o.groundY);
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = 0.32 * Math.max(0.25, 1 - fall * 0.12);
    this.shield.visible = o.shield || o.star;
    if (this.shield.visible) {
      const m = this.shield.material as THREE.MeshBasicMaterial;
      if (o.star) m.color.setHSL((t * 1.4) % 1, 0.95, 0.62); else m.color.set('#9af0e4');
      m.opacity = o.star ? 0.34 : 0.16 + 0.08 * Math.sin(t * 12);
      this.shield.scale.setScalar(1 + Math.sin(t * 9) * 0.03);
    }
    this.flame.visible = o.boost || o.star;
    this.flame.scale.set(1, 1, 0.8 + Math.sin(t * 60) * 0.25);
    this.crown.visible = o.crowned;
    this.crown.rotation.y = t * 1.5;
  }

  dispose() {
    this.root.traverse((n) => {
      const m = n as THREE.Mesh;
      if (m.geometry && m.geometry !== sharedWheel) m.geometry.dispose();
      const mat = m.material as THREE.MeshBasicMaterial | undefined;
      if (mat && mat !== (paintMat as unknown)) { mat.map?.dispose(); mat.dispose(); }
    });
    this.root.removeFromParent();
  }
}
