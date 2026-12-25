// Nexin Nebula's heavy effects: the big hulls' shadows, the shells of the Dreadnought's two guns, thrown plates, and blasts
// whose bright front is the rule made visible (docs/art/nexin-nebula.md, Release 3 brief, F). They come from a second sheet
// (tools/nebula/fxbig.py); all of it costs four draw calls however much there is.
import { BufferAttribute, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, MaxEquation, Mesh, OneFactor, ShaderMaterial, type Texture } from "three";
import { Energy, FOCUS, LASER, RAIL, SMOKE_FAT, SMOKE_THIN } from "./nebulaEnergy";
import { CELLS, DEEP, FIRE, QuadBatch, SHELL, SMOKE, srgb, TINT, type NebulaFx } from "./nebulaFx";

export const BIG_CELLS = { siege: 16, shock: 20, shadow: 24, plate: 29, cannon: 32, missile: 36, remote: 37 } as const;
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
/** What burst: heavy fire, a wall of glowing gas with a second push behind it, or plasma in its team's colour torn into drops
 *  (the charged one thicker, with arcs crawling inward from its edge), a missile's quick orange fireball, or a warhead's burst
 *  of white fire, the most even of them all. */
export type BlastKind = "siege" | "shock" | "plasma" | "charged" | "missile" | "remote";
const SPLASH = { siege: 0, shock: 1, plasma: 2, charged: 3, missile: 4, remote: 5 } as const;
/** Plasma's hit radius: straight from the gun, and fully charged (the rules'; a half-charged one lies between). */
export const PLASMA_R = 8, CHARGED_R = 16;

