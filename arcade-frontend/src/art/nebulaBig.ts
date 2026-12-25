// Nexin Nebula's heavy effects: the big hulls' shadows, the shells of the Dreadnought's two guns, thrown plates, and blasts
// whose bright front is the rule made visible (docs/art/nexin-nebula.md, Release 3 brief, F). They come from a second sheet
// (tools/nebula/fxbig.py); all of it costs three draw calls however much there is.
import { BufferAttribute, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, type Texture } from "three";
import { CELLS, DEEP, FIRE, QuadBatch, SHELL, SMOKE, srgb, TINT, type NebulaFx } from "./nebulaFx";

export const BIG_CELLS = { siege: 16, shock: 20, shadow: 24, plate: 29 } as const;
export type BigHull = "dreadnought" | "frigate" | "gunship" | "fighter" | "interceptor";
/** Which shadow is whose, in the sheet's order; every shadow's cell is 120 px of world across. */
const SHADOWS: readonly BigHull[] = ["dreadnought", "frigate", "gunship", "fighter", "interceptor"], SHADOW_W = 120 * 1.033;
/** The front stands at the true radius after this long (s) and stays there; its light is gone at BLAST_GONE, its smoke at BLAST_S. */
export const BLAST_FRONT = 0.12, BLAST_GONE = 0.45, BLAST_S = 0.95;
/** How far the front has come, 0..1 of the radius, `age` seconds after the burst. */
export const blastFront = (age: number) => { const k = Math.min(1, Math.max(0, age / BLAST_FRONT)); return 1 - (1 - k) * (1 - k); };
const MAX_BLASTS = 48;
/** What burst: heavy fire, or a wall of glowing gas with a second push behind it. */
export type BlastKind = "siege" | "shock";

