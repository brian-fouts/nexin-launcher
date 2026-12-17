// Snow scenery for the ice landscape (owner: "extra snow environment flare"): fallen logs under snow, snowmen, rocks
// of several shapes, small frozen puddles, a frozen waterfall and low drifting fog. Built from shared materials;
// iceLand.ts places them. Shared art: arcade-frontend/src/art keeps an identical copy (scripts/tests/test_shared_art.sh).
import * as THREE from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { ROCK_SHAPES, rockSnow, noise2, type Prop } from './terrainLogic'

export type PropMats = { snow: THREE.Material; rock: THREE.Material; bark: THREE.Material; ice: THREE.Material }
type Own = <X extends { dispose(): void }>(x: X) => X

const shadowed = <M extends THREE.Mesh>(m: M) => { m.castShadow = m.receiveShadow = true; return m }

/** A lumpy rock of a shape (ROCK_SHAPES) with a snow cap on its upward faces; `size` ~ its radius in metres. */
export function buildRock(shape: keyof typeof ROCK_SHAPES, size: number, seed: number, mats: PropMats, own: Own): THREE.Group {
  const S = ROCK_SHAPES[shape]
  // indexed (shared vertices), so the rock is smooth-shaded instead of faceted
  const ico = new THREE.IcosahedronGeometry(size, 4)
  ico.deleteAttribute('normal')
  const g = own(mergeVertices(ico))
  ico.dispose()
  const p = g.attributes.position as THREE.BufferAttribute
  const v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    const n = v.clone().normalize()
    let k = 1 - S.lumps * 0.6 + S.lumps * noise2(n.x * 2.2 + seed, n.z * 2.2 + n.y * 1.7, seed) + 0.12 * noise2(n.x * 6, n.y * 6 + n.z * 3, seed + 1)
    if (shape === 'split') k *= 1 - 0.35 * Math.exp(-((n.x * 8) ** 2)) // a crack down the middle
    v.multiplyScalar(k)
    v.set(v.x * S.sx, v.y * S.sy, v.z * S.sz)
    p.setXYZ(i, v.x, v.y, v.z)
  }
  g.computeVertexNormals()
  const out = new THREE.Group()
  out.add(shadowed(new THREE.Mesh(g, mats.rock)))
  // the snow cap: the same rock pushed out a little where it faces up and sunk inside it elsewhere, so the snow's
  // edge is a smooth line across the rock (with a noisy wobble), not a ragged row of triangles
  g.computeBoundingBox()
  const yLo = g.boundingBox!.min.y, yHi = g.boundingBox!.max.y
  const cap = own(g.clone())
  const cp = cap.attributes.position as THREE.BufferAttribute, nrm = g.attributes.normal as THREE.BufferAttribute
  const n = new THREE.Vector3()
  for (let i = 0; i < cp.count; i++) {
    v.fromBufferAttribute(cp, i)
    n.fromBufferAttribute(nrm, i)
    const w = rockSnow(n.y, (v.y - yLo) / (yHi - yLo || 1), noise2(v.x * 2.5 + seed, v.z * 2.5, seed + 4)) // AD7: grey rock, one cap on top
    v.addScaledVector(n, size * (0.07 * w - 0.12 * (1 - w)))
    cp.setXYZ(i, v.x, v.y, v.z)
  }
  cap.computeVertexNormals()
  out.add(shadowed(new THREE.Mesh(cap, mats.snow)))
  out.position.y = size * S.sy * 0.35 // half buried
  return out
}

