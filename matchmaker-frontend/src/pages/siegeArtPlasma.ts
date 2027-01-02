// Nexin Siege: what the energy cannon fires (docs/art/nexin-siege.md "Hand to hand and the energy cannon"): the light that
// gathers in its mouth, a fat slow ball with a flat front and a ragged tail, the soft light both throw on the floor, and the
// splash that runs out flat over the floor as far as it hurts. Light is painted, there is no lamp. Fixed pools.
import * as THREE from 'three'

/** the ball: metres across, its tail's length, metres a second */
export const BALL = { width: 0.5, tail: 0.5, speed: 7.5 } as const
/** m: how far the cannon's splash hurts, where the game doesn't say (docs/arcade/nexin-siege-balance.md, step 6f) */
export const CANNON_R = 2.5
/** s: the splash is out at its edge; it has gone dull and out; its torn edge glows on steel */
export const SPLASH_OUT = 0.1, SPLASH_S = 0.4, EMBER_S = 1
/** m across: the light in the mouth when it is charged */
export const MOUTH = 0.25
const GLOWS = 24, FLOORS = 32, SPLASHES = 4, SEG = 64
const NOISE = `float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1., 0.)), f.x), mix(h1(i + vec2(0., 1.)), h1(i + vec2(1., 1.)), f.x), f.y); }`

export class SiegePlasma {
  readonly root = new THREE.Group()
  private time = { value: 0 }
  // at: x, y, z, angle; look: size, tail (0..1), squash (0..1), power
  private glow = this.pool(GLOWS, 21, false); private floor = this.pool(FLOORS, 2, true)
  private fan: THREE.Mesh; private pos = new THREE.BufferAttribute(new Float32Array(SPLASHES * SEG * 9), 3); private how = new THREE.BufferAttribute(new Float32Array(SPLASHES * SEG * 12), 4); private age = new Float32Array(SPLASHES).fill(9); private si = 0
  private lit: { x: number; z: number; t: number }[] = Array.from({ length: 4 }, () => ({ x: 0, z: 0, t: 9 })); private li = 0
  private seed = 3

