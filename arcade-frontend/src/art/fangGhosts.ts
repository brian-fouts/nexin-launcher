// Of Fire and Fang: a town plan's missing pieces, marked out flat on the ground as a builder would with pale cord (brief
// docs/art/of-fire-and-fang-plans.md section 3, cto TP-R22, R23). Humans only: whoever has no plan has none of this, and
// no plan is in here; the pieces come in as data. One mesh, one unlit material, one draw call: flat lines 6 cm above the
// ground, no shadow, no depth write, no ring, nothing that moves. Told apart by outline alone.
//
// A piece's own frame is the building kit's: +x along a wall, +z the side `f` faces (a wall's and gate's inside).
// Shared copy: arcade-frontend/src/art/fangGhosts.ts (scripts/tests/test_shared_art.sh).
import * as THREE from 'three'

export type GhostKind = 'wall' | 'gate' | 'watchtower' | 'brazier' | 'torch' | 'bell' | 'forge'
export const GHOST_KINDS: GhostKind[] = ['wall', 'gate', 'watchtower', 'brazier', 'torch', 'bell', 'forge']
/** One piece of the plan in scene metres (x, z its middle), `f` its facing in quarter turns. `stands`: already there, or
 *  a building site on it: nothing is drawn for it, but the lines beside it still run up to it. `next`: built next. */
export interface GhostPiece { kind: GhostKind; x: number; z: number; f: number; stone?: boolean; stands?: boolean; next?: boolean }

/** Cord width (m): plain, a stone piece's, and how much wider the next piece's is; metres above the ground. */
export const CORD = { wood: 0.08, stone: 0.12, next: 1.5, up: 0.06 } as const
/** How much paler than the ground under it the cord is, on screen (bone by day, cold grey by moon), [plain, next]. A fixed
 *  step and not a see-through paint: an unlit paint that is right in the noon sun is 3 times the ground in shade and shines
 *  by night. The step is clear in sun, shade and moonlight, and weakest where a torch already lights the grass. */
export const CORD_STEP = { day: [[0.225, 0.21, 0.175], [0.33, 0.305, 0.25]], night: [[0.1, 0.082, 0.08], [0.138, 0.115, 0.112]] } as const
/** Triangle limits: a piece, and a whole plan (TP-R22). */
export const GHOST_TRIS = { piece: 40, plan: 4000 } as const

const DIR: [number, number][] = [[1, 0], [0, -1], [-1, 0], [0, 1]] // local +x of yaw f x 90 deg, in (x, z)
const quarter = (f: number) => ((Math.round(f) % 4) + 4) % 4
const at = (x: number, z: number) => `${Math.round(x * 4)},${Math.round(z * 4)}`
type P2 = [number, number]
type Quad = [P2, P2, P2, P2]

