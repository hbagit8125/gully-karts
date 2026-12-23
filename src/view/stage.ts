/** Owns the canvas: draws the arena, karts and effects, the chase camera and the rear-view mirror. */
import * as THREE from 'three';
import { ARENAS, groundAt, insideSolid, type Arena } from '../game/arena';
import type { ArenaId, GameEvent } from '../game/types';
import type { Frame, ViewKart } from '../net/client';
import type { Look } from '../net/protocol';
import { Fx } from './fx';
import { dispose, Geo } from './geo';
import { KartModel, TEAM_HEX } from './kart';
import { buildWorld, type World } from './world';

export interface StageDriver {
  slot: number;
  name: string;
  look: Look;
  team: 0 | 1 | null;
  face: string;
}

export interface MirrorBox { x: number; y: number; w: number; h: number }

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
  onSound: (kind: 'boom' | 'pick' | 'smash' | 'fire', near: number, what?: string) => void = () => {};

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
  private protos: Record<string, THREE.Mesh>;
  private back = new THREE.PerspectiveCamera(46, 4, 0.1, 700);
  private mirrorRT = new THREE.WebGLRenderTarget(512, 128, { samples: 0 });
  private mirrorScene = new THREE.Scene();
  private mirrorCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private camYaw = 0;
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
    this.scene.add(this.camera, this.fx.root, this.sun, this.sun.target, this.hemi);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0015;
    this.sun.shadow.normalBias = 0.12;
    this.protos = makeThings();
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
    this.scene.fog = new THREE.Fog(a.sky.fog, 70, 260);
    this.hemi.color.set(a.sky.sun).lerp(new THREE.Color('#ffffff'), 0.5);
    this.hemi.groundColor.set(a.sky.fog).multiplyScalar(0.75);
    this.sun.color.set(a.sky.sun);
    this.sun.position.set(-55, 78, -60);
    const c = this.sun.shadow.camera, r = a.half * 1.25;
    c.left = c.bottom = -r; c.right = c.top = r; c.near = 10; c.far = 260;
    c.updateProjectionMatrix();
    this.renderer.shadowMap.needsUpdate = true;
    this.crates = new THREE.InstancedMesh(tiffin(), new THREE.MeshLambertMaterial({ vertexColors: true }), a.crates.length);
    this.crateGlow = new THREE.InstancedMesh(new THREE.RingGeometry(0.85, 1.1, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffe08a', transparent: true, opacity: 0.75, depthWrite: false }), a.crates.length);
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
    const key = JSON.stringify([d.look, d.team, d.name, ready ? d.face.length + d.face.slice(-24) : '']);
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
    const small = f.karts.length && this.tiny ? 0.65 : 1;
    for (const s of f.karts) {
      const k = this.kart(s.slot);
      if (!k) continue;
      seen.add(s.slot);
      const show = s.alive;
      k.model.root.visible = show;
      k.tag.visible = k.bar.visible = show && s.slot !== follow;
      if (!show) continue;
      const g = groundAt(a, s.x, s.z, s.y + 0.2);
      const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw);
      const front = groundAt(a, s.x + fx * 0.9, s.z + fz * 0.9, s.y + 0.5), rear = groundAt(a, s.x - fx * 0.9, s.z - fz * 0.9, s.y + 0.5);
      const slope = Number.isFinite(front) && Number.isFinite(rear) ? Math.atan2(front - rear, 1.8) : 0;
      k.model.pose({ ...s, crowned: f.crown?.holder === s.slot, scale: small, groundY: g, slope: Math.abs(slope) < 0.7 ? slope : 0 }, t, dt);
      const high = s.y + 3.35 * small;
      k.tag.position.set(s.x, high, s.z);
      // Tags shrink as a kart comes close, so a passing name never covers the road, and grow a little far away.
      const size = Math.max(0.28, Math.min(1.7, this.camera.position.distanceTo(k.tag.position) / 15));
      k.tag.scale.set(3.4 * size, 0.77 * size, 1);
      k.bar.position.set(s.x, high - 0.46 * size, s.z);
      k.bar.scale.set(1.7 * size * (s.hp / 100), 0.13 * size, 1);
      this.trail(s, k, fx, fz, dt);
    }
    for (const [slot, k] of this.karts) if (!seen.has(slot)) k.model.root.visible = k.tag.visible = k.bar.visible = false;
    this.drawThings(f, t);
    this.drawCrates(f, a, t);
    if (f.crown && f.crown.holder < 0) {
      if (!this.crown) { this.crown = KartModel.crownMesh(); this.scene.add(this.crown); }
      this.crown.visible = true;
      this.crown.position.set(f.crown.x, f.crown.y + 1.3 + Math.sin(t * 2.5) * 0.15, f.crown.z);
      this.crown.rotation.y = t * 1.6;
    } else if (this.crown) this.crown.visible = false;
    this.fx.update(dt, this.camera.position);
    this.world?.animate(t);
    this.chase(f, follow, dt);
    this.render(f.karts.find((k) => k.slot === follow), dt);
  }
  tiny = false;

  private trail(s: ViewKart, k: { skid: number }, fx: number, fz: number, dt: number) {
    const speed = Math.hypot(s.vx, s.vz), slide = Math.abs(s.vx * -fz + s.vz * fx);
    k.skid -= dt;
    if (s.grounded && slide > 3.2 && speed > 7 && k.skid <= 0) {
      k.skid = 0.035;
      for (const e of [-0.8, 0.8]) {
        const x = s.x - fx * 0.9 - fz * e, z = s.z - fz * 0.9 + fx * e;
        this.fx.skid(x, s.y, z, s.yaw);
        if (this.quality === 'high' || Math.random() < 0.4) this.fx.puff(x, s.y + 0.2, z, { v: [0, 1, 0], spread: 0.6, life: 0.45, size: 0.34, grow: 0.5, c: '#f3e2dc' });
      }
    }
    if (s.star && Math.random() < dt * 40) this.fx.puff(s.x, s.y + 1, s.z, { spread: 3, life: 0.5, size: 0.24, c: ['#ffe08a', '#ff9db5', '#9af0e4'][Math.floor(Math.random() * 3)] });
    if (s.hp < 35 && Math.random() < dt * 14) this.fx.puff(s.x - fx, s.y + 1, s.z - fz, { v: [0, 2.4, 0], spread: 0.5, life: 0.7, size: 0.3, grow: 0.5, c: '#5d4160' });
  }

  private drawThings(f: Frame, t: number) {
    const live = new Set<number>();
    for (const s of f.things) {
      live.add(s.id);
      let o = this.things.get(s.id);
      if (!o) { o = this.protos[s.kind].clone(); this.things.set(s.id, o); this.scene.add(o); o.position.set(s.x, s.y, s.z); }
      const dx = s.x - o.position.x, dz = s.z - o.position.z;
      if (dx * dx + dz * dz > 1e-5) o.rotation.y = Math.atan2(-dx, -dz);
      o.position.set(s.x, s.y, s.z);
      if (s.kind === 'rocket') { o.rotation.z = t * 9; this.fx.puff(s.x, s.y, s.z, { spread: 0.5, life: 0.35, size: 0.34, grow: 0.3, c: Math.random() < 0.5 ? '#ffb81f' : '#cbb3c6' }); }
      else if (s.kind === 'coconut') o.rotation.x = t * 8;
      else if (s.kind === 'mine') { o.rotation.y = t * 7; if (Math.random() < 0.25) this.fx.puff(s.x + Math.cos(t * 7) * 0.6, s.y + 0.2, s.z + Math.sin(t * 7) * 0.6, { v: [Math.cos(t * 7) * 2, 1.5, Math.sin(t * 7) * 2], life: 0.3, size: 0.16, c: '#ffe08a' }); }
    }
    for (const [id, o] of this.things) if (!live.has(id)) { o.removeFromParent(); this.things.delete(id); }
  }

  private drawCrates(f: Frame, a: Arena, t: number) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    a.crates.forEach((c, i) => {
      const on = f.crates[i] ? 1 : 0;
      q.setFromAxisAngle(w.set(0, 1, 0), t * 1.3 + i);
      this.crates!.setMatrixAt(i, m.compose(v.set(c.x, c.y + 0.35 + Math.sin(t * 2.2 + i) * 0.12, c.z), q, w.set(on * 0.86, on * 0.86, on * 0.86)));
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
    this.camYaw += d * (1 - Math.exp(-dt * 7.5));
    const speed = Math.hypot(k.vx, k.vz), wide = this.camera.aspect > 1.2;
    const full = (wide ? 6.4 : 8.4) + speed * 0.045, low = wide ? 3.35 : 4.6, sx = Math.sin(this.camYaw), sz = Math.cos(this.camYaw);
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
    else { this.camPos.x = v.x; this.camPos.z = v.z; this.camPos.y += (v.y - this.camPos.y) * (1 - Math.exp(-dt * 9)); }
    this.camReady = true;
    const sh = this.fx.shake * this.fx.shake * 0.55;
    this.camera.position.set(this.camPos.x + (Math.random() - 0.5) * sh, this.camPos.y + (Math.random() - 0.5) * sh, this.camPos.z + (Math.random() - 0.5) * sh);
    this.camera.lookAt(k.x - sx * 5, k.y + 1.1, k.z - sz * 5);
    const fov = (wide ? 64 : 74) + Math.min(14, speed * 0.4) + (k.boost ? 6 : 0);
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-dt * 6)); this.camera.updateProjectionMatrix(); }
  }

  private render(me: ViewKart | undefined, dt: number) {
    const r = this.renderer, size = this.size;
    r.setRenderTarget(null);
    r.setViewport(0, 0, size.x, size.y);
    r.render(this.scene, this.camera);
    if (this.mirror && me?.alive) {
      // Half rate is plenty for a mirror and saves a phone real work.
      if (this.frames % 2 === 0) {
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
    if (this.frames % 120 === 0 && this.slow > 21 && this.scale > 0.5 && document.visibilityState === 'visible') {
      this.scale = Math.max(0.5, this.scale - 0.15);
      this.slow = 16;
      this.resize(size.x, size.y);
    }
  }

  /** Menu backdrop: one kart turning slowly in the street, set to one side so text has room. */
  showcase(look: Look, face: string, dt: number, side: number, lift: number, close = 1) {
    this.setArena('gully');
    this.time += dt;
    this.setDrivers([{ slot: 0, name: 'You', look, team: null, face }]);
    const k = this.kart(0)!;
    for (const [s, o] of this.karts) if (s !== 0) o.model.root.visible = o.tag.visible = o.bar.visible = false;
    for (const o of this.things.values()) o.visible = false;
    if (this.crown) this.crown.visible = false;
    k.model.root.visible = true;
    k.tag.visible = k.bar.visible = false;
    const x = 11.5, z = 7.5, yaw = Math.PI * 0.86 + Math.sin(this.time * 0.45) * 0.5;
    k.model.pose({ x, y: 0, z, yaw, vx: 0, vz: 0, grounded: true, shield: false, star: false, boost: false, crowned: false, scale: 1, groundY: 0, slope: 0 }, this.time, dt);
    this.drawCrates({ karts: [], things: [], crates: this.arena!.crates.map(() => true), crown: null, timeLeft: 0, live: false }, this.arena!, this.time);
    this.fx.update(dt);
    this.world?.animate(this.time);
    const size = this.size;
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
      if (e.to === me) { this.watching = e.by; this.fx.shake = 1; }
    } else if (e.t === 'pick') { const k = at(e.slot); if (k) this.onSound('pick', e.slot === me ? 1 : near(k.x, k.z) * 0.3); }
    else if (e.t === 'fire') { const k = at(e.slot); if (k) this.onSound('fire', e.slot === me ? 1 : near(k.x, k.z) * 0.5, e.weapon); }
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
function tiffin(fake = false): THREE.BufferGeometry {
  const g = new Geo(), a = fake ? '#e9c9cf' : '#e4e9ee', b = fake ? '#c79aa6' : '#b3bfca';
  for (let i = 0; i < 3; i++) g.tube(0.52, 0.52, 0.36, a, [0, 0.24 + i * 0.42, 0], undefined, 16).tube(0.56, 0.56, 0.06, b, [0, 0.44 + i * 0.42, 0], undefined, 16);
  g.tube(0.3, 0.5, 0.16, a, [0, 1.38, 0], undefined, 16);
  for (const x of [-0.6, 0.6]) g.box(0.08, 1.5, 0.16, b, [x, 0.85, 0]);
  g.box(1.28, 0.1, 0.16, b, [0, 1.62, 0]).tube(0.09, 0.09, 0.5, fake ? '#7b3fc4' : '#e63b4e', [0, 1.68, 0], [0, 0, Math.PI / 2], 8);
  for (let i = 0; i < 12; i++) { const t = (i / 12) * Math.PI * 2; g.ball(0.13, i % 2 ? '#ffb01f' : '#ff7a3d', [Math.cos(t) * 0.62, 0.86 + Math.sin(t * 2) * 0.05, Math.sin(t) * 0.62]); }
  return g.bake();
}

function makeThings(): Record<string, THREE.Mesh> {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true }), glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  const rocket = new Geo();
  rocket.tube(0.2, 0.2, 0.8, '#e63b4e', [0, 0, 0], [Math.PI / 2, 0, 0], 10).tube(0.21, 0.21, 0.16, '#ffd25e', [0, 0, -0.2], [Math.PI / 2, 0, 0], 10).add(new THREE.ConeGeometry(0.26, 0.42, 10), '#0f9fa8', [0, 0, -0.6], [-Math.PI / 2, 0, 0]).tube(0.035, 0.035, 1.7, '#c79358', [0.18, 0, 0.7], [Math.PI / 2, 0, 0], 6);
  const bullet = new Geo();
  bullet.tube(0.1, 0.1, 0.75, '#ffe08a', [0, 0, 0], [Math.PI / 2, 0, 0], 6).tube(0.13, 0.13, 0.3, '#ff7a3d', [0, 0, -0.2], [Math.PI / 2, 0, 0], 6);
  const coco = new Geo();
  coco.ball(0.5, '#7a4a28', [0, 0, 0], [1, 1.12, 1], 2);
  for (let i = 0; i < 3; i++) coco.ball(0.08, '#2b1a2b', [Math.cos(i * 2.1) * 0.17, 0.52, Math.sin(i * 2.1) * 0.17]);
  const mine = new Geo();
  mine.tube(0.68, 0.74, 0.16, '#7b3fc4', [0, 0.1, 0], undefined, 18).tube(0.46, 0.46, 0.06, '#ffd25e', [0, 0.21, 0], undefined, 14).tube(0.26, 0.26, 0.06, '#e63b4e', [0, 0.26, 0], undefined, 12);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; mine.box(0.12, 0.1, 0.5, '#ffe08a', [Math.cos(a) * 0.72, 0.13, Math.sin(a) * 0.72], [0, -a + 0.6, 0]); }
  return {
    rocket: new THREE.Mesh(rocket.bake(), mat), bullet: new THREE.Mesh(bullet.bake(), glow), coconut: new THREE.Mesh(coco.bake(), mat),
    mine: new THREE.Mesh(mine.bake(), mat), fake: new THREE.Mesh(tiffin(true).translate(0, 0.2, 0), mat),
  };
}