/** The fronts of all blasts: one square each, drawn in the shader so that the edge is exact at every size. */
class Fronts {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>; count = 0;
  private a = new Float32Array(MAX_BLASTS * 4); private b = new Float32Array(MAX_BLASTS * 2); private c = new Float32Array(MAX_BLASTS * 3); private at: InstancedBufferAttribute[];
  constructor(tex: Texture) {
    const g = new InstancedBufferGeometry(); g.setAttribute("position", new BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]), 3)); g.setIndex([0, 2, 1, 0, 3, 2]);
    this.at = [new InstancedBufferAttribute(this.a, 4), new InstancedBufferAttribute(this.b, 2), new InstancedBufferAttribute(this.c, 3)]; this.at.forEach((x, i) => { x.setUsage(DynamicDrawUsage); g.setAttribute(["iA", "iB", "iC"][i], x); });
    const m = new ShaderMaterial({ transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: MaxEquation, blendSrc: OneFactor, blendDst: OneFactor, // the brightest wins: blasts that overlap never add up, and nothing under them is covered
      uniforms: { t: { value: tex } },
      vertexShader: `attribute vec4 iA; attribute vec2 iB; attribute vec3 iC; varying vec2 vP; varying vec4 vA; varying vec3 vC;
        void main() { vC = iC; vP = position.xz * (iA.z + 3.0); vA = vec4(iA.zw, iB); gl_Position = projectionMatrix * viewMatrix * vec4(iA.x + vP.x, 41.0, iA.y + vP.y, 1.0); }`,
      fragmentShader: `uniform sampler2D t; varying vec2 vP; varying vec4 vA; varying vec3 vC;
        vec3 strip(float u, float v, float row) { return textureLod(t, vec2(u, (mix(0.02, 0.98, abs(fract(v * 0.5) * 2.0 - 1.0)) + row) * 0.1), 0.0).rgb; }
        vec3 cloud(vec2 p) { return textureLod(t, vec2(p.x * 0.125, (mix(0.01, 0.99, abs(fract(p.y * 0.5) * 2.0 - 1.0)) + 1.0) * 0.2), 0.0).rgb; } // the tile of billows; 1 = its height
        float zig(float x) { return abs(fract(x) - 0.5) * 4.0 - 1.0; }
        void main() {
          float R = vA.x, age = vA.y, seed = vA.z, kind = vA.w, gas = step(0.5, kind) * step(kind, 1.5), hit = step(3.5, kind) * step(kind, 4.5), white = step(4.5, kind), d = length(vP), u = atan(vP.y, vP.x) / 6.2831853 + seed;
          float k = min(1.0, age / ${BLAST_FRONT.toFixed(2)}), go = 1.0 - (1.0 - k) * (1.0 - k);
          float fall = strip(u, 0.5, 0.0).b, front = R * go * (1.0 - (kind > 1.5 && kind < 3.5 ? 0.055 : mix(0.095, 0.055, white)) * fall), inside = front - d, q = d / max(front, 1.0); // the torn edge falls short here and there, and never stands outside
          if (inside < -1.5) discard;
          float grown = 0.45 + 0.55 * go + 0.30 * age, life = 1.0 - smoothstep(0.20, ${BLAST_GONE.toFixed(2)}, age), early = 1.0 - smoothstep(0.045, 0.10, age), calm = smoothstep(0.055, 0.115, age);
          // billows of fire or gas that swell as they run out with the front, stirred by a slower cloud
          vec2 at = vP / grown, off0 = vec2(seed * 7.3, seed * 3.1); vec3 slow = cloud(at / 210.0 + off0 + age * 0.25);
          at += (slow.xy - 0.5) * mix(26.0, 12.0, gas); vec3 big = cloud(at / mix(88.0, 120.0, gas) + off0), small = cloud(at / 41.0 - off0 + vec2(0.0, age * 0.5));
          vec3 blown = strip(u * 2.0 + 0.4, q * 1.1 - age * 1.9, gas);                                                  // gas is drawn out along its way, fire curls
          float lump = mix(0.62 * big.r + 0.38 * small.r, 0.42 * slow.b + 0.40 * blown.g + 0.18 * big.r, gas), thread = 0.6 * big.g + 0.4 * small.g;
          float eaten = smoothstep(mix(0.14, 0.10, hit), mix(0.44, 0.34, hit), age), left = smoothstep(eaten * 1.15 - 0.20, eaten * 1.15 + 0.05, 0.6 * slow.b + 0.4 * lump);  // it doesn't fade as one: it burns through in places, and the holes grow
          if (kind > 1.5 && kind < 3.5) { // plasma: a wall of its team's light, then drops of it that thin out behind; dark between them, so ships are read against it
            float big2 = step(2.5, kind), wide = mix(0.58, 0.85, big2) * mix(4.6, 7.0, slow.b), skin2 = smoothstep(-0.9, 0.9, inside), torn = smoothstep(0.30, 0.62, 0.6 * small.r + 0.4 * strip(u * 2.0, 0.3, 0.0).g + 0.25 * early);
            float hold = 1.0 - smoothstep(0.22, 0.45, age), rim = skin2 * exp(-pow(max(0.0, inside - 0.8) / (wide * mix(mix(0.55, 1.5, slow.r), 1.0, big2)), 2.0)) * mix(mix(0.16, 0.45, big2), 1.0, torn) * hold;
            // the outside stands whole at the true radius; it is torn on the inside, where tongues of it reach back unevenly
            float bite = smoothstep(0.25, 0.75, 0.55 * strip(u * 5.0 + 0.2, 0.5, 0.0).g + 0.45 * small.r), clump = smoothstep(0.30, 0.68, 0.7 * slow.r + 0.3 * big.r), reach2 = 1.2 + mix(9.0, 14.0, big2) * bite * (0.25 + 0.75 * clump), into = max(0.0, inside - 0.8), lip = skin2 * exp(-pow(into / 1.5, 2.0)) * hold * mix(0.66, 1.0, clump);
            rim = max(max(rim * 0.55, lip), skin2 * hold * smoothstep(reach2, reach2 * 0.45, into) * mix(0.62, 1.05, clump * (0.4 + 0.6 * bite)));
            float open = 1.15 * smoothstep(0.17, 0.38, age), part = 0.7 * smoothstep(0.25, 0.75, slow.b) + 0.3 * smoothstep(0.2, 0.7, big.r); rim *= smoothstep(open - 0.22, open + 0.04, part + 0.02) * mix(1.0, 0.62, smoothstep(0.17, 0.27, age)); // and the wall comes apart in stretches: never a thin circle left over
            float out1 = q - 0.10 * smoothstep(0.1, 0.45, age); 
            float cold = smoothstep(0.10, 0.42, age), drops = 0.0;
            for (int i = 0; i < 2; i++) { // two rows of them; a drop is a bead with a tail that points back to the burst
              float fi = float(i), n = floor(mix(15.0, 24.0, big2) - fi * 5.0), uu = u * n + fi * 0.37, id = floor(uu), h = fract(sin((id - n * floor(id / n)) * 91.7 + seed * 311.0 + fi * 37.0) * 4373.5), h2 = fract(h * 57.3), h3 = fract(h * 173.1);
              float at2 = R * go * (0.94 - 0.22 * fi - 0.42 * h2 * h2) + 6.0 * age / 0.3, back2 = at2 - d, fat = mix(1.5, 3.6, h3 * h3) * mix(0.85, 1.25, big2) * (1.0 - 0.75 * cold), tail = fat * (3.0 + 5.0 * h) * (1.0 + 0.5 * early);
              float side = (fract(uu) - 0.5 + 0.34 * (h3 - 0.5) + 0.10 * (slow.r - 0.5) * back2 / 10.0) / n * 6.2831853 * d, w3 = back2 < 0.0 ? sqrt(max(0.0, 1.0 - back2 * back2 / (fat * fat))) : max(0.0, 1.0 - back2 / tail) * (0.75 + 0.5 * small.r);
              drops = max(drops, smoothstep(fat * w3 + 0.5, fat * w3 - 1.4, abs(side)) * step(0.02, w3) * pow(1.0 - clamp(back2 / tail, 0.0, 1.0), 1.6) * smoothstep(0.10, 0.45, slow.g * 0.5 + small.r * 0.5 + 0.25 - 0.3 * clamp(back2 / tail, 0.0, 1.0))); }
            drops *= skin2 * hold * smoothstep(0.03, 0.08, age);
            float near2 = exp(-inside / (0.30 * R)), thr = strip(u * mix(5.0, 8.0, big2) + 0.06 * slow.x, q * 0.8 - age * 1.5, 0.0).g, brd = strip(u * 3.0 + 0.6, q * 1.1 - age * 1.2, 0.0).g;
            float mist = pow(clamp(0.18 + 1.3 * thr * (0.35 + brd), 0.0, 1.0), 1.8) * smoothstep(0.10, 0.55, q + 0.25 * (big.r - 0.5)) * (0.30 + 1.15 * near2) * (0.45 + 0.75 * lump) * skin2 * hold * (1.0 - 0.6 * cold); // ribbons drawn out behind the wall, thickest just behind the wall
            float boil = clamp(0.25 + 0.9 * lump + 0.4 * (1.0 - q), 0.0, 1.3) * early * skin2, arcs = 0.0;
            if (big2 > 0.5) for (int i = 0; i < 2; i++) { // arcs that start at the edge and crawl inward, jumping from place to place
              float n = floor(age * 26.0 + float(i) * 0.5) + float(i) * 13.0, deep2 = 0.30 + 0.45 * smoothstep(0.08, 0.32, age), uu = u * 9.0 + n * 0.37, cell = floor(uu), pick = fract(sin(cell * 91.7 + n * 17.3) * 4373.5);
              float bend2 = 0.13 * zig(q * 4.2 + pick * 9.0) + 0.05 * zig(q * 11.0 + cell * 0.37), w2 = abs(fract(uu) - 0.5 + bend2) / 9.0 * 6.2831853 * d;
              arcs = max(arcs, smoothstep(1.6, 0.4, w2) * step(0.45, pick) * smoothstep(1.0 - deep2 * (0.4 + pick * 0.6), 1.0, q) * skin2 * hold * smoothstep(0.05, 0.10, age)); }
            vec3 hot2 = mix(vC, vec3(1.0), 0.70), c2 = vC * (0.055 + 0.05 * lump) * skin2 * hold; // what lies behind the wall stays dark
            c2 = max(c2, mix(vC * 0.95, hot2, smoothstep(0.55, 1.1, boil)) * boil); c2 = max(c2, vC * min(1.0, mist) * mix(0.9, 0.56, calm)); c2 = max(c2, mix(vC, vec3(1.0), 0.55 * drops * drops * drops) * drops * mix(1.0, 0.72, calm)); c2 = max(c2, mix(vC, vec3(1.0), 0.45) * arcs * 0.85);
            c2 = max(c2, mix(vC, hot2, smoothstep(0.55, 1.0, rim)) * rim * 1.05); float heart2 = exp(-pow(d / (R * 0.40 * (0.35 + 0.65 * go)), 2.0)) * (1.0 - smoothstep(0.02, 0.10, age));
            gl_FragColor = vec4(max(c2, mix(vC, vec3(1.0), 0.85) * heart2), 1.0); return;
          }
          if (white > 0.5) { // a warhead: white fire that runs out evenly to every side, in fine tongues that are thickest just behind the edge and thin out inward
            float skin3 = smoothstep(-0.9, 0.9, inside), hold3 = 1.0 - smoothstep(0.20, 0.44, age), wide3 = mix(3.4, 6.0, slow.b), u3 = u * 7.0 + 0.10 * slow.x, fineT = strip(u3, q * 0.7 - age * 2.2, 0.0).g, broadT = strip(u * 3.0 + 0.3, q * 1.0 - age * 1.4, 0.0).g;
            float near3 = exp(-inside / (0.16 * R)), tongue = 0.25 * near3 + smoothstep(0.25, 1.05, 0.45 * fineT + 0.25 * broadT + 0.30 * near3 + 0.25 * small.r), part3 = 0.6 * slow.b + 0.4 * broadT, away3 = 1.1 * smoothstep(0.11, 0.38, age), gone3 = smoothstep(away3 - 0.18, away3 + 0.05, part3 + 0.05);
            float rim3 = skin3 * exp(-pow(max(0.0, inside - 0.8) / wide3, 2.0)) * mix(0.35, 1.0, smoothstep(0.25, 0.65, 0.5 * fineT + 0.5 * small.r)) * gone3 * hold3, body3 = tongue * (mix(0.95, 0.5, smoothstep(0.10, 0.28, age)) * near3 ) * skin3 * gone3 * hold3 * mix(1.0, 0.72, calm);
            float open3 = 1.2 * smoothstep(0.12, 0.27, age), part4 = 0.75 * smoothstep(0.25, 0.75, slow.b) + 0.25 * broadT; rim3 *= smoothstep(open3 - 0.25, open3 + 0.05, part4 + 0.04) * mix(1.0, 0.38, smoothstep(0.13, 0.23, age)); // the wall breaks up before the fire behind it: never a thin circle left over
            body3 = max(body3, (0.10 + 0.22 * smoothstep(0.30, 0.75, 0.6 * lump + 0.4 * broadT)) * smoothstep(-0.1, 0.75, q) * skin3 * gone3 * hold3);
            float ball = clamp(0.35 + 0.8 * lump + 0.3 * (1.0 - q), 0.0, 1.2) * early * skin3, h3 = max(max(rim3 * 1.15, body3), ball), warm = max(smoothstep(0.08, 0.26, age), 0.8 * smoothstep(0.12, 0.4, inside / R));
            vec3 c3 = mix(vec3(0.52, 0.60, 0.78), mix(vec3(0.98, 0.50, 0.20), vec3(0.88, 0.66, 0.46), smoothstep(0.3, 0.8, h3)), warm * 0.9) * smoothstep(0.02, 0.55, h3) + vec3(0.46, 0.40, 0.26) * smoothstep(0.35, 0.95, h3) + vec3(0.030, 0.032, 0.040) * skin3 * hold3; float heart3 = exp(-pow(d / (R * 0.42 * (0.35 + 0.65 * go)), 2.0)) * (1.0 - smoothstep(0.03, 0.12, age));
            gl_FragColor = vec4(max(c3, mix(vec3(1.0, 0.52, 0.18) * (0.3 + 1.3 * lump), vec3(1.0, 0.98, 0.94), smoothstep(0.35, 0.8, heart3)) * heart3), 1.0); return; // it cools through amber, never through gray
          }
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
          float middle = mix(smoothstep(0.05, 0.75, q), 0.45 + 0.4 * smoothstep(0.1, 0.9, q), max(gas, 0.6 * hit));          // a heavy fireball is dark in the middle
          float some = skin * left * smoothstep(0.10, 0.55, lump * (0.55 + 0.7 * middle) * mix(1.0, 0.55, gas) + 0.35 * near + 0.45 * swell + 0.4 * early) * gone * mix(1.0, clamp((1.0 * near + 0.70 * swell + 0.04) * (0.25 + 0.55 * streak + 0.75 * blown.g * blown.g) + early, 0.0, 1.0), gas), back = some * mix(0.62, 0.97, early);
          float hot = clamp((lump * 0.75 + thread * thread * mix(0.55, 0.12, gas) + gas * 0.35 * streak) * (0.22 + 0.62 * middle + 0.55 * near + 0.60 * swell) + mix(0.55, 0.22, gas) * early - 0.42 * smoothstep(0.10, 0.44, age) * (1.0 - 0.5 * near), 0.0, 1.2), heat = clamp(lit * 1.35, 0.0, 1.25);
          #define FIRE_AT(h) (vec3(1.0, 0.20, 0.03) * smoothstep(0.02, 0.48, h) + vec3(0.25, 0.42, 0.08) * smoothstep(0.32, 0.80, h) + vec3(0.10, 0.33, 0.55) * smoothstep(0.72, 1.10, h) + vec3(0.030, 0.022, 0.022))
          #define GAS_AT(h) (vec3(0.78, 0.40, 0.26) * smoothstep(0.02, 0.42, h) + vec3(0.22, 0.42, 0.26) * smoothstep(0.24, 0.70, h) + vec3(0.0, 0.16, 0.42) * smoothstep(0.60, 1.0, h) + vec3(0.030, 0.026, 0.036))
          #define PALE_AT(h) (vec3(0.62, 0.52, 0.46) * smoothstep(0.02, 0.40, h) + vec3(0.38, 0.42, 0.36) * smoothstep(0.22, 0.72, h) + vec3(0.0, 0.06, 0.18) * smoothstep(0.60, 1.0, h) + vec3(0.034, 0.032, 0.036))
          vec3 col = mix(mix(FIRE_AT(heat), PALE_AT(heat), white), GAS_AT(heat), gas); float a = clamp(lit * 1.7, 0.0, 1.0); back *= 1.0 - a;
          // once the front stands, what is behind it is embers: dark red-brown, or thin bright threads of gas; ships are read against it
          float cool = (1.0 - mix(0.75, 0.80, gas) * smoothstep(mix(0.11, 0.15, gas), mix(0.34, 0.40, gas), age)) * left * skin, body = lump * 0.65 + thread * 0.35;
          float ember = smoothstep(0.26, 0.72, body * (0.62 + 0.38 * smoothstep(0.1, 0.8, q)) + 0.34 * near) * cool;
          float fine = strip(u * 9.0 + 0.2 + 0.05 * slow.x, q * 0.9 - age * 1.7, 0.0).g, broad = strip(u * 4.0 + 0.6, q * 1.2 - age * 1.3, 0.0).g;
          float wisp = pow(clamp(0.15 + 1.25 * fine * (0.35 + broad), 0.0, 1.0), 2.2) * smoothstep(0.12, 0.62, q + 0.25 * (big.r - 0.5)) * (0.25 + 0.55 * big.r + 0.75 * smoothstep(0.35, 0.65, slow.b)) * clamp(0.30 + 0.34 * swell + 1.25 * near, 0.0, 1.35) * cool;
          vec3 fire = mix(mix(FIRE_AT(hot), PALE_AT(hot), white) * back, mix(vec3(0.115, 0.026, 0.020), vec3(0.075, 0.062, 0.062), white) * cool + mix(vec3(0.46, 0.115, 0.055), vec3(0.44, 0.33, 0.26), white) * ember, calm);
          vec3 smoke = mix(GAS_AT(hot + (big.r - 0.5) * 0.6 * early) * back, vec3(0.075, 0.058, 0.060) * cool * smoothstep(0.0, 0.6, q) + vec3(0.55, 0.47, 0.42) * min(1.0, wisp), calm);
          col = max(col * a, mix(fire, smoke, gas));
          float heart = exp(-pow(d / (R * 0.34 * (0.35 + 0.65 * go)), 2.0)) * (1.0 - smoothstep(0.02, 0.11, age)); // the flash
          col = max(col, mix(vec3(1.0, 0.86, 0.52), vec3(1.0, 0.97, 0.90), white) * heart * (0.8 + 0.4 * small.r));
          gl_FragColor = vec4(col, 1.0);
        }` });
    this.mesh = new Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5.5; g.instanceCount = 0;
  }
  add(x: number, y: number, r: number, age: number, seed: number, kind: number, c: readonly [number, number, number]) {
    if (this.count >= MAX_BLASTS) return;
    const i = this.count++; this.a.set([x, y, r, age], i * 4); this.b.set([seed * 0.381966 % 1, kind], i * 2); this.c.set(c, i * 3);
  }
  end() { this.mesh.geometry.instanceCount = this.count; for (const x of this.at) { x.clearUpdateRanges(); x.addUpdateRange(0, this.count * x.itemSize); x.needsUpdate = true; } }
}

