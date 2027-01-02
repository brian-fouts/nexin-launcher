// Nexin Siege: what shots leave behind (docs/art/nexin-siege.md "Shots and effects"): dark stains under the fallen,
// gone after 20 s, and small bright chips where a bullet met steel. One pool of 60, one draw call (tech F3).
import * as THREE from "three";

export const MARKS = 60, STAIN_S = 20, CHIP_S = 6;
const N = 11;

export class SiegeMarks {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private at = new THREE.InstancedBufferAttribute(new Float32Array(MARKS * 4), 4); // x, y, z, turn
  private how = new THREE.InstancedBufferAttribute(new Float32Array(MARKS * 4), 4); // size, opacity, 0 stain / 1 chip, 0 flat / 1 on a wall's south face
  private life = new Float32Array(MARKS * 3); // age, life, opacity
  private i = 0;
  constructor() {
    // a ragged blot: a middle and two rings, clear at the rim
    const p: number[] = [], k: number[] = [], h = (i: number, s: number) => { const v = Math.sin((i % N) * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
    const P = (i: number, r: number) => { const a = (i / N) * 2 * Math.PI, q = r * (0.5 + 0.75 * h(i, 1)); return [Math.cos(a) * q, Math.sin(a) * q]; };
    for (let i = 0; i < N; i++) for (const t of [[[i, 0, 1], [i + 1, 0.8, 1], [i, 0.8, 1]], [[i, 0.8, 1], [i + 1, 0.8, 1], [i + 1, 1, 0]], [[i, 0.8, 1], [i + 1, 1, 0], [i, 1, 0]]]) for (const [j, r, a] of t) { const [x, y] = P(j, r); p.push(x, y, 0); k.push(a); }
    this.geo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); this.geo.setAttribute("k", new THREE.Float32BufferAttribute(k, 1));
    this.geo.setAttribute("at", this.at); this.geo.setAttribute("how", this.how); this.geo.instanceCount = MARKS;
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      uniforms: { stain: { value: new THREE.Color("#3a1210") }, chip: { value: new THREE.Color("#c9c6ba") } },
      vertexShader: `attribute float k; attribute vec4 at; attribute vec4 how; varying float vA; varying float vC;
void main() { float c = cos(at.w), s = sin(at.w); vec2 p = mat2(c, s, -s, c) * position.xy * how.x; vec3 w = at.xyz + (how.w > .5 ? vec3(p.x, p.y, 0.) : vec3(p.x, 0., p.y)); vA = k * how.y; vC = how.z; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
      fragmentShader: `uniform vec3 stain; uniform vec3 chip; varying float vA; varying float vC;
void main() { if (vA < .01) discard; gl_FragColor = vec4(mix(stain, chip, vC), vA);
#include <colorspace_fragment>
}`,
    });
    this.mesh = new THREE.Mesh(this.geo, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
  }
  private put(x: number, y: number, z: number, size: number, life: number, opacity: number, chip: number, wall: number): void {
    const i = this.i++ % MARKS, o = i * 4;
    this.at.array.set([x, y, z, (this.i * 2.399) % 6.283], o); this.how.array.set([size, opacity, chip, wall], o); this.life.set([0, life, opacity], i * 3); this.at.needsUpdate = true;
  }
  /** under a man who fell at (x, y), on the side the shot went out */
  stain(x: number, y: number, dx: number, dy: number): void { const l = Math.hypot(dx, dy) || 1; for (const [d, r] of [[0.45, 0.42], [0.95, 0.2]]) this.put(x + (dx / l) * d, 0.02, y + (dy / l) * d, r, STAIN_S, 0.85, 0, 0); }
  /** where a bullet met steel: shown on faces that look south, the only ones the camera sees */
  chip(x: number, y: number, height: number): void { this.put(x, height, y + 0.02, 0.05, CHIP_S, 1, 1, 1); }
  update(dt: number): void {
    const l = this.life, h = this.how.array as Float32Array;
    for (let i = 0; i < MARKS; i++) { const o = i * 3; if (l[o + 1] <= 0) continue; l[o] += dt; const left = l[o + 1] - l[o]; h[i * 4 + 1] = l[o + 2] * Math.max(0, Math.min(1, left / (l[o + 1] * 0.3))); if (left <= 0) l[o + 1] = 0; }
    this.how.needsUpdate = true;
  }
  clear(): void { this.life.fill(0); (this.how.array as Float32Array).fill(0); this.how.needsUpdate = true; }
  dispose(): void { this.geo.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.removeFromParent(); }
}