/** Flat shapes in a piece's own frame. Nothing overlaps: the lines are see-through, and a crossing would show brighter. */
class Pen {
  readonly quads: Quad[] = []
  constructor(readonly w: number) {}
  /** A line from a to b (its middle), cut into `n`, so it follows the ground. */
  line(a: P2, b: P2, w = this.w, n = 1) {
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), nx = (-dz / l) * w / 2, nz = (dx / l) * w / 2
    for (let i = 0; i < n; i++) {
      const p = (t: number, s: number): P2 => [a[0] + dx * t + nx * s, a[1] + dz * t + nz * s]
      this.quads.push([p(i / n, -1), p((i + 1) / n, -1), p((i + 1) / n, 1), p(i / n, 1)])
    }
  }
  /** A box's outline, its lines inside the box: two whole sides along x, two between them. */
  frame(x0: number, z0: number, x1: number, z1: number, nx = 1, nz = 1) {
    const h = this.w / 2
    for (const z of [z0 + h, z1 - h]) this.line([x0, z], [x1, z], this.w, nx)
    for (const x of [x0 + h, x1 - h]) this.line([x, z0 + this.w], [x, z1 - this.w], this.w, nz)
  }
  box(x0: number, z0: number, x1: number, z1: number) { this.quads.push([[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) }
}

const HALF = 0.3 // half a wall's thickness
/** What lies past a wall's or gate's end: nothing, the row going on, or a wall across it `reach` metres off. */
type Past = { on: 'open' | 'row' | 'cross'; reach: number }

function wall(p: Pen, ends: [Past, Past]) {
  const w = p.w, [a, b] = ends, x0 = -2 - a.reach, x1 = 2 + b.reach
  for (const z of [-HALF + w / 2, HALF - w / 2]) p.line([x0, z], [x1, z], w, 4)
  // the end lines: half a line each where the row goes on, none where the bar runs into another
  for (const [e, x, s] of [[a, x0, 1], [b, x1, -1]] as const) {
    if (e.on === 'cross') continue
    const t = e.on === 'row' ? w / 2 : w
    p.line([x + (s * t) / 2, -HALF + w], [x + (s * t) / 2, HALF - w], t)
  }
}
function gate(p: Pen, ends: [Past, Past], stone: boolean) {
  const o = stone ? 0.8 : 0.4, h = o / 2
  for (const [e, s] of [[ends[0], -1], [ends[1], 1]] as const) {
    const x = s * (2 - h)
    p.frame(x - h, -h, x + h, h)
    if (e.on === 'cross') for (const z of [-HALF + p.w / 2, HALF - p.w / 2]) p.line([s * 2, z], [s * (2 + e.reach), z])
    // the leaf, hinged at the post's inner face, half open inward
    const leaf = 2 - o, c = Math.SQRT1_2, hx = s * (2 - o - p.w), z = Math.max(0, h - 0.2)
    p.line([hx, z], [hx - s * leaf * c, z + leaf * c], p.w * 1.25, 2)
  }
}
function tower(p: Pen) {
  const r = 1.5, i = r - p.w * (1 + Math.SQRT1_2 / 2) // the braces end on the frame's inner corners
  p.frame(-r, -r, r, r, 3, 3)
  p.line([-i, -i], [i, i], p.w, 3)
  const m = (p.w / 2) * Math.SQRT1_2 // the other one, in halves up to the first
  for (const s of [1, -1]) p.line([s * i, -s * i], [s * m, -s * m], p.w, 2)
}
function brazier(p: Pen) {
  const r = 0.6 / Math.cos(Math.PI / 8), k = r - p.w / Math.cos(Math.PI / 8)
  const v = (q: number, i: number): P2 => { const a = ((i + 0.5) * Math.PI) / 4; return [q * Math.cos(a), q * Math.sin(a)] }
  for (let i = 0; i < 8; i++) p.quads.push([v(k, i), v(k, i + 1), v(r, i + 1), v(r, i)])
  for (let i = 0; i < 3; i++) { const a = Math.PI / 2 + (i * 2 * Math.PI) / 3, c = Math.cos(a), s = Math.sin(a), q = p.w * 0.3; p.line([q * c, q * s], [(0.6 - p.w) * c, (0.6 - p.w) * s]) }
}
function bell(p: Pen) {
  for (const s of [1, -1]) p.box(s * 0.8 - 0.125, -0.125, s * 0.8 + 0.125, 0.125)
  p.line([-0.675, 0], [0.675, 0], p.w, 2)
  p.line([0, p.w / 2], [0, 0.55])
}
function forge(p: Pen) {
  const r = 1.75, i = r - p.w
  p.frame(-r, -r, r, r, 3, 3)
  p.box(-i, -i, -i + 1.15, -i + 1.15) // the hearth
  p.box(-0.2, 0.15, 0.75, 0.45) // the anvil
}

/** One piece's flat shapes in its own frame. */
function shapes(g: GhostPiece, ends: [Past, Past]): Quad[] {
  const stone = !!g.stone, p = new Pen((stone && (g.kind === 'wall' || g.kind === 'gate') ? CORD.stone : CORD.wood) * (g.next ? CORD.next : 1))
  if (g.kind === 'wall') {
    wall(p, ends)
    if (stone) for (const x of [-1, 0, 1]) p.line([x, -HALF + p.w], [x, HALF - p.w]) // four blocks
  } else if (g.kind === 'gate') gate(p, ends, stone)
  else if (g.kind === 'watchtower') tower(p)
  else if (g.kind === 'brazier') brazier(p)
  else if (g.kind === 'torch') { const r = 0.35 * (g.next ? 1.2 : 1); p.quads.push([[r, 0], [0, r], [-r, 0], [0, -r]]) }
  else if (g.kind === 'bell') bell(p)
  else forge(p)
  return p.quads
}

/** The outlines of the pieces that don't stand yet, as one flat geometry on the ground (`ground`: scene x, z -> height). */
export function ghostOutlines(pieces: readonly GhostPiece[], ground: (x: number, z: number) => number): THREE.BufferGeometry {
  const cells = new Map<string, GhostPiece>()
  const row = (g: GhostPiece) => g.kind === 'wall' || g.kind === 'gate'
  for (const g of pieces) if (row(g)) for (const s of [1, -1]) { const u = DIR[quarter(g.f)]; cells.set(at(g.x + s * u[0], g.z + s * u[1]), g) }
  const past = (g: GhostPiece, s: 1 | -1): Past => {
    const u = DIR[quarter(g.f)], x = g.x + 3 * s * u[0], z = g.z + 3 * s * u[1], n = cells.get(at(x, z))
    if (!n || n === g) return { on: 'open', reach: 0 }
    if ((quarter(n.f) - quarter(g.f)) % 2 === 0) return { on: 'row', reach: 0 }
    return n.kind === 'wall' ? { on: 'cross', reach: 1 - HALF } : { on: 'open', reach: 0 }
  }
  const pos: number[] = [], next: number[] = [], index: number[] = []
  for (const g of pieces) {
    if (g.stands) continue
    const [ux, uz] = DIR[quarter(g.f)], [wx, wz] = DIR[quarter(g.f - 1)]
    const ends: [Past, Past] = row(g) ? [past(g, -1), past(g, 1)] : [{ on: 'open', reach: 0 }, { on: 'open', reach: 0 }]
    for (const q of shapes(g, ends)) {
      const n = pos.length / 3
      for (const [a, b] of q) { const x = g.x + a * ux + b * wx, z = g.z + a * uz + b * wz; pos.push(x, ground(x, z) + CORD.up, z); next.push(g.next ? 1 : 0) }
      index.push(n, n + 2, n + 1, n, n + 3, n + 2)
    }
  }
  const o = new THREE.BufferGeometry()
  o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  o.setAttribute('aNext', new THREE.Float32BufferAttribute(next, 1))
  o.setIndex(index)
  return o
}

/** The cord: the ground plus its step, straight on the canvas (no light, no tone mapping), day to night by `fNight`. */
function cordMaterial(): THREE.ShaderMaterial {
  const v = (a: readonly number[]) => `vec3(${a.map((x) => x.toFixed(3)).join(', ')})`, { day, night } = CORD_STEP
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, // ground + step
    uniforms: { fNight: { value: 0 } },
    vertexShader: 'attribute float aNext; varying float vNext; void main(){ vNext = aNext; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float fNight; varying float vNext;
      void main(){ gl_FragColor = vec4(mix(mix(${v(day[0])}, ${v(day[1])}, vNext), mix(${v(night[0])}, ${v(night[1])}, vNext), fNight), 1.0); }`,
  })
}

/** The plan's ghosts in a scene: feed it the whole plan (nothing: nothing is drawn), rebuilt only when that changes. */
export class PlanGhosts {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  /** How often the lines were rebuilt, for tests. */
  builds = 0
  private key = ''
  constructor(private readonly ground: (x: number, z: number) => number) {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), cordMaterial())
    this.mesh.castShadow = this.mesh.receiveShadow = false
    this.mesh.matrixAutoUpdate = false
    this.mesh.renderOrder = 1 // under the selection rings
    this.mesh.visible = false
  }
  set(pieces: readonly GhostPiece[] | null) {
    const key = pieces?.map((g) => `${g.kind}${g.x},${g.z},${g.f}${g.stone ? 's' : ''}${g.stands ? 'b' : ''}${g.next ? 'n' : ''}`).join(';') ?? ''
    if (key === this.key) return
    this.key = key; this.builds++
    this.mesh.geometry.dispose()
    this.mesh.geometry = pieces ? ghostOutlines(pieces, this.ground) : new THREE.BufferGeometry()
    this.mesh.visible = !!this.mesh.geometry.index?.count
  }
  /** How far into the night the scene's own day curve is (Look.night), 0 to 1. */
  setNight(night: number) { this.mesh.material.uniforms.fNight.value = night }
  get tris() { return (this.mesh.geometry.index?.count ?? 0) / 3 }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose() }
}
