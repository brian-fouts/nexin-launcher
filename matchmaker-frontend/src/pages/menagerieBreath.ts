// A dragon's breath: a cone of fire or frost from the jaws while the 'breath' move plays. Particles are sprites
// (additive for the flame/frost core, normal for smoke), pooled; where the breath reaches the ground it scorches
// (fire) or frosts (ice) a patch that fades.
import * as THREE from 'three'

export type Breath = 'fire' | 'frost'

/** Particle colour over its life (0..1): white-hot core, then the element's colour, then smoke or mist. */
export function breathColor(kind: Breath, life: number): [number, number, number] {
  const stops: [number, [number, number, number]][] = kind === 'fire'
    ? [[0, [1, 0.95, 0.75]], [0.25, [1, 0.6, 0.15]], [0.6, [0.85, 0.2, 0.05]], [1, [0.2, 0.18, 0.17]]]
    : [[0, [1, 1, 1]], [0.3, [0.75, 0.9, 1]], [0.7, [0.55, 0.75, 0.95]], [1, [0.85, 0.9, 0.95]]]
  const t = Math.min(1, Math.max(0, life))
  for (let i = 1; i < stops.length; i++) {
    const [t1, c1] = stops[i], [t0, c0] = stops[i - 1]
    if (t <= t1) { const k = (t - t0) / (t1 - t0); return [0, 1, 2].map((j) => c0[j] + (c1[j] - c0[j]) * k) as [number, number, number] }
  }
  return stops[stops.length - 1][1]
}

let tex: THREE.Texture | null = null
function puff(): THREE.Texture {
  if (tex) return tex
  const c = document.createElement('canvas'); c.width = c.height = 64
  const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.4, 'rgba(255,255,255,0.5)'); r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r; g.fillRect(0, 0, 64, 64)
  tex = new THREE.CanvasTexture(c)
  return tex
}

/** Breath direction from a mouth `height` metres up: forward and down onto the ground ~1.6x that far ahead. */
export function breathAim(forward: THREE.Vector3, height: number, scale = 1): THREE.Vector3 {
  const h = Math.max(height, 0.8 * scale)
  return forward.clone().setY(0).normalize().multiplyScalar(1.6 * h).add(new THREE.Vector3(0, -h, 0)).normalize()
}

type P = { s: THREE.Sprite; v: THREE.Vector3; age: number; life: number; size: number }

export class BreathRig {
  private parts: P[] = []
  private patches: { m: THREE.Mesh; age: number }[] = []
  private light: THREE.PointLight
  private carry = 0
  private patchClock = 0

  constructor(private kind: Breath, private neck: THREE.Object3D, private jaw: THREE.Object3D, private world: () => THREE.Object3D | null,
    private scale = 1, private facing?: () => THREE.Vector3) {
    this.light = new THREE.PointLight(kind === 'fire' ? '#ff8a3c' : '#9fd6ff', 0, 10 * scale)
  }

  /** Per frame: `on` while breathing. */
  update(dt: number, on: boolean) {
    const w = this.world()
    if (!w) return
    if (!this.light.parent) w.add(this.light)
    const mouth = this.jaw.getWorldPosition(new THREE.Vector3())
    // at the ground ahead: the head's heading, aimed down at a spot ~1.6x its height in front (from the air too)
    // the body's heading when given (a lunging dragon's head points down, and its neck-to-jaw line can tip backward)
    const head = this.facing?.() ?? mouth.clone().sub(this.neck.getWorldPosition(new THREE.Vector3()))
    const fwd = new THREE.Vector3(head.x, 0, head.z).normalize()
    const dir = breathAim(fwd, mouth.y, this.scale)
    if (on) {
      this.carry += dt * 140
      for (; this.carry >= 1; this.carry--) this.spawn(w, mouth, dir)
      this.patchClock += dt
      if (this.patchClock > 0.18) { this.patchClock = 0; this.mark(w, mouth, dir) }
    }
    this.light.position.copy(mouth).addScaledVector(dir, 1.5 * this.scale)
    this.light.intensity = THREE.MathUtils.lerp(this.light.intensity, on ? 6 : 0, Math.min(1, dt * 10))
    for (const p of this.parts) {
      p.age += dt
      const k = p.age / p.life
      p.v.multiplyScalar(1 - dt * 1.2)
      p.v.y += (this.kind === 'fire' ? 2.5 : -0.6) * dt * this.scale // heat rises, frost sinks
      p.s.position.addScaledVector(p.v, dt)
      if (p.s.position.y < 0.05) { p.s.position.y = 0.05; p.v.y = Math.abs(p.v.y) * 0.2 }
      const [r, g, b] = breathColor(this.kind, k)
      const m = p.s.material as THREE.SpriteMaterial
      m.color.setRGB(r, g, b)
      m.opacity = (1 - k) * (this.kind === 'fire' && k > 0.6 ? 0.6 : 0.9)
      if (this.kind === 'fire' && k > 0.6) m.blending = THREE.NormalBlending
      p.s.scale.setScalar(p.size * (0.4 + k * 2.2))
    }
    this.parts = this.parts.filter((p) => { if (p.age < p.life) return true; p.s.removeFromParent(); (p.s.material as THREE.Material).dispose(); return false })
    for (const q of this.patches) {
      q.age += dt
      ;(q.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.45 * (1 - q.age / 6))
    }
    this.patches = this.patches.filter((q) => { if (q.age < 6) return true; q.m.removeFromParent(); (q.m.material as THREE.Material).dispose(); return false })
  }

  private spawn(w: THREE.Object3D, at: THREE.Vector3, dir: THREE.Vector3) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }))
    const spread = 0.16
    const v = dir.clone().add(new THREE.Vector3((Math.random() - 0.5) * spread * 2, (Math.random() - 0.5) * spread * 2, (Math.random() - 0.5) * spread * 2))
      .normalize().multiplyScalar((10 + Math.random() * 5) * this.scale)
    s.position.copy(at).addScaledVector(dir, 0.2 * this.scale)
    w.add(s)
    this.parts.push({ s, v, age: 0, life: 0.6 + Math.random() * 0.5, size: (0.5 + Math.random() * 0.4) * this.scale })
  }

  /** Where the breath meets the ground: a scorch (fire) or frost (ice) patch. */
  private mark(w: THREE.Object3D, at: THREE.Vector3, dir: THREE.Vector3) {
    if (dir.y >= -0.05) return
    const reach = Math.min(at.y / -dir.y, 14 * this.scale)
    const p = at.clone().addScaledVector(dir, reach)
    // a soft-edged mark, small next to the flames (owner: the breath is the show, not the ground)
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: puff(), color: this.kind === 'fire' ? '#2a1a10' : '#eef8ff', transparent: true, opacity: 0.45, depthWrite: false }))
    m.scale.setScalar((0.6 + Math.random() * 0.5) * this.scale)
    m.position.set(p.x + (Math.random() - 0.5), 0.02 + Math.random() * 0.005, p.z + (Math.random() - 0.5))
    w.add(m)
    this.patches.push({ m, age: 0 })
  }

  dispose() {
    for (const p of this.parts) p.s.removeFromParent()
    for (const q of this.patches) q.m.removeFromParent()
    this.light.removeFromParent()
  }
}
