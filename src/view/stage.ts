/** Owns the canvas: draws the arena, karts and effects, the chase camera and the rear-view mirror. */
import * as THREE from 'three';
import { ARENAS, groundAt, insideSolid, type Arena } from '../game/arena';
import type { ArenaId, GameEvent, WeaponId } from '../game/types';
import type { Frame, ViewKart } from '../net/client';
import type { Look } from '../net/protocol';
import { Fx } from './fx';
import { dispose, Geo } from './geo';
import { KartModel, rambutan, setPaint, TEAM_HEX } from './kart';
import { throwPath } from '../game/throw';
import { buildWorld, fading, sky, type World } from './world';

export interface StageDriver {
  slot: number;
  name: string;
  look: Look;
  team: 0 | 1 | null;
  face: string;
}

export interface MirrorBox { x: number; y: number; w: number; h: number }

/** Size of the pickups. The decoy one has to match exactly. */
const CRATE = 0.56;

const v = new THREE.Vector3(), w = new THREE.Vector3();

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(66, 1, 0.1, 700);
  readonly fx = new Fx();
  quality: 'high' | 'low' = 'high';
  /** Where the page wants the mirror drawn, in CSS pixels, or null for off. */
  mirror: MirrorBox | null = null;
  scale = 1;
  /** Milliseconds a frame may take before the picture is made simpler, and whether shadows may go too. */
  budget = 21;
  auto = true;
  /** How far back the camera sits, and whether it leans into turns. */
  view: 'near' | 'normal' | 'wide' = 'normal';
  tilt = true;
  /** Looking back over the shoulder. */
  behind = false;
  private wasBehind = false;
  /** Set while a throw is being held: how far it is pulled, 0 to 1, and how wide the kart is. */
  aim: { pull: number; radius: number } | null = null;
  /** Twist: everyone else is only a shadow. */
  ghost = false;
  onSound: (kind: 'boom' | 'pick' | 'smash' | 'fire' | 'grab' | 'freeze' | 'flag', near: number, what?: string) => void = () => {};

  private world: World | null = null;
  private built = '';
  private arena: Arena | null = null;
  private karts = new Map<number, { key: string; model: KartModel; tag: THREE.Sprite; bar: THREE.Sprite; skid: number }>();
  private drivers = new Map<number, StageDriver>();
  private faces = new Map<string, HTMLImageElement>();
  private things = new Map<number, THREE.Object3D>();
  private crates: THREE.InstancedMesh | null = null;
  private crateGlow: THREE.InstancedMesh | null = null;
  private crown: THREE.Mesh | null = null;
  private protos: Record<string, THREE.Object3D>;
  private poles: { root: THREE.Group; cloth: THREE.Mesh; beam: THREE.Mesh }[] | null = null;
  private beam: THREE.Mesh;
  private skyLight: THREE.WebGLRenderTarget | null = null;
  private back = new THREE.PerspectiveCamera(46, 4, 0.1, 700);
  private mirrorRT = new THREE.WebGLRenderTarget(512, 128, { samples: 0 });
  private mirrorScene = new THREE.Scene();
  private mirrorCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private camYaw = 0;
  private camRoll = 0;
  private camPos = new THREE.Vector3();
  private camReady = false;
  private camDist = 6;
  private watching = -1;
  private time = 0;
  private frames = 0;
  private slow = 0;
  private ratio = 1;
  private sun = new THREE.DirectionalLight('#fff', 2.1);
  private hemi = new THREE.HemisphereLight('#fff', '#fff', 2);

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // The street never moves, so its shadows are drawn once per arena, not every frame.
    this.renderer.shadowMap.autoUpdate = false;
    this.dots.frustumCulled = false;
    this.dots.visible = this.spot.visible = false;
    this.scene.add(this.dots, this.spot, this.camera, this.fx.root, this.sun, this.sun.target, this.hemi);
    this.sun.castShadow = true;
    const fine = matchMedia('(pointer: coarse)').matches ? 2048 : 4096;
    this.sun.shadow.mapSize.set(fine, fine);
    this.sun.shadow.bias = -0.0015;
    this.sun.shadow.normalBias = 0.12;
    this.protos = makeThings();
    this.beam = beam('#ffd05c');
    this.beam.visible = this.dots.visible = this.spot.visible = false;
    this.scene.add(this.beam);
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { t: { value: this.mirrorRT.texture } }, depthTest: false,
      // Flipped left to right, the way a real mirror shows it.
      vertexShader: 'varying vec2 u; void main(){ u = vec2(1. - uv.x, uv.y); gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: 'uniform sampler2D t; varying vec2 u; void main(){ gl_FragColor = vec4(texture2D(t, u).rgb, 1.);\n#include <colorspace_fragment>\n}',
    }));
    quad.frustumCulled = false;
    this.mirrorScene.add(quad);
    this.ratio = Math.min(window.devicePixelRatio || 1, 2);
  }

  /** Clears marks and smoke and puts the camera back behind the kart. */
  newRound() {
    this.fx.clear();
    this.camReady = false;
  }

  setArena(id: ArenaId) {
    if (this.arena?.id === id && this.built === this.quality) return;
    this.built = this.quality;
    if (this.world) dispose(this.world.root);
    for (const m of [this.crates, this.crateGlow]) if (m) dispose(m);
    for (const o of this.things.values()) o.removeFromParent();
    this.things.clear();
    this.fx.clear();
    this.camReady = false;
    const a = (this.arena = ARENAS[id]);
    this.world = buildWorld(a, this.quality === 'high');
    this.scene.add(this.world.root);
    this.scene.fog = new THREE.Fog(a.sky.fog, 95, 340);
    // Glossy karts mirror the sky of the place they are in. Every kart is rebuilt with the new paint.
    this.skyLight?.dispose();
    this.skyLight = null;
    if (this.quality === 'high') {
      const maker = new THREE.PMREMGenerator(this.renderer), s = new THREE.Scene(), d = sky(a);
      s.add(d, new THREE.Mesh(new THREE.CircleGeometry(400, 24).rotateX(-Math.PI / 2).translate(0, -12, 0), new THREE.MeshBasicMaterial({ color: a.sky.fog })));
      this.skyLight = maker.fromScene(s, 0.03, 1, 1000);
      maker.dispose();
      for (const o of [...s.children]) dispose(o);
    }
    setPaint(this.quality === 'high', this.skyLight?.texture ?? null);
    for (const k of this.karts.values()) this.scrap(k);
    this.karts.clear();
    for (const f of this.poles ?? []) dispose(f.root);
    this.poles = null;
    if (this.crown) { this.crown.removeFromParent(); this.crown = null; }
    this.hemi.color.set(a.sky.sun).lerp(new THREE.Color('#ffffff'), 0.5);
    this.hemi.groundColor.set(a.sky.fog).multiplyScalar(0.75);
    this.sun.color.set(a.sky.sun);
    this.sun.position.set(-82, 116, -90);
    const c = this.sun.shadow.camera, r = a.half * 1.18;
    c.left = c.bottom = -r; c.right = c.top = r; c.near = 10; c.far = 340;
    c.updateProjectionMatrix();
    this.renderer.shadowMap.needsUpdate = true;
    this.crates = new THREE.InstancedMesh(tiffin(), new THREE.MeshLambertMaterial({ vertexColors: true }), a.crates.length);
    this.crateGlow = new THREE.InstancedMesh(new THREE.RingGeometry(0.62, 0.78, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffe08a', transparent: true, opacity: 0.75, depthWrite: false }), a.crates.length);
    this.scene.add(this.crates, this.crateGlow);
  }

  setDrivers(list: StageDriver[]) {
    this.drivers = new Map(list.map((d) => [d.slot, d]));
    for (const d of list) if (d.face && !this.faces.has(d.face)) {
      const i = new Image();
      i.src = d.face;
      this.faces.set(d.face, i);
    }
    for (const [slot, k] of this.karts) if (!this.drivers.has(slot)) { this.scrap(k); this.karts.delete(slot); }
  }

  private scrap(k: { model: KartModel; tag: THREE.Sprite; bar: THREE.Sprite }) {
    k.model.dispose();
    k.tag.material.map?.dispose();
    for (const s of [k.tag, k.bar]) { s.material.dispose(); s.removeFromParent(); }
  }

  private kart(slot: number) {
    const d = this.drivers.get(slot);
    if (!d) return null;
    const img = d.face ? this.faces.get(d.face) : null, ready = !!img?.complete && img.naturalWidth > 0;
    const key = JSON.stringify([this.built, d.look, d.team, d.name, ready ? d.face.length + d.face.slice(-24) : '']);
    let k = this.karts.get(slot);
    if (k?.key !== key) {
      if (k) this.scrap(k);
      const model = new KartModel(slot, d.look, d.team, ready ? img! : null);
      const tag = nameTag(d.name, d.team === null ? '#2b1030' : TEAM_HEX[d.team]);
      const bar = new THREE.Sprite(new THREE.SpriteMaterial({ color: '#ff5f7e', depthTest: true, transparent: true, fog: false }));
      this.scene.add(model.root, tag, bar);
      k = { key, model, tag, bar, skid: 0 };
      this.karts.set(slot, k);
    }
    return k;
  }

  resize(width: number, height: number) {
    this.renderer.setPixelRatio(this.ratio * this.scale);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
  private get size() { return this.renderer.getSize(new THREE.Vector2()); }

  /** Draws one frame of a match. `follow` is the kart the camera rides with. */
  draw(f: Frame, follow: number, dt: number) {
    const a = this.arena;
    if (!a) return;
    this.time += dt;
    const t = this.time, seen = new Set<number>();
    for (const s of f.karts) {
      const k = this.kart(s.slot);
      if (!k) continue;
      seen.add(s.slot);
      const show = s.alive, mine = s.slot === follow, ghost = this.ghost && !mine && !s.frozen && !s.overdrive && !s.titan, size0 = s.titan ? 1 : this.size0;
      k.model.root.visible = show;
      k.tag.visible = k.bar.visible = show && !mine && !ghost;
      if (!show) continue;
      const g = groundAt(a, s.x, s.z, s.y + 0.2), long = 0.9 * size0, side = 0.75 * size0;
      const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw), h = (l: number, w: number) => groundAt(a, s.x + fx * l - fz * w, s.z + fz * l + fx * w, s.y + 0.6);
      const tip = (p: number, q: number, d: number) => { const e = Number.isFinite(p) && Number.isFinite(q) ? Math.atan2(p - q, d) : 0; return Math.abs(e) < 0.8 ? e : 0; };
      k.model.carry(s.overdrive || s.blades ? '' : (s.weapon ?? ''), () => this.gear(s.weapon!));
      k.model.pose({ ...s, ghost, crowned: f.crown?.holder === s.slot, scale: size0, groundY: g, slope: tip(h(long, 0), h(-long, 0), long * 2), bank: tip(h(0, -side), h(0, side), -side * 2) }, t, dt);
      const high = s.y + (s.titan ? 5.2 : 3.35 * size0);
      k.tag.position.set(s.x, high, s.z);
      // Tags shrink as a kart comes close, so a passing name never covers the road, and grow a little far away.
      const size = Math.max(0.28, Math.min(1.8, this.camera.position.distanceTo(k.tag.position) / 17));
      k.tag.scale.set(3.4 * size, 0.77 * size, 1);
      k.bar.position.set(s.x, high - 0.46 * size, s.z);
      k.bar.scale.set(1.7 * size * Math.min(1, s.hp / 100), 0.13 * size, 1);
      if (!ghost) this.trail(s, k, fx, fz, dt);
    }
    for (const [slot, k] of this.karts) if (!seen.has(slot)) k.model.root.visible = k.tag.visible = k.bar.visible = false;
    this.drawThings(f, t);
    this.drawCrates(f, a, t);
    this.drawFlags(f, a, t);
    this.drawAim(a, f.karts.find((k) => k.slot === follow));
    if (f.crown && f.crown.holder < 0) {
      if (!this.crown) { this.crown = KartModel.crownMesh(); this.scene.add(this.crown); }
      this.crown.visible = true;
      this.crown.position.set(f.crown.x, f.crown.y + 1.2 + Math.sin(t * 2.5) * 0.15, f.crown.z);
      this.crown.rotation.y = t * 1.6;
    } else if (this.crown) this.crown.visible = false;
    // A shaft of light over the thing everyone wants, so it can be found from across the map.
    const prize = f.crown ?? f.things.find((o) => o.kind === 'key') ?? f.karts.find((k) => k.titan && k.slot !== follow);
    this.beam.visible = !!prize && !(f.crown && f.crown.holder === follow);
    if (prize) this.beam.position.set(prize.x, prize.y, prize.z);
    this.fx.update(dt, this.camera.position);
    this.world?.animate(t);
    this.chase(f, follow, dt);
    this.render(f.karts.find((k) => k.slot === follow), dt);
  }
  /** Size of an ordinary kart: the tiny and big twists change it. */
  size0 = 1;

  private dots = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.17, 1), new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false }), 84);
  private spot = new THREE.Group().add(
    new THREE.Mesh(new THREE.CircleGeometry(1.75, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#2a1030', transparent: true, opacity: 0.5, depthWrite: false, fog: false })),
    new THREE.Mesh(new THREE.RingGeometry(1.15, 1.6, 32).rotateX(-Math.PI / 2).translate(0, 0.03, 0), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, depthWrite: false, fog: false })));
  private path: number[] = [];
  /** A dotted line and a ring show where a throw will land if it is let go now. */
  private drawAim(a: Arena, me: ViewKart | undefined) {
    const on = !!this.aim && !!me?.alive;
    this.dots.visible = this.spot.visible = on;
    if (!on) return;
    const p = throwPath(a, me!, this.aim!.radius, this.aim!.pull, this.path), n = Math.min(84, p.length / 3), m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) { const s = 1 - (i / n) * 0.35; m.makeScale(s, s, s).setPosition(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); this.dots.setMatrixAt(i, m); }
    this.dots.count = n;
    this.dots.instanceMatrix.needsUpdate = true;
    const x = p[p.length - 3], z = p[p.length - 1], g = groundAt(a, x, z, p[p.length - 2] + 1);
    this.spot.visible = g > -Infinity;
    this.spot.position.set(x, g + 0.12, z);
  }

  /** A small copy of the weapon for the back of the kart. */
  private gear(w: WeaponId): THREE.Object3D | null {
    const p = this.protos[w === 'mg' ? 'bullet' : w];
    if (!p) return null;
    const m = p.clone();
    m.scale.multiplyScalar({ rocket: 0.95, mg: 1.2, grenade: 0.75, mine: 0.6, decoy: 0.36, cannon: 0.5, sticky: 0.6, blades: 1.1, overdrive: 0.6 }[w as string] ?? 0.8);
    return m;
  }

  private drawFlags(f: Frame, a: Arena, t: number) {
    if (!f.flags) { for (const p of this.poles ?? []) p.root.visible = false; return; }
    this.poles ??= f.flags.map((_, i) => {
      const g = new Geo(), root = new THREE.Group(), b = a.bases[i];
      g.tube(0.07, 0.09, 3.4, '#f0e4ec', [0, 1.7, 0], undefined, 8).ball(0.14, '#ffc52e', [0, 3.45, 0], undefined, 2);
      const mat = new THREE.MeshLambertMaterial({ vertexColors: true }), cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.05, 6, 1).translate(0.92, 2.8, 0), new THREE.MeshLambertMaterial({ color: TEAM_HEX[i], side: THREE.DoubleSide }));
      root.add(new THREE.Mesh(g.bake(), mat), cloth);
      const ring = new Geo();
      for (let k = 0; k < 16; k++) { const q = (k / 16) * Math.PI * 2; ring.box(1.36, 0.05, 0.5, k % 2 ? '#fff3e4' : TEAM_HEX[i], [Math.cos(q) * 3.3, 0.03, Math.sin(q) * 3.3], [0, -q + Math.PI / 2, 0]); }
      const base = new THREE.Mesh(ring.bake(), mat), light = beam(TEAM_HEX[i]);
      base.position.set(b.x, b.y, b.z);
      const all = new THREE.Group();
      all.add(root, base, light);
      this.scene.add(all);
      return { root: all, cloth, beam: light };
    });
    f.flags.forEach((s, i) => {
      const p = this.poles![i], pole = p.root.children[0], k = s.holder >= 0 ? f.karts.find((o) => o.slot === s.holder) : null;
      p.root.visible = true;
      const at = k ?? s;
      pole.position.set(at.x + (k ? Math.sin(k.yaw) * 0.9 : 0), at.y + (k ? 0.7 : 0), at.z + (k ? Math.cos(k.yaw) * 0.9 : 0));
      pole.rotation.set(0, k ? k.yaw + Math.PI / 2 : 0.6 + i * 2, s.home || k ? 0 : 0.35);
      p.beam.position.set(at.x, at.y, at.z);
      const v3 = p.cloth.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let q = 0; q < v3.count; q++) v3.setZ(q, Math.sin(t * 7 - v3.getX(q) * 3.2) * 0.13 * v3.getX(q));
      v3.needsUpdate = true;
    });
  }

  private trail(s: ViewKart, k: { skid: number }, fx: number, fz: number, dt: number) {
    const speed = Math.hypot(s.vx, s.vz), slide = Math.abs(s.vx * -fz + s.vz * fx);
    k.skid -= dt;
    // Exhaust while pulling away, and dust from the back wheels on grass and sand.
    if (this.quality === 'high' && s.grounded && !s.frozen && speed < 9 && speed > 0.8 && Math.random() < dt * 22) { const e = Math.random() < 0.5 ? 0.3 : -0.3; this.fx.cloud(s.x - fx * 1.45 - fz * e, s.y + 1.15, s.z - fz * 1.45 + fx * e, { v: [s.vx * 0.5, 0.8, s.vz * 0.5], spread: 0.2, life: 0.7, size: 0.2, grow: 0.7, a: 0.4, c: '#cfc4d0' }); }
    if (s.frozen && Math.random() < dt * 12) this.fx.puff(s.x, s.y + 1.2, s.z, { spread: 2, life: 0.6, size: 0.18, c: '#e9fbff' });
    if (s.grounded && slide > 2.3 && speed > 5 && k.skid <= 0) {
      k.skid = 0.032;
      for (const e of [-0.8, 0.8]) {
        const x = s.x - fx * 0.9 - fz * e, z = s.z - fz * 0.9 + fx * e;
        this.fx.skid(x, s.y, z, s.yaw);
        if (this.quality === 'high' || Math.random() < 0.4) this.fx.cloud(x, s.y + 0.25, z, { v: [s.vx * 0.15, 0.7, s.vz * 0.15], spread: 0.5, life: 0.95, size: 0.55, grow: 1.7, a: 0.42, c: '#f1e8ea' });
      }
    }
    if (s.overdrive && Math.random() < dt * 40) this.fx.puff(s.x, s.y + 1, s.z, { spread: 3, life: 0.5, size: 0.24, c: ['#ffe08a', '#ff9db5', '#9af0e4'][Math.floor(Math.random() * 3)] });
    if (s.hp < 35 && s.hp > 1 && Math.random() < dt * 14) this.fx.cloud(s.x - fx, s.y + 1, s.z - fz, { v: [0, 2.4, 0], spread: 0.5, life: 1, size: 0.5, grow: 1.3, a: 0.6, c: '#4a3a50' });
  }

  private drawThings(f: Frame, t: number) {
    const live = new Set<number>();
    for (const s of f.things) {
      live.add(s.id);
      let o = this.things.get(s.id);
      if (!o) { o = this.protos[s.kind].clone(); this.things.set(s.id, o); this.scene.add(o); o.position.set(s.x, s.y, s.z); }
      if (s.kind === 'cell' || s.kind === 'scrap' || s.kind === 'key') {
        o.position.set(s.x, s.y + 0.75 + Math.sin(t * 2.4 + s.id) * 0.12, s.z);
        o.rotation.y = t * 1.8 + s.id;
        continue;
      }
      const dx = s.x - o.position.x, dz = s.z - o.position.z, moved = dx * dx + dz * dz > 1e-5;
      if (moved) o.rotation.y = Math.atan2(-dx, -dz);
      o.position.set(s.x, s.y, s.z);
      if (s.kind === 'rocket' || s.kind === 'cannon') {
        if (s.kind === 'rocket') o.rotation.z = t * 9;
        const big = s.kind === 'cannon' ? 1.9 : 1;
        this.fx.puff(s.x, s.y, s.z, { spread: 0.4 * big, life: 0.18 * big, size: 0.3 * big, c: Math.random() < 0.5 ? '#ffb81f' : '#fff0b8' });
        this.fx.cloud(s.x, s.y, s.z, { spread: 0.3, life: 0.7 * big, size: 0.5 * big, grow: 1.1 * big, a: 0.4, c: '#d8ccd6' });
      } else if (s.kind === 'grenade') o.rotation.x = t * 8;
      else if (s.kind === 'sticky') { if (moved) o.rotation.x = t * 5; else { o.scale.setScalar(1 + Math.max(0, Math.sin(t * 11)) * 0.14); if (Math.random() < 0.2) this.fx.puff(s.x, s.y + 0.9, s.z, { spread: 1.2, v: [0, 2, 0], life: 0.35, size: 0.14, c: '#ffe08a' }); } }
      else if (s.kind === 'cryo') { o.rotation.x = t * 6; this.fx.cloud(s.x, s.y, s.z, { spread: 0.4, life: 0.5, size: 0.5, grow: 0.8, a: 0.5, c: '#e4f8ff' }); }
      else if (s.kind === 'drone') {
        const foe = f.karts.reduce<ViewKart | null>((b, k) => (k.alive && k.slot !== s.owner && (!b || Math.hypot(k.x - s.x, k.z - s.z) < Math.hypot(b.x - s.x, b.z - s.z)) ? k : b), null);
        if (!moved && foe) o.rotation.y = Math.atan2(s.x - foe.x, s.z - foe.z);
        const flap = Math.sin(t * 16) * 0.7;
        o.children[1].rotation.z = flap; o.children[2].rotation.z = -flap;
        o.position.y += Math.sin(t * 5) * 0.12;
      } else if (s.kind === 'mine') { o.rotation.y = t * 7; if (Math.random() < 0.25) this.fx.puff(s.x + Math.cos(t * 7) * 0.6, s.y + 0.2, s.z + Math.sin(t * 7) * 0.6, { v: [Math.cos(t * 7) * 2, 1.5, Math.sin(t * 7) * 2], life: 0.3, size: 0.16, c: '#ffe08a' }); }
    }
    for (const [id, o] of this.things) if (!live.has(id)) { o.removeFromParent(); this.things.delete(id); }
  }

  private drawCrates(f: Frame, a: Arena, t: number) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    a.crates.forEach((c, i) => {
      const on = f.crates[i] ? 1 : 0;
      q.setFromAxisAngle(w.set(0, 1, 0), t * 1.3 + i);
      this.crates!.setMatrixAt(i, m.compose(v.set(c.x, c.y + 0.4 + Math.sin(t * 2.2 + i) * 0.1, c.z), q, w.set(on * CRATE, on * CRATE, on * CRATE)));
      this.crateGlow!.setMatrixAt(i, m.makeScale(on, on, on).setPosition(c.x, c.y + 0.06, c.z));
    });
    this.crates!.instanceMatrix.needsUpdate = this.crateGlow!.instanceMatrix.needsUpdate = true;
  }

  /** How far back the camera can sit at this height before a wall gets between it and the kart. */
  private clear(k: { x: number; y: number; z: number }, sx: number, sz: number, full: number, up: number) {
    if (!this.arena) return full;
    for (let q = 1.5; q < full; q += 0.5) {
      const cx = k.x + sx * (q + 0.7), cy = k.y + 0.8 + (up - 0.8) * (q / full), cz = k.z + sz * (q + 0.7);
      if ([-0.6, 0, 0.6].some((e) => insideSolid(this.arena!, cx + sz * e, cy, cz - sx * e))) return q;
    }
    return full;
  }

  private chase(f: Frame, follow: number, dt: number) {
    let k = f.karts.find((o) => o.slot === follow);
    if (k && !k.alive) k = f.karts.find((o) => o.slot === this.watching && o.alive) ?? k;
    else this.watching = -1;
    if (!k) return;
    let d = k.yaw - this.camYaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    if (!this.camReady || Math.abs(d) > 2.6) { this.camYaw = k.yaw; d = 0; }
    // The camera swings round a little after the kart, so a drift shows as a drift.
    const swing = d * (1 - Math.exp(-dt * 5.2));
    this.camYaw += swing;
    const speed = Math.hypot(k.vx, k.vz), wide = this.camera.aspect > 1.2, far = { near: 0.78, normal: 1, wide: 1.32 }[this.view] * (k.titan ? 1.35 : Math.max(1, this.size0));
    const full = ((wide ? 8.5 : 10.8) + speed * 0.05) * far, low = (wide ? 4.8 : 6.2) * far, look = this.camYaw + (this.behind ? Math.PI : 0), sx = Math.sin(look), sz = Math.cos(look);
    if (this.behind !== this.wasBehind) { this.wasBehind = this.behind; this.camReady = false; }
    // With a wall behind the kart, look over it from higher up. Come closer only if that isn't enough.
    let up = low, room = 0;
    for (const lift of [0, 1.5, 3, 4.5]) {
      const d = this.clear(k, sx, sz, full, low + lift);
      if (d > room + 0.4) { room = d; up = low + lift; }
      if (d >= full) break;
    }
    this.camDist = !this.camReady || room < this.camDist ? room : this.camDist + (room - this.camDist) * (1 - Math.exp(-dt * 5));
    const dist = this.camDist;
    v.set(k.x + sx * dist, k.y + up, k.z + sz * dist);
    if (!this.camReady) this.camPos.copy(v);
    else { this.camPos.x = v.x; this.camPos.z = v.z; this.camPos.y += (v.y - this.camPos.y) * (1 - Math.exp(-dt * 7)); }
    this.camReady = true;
    const sh = this.fx.shake * this.fx.shake * 0.55;
    this.camera.position.set(this.camPos.x + (Math.random() - 0.5) * sh, this.camPos.y + (Math.random() - 0.5) * sh, this.camPos.z + (Math.random() - 0.5) * sh);
    this.camera.lookAt(k.x - sx * 3.4, k.y + 0.9 + (this.camPos.y - k.y - up) * 0.3, k.z - sz * 3.4);
    const lean = this.tilt && dt > 0 ? Math.max(-0.05, Math.min(0.05, (swing / dt) * speed * 0.0013)) : 0;
    this.camRoll += (lean - this.camRoll) * (1 - Math.exp(-dt * 4));
    this.camera.rotateZ(this.camRoll);
    const fov = (wide ? 56 : 68) + Math.min(6, speed * 0.32) + (k.boost ? 5 : 0);
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-dt * 5)); this.camera.updateProjectionMatrix(); }
  }

  private render(me: ViewKart | undefined, dt: number) {
    fading.value = 1;
    const r = this.renderer, size = this.size;
    r.setRenderTarget(null);
    r.setViewport(0, 0, size.x, size.y);
    r.render(this.scene, this.camera);
    if (this.mirror && me?.alive) {
      // Half rate is plenty for a mirror and saves a phone real work. Simple graphics settle for a third.
      if (this.frames % (this.quality === 'low' ? 3 : 2) === 0) {
        const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw);
        this.back.position.set(me.x - fx * 1.4, me.y + 2, me.z - fz * 1.4);
        this.back.lookAt(me.x - fx * 14, me.y + 0.7, me.z - fz * 14);
        this.back.aspect = this.mirror.w / this.mirror.h;
        this.back.updateProjectionMatrix();
        const own = this.karts.get(me.slot);
        if (own) own.model.root.visible = false;
        r.setRenderTarget(this.mirrorRT);
        r.render(this.scene, this.back);
        r.setRenderTarget(null);
        if (own) own.model.root.visible = true;
      }
      const b = this.mirror;
      r.autoClear = false;
      r.setScissorTest(true);
      r.setViewport(b.x, size.y - b.y - b.h, b.w, b.h);
      r.setScissor(b.x, size.y - b.y - b.h, b.w, b.h);
      r.render(this.mirrorScene, this.mirrorCam);
      r.setScissorTest(false);
      r.autoClear = true;
    }
    this.frames++;
    // Drop sharpness step by step if this phone can't keep up.
    this.slow = this.slow * 0.97 + dt * 1000 * 0.03;
    if (this.frames % 120 === 0 && this.slow > this.budget && document.visibilityState === 'visible') {
      if (this.scale > 0.5) { this.scale = Math.max(0.5, this.scale - 0.15); this.slow = 0; this.resize(size.x, size.y); }
      else if (this.auto && this.quality === 'high') { this.quality = 'low'; this.slow = 0; }
    }
  }

  /** Where the kart in the menus stands. */
  stand = { x: -9.5, z: 20.5 };

  /** Menu backdrop: one kart turning slowly in the street, set to one side so text has room. */
  showcase(look: Look, face: string, dt: number, side: number, lift: number, close = 1) {
    this.setArena('plaza');
    this.time += dt;
    this.setDrivers([{ slot: 0, name: 'You', look, team: null, face }]);
    const k = this.kart(0)!;
    for (const [s, o] of this.karts) if (s !== 0) o.model.root.visible = o.tag.visible = o.bar.visible = false;
    for (const o of this.things.values()) o.visible = false;
    if (this.crown) this.crown.visible = false;
    this.beam.visible = false;
    for (const p of this.poles ?? []) p.root.visible = false;
    k.model.root.visible = true;
    k.tag.visible = k.bar.visible = false;
    const { x, z } = this.stand, yaw = Math.PI * 0.86 + Math.sin(this.time * 0.45) * 0.5;
    k.model.carry('', () => null);
    k.model.pose({ x, y: 0, z, yaw, vx: 0, vz: 0, grounded: true, shield: false, overdrive: false, boost: false, blades: false, frozen: false, titan: false, ghost: false, crowned: false, scale: 1, groundY: 0, slope: 0, bank: 0 }, this.time, dt);
    this.drawCrates({ karts: [], things: [], crates: this.arena!.crates.map(() => true), crown: null, flags: null, timeLeft: 0, live: false }, this.arena!, this.time);
    this.fx.update(dt);
    this.world?.animate(this.time);
    const size = this.size;
    fading.value = 0;
    this.camera.position.set(x + 1.6 * close, 1.75, z + 5.4 * close);
    this.camera.lookAt(x, 1.25, z);
    this.camera.fov = 50;
    this.camera.setViewOffset(size.x, size.y, -size.x * side, -size.y * lift, size.x, size.y);
    this.renderer.setRenderTarget(null);
    this.renderer.setViewport(0, 0, size.x, size.y);
    this.renderer.render(this.scene, this.camera);
    this.camera.clearViewOffset();
    this.camReady = false;
  }

  /** Plays a celebration round the kart in the menu, so it can be tried before picking it. */
  tryCheer(kind: number) { this.fx.cheer(kind, this.stand.x, 1.6, this.stand.z); }

  event(e: GameEvent, f: Frame | null, me: number) {
    const at = (s: number) => f?.karts.find((k) => k.slot === s), my = at(me);
    const near = (x: number, z: number) => (my ? Math.max(0, 1 - Math.hypot(x - my.x, z - my.z) / 45) : 0.5);
    if (e.t === 'boom') {
      const n = near(e.x, e.z);
      this.fx.boom(e.x, e.y, e.z, e.r);
      this.fx.shake = Math.min(1, this.fx.shake + n * n * 0.9);
      this.onSound('boom', n);
    } else if (e.t === 'smash') {
      const k = at(e.to);
      if (k) {
        for (let i = 0; i < 22; i++) this.fx.puff(k.x, k.y + 0.8, k.z, { spread: 7, v: [0, 6, 0], g: 20, life: 1.1, size: 0.3, c: ['#33203c', '#ffb81f', '#e63b4e', '#cdbfce'][i % 4] });
        if (e.how !== 'fall') this.fx.boom(k.x, k.y, k.z, 2.6);
        this.onSound('smash', near(k.x, k.z));
      }
      const by = at(e.by), who = this.drivers.get(e.by);
      if (by && who) this.fx.cheer(who.look.cheer, by.x, by.y + 1.5, by.z, this.quality === 'low');
      if (e.to === me) { this.watching = e.by; this.fx.shake = 1; }
    } else if (e.t === 'pick') { const k = at(e.slot); if (k) this.onSound('pick', e.slot === me ? 1 : near(k.x, k.z) * 0.3); }
    else if (e.t === 'fire') { const k = at(e.slot); if (k) this.onSound('fire', e.slot === me ? 1 : near(k.x, k.z) * 0.5, e.weapon); }
    else if (e.t === 'grab') { const k = at(e.slot); if (k) { for (let i = 0; i < 8; i++) this.fx.puff(k.x, k.y + 1, k.z, { spread: 3, v: [0, 3, 0], g: 8, life: 0.5, size: 0.18, c: e.kind === 'key' ? '#ffe08a' : i % 2 ? '#ffb01f' : '#fff3c4' }); this.onSound('grab', e.slot === me ? 1 : near(k.x, k.z) * 0.25, e.kind); } }
    else if (e.t === 'freeze') { const k = at(e.slot); if (k) { for (let i = 0; i < 16; i++) this.fx.puff(k.x, k.y + 1, k.z, { spread: 5, v: [0, 3, 0], g: 9, life: 0.7, size: 0.24, c: i % 2 ? '#d5f5ff' : '#8fd8f2' }); this.onSound('freeze', near(k.x, k.z)); } }
    else if (e.t === 'flag') { const k = at(e.slot); this.onSound('flag', 1, e.what); if (e.what === 'scored' && k) this.fx.cheer(this.drivers.get(e.slot)?.look.cheer ?? 0, k.x, k.y + 2, k.z); }
    else if (e.t === 'hit' && e.to === me) this.fx.shake = Math.min(1, this.fx.shake + e.dmg / 90);
  }

  /** Screen position of a kart, for chat bubbles. */
  project(slot: number): { x: number; y: number } | null {
    const k = this.karts.get(slot);
    if (!k?.model.root.visible) return null;
    v.copy(k.model.root.position);
    v.y += 3.9;
    v.project(this.camera);
    if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) return null;
    const s = this.size;
    return { x: ((v.x + 1) / 2) * s.x, y: ((1 - v.y) / 2) * s.y };
  }
}

