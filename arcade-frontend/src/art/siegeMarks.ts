// Nexin Siege: what shots leave behind (docs/art/nexin-siege.md "Shots and effects"): dark stains under the fallen,
// gone after 20 s, and small bright chips where a bullet met steel. One pool of 60, one draw call (tech F3).
import * as THREE from "three";

export const MARKS = 60, STAIN_S = 20, CHIP_S = 6, BURNS = 24, BURN_S = 3, SCORCHES = 24, SCORCH_S = 60;
const ALL = MARKS + BURNS + SCORCHES; // plasma's burns have their own places, so that a long fight never wipes the stains

export class SiegeMarks {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private at = new THREE.InstancedBufferAttribute(new Float32Array(ALL * 4), 4); // x, y, z, turn
  private how = new THREE.InstancedBufferAttribute(new Float32Array(ALL * 4), 4); // size, opacity, 0 stain / 1 chip / 2 scorch, 0 flat / 1 on a wall's south face
  private near = new THREE.InstancedBufferAttribute(new Float32Array(ALL * 4).fill(9), 4); private far = new THREE.InstancedBufferAttribute(new Float32Array(ALL * 4).fill(9), 4); // a scorch: how far it gets in eight directions before a wall, over its size
  private life = new Float32Array(ALL * 3); // age, life, opacity
  private i = 0; private n = 0; private s = 0;
  constructor() {
    this.geo.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    this.geo.setAttribute("at", this.at); this.geo.setAttribute("how", this.how); this.geo.setAttribute("near", this.near); this.geo.setAttribute("far", this.far); this.geo.instanceCount = ALL;
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      uniforms: { stain: { value: new THREE.Color("#3a1210") }, chip: { value: new THREE.Color("#c9c6ba") }, soot: { value: new THREE.Color("#15110e") } },
      vertexShader: `attribute vec4 at; attribute vec4 how; attribute vec4 near; attribute vec4 far; varying vec4 vN; varying vec4 vF; varying vec2 vO; varying vec2 vP; varying float vS; varying float vA; varying float vC;
void main() { float c = cos(at.w), s = sin(at.w); vP = position.xy * 1.25; vS = at.w; vec2 p = mat2(c, s, -s, c) * vP * how.x; vO = mat2(c, s, -s, c) * vP; vN = near; vF = far; vec3 w = at.xyz + (how.w > .5 ? vec3(p.x, p.y, 0.) : vec3(p.x, 0., p.y)); vA = how.y; vC = how.z; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
      // a blot with a round, uneven outline, each its own, and a soft rim; worked out per pixel, so it has no corners
      fragmentShader: `uniform vec3 stain; uniform vec3 soot; uniform vec3 chip; varying vec4 vN; varying vec4 vF; varying vec2 vO; varying vec2 vP; varying float vS; varying float vA; varying float vC;
float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1., 0.)), f.x), mix(h1(i + vec2(0., 1.)), h1(i + vec2(1., 1.)), f.x), f.y); }
float way(int i) { return i < 4 ? vN[i] : vF[i - 4]; }
void main() { float r = length(vP), a = atan(vP.y, vP.x), e = .8 + .13 * sin(2. * a + vS * 3.1) + .09 * sin(3. * a + vS * 5.3) + .06 * sin(5. * a - vS * 7.7) + .03 * sin(9. * a + vS * 11.);
 if (vC > 2.5) { float k8 = fract(atan(vO.y, vO.x) / 6.2831853 + 1.) * 8.; int i = int(k8) % 8, j = (i + 1) % 8; float stop = mix(way(i), way(j), fract(k8)); if (r > stop) discard; // burnt ground: black in the middle, broken into blots and streaks outward
  vec2 u = vP / max(r, .01); float blot = n2(vP * 3.1 + vS * 7.) * .5 + n2(mat2(.8, .6, -.6, .8) * vP * 7.3 - vS * 3.) * .32 + n2(vP * 17.) * .18, ray = n2(u * 4.5 + vS * 5.) * .6 + n2(u * 11. - vS) * .4;
  float k = vA * smoothstep(r * .82 - .16 * ray, r * .82 + .2 - .1 * ray, blot + .34 * ray - .04) * (1. - .5 * smoothstep(.2, 1.1, r)) * (1. - smoothstep(1.05, 1.22, r)); if (k < .01) discard; gl_FragColor = vec4(soot, k); }
 else if (vC > 1.5) { float ray = .5 + .5 * sin(a * 7. + vS * 9.) * sin(a * 12. - vS * 4.), k = vA * (1. - smoothstep(.15 + .3 * ray, .75 + .45 * ray, r)); if (k < .01) discard; gl_FragColor = vec4(soot, k); }
 else { float in_ = 1. - smoothstep(e - .09, e + .03, r), k = in_ * vA; if (k < .01) discard; gl_FragColor = vec4(mix(stain * (.85 + .3 * smoothstep(e - .35, e, r)), chip, vC), k); }
#include <colorspace_fragment>
}`,
    });
    this.mesh = new THREE.Mesh(this.geo, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
  }
  private put(x: number, y: number, z: number, size: number, life: number, opacity: number, chip: number, wall: number, wait = 0): void {
    const i = life === SCORCH_S ? MARKS + BURNS + (this.s++ % SCORCHES) : life === BURN_S ? MARKS + (this.n++ % BURNS) : this.i++ % MARKS, o = i * 4;
    this.at.array.set([x, y, z, ((this.i + this.n + this.s) * 2.399) % 6.283], o); this.how.array.set([size, wait ? 0 : opacity, chip, wall], o); this.life.set([-wait, life, opacity], i * 3); this.at.needsUpdate = true;
  }
  /** under a man who fell at (x, y), on the side the shot went out; `wait` s until he is there */
  stain(x: number, y: number, dx: number, dy: number, wait = 0): void { const l = Math.hypot(dx, dy) || 1; for (const [d, r] of [[0.45, 0.42], [0.95, 0.2]]) this.put(x + (dx / l) * d, 0.02, y + (dy / l) * d, r, STAIN_S, 0.85, 0, 0, wait); }
  /** where a bullet met steel: shown on faces that look south, the only ones the camera sees */
  chip(x: number, y: number, height: number): void { this.put(x, height, y + 0.02, 0.05, CHIP_S, 1, 1, 1); }
  /** where plasma met a wall: a faint dark burn, on faces that look south, gone in three seconds */
  burn(x: number, y: number, height: number, r: number): void { this.put(x, height, y + 0.07, r, BURN_S, 0.5, 2, 1); }
  /** burnt ground where a blast went off, for a minute, the newest 24. `way`: how far it gets in a direction before a wall */
  scorch(x: number, y: number, r: number, way?: (dx: number, dy: number, max: number) => number): void {
    const o = (MARKS + BURNS + (this.s % SCORCHES)) * 4, N = this.near.array as Float32Array, F = this.far.array as Float32Array;
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; (i < 4 ? N : F)[o + (i % 4)] = way ? way(Math.cos(a), Math.sin(a), r * 1.3) / r : 9; }
    this.near.needsUpdate = this.far.needsUpdate = true; this.put(x, 0.015, y, r, SCORCH_S, 0.8, 3, 0);
  }
  update(dt: number): void {
    const l = this.life, h = this.how.array as Float32Array;
    for (let i = 0; i < ALL; i++) { const o = i * 3; if (l[o + 1] <= 0) continue; l[o] += dt; const left = l[o + 1] - l[o]; h[i * 4 + 1] = l[o + 2] * (l[o] < 0 ? 0 : Math.max(0, Math.min(1, left / (l[o + 1] * 0.3)))); if (left <= 0) l[o + 1] = 0; }
    this.how.needsUpdate = true;
  }
  clear(): void { this.life.fill(0); (this.how.array as Float32Array).fill(0); this.how.needsUpdate = true; }
  dispose(): void { this.geo.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.removeFromParent(); }
}
