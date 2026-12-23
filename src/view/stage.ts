/** Owns the canvas: draws the arena, karts and effects, the chase camera and the rear-view mirror. */
import * as THREE from 'three';
import { ARENAS, groundAt, insideSolid, type Arena } from '../game/arena';
import type { ArenaId, GameEvent, WeaponId } from '../game/types';
import { WEAPONS } from '../game/weapons';
import type { Frame, ViewKart } from '../net/client';
import { cleanLook, type Look } from '../net/protocol';
import { Fx } from './fx';
import { dispose, Geo } from './geo';
import { KartModel, setPaint, TEAM_HEX } from './kart';
import { throwPath } from '../game/throw';
import { beam, crateMaterials, crateParts, makeMounts, makeThings, setThingLight } from './things';
import { buildWorld, fading, sky, THEMES, type World } from './world';

export interface StageDriver {
  slot: number;
  name: string;
  look: Look;
  team: 0 | 1 | null;
  face: string;
}

export interface MirrorBox { x: number; y: number; w: number; h: number }

/** Where the sun stands, and how far round the camera moving shadows reach. */
const SUN = new THREE.Vector3(-0.55, 0.95, 0.5).normalize(), REACH = 46;
/** The camera stays with your own wreck this long before it shows who did it. */
const WRECK_VIEW = 1.6;

/** A smashed kart flying through the air. Only the picture: nobody can touch it. */
interface Wreck { x: number; y: number; z: number; vx: number; vy: number; vz: number; yaw: number; wy: number; rx: number; rz: number; wx: number; wz: number; age: number; hops: number; scale: number }

const v = new THREE.Vector3(), w = new THREE.Vector3();

