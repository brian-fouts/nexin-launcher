// Nexin Siege: explosions, a rocket's trail and a grenade's shadow (docs/art/nexin-siege.md "Shots and effects"). All of
// it lies on the floor under the soldiers, so nobody is ever hidden by it, and a blast's torn edge is exactly as far as
// it hurts, cut off where a wall stands. Fixed pools: nothing is made while it runs.
import * as THREE from 'three'
import type { GrenadeName } from './siegeArtGuns'

export const BLASTS = 10, PUFFS = 224, BLAST_S = 0.5, FULL_S = 0.08, PUFF_S = 0.6
/** s the dust a blast drives over the floor takes to the true edge, and until it has lain down; what it lies on */
export const DUST_OUT = 0.25, DUST_S = 0.9
export type Under = 'earth' | 'steel' | 'nothing'
const UNDER: Record<Under, number> = { earth: 0, steel: 32, nothing: 64 }
const SEG = 64
/** a puff's grey that means the smoke grenade's own yellow-green */
export const SMOKE_GREY = 3
/** a grenade is drawn this much over its model's size, which is twice life size: a dozen pixels, or nobody would see it */
export const GRENADE = 1.7
/** how far a thing at a height above the floor is drawn up the screen by a camera 60 degrees down, metres of floor */
const UP_SCREEN = 1 / Math.tan(Math.PI / 3)

const NOISE = `float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1., 0.)), f.x), mix(h1(i + vec2(0., 1.)), h1(i + vec2(1., 1.)), f.x), f.y); }`

export class SiegeBlasts {
  readonly root = new THREE.Group()
  private fan: THREE.Mesh; private pos: THREE.BufferAttribute; private how: THREE.BufferAttribute
  private age = new Float32Array(BLASTS).fill(9); private bi = 0
  private puffs: THREE.Mesh; private at: THREE.InstancedBufferAttribute; private look: THREE.InstancedBufferAttribute
  // x, z, size, grey, alpha, age, life, height
  private p = new Float32Array(PUFFS * 8); private pi = 0
  private shade = new Float32Array(32 * 4); private sn = 0
  private seed = 5

