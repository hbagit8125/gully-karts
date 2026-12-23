/** Models of everything that isn't a kart or a building: pickups, shots, traps and the weapons mounted on karts. */
import * as THREE from 'three';
import type { WeaponId } from '../game/types';
import { Geo, type V3 } from './geo';
import { bladeGeometry } from './kart';

const WHITE = '#f6f9fd', DARK = '#2b3347', STEEL = '#9dabc0', AMBER = '#ffb400', RED = '#ff3d4d', CYAN = '#46e6ff';
const along: V3 = [Math.PI / 2, 0, 0];

const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.1 }), glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
solid.userData.shared = glow.userData.shared = true;
export const setThingLight = (env: THREE.Texture | null) => { solid.envMap = env; solid.needsUpdate = true; };

/** Builds one model from painted parts and lit parts. */
function make(f: (g: Geo, e: Geo) => void): THREE.Group {
  const g = new Geo(), e = new Geo(), o = new THREE.Group();
  f(g, e);
  for (const [b, m, cast] of [[g.bake(), solid, true], [e.bake(), glow, false]] as const) {
    if (!b.getAttribute('position')) continue;
    b.userData.shared = true;
    const x = new THREE.Mesh(b, m);
    x.castShadow = cast;
    o.add(x);
  }
  return o;
}

/** The supply crate: a white frame round a lit core. The decoy looks the same but for a redder core. */
export function crateParts(core: string): { frame: THREE.BufferGeometry; core: THREE.BufferGeometry } {
  const g = new Geo(), e = new Geo(), h = 0.46;
  for (const a of [-1, 1]) for (const b of [-1, 1]) g.box(h * 2, 0.11, 0.11, WHITE, [0, a * h, b * h]).box(0.11, h * 2, 0.11, WHITE, [a * h, 0, b * h]).box(0.11, 0.11, h * 2, WHITE, [a * h, b * h, 0]);
  for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) g.soft(0.22, 0.22, 0.22, 0.05, DARK, [a * h, b * h, c * h]);
  e.soft(0.62, 0.62, 0.62, 0.12, core, [0, 0, 0]);
  for (const s of [-1, 1]) { g.box(0.12, 0.34, 0.03, WHITE, [0, 0.07, s * 0.315]).box(0.12, 0.1, 0.03, WHITE, [0, -0.2, s * 0.315]).box(0.03, 0.34, 0.12, WHITE, [s * 0.315, 0.07, 0]).box(0.03, 0.1, 0.12, WHITE, [s * 0.315, -0.2, 0]); }
  return { frame: g.bake(), core: e.bake() };
}
export const crateMaterials = () => ({ frame: solid, core: glow });

function drone(): THREE.Group {
  const o = make((g, e) => {
    g.soft(0.7, 0.3, 0.9, 0.13, WHITE, [0, 0, 0]).soft(0.44, 0.16, 0.5, 0.06, DARK, [0, 0.16, 0.05]).tube(0.06, 0.06, 0.6, DARK, [0, -0.2, -0.35], along, 8);
    for (const x of [-1, 1]) for (const z of [-1, 1]) g.box(0.6, 0.07, 0.1, STEEL, [x * 0.5, 0.05, z * 0.42], [0, x * z * 0.5, 0]).tube(0.42, 0.42, 0.05, DARK, [x * 0.82, 0.08, z * 0.6], undefined, 18);
    e.ball(0.12, RED, [0, 0, -0.45], undefined, 2).box(0.3, 0.04, 0.04, CYAN, [0, 0.02, 0.46]);
  });
  // Four rotors that spin on their own.
  for (const x of [-1, 1]) for (const z of [-1, 1]) { const r = make((g) => g.box(0.86, 0.02, 0.1, WHITE, [0, 0, 0])); r.position.set(x * 0.82, 0.15, z * 0.6); r.userData.rotor = true; o.add(r); }
  return o;
}