/** A kart on screen, with its name and health above it. */
interface Shown { key: string; model: KartModel; tag: THREE.Sprite; bar: THREE.Sprite; back: THREE.Sprite; skid: number; was: boolean }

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
  onSound: (kind: 'boom' | 'pick' | 'smash' | 'fire' | 'grab' | 'freeze' | 'flag' | 'hit' | 'hurt' | 'bump', near: number, what?: string) => void = () => {};

  private world: World | null = null;
  private built = '';
  private arena: Arena | null = null;
  private karts = new Map<number, Shown>();
  private wrecks = new Map<number, Wreck>();
  private drivers = new Map<number, StageDriver>();
  private faces = new Map<string, HTMLImageElement>();
  private things = new Map<number, THREE.Object3D>();
  private crates: THREE.InstancedMesh | null = null;
  private cores: THREE.InstancedMesh | null = null;
  private crateGlow: THREE.InstancedMesh | null = null;
  private crown: THREE.Group | null = null;
  private protos: Record<string, THREE.Object3D>;
  private mounts: Record<WeaponId, THREE.Object3D>;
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
  /** Who smashed the kart the camera rides with. */
  watching = -1;
  private deadFor = 0;
  private time = 0;
  private frames = 0;
  private slow = 0;
  private ratio = 1;
  private sun = new THREE.DirectionalLight('#fff', 3.3);
  private hemi = new THREE.HemisphereLight('#fff', '#fff', 1.5);

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.dots.frustumCulled = false;
    this.dots.visible = this.spot.visible = false;
    this.scene.add(this.dots, this.spot, this.camera, this.fx.root, this.sun, this.sun.target, this.hemi);
    this.sun.castShadow = true;
    this.sun.shadow.normalBias = 0.05;
    this.protos = makeThings();
    this.mounts = makeMounts(this.protos);
    this.beam = beam('#ffc22e');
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
    this.cold = true;
  }
  private cold = true;
  /** Builds every shader a match can need during the countdown. Left alone, the first rocket or bullet would freeze the picture while its own was built. */
  private warm() {
    this.cold = false;
    const g = new THREE.Group().add(...Object.values(this.protos).map((o) => o.clone()), ...Object.values(this.mounts).map((o) => o.clone()), KartModel.crownMesh(), KartModel.wornOut());
    this.scene.add(g);
    this.renderer.compile(this.scene, this.camera);
    this.scene.remove(g);
  }

  setArena(id: ArenaId) {
    if (this.arena?.id === id && this.built === this.quality) return;
    this.built = this.quality;
    if (this.world) dispose(this.world.root);
    for (const m of [this.crates, this.cores, this.crateGlow]) if (m) { m.removeFromParent(); m.geometry.dispose(); m.dispose(); }
    this.wrecks.clear();
    for (const o of this.things.values()) o.removeFromParent();
    this.things.clear();
    this.fx.clear();
    this.camReady = false;
    const a = (this.arena = ARENAS[id]);
    const high = this.quality === 'high';
    // Everything glossy mirrors the sky of the place it is in. Every kart is rebuilt with the new paint.
    this.skyLight?.dispose();
    this.skyLight = null;
    if (high) {
      const maker = new THREE.PMREMGenerator(this.renderer), s = new THREE.Scene(), d = sky(a), tone = this.renderer.toneMapping;
      this.renderer.toneMapping = THREE.NoToneMapping;
      s.add(d, new THREE.Mesh(new THREE.CircleGeometry(400, 24).rotateX(-Math.PI / 2).translate(0, -12, 0), new THREE.MeshBasicMaterial({ color: THEMES[id].floor })));
      this.skyLight = maker.fromScene(s, 0.02, 1, 1000);
      this.renderer.toneMapping = tone;
      maker.dispose();
      for (const o of [...s.children]) dispose(o);
    }
    setPaint(high, this.skyLight?.texture ?? null);
    setThingLight(this.skyLight?.texture ?? null);
    this.world = buildWorld(a, high, this.skyLight?.texture ?? null);
    this.scene.add(this.world.root);
    this.scene.fog = new THREE.Fog(a.sky.fog, 110, 360);
    this.fx.few = !high;
    for (const k of this.karts.values()) this.scrap(k);
    this.karts.clear();
    for (const f of this.poles ?? []) dispose(f.root);
    this.poles = null;
    if (this.crown) { this.crown.removeFromParent(); this.crown = null; }
    this.hemi.color.set(a.sky.top).lerp(new THREE.Color('#fffaf2'), 0.86);
    this.hemi.groundColor.set(THEMES[id].floor).lerp(new THREE.Color('#ffffff'), 0.25);
    this.hemi.intensity = high ? 1.35 : 2.3;
    this.sun.color.set(a.sky.sun);
    // Good graphics draw shadows afresh every frame round the camera, so karts have real ones. Simple
    // graphics draw the buildings' shadows once and leave karts with a soft patch.
    const sh = this.sun.shadow, c = sh.camera, r = high ? REACH : a.half * 1.18;
    c.left = c.bottom = -r; c.right = c.top = r; c.near = 10; c.far = 340;
    c.updateProjectionMatrix();
    sh.mapSize.set(high ? 2048 : 2048, high ? 2048 : 2048);
    sh.bias = high ? -0.0004 : -0.0015;
    sh.radius = high ? 2.4 : 1.5;
    sh.map?.dispose();
    sh.map = null;
    this.sun.target.position.set(0, 0, 0);
    this.sun.position.copy(SUN).multiplyScalar(170);
    this.renderer.shadowMap.autoUpdate = high;
    this.renderer.shadowMap.needsUpdate = true;
    const parts = crateParts(THEMES[id].light), mats = crateMaterials(), n = a.crates.length;
    this.crates = new THREE.InstancedMesh(parts.frame, mats.frame, n);
    this.cores = new THREE.InstancedMesh(parts.core, mats.core, n);
    this.crates.castShadow = true;
    this.crates.frustumCulled = this.cores.frustumCulled = false;
    this.crateGlow = new THREE.InstancedMesh(new THREE.RingGeometry(0.72, 0.86, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: THEMES[id].light, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }), n);
    this.crateGlow.frustumCulled = false;
    this.scene.add(this.crates, this.cores, this.crateGlow);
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

  private scrap(k: Shown) {
    k.model.dispose();
    k.tag.material.map?.dispose();
    for (const s of [k.tag, k.bar, k.back]) { s.material.dispose(); s.removeFromParent(); }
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
      const tag = nameTag(d.name, d.team === null ? '#111b34' : TEAM_HEX[d.team]);
      const flat = (color: string, opacity: number) => new THREE.Sprite(new THREE.SpriteMaterial({ color, opacity, transparent: true, fog: false, toneMapped: false }));
      const bar = flat('#38e08a', 1), back = flat('#111b34', 0.75);
      back.renderOrder = 5; bar.renderOrder = tag.renderOrder = 6;
      this.scene.add(model.root, tag, back, bar);
      k = { key, model, tag, bar, back, skid: 0, was: true };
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
      const mine = s.slot === follow, ghost = this.ghost && !mine && !s.frozen && !s.overdrive && !s.titan, size0 = s.titan ? 1 : this.size0, wreck = this.wrecks.get(s.slot);
      k.model.root.visible = s.alive || !!wreck;
      k.tag.visible = k.bar.visible = k.back.visible = s.alive && !mine && !ghost;
      if (s.alive && !k.was) this.arrive(s, follow === s.slot);
      k.was = s.alive;
      if (!s.alive) { if (wreck) this.tumble(wreck, k.model, a, dt); continue; }
      if (wreck) this.wrecks.delete(s.slot);
      const g = groundAt(a, s.x, s.z, s.y + 0.2), long = 0.9 * size0, side = 0.75 * size0;
      const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw), h = (l: number, w: number) => groundAt(a, s.x + fx * l - fz * w, s.z + fz * l + fx * w, s.y + 0.6);
      const tip = (p: number, q: number, d: number) => { const e = Number.isFinite(p) && Number.isFinite(q) ? Math.atan2(p - q, d) : 0; return Math.abs(e) < 0.8 ? e : 0; };
      k.model.carry(s.overdrive || s.blades ? '' : (s.weapon ?? ''), () => this.mounts[s.weapon!].clone());
      k.model.pose({ ...s, ghost, crowned: f.crown?.holder === s.slot, scale: size0, groundY: g, slope: tip(h(long, 0), h(-long, 0), long * 2), bank: tip(h(0, -side), h(0, side), -side * 2) }, t, dt);
      const high = s.y + (s.titan ? 5 : 3.2 * size0), hp = Math.max(0.02, Math.min(1, s.hp / 100));
      k.tag.position.set(s.x, high, s.z);
      // Tags shrink as a kart comes close, so a passing name never covers the road, and grow a little far away.
      const size = Math.max(0.3, Math.min(1.9, this.camera.position.distanceTo(k.tag.position) / 17));
      k.tag.scale.set(3.2 * size, 0.72 * size, 1);
      k.back.position.set(s.x, high - 0.46 * size, s.z); k.bar.position.copy(k.back.position);
      k.back.scale.set(1.86 * size, 0.24 * size, 1);
      k.bar.scale.set(1.74 * size * hp, 0.13 * size, 1);
      k.bar.center.set(0.5 / hp, 0.5); // shrinks towards the left
      k.bar.material.color.set(hp > 0.5 ? '#38e08a' : hp > 0.25 ? '#ffb400' : '#ff3d4d');
      if (!ghost) this.trail(s, k, fx, fz, g, dt);
    }
    for (const [slot, k] of this.karts) if (!seen.has(slot)) k.model.root.visible = k.tag.visible = k.bar.visible = k.back.visible = false;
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
    if (this.cold && seen.size) this.warm();
    this.chase(f, follow, dt);
    this.render(f.karts.find((k) => k.slot === follow), dt);
  }
  /** Size of an ordinary kart: the tiny and big twists change it. */
  size0 = 1;

  private dots = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.16, 1), new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false, toneMapped: false }), 84);
  /** Drawn at the real size of the impact area. */
  private spot = new THREE.Group().add(
    new THREE.Mesh(new THREE.CircleGeometry(1, 56).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff5a1f', transparent: true, opacity: 0.22, depthWrite: false, fog: false, toneMapped: false })),
    new THREE.Mesh(new THREE.RingGeometry(0.955, 1, 64).rotateX(-Math.PI / 2).translate(0, 0.02, 0), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, depthWrite: false, fog: false, toneMapped: false })));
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
    const r = WEAPONS.sticky.blast!.r;
    this.spot.scale.set(r, 1, r);
  }

  /** A kart coming back: it drops in through a column of light. */
  private arrive(s: ViewKart, mine: boolean) {
    for (let i = 0; i < 16; i++) { const a = i * 2.4; this.fx.glow(s.x + Math.cos(a) * 1.4, s.y + (i % 6) * 0.7, s.z + Math.sin(a) * 1.4, { v: [0, 4, 0], life: 0.5, size: 0.9, c: i % 2 ? '#7deaff' : '#ffffff' }); }
    if (mine) this.camReady = false;
  }

  /** Throws the wreck, bounces it, sets it down and burns it. */
  private tumble(w: Wreck, model: KartModel, a: Arena, dt: number) {
    w.age += dt;
    w.vy -= 24 * dt;
    const nx = w.x + w.vx * dt, nz = w.z + w.vz * dt;
    if (insideSolid(a, nx, w.y + 0.7, nz)) { w.vx *= -0.35; w.vz *= -0.35; } else { w.x = nx; w.z = nz; }
    w.y += w.vy * dt;
    const g = groundAt(a, w.x, w.z, w.y + 0.6);
    if (w.y <= g) {
      w.y = g;
      if (w.vy < -3 && w.hops < 3) {
        w.hops++;
        this.fx.cloud(w.x, g + 0.3, w.z, { spread: 2, life: 0.8, size: 1, grow: 2.4, a: 0.5, c: '#c3cbd9' });
        for (let i = 0; i < 6; i++) this.fx.spark(w.x, g + 0.2, w.z, { spread: 5, v: [w.vx * 0.4, 3, w.vz * 0.4], life: 0.5, floor: g, c: '#ffc24a' });
        w.vy *= -0.34;
      } else w.vy = 0;
      const drag = Math.exp(-dt * 5);
      w.vx *= drag; w.vz *= drag; w.wy *= drag;
      // Comes to rest on its wheels or on its roof, whichever is nearer.
      const rest = (v: number) => Math.round(v / Math.PI) * Math.PI, ease = 1 - Math.exp(-dt * 11);
      w.wx *= drag; w.wz *= drag;
      w.rx += (rest(w.rx) - w.rx) * ease; w.rz += (rest(w.rz) - w.rz) * ease;
    }
    w.rx += w.wx * dt; w.rz += w.wz * dt; w.yaw += w.wy * dt;
    model.wreck({ ...w, groundY: g, scale: w.scale });
    if (Math.random() < dt * 34) this.fx.cloud(w.x, w.y + 0.9, w.z, { spread: 0.7, v: [0, 3, 0], life: 1.3, size: 0.7, grow: 1.8, a: 0.62, c: Math.random() < 0.6 ? '#262a36' : '#565d6e' });
    if (w.age < 2.6 && Math.random() < dt * 42) this.fx.glow(w.x + (Math.random() - 0.5), w.y + 0.8, w.z + (Math.random() - 0.5), { v: [0, 2.4, 0], spread: 0.5, life: 0.4, size: 0.9, grow: -0.3, c: Math.random() < 0.5 ? '#ff7a1f' : '#ffb24a' });
  }

  private drawFlags(f: Frame, a: Arena, t: number) {
    if (!f.flags) { for (const p of this.poles ?? []) p.root.visible = false; return; }
    this.poles ??= f.flags.map((_, i) => {
      const g = new Geo(), root = new THREE.Group(), b = a.bases[i];
      g.tube(0.07, 0.09, 3.4, '#f6f9fd', [0, 1.7, 0], undefined, 8).ball(0.14, TEAM_HEX[i], [0, 3.45, 0], undefined, 2);
      const mat = new THREE.MeshLambertMaterial({ vertexColors: true }), cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.05, 6, 1).translate(0.92, 2.8, 0), new THREE.MeshLambertMaterial({ color: TEAM_HEX[i], side: THREE.DoubleSide }));
      root.add(new THREE.Mesh(g.bake(), mat), cloth);
      const ring = new Geo();
      for (let k = 0; k < 16; k++) { const q = (k / 16) * Math.PI * 2; ring.box(1.36, 0.05, 0.5, k % 2 ? '#ffffff' : TEAM_HEX[i], [Math.cos(q) * 3.3, 0.03, Math.sin(q) * 3.3], [0, -q + Math.PI / 2, 0]); }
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

  private trail(s: ViewKart, k: Shown, fx: number, fz: number, ground: number, dt: number) {
    const speed = Math.hypot(s.vx, s.vz), slide = Math.abs(s.vx * -fz + s.vz * fx), F = this.fx;
    k.skid -= dt;
    const wheel = (e: number, back = 0.9): [number, number] => [s.x - fx * back - fz * e, s.z - fz * back + fx * e];
    if (s.frozen && Math.random() < dt * 12) F.puff(s.x, s.y + 1.2, s.z, { spread: 2, life: 0.6, size: 0.16, c: '#e9fbff' });
    if (s.grounded && slide > 2.6 && speed > 5 && k.skid <= 0) {
      k.skid = 0.03;
      for (const e of [-0.8, 0.8]) {
        const [x, z] = wheel(e);
        F.skid(x, s.y, z, s.yaw);
        if (!F.few || Math.random() < 0.4) F.cloud(x, s.y + 0.25, z, { v: [s.vx * 0.15, 0.7, s.vz * 0.15], spread: 0.5, life: 0.9, size: 0.5, grow: 1.8, a: Math.min(0.5, slide * 0.07), c: '#eef2f8' });
      }
    }
    // Sparks say the drift has gone on long enough to pay out.
    if (s.drift === 3) for (const e of [-0.8, 0.8]) if (Math.random() < dt * 50) { const [x, z] = wheel(e, 1); F.spark(x, s.y + 0.1, z, { v: [-fx * 6 + s.vx * 0.3, 2.5, -fz * 6 + s.vz * 0.3], spread: 2, life: 0.35, floor: ground, c: Math.random() < 0.5 ? '#7deaff' : '#ffffff' }); }
    if (s.boost && Math.random() < dt * 60) { const [x, z] = wheel((Math.random() - 0.5) * 0.7, 1.7); F.glow(x, s.y + 0.6, z, { v: [s.vx * 0.4, 0, s.vz * 0.4], life: 0.25, size: 0.8, grow: -0.4, c: '#5fdcff' }); }
    if (s.overdrive && Math.random() < dt * 50) F.glow(s.x, s.y + 0.9, s.z, { spread: 3, life: 0.4, size: 0.7, c: Math.random() < 0.5 ? '#ffb400' : '#ffe07a' });
    if (s.hp < 40 && s.hp > 1 && Math.random() < dt * (s.hp < 20 ? 26 : 13)) { F.cloud(s.x - fx, s.y + 1, s.z - fz, { v: [s.vx * 0.2, 2.4, s.vz * 0.2], spread: 0.4, life: 1, size: 0.45, grow: 1.4, a: 0.6, c: '#343a49' }); if (s.hp < 20) F.glow(s.x - fx, s.y + 0.9, s.z - fz, { v: [s.vx * 0.5, 1.5, s.vz * 0.5], life: 0.3, size: 0.6, c: '#ff7a1f' }); }
  }

  private drawThings(f: Frame, t: number) {
    const live = new Set<number>(), F = this.fx;
    for (const s of f.things) {
      live.add(s.id);
      let o = this.things.get(s.id);
      if (!o) { o = this.protos[s.kind].clone(); this.things.set(s.id, o); this.scene.add(o); o.position.set(s.x, s.y, s.z); }
      if (s.kind === 'cell' || s.kind === 'scrap' || s.kind === 'key') {
        o.position.set(s.x, s.y + 0.75 + Math.sin(t * 2.4 + s.id) * 0.12, s.z);
        o.rotation.y = t * 1.8 + s.id;
        continue;
      }
      const dx = s.x - o.position.x, dy = s.y - o.position.y, dz = s.z - o.position.z, flat = Math.hypot(dx, dz), moved = flat > 0.003;
      if (moved) { o.rotation.order = 'YXZ'; o.rotation.y = Math.atan2(-dx, -dz); if (s.kind === 'rocket' || s.kind === 'bullet') o.rotation.x = Math.atan2(dy, flat); }
      o.position.set(s.x, s.y, s.z);
      if (s.kind === 'rocket') {
        o.rotation.z = t * 7;
        F.glow(s.x, s.y, s.z, { life: 0.12, size: 0.9, c: '#ffb24a' });
        F.cloud(s.x, s.y, s.z, { spread: 0.3, life: 0.8, size: 0.35, grow: 1.3, a: 0.5, c: '#dfe5ef' });
      } else if (s.kind === 'cannon') {
        o.rotation.x = t * 6;
        F.glow(s.x, s.y, s.z, { spread: 0.6, life: 0.24, size: 1.9, c: '#ff7a1f' });
        F.cloud(s.x, s.y, s.z, { spread: 0.6, life: 1, size: 0.9, grow: 1.8, a: 0.5, c: '#6b7284' });
      } else if (s.kind === 'grenade') { o.rotation.x = t * 9; if (Math.random() < 0.4) F.cloud(s.x, s.y, s.z, { life: 0.4, size: 0.2, grow: 0.4, a: 0.35, c: '#c3cbd9' }); }
      else if (s.kind === 'sticky') { if (moved) o.rotation.x = t * 5; else { o.rotation.x = 0; const k = Math.max(0, Math.sin(t * 13)); o.scale.setScalar(1 + k * 0.12); if (k > 0.96) F.glow(s.x, s.y + 0.3, s.z, { life: 0.12, size: 1.6, c: '#ff3d4d' }); } }
      else if (s.kind === 'cryo') { o.rotation.z = t * 9; F.cloud(s.x, s.y, s.z, { spread: 0.4, life: 0.5, size: 0.4, grow: 0.9, a: 0.55, c: '#d8f6ff' }); F.glow(s.x, s.y, s.z, { life: 0.12, size: 0.9, c: '#46e6ff' }); }
      else if (s.kind === 'drone') {
        const foe = f.karts.reduce<ViewKart | null>((b, k) => (k.alive && k.slot !== s.owner && (!b || Math.hypot(k.x - s.x, k.z - s.z) < Math.hypot(b.x - s.x, b.z - s.z)) ? k : b), null);
        if (!moved && foe) o.rotation.y = Math.atan2(s.x - foe.x, s.z - foe.z);
        for (const c of o.children) if (c.userData.rotor) c.rotation.y = t * 40;
        o.rotation.x = Math.sin(t * 2.1) * 0.08;
        o.position.y += Math.sin(t * 3.4) * 0.12;
      } else if (s.kind === 'mine' && Math.sin(t * 6 + s.id) > 0.97) F.glow(s.x, s.y + 0.3, s.z, { life: 0.16, size: 1.1, c: '#ff3d4d' });
    }
    for (const [id, o] of this.things) if (!live.has(id)) { o.removeFromParent(); this.things.delete(id); }
  }

  private drawCrates(f: Frame, a: Arena, t: number) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    a.crates.forEach((c, i) => {
      const on = f.crates[i] ? 1 : 0;
      q.setFromAxisAngle(w.set(0, 1, 0), t * 1.2 + i);
      m.compose(v.set(c.x, c.y + 0.86 + Math.sin(t * 2.2 + i) * 0.1, c.z), q, w.set(on, on, on));
      this.crates!.setMatrixAt(i, m);
      this.cores!.setMatrixAt(i, m);
      this.crateGlow!.setMatrixAt(i, m.makeScale(on, on, on).setPosition(c.x, c.y + 0.06, c.z));
    });
    this.crates!.instanceMatrix.needsUpdate = this.cores!.instanceMatrix.needsUpdate = this.crateGlow!.instanceMatrix.needsUpdate = true;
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
    const mine = f.karts.find((o) => o.slot === follow), wreck = this.wrecks.get(follow);
    let k: { x: number; y: number; z: number; yaw: number; vx: number; vz: number; boost: boolean; titan: boolean } | undefined = mine;
    if (mine && !mine.alive) {
      this.deadFor += dt;
      const foe = this.deadFor > WRECK_VIEW ? f.karts.find((o) => o.slot === this.watching && o.alive && o.slot !== follow) : undefined;
      // Slowly round the wreck, then over to whoever did it.
      if (foe) k = foe;
      else if (wreck) k = { ...wreck, yaw: this.camYaw + dt * 1.6, vx: 0, vz: 0, boost: false, titan: false };
    } else { this.watching = -1; this.deadFor = 0; }
    if (!k) return;
    let d = k.yaw - this.camYaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    if (!this.camReady || Math.abs(d) > 2.6) { this.camYaw = k.yaw; d = 0; }
    // The camera swings round a little after the kart, so a drift shows as a drift.
    const swing = d * (1 - Math.exp(-dt * 6.4));
    this.camYaw += swing;
    const speed = Math.hypot(k.vx, k.vz), wide = this.camera.aspect > 1.2, far = { near: 0.78, normal: 1, wide: 1.32 }[this.view] * (k.titan ? 1.35 : Math.max(1, this.size0));
    const full = ((wide ? 8.5 : 10.8) + speed * 0.05) * far, low = (wide ? 4.8 : 6.2) * far, look = this.camYaw + (this.behind ? Math.PI : 0), sx = Math.sin(look), sz = Math.cos(look);
    if (this.behind !== this.wasBehind) { this.wasBehind = this.behind; this.camReady = false; }
    // With a wall behind the kart, look over it from higher up; under a bridge, drop below it. Come closer only if that isn't enough.
    let up = low, room = 0;
    for (const lift of [0, 1.5, 3, 4.5, -2.4, -3]) {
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
    // Shakes come from slow waves, not noise, so they read as weight and not as stutter.
    const sh = this.fx.shake * this.fx.shake * 0.42, tt = this.time, K = this.fx.kick;
    this.camera.position.set(this.camPos.x + Math.sin(tt * 47) * sh + K.x, this.camPos.y + Math.sin(tt * 61 + 1) * sh + K.y, this.camPos.z + Math.sin(tt * 53 + 2) * sh + K.z);
    this.camera.lookAt(k.x - sx * 3.4, k.y + 0.9 + (this.camPos.y - k.y - up) * 0.3, k.z - sz * 3.4);
    const lean = this.tilt && dt > 0 ? Math.max(-0.05, Math.min(0.05, (swing / dt) * speed * 0.0013)) : 0;
    this.camRoll += (lean - this.camRoll) * (1 - Math.exp(-dt * 4));
    this.camera.rotateZ(this.camRoll);
    const fov = (wide ? 56 : 68) + Math.min(6, speed * 0.32) + (k.boost ? 8 : 0);
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-dt * 5)); this.camera.updateProjectionMatrix(); }
  }

  private render(me: ViewKart | undefined, dt: number) {
    fading.value = 1;
    const r = this.renderer, size = this.size;
    this.aimSun(me ? w.set(me.x, me.y, me.z) : w.copy(this.camera.position));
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

  /** Keeps the moving shadows centred on the action. It steps by whole dots of the shadow picture, so edges don't crawl. */
  private aimSun(at: THREE.Vector3, reach = REACH) {
    if (!this.renderer.shadowMap.autoUpdate) return; // Simple graphics draw one still shadow map for the whole arena.
    const sc = this.sun.shadow.camera;
    if (sc.right !== reach) { sc.left = sc.bottom = -reach; sc.right = sc.top = reach; sc.updateProjectionMatrix(); }
    const dot = (reach * 2) / this.sun.shadow.mapSize.x, right = new THREE.Vector3(0, 1, 0).cross(SUN).normalize(), up = SUN.clone().cross(right);
    const a = Math.round(at.dot(right) / dot) * dot, b = Math.round(at.dot(up) / dot) * dot, c = at.dot(SUN);
    this.sun.target.position.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(SUN, c);
    this.sun.position.copy(this.sun.target.position).addScaledVector(SUN, 120);
  }

  /** Where the kart in the menus stands. */
  stand = { x: 0, y: 2.8, z: 0 };

  /** An empty arena seen from a slow drone, behind the menus. */
  flyover(id: ArenaId, dt: number, side: number, lift: number) {
    this.setArena(id);
    this.clearKarts();
    this.time += dt;
    const a = this.arena!, size = this.size, t = this.time * 0.07 + 0.6, far = a.half * (size.x > size.y ? 1.06 : 1.7), c = this.camera;
    this.drawCrates({ karts: [], things: [], crates: a.crates.map(() => true), crown: null, flags: null, timeLeft: 0, live: false }, a, this.time);
    this.fx.update(dt);
    this.world?.animate(this.time);
    fading.value = 0;
    c.position.set(Math.sin(t) * far, a.half * 0.58, Math.cos(t) * far);
    c.lookAt(0, 0, 0);
    c.fov = 48;
    c.setViewOffset(size.x, size.y, -size.x * side, -size.y * lift, size.x, size.y);
    this.aimSun(w.set(0, 0, 0), a.half * 1.5);
    this.renderer.setRenderTarget(null);
    this.renderer.setViewport(0, 0, size.x, size.y);
    this.renderer.render(this.scene, c);
    c.clearViewOffset();
    this.camReady = false;
  }
  /** Puts away everything that belongs to a match. */
  private clearKarts(keep = -1) {
    for (const [s, o] of this.karts) if (s !== keep) o.model.root.visible = o.tag.visible = o.bar.visible = o.back.visible = false;
    for (const o of this.things.values()) o.visible = false;
    if (this.crown) this.crown.visible = false;
    this.wrecks.clear();
    this.beam.visible = this.dots.visible = this.spot.visible = false;
    for (const p of this.poles ?? []) p.root.visible = false;
  }

  /** Menu backdrop: one kart turning slowly on the plaza, set to one side so text has room.
   *  `party` throws the kart's own celebration every few seconds. */
  showcase(look: Look, face: string, dt: number, side: number, lift: number, close = 1, party = false) {
    this.setArena('plaza');
    this.time += dt;
    this.setDrivers([{ slot: 0, name: 'You', look, team: null, face }]);
    const k = this.kart(0)!;
    this.clearKarts(0);
    if (party && this.time > this.nextCheer) { this.nextCheer = this.time + 2.6; this.tryCheer(look.cheer); }
    k.model.root.visible = true;
    k.tag.visible = k.bar.visible = k.back.visible = false;
    k.was = true;
    const { x, y, z } = this.stand, yaw = Math.PI * 0.86 + Math.sin(this.time * 0.45) * 0.5;
    k.model.carry('', () => null);
    k.model.pose({ x, y, z, yaw, vx: 0, vz: 0, grounded: true, shield: false, overdrive: false, boost: false, blades: false, frozen: false, titan: false, ghost: false, crowned: false, drift: 0, scale: 1, groundY: y, slope: 0, bank: 0 }, this.time, dt);
    this.drawCrates({ karts: [], things: [], crates: this.arena!.crates.map(() => true), crown: null, flags: null, timeLeft: 0, live: false }, this.arena!, this.time);
    this.fx.update(dt);
    this.world?.animate(this.time);
    const size = this.size;
    fading.value = 0;
    this.camera.position.set(x + 1.6 * close, y + 1.75, z + 5.4 * close);
    this.camera.lookAt(x, y + 1.25, z);
    this.aimSun(w.set(x, y, z));
    this.camera.fov = 50;
    this.camera.setViewOffset(size.x, size.y, -size.x * side, -size.y * lift, size.x, size.y);
    this.renderer.setRenderTarget(null);
    this.renderer.setViewport(0, 0, size.x, size.y);
    this.renderer.render(this.scene, this.camera);
    this.camera.clearViewOffset();
    this.camReady = false;
  }

  private nextCheer = 0;
  /** Plays a celebration round the kart in the menu, so it can be tried before picking it. */
  tryCheer(kind: number) { this.fx.cheer(kind, this.stand.x, this.stand.y + 1.6, this.stand.z); }

  event(e: GameEvent, f: Frame | null, me: number) {
    const at = (s: number) => f?.karts.find((k) => k.slot === s), my = at(me), F = this.fx;
    const near = (x: number, z: number) => (my ? Math.max(0, 1 - Math.hypot(x - my.x, z - my.z) / 48) : 0.5);
    if (e.t === 'boom') {
      const n = near(e.x, e.z), g = this.arena ? groundAt(this.arena, e.x, e.z, e.y + 0.6) : e.y;
      F.boom(e.x, e.y, e.z, e.r, g);
      F.shake = Math.min(1, F.shake + n * n * (0.45 + e.r * 0.09));
      if (my) { const d = Math.hypot(my.x - e.x, my.z - e.z) || 1; if (d < 20) F.kick.set((my.x - e.x) / d, 0.3, (my.z - e.z) / d).multiplyScalar(Math.max(0, 1 - d / 20) * 0.9); }
      this.onSound('boom', n, e.how);
    } else if (e.t === 'smash') {
      const k = at(e.to);
      if (k) {
        if (e.how === 'fall') F.cloud(k.x, k.y + 2, k.z, { spread: 2, life: 1, size: 2, grow: 4, a: 0.6, c: '#ffffff' });
        else {
          const push = Math.hypot(e.dx, e.dz) > 0.1 ? 8 : 3, r = () => (Math.random() - 0.5) * 2;
          this.wrecks.set(e.to, { x: k.x, y: k.y + 0.2, z: k.z, vx: k.vx * 0.5 + e.dx * push + r(), vy: 9.5 + Math.random() * 2, vz: k.vz * 0.5 + e.dz * push + r(), yaw: k.yaw, wy: r() * 5, rx: 0, rz: 0, wx: r() * 7, wz: (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 5), age: 0, hops: 0, scale: this.size0 });
          F.glow(k.x, k.y + 0.8, k.z, { life: 0.16, size: 7, c: '#ffe3ae' });
          for (let i = 0; i < 9; i++) F.glow(k.x, k.y + 0.7, k.z, { spread: 6, v: [0, 3, 0], life: 0.3 + Math.random() * 0.2, size: 1.5, grow: 1.4, c: i % 2 ? '#ff7a1f' : '#ffb24a' });
          for (let i = 0; i < 26; i++) F.spark(k.x, k.y + 0.8, k.z, { spread: 11, v: [e.dx * 5, 7, e.dz * 5], life: 0.8, floor: k.y, c: i % 3 ? '#ffc24a' : '#ffffff' });
          for (let i = 0; i < 12; i++) F.puff(k.x, k.y + 0.8, k.z, { spread: 7, v: [e.dx * 4, 8, e.dz * 4], g: 22, life: 1.2, size: 0.26, floor: k.y, c: ['#232b3d', '#8a93a6', '#ff5a1f'][i % 3] });
        }
        this.onSound('smash', near(k.x, k.z));
      }
      const by = at(e.by), who = this.drivers.get(e.by);
      if (by && who) F.cheer(who.look.cheer, by.x, by.y + 1.5, by.z, F.few);
      if (e.to === me) { this.watching = e.by; F.shake = 1; }
    } else if (e.t === 'hit') {
      const k = at(e.to);
      if (!k) return;
      this.karts.get(e.to)?.model.flash();
      for (let i = 0; i < Math.min(12, 3 + e.dmg / 8); i++) F.spark(k.x - e.dx * 0.8, k.y + 0.9, k.z - e.dz * 0.8, { spread: 4, v: [-e.dx * 3, 3, -e.dz * 3], life: 0.3, floor: k.y, c: i % 2 ? '#ffc24a' : '#ffffff' });
      if (e.to === me) { F.shake = Math.min(1, F.shake + e.dmg / 80); F.kick.set(e.dx, 0, e.dz).multiplyScalar(Math.min(1, e.dmg / 50)); }
      if (e.to === me || e.by === me) this.onSound(e.to === me ? 'hurt' : 'hit', Math.min(1, 0.4 + e.dmg / 70));
    } else if (e.t === 'bump') {
      const a = at(e.a), b = at(e.b);
      if (!a || !b) return;
      const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, mine = e.a === me || e.b === me;
      for (let i = 0; i < Math.min(16, e.v); i++) F.spark(x, a.y + 0.6, z, { spread: 5, v: [0, 3, 0], life: 0.4, floor: a.y, c: i % 2 ? '#ffc24a' : '#ffffff' });
      if (e.v > 7) F.cloud(x, a.y + 0.5, z, { spread: 1.5, life: 0.5, size: 0.6, grow: 1.6, a: 0.4, c: '#eef2f8' });
      if (mine) F.shake = Math.min(1, F.shake + e.v / 26);
      this.onSound('bump', (mine ? 1 : near(x, z) * 0.5) * Math.min(1, e.v / 14));
    } else if (e.t === 'pick') {
      const k = at(e.slot);
      if (!k) return;
      for (let i = 0; i < 14; i++) F.spark(k.x, k.y + 1, k.z, { spread: 4, v: [k.vx * 0.6, 4, k.vz * 0.6], g: 8, life: 0.5, c: i % 2 ? '#ffffff' : THEMES[this.arena!.id].light });
      F.glow(k.x, k.y + 1, k.z, { life: 0.2, size: 3.4, c: THEMES[this.arena!.id].light });
      this.onSound('pick', e.slot === me ? 1 : near(k.x, k.z) * 0.3);
    } else if (e.t === 'fire') {
      const k = at(e.slot);
      if (!k) return;
      const fx = -Math.sin(k.yaw), fz = -Math.cos(k.yaw), gun = e.weapon === 'mg' || e.weapon === 'turret', big = e.weapon === 'cannon';
      if (WEAPONS[e.weapon].hit || e.weapon === 'grenade' || e.weapon === 'cryo') {
        const x = k.x + fx * 1.5, y = k.y + 1.35, z = k.z + fz * 1.5;
        F.glow(x, y, z, { v: [k.vx, 0, k.vz], life: 0.07, size: gun ? 1.1 : big ? 4 : 2, c: e.weapon === 'cryo' ? '#8fefff' : '#ffd27a' });
        if (!gun) for (let i = 0; i < (big ? 8 : 4); i++) F.cloud(x, y, z, { v: [k.vx * 0.5 - fx * 2, 0.6, k.vz * 0.5 - fz * 2], spread: big ? 2 : 1, life: 0.6, size: 0.5, grow: 1.4, a: 0.45, c: '#dfe5ef' });
        else if (Math.random() < 0.6) F.spark(k.x + fz * 0.3, k.y + 1.3, k.z - fx * 0.3, { v: [fz * 3 + k.vx, 3, -fx * 3 + k.vz], life: 0.5, size: 0.04, floor: k.y, c: '#e0a84a' });
        if (e.slot === me && !gun) F.kick.set(-fx, 0.1, -fz).multiplyScalar(big ? 1.1 : 0.4);
      }
      this.onSound('fire', e.slot === me ? 1 : near(k.x, k.z) * 0.5, e.weapon);
    } else if (e.t === 'grab') { const k = at(e.slot); if (k) { for (let i = 0; i < 8; i++) F.spark(k.x, k.y + 1, k.z, { spread: 3, v: [k.vx * 0.6, 4, k.vz * 0.6], life: 0.5, c: e.kind === 'key' ? '#ff7a1f' : e.kind === 'cell' ? '#7dff5a' : '#ffb400' }); this.onSound('grab', e.slot === me ? 1 : near(k.x, k.z) * 0.25, e.kind); } }
    else if (e.t === 'freeze') { const k = at(e.slot); if (k) { for (let i = 0; i < 18; i++) F.puff(k.x, k.y + 1, k.z, { spread: 5, v: [0, 3, 0], g: 9, life: 0.7, size: 0.2, c: i % 2 ? '#e4f8ff' : '#8fdcf5' }); F.glow(k.x, k.y + 1, k.z, { life: 0.3, size: 5, c: '#46e6ff' }); this.onSound('freeze', near(k.x, k.z)); } }
    else if (e.t === 'flag') { const k = at(e.slot); this.onSound('flag', 1, e.what); if (e.what === 'scored' && k) F.cheer(this.drivers.get(e.slot)?.look.cheer ?? 0, k.x, k.y + 2, k.z); }
  }

  /** Where a point of the arena is on screen, or null when it is out of sight. */
  projectPoint(x: number, y: number, z: number): { x: number; y: number } | null {
    v.set(x, y, z).project(this.camera);
    if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) return null;
    const s = this.size;
    return { x: ((v.x + 1) / 2) * s.x, y: ((1 - v.y) / 2) * s.y };
  }

  private studio: { scene: THREE.Scene; cam: THREE.PerspectiveCamera; rt: THREE.WebGLRenderTarget; out: HTMLCanvasElement } | null = null;
  /** A small picture of a kart, or one part of it, for the garage. */
  thumb(look: Partial<Look>, part: 'kart' | 'head' | 'wheel' | 'top'): string {
    const W = 176, H = 132;
    if (!this.studio) {
      const scene = new THREE.Scene(), sun = new THREE.DirectionalLight('#ffffff', 2.6), rt = new THREE.WebGLRenderTarget(W * 2, H * 2, { samples: 4 }), out = Object.assign(document.createElement('canvas'), { width: W, height: H });
      sun.position.set(2, 5, -4);
      scene.add(sun, new THREE.HemisphereLight('#ffffff', '#c3cfe2', 2.1));
      this.studio = { scene, cam: new THREE.PerspectiveCamera(26, W / H, 0.1, 60), rt, out };
    }
    const { scene, cam, rt, out } = this.studio, model = new KartModel(0, cleanLook(look), null, null), r = this.renderer;
    model.pose({ x: 0, y: 0, z: 0, yaw: 0.62, vx: 0, vz: 0, grounded: true, shield: false, overdrive: false, boost: false, blades: false, frozen: false, titan: false, crowned: false, drift: 0, ghost: false, scale: 1, groundY: -1e7, slope: 0, bank: 0 }, 0, 0);
    const [at, far] = ({ kart: [[0, 0.95, 0], 7.4], head: [[0, 1.8, 0.1], 5.2], wheel: [[-0.9, 0.42, 0.1], 3.1], top: [[0, 1.6, 0.6], 5.4] } as const)[part];
    cam.position.set(at[0] - (part === 'wheel' ? 2.6 : 0.6), at[1] + (part === 'wheel' ? 0.5 : 0.9), at[2] - far * (part === 'wheel' ? 0.5 : 1));
    cam.lookAt(at[0], at[1], at[2]);
    if (part === 'top') { cam.position.set(at[0] - 2.4, at[1] + 1.2, at[2] - 4.6); cam.lookAt(at[0], at[1], at[2]); }
    scene.add(model.root);
    const auto = r.shadowMap.autoUpdate, a = r.getClearAlpha();
    r.shadowMap.autoUpdate = false;
    r.setRenderTarget(rt); r.setClearAlpha(0); r.clear(); r.render(scene, cam);
    const px = new Uint8Array(W * H * 16);
    r.readRenderTargetPixels(rt, 0, 0, W * 2, H * 2, px);
    r.setRenderTarget(null); r.setClearAlpha(a);
    r.shadowMap.autoUpdate = auto;
    model.dispose();
    // The picture comes back upside down and in linear light.
    const big = Object.assign(document.createElement('canvas'), { width: W * 2, height: H * 2 }), g = big.getContext('2d')!, img = g.createImageData(W * 2, H * 2);
    for (let y = 0; y < H * 2; y++) for (let x = 0; x < W * 2; x++) { const i = ((H * 2 - 1 - y) * W * 2 + x) * 4, o = (y * W * 2 + x) * 4; for (let k = 0; k < 3; k++) img.data[o + k] = 255 * (px[i + k] / 255) ** (1 / 2.2); img.data[o + 3] = px[i + 3]; }
    g.putImageData(img, 0, 0);
    const c = out.getContext('2d')!;
    c.clearRect(0, 0, W, H); c.imageSmoothingQuality = 'high'; c.drawImage(big, 0, 0, W, H);
    return out.toDataURL('image/png');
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
  g.font = '700 38px "Saira Variable", sans-serif';
  const w2 = Math.min(312, g.measureText(name).width + 36);
  g.globalAlpha = 0.86;
  g.fillStyle = back;
  g.beginPath(); g.roundRect(160 - w2 / 2, 8, w2, 56, 28); g.fill();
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
