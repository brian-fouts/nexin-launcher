// Nexin Nebula's heavy effects: the big hulls' shadows, the shells of the Dreadnought's two guns, thrown plates, and blasts
// whose bright front is the rule made visible (docs/art/nexin-nebula.md, Release 3 brief, F). They come from a second sheet
// (tools/nebula/fxbig.py); all of it costs three draw calls however much there is.
import { BufferAttribute, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, MaxEquation, Mesh, OneFactor, ShaderMaterial, type Texture } from "three";
import { CELLS, DEEP, FIRE, QuadBatch, SHELL, SMOKE, srgb, TINT, type NebulaFx } from "./nebulaFx";

export const BIG_CELLS = { siege: 16, shock: 20, shadow: 24, plate: 29 } as const;
export type BigHull = "dreadnought" | "frigate" | "gunship" | "fighter" | "interceptor";
/** Which shadow is whose, in the sheet's order; every shadow's cell is 120 px of world across. */
const SHADOWS: readonly BigHull[] = ["dreadnought", "frigate", "gunship", "fighter", "interceptor"], SHADOW_W = 120 * 1.033;
/** The front stands at the true radius after this long (s) and stays there; its light is gone at BLAST_GONE, its smoke at BLAST_S. */
export const BLAST_FRONT = 0.12, BLAST_GONE = 0.45, BLAST_S = 0.95;
/** How far the front has come, 0..1 of the radius, `age` seconds after the burst. */
export const blastFront = (age: number) => { const k = Math.min(1, Math.max(0, age / BLAST_FRONT)); return 1 - (1 - k) * (1 - k); };
/** A heavy shell grows from its gun's bore to its full size in this long (s). */
export const SHELL_GROWS = 0.12;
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
    const m = new ShaderMaterial({ transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: MaxEquation, blendSrc: OneFactor, blendDst: OneFactor, // the brightest wins: blasts that overlap never add up, and nothing under them is covered
      uniforms: { t: { value: tex } },
      vertexShader: `attribute vec4 iA; attribute vec2 iB; varying vec2 vP; varying vec4 vA;
        void main() { vP = position.xz * (iA.z + 3.0); vA = vec4(iA.zw, iB); gl_Position = projectionMatrix * viewMatrix * vec4(iA.x + vP.x, 41.0, iA.y + vP.y, 1.0); }`,
      fragmentShader: `uniform sampler2D t; varying vec2 vP; varying vec4 vA;
        vec3 strip(float u, float v, float row) { return textureLod(t, vec2(u, (mix(0.02, 0.98, abs(fract(v * 0.5) * 2.0 - 1.0)) + row) * 0.125), 0.0).rgb; }
        vec3 cloud(vec2 p) { return textureLod(t, vec2(p.x * 0.125, (mix(0.01, 0.99, abs(fract(p.y * 0.5) * 2.0 - 1.0)) + 1.0) * 0.25), 0.0).rgb; } // the tile of billows; 1 = its height
        void main() {
          float R = vA.x, age = vA.y, seed = vA.z, gas = vA.w, d = length(vP), u = atan(vP.y, vP.x) / 6.2831853 + seed;
          float k = min(1.0, age / ${BLAST_FRONT.toFixed(2)}), go = 1.0 - (1.0 - k) * (1.0 - k);
          float fall = strip(u, 0.5, 0.0).b, front = R * go * (1.0 - 0.095 * fall), inside = front - d, q = d / max(front, 1.0); // the torn edge falls short here and there, and never stands outside
          if (inside < -1.5) discard;
          float grown = 0.45 + 0.55 * go + 0.30 * age, life = 1.0 - smoothstep(0.20, ${BLAST_GONE.toFixed(2)}, age), early = 1.0 - smoothstep(0.045, 0.10, age), calm = smoothstep(0.055, 0.115, age);
          // billows of fire or gas that swell as they run out with the front, stirred by a slower cloud
          vec2 at = vP / grown, off0 = vec2(seed * 7.3, seed * 3.1); vec3 slow = cloud(at / 210.0 + off0 + age * 0.25);
          at += (slow.xy - 0.5) * mix(26.0, 12.0, gas); vec3 big = cloud(at / mix(88.0, 120.0, gas) + off0), small = cloud(at / 41.0 - off0 + vec2(0.0, age * 0.5));
          vec3 blown = strip(u * 2.0 + 0.4, q * 1.1 - age * 1.9, gas);                                                  // gas is drawn out along its way, fire curls
          float lump = mix(0.62 * big.r + 0.38 * small.r, 0.42 * slow.b + 0.40 * blown.g + 0.18 * big.r, gas), thread = 0.6 * big.g + 0.4 * small.g;
          float eaten = smoothstep(0.14, 0.44, age), left = smoothstep(eaten * 1.15 - 0.20, eaten * 1.15 + 0.05, 0.6 * slow.b + 0.4 * lump);  // it doesn't fade as one: it burns through in places, and the holes grow
          float again = gas * exp(-pow((age - 0.27) / 0.05, 2.0)), thick = mix(5.0, 9.0, slow.b);
          // the front: the outermost skin of the same billows, white-hot, uneven, thin where the creases are
          float skin = smoothstep(-0.9, 0.9, inside), wall = skin * exp(-pow(max(0.0, inside - 0.8) / (thick * 0.60), 2.0));
          float streak = 0.5 * strip(u * 3.0 + 0.7, q * 1.6 - age * 2.6, 0.0).g + 0.5 * small.r;                      // threads of gas behind the wall
          float lit = wall * (0.34 + 0.95 * mix(lump, streak, gas)) * mix(0.70, 1.15, smoothstep(0.3, 0.7, slow.b)) * left * (0.30 + 0.70 * life) * (1.0 + 0.5 * again);
          float near = exp(-inside / mix(20.0, 23.0, gas)), swell = 0.0, gone = 1.0 - smoothstep(0.16, 0.44, age);
          if (gas > 0.5) { // the second push: a broad swell of gas that runs out behind the first and meets the wall
            float a2 = clamp((age - 0.09) / 0.17, 0.0, 1.0), run = R * (0.10 + 0.86 * (1.0 - (1.0 - a2) * (1.0 - a2))), far = d - run + 46.0 * (slow.b - 0.5) + 16.0 * (lump - 0.5);
            swell = exp(-pow(far / (far > 0.0 ? 12.0 : 42.0), 2.0)) * smoothstep(0.0, 0.15, a2) * (1.0 - smoothstep(0.26, 0.42, age));
          }
          float middle = mix(smoothstep(0.05, 0.75, q), 0.45 + 0.4 * smoothstep(0.1, 0.9, q), gas);                     // a heavy fireball is dark in the middle
          float some = skin * left * smoothstep(0.10, 0.55, lump * (0.55 + 0.7 * middle) * mix(1.0, 0.55, gas) + 0.35 * near + 0.45 * swell + 0.4 * early) * gone * mix(1.0, clamp((1.0 * near + 0.70 * swell + 0.04) * (0.25 + 0.55 * streak + 0.75 * blown.g * blown.g) + early, 0.0, 1.0), gas), back = some * mix(0.62, 0.97, early);
          float hot = clamp((lump * 0.75 + thread * thread * mix(0.55, 0.12, gas) + gas * 0.35 * streak) * (0.22 + 0.62 * middle + 0.55 * near + 0.60 * swell) + mix(0.55, 0.22, gas) * early - 0.42 * smoothstep(0.10, 0.44, age) * (1.0 - 0.5 * near), 0.0, 1.2), heat = clamp(lit * 1.35, 0.0, 1.25);
          #define FIRE_AT(h) (vec3(1.0, 0.20, 0.03) * smoothstep(0.02, 0.48, h) + vec3(0.25, 0.42, 0.08) * smoothstep(0.32, 0.80, h) + vec3(0.10, 0.33, 0.55) * smoothstep(0.72, 1.10, h) + vec3(0.030, 0.022, 0.022))
          #define GAS_AT(h) (vec3(0.78, 0.40, 0.26) * smoothstep(0.02, 0.42, h) + vec3(0.22, 0.42, 0.26) * smoothstep(0.24, 0.70, h) + vec3(0.0, 0.16, 0.42) * smoothstep(0.60, 1.0, h) + vec3(0.030, 0.026, 0.036))
          vec3 col = mix(FIRE_AT(heat), GAS_AT(heat), gas); float a = clamp(lit * 1.7, 0.0, 1.0); back *= 1.0 - a;
          // once the front stands, what is behind it is embers: dark red-brown, or thin bright threads of gas; ships are read against it
          float cool = (1.0 - mix(0.75, 0.80, gas) * smoothstep(mix(0.11, 0.15, gas), mix(0.34, 0.40, gas), age)) * left * skin, body = lump * 0.65 + thread * 0.35;
          float ember = smoothstep(0.26, 0.72, body * (0.62 + 0.38 * smoothstep(0.1, 0.8, q)) + 0.34 * near) * cool;
          float fine = strip(u * 9.0 + 0.2 + 0.05 * slow.x, q * 0.9 - age * 1.7, 0.0).g, broad = strip(u * 4.0 + 0.6, q * 1.2 - age * 1.3, 0.0).g;
          float wisp = pow(clamp(0.15 + 1.25 * fine * (0.35 + broad), 0.0, 1.0), 2.2) * smoothstep(0.12, 0.62, q + 0.25 * (big.r - 0.5)) * (0.25 + 0.55 * big.r + 0.75 * smoothstep(0.35, 0.65, slow.b)) * clamp(0.30 + 0.34 * swell + 1.25 * near, 0.0, 1.35) * cool;
          vec3 fire = mix(FIRE_AT(hot) * back, vec3(0.115, 0.026, 0.020) * cool + vec3(0.46, 0.115, 0.055) * ember, calm);
          vec3 smoke = mix(GAS_AT(hot + (big.r - 0.5) * 0.6 * early) * back, vec3(0.075, 0.058, 0.060) * cool * smoothstep(0.0, 0.6, q) + vec3(0.55, 0.47, 0.42) * min(1.0, wisp), calm);
          col = max(col * a, mix(fire, smoke, gas));
          float heart = exp(-pow(d / (R * 0.34 * (0.35 + 0.65 * go)), 2.0)) * (1.0 - smoothstep(0.02, 0.11, age)); // the flash
          col = max(col, vec3(1.0, 0.86, 0.52) * heart * (0.8 + 0.4 * small.r));
          gl_FragColor = vec4(col, 1.0);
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
  constructor(tex: Texture, private fx: NebulaFx) { this.under = new QuadBatch(tex, 40.5, 5.2, 4); this.over = new QuadBatch(tex, 79, 9.5, 4); this.fronts = new Fronts(tex); }
  get meshes() { return [this.under.mesh, this.over.mesh, this.fronts.mesh]; }
  begin() { this.under.begin(); this.over.begin(); this.fronts.count = 0; }
  end() { this.under.end(); this.over.end(); this.fronts.end(); }

  /** A big hull's shadow on the steel `drop` px below it, and the dark halo right round it (as NebulaFx.shipShadow). */
  shadow(hull: BigHull, x: number, y: number, a: number, drop: number, strength = 1) {
    const cell = BIG_CELLS.shadow + SHADOWS.indexOf(hull);
    this.under.add(x, y, SHADOW_W * 1.12, SHADOW_W * 1.12, a, cell, TINT, 0, 0, 0, 0.008, 0.72 * strength); this.under.add(x + drop, y + drop, SHADOW_W, SHADOW_W, a, cell, TINT, 0, 0, 0, 0.008, 0.62 * strength);
  }
  /** A heavy shell in flight (hit radius 12, its middle at x, y): dark steel, slowly rolling, on a white-hot base with a
   *  burning tail in its team's colour. The Shockwave shell has a wide band of light round its waist. `out` = seconds since it
   *  left: as wide as the bore, then full size by SHELL_GROWS, under the muzzle's fire. Four quads. */
  shell(kind: BlastKind, x: number, y: number, a: number, color: string, t: number, out = 1) {
    const [r, g, b] = srgb(color), c = Math.cos(a), s = Math.sin(a), n = 0.48 + 0.52 * Math.min(1, Math.max(0, out / SHELL_GROWS)), z = 58 * n, f = Math.floor(t * 9 + x * 0.01) & 3, w = 1 + 0.08 * Math.sin(t * 47 + y), fx = this.fx.under;
    fx.add(x - c * 9 * n, y - s * 9 * n, 62 * n, 62 * n, 0, CELLS.glow, DEEP, 1, r, g, b, 0.62);
    fx.add(x - c * 34 * n, y - s * 34 * n, 66 * w * n, 26 * n, a, CELLS.slug, TINT, 0.7, r, g, b, 1);                 // the tail: white at the base, its team's colour behind
    if (kind === "shock") fx.add(x + c * 1, y + s * 1, 30 * n, 46 * n, a, CELLS.glow, DEEP, 1, r, g, b, 0.8); // the waist lights the dark round it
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
    const e = Math.sqrt(1 - f), cell = CELLS.blast + 3 + Math.min(8, Math.floor((1 - f) * 9)); // fire rolls out ahead and from the vents, and burns off
    for (const [ahead, side, z] of [[8 + 20 * e, 0, 34 + 22 * e], [2 + 7 * e, 9 + 13 * e, 20 + 15 * e], [2 + 7 * e, -9 - 13 * e, 20 + 15 * e]])
      fx.add(x + c * ahead - s * side, y + s * ahead + c * side, z, z, seed * 1.7 + side, cell, FIRE, 0.6, 0.35 + 1.05 * f, 0, 0, Math.min(1, f * 1.8));
    fx.add(x + c * 13, y + s * 13, 44, 30, a, CELLS.muzzle + (seed & 1), TINT, 1, 1, 0.9, 0.75, f * f);
  }
  /** A shell bursts at (x, y): `r` = the true radius from the server, `age` in seconds. Everything bright stays inside it. */
  burst(kind: BlastKind, x: number, y: number, r: number, age: number, seed: number) {
    if (age < 0 || age >= BLAST_S) return;
    const fx = this.fx.under, life = 1 - age / BLAST_GONE, k = age / BLAST_S, shock = kind === "shock";
    // smoke that stays behind, inside 60%
    if (age > 0.10) for (let i = 0; i < 5; i++) {
      const a = rnd(seed, i + 20) * 6.28 + i * 1.26, d = r * (i ? 0.17 + 0.09 * k : 0), z = r * (0.50 + 0.22 * k);
      fx.add(x + Math.cos(a) * d, y + Math.sin(a) * d, z, z, a + k * 0.5, CELLS.smoke + Math.min(15, Math.floor(2 + k * 13)), SMOKE, 0, 0.17, 0.155, 0.16, (shock ? 0.13 : 0.17) * Math.min(1, (age - 0.10) * 12) * (1 - k) ** 0.9);
    }
    if (life > 0) {
      if (age < 0.08) fx.add(x, y, r * 0.8, r * 0.8, seed, CELLS.impact, TINT, 1, 1, 0.94, 0.85, 0.6 * (1 - age / 0.08));
      this.fronts.add(x, y, r, age, seed, shock ? 1 : 0);
    }
    if (!shock) for (let i = 0; i < 8; i++) {                                                            // chunks of plate, turning over as they fly
      const a = i / 8 * 6.28 + rnd(seed, i + 100) * 0.8, e = age / 0.62, out = r * (0.20 + (0.42 + 0.22 * rnd(seed, i + 110)) * (1 - Math.exp(-5.5 * age))), z = 11 + 10 * rnd(seed, i + 120), turn = Math.cos(age * (9 + 12 * rnd(seed, i + 130)) + i);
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