  constructor() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', this.pos.setUsage(THREE.DynamicDrawUsage)); g.setAttribute('how', this.how.setUsage(THREE.DynamicDrawUsage))
    // how: x, z from the middle over the full reach, age, seed (+32 on steel)
    this.fan = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'attribute vec4 how; varying vec4 vH; varying vec2 vW; void main() { vH = how; vW = position.xz; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec4 vH; varying vec2 vW; ${NOISE}
void main() { float on = floor(vH.w / 32.), s = vH.w - on * 32., r = length(vH.xy), t = vH.z / ${SPLASH_S.toFixed(2)}; vec2 u = vH.xy / max(r, .001);
 float k = min(1., vH.z / ${SPLASH_OUT.toFixed(2)}); k = 1. - (1. - k) * (1. - k);
 float lobe = n2(u * 2.3 + s * 3.) * .55 + n2(u * 6.1 - s * 2.) * .45, edge = k * (.8 + .2 * smoothstep(.25, .62, lobe)); // thrown flat: broad lobes, nearly round, out to where it hurts
 if (r > edge) discard;
 vec2 flow = u * (3. + 2. * r) + vec2(s * 4., -s * 3.); float web = n2(mat2(.8, .6, -.6, .8) * vW * 2.3 + s) * .35 + n2(flow * 2.2 - vec2(r * 2.)) * .4 + n2(mat2(.5, .87, -.87, .5) * vW * 5.3 - s) * .25, // streaks running out from the middle
  d = (edge - r) * 4., body = smoothstep(0., .35, d);
 float gone = smoothstep(.25, 1., t + (web - .5) * .5 + r * .1); // it goes out in rags
 vec3 c = mix(vec3(.74, .12, .84), vec3(.20, .05, .30), smoothstep(.1, .85, t)); c = mix(c, vec3(1., .78, 1.), (1. - smoothstep(0., .3, t)) * smoothstep(.75 - r * .2, .2, r + (web - .5) * .5));
 c *= .84 + .32 * smoothstep(.25, .75, web); float a = (.5 + .38 * smoothstep(.2, .8, web + (1. - r) * .25 - t * .2)) * body * (1. - gone) + (1. - smoothstep(0., .5, d)) * .5 * (1. - gone);
 float q = vH.z / ${EMBER_S.toFixed(2)}, rim = on * (1. - smoothstep(0., .42, d)) * smoothstep(.46, .6, n2(u * 9. + s * 5.)) * (1. - q) * step(.6, k); // on steel its torn edge glows on
 vec3 e = mix(vec3(.4, .08, .5), vec3(.95, .5, 1.), (1. - q) * (1. - q)); c = mix(c, e, rim); a = max(a, rim * .9);
 if (a < .01) discard; gl_FragColor = vec4(c, a);
#include <colorspace_fragment>
}` }))
    this.fan.renderOrder = 5; this.fan.frustumCulled = false; this.fan.visible = false; this.root.add(this.fan)
  }
  private pool(n: number, order: number, floor: boolean): { mesh: THREE.Mesh; at: THREE.InstancedBufferAttribute; look: THREE.InstancedBufferAttribute; n: number } {
    const g = new THREE.InstancedBufferGeometry(), at = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute, look = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, 1, 1, 0, -1, -1, 0, -1, -1, 0, 1, 1, 0, 1], 3)); g.setAttribute('at', at); g.setAttribute('look', look); g.instanceCount = 0
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: floor, side: THREE.DoubleSide, uniforms: { t: this.time },
      vertexShader: 'attribute vec4 at; attribute vec4 look; varying vec2 vP; varying vec4 vL; varying float vS; void main() { vP = position.xz; vL = look; vS = at.w; vec2 p = position.xz * look.x; float c = cos(at.w), s = sin(at.w); gl_Position = projectionMatrix * viewMatrix * vec4(at.x + p.x * c + p.y * s, at.y, at.z - p.x * s + p.y * c, 1.); }',
      fragmentShader: floor ? `varying vec2 vP; varying vec4 vL;
void main() { float r = length(vP), a = (1. - r) * (1. - r) * vL.w; if (r > 1. || a < .004) discard; gl_FragColor = vec4(.80, .30, .92, a);
#include <colorspace_fragment>
}` : `uniform float t; varying vec2 vP; varying vec4 vL; varying float vS; ${NOISE}
// vP is two balls wide each way: 1 is a ball's whole width; its front looks along +y
void main() { vec2 p = vP * 2.; p.x /= 1. + .35 * vL.z; p.y /= 1. - .4 * vL.z; float a0 = atan(p.x, p.y);
 float boil = .5 * sin(a0 * 3. + t * 4.1) + .35 * sin(a0 * 5. - t * 6.3) + .15 * sin(a0 * 2. + t * 9.), r = length(p) * (1. - .045 * boil); // slowly, like something thick
 float d = r - .5; if (vL.y > 0.) { float f = (p.y - .37) * .9, h = clamp(.5 + .5 * (d - f) / .16, 0., 1.); d = mix(f, d, h) + .16 * h * (1. - h); } // flat in front as it flies, its shoulders round
 if (p.y < 0. && vL.y > 0.) { float q = -p.y / (.5 + 1. * vL.y), w = .47 * (1. - q * .8) * (.8 + .4 * n2(vec2(p.x * 4., p.y * 3. + t * 9.))); float rag = smoothstep(.15, 1., q) * .5 * n2(vec2(p.x * 7., p.y * 4. + t * 11.)); d = min(d, max(abs(p.x) - w + rag, (q - 1. + rag) * .5)); }
 float hot = 1. - vL.w; // gathering: dull violet first
 vec3 skin = mix(vec3(.745, .156, .871), vec3(.20, .05, .30), hot), pale = mix(vec3(1., .70, 1.), skin, hot), c = mix(vec3(.033, .006, .045), skin, smoothstep(.02, -.03, d)); c = mix(c, pale, smoothstep(-.15, -.22, d)); c = mix(c, vec3(1.), smoothstep(-.21, -.27, d + hot * .3));
 c *= .88 + .3 * n2(p * 4.5 + vec2(0., t * 3.)); float a = smoothstep(.07, .03, d); if (a < .01) discard; gl_FragColor = vec4(min(c, 1.), a);
#include <colorspace_fragment>
}` }))
    mesh.renderOrder = order; mesh.frustumCulled = false; mesh.visible = false; this.root.add(mesh); return { mesh, at, look, n: 0 }
  }
  private put(p: SiegePlasma['glow'], x: number, y: number, z: number, angle: number, size: number, tail: number, squash: number, power: number): void { const i = p.n * 4; if (i >= p.at.array.length) return; p.n++; p.at.array.set([x, y, z, angle], i); p.look.array.set([size, tail, squash, power], i) }
  /** The ball this frame: its front at (x, z), flying along (dx, dz), `run` metres since the muzzle or since it was flung:
   *  there it is pressed flat for a moment and its tail comes after */
  ball(x: number, y: number, z: number, dx: number, dz: number, run: number): void {
    const l = Math.hypot(dx, dz) || 1, W = BALL.width, k = Math.min(1, Math.max(0, run) / (BALL.speed * 0.1)), a = Math.atan2(dx, dz), b = W * 0.4
    this.put(this.glow, x - (dx / l) * b, y, z - (dz / l) * b, a, W * 2, 0.02 + 0.98 * k * k, 1 - k, 1); this.put(this.floor, x - (dx / l) * b, 0.05, z - (dz / l) * b, 0, 1.3, 0, 0, 0.5)
  }
  /** the light in a cannon's mouth, `power` 0 to 1; `spent`: after the shot, or let go: only its light on the floor still */
  mouth(x: number, y: number, z: number, dx: number, dz: number, power: number, spent = false): void {
    const k = Math.max(0, (power - 0.35) / 0.65), pull = 0.03
    if (k > 0 && !spent) this.put(this.glow, x + dx * pull, y, z + dz * pull, 0, MOUTH * 2 * (0.3 + 0.7 * k), 0, 0, k)
    this.put(this.floor, x + dx * 0.15, 0.05, z + dz * 0.15, 0, 0.7 + 0.5 * power, 0, 0, 0.42 * power * power)
  }
  /** It bursts at (x, z) and runs out flat to `r` metres; `way`: how far it gets in a direction before a wall */
  splash(x: number, z: number, r: number, way?: (dx: number, dz: number, max: number) => number, steel = false, wall = 0): void { // `wall`: up a face that looks south instead, from this height
    const b = this.si++ % SPLASHES, P = this.pos.array as Float32Array, H = this.how.array as Float32Array; this.seed = (this.seed * 7.13 + 1.7) % 20; const s = this.seed + (steel ? 32 : 0); this.age[b] = 0
    const len = (i: number) => { const a = (i / SEG) * 2 * Math.PI; return way ? Math.min(r, way(Math.cos(a), Math.sin(a), r)) : r }
    for (let i = 0, was = len(0); i < SEG; i++) {
      const next = len((i + 1) % SEG), o = (b * SEG + i) * 9, h = (b * SEG + i) * 12
      const put = (k: number, j: number, l: number) => { const a = (j / SEG) * 2 * Math.PI, c = Math.cos(a), n = Math.sin(a), q = l / Math.cos(Math.PI / SEG); P[o + k * 3] = x + c * q; P[o + k * 3 + 1] = wall ? wall + n * q : 0.08; P[o + k * 3 + 2] = wall ? z : z + n * q; H[h + k * 4] = (c * q) / r; H[h + k * 4 + 1] = (n * q) / r; H[h + k * 4 + 2] = 0; H[h + k * 4 + 3] = s }
      put(0, 0, 0); put(1, i + 1, next); put(2, i, was); was = next
    }
    this.pos.needsUpdate = this.how.needsUpdate = true; if (!wall) Object.assign(this.lit[this.li++ % this.lit.length], { x, z, t: 0 })
  }
  clear(): void { this.age.fill(9); for (const l of this.lit) l.t = 9; this.glow.n = this.floor.n = 0; this.update(0) }
  update(dt: number): void {
    this.time.value = (this.time.value + dt) % 600; let any = false; const H = this.how.array as Float32Array
    for (let b = 0; b < SPLASHES; b++) { if (this.age[b] >= EMBER_S) continue; any = true; const a = this.age[b]; for (let i = 0, o = b * SEG * 12; i < SEG * 3; i++) H[o + i * 4 + 2] = a; this.age[b] += dt; if (this.age[b] >= EMBER_S) for (let i = 0, o = b * SEG * 12; i < SEG * 3; i++) H[o + i * 4 + 2] = 9 }
    this.fan.visible = any; if (any) this.how.needsUpdate = true
    for (const l of this.lit) { if (l.t >= SPLASH_S) continue; this.put(this.floor, l.x, 0.06, l.z, 0, 3, 0, 0, 0.45 * (1 - l.t / SPLASH_S)); l.t += dt }
    for (const p of [this.glow, this.floor]) { (p.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = p.n; p.mesh.visible = p.n > 0; if (p.n) p.at.needsUpdate = p.look.needsUpdate = true; p.n = 0 }
  }
  dispose(): void { for (const m of [this.fan, this.glow.mesh, this.floor.mesh]) { m.geometry.dispose(); (m.material as THREE.Material).dispose() } this.root.removeFromParent() }
}