/** Things in the air or on the ground. */
export function makeThings(): Record<string, THREE.Object3D> {
  const parts = crateParts('#ff5a3c'), decoy = new THREE.Group();
  for (const [b, m] of [[parts.frame, solid], [parts.core, glow]] as const) { b.translate(0, 0.72, 0); b.userData.shared = true; const x = new THREE.Mesh(b, m); x.castShadow = true; decoy.add(x); }
  const blade = bladeGeometry();
  blade.userData.shared = true;
  return {
    decoy, drone: drone(), blade: new THREE.Mesh(blade, solid),
    rocket: make((g, e) => { g.tube(0.17, 0.17, 0.9, WHITE, [0, 0, 0], along, 14).add(new THREE.ConeGeometry(0.17, 0.42, 14), RED, [0, 0, -0.66], [-Math.PI / 2, 0, 0]).tube(0.18, 0.18, 0.1, DARK, [0, 0, -0.3], along, 14); for (let i = 0; i < 4; i++) g.group([0, 0, 0.4], [0, 0, (i * Math.PI) / 2], 1, () => g.box(0.04, 0.3, 0.3, RED, [0, 0.26, 0], [0.4, 0, 0])); e.tube(0.13, 0.05, 0.3, '#ffd27a', [0, 0, 0.58], along, 10); }),
    bullet: make((_, e) => e.tube(0.05, 0.05, 1.3, '#ffe28a', [0, 0, 0], along, 6).tube(0.085, 0.085, 0.36, '#fff8df', [0, 0, -0.5], along, 6)),
    grenade: make((g, e) => { g.ball(0.27, '#3c4a3a', [0, 0, 0], [1, 1.15, 1], 2).tube(0.1, 0.1, 0.16, STEEL, [0, 0.34, 0], undefined, 10).box(0.07, 0.34, 0.1, STEEL, [0.16, 0.26, 0], [0, 0, -0.4]); e.ring(0.275, 0.035, '#ff7a1f', [0, 0, 0], undefined, 22); }),
    mine: make((g, e) => { g.tube(0.52, 0.66, 0.16, DARK, [0, 0.08, 0], undefined, 24).tube(0.3, 0.42, 0.1, STEEL, [0, 0.2, 0], undefined, 20); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.box(0.12, 0.09, 0.2, AMBER, [Math.cos(a) * 0.54, 0.15, Math.sin(a) * 0.54], [0, -a + Math.PI / 2, 0]); } e.ball(0.15, RED, [0, 0.27, 0], [1, 0.7, 1], 2); }),
    cannon: make((g, e) => { g.ball(0.62, DARK, [0, 0, 0], undefined, 2); for (const t of [[0, 0, 0], [Math.PI / 2, 0, 0]] as V3[]) e.add(new THREE.TorusGeometry(0.64, 0.06, 6, 30), '#ff7a1f', [0, 0, 0], t); e.ball(0.3, '#ffe0a0', [0, 0, 0.5], undefined, 2); }),
    sticky: make((g, e) => { g.tube(0.4, 0.4, 0.26, DARK, [0, 0, 0], undefined, 20).tube(0.3, 0.3, 0.34, AMBER, [0, 0, 0], undefined, 18); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; g.add(new THREE.ConeGeometry(0.06, 0.2, 5), STEEL, [Math.cos(a) * 0.46, 0, Math.sin(a) * 0.46], [Math.PI / 2, 0, -a + Math.PI / 2]); } e.ball(0.13, RED, [0, 0.2, 0], undefined, 2); }),
    cryo: make((g, e) => { for (let i = 0; i < 5; i++) { const a = i * 1.26; g.add(new THREE.OctahedronGeometry(0.24).scale(0.6, 0.6, 1.8), '#d8f6ff', [Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0], [Math.sin(a) * 0.3, Math.cos(a) * 0.3, 0]); } e.ball(0.15, CYAN, [0, 0, 0], undefined, 2); }),
    cell: make((g, e) => { for (const y of [-0.42, 0.42]) g.tube(0.3, 0.34, 0.2, WHITE, [0, y, 0], undefined, 16); for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; g.box(0.07, 0.8, 0.07, STEEL, [Math.cos(a) * 0.29, 0, Math.sin(a) * 0.29]); } e.tube(0.2, 0.2, 0.72, '#7dff5a', [0, 0, 0], undefined, 16); }),
    scrap: make((g, e) => { g.tube(0.34, 0.34, 0.14, '#c98a4b', [0, 0, 0], along, 18); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; g.box(0.16, 0.18, 0.14, '#c98a4b', [Math.cos(a) * 0.38, Math.sin(a) * 0.38, 0], [0, 0, a - Math.PI / 2]); } e.tube(0.13, 0.13, 0.17, AMBER, [0, 0, 0], along, 14); }),
    key: make((g, e) => { g.ring(0.5, 0.07, WHITE, [0, 0, 0], [Math.PI / 2, 0, 0], 30).ring(0.5, 0.07, WHITE, [0, 0, 0], [0, 0, 0], 30).soft(0.42, 0.42, 0.42, 0.1, DARK, [0, 0, 0], [0.6, 0.6, 0]); e.ball(0.3, '#ff6a1f', [0, 0, 0], undefined, 2); }),
  };
}

