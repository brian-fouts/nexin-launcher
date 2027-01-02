// Nexin Siege: the dropship in three.js (docs/art/nexin-siege.md "The dropship"): siegeKitShip.ts in the base kit's
// materials, the white light in its pit, and the land far below. Hand it to SiegeScene as its third argument, with SHIP_MAP
// as the map. Two draw calls for the pit, one for everything outside. Loaded before anybody stands on it (loadShip).
import * as THREE from 'three'
import type { MapPicture } from './siegeMapArt'
import { TEXTURES, type KitMaterials } from './siegeKit'
import { PIT, SHIP_PLAN, SHIP_SIZE, DECK, buildLight, buildShip } from './siegeKitShip'
import type { Kit } from './siegeKitGeometry'

/** the ship as the page's map: walls and furniture stop you, its pit is open ground. What the server's own file says wins. */
export function shipMap(): MapPicture {
  const n = SHIP_SIZE, raw = new Uint8Array(Math.ceil((n * n) / 4))
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) { const c = SHIP_PLAN[z - DECK[1] + 1]?.[x - DECK[0] + 1], v = c === undefined || c === '#' ? 1 : c === 'o' ? 2 : 0, i = z * n + x; raw[i >> 2] |= v << ((i & 3) * 2) }
  return { id: 'dropship', name: 'The dropship', size: n, landscape: 'sky', cells: btoa(String.fromCharCode(...raw)), safe: [[...DECK]], places: [[PIT.x, PIT.z]] } as unknown as MapPicture
}