  constructor() {
    // a blast: a fan of 64 rays, each as long as the blast reaches that way. how: part of the full reach, age, seed
    const g = new THREE.BufferGeometry(), n = BLASTS * SEG * 3
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3); this.how = new THREE.BufferAttribute(new Float32Array(n * 4), 4)
    this.pos.setUsage(THREE.DynamicDrawUsage); this.how.setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('position', this.pos); g.setAttribute('how', this.how)
    this.fan = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'attribute vec4 how; varying vec4 vH; varying vec2 vW; void main() { vH = how; vW = position.xz; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      // vH: x, z from the middle over the full reach, age, seed (+32 on steel, +64 without dust)
      fragmentShader: `varying vec4 vH; varying vec2 vW; ${NOISE}
vec4 dust(float r, vec2 u, float s, float on) { float q = vH.z / ${DUST_S.toFixed(2)}, k = min(1., vH.z / ${DUST_OUT.toFixed(2)}), far = 1. - (1. - k) * (1. - k); if (on > 1.5 || q >= 1. || r > far) return vec4(0.); float lobe = n2(u * 1.5 + s * 1.3) * .6 + n2(u * 3.9 - s) * .4; far *= .5 + .5 * smoothstep(.24, .54, lobe); if (r > far) return vec4(0.); // low rolls of dust, thickest just behind their front, torn open as they lie down
 vec2 w = vH.xy * 2.9 / (.45 + .55 * k) + s * 3.; float b = n2(w * 1.7 + s) * .5 + n2(mat2(.8, .6, -.6, .8) * w * 4.1 - s) * .32 + n2(w * 9.) * .18, d = far - r, torn = (1. - b) * .34;
 float a = smoothstep(torn - .06, torn + .2, d) * (.7 + .3 * exp(-d * 2.)) * smoothstep(.16 + q * .42, .42 + q * .42, b) * (1. - q) * (1. - .6 * smoothstep(.75, 1., r));
 return vec4(mix(vec3(.27, .19, .125), vec3(.31, .32, .325), on) * (.62 + .8 * b), a * .8); }
void main() { float t = vH.z / ${BLAST_S.toFixed(2)}, r = length(vH.xy), on = floor(vH.w / 32.), s = vH.w - on * 32.;
 float grow = min(1., vH.z / ${FULL_S.toFixed(2)}); grow = 1. - (1. - grow) * (1. - grow);
 vec2 u = vH.xy / max(r, .001); vec4 du = dust(r, u, s, on); // tongues of fire: long ragged ones, no two alike, a few of them out to where it hurts
 float big = n2(u * 2.6 + s * 3.), fine = n2(u * 8.5 - s * 5.), out_ = n2(u * 5.5 + vec2(r * 2.2 - t * 1.5, s * 7.)), n = n2(vW * 3.2 + s) * .6 + n2(vW * 9. - s) * .4;
 float long_ = 0.; for (int i = 0; i < 3; i++) { float w = s * 2.4 + float(i) * 2.0944 + sin(s * 5.1 + float(i) * 2.7) * .55, q = dot(u, vec2(cos(w), sin(w))); long_ = max(long_, smoothstep(.9 + .035 * float(i), .995, q)); } // three reach the edge, the rest fall short of it, no two alike
 float ragged = mix(.52 + .3 * smoothstep(.2, .8, big * .45 + fine * .55), .9 + .1 * fine, long_), burn = smoothstep(.16, 1., t);
 float edge = grow * ragged, fire = edge * (1. - .85 * burn); if (r > edge || t >= 1.) { if (du.a < .01) discard; gl_FragColor = du;
#include <colorspace_fragment>
 return; } // the fire draws back to the middle; where it was, thin dark smoke thins out
 float heat = 1. - r / max(fire, .01), lick = heat + (out_ - .5) * .75 + (n - .5) * .3, lit = burn > 0. ? smoothstep(-.12, .1, heat + (n - .5) * .3) : 1.;
 vec3 c = mix(vec3(.42, .09, .03), vec3(.95, .36, .06), smoothstep(-.05, .3, lick)); c = mix(c, vec3(1., .66, .22), smoothstep(.35, .7, lick)); c = mix(c, vec3(1., .92, .66), smoothstep(.72, 1., lick - burn * .5)); c = mix(c, vec3(.75, .22, .04), burn * .6);
 float smoke = .75 * (1. - burn * burn) * smoothstep(0., .25, 1. - r / edge) * smoothstep(.2, .75, n * .7 + out_ * .4);
 float flame = (.72 + .28 * smoothstep(0., .5, lick)) * (1. - smoothstep(.75, 1., burn));
 float fa = mix(smoke, flame, lit); vec3 fc = mix(vec3(.028, .024, .022), c, lit); float al = fa + du.a * (1. - fa); gl_FragColor = vec4((fc * fa + du.rgb * du.a * (1. - fa)) / max(al, .001), al); if (gl_FragColor.a < .01) discard;
#include <colorspace_fragment>
}` }))
    this.fan.renderOrder = 4
    // puffs of thin smoke and the shadows under grenades
    const q = new THREE.InstancedBufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, 1, 1, 0, -1, -1, 0, -1, -1, 0, 1, 1, 0, 1], 3))
    this.at = new THREE.InstancedBufferAttribute(new Float32Array((PUFFS + 32) * 4), 4); this.look = new THREE.InstancedBufferAttribute(new Float32Array((PUFFS + 32) * 2), 2)
    this.at.setUsage(THREE.DynamicDrawUsage); this.look.setUsage(THREE.DynamicDrawUsage); q.setAttribute('at', this.at); q.setAttribute('look', this.look); q.instanceCount = 0
    this.puffs = new THREE.Mesh(q, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'attribute vec4 at; attribute vec2 look; varying vec2 vP; varying vec2 vL; varying float vS; void main() { vP = position.xz; vL = look; vS = at.x * 7. + at.z * 3.; gl_Position = projectionMatrix * viewMatrix * vec4(at.xyz + position * at.w, 1.); }',
      fragmentShader: `varying vec2 vP; varying vec2 vL; varying float vS; ${NOISE}
void main() { float soft = look_(); float a = vL.y * soft; if (a < .01) discard; gl_FragColor = vec4(vL.x > 2.5 ? vec3(.30, .32, .15) : vL.x > 1. ? vec3(.42, .29, .19) * (vL.x - .5) : vec3(vL.x), a);
#include <colorspace_fragment>
}`.replace('void main()', 'float look_() { float r = length(vP); return vL.x < .03 ? 1. - smoothstep(.55, 1., r) : (1. - smoothstep(.25, .95, r + (n2(vP * 2.3 + vS) - .5) * .5)); }\nvoid main()') }))
    this.puffs.renderOrder = 3
    for (const m of [this.fan, this.puffs]) { m.frustumCulled = false; this.root.add(m) }
  }
  private r(): number { this.seed = (Math.imul(this.seed, 1103515245) + 12345) & 0x7fffffff; return this.seed / 0x7fffffff }

  /** A blast at (x, z) that hurts within `r` metres; `way`: how far it gets in a direction before a wall; `y`: over the floor, for a part of it that bursts out of a hull. `under`: what dust it drives out. */
  blast(x: number, z: number, r: number, way?: (dx: number, dz: number, max: number) => number, y = 0.09, under: Under = 'earth'): void {
    const b = this.bi++ % BLASTS, s = 1 + this.r() * 20 + UNDER[under], P = this.pos.array as Float32Array, H = this.how.array as Float32Array
    this.age[b] = 0
    const len = (i: number) => { const a = (i / SEG) * 2 * Math.PI; return way ? Math.min(r, way(Math.cos(a), Math.sin(a), r)) : r }
    for (let i = 0, was = len(0); i < SEG; i++) {
      const next = len((i + 1) % SEG), o = (b * SEG + i) * 9, h = (b * SEG + i) * 12
      const put = (k: number, j: number, l: number) => { const a = (j / SEG) * 2 * Math.PI, c = Math.cos(a), n = Math.sin(a), q = l / Math.cos(Math.PI / SEG) /* the straight side stays outside the circle */; P[o + k * 3] = x + c * q; P[o + k * 3 + 1] = y; P[o + k * 3 + 2] = z + n * q; H[h + k * 4] = (c * q) / r; H[h + k * 4 + 1] = (n * q) / r; H[h + k * 4 + 2] = 0; H[h + k * 4 + 3] = s }
      put(0, 0, 0); put(1, i + 1, next); put(2, i, was); was = next
    }
    this.pos.needsUpdate = this.how.needsUpdate = true
    for (let i = 0; i < 7; i++) { const a = this.r() * 6.283, d = Math.sqrt(this.r()) * r * 0.55; this.puff(x + Math.cos(a) * d, 0, z + Math.sin(a) * d, 0.4 + this.r() * 0.35, 0.16, 0.3, 0.8) }
  }
  /** a little smoke at a height: seen where it is, but drawn on the floor, under everybody. A grey over 1 is dust, the earth's colour; SMOKE_GREY the smoke grenade's. `over`: really up there, so the car it rises from doesn't cover it */
  puff(x: number, y: number, z: number, size: number, grey = 0.55, alpha = 0.4, life = PUFF_S, over = false): void { this.p.set([x, over ? z : z - y * UP_SCREEN, size, grey, alpha, 0, life, over ? y : 0.1], (this.pi++ % PUFFS) * 8) }
  /** the shadow straight under something in the air, this frame only: smaller and fainter the higher it is */
  under(x: number, z: number, height: number, size = 0.26): void { if (this.sn < 32) { const k = 1 / (1 + height * 0.35); this.shade.set([x, z, size * (0.55 + 0.45 * k), 0.62 * k + 0.1], this.sn++ * 4) } }
  clear(): void { this.age.fill(9); this.p.fill(0); this.sn = 0; this.update(0) }
  update(dt: number): void {
    let any = false
    const H = this.how.array as Float32Array
    for (let b = 0; b < BLASTS; b++) { if (this.age[b] >= DUST_S + 0.1) continue; this.age[b] += dt; any = true; for (let i = 0, o = b * SEG * 12; i < SEG * 3; i++) H[o + i * 4 + 2] = this.age[b] }
    this.fan.visible = any; if (any) this.how.needsUpdate = true
    let n = 0
    const A = this.at.array as Float32Array, L = this.look.array as Float32Array, p = this.p
    for (let i = 0; i < PUFFS; i++) {
      const o = i * 8
      if (p[o + 6] <= 0) continue
      const u = (p[o + 5] += dt) / p[o + 6]
      if (u >= 1) { p[o + 6] = 0; continue }
      A[n * 4] = p[o]; A[n * 4 + 1] = p[o + 7]; A[n * 4 + 2] = p[o + 1] - u * (p[o + 7] > 0.1 ? 1.1 : 0.15); A[n * 4 + 3] = p[o + 2] * (0.6 + 0.9 * u); L[n * 2] = p[o + 3]; L[n * 2 + 1] = p[o + 4] * (1 - u) * (1 - u); n++
    }
    for (let i = 0; i < this.sn; i++) { const o = i * 4; A[n * 4] = this.shade[o]; A[n * 4 + 1] = 0.05; A[n * 4 + 2] = this.shade[o + 1]; A[n * 4 + 3] = this.shade[o + 2]; L[n * 2] = 0.01; L[n * 2 + 1] = this.shade[o + 3]; n++ }
    this.sn = 0
    ;(this.puffs.geometry as THREE.InstancedBufferGeometry).instanceCount = n; this.puffs.visible = n > 0; this.at.needsUpdate = this.look.needsUpdate = true
  }
  dispose(): void { for (const m of [this.fan, this.puffs]) { m.geometry.dispose(); (m.material as THREE.Material).dispose() } this.root.removeFromParent() }
}