/** What each weapon looks like on the back of a kart. All point forward, along -z. */
export function makeMounts(things: Record<string, THREE.Object3D>): Record<WeaponId, THREE.Object3D> {
  const foot = (g: Geo) => g.tube(0.2, 0.26, 0.2, DARK, [0, 0.08, 0], undefined, 16);
  const on = (o: THREE.Object3D, s: number, y = 0.5) => { const w = new THREE.Group(), c = o.clone(); c.scale.setScalar(s); c.position.y = y; w.add(c); return w; };
  return {
    rocket: make((g, e) => { foot(g); g.soft(0.92, 0.56, 1.1, 0.1, '#5d6b52', [0, 0.52, 0]); for (const x of [-0.22, 0.22]) for (const y of [0.4, 0.66]) { g.tube(0.12, 0.12, 0.08, DARK, [x, y, -0.55], along, 14).add(new THREE.ConeGeometry(0.085, 0.18, 12), RED, [x, y, -0.62], [-Math.PI / 2, 0, 0]); } g.box(0.96, 0.08, 0.2, AMBER, [0, 0.52, 0.3]); e.box(0.3, 0.05, 0.03, CYAN, [0, 0.72, 0.56]); }),
    mg: make((g, e) => { foot(g); g.soft(0.34, 0.36, 0.7, 0.07, DARK, [0, 0.42, 0.2]).tube(0.17, 0.17, 0.12, STEEL, [0, 0.44, -0.22], along, 14); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.tube(0.035, 0.035, 0.8, STEEL, [Math.cos(a) * 0.1, 0.44 + Math.sin(a) * 0.1, -0.62], along, 7); } g.tube(0.15, 0.15, 0.06, DARK, [0, 0.44, -0.86], along, 14).soft(0.26, 0.3, 0.36, 0.05, '#5d6b52', [0.3, 0.38, 0.22]); e.box(0.05, 0.05, 0.3, AMBER, [0, 0.62, 0.2]); }),
    turret: make((g, e) => { foot(g); g.ball(0.36, WHITE, [0, 0.46, 0.05], undefined, 2); for (const x of [-0.3, 0.3]) g.soft(0.16, 0.26, 0.5, 0.05, DARK, [x, 0.48, 0]).tube(0.045, 0.045, 0.7, STEEL, [x, 0.48, -0.5], along, 8); e.box(0.3, 0.09, 0.05, RED, [0, 0.54, -0.29]).tube(0.03, 0.03, 0.1, RED, [0, 0.86, 0.05], undefined, 8); }),
    grenade: make((g, e) => { foot(g); g.tube(0.3, 0.3, 0.42, DARK, [0, 0.46, 0.16], along, 18).tube(0.13, 0.13, 0.76, STEEL, [0, 0.54, -0.4], along, 14).tube(0.17, 0.17, 0.12, DARK, [0, 0.54, -0.76], along, 14); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.tube(0.075, 0.075, 0.44, '#5d6b52', [Math.cos(a) * 0.19, 0.46 + Math.sin(a) * 0.19, 0.18], along, 10); } e.ring(0.31, 0.025, '#ff7a1f', [0, 0.46, 0.3], along, 24); }),
    cannon: make((g, e) => { foot(g); g.tube(0.3, 0.38, 1.5, DARK, [0, 0.56, -0.12], [Math.PI / 2, 0, 0], 20).tube(0.4, 0.4, 0.2, STEEL, [0, 0.56, -0.8], along, 20).tube(0.42, 0.42, 0.24, AMBER, [0, 0.56, 0.36], along, 20); e.tube(0.28, 0.28, 0.04, '#ff7a1f', [0, 0.56, -0.9], along, 20).ring(0.36, 0.035, '#ff7a1f', [0, 0.56, 0.05], along, 26); }),
    cryo: make((g, e) => { foot(g); g.tube(0.2, 0.2, 0.6, WHITE, [0, 0.46, 0.2], along, 16).add(new THREE.ConeGeometry(0.24, 0.5, 16, 1, true), WHITE, [0, 0.46, -0.5], [Math.PI / 2, 0, 0]).tube(0.11, 0.11, 0.6, STEEL, [0.24, 0.6, 0.2], along, 12); e.tube(0.205, 0.205, 0.12, CYAN, [0, 0.46, 0.1], along, 16).ball(0.13, CYAN, [0, 0.46, -0.52], undefined, 2); }),
    sticky: on(things.sticky, 1.05), mine: on(things.mine, 0.95, 0.12), decoy: on(things.decoy, 0.72, 0), drone: on(things.drone, 0.66, 0.42),
    blades: on(things.blade, 1.1, 0.42), overdrive: make((g, e) => { foot(g); g.ring(0.42, 0.06, WHITE, [0, 0.58, 0], [Math.PI / 2, 0, 0], 28); e.add(new THREE.OctahedronGeometry(0.32), '#ffd23e', [0, 0.58, 0]); }),
  };
}

/** A soft column of light, brightest at the ground. */
export function beam(color: string): THREE.Mesh {
  const g = new THREE.CylinderGeometry(1, 1.25, 28, 20, 1, true).translate(0, 14, 0);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color(color) } },
    vertexShader: 'varying float h; void main(){ h = position.y / 28.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform vec3 c; varying float h; void main(){ float a = 1. - h; gl_FragColor = vec4(c, .55 * a * a);\n#include <colorspace_fragment>\n}',
  }));
  m.renderOrder = 2;
  return m;
}