/** A fallen pine: a bark trunk lying along x, broken branch stubs, a ragged root end, a long cap of snow on top. */
export function buildLog(seed: number, mats: PropMats, own: Own): THREE.Group {
  const g = new THREE.Group()
  const len = 3.4 + noise2(seed, 1, 3) * 1.2, r = 0.26 + noise2(seed, 2, 3) * 0.1
  const trunk = own(new THREE.CylinderGeometry(r * 0.8, r, len, 12, 6).rotateZ(Math.PI / 2))
  // a little bend and bark lumps
  const p = trunk.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    p.setY(i, p.getY(i) + 0.05 * Math.sin(x * 1.3 + seed) + 0.015 * (noise2(x * 5, p.getZ(i) * 9, seed) - 0.5))
  }
  trunk.computeVertexNormals()
  g.add(shadowed(new THREE.Mesh(trunk, mats.bark)))
  const wood = own(new THREE.MeshStandardMaterial({ color: '#b08d62', roughness: 0.9 })) // the cut and broken ends
  for (const [x, rr] of [[len / 2, r * 0.8], [-len / 2, r]] as const) {
    const end = own(new THREE.CircleGeometry(rr * 0.97, 12).rotateY(x > 0 ? Math.PI / 2 : -Math.PI / 2))
    const m = new THREE.Mesh(end, wood)
    m.position.x = x + Math.sign(x) * 0.005
    g.add(m)
  }
  for (let i = 0; i < 5; i++) { // branch stubs
    const at = -len / 2 + 0.4 + (len - 0.8) * noise2(seed + i, 7, 5), a = noise2(seed, i, 6) * Math.PI * 2
    const stub = shadowed(new THREE.Mesh(own(new THREE.CylinderGeometry(0.03, 0.06, 0.45, 5)), mats.bark))
    stub.position.set(at, Math.sin(a) * r, Math.cos(a) * r)
    stub.rotation.x = -a
    stub.translateY(0.2)
    g.add(stub)
  }
  // snow along the top: a flattened half-tube a bit wider than the log, thinning at the ends
  const snow = own(new THREE.CylinderGeometry(r * 1.08, r * 1.08, len * 0.96, 14, 8, false, -Math.PI / 2, Math.PI).rotateZ(Math.PI / 2))
  const sp = snow.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i), y = sp.getY(i)
    const ends = 1 - Math.pow(Math.abs(x) / (len * 0.48), 6)
    sp.setY(i, Math.max(0, y) * (0.55 + 0.25 * noise2(x * 3, sp.getZ(i) * 4, seed + 9)) * ends + r * 0.62)
  }
  snow.computeVertexNormals()
  g.add(shadowed(new THREE.Mesh(snow, mats.snow)))
  g.position.y = r * 0.7 // sunk a little into the drift
  return g
}

/** A snowman: three snowballs, coal eyes and buttons, a carrot nose, stick arms and a red scarf. */
export function buildSnowman(seed: number, mats: PropMats, own: Own): THREE.Group {
  const g = new THREE.Group()
  const coal = own(new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.7 }))
  const carrot = own(new THREE.MeshStandardMaterial({ color: '#e8711c', roughness: 0.6 }))
  const scarf = own(new THREE.MeshStandardMaterial({ color: '#b3262b', roughness: 0.9 }))
  const ball = (r: number, y: number) => {
    const geo = own(new THREE.IcosahedronGeometry(r, 3))
    const p = geo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) { // hand-packed: not quite round
      const k = 1 + 0.05 * (noise2(p.getX(i) * 4 + seed, p.getZ(i) * 4 + p.getY(i) * 3, seed) - 0.5)
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.94, p.getZ(i) * k)
    }
    geo.computeVertexNormals()
    const m = shadowed(new THREE.Mesh(geo, mats.snow))
    m.position.y = y
    g.add(m)
  }
  ball(0.5, 0.42); ball(0.36, 1.05); ball(0.25, 1.5)
  const dot = own(new THREE.SphereGeometry(0.035, 6, 4))
  for (const [x, y, z] of [[-0.09, 1.56, 0.22], [0.09, 1.56, 0.22], [0, 1.14, 0.35], [0, 1.0, 0.36], [0, 0.86, 0.34]]) {
    const m = new THREE.Mesh(dot, coal); m.position.set(x, y, z); g.add(m)
  }
  const nose = new THREE.Mesh(own(new THREE.ConeGeometry(0.04, 0.24, 8).rotateX(Math.PI / 2)), carrot)
  nose.position.set(0, 1.49, 0.33); g.add(nose)
  for (const side of [-1, 1]) { // stick arms with a twig
    const arm = shadowed(new THREE.Mesh(own(new THREE.CylinderGeometry(0.015, 0.025, 0.7, 5)), mats.bark))
    arm.position.set(side * 0.55, 1.18, 0); arm.rotation.z = side * -1.0; g.add(arm)
    const twig = shadowed(new THREE.Mesh(own(new THREE.CylinderGeometry(0.008, 0.012, 0.18, 4)), mats.bark))
    twig.position.set(side * 0.78, 1.38, 0); twig.rotation.z = side * -0.3; g.add(twig)
  }
  const wrap = shadowed(new THREE.Mesh(own(new THREE.TorusGeometry(0.27, 0.06, 6, 16).rotateX(Math.PI / 2)), scarf))
  wrap.position.y = 1.3; g.add(wrap)
  const tail = shadowed(new THREE.Mesh(own(new THREE.BoxGeometry(0.1, 0.4, 0.03)), scarf))
  tail.position.set(0.15, 1.12, 0.3); tail.rotation.z = 0.2; g.add(tail)
  return g
}