const WHITE = [1, 1, 1] as const;
/** A dark team's plasma a little brighter, so Blue's burst reads over the pale deck as well as Yellow's. */
const LIFT = [0, 0, 0] as [number, number, number], lift = (c: readonly [number, number, number]) => { const k = Math.max(0, 0.5 - (0.3 * c[0] + 0.55 * c[1] + 0.15 * c[2])) * 0.75; for (let i = 0; i < 3; i++) LIFT[i] = c[i] + (1 - c[i]) * k; return LIFT; };
const rnd = (seed: number, i: number) => { const h = Math.sin(seed * 9.17 + i * 41.3) * 24634.63; return h - Math.floor(h); };
/** How much of a line of smoke is left when a blast of radius `r` goes off `far` px along it, `age` s ago: what the front has reached is gone. */
export const smokeLeft = (len: number, far: number, r: number, age: number) => Math.max(0, Math.min(len, far - r * blastFront(age)));
export class NebulaBig {
  /** Shadows and thrown plates (under the ships), shells (over them), and the blasts' fronts. */
  readonly under: QuadBatch; readonly over: QuadBatch; readonly fronts: Fronts;
  /** Beams and balls of plasma. */
  readonly energy: Energy;
  constructor(tex: Texture, private fx: NebulaFx) { this.under = new QuadBatch(tex, 40.5, 5.2, 5); this.over = new QuadBatch(tex, 79, 9.5, 5); this.fronts = new Fronts(tex); this.energy = new Energy(tex); }
  get meshes() { return [this.under.mesh, this.over.mesh, this.fronts.mesh, this.energy.mesh]; }
  begin() { this.under.begin(); this.over.begin(); this.fronts.count = 0; this.energy.begin(); }
  end() { this.under.end(); this.over.end(); this.fronts.end(); this.energy.end(); }

