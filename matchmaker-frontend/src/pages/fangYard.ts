// The Stronghold's Of Fire and Fang group (art brief 5.3-5.4): the village buildings in their tiers and states on a
// patch of autumn meadow, lit by the game's Dawn ... Night keys (fangLogic, brief 1.4/1.4a; cto L1: one sun/moon, one
// hemisphere, 4 pooled torch lights), with a person for scale, the gate and bell animated, the server shade box as a
// wireframe on request, and the game camera's view. Loaded only on the Stronghold page.
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { HEMI_UNITS, LIGHT_KEYS, POOLED_LIGHTS, SUN_UNITS, TORCH, poolLights, sunDirection, timeLight, type FangKey, type FangTime } from './fangLogic'
import { TexCache, photoMaterial } from './fangMaterials'
import { BERRY_STEPS, FANG_BOXES, FLAME_AT, FangBuildingKit, GATE_SECONDS, SABOTAGE_DARK_S, SABOTAGE_KINDS, SABOTAGE_SECONDS, SHADOW_MODE, STONE_TIER, berryBush, berryMaterials, proxyBox, type FangBuild, type FangBuildingObject, type FangState, type FangTier, type PartKey } from './fangBuildings'
import { findJoins, joinMatrix, joinParts, type JoinPiece } from './fangJoins'
import { PlanGhosts, type GhostPiece } from './fangGhosts'
import { showWeapon } from './soldierWeapon'

/** What a Stronghold entry shows: one building kind, the mixed wall run, the berry bushes, or a plan's outlines. */
export type YardScene = FangBuild | 'run' | 'bush' | 'plan'
/** The game's follow camera (arcade fangScene CAM): metres up and back (south) of the player, field of view. */
export const GAME_CAM = { up: 13.5, back: 11.9, fov: 42 }

/** The "Plan outlines" entry: every kind once, wood and stone, and a planned corner. Made up: no plan of the game looks
 *  like this (those come from the server, to humans in a match only). `next`: some of them as the piece built next. */
export function outlineYard(next = false): GhostPiece[] {
  const row: [GhostPiece['kind'], number, number, number, boolean?, boolean?][] = [ // kind, x, z, facing, stone, next
    ['wall', -8.6, -4, 0], ['wall', -3.1, -4, 0, true, true], ['gate', 2.4, -4, 0], ['gate', 7.9, -4, 0, true],
    ['watchtower', -8, 0.6, 0, false, true], ['forge', -3.2, 0.6, 0], ['bell', 0.4, 0.6, 0], ['brazier', 3, 0.6, 0], ['torch', 5, 0.6, 0, false, true],
    ['wall', 7, 5, 0], ['wall', 10, 4, 3],
  ]
  return row.map(([kind, x, z, f, stone, n]) => ({ kind, x, z, f, stone: !!stone, next: next && !!n }))
}

/** The wall run's made-up closed yard ("Corners"): four corners, a T, a step, a gate in a side and one that ends against a
 *  wall, one side in the other material; turned by quarter turns. No town of the game looks like this. */
export function cornerYard(tier: FangTier, state: FangState, turn = 0): JoinPiece[] {
  const other: FangTier = tier === 'wood' ? 'stone' : 'wood'
  const row: [JoinPiece['kind'], number, number, number, FangTier?][] = [ // kind, x, z, facing (its inside)
    ['wall', -6, -5, 0], ['wall', -2, -5, 0], ['gate', 2, -5, 0], ['wall', 6, -5, 0], // the far side, a gate in it
    ['wall', -7, -2, 1, other], ['wall', -7, 2, 1, other], // the left side: the other material
    ['wall', 7, -2, 3], ['wall', 7, 2, 3], ['wall', 7, 6, 3], // the right side
    ['wall', -6, 5, 2], ['wall', -2, 5, 2], ['wall', 0, 7, 2], ['gate', 4, 7, 2], // the near side: a step, and a gate against the right side
    ['wall', -1, -2, 1], // the T
  ]
  const c = [1, 0, -1, 0][turn % 4], s = [0, 1, 0, -1][turn % 4]
  return row.map(([kind, x, z, f, t], id) => ({ id, kind, tier: t ?? tier, state, x: x * c + (z - 1) * s, z: (z - 1) * c - x * s, f: (f + turn) % 4, solid: true }))
}

