// The ground of The Diggings in three.js (docs/art/nexin-siege.md "What the map lacks"): the base kit's ground material, which
// on the flat paints soft earth or a cracked crust from the map's picture (siegeKitEarth.ts) and breaks the crust off in
// shards where the two meet; pits and the trenches beside causeways are left out of it. No triangle and no draw call is
// added. And the prints that boots leave in soft earth.
import * as THREE from 'three'
import { MASK, REACH, TRENCH, groundMask, setPit, type Land } from './siegeKitEarth'
import { TEXTURES, type KitMaterials } from './siegeKit'

export type EarthArt = { soft: THREE.Texture; softN: THREE.Texture; firm: THREE.Texture; firmN: THREE.Texture }
export async function loadEarth(url: (u: string) => string = (u) => u): Promise<EarthArt> {
  const tl = new THREE.TextureLoader(), tex = async (n: string, colour: boolean) => { const t = await tl.loadAsync(url(`${TEXTURES}${n}.webp`)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t }
  const [soft, softN, firm, firmN] = await Promise.all([tex('soft', true), tex('soft-n', false), tex('firm', true), tex('firm-n', false)])
  return { soft, softN, firm, firmN }
}
/** m: a boot sinks this far in soft earth */
export const SINK_IN = 0.03
/** A shimmer over this ground: how much of its bend and light shows on the pale crust, and the most it may change a place (of
 *  1, as the eye sees it), so a dark crack that slides over pale stone stays as quiet as the rest. */
const SHIM = { bend: '.6', light: '.5', soft: '.152', crust: '.135' } as const

/** The ground of one map. Draw the map with `kit`, and whatever lies in a pit with the plain kit: `kit` leaves out all that is
 *  flat at the ground's height there. */
export class SiegeEarth {
  readonly kit: KitMaterials
  private data: Uint8Array; private mask: THREE.DataTexture
  constructor(readonly land: Land, mats: KitMaterials, readonly art: EarthArt) {
    const n = land.size * MASK
    this.data = groundMask(land); this.mask = new THREE.DataTexture(this.data as Uint8Array<ArrayBuffer>, n, n); this.mask.magFilter = this.mask.minFilter = THREE.LinearFilter; this.mask.needsUpdate = true
    this.kit = { ...mats, ground: this.paint(mats.ground, true), floor: this.paint(mats.floor, false) }
  }
  private paint(from: THREE.Material, earth: boolean): THREE.Material {
    const m = from.clone(), first = from.onBeforeCompile, u = { uMask: { value: this.mask }, uSoft: { value: this.art.soft }, uSoftN: { value: this.art.softN }, uFirm: { value: this.art.firm }, uFirmN: { value: this.art.firmN } }, size = this.land.size.toFixed(1)
    m.onBeforeCompile = (s, r) => {
      first.call(from, s, r); Object.assign(s.uniforms, u)
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying float vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vAt = (modelMatrix * vec4(position, 1.)).xyz; vUp = normal.y;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vAt; varying float vUp; uniform sampler2D uMask;${earth ? ' uniform sampler2D uSoft, uSoftN, uFirm, uFirmN;' : ''}`)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
 vec2 eM = vAt.xz / ${size}, eOut = max(-vAt.xz, vAt.xz - ${size}); float eFar = max(max(eOut.x, eOut.y), 0.); bool eFlat = vUp > .9 && abs(vAt.y + ${earth ? '.03' : '.0'}) < .012 && eM.x > 0. && eM.x < 1. && eM.y > 0. && eM.y < 1.;
 vec4 eK = texture2D(uMask, eM); float eWay = (eK.b - .5) * ${(REACH.cut * 2).toFixed(1)};
 if (eFlat && (eK.g < .5${earth ? ` || (eWay > -.02 && eWay < ${TRENCH.toFixed(2)})` : ''})) discard;`)
      if (!earth) return
      const bent = s.fragmentShader.includes('shimPx') // the land's shimmer (siegeKitShimmer.ts) bends these pictures too, by as many pixels; the crust's own edge stays where it is, and on the pale crust, with its dark cracks, they bend and light less
      s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
 vec2 eUv = vec2(vAt.x, -vAt.z) * .1, eUx = dFdx(eUv), eUy = dFdy(eUv); vec3 eFn = texture2D(uFirmN, eUv).xyz, eSn = texture2D(uSoftN, eUv).xyz; float eD = (eK.r - .5) * ${(REACH.crust * 2).toFixed(1)};
 // each shard of the crust breaks off in its own turn; just beside it the earth lies in its shade, and its rim is lit
 float eCrust = smoothstep(-.02, .02, eD + (eFn.b - .5) * .62), eOver = smoothstep(-.02, .02, (texture2D(uMask, eM - vec2(.05, .06) / ${size}).r - .5) * ${(REACH.crust * 2).toFixed(1)} + (texture2D(uFirmN, eUv - vec2(.005, -.006)).b - .5) * .62);

 float eOn = eFlat ? 1. : eFar > 0. && vMapUv.x > 40. ? 1. - smoothstep(-.12, .12, eFar / 7. - .5 + (eSn.b - .5) * .9) : 0.; if (eOn > 0.) { vec3 eC = mix(texture2D(uSoft, eUv).rgb * .80 * mix(1., .42, eOver * step(eFar, 0.)), texture2D(uFirm, eUv).rgb * 1.05 * mix(1.28, 1., eOver), eCrust); ${bent ? `
  if (shimLight != 1. || shimPx != vec2(0.)) { // the bent pictures, read only here; the bumps stay, or their light would jump
   vec2 eB = eUv + (eUx * shimPx.x + eUy * shimPx.y) * mix(1., ${SHIM.bend}, eCrust);
   vec3 eBC = mix(textureGrad(uSoft, eB, eUx, eUy).rgb * .80 * mix(1., .42, eOver * step(eFar, 0.)), textureGrad(uFirm, eB, eUx, eUy).rgb * 1.05 * mix(1.28, 1., eOver), eCrust) * max(0., mix(1., shimLight, mix(1., ${SHIM.light}, eCrust)));
   vec3 eS0 = sqrt(eC), eS1 = eS0 + clamp(sqrt(eBC) - eS0, -mix(${SHIM.soft}, ${SHIM.crust}, eCrust), mix(${SHIM.soft}, ${SHIM.crust}, eCrust)); eC = eS1 * eS1;
  }
  ` : ''}diffuseColor.rgb = mix(diffuseColor.rgb, eC * (eFlat ? vColor.rgb : vec3(1.)), eOn); }`)
        .replace('#include <normal_fragment_maps>', `if (eFlat) { vec2 eS = mix((eSn.xy * 2. - 1.) * 1.15, (eFn.xy * 2. - 1.) * 1.1, eCrust); normal = normalize((viewMatrix * vec4(eS.x, 1., -eS.y, 0.)).xyz); } else {
#include <normal_fragment_maps>
}`)
    }
    m.customProgramCacheKey = () => `${from.customProgramCacheKey()} earth ${earth} ${size}`
    return m
  }
  /** a hole in the ground and the floor at (x, z), or none (r = 0) */
  pit(x: number, z: number, r: number): void { setPit(this.data, this.land.size, x, z, r); this.mask.needsUpdate = true }
  /** m into soft earth, below 0 on the crust; metal counts as crust */
  depth(x: number, z: number): number {
    const a = Math.floor(x), b = Math.floor(z), n = this.land.size
    if (a < 0 || b < 0 || a >= n || b >= n || this.land.metal(a, b)) return -REACH.crust
    return -(this.data[(Math.min(n * MASK - 1, Math.floor(z * MASK)) * n * MASK + Math.min(n * MASK - 1, Math.floor(x * MASK))) * 4] / 255 - 0.5) * 2 * REACH.crust
  }
  dispose(): void { this.mask.dispose(); this.kit.ground.dispose(); this.kit.floor.dispose() }
}

/** s a print stays, and how many there are at most: 24 men running for 4 s */
export const PRINT_S = 4, PRINTS = 560
/** Boot prints in soft earth: one draw call, two triangles each. */
export class SoftPrints {
  readonly mesh: THREE.Mesh
  private at: THREE.InstancedBufferAttribute; private born: THREE.InstancedBufferAttribute; private i = 0; private t = 0; private n = 0; private u = { uT: { value: 0 } }
  constructor() {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, -1, 0, -1], 3))
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(PRINTS * 4), 4); this.born = new THREE.InstancedBufferAttribute(new Float32Array(PRINTS).fill(-99), 1); g.setAttribute('at', this.at); g.setAttribute('born', this.born); g.instanceCount = 0
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.u, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      vertexShader: 'attribute vec4 at; attribute float born; uniform float uT; varying vec2 vP; varying float vA; void main() { float c = cos(at.z), s = sin(at.z); vec2 q = vec2(position.x * .10, position.z * .19); vP = vec2(position.x, position.z); vA = at.w * (1. - smoothstep(2.2, 4., uT - born)); gl_Position = projectionMatrix * viewMatrix * vec4(at.x + q.x * c + q.y * s, -.022, at.y - q.x * s + q.y * c, 1.); }',
      // the sole and the heel pressed in dark, a crumb of lighter earth pushed up round them
      fragmentShader: 'varying vec2 vP; varying float vA; void main() { float a = length((vP - vec2(0., .32)) * vec2(1.35, 1.75)), b = length((vP + vec2(0., .62)) * vec2(1.6, 3.)), d = min(a, b), k = 1. - smoothstep(.72, .86, d), rim = smoothstep(.8, .92, d) * (1. - smoothstep(.95, 1.15, d)); if (k + rim < .02) discard; gl_FragColor = vec4(mix(vec3(.125, .088, .066), vec3(.021, .0135, .009), k), vA * max(k * .85, rim * .22));\n#include <colorspace_fragment>\n}',
    })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.visible = false
  }
  /** a boot comes down at (x, z), pointing along `yaw` (0 south) */
  step(x: number, z: number, yaw: number, strong = 1): void { const i = this.i++ % PRINTS; this.at.setXYZW(i, x, z, yaw, strong); this.born.setX(i, this.t); this.at.needsUpdate = this.born.needsUpdate = true; this.n = Math.min(PRINTS, this.n + 1); (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = this.n; this.mesh.visible = true }
  update(dt: number): void { this.t += dt; this.u.uT.value = this.t; if (this.n && this.t - this.born.getX((this.i - 1) % PRINTS) > PRINT_S) { this.n = this.i = 0; this.mesh.visible = false } }
  clear(): void { this.n = this.i = 0; this.mesh.visible = false; this.born.array.fill(-99) }
  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.removeFromParent() }
}
