// The arrow the Menagerie archer draws and looses (menagerieProps.ts) and the one that flies and sticks in Shroom
// World's ground (arcade-frontend src/art/arrowProp.ts is the shared copy: scripts/tests/test_shared_art.sh keeps them
// identical). Built in code: a wooden shaft, a steel head and three small natural feathers, drab grey-brown with darker
// bars like a goose or turkey feather (docs/art/shroom-world.md "Step 8: real arrows": no red, it read as a pennant).
import * as THREE from 'three'

/** The feather's colours: drab grey-brown with darker bars (brief step 8). */
export const FEATHER = '#8a7a66', FEATHER_BAR = '#4a3f35'
/** A vane: 5 cm long, 9 mm tall at its peak, its rear end at z = VANE_REAR (just ahead of the nock). */
export const VANE_LEN = 0.05, VANE_H = 0.009, VANE_REAR = 0.035
/** The vane's height along its length (u = 0 at the rear, 1 at the front): swept back, its peak behind the middle, the
 *  trailing edge a bit lower and the front running down into the shaft. */
const vaneHeight = (u: number) => VANE_H * (u < 0.3 ? 0.7 + 0.3 * (u / 0.3) : Math.pow((1 - u) / 0.7, 0.8))
/** Which of the vane's 7 strips are the darker bars (rear to front): three bars. */
const BARS = [false, true, false, true, false, true, false]

/** One feather as a strip of quads standing out from the shaft along +x (flat-coloured bars: vertex colours). */
function vaneGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = []
  const light = new THREE.Color(FEATHER), dark = new THREE.Color(FEATHER_BAR)
  const r = 0.004 // grows from the shaft's surface
  const n = BARS.length
  for (let i = 0; i < n; i++) {
    const u0 = i / n, u1 = (i + 1) / n
    const z0 = VANE_REAR + u0 * VANE_LEN, z1 = VANE_REAR + u1 * VANE_LEN
    const h0 = vaneHeight(u0), h1 = vaneHeight(u1)
    // the outer edge leans back a little more than the root (swept): the tip of each strip sits 1.5 mm further back
    const quad = [[r, z0], [r + h0, z0 - 0.0015 * h0 / VANE_H], [r + h1, z1 - 0.0015 * h1 / VANE_H], [r, z1]]
    for (const k of [0, 1, 2, 0, 2, 3]) pos.push(quad[k][0], 0, quad[k][1])
    const c = BARS[i] ? dark : light
    for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.computeVertexNormals()
  return g
}

/** One geometry and material set for every arrow (tech A1: a shot used to build 3 geometries and 3 materials it never
 *  freed): made on first use, shared by every `makeArrow()`. Never dispose them from an arrow (three re-uploads a
 *  disposed buffer on its next draw, so a page that disposes its whole stage on a switch stays correct). */
let parts: { shaft: THREE.BufferGeometry; head: THREE.BufferGeometry; vane: THREE.BufferGeometry
  wood: THREE.Material; steel: THREE.Material; fletch: THREE.Material } | null = null
export function arrowParts() {
  return parts ??= {
    shaft: new THREE.CylinderGeometry(0.004, 0.004, 0.72, 6).rotateX(Math.PI / 2).translate(0, 0, 0.36),
    head: new THREE.ConeGeometry(0.011, 0.05, 4).rotateX(Math.PI / 2).translate(0, 0, 0.745),
    vane: vaneGeometry(),
    wood: new THREE.MeshStandardMaterial({ color: '#a07a4e', roughness: 0.7 }),
    steel: new THREE.MeshStandardMaterial({ color: '#5d6166', roughness: 0.35, metalness: 0.8 }),
    fletch: new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }),
  }
}

/** A 77 cm arrow along +z: its nock at the origin, the head at +z. One Group and 5 Meshes over the shared parts. */
export function makeArrow(): THREE.Group {
  const p = arrowParts()
  const g = new THREE.Group()
  const shaft = new THREE.Mesh(p.shaft, p.wood)
  shaft.name = 'shaft'
  const head = new THREE.Mesh(p.head, p.steel)
  head.name = 'head'
  for (let k = 0; k < 3; k++) {
    const vane = new THREE.Mesh(p.vane, p.fletch)
    vane.name = 'vane'
    vane.rotation.z = (k / 3) * Math.PI * 2
    g.add(vane)
  }
  g.add(shaft, head)
  g.traverse((o) => { o.castShadow = true })
  return g
}
