// Nexin Nebula's shots, exhaust, sparks, smoke, fire and soft shadows: two instanced batches of textured quads (one
// under the ships, one over them) drawn from one sheet (tools/nebula/fx.py), so any amount costs two draw calls. The
// arrays are made once; a frame only refills them (tech F5).
import { BufferAttribute, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, TextureLoader, type Texture } from "three";

export const CELLS = { slug: 0, shell: 1, muzzle: 2, impact: 4, spark: 6, glow: 7, jet: 8, scoutShadow: 12, softShadow: 13, scorch: 14, ripple: 15, smoke: 16, blast: 32, flame: 48 } as const;
/** How a quad is coloured: team tint with a white core, fire by heat, smoke by light, or a steel shell with a glowing base. */
export const TINT = 0, FIRE = 1, SMOKE = 2, SHELL = 3;
export const MAX_QUADS = 900;

export class QuadBatch {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  count = 0;
  private a = new Float32Array(MAX_QUADS * 4); private b = new Float32Array(MAX_QUADS * 4); private c = new Float32Array(MAX_QUADS * 4);
  private attrs: InstancedBufferAttribute[];
  constructor(tex: Texture, height: number, order: number) {
    const g = new InstancedBufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]), 3));
    g.setIndex([0, 2, 1, 0, 3, 2]);
    this.attrs = [this.a, this.b, this.c].map((x, i) => { const at = new InstancedBufferAttribute(x, 4); at.setUsage(DynamicDrawUsage); g.setAttribute(["iA", "iB", "iC"][i], at); return at; });
    const m = new ShaderMaterial({ transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      uniforms: { t: { value: tex }, uY: { value: height } },
      vertexShader: `attribute vec4 iA, iB, iC; uniform float uY; varying vec2 vUv; varying vec4 vC; varying vec2 vK;
        void main() {
          float c = cos(iB.x), s = sin(iB.x); vec2 p = position.xz * iA.zw;
          vec2 w = vec2(p.x * c - p.y * s, p.x * s + p.y * c) + iA.xy;
          float cell = iB.y; vUv = (vec2(mod(cell, 8.0), floor(cell / 8.0)) + 0.5 + position.xz * 0.484) / 8.0;
          vC = iC; vK = iB.zw; gl_Position = projectionMatrix * viewMatrix * vec4(w.x, uY, w.y, 1.0);
        }`,
      fragmentShader: `uniform sampler2D t; varying vec2 vUv; varying vec4 vC; varying vec2 vK;
        void main() {
          vec4 s = texture2D(t, vUv); float a = s.g * vC.a; vec3 col; float h = s.r;
          if (vK.x < 0.5) col = mix(vC.rgb, vec3(1.0), h * 0.92);
          else if (vK.x < 1.5) { h *= vC.r; col = vec3(1.0, 0.18, 0.03) * smoothstep(0.02, 0.4, h) + vec3(0.25, 0.50, 0.06) * smoothstep(0.3, 0.7, h) + vec3(0.15, 0.3, 0.55) * smoothstep(0.65, 1.0, h) + vec3(0.035, 0.03, 0.035); }
          else if (vK.x < 2.5) col = vC.rgb * (0.25 + 0.95 * h);
          else col = h < 0.5 ? vec3(0.80, 0.84, 0.92) * (0.13 + h * 1.75) : mix(vC.rgb, vec3(1.0), smoothstep(0.62, 1.0, h) * 0.9);
          gl_FragColor = vec4(col * a, a * (1.0 - vK.y));   // vK.y: 1 = pure light, 0 = solid
        }` });
    this.mesh = new Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = order; g.instanceCount = 0;
  }
  begin() { this.count = 0; }
  /** A quad at (x, y) from the camera, w x h world px, turned by `rot`, cell `cell`; `light` 1 = adds light, 0 = covers. */
  add(x: number, y: number, w: number, h: number, rot: number, cell: number, kind: number, light: number, r: number, g: number, b: number, alpha: number) {
    if (this.count >= MAX_QUADS || alpha <= 0.003) return;
    const i = this.count++ * 4, { a, b: B, c } = this;
    a[i] = x; a[i + 1] = y; a[i + 2] = w / 2; a[i + 3] = h / 2; B[i] = rot; B[i + 1] = cell; B[i + 2] = kind; B[i + 3] = light;
    c[i] = r; c[i + 1] = g; c[i + 2] = b; c[i + 3] = alpha;
  }
  end() {
    this.mesh.geometry.instanceCount = this.count;
    for (const at of this.attrs) { at.clearUpdateRanges(); at.addUpdateRange(0, this.count * 4); at.needsUpdate = true; }
  }
}