/** The fronts of all blasts: one square each, drawn in the shader so that the edge is exact at every size. */
class Fronts {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>; count = 0;
  private a = new Float32Array(MAX_BLASTS * 4); private b = new Float32Array(MAX_BLASTS * 2); private at: InstancedBufferAttribute[];
  constructor(tex: Texture) {
    const g = new InstancedBufferGeometry(); g.setAttribute("position", new BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]), 3)); g.setIndex([0, 2, 1, 0, 3, 2]);
    this.at = [new InstancedBufferAttribute(this.a, 4), new InstancedBufferAttribute(this.b, 2)]; this.at.forEach((x, i) => { x.setUsage(DynamicDrawUsage); g.setAttribute(i ? "iB" : "iA", x); });
    const m = new ShaderMaterial({ transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, uniforms: { t: { value: tex } },
      vertexShader: `attribute vec4 iA; attribute vec2 iB; varying vec2 vP; varying vec4 vA;
        void main() { vP = position.xz * (iA.z + 3.0); vA = vec4(iA.zw, iB); gl_Position = projectionMatrix * viewMatrix * vec4(iA.x + vP.x, 41.0, iA.y + vP.y, 1.0); }`,
      fragmentShader: `uniform sampler2D t; varying vec2 vP; varying vec4 vA;
        vec3 strip(float u, float v, float row) { return textureLod(t, vec2(u, (mix(0.02, 0.98, abs(fract(v * 0.5) * 2.0 - 1.0)) + row) * 0.125), 0.0).rgb; }
        void main() {
          float R = vA.x, age = vA.y, seed = vA.z, gas = vA.w, d = length(vP), u = atan(vP.y, vP.x) / 6.2831853 + seed;
          float k = min(1.0, age / ${BLAST_FRONT.toFixed(2)}), go = 1.0 - (1.0 - k) * (1.0 - k);
          float fall = strip(u, 0.5, gas).b, front = R * go * (1.0 - 0.052 * fall), inside = front - d;                 // the torn edge: it falls short here and there, and never stands outside
          if (inside < -1.5) discard;
          vec3 n = strip(u, inside / 34.0 - age * 1.7 + 0.3, gas), wide = strip(u * 1.0 + 0.37, 0.4 + age * 0.4, gas);
          float life = 1.0 - smoothstep(0.17, ${BLAST_GONE.toFixed(2)}, age), thick = mix(5.0, 9.0, clamp(n.g * 0.6 + wide.r * 0.5, 0.0, 1.0));
          float again = gas * exp(-pow((age - 0.27) / 0.05, 2.0));                                                    // the second push reaches the wall and lights it up once more
          float wall = smoothstep(-0.9, 0.7, inside) * (1.0 - smoothstep(thick * 0.35, thick, inside));
          float lit = wall * (0.52 + 0.62 * n.r) * mix(0.62, 1.12, smoothstep(0.2, 0.65, wide.g)) * (life + 0.45 * again * life);
          float tongue = smoothstep(0.38, 0.85, n.g) * smoothstep(-0.5, 2.0, inside) * (1.0 - smoothstep(4.0, 16.0 + 26.0 * wide.r, inside)) * life; // what it drags behind it
          float veil = 0.0;
          if (gas > 0.5) {                                                                                             // a broad swell of gas running out behind the front
            float a2 = clamp((age - 0.09) / 0.17, 0.0, 1.0), at = R * (0.18 + 0.76 * (1.0 - (1.0 - a2) * (1.0 - a2))), off = d - at + 16.0 * (wide.g - 0.5) + 10.0 * (n.g - 0.5);
            veil = exp(-pow(off / (off > 0.0 ? 9.0 : 30.0), 2.0)) * smoothstep(0.0, 0.12, a2) * (1.0 - smoothstep(0.24, 0.40, age)) * (0.45 + 0.75 * n.g) * smoothstep(-0.5, 1.5, inside);
          }
          float heat = clamp(lit * 1.25, 0.0, 1.25); vec3 col;
          vec3 fire = vec3(1.0, 0.20, 0.03) * smoothstep(0.02, 0.35, heat) + vec3(0.25, 0.42, 0.08) * smoothstep(0.25, 0.65, heat) + vec3(0.10, 0.33, 0.55) * smoothstep(0.62, 1.05, heat);
          vec3 glow = vec3(0.92, 0.42, 0.34) * smoothstep(0.02, 0.3, heat) + vec3(0.20, 0.42, 0.42) * smoothstep(0.22, 0.6, heat) + vec3(0.05, 0.16, 0.22) * smoothstep(0.55, 0.95, heat);
          float a = clamp(lit * 1.5, 0.0, 1.0), back = min(0.33, tongue * 0.30 + veil * 0.32);
          vec3 trail = mix(vec3(0.95, 0.26, 0.05), vec3(0.98, 0.62, 0.52), gas) * (0.75 + 0.4 * n.r);
          col = mix(fire, glow, gas) * a + trail * back * (1.0 - a); a = a + back * (1.0 - a);
          gl_FragColor = vec4(col, a * 0.45);
        }` });
    this.mesh = new Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5.5; g.instanceCount = 0;
  }
  add(x: number, y: number, r: number, age: number, seed: number, gas: number) {
    if (this.count >= MAX_BLASTS) return;
    const i = this.count++; this.a.set([x, y, r, age], i * 4); this.b.set([seed * 0.381966 % 1, gas], i * 2);
  }
  end() { this.mesh.geometry.instanceCount = this.count; for (const x of this.at) { x.clearUpdateRanges(); x.addUpdateRange(0, this.count * x.itemSize); x.needsUpdate = true; } }
}

const rnd = (seed: number, i: number) => { const h = Math.sin(seed * 9.17 + i * 41.3) * 24634.63; return h - Math.floor(h); };
export class NebulaBig {
  /** Shadows and thrown plates (under the ships), shells (over them), and the blasts' fronts. */
  readonly under: QuadBatch; readonly over: QuadBatch; readonly fronts: Fronts;
  constructor(tex: Texture, private fx: NebulaFx) { this.under = new QuadBatch(tex, 40.5, 5.2, 4); this.over = new QuadBatch(tex, 81, 11, 4); this.fronts = new Fronts(tex); }
  get meshes() { return [this.under.mesh, this.over.mesh, this.fronts.mesh]; }
  begin() { this.under.begin(); this.over.begin(); this.fronts.count = 0; }
  end() { this.under.end(); this.over.end(); this.fronts.end(); }

