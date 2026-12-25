// Nexin Nebula's shots, exhaust, sparks, smoke, fire and soft shadows: two instanced batches of textured quads (one
// under the ships, one over them) drawn from one sheet (tools/nebula/fx.py), so any amount costs two draw calls. The
// arrays are made once; a frame only refills them (tech F5).
import { artUrl } from "../artVersion";
import { NebulaBig } from "./nebulaBig";
import { BufferAttribute, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, RepeatWrapping, ShaderMaterial, TextureLoader, type Texture } from "three";

export const CELLS = { slug: 0, shell: 1, muzzle: 2, impact: 4, spark: 6, glow: 7, jet: 8, scoutShadow: 12, softShadow: 13, scorch: 14, ripple: 15, smoke: 16, blast: 32, flame: 48 } as const;
/** How a quad is coloured: team tint with a white core, fire by heat, smoke by light, a steel shell with a glowing
 *  base, or a team tint that keeps its colour almost to the middle. */
export const TINT = 0, FIRE = 1, SMOKE = 2, SHELL = 3, DEEP = 4;
export const MAX_QUADS = 900;

export class QuadBatch {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  count = 0;
  private a = new Float32Array(MAX_QUADS * 4); private b = new Float32Array(MAX_QUADS * 4); private c = new Float32Array(MAX_QUADS * 4);
  private attrs: InstancedBufferAttribute[];
  constructor(tex: Texture, height: number, order: number, rows = 8) {
    const g = new InstancedBufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]), 3));
    g.setIndex([0, 2, 1, 0, 3, 2]);
    this.attrs = [this.a, this.b, this.c].map((x, i) => { const at = new InstancedBufferAttribute(x, 4); at.setUsage(DynamicDrawUsage); g.setAttribute(["iA", "iB", "iC"][i], at); return at; });
    const m = new ShaderMaterial({ transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      uniforms: { t: { value: tex }, uY: { value: height }, uRows: { value: rows } },
      vertexShader: `attribute vec4 iA, iB, iC; uniform float uY, uRows; varying vec2 vUv; varying vec4 vC; varying vec2 vK;
        void main() {
          float c = cos(iB.x), s = sin(iB.x); vec2 p = position.xz * iA.zw;
          vec2 w = vec2(p.x * c - p.y * s, p.x * s + p.y * c) + iA.xy;
          float cell = iB.y; vUv = (vec2(mod(cell, 8.0), floor(cell / 8.0)) + 0.5 + position.xz * 0.484) / vec2(8.0, uRows);
          vC = iC; vK = iB.zw; gl_Position = projectionMatrix * viewMatrix * vec4(w.x, uY, w.y, 1.0);
        }`,
      fragmentShader: `uniform sampler2D t; varying vec2 vUv; varying vec4 vC; varying vec2 vK;
        void main() {
          vec4 s = texture2D(t, vUv); float a = s.g * vC.a; vec3 col; float h = s.r;
          if (vK.x < 0.5) col = mix(vC.rgb, vec3(1.0), h * 0.92);
          else if (vK.x < 1.5) { h *= vC.r; col = vec3(1.0, 0.18, 0.03) * smoothstep(0.02, 0.4, h) + vec3(0.25, 0.36, 0.05) * smoothstep(0.25, 0.75, h) + vec3(0.15, 0.36, 0.62) * smoothstep(0.7, 1.0, h) + vec3(0.035, 0.03, 0.035); }
          else if (vK.x < 2.5) col = vC.rgb * (0.25 + 0.95 * h);
          else if (vK.x > 3.5) col = mix(vC.rgb, vec3(1.0), h * h * h * 0.55);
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

type Rgb = readonly [number, number, number];
const known = new Map<string, Rgb>(), EMBER: Rgb = [1, 0.6, 0.3];
/** A colour's parts, worked out once: every shot asks for its team's, every frame. */
export function srgb(hex: string): Rgb {
  let c = known.get(hex);
  if (!c) { const n = parseInt(hex.slice(1), 16); known.set(hex, c = [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]); }
  return c;
}

export class NebulaFx {
  readonly under: QuadBatch; readonly over: QuadBatch;
  /** The big hulls' shells, blasts and shadows. */
  readonly big: NebulaBig;
  constructor(tex: Texture, big: Texture = tex) { this.under = new QuadBatch(tex, 40, 5); this.over = new QuadBatch(tex, 80, 10); this.top = this.over; this.big = new NebulaBig(big, this); }
  /** Everything to put into the scene. */
  get meshes() { return [this.under.mesh, this.over.mesh, ...this.big.meshes]; }
  /** Quads drawn this frame, in all batches. */
  get quads() { return this.under.count + this.over.count + this.big.under.count + this.big.over.count + this.big.fronts.count + this.big.energy.count; }
  private top: QuadBatch;
  /** Set while drawing what lies under the ships: the station's own fires and blasts hurt nobody and must hide nobody. */
  set below(on: boolean) { this.top = on ? this.under : this.over; }
  static async load() {
    const [a, b] = await Promise.all(["fx", "fx_big"].map((n) => new TextureLoader().loadAsync(artUrl(`/art-textures/nebula/${n}.webp`))));
    for (const t of [a, b]) t.flipY = false; b.wrapS = RepeatWrapping; return new NebulaFx(a, b);
  }
  /** How much of the smoke is hidden this frame, 0 none .. 1 all: a great flash outshines what was smoking before it. */
  clear = 0;
  begin() { this.under.begin(); this.over.begin(); this.big.begin(); this.clear = 0; }
  end() { this.under.end(); this.over.end(); this.big.end(); }

  /** Exhaust from a nozzle at (x, y) blowing towards `a`; `power` 0..1; `t` in seconds; `heat` above 1 = a brighter core. */
  jet(x: number, y: number, a: number, len: number, wide: number, power: number, t: number, heat = 1) {
    if (power <= 0.02) return;
    const f = CELLS.jet + (Math.floor(t * 24 + x * 0.1) & 3), l = len * (0.55 + 0.45 * power) * (0.94 + 0.06 * Math.sin(t * 61 + x)), c = Math.cos(a), s = Math.sin(a);
    this.under.add(x + c * l * 0.47, y + s * l * 0.47, l, wide, a, f, TINT, Math.min(1, 0.85 * heat), 0.56 + 0.9 * (heat - 1), 0.78 + 0.5 * (heat - 1), 1.0, 0.95 * power * heat);
    this.under.add(x + c * wide * 0.2, y + s * wide * 0.2, wide * 2.1, wide * 2.1, 0, CELLS.glow, TINT, 1, 0.35, 0.55, 0.9, 0.35 * power * heat);
  }
  /** Light and thin smoke thrown back by an engine starting hard, `k` 0..1. */
  backwash(x: number, y: number, a: number, size: number, k: number) {
    const f = 1 - k, c = Math.cos(a), s = Math.sin(a), d = size * 0.45 * k;
    this.under.add(x, y, size, size, 0, CELLS.glow, TINT, 1, 0.45, 0.68, 1, 0.75 * f * f);
    for (let i = -1; i <= 1; i += 2) this.under.add(x + c * d - s * i * (5 + d * 0.5), y + s * d + c * i * (5 + d * 0.5), size * (0.22 + 0.4 * k), size * (0.22 + 0.4 * k), i + k, CELLS.smoke + Math.min(15, Math.floor(k * 16)), SMOKE, 0, 0.42, 0.46, 0.55, 0.42 * f * Math.min(1, k * 8));
  }
  /** A light projectile: a slim slug, hot at the head (hit radius 3, at x, y), cooling into a thin tail. */
  slug(x: number, y: number, a: number, color: string) {
    const [r, g, b] = srgb(color), c = Math.cos(a), s = Math.sin(a);
    this.top.add(x, y, 20, 20, 0, CELLS.glow, TINT, 1, r, g, b, 0.30);
    this.top.add(x - c * 11, y - s * 11, 34, 11, a, CELLS.slug, TINT, 0.6, r, g, b, 1);
  }
  /** A needle in flight: hair-thin, 22 long, its point (hit radius 3) at x, y, white-hot in a small glow of its team, so it is seen as well as a slug. Two quads. */
  needle(x: number, y: number, a: number, color: string) {
    const [r, g, b] = srgb(color), c = Math.cos(a), s = Math.sin(a);
    this.top.add(x - c * 2, y - s * 2, 21, 11, a, CELLS.glow, TINT, 1, r, g, b, 0.75);
    this.top.add(x - c * 11, y - s * 11, 34, 7.5, a, CELLS.slug, TINT, 0.8, r, g, b, 1);
  }
  /** Needles stuck in a ship, `k` 0..1 through their 0.4 s: steel standing out of the hull at (x, y) towards `a`, glowing
   *  where it went in, fading. `streak` = hits in a row on this ship: more of them stand there as it grows. */
  stuck(x: number, y: number, a: number, color: string, k: number, streak: number, seed: number) {
    if (k >= 1) return;
    const [r, g, b] = srgb(color), f = 1 - k, n = Math.min(5, 1 + Math.floor(streak / 2));
    this.top.add(x, y, 13 + n * 1.5, 13 + n * 1.5, 0, CELLS.glow, TINT, 1, r, g, b, 0.75 * f);
    if (k < 0.3) this.top.add(x, y, 10, 10, seed, CELLS.impact + (seed & 1), TINT, 0.9, r * 0.6 + 0.4, g * 0.6 + 0.4, b * 0.6 + 0.4, 1 - k / 0.3);
    for (let i = 0; i < n; i++) {
      const h = Math.sin(seed * 12.9 + i * 78.2) * 43758.5, q = h - Math.floor(h), d = a + (q - 0.5) * 0.7, off = (i - (n - 1) / 2) * 3.1, px = x - Math.sin(a) * off, py = y + Math.cos(a) * off;
      this.top.add(px + Math.cos(d) * 5, py + Math.sin(d) * 5, 13, 3.6, d + Math.PI, CELLS.slug, TINT, 0.35, r * 0.5 + 0.5, g * 0.5 + 0.5, b * 0.5 + 0.5, Math.min(1, f * 1.7));
    }
  }
  /** The repair bot's torch: a white-hot point that stutters, and warm sparks dropping off it. */
  weld(x: number, y: number, t: number, seed: number) {
    const n = Math.floor(t * 22), h = Math.sin(n * 12.9 + seed * 78.2) * 43758.5, q = h - Math.floor(h); if (q < 0.12) return;
    this.top.add(x, y, 13 + 6 * q, 13 + 6 * q, 0, CELLS.glow, TINT, 1, 1, 0.66, 0.34, 0.55 + 0.4 * q); this.top.add(x, y, 5 + 3 * q, 5 + 3 * q, q * 6, CELLS.impact + (n & 1), TINT, 1, 1, 0.95, 0.85, 1);
    for (let i = 0; i < 2; i++) { const k = (t * 3.1 + i * 0.5 + seed * 0.3) % 1, d = Math.floor(t * 3.1 + i * 0.5 + seed * 0.3) * 2.4 + i, go = 2 + 9 * k; this.top.add(x + Math.cos(d) * go, y + Math.sin(d) * go, 5.5 * (1 - k) + 1.5, 2.6, d, CELLS.spark, FIRE, 0.9, 1.25 - 0.5 * k, 0, 0, Math.min(1, 1.6 * (1 - k))); }
  }
  /** An arm gun's shot: a heavy steel shell (hit radius 4, at x, y) with a glowing base and a short flame behind it. */
  shell(x: number, y: number, a: number, color: string) {
    const [r, g, b] = srgb(color), c = Math.cos(a), s = Math.sin(a);
    this.top.add(x - c * 6, y - s * 6, 25, 25, 0, CELLS.glow, TINT, 1, r, g, b, 0.42);
    this.top.add(x - c * 4, y - s * 4, 28, 21, a, CELLS.shell, SHELL, 0, r, g, b, 1);
  }
  /** The flash at a muzzle, `k` 0..1 through its 0.06 s. */
  muzzle(x: number, y: number, a: number, color: string, size: number, k: number) {
    const [r, g, b] = srgb(color), c = Math.cos(a), s = Math.sin(a), z = size * (0.8 + 0.5 * k);
    this.top.add(x + c * z * 0.31, y + s * z * 0.31, z, z * 0.8, a, CELLS.muzzle + (Math.floor(x * 7) & 1), TINT, 0.9, r * 0.6 + 0.4, g * 0.6 + 0.4, b * 0.6 + 0.4, 1 - k * k);
  }
  /** Sparks and a brief glow where a shot lands, `k` 0..1 through its life (about 0.35 s); `a` = the way back off the
   *  surface; `seed` fixes the spray. */
  impact(x: number, y: number, a: number, color: string, size: number, k: number, seed: number) {
    const [r, g, b] = srgb(color), f = 1 - k;
    this.top.add(x, y, size * 2.8, size * 2.8, 0, CELLS.glow, DEEP, 1, r, g, b, 0.95 * f * f * f);
    if (k < 0.33) this.top.add(x, y, size * (1.3 + 0.9 * k), size * (1.3 + 0.9 * k), seed, CELLS.impact + (seed & 1), DEEP, 0.95, r * 0.95 + 0.05, g * 0.95 + 0.05, b * 0.95 + 0.05, 1 - k / 0.33);
    this.top.add(x + Math.cos(a) * size * 0.5 * k, y + Math.sin(a) * size * 0.5 * k, size * (0.7 + 0.9 * k), size * (0.7 + 0.9 * k), seed, CELLS.smoke + Math.min(15, Math.floor(k * 16)), SMOKE, 0, 0.23, 0.23, 0.25, (1 - this.clear) * 0.5 * f * Math.min(1, k * 6));
    for (let i = 0; i < 6; i++) {
      const h = Math.sin(seed * 12.9 + i * 78.2) * 43758.5, q = h - Math.floor(h), d = a + (q - 0.5) * 2.7, go = size * (0.5 + 1.7 * ((q * 7.3) % 1)) * (1 - f * f), len = size * 0.85 * f + 2;
      this.top.add(x + Math.cos(d) * go, y + Math.sin(d) * go, len, 4.2, d, CELLS.spark, FIRE, 0.9, 0.7 + 0.6 * f, 0, 0, Math.min(1, f * 1.6));
    }
  }
  /** The short local ripple where a shot meets a dock's protected ring, about 40 wide, `k` 0..1 through its 0.4 s; `a` = the way
   *  out from the dock. Never the whole ring: only the spot that was hit shows. */
  ripple(x: number, y: number, a: number, color: string, k: number) {
    const [r, g, b] = srgb(color), f = 1 - k, c = Math.cos(a), s = Math.sin(a);
    for (let i = 0; i < 2; i++) {
      const q = Math.max(0, k - i * 0.16), w = 24 + 8 * q, h = 46 + 16 * q, back = 5 * q - 5; if (q <= 0 && i) continue;
      this.top.add(x + c * back, y + s * back, w, h, a, CELLS.ripple, TINT, 0.9, r * 0.92 + 0.08, g * 0.92 + 0.08, b * 0.92 + 0.08, (i ? 0.55 : 1) * f * (0.4 + 0.6 * f));
    }
    this.top.add(x, y, 30, 30, 0, CELLS.glow, TINT, 1, r, g, b, 0.6 * f * f * f);
  }
  /** A fireball about `size` wide at its biggest, `k` 0..1 through its life: a white flash, then burning clouds that thin
   *  out into smoke. It has no edge and no ring: rings mean damage. */
  blast(x: number, y: number, size: number, k: number, seed: number) {
    if (k < 0 || k >= 1) return;
    const f = 1 - k, rnd = (i: number) => { const h = Math.sin(seed * 9.17 + i * 41.3) * 24634.63; return h - Math.floor(h); };
    if (k > 0.32) for (let i = 0; i < 4; i++) { // smoke once the fire reddens, drawn first so the fire burns through it and leaves it behind
      const a = rnd(i + 9) * 6.28, z = size * (0.55 + 0.75 * k), d = size * (0.10 + 0.30 * k);
      this.top.add(x + Math.cos(a) * d + k * size * 0.14, y + Math.sin(a) * d - k * size * 0.10, z, z, a + k * 0.6, CELLS.smoke + Math.min(15, Math.floor(k * 16)), SMOKE, 0, 0.27, 0.255, 0.26, 0.60 * f ** 1.2 * Math.min(1, (k - 0.32) * 4));
    }
    if (k < 0.75) for (let i = 0; i < 4; i++) {
      const q = Math.min(1, Math.max(0, (k / 0.75 - i * 0.05) / (1 - i * 0.05))), a = rnd(i) * 6.28, d = size * (i ? 0.24 : 0) * (0.5 + q), z = size * (0.55 + 0.5 * Math.sqrt(q)) * (i ? 0.60 + 0.2 * rnd(i + 3) : 1);
      this.top.add(x + Math.cos(a) * d, y + Math.sin(a) * d, z, z, rnd(i + 5) * 6.28, CELLS.blast + 1 + Math.min(12, Math.floor(q * 13)), FIRE, 0.25, 1.05 - 0.55 * q, 0, 0, Math.min(1, (1 - q) * 1.9));
    }
    if (k < 0.8) { const w = 1 - k / 0.8; this.top.add(x, y, size * 1.9, size * 1.9, 0, CELLS.glow, TINT, 1, 1, 0.34, 0.08, 0.42 * w); }
    if (k < 0.25) { const w = 1 - k / 0.25; this.top.add(x, y, size * 2.0, size * 2.0, 0, CELLS.glow, TINT, 1, 1, 0.80, 0.55, 0.95 * w * w); this.top.add(x, y, size * 1.15, size * 1.15, seed, CELLS.impact, TINT, 1, 1, 0.92, 0.8, w); }
  }
  /** The flash of something big going: white, then a breath of its colour, `k` 0..1. Soft to its edge, never a ring. */
  flash(x: number, y: number, size: number, k: number, color: string) {
    if (k < 0 || k >= 1) return;
    const [r, g, b] = srgb(color), f = 1 - k;
    this.top.add(x, y, size, size, 0, CELLS.glow, TINT, 1, r, g, b, f * f); this.top.add(x, y, size * 0.62, size * 0.62, 0, CELLS.glow, TINT, 1, 1, 1, 1, f * f * f);
  }
  /** Bits thrown out to at most `reach`, `k` 0..1: glowing metal, or in a colour (glass from a broken orb). */
  shards(x: number, y: number, reach: number, k: number, seed: number, color: string | null, many = 10) {
    if (k < 0 || k >= 1) return;
    const f = 1 - k, [r, g, b] = color ? srgb(color) : EMBER;
    for (let i = 0; i < many; i++) {
      const h = Math.sin(seed * 12.9 + i * 78.2) * 43758.5, q = h - Math.floor(h), d = (i + q) / many * Math.PI * 2, go = reach * (0.45 + 0.55 * ((q * 7.3) % 1)) * (1 - f * f), len = reach * 0.20 * f + 7, wide = color ? 24 : 17;
      if (color) this.top.add(x + Math.cos(d) * go, y + Math.sin(d) * go, len + 4, wide, d, CELLS.spark, TINT, 0.7, r, g, b, Math.min(1, f * 1.5));
      else this.top.add(x + Math.cos(d) * go, y + Math.sin(d) * go, len, wide, d, CELLS.spark, FIRE, 0.9, 0.7 + 0.6 * f, 0, 0, Math.min(1, f * 1.5));
    }
  }
  /** One cloud of dark smoke that swells and thins out, `k` 0..1. */
  puff(x: number, y: number, size: number, k: number, seed: number) {
    if (k <= 0 || k >= 1) return;
    for (let i = 0; i < 2; i++) {
      const z = size * (0.7 + (0.9 + 0.3 * i) * k), a = seed * 2.4 + i * 2.6;
      this.top.add(x + Math.cos(a) * size * 0.16 + k * size * 0.3, y + Math.sin(a) * size * 0.16 - k * size * 0.2, z, z, a + k * 0.7, CELLS.smoke + Math.min(15, Math.floor(k * 16)), SMOKE, 0, 0.27, 0.26, 0.275, 0.62 * Math.min(1, k * 5) * (1 - k) ** 1.2);
    }
  }
  /** Smoke with a dull glow under it: a stump, or the burnt-out hollow. */
  smoulder(x: number, y: number, size: number, t: number, seed: number, strength = 1) {
    for (let i = 0; i < 4; i++) {
      const k = (t * 0.30 + i / 4 + seed * 0.37) % 1, z = size * (0.7 + 1.7 * k);
      this.top.add(x + k * size * 1.2 + Math.sin(seed + i * 2.1) * size * 0.12, y - k * size * 0.8 + Math.cos(seed + i * 1.7) * size * 0.12, z, z, seed + i * 1.3 + k * 0.4, CELLS.smoke + Math.min(15, Math.floor(k * 16)), SMOKE, 0, 0.27, 0.26, 0.275, (1 - this.clear) * 0.60 * strength * Math.min(1, k * 4) * (1 - k) ** 1.2);
    }
    this.top.add(x, y, size * 1.5, size * 1.5, 0, CELLS.glow, TINT, 1, 0.9, 0.16, 0.03, 0.30 * strength * (0.8 + 0.2 * Math.sin(t * 7 + seed)));
  }
  /** A burning spot: a deep red-orange flame under a thin column of smoke that drifts down and to the right. */
  burn(x: number, y: number, size: number, t: number, seed: number) {
    for (let i = 0; i < 5; i++) {
      const k = (t * 0.42 + i / 5 + seed * 0.37) % 1, z = size * (0.8 + 1.5 * k);
      this.top.add(x + k * size * 1.1 + Math.sin(seed + i * 2.1) * size * 0.14, y - k * size * 0.75 + Math.cos(seed + i * 1.7) * size * 0.14, z, z, seed + i * 1.3 + k * 0.5, CELLS.smoke + Math.min(15, Math.floor(k * 16)), SMOKE, 0, 0.21, 0.205, 0.22, (1 - this.clear) * 0.62 * Math.min(1, k * 5) * (1 - k) ** 1.3);
    }
    const f = Math.floor(t * 18 + seed * 5) & 15;
    this.top.add(x, y, size * 1.9, size * 1.9, 0, CELLS.glow, TINT, 1, 1, 0.28, 0.06, 0.26 + 0.05 * Math.sin(t * 23 + seed));
    this.top.add(x, y, size, size, seed, CELLS.flame + f, FIRE, 0.75, 1.0, 0, 0, 0.95);
  }
  /** A ship's soft shadow on something `drop` px below it (light from the upper left), and a darker halo right round it,
   *  so a ship never melts into the steel under it. */
  shipShadow(x: number, y: number, a: number, size: number, drop: number, strength = 1) {
    this.under.add(x, y, size * 1.28, size * 1.28, a, CELLS.scoutShadow, TINT, 0, 0, 0, 0.008, 0.72 * strength);
    this.under.add(x + drop, y + drop, size, size, a, CELLS.scoutShadow, TINT, 0, 0, 0, 0.008, 0.6 * strength);
  }
}