const srgb = (hex: string) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255] as const; };

export class NebulaFx {
  readonly under: QuadBatch; readonly over: QuadBatch;
  constructor(tex: Texture) { this.under = new QuadBatch(tex, 40, 5); this.over = new QuadBatch(tex, 80, 10); }
  static async load() { return new NebulaFx(await new TextureLoader().loadAsync("/art-textures/nebula/fx.webp").then((t) => { t.flipY = false; return t; })); }
  begin() { this.under.begin(); this.over.begin(); }
  end() { this.under.end(); this.over.end(); }

  /** Exhaust from a nozzle at (x, y) blowing towards `a`; `power` 0..1; `t` in seconds. */
  jet(x: number, y: number, a: number, len: number, wide: number, power: number, t: number) {
    if (power <= 0.02) return;
    const f = CELLS.jet + (Math.floor(t * 24 + x * 0.1) & 3), l = len * (0.55 + 0.45 * power) * (0.94 + 0.06 * Math.sin(t * 61 + x)), c = Math.cos(a), s = Math.sin(a);
    this.under.add(x + c * l * 0.47, y + s * l * 0.47, l, wide, a, f, TINT, 0.85, 0.56, 0.78, 1.0, 0.95 * power);
    this.under.add(x + c * wide * 0.2, y + s * wide * 0.2, wide * 2.1, wide * 2.1, 0, CELLS.glow, TINT, 1, 0.35, 0.55, 0.9, 0.35 * power);
  }
  /** A light projectile: a slim slug, hot at the head (hit radius 3, at x, y), cooling into a thin tail. */
  slug(x: number, y: number, a: number, color: string) {
    const [r, g, b] = srgb(color), c = Math.cos(a), s = Math.sin(a);
    this.over.add(x, y, 20, 20, 0, CELLS.glow, TINT, 1, r, g, b, 0.30);
    this.over.add(x - c * 11, y - s * 11, 34, 11, a, CELLS.slug, TINT, 0.6, r, g, b, 1);
  }
  /** An arm gun's shot: a heavy steel shell (hit radius 4, at x, y) with a glowing base and a short flame behind it. */
  shell(x: number, y: number, a: number, color: string) {
    const [r, g, b] = srgb(color), c = Math.cos(a), s = Math.sin(a);
    this.over.add(x - c * 6, y - s * 6, 25, 25, 0, CELLS.glow, TINT, 1, r, g, b, 0.42);
    this.over.add(x - c * 4, y - s * 4, 28, 21, a, CELLS.shell, SHELL, 0, r, g, b, 1);
  }
  /** The flash at a muzzle, `k` 0..1 through its 0.06 s. */
  muzzle(x: number, y: number, a: number, color: string, size: number, k: number) {
    const [r, g, b] = srgb(color), c = Math.cos(a), s = Math.sin(a), z = size * (0.8 + 0.5 * k);
    this.over.add(x + c * z * 0.31, y + s * z * 0.31, z, z * 0.8, a, CELLS.muzzle + (Math.floor(x * 7) & 1), TINT, 0.9, r * 0.6 + 0.4, g * 0.6 + 0.4, b * 0.6 + 0.4, 1 - k * k);
  }
  /** Sparks and a brief glow where a shot lands, `k` 0..1 through its life (about 0.35 s); `a` = the way back off the
   *  surface; `seed` fixes the spray. */
  impact(x: number, y: number, a: number, color: string, size: number, k: number, seed: number) {
    const [r, g, b] = srgb(color), f = 1 - k;
    this.over.add(x, y, size * 2.8, size * 2.8, 0, CELLS.glow, TINT, 1, r, g, b, 0.95 * f * f * f);
    if (k < 0.33) this.over.add(x, y, size * (1.3 + 0.9 * k), size * (1.3 + 0.9 * k), seed, CELLS.impact + (seed & 1), TINT, 0.95, r * 0.82 + 0.12, g * 0.82 + 0.12, b * 0.82 + 0.12, 1 - k / 0.33);
    this.over.add(x + Math.cos(a) * size * 0.5 * k, y + Math.sin(a) * size * 0.5 * k, size * (0.7 + 0.9 * k), size * (0.7 + 0.9 * k), seed, CELLS.smoke + Math.min(15, Math.floor(k * 16)), SMOKE, 0, 0.23, 0.23, 0.25, 0.5 * f * Math.min(1, k * 6));
    for (let i = 0; i < 6; i++) {
      const h = Math.sin(seed * 12.9 + i * 78.2) * 43758.5, q = h - Math.floor(h), d = a + (q - 0.5) * 2.7, go = size * (0.5 + 1.7 * ((q * 7.3) % 1)) * (1 - f * f), len = size * 0.85 * f + 2;
      this.over.add(x + Math.cos(d) * go, y + Math.sin(d) * go, len, 4.2, d, CELLS.spark, FIRE, 0.9, 0.7 + 0.6 * f, 0, 0, Math.min(1, f * 1.6));
    }
  }
  /** The short local ripple where a shot meets a dock's protected ring, about 40 wide, `k` 0..1 through its 0.4 s; `a` = the way
   *  out from the dock. Never the whole ring: only the spot that was hit shows. */
  ripple(x: number, y: number, a: number, color: string, k: number) {
    const [r, g, b] = srgb(color), f = 1 - k, c = Math.cos(a), s = Math.sin(a);
    for (let i = 0; i < 2; i++) {
      const q = Math.max(0, k - i * 0.16), w = 24 + 8 * q, h = 46 + 16 * q, back = 5 * q - 5; if (q <= 0 && i) continue;
      this.over.add(x + c * back, y + s * back, w, h, a, CELLS.ripple, TINT, 0.9, r * 0.92 + 0.08, g * 0.92 + 0.08, b * 0.92 + 0.08, (i ? 0.55 : 1) * f * (0.4 + 0.6 * f));
    }
    this.over.add(x, y, 30, 30, 0, CELLS.glow, TINT, 1, r, g, b, 0.6 * f * f * f);
  }
  /** A burning spot: a deep red-orange flame under a thin column of smoke that drifts down and to the right. */
  burn(x: number, y: number, size: number, t: number, seed: number) {
    for (let i = 0; i < 5; i++) {
      const k = (t * 0.42 + i / 5 + seed * 0.37) % 1, z = size * (0.8 + 1.5 * k);
      this.over.add(x + k * size * 1.1 + Math.sin(seed + i * 2.1) * size * 0.14, y - k * size * 0.75 + Math.cos(seed + i * 1.7) * size * 0.14, z, z, seed + i * 1.3 + k * 0.5, CELLS.smoke + Math.min(15, Math.floor(k * 16)), SMOKE, 0, 0.21, 0.205, 0.22, 0.62 * Math.min(1, k * 5) * (1 - k) ** 1.3);
    }
    const f = Math.floor(t * 18 + seed * 5) & 15;
    this.over.add(x, y, size * 1.9, size * 1.9, 0, CELLS.glow, TINT, 1, 1, 0.28, 0.06, 0.26 + 0.05 * Math.sin(t * 23 + seed));
    this.over.add(x, y, size, size, seed, CELLS.flame + f, FIRE, 0.75, 1.0, 0, 0, 0.95);
  }
  /** A ship's soft shadow on something `drop` px below it (light from the upper left), and a darker halo right round it,
   *  so a ship never melts into the steel under it. */
  shipShadow(x: number, y: number, a: number, size: number, drop: number) {
    this.under.add(x, y, size * 1.28, size * 1.28, a, CELLS.scoutShadow, TINT, 0, 0, 0, 0.008, 0.72);
    this.under.add(x + drop, y + drop, size, size, a, CELLS.scoutShadow, TINT, 0, 0, 0, 0.008, 0.6);
  }
}