export interface ShipArt { planet: THREE.Texture; clouds: THREE.Texture }
let art: Promise<ShipArt> | null = null
export function loadShip(url: (u: string) => string = (u) => u): Promise<ShipArt> {
  const tl = new THREE.TextureLoader(), tex = async (n: string, colour: boolean) => { const t = await tl.loadAsync(url(`${TEXTURES}${n}.webp`)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t }
  return (art ??= Promise.all([tex('planet', true), tex('clouds', false)]).then(([planet, clouds]) => ({ planet, clouds })).catch((e) => { art = null; throw e }))
}

const NOISE = `
float h2(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }`
const FLAT = 'varying vec2 vP; uniform vec2 uAt; void main() { vec4 w = modelMatrix * vec4(position, 1.); vP = w.xz - uAt; gl_Position = projectionMatrix * viewMatrix * w; }'

/** s: one turn of the light */
export const TURN_S = 12
/** m from the rim the light reaches over the deck, and how high up a soldier: never his shoulders */
export const LIT = 3, LIT_HIGH = 1.05

export class SiegeShip {
  readonly root = new THREE.Group()
  /** how bright the pit is for the one who looks: 1, or 0.6 while he has to wait. It gets there in half a second */
  open = true
  private level = { value: 1 }; private t = { value: 0 }; private at = { value: new THREE.Vector2(PIT.x, PIT.z) }
  private sky: THREE.ShaderMaterial; private own: THREE.Material[] = []
  constructor(a: ShipArt) {
    const g = buildLight(), geo = (p: number[]) => { const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); return b }
    const uniforms = { uT: this.t, uLevel: this.level, uAt: this.at }
    // a heavy liquid: folds wound round the middle, pushed about by slower ones, all of it turning together
    const light = new THREE.Mesh(geo(g.light), new THREE.ShaderMaterial({ uniforms, vertexShader: FLAT, fragmentShader: `uniform float uT, uLevel; varying vec2 vP; ${NOISE}
float deep(vec2 p, float r) { p = rot(uT * ${(Math.PI * 2 / TURN_S).toFixed(5)} + (3. - r) * .85) * p; float s = uT * .05; vec2 w = vec2(vn(p * .8 + s), vn(p * .8 + vec2(5.2, 1.3) - s)) - .5; p += w * 2.1;
  float a = vn(p * vec2(1.15, 1.15) + s), b = vn(p * 2.3 - w * 1.5 + 9.); float f = 1. - abs(a * 2. - 1.); return f * .74 + (1. - abs(b * 2. - 1.)) * .26; }
void main() { float r = length(vP); float h = deep(vP, r), e = .07, hx = deep(vP + vec2(e, 0.), r) - h, hy = deep(vP + vec2(0., e), r) - h;
  float lit = clamp((hx * .8 + hy * .6) / e * .55, -1., 1.);
  float fold = smoothstep(.86, .28, h); fold = clamp(fold * .9 - lit * .42, 0., 1.);
  vec3 c = mix(vec3(.957, .969, 1.), vec3(.765, .804, .859), fold); c = mix(c, vec3(.62, .67, .74), smoothstep(.55, 1., fold) * .55);
  c = mix(c, vec3(.66, .71, .78), smoothstep(2.35, 2.99, r) * .7); // darker where it meets the wall: it lies down there
  c *= mix(.62, 1., clamp((uLevel - .6) / .4, 0., 1.)) * max(1., uLevel); gl_FragColor = vec4(pow(min(c, 1.), vec3(2.2)), 1.);
  #include <colorspace_fragment>
}` }))
    const mist = new THREE.Mesh(geo(g.mist), new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, vertexShader: FLAT, fragmentShader: `uniform float uT, uLevel; varying vec2 vP; ${NOISE}
void main() { float r = length(vP); vec2 p = rot(uT * .3) * vP; float m = vn(p * .9 + uT * .08) * .6 + vn(p * 2.1 - uT * .11) * .4; float a = smoothstep(.42, .8, m) * .34 * smoothstep(2.98, 2.3, r);
  gl_FragColor = vec4(vec3(.93, .95, 1.), a * uLevel);
  #include <colorspace_fragment>
}` }))
    mist.renderOrder = 1
    // the land below: nearly still as you walk, sliding by as the ship flies; two sheets of cloud nearer, so faster
    this.sky = new THREE.ShaderMaterial({ depthWrite: false, depthTest: false, uniforms: { uT: this.t, uLand: { value: a.planet }, uCloud: { value: a.clouds }, uView: { value: new THREE.Vector4(0, 0, 30, 20) } },
      vertexShader: 'varying vec2 vN; void main() { vN = position.xy; gl_Position = vec4(position.xy, 1., 1.); }', fragmentShader: `uniform sampler2D uLand, uCloud; uniform vec4 uView; uniform float uT; varying vec2 vN;
void main() { vec2 s = vec2(vN.x, -vN.y) * uView.zw, c = uView.xy;
  vec2 a = s + c * .04 + vec2(uT * .35, 0.), b = s + c * .10 + vec2(uT, uT * .07), d = s + c * .2 + vec2(uT * 2., -uT * .1);
  vec3 land = texture2D(uLand, a / 34.).rgb;
  float grey = dot(land, vec3(.3, .55, .15)); land = mix(vec3(grey), land, .9);
  float lo = texture2D(uCloud, b / 52.).r, shade = texture2D(uCloud, (b + vec2(-2.4, -2.9)) / 52.).r, top = texture2D(uCloud, (b + vec2(-.45, -.45)) / 52.).r, hi = texture2D(uCloud, d / 90. + .37).g;
  land *= 1. - shade * .5; vec3 o = mix(land * 1.9, vec3(.215, .28, .385), .40); // the air between
  o = mix(o, vec3(.47, .52, .585) * (1. + clamp(lo - top, -.5, .5) * .55), smoothstep(.12, .95, lo) * .74); o = mix(o, vec3(.55, .60, .67), hi * .42);
  gl_FragColor = vec4(o, 1.);
  #include <colorspace_fragment>
}` })
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
    const sky = new THREE.Mesh(q, this.sky); sky.renderOrder = -10; sky.name = 'below'; light.name = 'light'; mist.name = 'mist'
    for (const m of [sky, light, mist]) { m.frustumCulled = false; this.root.add(m) }
  }
  kit(): Kit { return buildShip() }
  /** the kit's materials, copies that the pit shines on */
  materials(m: KitMaterials): KitMaterials {
    const out = { ...m }; for (const k of ['steel', 'floor'] as const) { const was = m[k], c = was.clone(); c.onBeforeCompile = was.onBeforeCompile; c.customProgramCacheKey = was.customProgramCacheKey; this.shine(c); out[k] = c; this.own.push(c) }
    return out
  }
  /** The pit's light on a material: the deck near the rim, and whatever low down faces it. Paint above the belt stays as it is. */
  shine(m: THREE.Material): void {
    const was = m.onBeforeCompile, key = m.customProgramCacheKey()
    m.onBeforeCompile = (s, r) => {
      was.call(m, s, r); s.uniforms.uPit = this.at; s.uniforms.uPitLevel = this.level
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPitW;').replace('#include <project_vertex>', '#include <project_vertex>\n vPitW = (modelMatrix * vec4(transformed, 1.)).xyz;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPitW; uniform vec2 uPit; uniform float uPitLevel;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  { vec2 away = uPit - vPitW.xz; float r = length(away); vec3 wn = inverseTransformDirection(normal, viewMatrix); float y = vPitW.y, lit;
    if (y < .0 && r < ${PIT.r.toFixed(1)} + .02) lit = .35 + 3.4 * smoothstep(.1, -1.1, y); // the shaft's own wall
    else { float f = smoothstep(${(PIT.r + LIT).toFixed(1)}, ${PIT.r.toFixed(1)}, r); f *= f; float flatDeck = step(y, .2) * smoothstep(.6, .95, wn.y);
      float side = clamp(dot(wn, normalize(vec3(away.x, -.9, away.y))) * .9 + .15, 0., 1.);
      lit = f * (flatDeck * (y > .05 ? 1.3 : 4.6) + (1. - flatDeck) * side * 6.5 * smoothstep(${LIT_HIGH}, .12, y)); }
    totalEmissiveRadiance += (min(diffuseColor.rgb, vec3(.14)) + .012) * vec3(.93, .96, 1.06) * lit * uPitLevel; }`)
    }
    m.customProgramCacheKey = () => `${key}|pit`
  }
  /** what the camera shows: its middle, and metres from there to the edges */
  view(x: number, z: number, hw: number, hh: number): void { (this.sky.uniforms.uView.value as THREE.Vector4).set(x, z, hw, hh) }
  update(dt: number): void { this.t.value += dt; const to = this.open ? 1 : 0.6, d = dt * 0.8; this.level.value += Math.max(-d, Math.min(d, to - this.level.value)) }
  dispose(): void { for (const o of this.root.children as THREE.Mesh[]) { o.geometry.dispose(); (o.material as THREE.Material).dispose() } for (const m of this.own) m.dispose(); this.root.removeFromParent() }
}