/** m and s a flung grenade hops over its way; s a flung rocket takes to come round */
const HOP = 0.5, HOP_S = 0.35, KINK_S = 0.14
/** How a thrown grenade turns and a rocket smokes, whoever moves them: tell it where each is every frame. */
export class SiegeFlyers {
  private of = new Map<string, { x: number; y: number; z: number; turn: number; way: number; left: number; seen: number; dx: number; dz: number; trail: number; flung: number; fx: number; fz: number }>()
  /** a grenade struck something and comes off it along (dx, dz) */
  onBounce: (x: number, y: number, z: number, dx: number, dz: number, kind: GrenadeName) => void = () => {}
  private t = 0
  private q = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private e = new THREE.Euler(); private v = new THREE.Vector3(); private s = new THREE.Vector3()
  constructor(private fx: SiegeBlasts) {}
  /** a grenade `height` metres up: tumbles end over end in the air, rolls on the floor, lies still when it does */
  grenade(id: string, x: number, height: number, z: number, out: THREE.Matrix4, kind: GrenadeName = 'grenade-frag'): THREE.Matrix4 {
    const g = this.step(id, x, height, z), flat = height < 0.05, can = kind === 'grenade-smoke', hop = g.flung < HOP_S ? HOP * Math.sin((g.flung / HOP_S) * Math.PI) : 0
    if (g.left > 1e-3) {
      const dx = (x - g.x) / g.left, dz = (z - g.z) / g.left
      if (g.left > 0.03 && dx * g.dx + dz * g.dz < 0.5 && (g.dx || g.dz) && g.flung > 0.1) this.onBounce(g.x, height + 0.12, g.z, dx, dz, kind)
      g.way = Math.atan2(dx, dz); g.dx = dx; g.dz = dz; g.turn += (flat ? g.left / 0.12 : g.left * (can ? 1.5 : 2.6)) * (g.flung < 0.5 ? 2 : 1)
      if (can) for (g.trail += g.left; g.trail > 0.15; g.trail -= 0.15) this.fx.puff(x - dx * g.trail, height + 0.12, z - dz * g.trail, 0.1, SMOKE_GREY, 0.42, 0.4, true)
    } else if (can && flat && (g.trail += 0.02) > 0.06) { g.trail = 0; this.fx.puff(x + Math.sin(g.way) * 0.25, 0.16, z + Math.cos(g.way) * 0.25, 0.16, SMOKE_GREY, 0.5, 0.35, true) } // it spits before it goes off
    this.move(g, x, height, z); this.fx.under(x, z, height + hop, can ? 0.3 : 0.26); height += hop
    // on the floor it rolls on its side, across the way it goes; in the air it goes head over heels
    this.q.setFromEuler(this.e.set(0, g.way, 0)); this.q2.setFromEuler(flat ? this.e.set(g.turn, 0, Math.PI / 2, 'XZY') : this.e.set(g.turn, 0, can ? 0.08 : 0.35, 'XYZ')); this.e.order = 'XYZ'
    return out.compose(this.v.set(x, height + 0.12, z), this.q.multiply(this.q2), this.s.setScalar(GRENADE))
  }
  /** a rocket at shot height, flying along (dx, dz) */
  rocket(id: string, x: number, y: number, z: number, dx: number, dz: number, out: THREE.Matrix4): THREE.Matrix4 {
    const g = this.step(id, x, y, z); let l = Math.hypot(dx, dz) || 1
    if (g.flung < KINK_S) { const k = 1 - g.flung / KINK_S, a = dx / l, b = dz / l; dx = a + (g.fx - a) * k; dz = b + (g.fz - b) * k; l = Math.hypot(dx, dz) || 1 } else { g.dx = dx / l; g.dz = dz / l } // flung: it comes round, not at once
    g.way += g.left; while (g.way > 0.16) { g.way -= 0.16; const b = 0.32 + g.way; this.fx.puff(x - (dx / l) * b, y, z - (dz / l) * b, 0.13, 0.62, 0.5) }
    g.turn += g.left * 0.8; this.move(g, x, y, z)
    this.q.setFromEuler(this.e.set(0, Math.atan2(dx, dz), 0)); this.q2.setFromEuler(this.e.set(0, 0, g.turn))
    return out.compose(this.v.set(x - (dx / l) * 0.58, y, z - (dz / l) * 0.58), this.q.multiply(this.q2), this.s.setScalar(1.45)) // its nose is the real place
  }
  /** a pulse threw the one nearest to (x, z) another way: it spins faster and a grenade hops */
  flung(x: number, z: number): void { let b: { flung: number; fx: number; fz: number; dx: number; dz: number } | null = null, d = 1.5; for (const g of this.of.values()) { const e = Math.hypot(g.x - x, g.z - z); if (e < d) { d = e; b = g } } if (b) { b.flung = 0; b.fx = b.dx; b.fz = b.dz } }
  private step(id: string, x: number, y: number, z: number) { let g = this.of.get(id); if (!g) { g = { x, y, z, turn: 0, way: 0, left: 0, seen: 0, dx: 0, dz: 0, trail: 0, flung: 9, fx: 0, fz: 0 }; this.of.set(id, g) } g.left = Math.hypot(x - g.x, z - g.z); g.seen = this.t; return g }
  private move(g: { x: number; y: number; z: number }, x: number, y: number, z: number): void { g.x = x; g.y = y; g.z = z }
  /** once a frame: who wasn't told of since is gone */
  update(dt = 1 / 60): void { for (const [k, g] of this.of) { g.flung += dt; if (g.seen < this.t) this.of.delete(k) } this.t++ }
  clear(): void { this.of.clear() }
}
