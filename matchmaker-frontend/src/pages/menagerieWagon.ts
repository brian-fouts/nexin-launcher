// The Catapult Wagon in the Menagerie (owner 2026-12-10: new art is reviewed here). The wagon is Castle Squabble's own
// code-animated vehicle (src/castle/catapultWagon.ts, a shared copy of arcade-frontend's): one WagonFleet of one wagon,
// driven like a creature (walk / stand still / attack / hit / die), drawn at the game's scale in metres.
import * as THREE from 'three'
import { WagonFleet } from '../castle/catapultWagon'
import { THROW } from '../castle/catapultWagonLogic'
import { WAGON, wagonHeading } from './menagerieLogic'

type Listener = (e: { name?: string }) => void

export class WagonActor {
  readonly object = new THREE.Group()
  readonly position = new THREE.Vector3()
  readonly gaits = ['walk']
  readonly actions = ['attack', 'hit', 'die']
  readonly gears: Record<string, number> = { walk: WAGON.speed }
  readonly stats = { vertices: 0, bones: 0 }
  readonly size = WAGON.size
  private fleet = new WagonFleet(4)
  private id = 1
  private speed = 0
  private heading = 0
  private hp = 1
  private dead = false
  private listeners = new Map<string, Set<Listener>>()

  private constructor(at: THREE.Vector3, private color: string) {
    this.position.copy(at)
    this.fleet.group.scale.setScalar(WAGON.metres) // game units -> metres
    this.object.add(this.fleet.group)
  }

  static async load(at: THREE.Vector3, color: string): Promise<WagonActor> {
    const a = new WagonActor(at, color)
    await a.fleet.load()
    a.update(0) // builds the wagon
    a.object.traverse((o) => {
      const g = (o as THREE.Mesh).isMesh ? (o as THREE.Mesh).geometry : null
      if (g?.attributes.position) a.stats.vertices += g.attributes.position.count
    })
    return a
  }

  /** The banner's colour (a player's colour, CSS). */
  setColor(css: string) { this.color = css }

  on(type: string, fn: Listener) {
    let s = this.listeners.get(type)
    if (!s) this.listeners.set(type, (s = new Set()))
    s.add(fn)
  }

  private emit(type: string, e: { name?: string } = {}) { this.listeners.get(type)?.forEach((f) => f(e)) }

  move({ speed, heading }: { speed: number; heading?: number; gait?: string }) {
    if (this.dead) return
    this.speed = speed
    if (heading != null) this.heading = heading
  }

  stop() { this.speed = 0 }

  async play(verb: string, _opts?: unknown): Promise<string> {
    if (verb === 'stand') { this.revive(); return 'done' }
    if (this.dead) return 'refused'
    if (verb === 'die') {
      this.dead = true
      this.speed = 0
      this.fleet.kill(this.id)
      this.emit('death')
      return 'done'
    }
    if (verb === 'hit') {
      // the fleet shakes a wagon whose hp drops: drop it a little (back to full first once it's low)
      if (this.hp < 0.2) { this.hp = 1; this.update(0) }
      this.hp -= 0.1
      return this.oneShot(verb, 0.4)
    }
    if (verb === 'attack') {
      // a boulder at a point WAGON.throwAt game units ahead of it
      const g = wagonHeading(this.heading)
      const x = this.position.x / WAGON.metres, z = this.position.z / WAGON.metres
      this.fleet.fire(this.id, x + Math.cos(g) * WAGON.throwAt, z + Math.sin(g) * WAGON.throwAt)
      return this.oneShot(verb, THROW.up + THROW.hold + THROW.down)
    }
    return 'refused'
  }

  private oneShot(name: string, seconds: number): Promise<string> {
    this.emit('actionStart', { name })
    return new Promise((resolve) => setTimeout(() => { this.emit('actionEnd', { name }); resolve('done') }, seconds * 1000))
  }

  /** After Die: a new wagon where the wreck lay (the wreck fades on its own). */
  private revive() {
    if (!this.dead) return
    this.dead = false
    this.hp = 1
    this.id++
  }

  update(dt: number) {
    if (!this.dead && this.speed > 0) {
      this.position.x += Math.sin(this.heading) * this.speed * dt
      this.position.z += Math.cos(this.heading) * this.speed * dt
    }
    const list = this.dead ? [] : [{
      id: this.id, x: this.position.x / WAGON.metres, z: this.position.z / WAGON.metres, heading: wagonHeading(this.heading),
      speed: this.speed / WAGON.metres, attacking: false, hp: this.hp, color: this.color,
    }]
    this.fleet.update(list, dt)
    this.lift()
  }

  /** The game lights its units far brighter (castleUnits: exposure 2, hemisphere 2.6) than the Menagerie's meadow, and
   *  the fleet tones the wagon's wood down for that (WOOD_TONE 0.42): here every material (the fleet makes new ones per
   *  colour) gets WAGON.tone instead, so it reads as it does in the game. Idempotent. */
  private lift() {
    this.object.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
      if (m?.color) m.color.setScalar(WAGON.tone)
    })
  }

  dispose() {
    this.object.removeFromParent()
    this.object.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) m.geometry.dispose()
    })
  }
}