  /** A big hull's shadow on the steel `drop` px below it, and the dark halo right round it (as NebulaFx.shipShadow). */
  shadow(hull: BigHull, x: number, y: number, a: number, drop: number, strength = 1) {
    const cell = BIG_CELLS.shadow + SHADOWS.indexOf(hull);
    this.under.add(x, y, SHADOW_W * 1.12, SHADOW_W * 1.12, a, cell, TINT, 0, 0, 0, 0.008, 0.72 * strength); this.under.add(x + drop, y + drop, SHADOW_W, SHADOW_W, a, cell, TINT, 0, 0, 0, 0.008, 0.62 * strength);
  }
  /** A heavy shell in flight (hit radius 12, its middle at x, y): dark steel, slowly rolling, on a white-hot base with a
   *  burning tail in its team's colour. The Shockwave shell has a wide band of light round its waist. `out` = seconds since it
   *  left: as wide as the bore, then full size by SHELL_GROWS, under the muzzle's fire. Four quads. */
  shell(kind: "siege" | "shock", x: number, y: number, a: number, color: string, t: number, out = 1) {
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
  burst(kind: BlastKind, x: number, y: number, r: number, age: number, seed: number, color = "#ffffff") {
    if (age < 0 || age >= BLAST_S) return; if (kind === "plasma" || kind === "charged") return this.splash(kind, x, y, r, age, seed, color);
    const fx = this.fx.under, life = 1 - age / BLAST_GONE, k = age / BLAST_S, shock = kind === "shock";
    // smoke that stays behind, inside 60%
    if (age > 0.10) for (let i = 0; i < 5; i++) {
      const a = rnd(seed, i + 20) * 6.28 + i * 1.26, d = r * (i ? 0.17 + 0.09 * k : 0), z = r * (0.50 + 0.22 * k);
      fx.add(x + Math.cos(a) * d, y + Math.sin(a) * d, z, z, a + k * 0.5, CELLS.smoke + Math.min(15, Math.floor(2 + k * 13)), SMOKE, 0, 0.17, 0.155, 0.16, (shock ? 0.13 : 0.17) * Math.min(1, (age - 0.10) * 12) * (1 - k) ** 0.9);
    }
    if (life > 0) {
      if (age < 0.08) fx.add(x, y, r * 0.8, r * 0.8, seed, CELLS.impact, TINT, 1, 1, 0.94, 0.85, 0.6 * (1 - age / 0.08));
      this.fronts.add(x, y, r, age, seed, SPLASH[kind], WHITE);
    }
    if (kind === "missile" || kind === "remote") return this.splinters(kind === "remote", x, y, r, age, seed);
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
  /** What a missile's casing throws: thin splinters of hot steel all round, straight out, gone well inside the true radius. The
   *  warhead's are finer, whiter and evenly spread. */
  private splinters(big: boolean, x: number, y: number, r: number, age: number, seed: number) {
    const fx = this.fx.under, n = big ? 18 : 12;
    for (let i = 0; i < n; i++) {
      const q = rnd(seed, i + 100), a = (i + (big ? 0.35 : 0.8) * q) / n * 6.283, e = age / (0.30 + 0.16 * rnd(seed, i + 120)); if (e >= 1) continue;
      const len = (big ? 15 : 17) * (1 - 0.6 * e) + 4, out = Math.min(r - len / 2 - 2, r * (0.16 + (0.66 + 0.14 * q) * (1 - (1 - e) ** 2.4)));
      fx.add(x + Math.cos(a) * out, y + Math.sin(a) * out, len, big ? 3.6 : 4.4, a, CELLS.spark, big ? TINT : FIRE, 0.8, big ? 1 : 1.25 - 0.5 * e, big ? 0.93 : 0, big ? 0.82 : 0, Math.min(1, 1.9 * (1 - e)));
      if (!big && i % 3 === 0) { const turn = Math.cos(age * (14 + 9 * q) + i), z = 7 + 3 * q; this.under.add(x + Math.cos(a + 0.2) * out * 0.8, y + Math.sin(a + 0.2) * out * 0.8, z, z * (0.25 + 0.75 * Math.abs(turn)), a + age * 9 * (q - 0.5), BIG_CELLS.plate + i % 3, SHELL, 0, 1, 0.5, 0.2, Math.min(1, (1 - e) * 3)); }
    }
  }
  /** The cannon's shell (hit radius 5, 14 px long): dark steel with a band of its team's light, on a white-hot base with a short
   *  hot tail. As wide as the bore when it leaves. */
  slug(x: number, y: number, a: number, color: string, t: number, out = 1) {
    const [r, g, b] = srgb(color), c = Math.cos(a), s = Math.sin(a), n = 0.52 + 0.48 * Math.min(1, Math.max(0, out / SHELL_GROWS)), w = 1 + 0.08 * Math.sin(t * 61 + y), fx = this.fx.over;
    fx.add(x - c * 6 * n, y - s * 6 * n, 34 * n, 34 * n, 0, CELLS.glow, DEEP, 1, r, g, b, 0.75);
    fx.add(x - c * 21 * n, y - s * 21 * n, 38 * w * n, 11.5 * n, a, CELLS.slug, TINT, 0.75, r, g, b, 1);
    this.over.add(x, y, 28 * n, 28 * n, a, BIG_CELLS.cannon + (Math.floor(t * 14 + x * 0.01) & 3), SHELL, 0, r, g, b, 1);
  }
  /** The cannon's muzzle, `k` 0..1 through its 0.16 s: a hard short flash with a jet out of each side of the brake. */
  bark(x: number, y: number, a: number, color: string, k: number, seed: number) {
    if (k < 0 || k >= 1) return; const [r, g, b] = srgb(color), f = 1 - k, c = Math.cos(a), s = Math.sin(a), e = Math.sqrt(k), fx = this.fx.over;
    fx.add(x + c * 6, y + s * 6, 44, 44, 0, CELLS.glow, TINT, 1, 0.45 + r * 0.55, 0.35 + g * 0.55, 0.25 + b * 0.55, 0.8 * f * f);
    fx.add(x + c * 9, y + s * 9, 32, 19, a, CELLS.muzzle + (seed & 1), TINT, 1, 1, 0.92, 0.8, f * f);
    if (k < 0.6) for (const side of [1, -1]) { const h = 1 - k / 0.6, d = 3.5 + 4 * e; fx.add(x - c * 2 - s * side * d, y - s * 2 + c * side * d, 13 * h + 5, 6, a + side * 1.35, CELLS.slug, FIRE, 0.8, 0.5 + 0.8 * h, 0, 0, h); }
    fx.add(x + c * (12 + 12 * e), y + s * (12 + 12 * e), 13 + 12 * e, 13 + 12 * e, seed * 2.1, CELLS.smoke + Math.min(15, Math.floor(3 + k * 12)), SMOKE, 0, 0.36, 0.34, 0.34, 0.5 * f * Math.min(1, k * 8));
  }
  /** A cannon shell strikes at (x, y); `a` = away from what it hit, `k` 0..1: one hard flash, chips of plate knocked off. */
  chips(x: number, y: number, a: number, color: string, k: number, seed: number) {
    if (k < 0 || k >= 1) return; const [r, g, b] = srgb(color), f = 1 - k, fx = this.fx.over;
    if (k < 0.35) { const h = 1 - k / 0.35; fx.add(x, y, 34, 34, 0, CELLS.glow, TINT, 1, 0.5 + r * 0.5, 0.45 + g * 0.5, 0.4 + b * 0.5, h); fx.add(x, y, 22, 22, seed, CELLS.impact + (seed & 1), TINT, 1, 1, 0.96, 0.88, h); }
    for (let i = 0; i < 5; i++) {
      const q = rnd(seed, i), w = a + (i - 2) * 0.42 + (q - 0.5) * 0.4, d = 4 + (17 + 17 * q) * (1 - f * f), z = 6 + 4 * rnd(seed, i + 9), turn = Math.cos(k * (7 + 9 * q) + i);
      this.over.add(x + Math.cos(w) * d, y + Math.sin(w) * d, z, z * (0.3 + 0.7 * Math.abs(turn)), w + k * 7 * (q - 0.5), BIG_CELLS.plate + i % 3, SHELL, 0, 1, 0.5, 0.2, Math.min(1, f * 2.6));
      if (k < 0.7) fx.add(x + Math.cos(w + 0.2) * d * 1.15, y + Math.sin(w + 0.2) * d * 1.15, 11 * f + 3, 3.4, w + 0.2, CELLS.spark, FIRE, 0.9, 0.6 + 0.7 * f, 0, 0, Math.min(1, f * 1.8));
    }
  }
  /** The railgun's shot: from the muzzle `len` px along `a`, `age` s after it left. It is there at once, dead straight, and what is
   *  left of it, a line of glowing gas, comes apart in RAIL_S. `open`: it ended at its range, so its end thins out. */
  rail(x: number, y: number, a: number, len: number, age: number, color: string, open: boolean, seed: number) { this.energy.line(RAIL, x, y, a, len, age, srgb(color), open, seed); }
  /** The railgun's muzzle: arcs jump between the two rails, `k` 0..1 through 0.2 s. No fire, no smoke. */
  snap(x: number, y: number, a: number, color: string, k: number, seed: number) {
    if (k < 0 || k >= 1) return; const [r, g, b] = srgb(color), f = 1 - k, c = Math.cos(a), s = Math.sin(a), fx = this.fx.over;
    fx.add(x, y, 50, 50, 0, CELLS.glow, DEEP, 1, r, g, b, f * f); fx.add(x + c * 7, y + s * 7, 38, 12, a, CELLS.muzzle + (seed & 1), TINT, 1, r * 0.3 + 0.7, g * 0.3 + 0.7, b * 0.3 + 0.7, f * f);
    for (const side of [1, -1]) fx.add(x - c * 3 - s * side * (4 + 5 * k), y - s * 3 + c * side * (4 + 5 * k), 13 * f + 4, 3.6, a + side * 1.25, CELLS.spark, TINT, 1, r * 0.5 + 0.5, g * 0.5 + 0.5, b * 0.5 + 0.5, f);
  }
  /** Where it went through a ship: a small clean hole on both sides, its rim white-hot, a thin jet of sparks out of each. (x, y) is
   *  where it went in, `through` px further it came out, `k` 0..1. */
  pierced(x: number, y: number, a: number, through: number, color: string, k: number, seed: number) {
    if (k < 0 || k >= 1) return; const [r, g, b] = srgb(color), f = 1 - k, c = Math.cos(a), s = Math.sin(a), fx = this.fx.over;
    for (const out of [0, 1]) {
      const px = x + c * through * out, py = y + s * through * out, way = out ? a : a + Math.PI;
      fx.add(px, py, 16 + 8 * f, 16 + 8 * f, 0, CELLS.glow, DEEP, 1, r, g, b, 0.9 * f * f);
      fx.add(px, py, 6.2, 6.2, 0, CELLS.glow, TINT, 0.6, 1, 0.55 + 0.4 * f, 0.3 + 0.6 * f, Math.min(1, f * 1.5)); fx.add(px, py, 3.0, 3.0, 0, CELLS.slug, SMOKE, 0, 0.01, 0.01, 0.015, Math.min(1, f * 3));
      for (let i = 0; i < 3; i++) { const q = rnd(seed, i + out * 7), w = way + (i - 1) * 0.30 + (q - 0.5) * 0.2, d = 5 + (out ? 26 : 13) * (0.5 + q) * (1 - f * f); fx.add(px + Math.cos(w) * d, py + Math.sin(w) * d, (out ? 14 : 8) * f + 3, 3, w, CELLS.spark, TINT, 0.9, r * 0.4 + 0.6, g * 0.4 + 0.6, b * 0.4 + 0.6, Math.min(1, 1.6 * f)); }
    }
  }
  /** A missile (or the warhead, `big`) in flight, `v` 0..1 from its first speed to its top one: the fire behind it grows with it. The
   *  warhead's lamp burns steadily for as long as a click can set it off. */
  missile(big: boolean, x: number, y: number, a: number, color: string, t: number, v: number, seed = 0) {
    const [r, g, b] = srgb(color), c = Math.cos(a), s = Math.sin(a), fx = this.fx.over, w = 1 + 0.10 * Math.sin(t * 71 + seed) + 0.05 * Math.sin(t * 113 + seed), len = (big ? 30 : 25) * (0.75 + 0.85 * v) * w, end = big ? 11.5 : 9, z = big ? 31 : 31;
    fx.add(x - c * (end + 3), y - s * (end + 3), big ? 40 : 34, big ? 40 : 34, 0, CELLS.glow, DEEP, 1, r, g, b, 0.85);                                   // the fire lights the smoke in its team's colour
    fx.add(x - c * (end + len * 0.40), y - s * (end + len * 0.40), len, big ? 11 : 9, a, CELLS.slug, TINT, 0.8, r, g, b, 1);
    fx.add(x - c * (end + len * 0.20), y - s * (end + len * 0.20), len * 0.55, big ? 6.4 : 5.2, a, CELLS.slug, FIRE, 0.7, 1.25, 0, 0, 1);
    this.over.add(x, y, z, z, a, big ? BIG_CELLS.remote : BIG_CELLS.missile, SHELL, 0, r, g, b, 1);
    if (big) { fx.add(x + c * 11.4, y + s * 11.4, 17, 17, 0, CELLS.glow, TINT, 1, 1, 0.95, 0.85, 0.8); fx.add(x + c * 11.4, y + s * 11.4, 5, 5, 0, CELLS.glow, TINT, 1, 1, 1, 0.95, 1); }
  }
  /** The thin straight line of smoke behind a missile: from where it left (x, y) along `a` to its tail, `len` px on, `age` s after
   *  it left (after the end too: the smoke stays a moment). It lengthens because the missile gets faster. */
  trail(x: number, y: number, a: number, len: number, age: number, color: string, big: boolean, seed: number) { this.energy.line(big ? SMOKE_FAT : SMOKE_THIN, x, y, a, len, age, srgb(color), false, seed); }
  /** A missile leaves its tube: its fire blows out behind the row and rolls off, `k` 0..1 through 0.4 s. (x, y) = its tail. */
  launch(x: number, y: number, a: number, color: string, k: number, seed: number) {
    if (k < 0 || k >= 1) return; const [r, g, b] = srgb(color), f = 1 - k, c = Math.cos(a), s = Math.sin(a), e = Math.sqrt(k), fx = this.fx.over, h = Math.max(0, 1 - k / 0.4);
    if (h > 0) { fx.add(x, y, 40, 40, 0, CELLS.glow, TINT, 1, 0.5 + r * 0.5, 0.35 + g * 0.5, 0.2 + b * 0.5, 0.8 * h * h); fx.add(x - c * 7, y - s * 7, 26, 14, a, CELLS.slug, FIRE, 0.8, 1.25 * h, 0, 0, h); }
    for (let i = 0; i < 3; i++) { const q = rnd(seed, i), d = 5 + (13 + 13 * q) * e, v = (i - 1) * 6 * e, z = 9 + 15 * e; fx.add(x - c * d - s * v, y - s * d + c * v, z, z, q * 6 + k, CELLS.smoke + Math.min(15, Math.floor(2 + k * 13)), SMOKE, 0, 0.42, 0.40, 0.40, 0.55 * f ** 1.2 * Math.min(1, k * 9)); }
  }
  /** The railgun charges, `k` 0..1 through its second: heat runs over from the slot onto both rails and the root of the gun, plain
   *  to see from a third on and white at the end. (x, y) = the muzzle; all of it stands on the gun, nothing ahead of it. */
  heating(x: number, y: number, a: number, color: string, k: number, t: number) {
    if (k <= 0.02) return; const [r, g, b] = srgb(color), c = Math.cos(a), s = Math.sin(a), fx = this.fx.over, up = Math.min(1, k / 0.35), white = k * k, w = 1 + (0.03 + 0.05 * k) * Math.sin(t * 57), run = 9 + 17 * Math.min(1, k * 1.15), mid = 24 - run / 2;
    const p = (m: number) => m + (1 - m) * (0.10 + 0.80 * white), on = (d: number, side: number, l: number, h: number, mode: number, cr: number, cg: number, cb: number, al: number) => fx.add(x - c * d - s * side, y - s * d + c * side, l, h, a, CELLS.glow, mode, 1, cr, cg, cb, al);
    on(18, 0, 50 + 8 * k, (44 + 20 * k) * w, DEEP, r, g, b, up); on(17, 0, 44 + 8 * k, (30 + 14 * k) * w, DEEP, r, g, b, up * (0.7 + 0.3 * k));                                                // the light it throws on the hull
    for (const side of [3.6, -3.6]) on(mid, side, run * 1.6, 9.5 + 3 * k, TINT, p(r), p(g), p(b), up * (0.65 + 0.35 * k));             // both rails
    on(21, 0, 24 + 4 * k, 24 + 6 * k, TINT, p(r), p(g), p(b), up * (0.6 + 0.4 * k));                                             // the root
    if (k > 0.3) for (const side of [3.4, -3.4]) on(13, side, 40, (5 + 2.5 * k) * w, TINT, 1, 0.97, 0.92, ((k - 0.3) / 0.7) ** 1.3);                                     // white-hot
  }
  /** Plasma lands: the true radius `r` in its team's colour, drops of it thrown outward inside that. */
  private splash(kind: "plasma" | "charged", x: number, y: number, r: number, age: number, seed: number, color: string) {
    if (age >= BLAST_GONE) return; const c = lift(srgb(color)), fx = this.fx.under, n = kind === "plasma" ? 6 : 10; this.fronts.add(x, y, r, age, seed, SPLASH[kind], c);
    if (age < 0.07) fx.add(x, y, r * 0.9, r * 0.9, seed, CELLS.impact, TINT, 1, c[0] * 0.4 + 0.6, c[1] * 0.4 + 0.6, c[2] * 0.4 + 0.6, 0.7 * (1 - age / 0.07));
    for (let i = 0; i < n; i++) {
      const a = (i + 0.7 * rnd(seed, i)) / n * 6.283, e = age / (0.26 + 0.18 * rnd(seed, i + 20)); if (e >= 1) continue;
      const len = (kind === "plasma" ? 9 : 14) * (1 - 0.6 * e) + 3, out = Math.min(r - len / 2 - 1, r * (0.25 + (0.45 + 0.25 * rnd(seed, i + 40)) * (1 - (1 - e) ** 2)));
      fx.add(x + Math.cos(a) * out, y + Math.sin(a) * out, len, 5.5 * (1 - 0.5 * e), a, CELLS.slug, TINT, 0.7, c[0], c[1], c[2], Math.min(1, 1.8 * (1 - e)));
    }
  }
  /** A ball of plasma of hit radius `r`, `out` = seconds since it left: as wide as the bore, then its full size by SHELL_GROWS.
   *  A charged one (`whole`) was already that big at the nozzle. */
  plasma(x: number, y: number, a: number, r: number, color: string, t: number, out = 1, whole = false) { this.energy.ball(x, y, a, r * (whole ? 1 : 0.55 + 0.45 * Math.min(1, Math.max(0, out / SHELL_GROWS))), t, srgb(color)); }
  /** The charge at the nozzle (x, y): `k` 0..1 swells from a plain shot to a full one, drawn in where the lip still holds it. */
  charging(x: number, y: number, a: number, color: string, k: number, t: number) {
    if (k <= 0.01) return; const grow = Math.min(1, k * 12), r = (PLASMA_R + (CHARGED_R - PLASMA_R) * k) * (0.35 + 0.65 * grow), q = k > 0.97 ? 0.4 : 0.18, c = srgb(color);
    const ahead = r * 0.62 + q * Math.sin(t * 53), side = q * Math.sin(t * 47 + 1), n = Math.cos(a), s = Math.sin(a); this.energy.ball(x + n * ahead - s * side, y + s * ahead + n * side, a, r, t, c, 6);
    this.fx.over.add(x - n * 2, y - s * 2, 26 + 16 * k, 26 + 16 * k, 0, CELLS.glow, DEEP, 1, c[0], c[1], c[2], 0.35 + 0.35 * k);                         // it lights the lip and the snout
  }
  /** The plasma gun's muzzle, `k` 0..1: a breath of its own fire and two tongues out of the sides. Five quads. */
  spit(x: number, y: number, a: number, color: string, k: number, seed: number, size = 1) {
    if (k < 0 || k >= 1) return; const [r, g, b] = srgb(color), f = 1 - k, c = Math.cos(a), s = Math.sin(a), e = Math.sqrt(k), fx = this.fx.over;
    fx.add(x + c * 6, y + s * 6, 46 * size, 46 * size, 0, CELLS.glow, DEEP, 1, r, g, b, 0.9 * f * f);
    for (const [ahead, side, z] of [[7 + 15 * e, 0, 17 + 13 * e], [1 + 6 * e, 7 + 8 * e, 11 + 9 * e], [1 + 6 * e, -7 - 8 * e, 11 + 9 * e]])
      fx.add(x + (c * ahead - s * side) * size, y + (s * ahead + c * side) * size, z * size, z * size, seed * 1.7 + side, CELLS.blast + 2 + Math.min(8, Math.floor(k * 9)), TINT, 0.7, r * 0.85 + 0.15, g * 0.85 + 0.15, b * 0.85 + 0.15, Math.min(1, f * 1.7));
    fx.add(x + c * 9 * size, y + s * 9 * size, 30 * size, 20 * size, a, CELLS.muzzle + (seed & 1), TINT, 1, r * 0.4 + 0.6, g * 0.4 + 0.6, b * 0.4 + 0.6, f * f);
  }
  /** A beam from the lens to where it ends; `heat` 0..1. Where something stops it there is light, metal sparks, and with heat
   *  the plate runs like wax. At its own range it only thins out. */
  beam(focus: boolean, x: number, y: number, x2: number, y2: number, color: string, heat: number, t: number, stopped: boolean, seed: number) {
    const c = srgb(color), [r, g, b] = c; this.energy.beam(focus ? FOCUS : LASER, x, y, x2, y2, heat, t, c, !stopped); if (!stopped) return;
    const fx = this.fx.over, back = Math.atan2(y - y2, x - x2), n = Math.floor(t * 30), j = rnd(seed + n % 97, 3), big = focus ? 1 + 0.45 * heat : 0.9;
    fx.add(x2, y2, 34 * big, 34 * big, 0, CELLS.glow, DEEP, 1, r, g, b, 0.75 + 0.2 * j);
    if (focus && heat > 0.08) { // the plate glows and runs: a molten patch that creeps, and drops that let go of it
      fx.add(x2, y2, 14 + 13 * heat, 12 + 11 * heat, seed + Math.floor(t * 9) * 0.6, CELLS.blast + 5 + (Math.floor(t * 9) & 1), FIRE, 0.35, 0.55 + 0.65 * heat, 0, 0, Math.min(1, heat * 2.2));
      for (let i = 0; i < 3; i++) { const k = (t * 1.5 + i / 3) % 1, m = Math.floor(t * 1.5 + i / 3) * 3 + i, w = back + (rnd(seed, m) - 0.5) * 2.4, d = 3 + 13 * k * k, z = (6.5 + 3 * rnd(seed, m + 9)) * (1 - 0.55 * k); fx.add(x2 + Math.cos(w) * d, y2 + Math.sin(w) * d, z * 1.5, z, w, CELLS.slug, FIRE, 0.5, 1.15 - 0.6 * k, 0, 0, Math.min(1, heat * 2) * Math.min(1, 2.2 * (1 - k))); }
    }
    fx.add(x2, y2, (13 + 5 * j) * big, (13 + 5 * j) * big, j * 6.28, CELLS.impact + (n & 1), TINT, 1, r * 0.35 + 0.65, g * 0.35 + 0.65, b * 0.35 + 0.65, 1);
    for (let i = 0; i < 5; i++) { const k = (t * 4.2 + i / 5) % 1, m = Math.floor(t * 4.2 + i / 5) * 5 + i, w = back + (rnd(seed, m % 991) - 0.5) * 2.5, d = 4 + (15 + 14 * rnd(seed, m % 983 + 7)) * (1 - (1 - k) ** 2); fx.add(x2 + Math.cos(w) * d, y2 + Math.sin(w) * d, 9 * (1 - k) + 3, 3.4, w, CELLS.spark, FIRE, 0.9, 1.3 - 0.6 * k, 0, 0, Math.min(1, 1.7 * (1 - k))); }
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
