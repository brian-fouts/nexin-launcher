// Nexin Nebula's beams and plasma (docs/art/nexin-nebula.md, Release 3 brief): one batch of quads drawn in the shader, so a
// beam stays sharp at every length and a ball of plasma really boils. One draw call however many there are.
import { BufferAttribute, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, type Texture } from "three";

export const LASER = 0, FOCUS = 1, BALL = 2, HELD = 3, RAIL = 4, SMOKE_THIN = 5, SMOKE_FAT = 6;
/** How long the railgun's line hangs in space at any one place, and a missile's smoke (s). */
export const RAIL_S = 0.25, SMOKE_S = 0.42;
/** The speeds they fly at (the rules'): when the shot passed a place on its line decides how old the line is there. */
export const RAIL_V = 2400, MISSILE_V = 400, MISSILE_A = 700;
/** Half the room round a beam's middle, and round a ball in its radii. */
const BEAM_ROOM = 13, BALL_ROOM = 2.1;
const MOST = 128;
/** Half the width of the focused beam's hot core: 3 px across when cold, 7 when hot. */
export const coreHalf = (heat: number) => 1.5 + 2 * Math.min(1, Math.max(0, heat));

export class Energy {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>; count = 0;
  private a = new Float32Array(MOST * 4); private b = new Float32Array(MOST * 4); private c = new Float32Array(MOST * 4); private d = new Float32Array(MOST * 4); private at: InstancedBufferAttribute[];
  constructor(tex: Texture) {
    const g = new InstancedBufferGeometry(); g.setAttribute("position", new BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]), 3)); g.setIndex([0, 2, 1, 0, 3, 2]);
    this.at = [this.a, this.b, this.c, this.d].map((x, i) => { const at = new InstancedBufferAttribute(x, 4); at.setUsage(DynamicDrawUsage); g.setAttribute(["iA", "iB", "iC", "iD"][i], at); return at; });
    const m = new ShaderMaterial({ transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, uniforms: { t: { value: tex } },
      vertexShader: `attribute vec4 iA, iB, iC, iD; varying vec2 vP; varying vec4 vK; varying vec4 vC; varying vec4 vD;
        void main() { vec2 p = position.xz * iA.zw; float c = cos(iB.x), s = sin(iB.x); vP = p + vec2(iD.x, 0.0); vK = vec4(iB.y, iB.z, iB.w, iD.y); vC = iC; vD = iD;
          gl_Position = projectionMatrix * viewMatrix * vec4(iA.x + p.x * c - p.y * s, 79.2, iA.y + p.x * s + p.y * c, 1.0); }`,
      // vP: px along and across; for a beam x runs from 0 at the muzzle to vD.z. vK: kind, heat or charge, time, radius
      fragmentShader: `uniform sampler2D t; varying vec2 vP; varying vec4 vK; varying vec4 vC; varying vec4 vD;
        vec3 cloud(vec2 p) { return textureLod(t, vec2(p.x * 0.125, (mix(0.01, 0.99, abs(fract(p.y * 0.5) * 2.0 - 1.0)) + 1.0) * 0.2), 0.0).rgb; }
        float zig(float x) { return abs(fract(x) - 0.5) * 4.0 - 1.0; } // -1..1, straight between its corners, as a spark runs
        void main() {
          float kind = vK.x, heat = vK.y, T = vK.z, R = vK.w; vec3 team = vC.rgb, col = vec3(0.0); float cover = 0.0;
          if (kind < 1.5) {
            float x = vP.x, len = vD.z, open = vD.w, y = vP.y, soft = max(0.35, fwidth(vP.y)); // open: nothing stops it, so it thins out over its last 12 px
            if (x < -6.0 || x > len + 1.0) discard;
            float thin = mix(1.0, smoothstep(0.0, 12.0, len - x), open), root = smoothstep(0.0, 7.0, x);
            vec3 run = cloud(vec2(x / 90.0 - T * 6.0, 0.4 + y / 60.0)), slow = cloud(vec2(x / 260.0 - T * 1.3, 0.8));
            float halo = exp(-abs(y) / 3.4) * mix(0.16, 0.42, smoothstep(18.0, 34.0, x)) * thin * step(0.0, x); // in the gap between the prongs the glow stays at its root
            if (kind < 0.5) {
              float wide = 4.0 * mix(0.80, 1.0, root) * thin * (0.93 + 0.14 * run.b), d = abs(y);
              float body = smoothstep(wide + soft, wide - 1.2, d), core = smoothstep(1.5 * thin + soft, 1.5 * thin - soft, d) * (0.88 + 0.12 * run.r);
              float skin = body * (0.74 + 0.36 * run.g);
              col = team * (skin * 0.95 + halo) + vec3(1.0) * core * 0.95 + team * team * 0.0; col = mix(col, vec3(1.0), core * 0.85); cover = max(body * 0.92, halo * 0.3);
            } else {
              float core = (1.5 + 2.0 * heat), k = 0.23, w = x * k - T * (16.0 + 10.0 * heat) + 1.9 * sin(x * 0.037 - T * 2.3) + 5.0 * (slow.b - 0.5) + 1.1 * sin(x * 0.083 + T * 3.1), amp = (2.0 + 1.5 * slow.g) * smoothstep(0.0, 14.0, x) * thin; float lit = 0.0, dark = 0.0;
              for (int i = 0; i < 2; i++) { // two strands wound round each other; the one in front is brighter and covers the other
                float ph = w + float(i) * 3.14159, off = abs(y - amp * sin(ph)) / sqrt(1.0 + pow(amp * k * cos(ph), 2.0)), front = 0.5 + 0.5 * cos(ph), half_ = 1.35 * thin * (0.8 + 0.35 * front);
                float on = smoothstep(half_ + soft + 0.5, half_ - 1.2, off); lit = max(lit, on * (0.42 + 0.6 * front) * (0.45 + 0.8 * run.g)); dark = max(dark, on); }
              float d = abs(y), hot = smoothstep(core * thin + soft, core * thin - 1.0 - soft, d), body = smoothstep(4.0 * thin + soft, 3.0 * thin, d);
              vec3 coreCol = mix(mix(team, vec3(1.0), 0.45), vec3(1.0, 0.985, 0.94), smoothstep(0.1, 0.9, heat));
              col = team * (body * 0.42 + halo * (1.0 + 0.7 * heat)); col = mix(col, coreCol, hot * mix(0.55, 1.0, heat) * (0.85 + 0.15 * run.r)); col = mix(col, mix(team, vec3(1.0), 0.14 + 0.44 * lit * lit), lit * mix(0.95, 0.42, heat)); cover = max(max(body * 0.85, dark * 0.95), halo * 0.3);
            }
            float bulb = exp(-dot(vP, vP) / mix(9.0, 15.0, heat)); col += (team * 0.8 + 0.4) * bulb; cover = max(cover, bulb * 0.8); // where it leaves the lens
          } else if (kind > 3.5) {
            float x = vP.x, y = abs(vP.y), len = vD.z, open = vD.w, seed = vD.y, soft = max(0.35, fwidth(vP.y)); if (x < -2.0 || x > len + 3.0) discard;
            if (kind < 4.5) { // the railgun: a white line that is there at once, a sheath of its team's light round it, then threads of gas that come apart where they are
              float p = (heat - x / ${RAIL_V.toFixed(1)}) / ${RAIL_S.toFixed(2)}; if (p >= 1.0) discard; p = max(p, 0.0);
              vec3 a1 = cloud(vec2(x / 130.0 + seed, 0.3 + vP.y / 70.0)), a2 = cloud(vec2(x / 46.0 - seed, 0.7 + vP.y / 40.0 - 0.25 * p)); float thin = smoothstep(-1.0, mix(9.0, 16.0, open), len - x) * smoothstep(-2.0, 5.0, x), fade = 1.0 - p;
              float wide = (1.7 - 1.1 * p) * thin, core = smoothstep(wide + soft, wide - soft, y) * smoothstep(0.62, 0.10, p), sheath = exp(-pow(y / ((2.9 + 1.6 * p) * thin + 0.01), 2.0));
              float eat = smoothstep(p * 1.25 - 0.30, p * 1.25, 0.55 * a1.b + 0.45 * a2.r), thread = 0.35 + 0.9 * a2.g; float gas = sheath * mix(1.0, eat * thread, smoothstep(0.05, 0.35, p)) * fade;
              float head = exp(-pow((len - x) / 16.0, 2.0)) * exp(-pow(y / 4.2, 2.0)) * smoothstep(0.35, 0.0, p); // the dart itself, at the front end
              col = team * gas * 1.05 + mix(team, vec3(1.0), 0.4) * gas * gas * 0.35 + (vec3(1.0) * core + mix(team, vec3(1.0), 0.6) * head) * thin; cover = max(core * 0.9, gas * 0.35);
            } else { // a missile's smoke: thin at its tail, a little wider and paler as it ages, torn at its edges, never bent
              float big = step(5.5, kind), t0 = (sqrt(${(MISSILE_V * MISSILE_V).toFixed(1)} + ${(2 * MISSILE_A).toFixed(1)} * max(x, 0.0)) - ${MISSILE_V.toFixed(1)}) / ${MISSILE_A.toFixed(1)}, p = (heat - t0) / ${SMOKE_S.toFixed(2)}; if (p >= 1.0) discard; p = max(p, 0.0);
              vec3 a1 = cloud(vec2(x / 60.0 + seed, 0.4 + vP.y / 50.0)), a2 = cloud(vec2(x / 24.0 - seed, 0.6 + vP.y / 26.0)); float half_ = mix(1.5, 2.1, big) + 2.6 * sqrt(p), puff = 0.55 * a1.r + 0.45 * a2.r;
              float body = smoothstep(half_ + 0.4, half_ * 0.35, y + 1.6 * (0.5 - a2.r) * (0.4 + p)) * smoothstep(p * 1.15 - 0.35, p * 1.15 + 0.10, puff + 0.12) * smoothstep(-1.0, 5.0, x) * smoothstep(len + 1.0, len - 3.0, x);
              float fresh = 1.0 - smoothstep(0.0, 0.16, p), side = 0.78 - 0.22 * smoothstep(-half_, half_, vP.y); cover = body * mix(0.62, 0.30, p) * (1.0 - p * p);
              col = (mix(vec3(0.40, 0.39, 0.41), vec3(0.62, 0.61, 0.64), puff) * side + team * 0.18) * cover + (team * 0.55 + vec3(0.30, 0.16, 0.06)) * fresh * body;
            }
          } else {
            float held = step(2.5, kind), full = smoothstep(8.5, 16.0, R); vec2 p = vP; float shake = mix(0.05, 0.10, full);
            if (held > 0.5) { float neck = smoothstep(-0.30 * R, -0.80 * R, p.x); p.y /= mix(1.0, min(1.0, vD.z / R * 1.25), neck); } // still held: drawn in to the width of the nozzle behind
            float an = atan(p.y, p.x), r = length(p);
            float edge = R * (0.95 + shake * (sin(an * 2.0 + T * 11.0) * 0.6 + sin(an * 3.0 - T * 17.0 + 1.0) * 0.45) + 0.05 * sin(an * 5.0 + T * 23.0 + 2.0) + 0.16 * (cloud(vec2(cos(an), sin(an)) * 0.75 + vec2(T * 0.7, 0.4)).b - 0.5));
            vec2 q = p / mix(30.0, 44.0, full); vec3 s1 = cloud(q * 0.55 + vec2(T * 0.55, 0.3)), s2 = cloud(q * vec2(1.0, 1.0) + (s1.xy - 0.5) * 0.55 + vec2(-T * 0.45, T * 0.35)), s3 = cloud(q * 2.1 - (s1.yz - 0.5) * 0.7 + vec2(T * 0.8, 0.6));
            float in1 = edge - r, body = smoothstep(-0.4, 1.0, in1), u = clamp(r / edge, 0.0, 1.0);
            float boil = smoothstep(0.30, 0.78, 0.42 * s2.b + 0.33 * s3.b + 0.25 * s2.r + 0.10 * (1.0 - u)), vein = smoothstep(0.66, 0.95, 0.8 * s2.g + 0.2 * s3.b), rim = smoothstep(0.55, 0.96, u);
            vec3 deep = team * 0.30, mid = team * 1.05, hot = mix(team, vec3(1.0), 0.72);
            vec3 in_ = mix(deep, mid, boil); in_ = mix(in_, hot, smoothstep(0.55, 1.0, boil) * 0.75 + 0.55 * vein); in_ = max(in_, mix(team, vec3(1.0), 0.80) * 1.15 * exp(-u * u * 4.6) * (0.80 + 0.35 * s3.b)); in_ += team * rim * 0.45 + 0.20 * rim * rim;
            // small arcs that jump off the skin and are dragged back along its way
            float far = max(0.0, -in1) / R, arc = 0.0, back = 0.5 - 0.5 * cos(an), soft = max(0.3, fwidth(p.y));
            for (int i = 0; i < 4; i++) { // each springs from a spot on the skin, bends backwards and is gone again
              float fi = float(i), life = T * (5.0 + fi * 1.3) + fi * 0.37, n = floor(life), k = fract(life), h = fract(sin(n * 12.9 + fi * 78.2) * 43758.5), h2 = fract(h * 91.7), start = (h - 0.5) * 6.2831853;
              float s = (r - edge * 0.72) / R, reach = (0.55 + 0.55 * h2) * smoothstep(0.0, 0.25, k), lean = (start > 0.0 ? 1.0 : -1.0) * (0.35 + 0.5 * h2);
              float wig = 0.17 * zig(s * 1.9 + h2 * 7.0 + n * 0.3) + 0.07 * zig(s * 5.3 + h * 9.0);
              float da = an - start - lean * s * s - wig * smoothstep(0.0, 0.4, s); da = abs(mod(da + 3.14159, 6.2831853) - 3.14159) * r;
              arc = max(arc, smoothstep(mix(0.9, 1.5, full) * (1.0 - 0.6 * s / reach) + soft, 0.15, da) * step(0.0, s) * smoothstep(reach, reach * 0.8, s) * (1.0 - k * k)); }
            float raw = length(vP), glow = exp(-max(0.0, raw - edge) / (R * 0.34)) * (1.0 - body) * 0.42 * smoothstep(${BALL_ROOM.toFixed(2)}, 1.4, raw / R);
            float wake = exp(-pow(p.y / (R * 0.62 * (1.0 + 0.1 * s1.r)), 2.0)) * smoothstep(-2.05 * R, -0.7 * R, p.x) * step(p.x, 0.0) * (1.0 - body) * (1.0 - held) * (0.35 + 0.65 * s2.r) * 0.75;
            col = in_ * body + team * (glow + wake) * (1.0 - arc) + mix(team, vec3(1.0), 0.65) * 1.1 * arc * (1.0 - body * 0.4); cover = max(body, max(arc * 0.9, wake * 0.35));
          }
          col = min(col, vec3(1.15)); if (max(col.r, max(col.g, col.b)) < 0.004) discard; gl_FragColor = vec4(col * vC.a, cover * vC.a);
        }` });
    this.mesh = new Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 9.6; g.instanceCount = 0;
  }
  begin() { this.count = 0; }
  private put(x: number, y: number, hw: number, hh: number, rot: number, kind: number, heat: number, t: number, c: readonly [number, number, number], alpha: number, mid: number, r: number, len: number, open: number) {
    if (this.count >= MOST) return; const i = this.count++ * 4; this.a.set([x, y, hw, hh], i); this.b.set([rot, kind, heat, t % 60], i); this.c.set([c[0], c[1], c[2], alpha], i); this.d.set([mid, r, len, open], i);
  }
  /** A beam from (x, y) to (x2, y2); `open`: it ends at its range and thins out there. */
  beam(kind: number, x: number, y: number, x2: number, y2: number, heat: number, t: number, c: readonly [number, number, number], open: boolean) {
    const dx = x2 - x, dy = y2 - y, len = Math.hypot(dx, dy); if (len < 2) return; const half = (len + 9) / 2, mid = len / 2 - 3.5, u = mid / len;
    this.put(x + dx * u, y + dy * u, half, BEAM_ROOM, Math.atan2(dy, dx), kind, heat, t, c, 1, mid, 0, len, open ? 1 : 0);
  }
  /** What a railgun's shot or a missile leaves behind: a straight line from (x, y), `len` px along `a`, `age` s after it began. */
  line(kind: number, x: number, y: number, a: number, len: number, age: number, c: readonly [number, number, number], open: boolean, seed: number) {
    if (len < 2) return; const half = (len + 5) / 2, mid = len / 2 + 0.5; this.put(x + Math.cos(a) * mid, y + Math.sin(a) * mid, half, kind === RAIL ? 9 : 7, a, kind, age, 0, c, 1, mid, seed * 0.618 % 1, len, open ? 1 : 0);
  }
  /** A ball of plasma of hit radius `r` round (x, y), flying towards `a`; `neck`: still held by a nozzle that is this wide (half). */
  ball(x: number, y: number, a: number, r: number, t: number, c: readonly [number, number, number], neck = 0) { this.put(x, y, r * BALL_ROOM, r * BALL_ROOM, a, neck ? HELD : BALL, 0, t, c, 1, 0, r, neck, 0); }
  end() { this.mesh.geometry.instanceCount = this.count; for (const x of this.at) { x.clearUpdateRanges(); x.addUpdateRange(0, this.count * 4); x.needsUpdate = true; } }
}