type Placed = { obj: FangBuildingObject; kind: FangBuild; at: THREE.Vector3 }
/** Whether a yard piece can be sabotaged here: the gate's bar, the brazier's bowl. */
export const canSabotage = (s: YardScene) => (SABOTAGE_KINDS as YardScene[]).includes(s)

export class FangYard {
  readonly group = new THREE.Group()
  private tex = new TexCache()
  private kit = new FangBuildingKit(this.tex)
  private sun = new THREE.DirectionalLight('#fff1dc', SUN_UNITS)
  private hemi = new THREE.HemisphereLight('#b8c4cf', '#4a4234', 1)
  private pool: THREE.PointLight[] = []
  private placed: Placed[] = []
  private extra = new THREE.Group() // bushes, figures, boxes: rebuilt with the scene
  private boxes = new THREE.Group()
  private figures: { mixer: THREE.AnimationMixer }[] = []
  private time: FangTime = 'noon'
  private key: FangKey = 'day'
  private open = 0
  private opening = false
  private ringAt = -1
  private sabAt = -1 // when the bar broke / the bowl went over (yard seconds), -1: whole
  private mendAt = -1 // when the broken gate was mended
  private dying: THREE.Mesh | null = null // the torn-down brazier's flame, its last 0.3 s
  private t = 0
  private bushes: { fills: THREE.InstancedBufferAttribute; mats: THREE.Material[]; geos: THREE.BufferGeometry[] } | null = null
  private token = 0
  scene: YardScene = 'wall'
  tier: FangTier = 'wood'
  state: FangState = 'built'
  sabotaged = false
  /** The wall run: a closed yard with corners instead of the straight run. */
  corners = false
  /** The plan outlines: some of them as the piece built next. */
  next = false
  private readonly ghosts = new PlanGhosts(() => 0)
  private facing = 0
  readonly cam = GAME_CAM
  /** The target the orbit camera looks at and the view radius (the shadow box). */
  focus = new THREE.Vector3()
  radius = 10

