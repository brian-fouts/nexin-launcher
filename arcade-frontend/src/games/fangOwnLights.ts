// Of Fire and Fang, LS-R13 for the animals: their coat is a shader of its own library and takes the four point lights as they are,
// also behind a building. In a match each animal therefore gets its own copy of the lights' values, the cut ones dark. The
// Menagerie never asks for one, so nothing changes there.
import * as THREE from 'three'

// Every mesh with this coat in the scene needs one: three.js uploads the lights once per shader program, so one without would
// keep the values of the animal drawn before it.
/** Seconds a light takes to go out or come back on an animal that crosses a shadow's edge. */
export const OWN_LIGHT_S = 0.15
type LightValue = { color: THREE.Color; position: THREE.Vector3; distance: number; decay: number }
type LightsUniform = { value: LightValue[]; needsUpdate?: boolean }

export class OwnLights {
  /** By light, in the scene's order: 1 as it is, 0 out. */
  readonly share: number[] = []
  private shared: LightValue[] | null = null
  private readonly own: LightValue[] = []

  /** `mesh` drawn with the lit ShaderMaterial `m`. */
  constructor(mesh: THREE.Object3D, m: THREE.ShaderMaterial) {
    const u = m.uniforms.pointLights as LightsUniform | undefined
    if (!u) return
    // three.js uploads the lights once for all that share a program; here each has its own, so never skip them
    Object.defineProperty(u, 'needsUpdate', { get: () => true, set: () => {}, configurable: true })
    const before = mesh.onBeforeRender
    mesh.onBeforeRender = (...a) => { before.apply(mesh, a); this.put(u) }
  }

  /** Eases every light toward dark where `cut` says a building stands between it and the spot (x, y); `dt` 0: at once. */
  step(cut: (i: number, x: number, y: number) => boolean, x: number, y: number, n: number, dt: number) {
    for (let i = 0; i < n; i++) {
      const to = cut(i, x, y) ? 0 : 1, at = this.share[i] ?? to, by = dt / OWN_LIGHT_S
      this.share[i] = dt > 0 ? (at < to ? Math.min(to, at + by) : Math.max(to, at - by)) : to
    }
  }

  /** Just before the draw: this frame's shared values, each colour by its share. three.js sets its own list again when it
   *  (re)builds the material, so the shared one is whatever stands there that isn't ours. */
  private put(u: LightsUniform) {
    if (u.value !== this.own) this.shared = u.value
    const all = this.shared
    if (!all) return
    this.own.length = all.length
    for (let i = 0; i < all.length; i++) {
      const s = all[i], o = (this.own[i] ??= { ...s, color: new THREE.Color() })
      o.position = s.position; o.distance = s.distance; o.decay = s.decay
      o.color.copy(s.color).multiplyScalar(this.share[i] ?? 1)
    }
    u.value = this.own
  }
}