function nameTag(name: string, back: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 320; c.height = 72;
  const g = c.getContext('2d')!;
  g.font = '700 38px "Anek Malayalam Variable", sans-serif';
  const w2 = Math.min(312, g.measureText(name).width + 36);
  g.globalAlpha = 0.86;
  g.fillStyle = back;
  g.beginPath(); g.roundRect(160 - w2 / 2, 8, w2, 56, 16); g.fill();
  g.globalAlpha = 1;
  g.fillStyle = '#fff';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(name, 160, 39, 290);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, fog: false }));
  s.scale.set(3.4, 0.77, 1);
  return s;
}

/** The pickup: a steel lunch carrier with a marigold ring round it. */
function tiffin(decoy = false): THREE.BufferGeometry {
  const g = new Geo(), a = decoy ? '#e9c9cf' : '#e4e9ee', b = decoy ? '#c79aa6' : '#b3bfca';
  for (let i = 0; i < 3; i++) g.tube(0.52, 0.52, 0.36, a, [0, 0.24 + i * 0.42, 0], undefined, 12).tube(0.56, 0.56, 0.06, b, [0, 0.44 + i * 0.42, 0], undefined, 12);
  g.tube(0.3, 0.5, 0.16, a, [0, 1.38, 0], undefined, 12);
  for (const x of [-0.6, 0.6]) g.box(0.08, 1.5, 0.16, b, [x, 0.85, 0]);
  g.box(1.28, 0.1, 0.16, b, [0, 1.62, 0]).tube(0.09, 0.09, 0.5, decoy ? '#7b3fc4' : '#e63b4e', [0, 1.68, 0], [0, 0, Math.PI / 2], 6);
  // Marigolds round the middle. They are thumb-sized on screen, so the plainest ball will do.
  for (let i = 0; i < 10; i++) { const t = (i / 10) * Math.PI * 2; g.ball(0.15, i % 2 ? '#ffb01f' : '#ff7a3d', [Math.cos(t) * 0.62, 0.86 + Math.sin(t * 2) * 0.05, Math.sin(t) * 0.62], undefined, 0); }
  return g.bake();
}

