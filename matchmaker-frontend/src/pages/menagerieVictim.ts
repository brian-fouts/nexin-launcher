// The Menagerie's victim body (Of Fire and Fang 6.1, art-director round 1): a creature's feed / drag / cover buttons
// show the body they act on. The body is `spec.model` held in its die end pose, lying in front of the creature with its
// feet away; feed keeps its neck under the creature's head and pales it (fangBodies drained look + neck stain); drag
// holds its neck at the creature's hand grip every frame (hand-to-body 0); cover lays it at the hands and sinks it away
// over the last 2 s. It stays hidden for every other button. Loaded only for creatures with a `victim`.
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { drainAt, drainBody, neckStain, sinkAt, type DrainU } from './fangBodies'
import type { VictimSpec } from './menagerieLogic'

type Kind = 'feed' | 'drag' | 'cover'
const V = () => new THREE.Vector3()

export class VictimRig {
  readonly object = new THREE.Group()
  private body = new THREE.Group()
  private neck: THREE.Object3D
  private stain = neckStain()
  private drain: DrainU
  private yaw0: number // the posed body's feet direction (radians, model space)
  private kind: Kind | null = null
  private t = 0
  private len = 1
  private fed = 0
  private s = { a: V(), b: V(), c: V(), n: V() }

  private constructor(scene: THREE.Object3D, clips: THREE.AnimationClip[], private spec: VictimSpec) {
    // the height of its own Menagerie entry, measured standing
    scene.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(scene, true) // precise: the skinned shape (as CharacterActor)
    scene.scale.multiplyScalar(spec.height / Math.max(0.1, box.max.y - box.min.y))
    const die = clips.find((c) => c.name === 'die')
    if (die) { const mx = new THREE.AnimationMixer(scene); mx.clipAction(die).play(); mx.setTime(die.duration - 1e-3) } // the end pose, kept
    scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.frustumCulled = false } })
    this.drain = drainBody(scene)
    this.body.add(scene)
    this.object.add(this.body, this.stain)
    this.object.visible = false
    let neck: THREE.Object3D | undefined, feet: THREE.Object3D[] = []
    scene.traverse((o) => { if (/Neck$/.test(o.name)) neck = o; if (/(Left|Right)Foot$/.test(o.name)) feet.push(o) })
    this.neck = neck ?? scene
    // lay it on the ground, then find which way its feet lie from its neck
    this.body.updateMatrixWorld(true)
    const low = new THREE.Box3().setFromObject(scene, true).min.y
    scene.position.y -= low
    this.body.updateMatrixWorld(true)
    const n = this.neck.getWorldPosition(V()), f = feet.reduce((acc, o) => acc.add(o.getWorldPosition(V())), V()).multiplyScalar(1 / Math.max(1, feet.length))
    this.yaw0 = Math.atan2(f.x - n.x, f.z - n.z)
    this.stain.visible = false
  }

  static async load(url: string, spec: VictimSpec): Promise<VictimRig> {
    const g = await new GLTFLoader().loadAsync(url)
    return new VictimRig(g.scene, g.animations, spec)
  }

  /** A button started: shows the body for its kind (`len` = the clip's seconds). */
  start(button: string, len: number) {
    const k = this.spec.buttons[button] ?? null
    this.kind = k; this.t = 0; this.len = len
    this.object.visible = !!k
  }

  /** Per frame, after the creature's mixer: places the body against the creature's head / hands. */
  update(dt: number, actor: THREE.Object3D) {
    if (!this.kind) return
    this.t += dt
    const { a, b, c, n } = this.s
    actor.updateMatrixWorld(true)
    let head: THREE.Object3D | undefined, lh: THREE.Object3D | undefined, rh: THREE.Object3D | undefined
    actor.traverse((o) => { if (/Head$/.test(o.name)) head = o; else if (/LeftHand$/.test(o.name)) lh = o; else if (/RightHand$/.test(o.name)) rh = o })
    if (!head || !lh || !rh) return
    const hands = lh.getWorldPosition(a).add(rh.getWorldPosition(b)).multiplyScalar(0.5)
    const fwd = c.set(0, 0, 1).applyQuaternion(actor.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize()
    // feet away from the creature: the body's feet direction turned onto the creature's facing
    this.body.rotation.y = Math.atan2(fwd.x, fwd.z) - this.yaw0
    this.body.position.set(0, 0, 0)
    this.body.updateMatrixWorld(true)
    const neck0 = this.neck.getWorldPosition(n)
    const ground = actor.getWorldPosition(b).y
    if (this.kind === 'drag') this.body.position.copy(hands).sub(neck0) // the neck in the grip, every frame
    else {
      const at = this.kind === 'feed' ? head.getWorldPosition(b) : hands
      this.body.position.set(at.x - neck0.x, ground, at.z - neck0.z)
      if (this.kind === 'feed') this.fed += dt
      if (this.kind === 'cover') this.body.position.y -= sinkAt(this.t, this.len)
    }
    this.drain.uDrain.value = drainAt(this.fed)
    this.body.updateMatrixWorld(true)
    this.stain.visible = this.fed > 0
    this.stain.position.copy(this.neck.getWorldPosition(n))
    if (this.kind === 'cover' && this.t >= this.len) this.object.visible = false // nothing remains
  }

  /** The body's neck to the creature's hand grip (m): the review's hand-to-body check. */
  gripGap(actor: THREE.Object3D): number {
    let lh: THREE.Object3D | undefined, rh: THREE.Object3D | undefined
    actor.traverse((o) => { if (/LeftHand$/.test(o.name)) lh = o; else if (/RightHand$/.test(o.name)) rh = o })
    if (!lh || !rh) return Infinity
    const hands = lh.getWorldPosition(V()).add(rh.getWorldPosition(V())).multiplyScalar(0.5)
    return hands.distanceTo(this.neck.getWorldPosition(V()))
  }

  dispose() {
    this.object.removeFromParent()
    this.object.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose()) } })
  }
}