/** A small frozen puddle: an irregular disc of glossy ice set into the snow, with a frosted rim. */
export function buildPuddle(seed: number, mats: PropMats, own: Own): THREE.Group {
  const g = new THREE.Group()
  const N = 28, pts: THREE.Vector2[] = []
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, r = 0.9 * (0.7 + 0.45 * noise2(Math.cos(a) * 1.5 + seed, Math.sin(a) * 1.5, seed))
    pts.push(new THREE.Vector2(Math.cos(a) * r * 1.3, Math.sin(a) * r))
  }
  const shape = new THREE.Shape(pts)
  const ice = new THREE.Mesh(own(new THREE.ShapeGeometry(shape, 4).rotateX(-Math.PI / 2)), mats.ice)
  ice.position.y = 0.16
  ice.receiveShadow = true
  g.add(ice)
  const rim = new THREE.Mesh(own(new THREE.ShapeGeometry(new THREE.Shape(pts.map((p) => p.clone().multiplyScalar(1.12))), 4).rotateX(-Math.PI / 2)),
    own(new THREE.MeshStandardMaterial({ color: '#eef4f8', roughness: 0.7 })))
  rim.position.y = 0.14
  rim.receiveShadow = true
  g.add(rim)
  return g
}

/** A frozen waterfall: a rock face, a cascade of ridged blue-white ice down it, icicles off the lip, an iced pool. */
export function buildWaterfall(seed: number, mats: PropMats, own: Own): THREE.Group {
  const g = new THREE.Group()
  const H = 5.5, Wd = 3.6
  // the rock face behind and either side, stepped up toward the back
  const rocks: [keyof typeof ROCK_SHAPES, number, number, number, number][] = [
    ['slab', -2.6, 0.8, -1.4, 1.4], ['spire', -2.9, 2.6, -1.8, 1.6], ['round', -2.2, 4.4, -2.2, 1.3],
    ['slab', 2.6, 0.8, -1.4, 1.4], ['spire', 2.9, 2.6, -1.8, 1.6], ['split', 2.3, 4.4, -2.2, 1.3],
    ['slab', 0, 5.5, -2.6, 2.1], ['round', -1.1, 2.4, -2.6, 1.6], ['round', 1.1, 2.4, -2.6, 1.6],
  ]
  rocks.forEach(([shape, x, y, z, s], i) => { const r = buildRock(shape, s, seed + i * 3, mats, own); r.position.add(new THREE.Vector3(x, y, z)); g.add(r) })
  // the frozen cascade: a sheet bulging out from the face, ridged in vertical columns, thicker at the bottom
  const sheet = own(new THREE.PlaneGeometry(Wd, H, 40, 50))
  const p = sheet.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i) + H / 2, t = y / H
    const ridge = 0.22 * Math.abs(Math.sin(x * 3.1 + noise2(x, y * 0.3, seed) * 2)) + 0.12 * noise2(x * 4, y * 1.2, seed + 1)
    const bulge = 0.5 * Math.sin(Math.PI * Math.min(1, t * 1.1)) + 0.9 * Math.pow(1 - t, 3) // spreads out at the foot
    const narrow = 1 - 0.25 * t
    p.setXYZ(i, x * narrow * (1 + 0.3 * Math.pow(1 - t, 3)), y, -1.4 + bulge + ridge)
  }
  sheet.computeVertexNormals()
  const ice = own(new THREE.MeshPhysicalMaterial({ color: '#cfeaf6', roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.1,
    emissive: '#2f6f93', emissiveIntensity: 0.12, side: THREE.DoubleSide, envMapIntensity: 1.5 }))
  g.add(shadowed(new THREE.Mesh(sheet, ice)))
  // icicles hanging off the lip either side of the cascade
  const cone = own(new THREE.ConeGeometry(1, 1, 6).rotateX(Math.PI).translate(0, -0.5, 0))
  for (let i = 0; i < 26; i++) {
    const x = (i / 25 - 0.5) * (Wd + 2.6), len = 0.4 + 1.6 * Math.pow(noise2(i * 1.7, 3, seed + 2), 2)
    const m = shadowed(new THREE.Mesh(cone, ice))
    m.scale.set(0.07 + len * 0.04, len, 0.07 + len * 0.04)
    m.position.set(x, H - 0.1 - 0.4 * noise2(i, 5, seed), -1.0 + 0.3 * noise2(i, 6, seed))
    g.add(m)
  }
  // the iced-over pool at the foot
  const pool = buildPuddle(seed + 5, mats, own)
  pool.scale.set(2.2, 1, 1.5)
  pool.position.set(0, 0, 0.4)
  g.add(pool)
  return g
}