  /** A big hull's shadow on the steel `drop` px below it, and the dark halo right round it (as NebulaFx.shipShadow). */
  shadow(hull: BigHull, x: number, y: number, a: number, drop: number, strength = 1) {
    const cell = BIG_CELLS.shadow + SHADOWS.indexOf(hull);
    this.under.add(x, y, SHADOW_W * 1.12, SHADOW_W * 1.12, a, cell, TINT, 0, 0, 0, 0.008, 0.72 * strength); this.under.add(x + drop, y + drop, SHADOW_W, SHADOW_W, a, cell, TINT, 0, 0, 0, 0.008, 0.62 * strength);
  }
  /** A heavy shell in flight (hit radius 12, its middle at x, y): dark steel, slowly rolling, on a white-hot base with a
   *  burning tail in its team's colour. The Shockwave shell has a wide band of light round its waist. Four quads. */
  shell(kind: BlastKind, x: number, y: number, a: number, color: string, t: number) {
    const [r, g, b] = srgb(color), c = Math.cos(a), s = Math.sin(a), z = 58, f = Math.floor(t * 9 + x * 0.01) & 3, w = 1 + 0.08 * Math.sin(t * 47 + y), fx = this.fx.over;
    fx.add(x - c * 9, y - s * 9, 62, 62, 0, CELLS.glow, DEEP, 1, r, g, b, 0.62);
    fx.add(x - c * 34, y - s * 34, 66 * w, 26, a, CELLS.slug, TINT, 0.7, r, g, b, 1);                 // the tail: white at the base, its team's colour behind
    if (kind === "shock") fx.add(x + c * 1, y + s * 1, 30, 46, a, CELLS.glow, DEEP, 1, r, g, b, 0.8); // the waist lights the dark round it
    this.over.add(x + c * 1.5, y + s * 1.5, z, z, a, BIG_CELLS[kind] + f, SHELL, 0, r, g, b, 1);
  }
  /** The big guns' muzzle, `k` 0..1 through its 0.34 s: a flash with two side jets, then smoke thrown forward that rolls and thins. */
  muzzle(x: number, y: number, a: number, color: string, k: number, seed: number) {
    if (k < 0 || k >= 1) return;
    const [r, g, b] = srgb(color), c = Math.cos(a), s = Math.sin(a), fx = this.fx.over;
    for (let i = 0; i < 4; i++) {
      const q = rnd(seed, i), d = 8 + (16 + 20 * q) * Math.sqrt(k), v = (q - 0.5) * 26 * Math.sqrt(k) + (i & 1 ? 5 : -5), z = 15 + 24 * Math.sqrt(k);
      fx.add(x + c * d - s * v, y + s * d + c * v, z, z, q * 6 + k, CELLS.smoke + Math.min(15, Math.floor(3 + k * 12)), SMOKE, 0, 0.36, 0.34, 0.34, 0.55 * (1 - k) ** 1.3 * Math.min(1, k * 9));
    }
    const f = 1 - k / 0.4; if (f <= 0) return;
    fx.add(x + c * 10, y + s * 10, 74, 74, 0, CELLS.glow, TINT, 1, 0.5 + r * 0.5, 0.35 + g * 0.5, 0.2 + b * 0.5, 0.85 * f * f);
    fx.add(x + c * 17, y + s * 17, 56, 44, a, CELLS.muzzle + (seed & 1), FIRE, 0.7, 1.25 * f + 0.2, 0, 0, Math.min(1, f * 1.6));
    fx.add(x + c * 11, y + s * 11, 34, 22, a, CELLS.muzzle + 1 - (seed & 1), TINT, 1, 1, 0.9, 0.75, f);
    for (const i of [-1, 1]) fx.add(x - s * i * 9 - c, y + c * i * 9 - s, 26, 17, a + i * 1.35, CELLS.muzzle, FIRE, 0.8, 1.1 * f + 0.2, 0, 0, Math.min(1, f * 1.4));
  }
  /** A shell bursts at (x, y): `r` = the true radius from the server, `age` in seconds. Everything bright stays inside it. */
  burst(kind: BlastKind, x: number, y: number, r: number, age: number, seed: number) {
    if (age < 0 || age >= BLAST_S) return;
    const fx = this.fx.under, go = blastFront(age), life = Math.max(0, 1 - age / BLAST_GONE), k = age / BLAST_S, shock = kind === "shock";
    const thin = age < 0.10 ? 1 - 0.62 * (age / 0.10) : 0.38 * (life / (1 - 0.10 / BLAST_GONE));       // after 0.1 s you see through it
    // smoke that stays behind, inside 60%
    if (age > 0.10) for (let i = 0; i < 5; i++) {
      const a = rnd(seed, i + 20) * 6.28 + i * 1.26, d = r * (i ? 0.17 + 0.09 * k : 0), z = r * (0.50 + 0.22 * k);
      fx.add(x + Math.cos(a) * d, y + Math.sin(a) * d, z, z, a + k * 0.5, CELLS.smoke + Math.min(15, Math.floor(2 + k * 13)), SMOKE, 0, 0.17, 0.155, 0.16, (shock ? 0.20 : 0.30) * Math.min(1, (age - 0.10) * 12) * (1 - k) ** 0.9);
    }
    if (life > 0) {
      const n = shock ? 5 : 8, q = Math.min(1, age / 0.34);                                              // fire: all round a dark middle, or a ball in the middle
      for (let i = 0; i < n; i++) {
        const a = i / n * 6.28 + rnd(seed, i) * 0.7, d = r * go * (shock ? (i ? 0.17 : 0) : 0.44 + 0.10 * rnd(seed, i + 40)), z = r * go * (shock ? 0.56 : 0.60 + 0.12 * rnd(seed, i + 60));
        fx.add(x + Math.cos(a) * d, y + Math.sin(a) * d, z, z, rnd(seed, i + 80) * 6.28, CELLS.blast + 1 + Math.min(12, Math.floor(q * 11)), FIRE, 0.35, (shock ? 1.2 : 1.12) - 0.42 * q, 0, 0, thin * (shock ? 0.55 : 0.72));
      }
      if (age < 0.12) { const w = 1 - age / 0.12; fx.add(x, y, r * 1.5 * (0.5 + go * 0.5), r * 1.5 * (0.5 + go * 0.5), 0, CELLS.glow, TINT, 1, 1, 0.82, 0.6, 0.95 * w); fx.add(x, y, r * 0.8, r * 0.8, seed, CELLS.impact, TINT, 1, 1, 0.94, 0.85, w); }
      this.fronts.add(x, y, r, age, seed, shock ? 1 : 0);
    }
    if (!shock) for (let i = 0; i < 8; i++) {                                                            // chunks of plate, turning over as they fly
      const a = i / 8 * 6.28 + rnd(seed, i + 100) * 0.8, e = age / 0.62, out = r * (0.20 + (0.42 + 0.22 * rnd(seed, i + 110)) * (1 - Math.exp(-5.5 * age))), z = 7 + 8 * rnd(seed, i + 120), turn = Math.cos(age * (9 + 12 * rnd(seed, i + 130)) + i);
      if (e >= 1) continue;
      const px = x + Math.cos(a) * out, py = y + Math.sin(a) * out, hot = Math.max(0, 1 - age / 0.4);
      if (hot > 0.05) fx.add(px - Math.cos(a) * 7, py - Math.sin(a) * 7, 20 * hot + 6, 5, a, CELLS.spark, FIRE, 0.9, 0.7 + 0.6 * hot, 0, 0, hot);
      this.under.add(px, py, z, z * (0.25 + 0.75 * Math.abs(turn)), a + age * 6 * (rnd(seed, i + 140) - 0.5), BIG_CELLS.plate + i % 3, SHELL, 0, 1, 0.5, 0.2, Math.min(1, (1 - e) * 3));
    } else for (let i = 0; i < 16; i++) {                                                                // loose debris carried out by the second push
      const a = i / 16 * 6.28 + rnd(seed, i + 100) * 0.38, e = Math.min(1, Math.max(0, (age - 0.06) / 0.40)); if (e <= 0 || e >= 1) continue;
      const out = r * (0.22 + 0.62 * (1 - (1 - e) ** 2.2) * (0.72 + 0.28 * rnd(seed, i + 110))), len = 12 + 26 * (1 - e) * rnd(seed, i + 120);
      fx.add(x + Math.cos(a) * out, y + Math.sin(a) * out, len, 4 + 3 * rnd(seed, i + 130), a, CELLS.spark, i % 3 ? SMOKE : FIRE, 0.3, i % 3 ? 0.85 : 1.1, i % 3 ? 0.74 : 0, i % 3 ? 0.68 : 0, 0.75 * (1 - e) ** 0.7);
    }
  }
  /** What the wave does to a ship it catches: its exhaust and the dust on it stream away from the burst; `k` 0..1, `a` = away from it. */
  blown(x: number, y: number, a: number, size: number, k: number, seed: number) {
    if (k <= 0 || k >= 1) return;
    const fx = this.fx.under, f = 1 - k;
    for (let i = 0; i < 6; i++) {
      const q = rnd(seed, i), v = (i - 2.5) / 2.5 * size * 0.8, d = size * 0.5 + (30 + 34 * q) * (1 - f * f), c = Math.cos(a), s = Math.sin(a), len = (16 + 26 * q) * (0.4 + f);
      fx.add(x + c * d - s * v, y + s * d + c * v, len, 5 + 4 * q, a, CELLS.spark, i & 1 ? SMOKE : TINT, 0.5, i & 1 ? 0.8 : 0.5, i & 1 ? 0.75 : 0.7, i & 1 ? 0.72 : 1, 0.8 * f * Math.min(1, k * 8));
    }
  }
}
