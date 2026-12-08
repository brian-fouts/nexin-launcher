// GPU point particles: one additive system (fire, magic, sparks) and one normal-blended (smoke, dust, goo).
import * as THREE from "three";

export type Emit = {
  x: number; y: number; z: number;
  vx?: number; vy?: number; vz?: number;
  spread?: number; // random velocity added in each axis
  life: number;
  size: number;
  endSize?: number;
  color: THREE.ColorRepresentation;
  endColor?: THREE.ColorRepresentation;
  alpha?: number;
  gravity?: number;
  drag?: number;
  count?: number;
};

const VERT = `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  varying float vAlpha;
  varying vec3 vColor;
  uniform float uScale;
  void main() {
    vAlpha = aAlpha;
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
const FRAG = `
  uniform sampler2D uMap;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vec4 t = texture2D(uMap, gl_PointCoord);
    gl_FragColor = vec4(vColor, t.a * vAlpha);
    if (gl_FragColor.a < 0.01) discard;
  }`;

export class Particles {
  readonly points: THREE.Points;
  private readonly n: number;
  private pos: Float32Array;
  private vel: Float32Array;
  private col: Float32Array;
  private c0: Float32Array;
  private c1: Float32Array;
  private size: Float32Array;
  private s0: Float32Array;
  private s1: Float32Array;
  private alpha: Float32Array;
  private a0: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private grav: Float32Array;
  private drag: Float32Array;
  private cursor = 0;
  private readonly uniforms: { uScale: { value: number }; uMap: { value: THREE.Texture } };
  private tmpA = new THREE.Color();
  private tmpB = new THREE.Color();

  constructor(capacity: number, sprite: THREE.Texture, additive: boolean) {
    this.n = capacity;
    const f = () => new Float32Array(capacity);
    const f3 = () => new Float32Array(capacity * 3);
    this.pos = f3(); this.vel = f3(); this.col = f3(); this.c0 = f3(); this.c1 = f3();
    this.size = f(); this.s0 = f(); this.s1 = f(); this.alpha = f(); this.a0 = f();
    this.life = f(); this.maxLife = f(); this.grav = f(); this.drag = f();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aColor", new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.uniforms = { uScale: { value: 600 }, uMap: { value: sprite } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 3 : 2;
  }

  setViewportHeight(px: number) {
    this.uniforms.uScale.value = px * 0.9;
  }

  emit(e: Emit) {
    const count = e.count ?? 1;
    const spread = e.spread ?? 0;
    this.tmpA.set(e.color);
    this.tmpB.set(e.endColor ?? e.color);
    for (let k = 0; k < count; k++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.n;
      const i3 = i * 3;
      this.pos[i3] = e.x; this.pos[i3 + 1] = e.y; this.pos[i3 + 2] = e.z;
      this.vel[i3] = (e.vx ?? 0) + (Math.random() - 0.5) * 2 * spread;
      this.vel[i3 + 1] = (e.vy ?? 0) + (Math.random() - 0.5) * 2 * spread;
      this.vel[i3 + 2] = (e.vz ?? 0) + (Math.random() - 0.5) * 2 * spread;
      this.c0[i3] = this.tmpA.r; this.c0[i3 + 1] = this.tmpA.g; this.c0[i3 + 2] = this.tmpA.b;
      this.c1[i3] = this.tmpB.r; this.c1[i3 + 1] = this.tmpB.g; this.c1[i3 + 2] = this.tmpB.b;
      const life = e.life * (0.75 + Math.random() * 0.5);
      this.life[i] = life;
      this.maxLife[i] = life;
      this.s0[i] = e.size;
      this.s1[i] = e.endSize ?? e.size;
      this.a0[i] = e.alpha ?? 1;
      this.grav[i] = e.gravity ?? 0;
      this.drag[i] = e.drag ?? 0;
    }
  }

  /** Every particle gone at once (e.g. coming back to the tab: nothing left over from while it was hidden). */
  clear() {
    this.life.fill(0);
  }

  update(dt: number) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        this.size[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const i3 = i * 3;
      const k = 1 - this.life[i] / this.maxLife[i];
      const d = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i3] *= d; this.vel[i3 + 1] = this.vel[i3 + 1] * d - this.grav[i] * dt; this.vel[i3 + 2] *= d;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] = Math.max(0.05, this.pos[i3 + 1] + this.vel[i3 + 1] * dt);
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      for (let c = 0; c < 3; c++) this.col[i3 + c] = this.c0[i3 + c] + (this.c1[i3 + c] - this.c0[i3 + c]) * k;
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * k;
      this.alpha[i] = this.a0[i] * (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85);
    }
    const g = this.points.geometry;
    for (const name of ["position", "aColor", "aSize", "aAlpha"]) (g.getAttribute(name) as THREE.BufferAttribute).needsUpdate = true;
  }
}

export type FX = { glow: Particles; smoke: Particles };