/** Builds one prop (at the origin, facing its rotation); place it with .position. */
export function buildProp(prop: Prop, seed: number, mats: PropMats, own: Own): THREE.Object3D {
  let o: THREE.Object3D
  if (prop.kind === 'log') o = buildLog(seed, mats, own)
  else if (prop.kind === 'snowman') o = buildSnowman(seed, mats, own)
  else if (prop.kind === 'puddle') o = buildPuddle(seed, mats, own)
  else if (prop.kind === 'waterfall') o = buildWaterfall(seed, mats, own)
  else o = buildRock(prop.kind.slice(5) as keyof typeof ROCK_SHAPES, 0.9, seed, mats, own)
  const wrap = new THREE.Group()
  wrap.add(o)
  wrap.rotation.y = prop.rot
  wrap.scale.setScalar(prop.scale)
  return wrap
}

/** Low fog: soft sprites drifting slowly over the ground. `amount` 0..1 (thin haze for a top-down camera). */
export class IceMist {
  readonly group = new THREE.Group()
  private puffs: { s: THREE.Sprite; vx: number; vz: number; x0: number; z0: number; w: number; h: number; y: number }[] = []

  private ground: (x: number, z: number) => number

  /** `ground(x, z)` = snow height (metres) at a point of the patch, so the fog lies on the drifts, not inside them. */
  constructor(width: number, depth: number, amount: number, own: Own, ground: (x: number, z: number) => number = () => 0) {
    this.ground = ground
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')!
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    r.addColorStop(0, 'rgba(255,255,255,0.9)'); r.addColorStop(0.5, 'rgba(255,255,255,0.35)'); r.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = r; g.fillRect(0, 0, 128, 128)
    const tex = own(new THREE.CanvasTexture(c))
    const n = Math.round((width * depth) / 14 * amount) + 4
    for (let i = 0; i < n; i++) {
      const mat = own(new THREE.SpriteMaterial({ map: tex, color: '#e6eef4', transparent: true, opacity: 0.38 * amount + 0.08, depthWrite: false }))
      const s = new THREE.Sprite(mat)
      const size = 5 + 6 * noise2(i, 1, 71)
      s.scale.set(size * 1.6, size * 0.7, 1)
      const x0 = noise2(i, 2, 72) * width, z0 = noise2(i, 3, 73) * depth
      const y = 0.5 + 1.2 * noise2(i, 4, 74)
      s.position.set(x0, y, z0)
      this.group.add(s)
      this.puffs.push({ s, vx: 0.25 + 0.3 * noise2(i, 5, 75), vz: 0.08 * (noise2(i, 6, 76) - 0.5), x0, z0, w: width, h: depth, y })
    }
  }

  update(now: number) {
    const t = now / 1000
    for (const p of this.puffs) { // drift with the wind, wrapping round the patch
      p.s.position.x = ((p.x0 + p.vx * t) % p.w + p.w) % p.w
      p.s.position.z = ((p.z0 + p.vz * t) % p.h + p.h) % p.h
      p.s.position.y = p.y + this.ground(p.s.position.x, p.s.position.z)
    }
  }
}
