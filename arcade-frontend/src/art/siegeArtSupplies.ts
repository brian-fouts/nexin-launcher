// Nexin Siege: what lies in buildings (docs/art/nexin-siege.md step 6d): ammo, a frag, a smoke grenade, a pulse charge. Each
// stands in the same flat tray with a pale rim, square to the walls, and none has a speck of ochre: ochre on the floor is a
// live frag. One draw call for all, one more for their shadows.
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

export const SUPPLY_KINDS = ['ammo', 'frag', 'smoke', 'pulse'] as const
export type SupplyKind = (typeof SUPPLY_KINDS)[number]
export interface SupplyArt { parts: Record<SupplyKind, THREE.BufferGeometry>; base: THREE.MeshStandardMaterial }
export type SupplyView = { kind: SupplyKind; x: number; y: number }
/** at once on the map at most; s from the floor into the hands of who takes it, and how high those are */
export const SUPPLIES = 48, GRAB_S = 0.2
const HANDS = 1

export function assembleSupplies(root: THREE.Object3D): SupplyArt {
  const parts = {} as Record<SupplyKind, THREE.BufferGeometry>; let base: THREE.MeshStandardMaterial | null = null
  root.updateMatrixWorld(true)
  root.traverse((o) => {
    const m = o as THREE.Mesh, k = SUPPLY_KINDS.find((n) => o.name === `supply-${n}`); if (!m.isMesh || !k) return
    const g = new THREE.BufferGeometry(), from = m.geometry.index ? m.geometry : null
    for (const a of ['position', 'normal', 'uv']) g.setAttribute(a, m.geometry.getAttribute(a).clone())
    g.setIndex(from ? from.index!.clone() : Array.from({ length: m.geometry.getAttribute('position').count }, (_, i) => i)); parts[k] = g.applyMatrix4(m.matrixWorld); base = m.material as THREE.MeshStandardMaterial
  })
  for (const k of SUPPLY_KINDS) if (!parts[k]) throw new Error(`supplies.glb has no ${k}`)
  return { parts, base: base! }
}
let cache: Promise<SupplyArt> | null = null
export function loadSupplies(url: (p: string) => string = (p) => p): Promise<SupplyArt> { return (cache ??= new GLTFLoader().loadAsync(url('/models/siege/supplies.glb')).then((g) => assembleSupplies(g.scene)).catch((e) => { cache = null; throw e })) }

type Item = { i: number; x: number; z: number; to: { x: number; z: number } | null; t: number }
export class SiegeSupplies {
  readonly root: THREE.BatchedMesh
  private of = new Map<string, Item>(); private kind: string[] = []; private shape: Record<SupplyKind, number>; private free: number[] = []
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private s = new THREE.Vector3()
  constructor(art: SupplyArt) {
    const all = SUPPLY_KINDS.map((k) => art.parts[k]), sum = (f: (g: THREE.BufferGeometry) => number) => all.reduce((n, g) => n + f(g), 0), mat = art.base.clone(); mat.metalness = 0.3; mat.roughness = 1; mat.side = THREE.FrontSide
    this.root = new THREE.BatchedMesh(SUPPLIES, sum((g) => g.getAttribute('position').count), sum((g) => g.index!.count), mat); this.root.castShadow = this.root.receiveShadow = true; this.root.frustumCulled = false; this.root.visible = false
    this.shape = Object.fromEntries(SUPPLY_KINDS.map((k) => [k, this.root.addGeometry(art.parts[k])])) as Record<SupplyKind, number>
    for (let i = 0; i < SUPPLIES; i++) { const n = this.root.addInstance(this.shape.ammo); this.root.setVisibleAt(n, false); this.free.unshift(n) }
  }
  get count(): number { return this.of.size }
  /** It lies there, as often as you like: it is simply there, nobody ever sees one come. */
  set(id: string, v: SupplyView): void {
    let o = this.of.get(id); if (o?.to) return
    if (!o) { const i = this.free.pop(); if (i === undefined) return; o = { i, x: NaN, z: NaN, to: null, t: 0 }; this.of.set(id, o); this.root.setVisibleAt(i, true); this.root.visible = true }
    if (this.kind[o.i] !== v.kind) { this.kind[o.i] = v.kind; this.root.setGeometryIdAt(o.i, this.shape[v.kind]) }
    if (o.x !== v.x || o.z !== v.y) { o.x = v.x; o.z = v.y; this.place(o, 0) }
  }
  /** Somebody standing at (x, y) takes it: up into his hands, and it is gone. */
  take(id: string, x: number, y: number): void { const o = this.of.get(id); if (o && !o.to) o.to = { x, z: y } }
  /** It isn't there any more, or nobody knows. One that is being taken finishes that. */
  gone(id: string): void { const o = this.of.get(id); if (o && !o.to) this.drop(id, o) }
  private drop(id: string, o: Item): void { this.root.setVisibleAt(o.i, false); this.free.push(o.i); this.of.delete(id); this.root.visible = this.of.size > 0 }
  private place(o: Item, k: number): void {
    const e = k * k * (3 - 2 * k), to = o.to ?? o
    this.root.setMatrixAt(o.i, this.m.compose(this.p.set(o.x + (to.x - o.x) * e, HANDS * e, o.z + (to.z - o.z) * e), this.q, this.s.setScalar(1 - 0.65 * e)))
  }
  update(dt: number): void { for (const [id, o] of this.of) if (o.to) { o.t += dt; if (o.t >= GRAB_S) this.drop(id, o); else this.place(o, o.t / GRAB_S) } }
  clear(): void { for (const [id, o] of this.of) this.drop(id, o) }
  dispose(): void { this.root.dispose(); (this.root.material as THREE.Material).dispose() }
}