  constructor(private renderer: THREE.WebGLRenderer, private host: THREE.Scene) {
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(4096, 4096)
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.normalBias = 0.03
    this.group.add(this.sun, this.sun.target, this.hemi)
    for (let i = 0; i < POOLED_LIGHTS; i++) { const l = new THREE.PointLight(TORCH.color, 0, TORCH.range, 2); this.pool.push(l); this.group.add(l) }
    const g = new THREE.CircleGeometry(160, 48).rotateX(-Math.PI / 2)
    const uv = g.attributes.uv as THREE.BufferAttribute, p = g.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 2.0, p.getZ(i) / 2.0) // the meadow photo at 2 m (GROUND_METRES)
    const ground = new THREE.Mesh(g, photoMaterial(this.tex, 'meadow_diff.jpg', 'meadow_nor.jpg', { roughness: 0.95 }))
    ground.receiveShadow = true
    this.group.add(ground, this.extra, this.boxes, this.ghosts.mesh)
    this.boxes.visible = false
    host.add(this.group)
  }

  /** Builds `scene` in `tier` and `state` (the gate shut, the bell still). Resolves when the textures are in. */
  async show(scene: YardScene, tier: FangTier, state: FangState, sabotaged = false) {
    const token = ++this.token
    this.scene = scene; this.tier = tier; this.state = state; this.sabotaged = sabotaged && canSabotage(scene)
    this.sabAt = this.mendAt = -1
    this.dying?.removeFromParent(); this.dying = null
    for (const p of this.placed) p.obj.group.removeFromParent()
    this.placed = []
    this.clearExtra()
    const put = (kind: FangBuild, x: number, z: number, ry = 0, t = tier, st = state) => {
      const obj = this.kit.make(kind, t, st, this.sabotaged)
      obj.group.position.set(x, 0, z); obj.group.rotation.y = ry
      this.group.add(obj.group)
      this.placed.push({ obj, kind, at: new THREE.Vector3(x, 0, z) })
      const px = proxyBox(kind)
      if (px && st !== 'rubble' && SHADOW_MODE[kind] === 'proxy') { px.position.copy(obj.group.position); px.rotation.y = ry; this.extra.add(px) }
      const box = FANG_BOXES[kind]
      if (box) {
        const w = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(box.w, box.h, box.d).translate(0, box.h / 2, 0)), new THREE.LineBasicMaterial({ color: '#e8dcc0' }))
        w.position.copy(obj.group.position); w.rotation.y = ry
        this.boxes.add(w)
      }
      return obj
    }
    let figureAt: [number, number, number][] = []
    this.ghosts.set(scene === 'plan' ? outlineYard(this.next) : null)
    if (scene === 'run' && this.corners) {
      const pieces = cornerYard(tier, state, this.facing)
      for (const p of pieces) put(p.kind, p.x, p.z, p.f * Math.PI / 2, p.tier)
      for (const j of findJoins(pieces)) for (const [k, g] of Object.entries(joinParts(j.look, j.key)) as [PartKey, THREE.BufferGeometry][]) { // as in the game: they never cast
        const m = new THREE.Mesh(g, this.kit.mats[k])
        m.matrixAutoUpdate = false; joinMatrix(j, 0, m.matrix); m.receiveShadow = true
        this.extra.add(m)
      }
      figureAt = [[2, 0, 0.5]]
      this.focus.set(0, 1.2, 0); this.radius = 9.5
    } else if (scene === 'run') { // a mixed run (brief 5.3: wood and stone butt cleanly), the gate, a watchtower behind, a torch
      put('wall', -8, 0, 0, 'wood'); put('wall', -4, 0, 0, 'stone'); put('gate', 0, 0, 0); put('wall', 4, 0, 0, 'stone'); put('wall', 8, 0, 0, 'wood')
      put('watchtower', 12, 3.5, 0); put('torch', -3, 2.2, 0, 'wood', state === 'rubble' ? 'rubble' : state === 'damaged' ? 'built' : state)
      figureAt = [[-1.5, 0, 2.8], [12, 5.8, 3.5]]
      this.focus.set(2, 2.5, 1.5); this.radius = 15
    } else if (scene === 'plan') {
      figureAt = [[0.4, 0, 3.6]]
      this.focus.set(0, 0, 0.5); this.radius = 9
    } else if (scene === 'bush') {
      // the game's path: one instanced leaves mesh and one instanced berries mesh, each bush's fill an instance attribute
      const b = berryBush(), m = berryMaterials(this.tex, true), n = BERRY_STEPS.length
      const fills = new THREE.InstancedBufferAttribute(new Float32Array(n), 1)
      const berries = b.berries.clone()
      berries.setAttribute('aBerry', fills)
      const leaves = new THREE.InstancedMesh(b.leaves, m.leaves, n), fruit = new THREE.InstancedMesh(berries, m.berries, n)
      const at = new THREE.Matrix4(), q = new THREE.Quaternion()
      BERRY_STEPS.slice().reverse().forEach((fill, i) => { // full ... picked, left to right
        at.compose(new THREE.Vector3(-4.5 + i * 3, 0, 0), q.setFromEuler(new THREE.Euler(0, i * 1.3, 0)), new THREE.Vector3(1, 1, 1))
        leaves.setMatrixAt(i, at); fruit.setMatrixAt(i, at)
        fills.setX(i, fill)
      })
      for (const o of [leaves, fruit]) { o.castShadow = true; o.receiveShadow = true; this.extra.add(o) }
      this.bushes = { fills, mats: [m.leaves, m.berries], geos: [b.leaves, berries, b.berries] }
      figureAt = [[6.2, 0, 1.2]]
      this.focus.set(0, 0.7, 0); this.radius = 6
    } else {
      put(scene, 0, 0, scene === 'forge' ? this.facing * Math.PI / 2 : 0)
      if (scene === 'gate' || scene === 'wall') { put('wall', -4, 0, 0, scene === 'wall' ? tier : 'wood', scene === 'wall' ? state : 'built'); put('wall', 4, 0, 0, scene === 'wall' ? tier : 'wood', scene === 'wall' ? state : 'built') }
      const box = FANG_BOXES[scene]
      const w = box ? Math.max(box.w, box.d) : 1.6
      figureAt = [[w / 2 + 1.4, 0, (box?.d ?? 1) / 2 + 1.2]]
      if (scene === 'watchtower' && state !== 'rubble' && state !== 'site1' && state !== 'site2') figureAt.push([0, 5.8, -0.4])
      this.focus.set(0, (box?.h ?? 2.5) * 0.45, 0); this.radius = scene === 'wall' || scene === 'gate' ? 8 : Math.max(4, (box ? Math.hypot(box.w, box.d, box.h) : 3) * 0.6 + 1.5)
    }
    this.open = 0; this.opening = false; this.ringAt = -1
    this.placed.forEach((p) => { p.obj.setGate(0); p.obj.setBell(99) })
    this.figuresAt(figureAt, token)
    this.setTime(this.time)
    await this.tex.ready()
  }

  /** People for scale (the soldier when it is in the private art, else the hero), idle. */
  private figuresAt(spots: [number, number, number][], token: number) {
    if (!spots.length) return
    const load = (name: string) => new GLTFLoader().loadAsync(`/art/characters/${name}.glb`)
    load('fang-soldier').catch(() => load('fang-hero')).then((g) => {
      if (token !== this.token) return
      for (const [x, y, z] of spots) {
        const root = (g.scene.clone(true) as THREE.Object3D)
        const skinned: THREE.SkinnedMesh[] = []
        root.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned.push(o as THREE.SkinnedMesh); if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true } })
        // SkeletonUtils-free clone: rebind each skinned mesh to the cloned bones by name
        const bones = new Map<string, THREE.Bone>()
        root.traverse((o) => { if ((o as THREE.Bone).isBone) bones.set(o.name, o as THREE.Bone) })
        for (const s of skinned) s.bind(new THREE.Skeleton(s.skeleton.bones.map((b) => bones.get(b.name) ?? b), s.skeleton.boneInverses), s.bindMatrix)
        root.position.set(x, y, z)
        root.rotation.y = y > 1 ? Math.PI : -0.5
        const mixer = new THREE.AnimationMixer(root)
        // F2b: one soldier file with four weapons on prop bones; the yard's figure is an archer (idle_bow, the bow shown)
        showWeapon(root, 'bow')
        const idle = g.animations.find((a) => a.name === 'idle' || a.name === 'idle_bow') ?? g.animations[0]
        if (idle) mixer.clipAction(idle).play()
        mixer.setTime(x * 0.37 % 2)
        this.figures.push({ mixer })
        this.extra.add(root)
      }
    }).catch(() => undefined) // no private art in this build: no figure
  }

  private clearExtra() {
    for (const o of [...this.extra.children]) {
      o.removeFromParent()
    }
    for (const o of [...this.boxes.children]) { o.removeFromParent(); (o as THREE.LineSegments).geometry.dispose() }
    this.figures = []
    this.bushes?.mats.forEach((m) => m.dispose())
    this.bushes?.geos.forEach((g) => g.dispose())
    this.bushes = null
  }

  /** Dawn ... Night: the game's moving sun and that time's key (brief 1.4, 1.4a; cto L1). */
  setTime(time: FangTime) {
    this.time = time
    const { key, light: k, azimuth, elevation } = timeLight(time)
    this.key = key
    this.ghosts.setNight(key === 'night' ? 1 : 0)
    const [dx, dy, dz] = sunDirection(elevation, azimuth), f = this.focus
    this.sun.color.set(k.sun.color)
    this.sun.intensity = k.sun.intensity * SUN_UNITS
    this.sun.position.set(f.x + dx * 80, dy * 80, f.z + dz * 80)
    this.sun.target.position.set(f.x, 0, f.z)
    const r = this.radius * 1.6, sc = this.sun.shadow.camera
    Object.assign(sc, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 220 })
    sc.updateProjectionMatrix()
    this.hemi.color.set(k.hemi.sky); this.hemi.groundColor.set(k.hemi.ground); this.hemi.intensity = k.hemi.intensity * HEMI_UNITS * k.ambient
    const fog = this.host.fog as THREE.Fog | null
    if (fog) { fog.color.set(k.fog.color); fog.near = k.fog.near; fog.far = k.fog.far }
    this.host.background = new THREE.Color(k.fog.color)
    this.renderer.toneMappingExposure = k.exposure
    this.kit.mats.flame.uniforms.fOn.value = k.torches ? 1 : 0
  }

  /** The forge's (and the corner yard's) next facing (quarter turns): the game camera never turns, the building does. */
  turn() { this.facing = (this.facing + 1) % 4; return this.show(this.scene, this.tier, this.state, this.sabotaged) }
  setBoxes(on: boolean) { this.boxes.visible = on }
  /** Opens a shut gate, shuts an open one (eased over GATE_SECONDS). */
  toggleGate() { this.opening = !this.opening }
  ring() { this.ringAt = this.t }
  /** Breaks the gate's bar / tears the brazier down (the moment plays), or mends it (the gate shuts; the brazier is
   *  simply whole again). Any HP look, tier or light. */
  setSabotaged(on: boolean) {
    if (!canSabotage(this.scene) || on === this.sabotaged) return
    const p = this.placed.find((x) => x.kind === this.scene)
    if (!p) return
    const old = p.obj, obj = this.kit.make(p.kind, this.tier, this.state, on)
    if (on && !obj.sabotaged) return // a site or rubble has nothing to break
    this.sabotaged = on
    obj.group.position.copy(old.group.position); obj.group.rotation.copy(old.group.rotation)
    old.group.removeFromParent(); this.group.add(obj.group)
    p.obj = obj
    this.dying?.removeFromParent(); this.dying = null
    this.open = 0; this.opening = false
    this.sabAt = on ? this.t : -1
    this.mendAt = !on && p.kind === 'gate' ? this.t : -1
    if (on && old.flame) { this.dying = old.flame; old.flame.position.copy(obj.group.position); this.group.add(old.flame) }
  }
  /** Fades out what burned: 1 while lit, 0 once it is down. */
  private dark() { return this.sabAt < 0 ? 0 : Math.max(0, 1 - (this.t - this.sabAt) / SABOTAGE_DARK_S) }

  /** The flames of the lit kinds (the pool lights the 4 nearest the focus). */
  private flames(): THREE.Vector3[] {
    const out: THREE.Vector3[] = []
    for (const p of this.placed) {
      const f = FLAME_AT[p.kind]
      if (f && (p.obj.lit || (this.dying && p.kind === this.scene))) out.push(p.at.clone().add(new THREE.Vector3(...f)))
    }
    return out
  }

  update(dt: number, now: number) {
    this.t += dt
    this.kit.mats.flame.uniforms.fTime.value = now / 1000
    const target = this.opening ? 1 : 0
    this.open += Math.sign(target - this.open) * Math.min(Math.abs(target - this.open), dt / GATE_SECONDS)
    for (const p of this.placed) {
      if (p.obj.sabotaged) { // the moment, then its resting look (a broken gate never swings)
        const at = this.sabAt < 0 ? Infinity : this.t - this.sabAt
        p.obj.setSabotage(at < SABOTAGE_SECONDS[p.kind]! ? at : Infinity)
        continue
      }
      const mend = this.mendAt < 0 ? 0 : 1 - (this.t - this.mendAt) / GATE_SECONDS
      if (p.kind === 'gate' && mend > 0) { p.obj.setMending(mend); continue }
      if (p.kind === 'gate') p.obj.setGate(this.open)
      if (p.kind === 'bell') p.obj.setBell(this.ringAt < 0 ? 99 : this.t - this.ringAt)
    }
    this.figures.forEach((f) => f.mixer.update(dt))
    const left = this.dark()
    if (this.dying) { this.dying.scale.setScalar(Math.max(left, 1e-3)); this.dying.position.y = 1.04 * (1 - left); if (left <= 0) { this.dying.removeFromParent(); this.dying = null } }
    const fires = LIGHT_KEYS[this.key].torches ? this.flames() : []
    const pick = poolLights(fires.map((v) => v.toArray() as [number, number, number]), this.focus.toArray() as [number, number, number])
    this.pool.forEach((l, i) => {
      const k = pick[i]
      if (k < 0) { l.intensity = 0; return }
      l.position.copy(fires[k])
      const brazier = this.placed.some((p) => p.kind === 'brazier' && p.at.distanceTo(fires[k]) < 2)
      l.distance = brazier ? 18 : TORCH.range
      const fl = Math.sin(now * 0.011 + k) * 0.5 + Math.sin(now * 0.023 + k * 2) * 0.3 + Math.sin(now * 0.0047) * 0.2
      l.intensity = TORCH.intensity * (brazier ? 2.2 : 1) * (1 + TORCH.flicker * fl) * (this.dying ? left : 1)
    })
  }

  /** The bush fills (the "picked" buttons): every bush at `fill`. */
  setBushFill(fill: number) {
    const f = this.bushes?.fills
    if (!f) return
    for (let i = 0; i < f.count; i++) f.setX(i, fill)
    f.needsUpdate = true
  }

  /** Whether a kind has a stone tier. */
  static stoneTier(scene: YardScene) { return scene === 'run' || (scene !== 'bush' && scene !== 'plan' && STONE_TIER[scene]) }

  dispose() {
    this.clearExtra()
    this.ghosts.dispose()
    this.group.removeFromParent()
    this.kit.dispose()
    this.tex.dispose()
  }
}