/** A soft column of light, brightest at the ground. */
function beam(color: string): THREE.Mesh {
  const g = new THREE.CylinderGeometry(0.9, 1.2, 26, 16, 1, true).translate(0, 13, 0);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color(color) } },
    vertexShader: 'varying float h; void main(){ h = position.y / 26.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform vec3 c; varying float h; void main(){ float a = 1. - h; gl_FragColor = vec4(c, .42 * a * a);\n#include <colorspace_fragment>\n}',
  }));
  m.renderOrder = 2;
  return m;
}

function makeThings(): Record<string, THREE.Object3D> {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true }), glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  mat.userData.shared = glow.userData.shared = true;
  const make = (f: (g: Geo) => void, m: THREE.Material = mat) => { const g = new Geo(); f(g); const b = g.bake(); b.userData.shared = true; return new THREE.Mesh(b, m); };
  const bird = new THREE.Group();
  bird.add(
    make((g) => g.ball(0.4, '#2c2438', [0, 0, 0.05], [0.85, 0.8, 1.35], 2).ball(0.27, '#2c2438', [0, 0.28, -0.5], undefined, 2).add(new THREE.ConeGeometry(0.1, 0.42, 6), '#6c6480', [0, 0.24, -0.88], [-Math.PI / 2, 0, 0]).box(0.4, 0.06, 0.55, '#3a3148', [0, 0.05, 0.75]).ball(0.07, '#fff', [0.14, 0.36, -0.68]).ball(0.07, '#fff', [-0.14, 0.36, -0.68]).ball(0.04, '#c0243c', [0.15, 0.36, -0.73]).ball(0.04, '#c0243c', [-0.15, 0.36, -0.73]).box(0.4, 0.06, 0.07, '#6c1a2c', [0, 0.48, -0.66])),
    make((g) => g.box(1.15, 0.05, 0.62, '#3a3148', [0.7, 0, 0]).box(0.5, 0.05, 0.4, '#2c2438', [1.35, 0, 0.08])),
    make((g) => g.box(1.15, 0.05, 0.62, '#3a3148', [-0.7, 0, 0]).box(0.5, 0.05, 0.4, '#2c2438', [-1.35, 0, 0.08])),
  );
  bird.children[1].position.set(0.2, 0.15, 0); bird.children[2].position.set(-0.2, 0.15, 0);
  bird.scale.setScalar(1.15);
  const spiky = new THREE.Mesh(rambutan(), mat);
  spiky.geometry.userData.shared = true;
  const decoy = new THREE.Mesh(tiffin(true).translate(0, 0.72, 0).scale(CRATE, CRATE, CRATE), mat);
  decoy.geometry.userData.shared = true;
  return {
    rocket: make((g) => g.tube(0.2, 0.2, 0.8, '#e63b4e', [0, 0, 0], [Math.PI / 2, 0, 0], 10).tube(0.21, 0.21, 0.16, '#ffd25e', [0, 0, -0.2], [Math.PI / 2, 0, 0], 10).add(new THREE.ConeGeometry(0.26, 0.42, 10), '#0f9fa8', [0, 0, -0.6], [-Math.PI / 2, 0, 0]).tube(0.035, 0.035, 1.7, '#c79358', [0.18, 0, 0.7], [Math.PI / 2, 0, 0], 6)),
    bullet: make((g) => g.tube(0.09, 0.09, 0.66, '#ffe08a', [0, 0, 0], [Math.PI / 2, 0, 0], 6).tube(0.12, 0.12, 0.28, '#ff7a3d', [0, 0, -0.2], [Math.PI / 2, 0, 0], 6), glow),
    grenade: make((g) => { g.ball(0.5, '#7a4a28', [0, 0, 0], [1, 1.12, 1], 2); for (let i = 0; i < 3; i++) g.ball(0.08, '#2b1a2b', [Math.cos(i * 2.1) * 0.17, 0.52, Math.sin(i * 2.1) * 0.17]); }),
    mine: make((g) => { g.tube(0.62, 0.68, 0.15, '#7b3fc4', [0, 0.1, 0], undefined, 18).tube(0.42, 0.42, 0.06, '#ffd25e', [0, 0.2, 0], undefined, 14).tube(0.24, 0.24, 0.06, '#e63b4e', [0, 0.25, 0], undefined, 12); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.box(0.11, 0.1, 0.46, '#ffe08a', [Math.cos(a) * 0.66, 0.13, Math.sin(a) * 0.66], [0, -a + 0.6, 0]); } }),
    decoy,
    // A great big firecracker on wheels of smoke.
    cannon: make((g) => { g.tube(0.72, 0.72, 1.7, '#d42e44', [0, 0, 0], [Math.PI / 2, 0, 0], 18).tube(0.76, 0.76, 0.24, '#ffc52e', [0, 0, -0.5], [Math.PI / 2, 0, 0], 18).tube(0.76, 0.76, 0.24, '#1f9d92', [0, 0, 0.5], [Math.PI / 2, 0, 0], 18).add(new THREE.ConeGeometry(0.72, 0.6, 18), '#ffc52e', [0, 0, -1.14], [-Math.PI / 2, 0, 0]).tube(0.05, 0.05, 0.5, '#6d4a5e', [0, 0.2, 1.05], [Math.PI / 2 - 0.5, 0, 0], 6); for (let i = 0; i < 8; i++) g.box(0.24, 0.04, 0.24, '#fff3e4', [Math.cos((i / 8) * 6.28) * 0.72, Math.sin((i / 8) * 6.28) * 0.72, 0], [0, 0, (i / 8) * 6.28 + Math.PI / 2]); }),
    sticky: make((g) => { g.ball(0.62, '#8fae3a', [0, 0, 0], [1, 1.3, 1], 2); for (let i = 0; i < 40; i++) { const y = 1 - (i / 39) * 2, r = Math.sqrt(1 - y * y), a = i * 2.4; g.add(new THREE.ConeGeometry(0.075, 0.13, 4), i % 3 ? '#a9c552' : '#7d9a30', [Math.cos(a) * r * 0.64, y * 0.82, Math.sin(a) * r * 0.64], [0, 0, 0]); } g.tube(0.07, 0.07, 0.34, '#7a5a34', [0, 0.95, 0], undefined, 6).tube(0.66, 0.66, 0.1, '#5a2a4e', [0, 0.1, 0], undefined, 14).ball(0.12, '#ff5f7e', [0, 0.1, -0.66]); }),
    cryo: make((g) => g.ball(0.42, '#eafaff', [0, 0, 0], undefined, 2).ball(0.4, '#ff6f9c', [0, 0.1, 0], [1.02, 0.86, 1.02], 2).ball(0.36, '#ffc93d', [0, 0.2, 0], [0.96, 0.74, 0.96], 2).tube(0.045, 0.045, 0.6, '#e0b27a', [0, -0.55, 0], undefined, 6)),
    drone: bird,
    turret: make((g) => g.tube(0.08, 0.1, 0.7, '#8d5a34', [0, -0.1, 0], undefined, 7).tube(0.07, 0.08, 0.6, '#8d5a34', [-0.2, 0.42, 0], [0, 0, 0.6], 7).tube(0.07, 0.08, 0.6, '#8d5a34', [0.2, 0.42, 0], [0, 0, -0.6], 7).box(0.05, 0.05, 0.7, '#e63b4e', [-0.36, 0.64, 0.3], [0, 0.45, 0]).box(0.05, 0.05, 0.7, '#e63b4e', [0.36, 0.64, 0.3], [0, -0.45, 0]).box(0.24, 0.16, 0.1, '#5a2a4e', [0, 0.64, 0.62])),
    blades: spiky,
    overdrive: make((g) => { for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; g.add(new THREE.ConeGeometry(0.3, 0.75, 4).scale(1, 1, 0.5), '#ffc52e', [Math.sin(a) * 0.5, Math.cos(a) * 0.5, 0], [0, 0, -a]); } g.ball(0.42, '#ffd75e', [0, 0, 0], [1, 1, 0.55]); }, glow),
    cell: make((g) => g.ball(0.46, '#ffb01f', [0, 0, 0], [0.86, 1.12, 0.78], 2).ball(0.32, '#f2703a', [0.18, 0.16, 0], [0.8, 1, 0.8], 2).tube(0.03, 0.04, 0.2, '#6d4a2e', [0, 0.58, 0], undefined, 6).box(0.4, 0.04, 0.17, '#3aa655', [0.22, 0.62, 0], [0, 0, 0.35])),
    scrap: make((g) => { g.ball(0.36, '#f2a024', [0, 0, 0], undefined, 2); for (let i = 0; i < 14; i++) { const y = 1 - (i / 13) * 2, r = Math.sqrt(1 - y * y), a = i * 2.4; g.ball(0.07, ['#ffc95a', '#d97f16', '#3aa655'][i % 7 ? i % 2 : 2], [Math.cos(a) * r * 0.34, y * 0.34, Math.sin(a) * r * 0.34]); } }),
    key: make((g) => g.add(new THREE.TorusGeometry(0.34, 0.1, 8, 18), '#ffc52e', [0, 0.6, 0]).box(0.16, 1.1, 0.12, '#ffc52e', [0, -0.25, 0]).box(0.34, 0.14, 0.12, '#ffc52e', [0.2, -0.7, 0]).box(0.26, 0.14, 0.12, '#ffc52e', [0.17, -0.45, 0]).box(0.4, 0.5, 0.08, '#e63b4e', [-0.42, 0.25, 0], [0, 0, 0.3])),
  };
}
