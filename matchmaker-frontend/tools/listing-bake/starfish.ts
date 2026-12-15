// Ice Shenanigans listing picture: the game's goblin face-down and spread-eagled in a snowbank at the rink edge, "came
// off the ice at full speed and didn't stop" (docs/art/ice-shenanigans-icon.md, Step B addendum). The pose is data:
// the spec's `pose` table aims each bone at a direction (no clip, no new model). Ice, snow, pines and the goblin are
// the ones the games use; the cap, bank, furrow and spray are made here. `?posecheck=1` hides snow, ice and spray so
// the whole posed body can be checked (review only; never in the spec).
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { PineForest } from '../../src/pages/terrainPines'
import { glintPoints, rng, snowMaterial, softDot } from './parts'

type V3 = [number, number, number]
type Pic = { seed: number; /** pines: [screen x, metres in from the top edge, scale] */ camera: V3; target: V3; keyColor?: string; pose: Record<string, V3>; splay: number; heading: number; pitch: number
  hips: V3; bury: Record<string, number>; /** [top y, from along, to along] metres */ heap?: V3; bank: number; edge: number; pines: [number, number, number][]; fogNear: number; fogFar: number; vignette: number }
type Fig = { wrap: THREE.Group; root: THREE.Object3D; bone: (n: string) => THREE.Object3D; at: (n: string) => THREE.Vector3 }
type Rig = { key: THREE.DirectionalLight; fill: THREE.DirectionalLight; rim: THREE.DirectionalLight }
export type StarCtx = {
  pic: Pic
  rig: (scene: THREE.Scene, cam: THREE.PerspectiveCamera, target: THREE.Vector3, span: number, pic: Pic) => Rig
  tex: (url: string, repeat?: number, srgb?: boolean) => Promise<THREE.Texture>
  figure: (url: string, clip: string, phase: number, height: number) => Promise<Fig>
}

const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const V = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2])
const UP = new THREE.Vector3(0, 1, 0)
const POSE_CHECK = new URLSearchParams(location.search).get('posecheck') === '1'

// ------------------------------------------------------------------------------------------------ the pose
/** The joint each posed bone aims at (Hand bones: the pose vector is the palm normal instead). */
const CHILD: Record<string, string> = { Arm: 'ForeArm', ForeArm: 'Hand', UpLeg: 'Leg', Leg: 'Foot', Foot: 'ToeBase', Neck: 'Head' }
/** Parent before child, so each aim sees its parent's final place. */
const ORDER = ['Neck', 'Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot'].flatMap((b) => b === 'Neck' ? [b] : [`Left${b}`, `Right${b}`])

/** Turns bone `b` by the world-space rotation that takes direction `from` to `to` (both unit). */
function turn(b: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) {
  const d = new THREE.Quaternion().setFromUnitVectors(from, to)
  const pw = b.parent!.getWorldQuaternion(new THREE.Quaternion())
  const bw = b.getWorldQuaternion(new THREE.Quaternion())
  b.quaternion.copy(pw.invert().multiply(d).multiply(bw))
  b.updateMatrixWorld(true)
}

/** Poses the standing (unrotated) figure from the spec table: bone -> direction in the goblin's standing frame
 *  (x his left, y up, z his forward). Hands: palm normal; fingers 1-3 splayed by `splay` degrees. */
export function applyPose(f: Fig, pose: Record<string, V3>, splay: number) {
  f.wrap.updateMatrixWorld(true)
  const dir = (a: string, b: string) => f.at(b).sub(f.at(a)).normalize()
  for (const name of ORDER) {
    const v = pose[name]
    if (!v) continue
    const to = V(v).normalize(), b = f.bone(name)
    if (/Hand$/.test(name)) { // twist about the hand's own axis so the palm faces `to`, then splay the fingers
      const s = name.startsWith('Left') ? -1 : 1, h = name, axis = dir(h, `${h}Middle1`)
      const palm = new THREE.Vector3().crossVectors(dir(`${h}Pinky1`, `${h}Index1`), axis).multiplyScalar(s)
      const flat = (x: THREE.Vector3) => x.clone().sub(axis.clone().multiplyScalar(x.dot(axis))).normalize()
      const a = flat(palm), t = flat(to)
      if (a.dot(t) < -0.999) b.rotateOnWorldAxis(axis, Math.PI); else turn(b, a, t)
      for (const [fi, k] of [['Index', 1], ['Ring', -1], ['Pinky', -1.5]] as const) {
        const root = `${h}${fi}1`, d = dir(root, `${h}${fi}2`), side = dir(`${h}Middle1`, root)
        const r = THREE.MathUtils.degToRad(splay * Math.abs(k))
        turn(f.bone(root), d, d.clone().multiplyScalar(Math.cos(r)).add(flat(side).multiplyScalar(Math.sin(r))).normalize())
      }
      continue
    }
    const child = name.replace(/(Arm|ForeArm|UpLeg|Leg|Foot|Neck)$/, (m) => CHILD[m])
    turn(b, dir(name, child), to)
  }
}

// ------------------------------------------------------------------------------------------------ props
/** A knitted wool cap: a dome with a turned-up brim and a bobble, ribbed knit, red-brown (the one warm colour). */
function cap(r: number, seed: number): THREE.Group {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128
  const g = c.getContext('2d')!, R = rng(seed)
  g.fillStyle = '#8a3a26'; g.fillRect(0, 0, 256, 128)
  for (let x = 0; x < 256; x += 8) { g.fillStyle = 'rgba(40,10,5,0.07)'; g.fillRect(x, 0, 3, 128) } // knit ribs
  for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '255,220,200' : '30,8,4'},${R() * 0.05})`; g.fillRect(R() * 256, R() * 128, 2, 2) } // fuzz
  const knit = new THREE.CanvasTexture(c); knit.colorSpace = THREE.SRGBColorSpace; knit.wrapS = knit.wrapT = THREE.RepeatWrapping
  const mat = new THREE.MeshStandardMaterial({ map: knit, bumpMap: knit, bumpScale: 1.5, roughness: 0.9 })
  const prof: [number, number][] = []
  for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI / 2; prof.push([Math.cos(a) * r, Math.sin(a) * r * 0.95]) }
  prof.reverse() // top to rim
  prof.push([r * 1.07, -0.02 * r], [r * 1.1, -0.2 * r], [r * 1.06, -0.36 * r], [r * 0.98, -0.34 * r]) // the turned-up brim
  const dome = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 40), mat)
  const bob = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.3, 2), mat)
  bob.position.y = r * 0.98
  const out = new THREE.Group(); out.add(dome, bob)
  out.traverse((o) => { o.castShadow = o.receiveShadow = true })
  return out
}

/** Keeps the triangles of `geo` (world-space via `m`) for which `keep(centroid)` holds. */
function filterTris(geo: THREE.BufferGeometry, m: THREE.Matrix4, keep: (c: THREE.Vector3) => boolean) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone(), pos = g.attributes.position, out = new THREE.BufferGeometry()
  const ok: number[] = [], a = new THREE.Vector3()
  for (let t = 0; t < pos.count; t += 3) {
    const c = new THREE.Vector3()
    for (let k = 0; k < 3; k++) c.add(a.fromBufferAttribute(pos, t + k).applyMatrix4(m))
    if (keep(c.divideScalar(3))) ok.push(t)
  }
  for (const [name, attr] of Object.entries(g.attributes)) {
    const n = attr.itemSize, src = attr.array as Float32Array, dst = new Float32Array(ok.length * 3 * n)
    ok.forEach((t, i) => dst.set(src.subarray(t * n, (t + 3) * n), i * 3 * n))
    out.setAttribute(name, new THREE.BufferAttribute(dst, n))
  }
  return out
}

/** One skate of the pair (the standing one), steel blade and leather boot, as a group with the boot's sole at y = 0,
 *  toe +z, heel at z = 0, `len` long. */
async function oneSkate(len: number): Promise<THREE.Group> {
  const gl = await new GLTFLoader().loadAsync('/art/skates/skates.glb')
  gl.scene.updateMatrixWorld(true)
  const meshes: THREE.Mesh[] = []
  gl.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && /^(blades|shoe|tongue|lace)default/.test(m.name)) meshes.push(m) })
  const box = new THREE.Box3(); for (const m of meshes) box.expandByObject(m)
  const midX = (box.min.x + box.max.x) / 2 // the pair stands side by side along x: keep the half with the taller skate
  const half = (left: boolean) => { const b = new THREE.Box3(); for (const m of meshes) { const g = filterTris(m.geometry, m.matrixWorld, (c) => (c.x < midX) === left); g.computeBoundingBox(); if (g.attributes.position.count) b.union(g.boundingBox!) } return b }
  const [bl, br] = [half(true), half(false)]
  const left = bl.max.y - bl.min.y > br.max.y - br.min.y
  const skate = new THREE.Group()
  for (const m of meshes) {
    const geo = filterTris(m.geometry, m.matrixWorld, (c) => (c.x < midX) === left)
    const mt = (m.material as THREE.MeshStandardMaterial).clone()
    if (/^blades/.test(m.name)) Object.assign(mt, { metalness: 1, roughness: 0.2, envMapIntensity: 2.5 }) // steel
    else if (/^lace/.test(m.name)) Object.assign(mt, { roughness: 0.85 })
    else Object.assign(mt, { metalness: 0, roughness: 0.6 }) // leather
    const mesh = new THREE.Mesh(geo, mt); mesh.castShadow = mesh.receiveShadow = true
    skate.add(mesh)
  }
  // its frame: the blade's long axis (principal axis of its vertices across the ground), toe away from the tall shaft
  // (which stands over the heel)
  const all: THREE.Vector3[] = []
  for (const m of skate.children as THREE.Mesh[]) { const q = m.geometry.attributes.position; for (let i = 0; i < q.count; i += 3) all.push(new THREE.Vector3().fromBufferAttribute(q, i)) }
  const blade = (skate.children[0] as THREE.Mesh).geometry.attributes.position // (blades first, as in the file)
  let mx = 0, mz = 0, cxx = 0, czz = 0, cxz = 0
  for (let i = 0; i < blade.count; i++) { mx += blade.getX(i) / blade.count; mz += blade.getZ(i) / blade.count }
  for (let i = 0; i < blade.count; i++) { const x = blade.getX(i) - mx, z = blade.getZ(i) - mz; cxx += x * x; czz += z * z; cxz += x * z }
  const th = 0.5 * Math.atan2(2 * cxz, cxx - czz), ax = new THREE.Vector3(Math.cos(th), 0, Math.sin(th))
  const yTop = Math.max(...all.map((v) => v.y)), top = all.filter((v) => v.y > yTop - 2) // the shaft's top 2 model units
  const shaft = top.reduce((s, v) => s + v.x * ax.x + v.z * ax.z, 0) / top.length, centre = mx * ax.x + mz * ax.z
  if (shaft > centre) ax.negate() // toe away from the shaft
  const inner = new THREE.Group(); inner.add(skate)
  inner.quaternion.setFromUnitVectors(ax, new THREE.Vector3(0, 0, 1))
  inner.updateMatrixWorld(true)
  const b = new THREE.Box3().setFromObject(inner), size = b.getSize(new THREE.Vector3())
  inner.position.set(-(b.min.x + b.max.x) / 2, -b.min.y - size.y * 0.28, -b.min.z) // heel at z = 0, the blade below the sole
  const holder = new THREE.Group(); holder.add(inner)
  holder.scale.setScalar(len / size.z)
  return holder
}

/** Rink ice: dark glossy blue-grey, fine skate scratches criss-crossing it, a soft frost haze (no crystals: they
 *  tile into blocks), `repeat`ed so the scratches stay fine. */
function rinkTexture(seed: number): THREE.CanvasTexture {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S
  const g = c.getContext('2d')!, R = rng(seed + 11)
  g.fillStyle = '#5f8299'; g.fillRect(0, 0, S, S)
  for (let i = 0; i < 30; i++) { // cloudy depth and a frost haze, wrapped so the repeat has no seams
    const x = R() * S, y = R() * S, r = 60 + R() * 200
    for (const [dx, dy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) {
      const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r)
      gr.addColorStop(0, `rgba(${R() < 0.5 ? '200,222,238' : '50,80,108'},0.1)`); gr.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = gr; g.fillRect(x + dx - r, y + dy - r, 2 * r, 2 * r)
    }
  }
  g.lineCap = 'round'
  for (let i = 0; i < 80; i++) { // scratches: long shallow arcs, mostly along the skating direction
    const x = R() * S, y = R() * S, a = (R() - 0.5) * 1.4 + (R() < 0.3 ? Math.PI / 2 : 0), L = 200 + R() * 500, bend = (R() - 0.5) * 360
    g.strokeStyle = `rgba(225,240,252,${0.1 + R() * 0.22})`; g.lineWidth = 0.6 + R() * 1.0
    for (const [dx, dy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) {
      g.beginPath(); g.moveTo(x + dx, y + dy)
      g.quadraticCurveTo(x + dx + Math.cos(a) * L / 2 - Math.sin(a) * bend, y + dy + Math.sin(a) * L / 2 + Math.cos(a) * bend, x + dx + Math.cos(a) * L, y + dy + Math.sin(a) * L)
      g.stroke()
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3)
  t.anisotropy = 8
  return t
}

// ------------------------------------------------------------------------------------------------ the scene
export async function starfishScene(ctx: StarCtx, cam: THREE.PerspectiveCamera) {
  const p = ctx.pic, R = rng(p.seed)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#16222e')
  scene.fog = new THREE.Fog('#16222e', p.fogNear, p.fogFar)

  // the goblin, bind pose, standing; dressed (one skate, cap) before the pose so both ride their bones
  const f = await ctx.figure('/art/characters/game/goblin.glb', '', 0, 1.25)
  f.wrap.updateMatrixWorld(true)
  const foot = f.at('RightFoot'), toe = f.at('RightToe_End')
  const footL = Math.hypot(toe.x - foot.x, toe.z - foot.z), skate = await oneSkate(footL * 1.75) // a little bigger than his foot: never the biggest shape
  skate.position.set(foot.x, 0, foot.z - footL * 0.55)
  skate.updateMatrixWorld(true); f.bone('RightFoot').attach(skate)
  const head = f.at('Head'), crown = f.at('HeadTop_End'), hr = crown.distanceTo(head)
  const [cr, cy, cz, ct] = [0.72, -0.3, -0.7, -1.35] // size, up, back, tilt (x head radius): pushed back, ears free
  const hat = cap(hr * cr, p.seed)
  hat.position.copy(crown).add(new THREE.Vector3(0, hr * cy, hr * cz))
  hat.rotation.x = ct // pulled onto the back of the head
  hat.updateMatrixWorld(true); f.bone('Head').attach(hat)
  applyPose(f, p.pose, p.splay)

  // lay him down: his forward (+z) to the ground, his up toward the bank (heading), head pitched down into it
  f.wrap.updateMatrixWorld(true)
  const hips = f.at('Hips')
  const body = new THREE.Group(); body.add(f.wrap); f.wrap.position.sub(hips)
  const yaw = THREE.MathUtils.degToRad(p.heading), pitch = THREE.MathUtils.degToRad(p.pitch)
  const h = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw))
  const Y = h.clone().multiplyScalar(Math.cos(pitch)).addScaledVector(UP, -Math.sin(pitch))
  const Z = UP.clone().multiplyScalar(-Math.cos(pitch)).addScaledVector(h, -Math.sin(pitch))
  body.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(Y, Z), Y, Z))
  body.position.copy(V(p.hips))
  body.updateMatrixWorld(true)
  scene.add(body)
  body.updateMatrixWorld(true)

  // body footprint (2D capsules over the snow): the snow rim heaps round it, thickest at the head
  const seg = (a: string, b: string, r: number, rim = 1) => [f.at(a), f.at(b), r, rim] as const // rim: the heap's share
  const caps = [seg('Hips', 'Spine2', 0.2), seg('Spine2', 'Head', 0.17), seg('Head', 'HeadTop_End', 0.13), seg('LeftArm', 'LeftForeArm', 0.07, 0.7),
    seg('LeftForeArm', 'LeftHand', 0.06, 0.7), seg('LeftHand', 'LeftHandMiddle4', 0.06, 0.7), seg('RightArm', 'RightForeArm', 0.07, 0.7),
    seg('RightForeArm', 'RightHand', 0.06, 0.7), seg('RightHand', 'RightHandMiddle4', 0.06, 0.7), seg('LeftUpLeg', 'LeftLeg', 0.09, 0.7),
    seg('LeftLeg', 'LeftFoot', 0.07, 0.6), seg('LeftFoot', 'LeftToe_End', 0.06, 0.6), seg('RightUpLeg', 'RightLeg', 0.09, 0.7)] // a rim round all of him
  /** Distance (across the ground) from the body's outline, and the rim share of the nearest part. */
  const d2 = (x: number, z: number): [number, number] => {
    let best = 9, k = 1
    for (const [a, b, r, rim] of caps) {
      const ax = b.x - a.x, az = b.z - a.z, t = Math.min(1, Math.max(0, ((x - a.x) * ax + (z - a.z) * az) / (ax * ax + az * az || 1)))
      const d = Math.hypot(x - a.x - ax * t, z - a.z - az * t) - r
      if (d < best) { best = d; k = rim }
    }
    return [best, k]
  }
  // parts pressed into the snow: the surface round them goes to `bury` metres above the part's axis (half sunk at 0)
  const sunk = Object.entries(p.bury).map(([k, b]) => { const [a, c] = k.split('-'); return [f.at(a), f.at(c), b] as const })
  const pressed = (x: number, z: number, y: number, lip: number) => {
    for (const [a, b, lift] of sunk) {
      const ax = b.x - a.x, az = b.z - a.z, t = Math.min(1, Math.max(0, ((x - a.x) * ax + (z - a.z) * az) / (ax * ax + az * az || 1)))
      const d = Math.hypot(x - a.x - ax * t, z - a.z - az * t), top = a.y + (b.y - a.y) * t + lift
      y += (top - y) * (1 - ss(0.03, 0.22, d)) * lip
    }
    return y
  }
  const hp = V(p.hips), headP = f.at('Head'), feetP = f.at('LeftFoot').add(f.at('RightLeg')).multiplyScalar(0.5)
  const along = (x: number, z: number) => (x - hp.x) * h.x + (z - hp.z) * h.z // metres toward the head
  const across = (x: number, z: number) => (x - hp.x) * h.z - (z - hp.z) * h.x
  const headU = along(headP.x, headP.z), feetU = along(feetP.x, feetP.z)
  const bumps = Array.from({ length: 14 }, () => [R() * 6 - 3, R() * 6 - 3, 0.3 + R() * 0.8, 0.02 + R() * 0.05])
  const edgeAt = (w: number) => p.edge + 0.12 * Math.sin(w * 0.9 + 0.4) - 0.05 * w // the rink edge, a gentle curve
  const height = (x: number, z: number, heaped = true) => {
    const u = along(x, z), w = across(x, z), e = edgeAt(w)
    const top = p.bank - Math.max(u, -0.25) * Math.tan(pitch) // the bank leans with him: lower where his head went in
    let y = -0.12 + (top + 0.12) * ss(e - 0.1, e + 0.6, u) // a soft rounded lip, no wall
    if (u > e - 0.1) for (const [bx, bz, s, a] of bumps) y += a * Math.exp(-((x - bx) ** 2 + (z - bz) ** 2) / (s * s)) * ss(e, e + 0.5, u)
    const fz = ss(e - 0.1, e + 0.2, u) * (1 - ss(feetU - 0.1, feetU + 0.15, u)) // the ploughed furrow, rink edge to his feet
    y -= fz * p.bank * 0.85 * Math.exp(-((w / 0.24) ** 2))
    y += fz * 0.12 * Math.exp(-(((Math.abs(w) - 0.4) / 0.12) ** 2)) // its sides heaped up
    y = pressed(x, z, y, ss(e + 0.05, e + 0.35, u)) // (not on the lip: his feet come off it)
    const [d, k] = d2(x, z)
    if (p.heap && heaped) { // snow pushed up between his thighs, crotch to past the knees: hides the hip cloth's skin there
      const [top, u0, u1] = p.heap, half = 0.04 + 0.6 * Math.max(0, -u) // the gap between the thighs widens to the knees
      const t = ss(u1 - 0.1, u1, u) * (1 - ss(u0 - 0.06, u0, u)) * Math.exp(-2 * (w / half) ** 2) * ss(-0.03, 0.03, d)
      if (top > y) y += (top - y) * t
    }
    const rim = k * (0.07 + 0.08 * ss(feetU, headU + 0.2, u)) // the pushed-up rim, thickest at the head
    if (u > e && d > -0.02) y += rim * Math.exp(-(((d - 0.08) / 0.08) ** 2)) * ss(e, e + 0.4, u) * ss(-0.02, 0.03, d)
    return y
  }

  // the bank: Terrain snow over a displaced plane (the ice covers what dips below it)
  const snow = await snowMaterial(ctx.tex, 4, 0.88)
  const ground = new THREE.PlaneGeometry(7, 7, 280, 280).rotateX(-Math.PI / 2)
  const pos = ground.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i) + hp.x, pos.getZ(i) + hp.z))
  ground.translate(hp.x, 0, hp.z); ground.computeVertexNormals()
  const bank = new THREE.Mesh(ground, snow); bank.receiveShadow = bank.castShadow = true

  // the rink: batchc's lake ice, two skate grooves straight off it toward his feet, frost along the edge
  const ice = new THREE.Mesh(new THREE.PlaneGeometry(8, 8).rotateX(-Math.PI / 2),
    new THREE.MeshPhysicalMaterial({ map: rinkTexture(p.seed), roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.6 }))
  ice.position.set(hp.x, 0, hp.z); ice.receiveShadow = true
  const marks = new THREE.Group()
  const grooveMat = new THREE.MeshStandardMaterial({ color: '#4a6a84', roughness: 0.6, transparent: true, opacity: 0.9 })
  const e0 = edgeAt(0)
  for (const off of [-0.06, 0.06]) {
    const L = 3.4, g = new THREE.Mesh(new THREE.PlaneGeometry(0.022, L).rotateX(-Math.PI / 2), grooveMat)
    g.rotation.y = yaw - Math.PI / 2 // its length along the heading
    const c = hp.clone().addScaledVector(h, e0 - L / 2 + 0.05).add(new THREE.Vector3(h.z, 0, -h.x).multiplyScalar(off))
    g.position.set(c.x, 0.002, c.z); marks.add(g)
    const ga = c.clone().addScaledVector(h, L / 2), gb = hp.clone().addScaledVector(h, feetU).add(new THREE.Vector3(h.z, 0, -h.x).multiplyScalar(off)) // on into the furrow floor
    const pts = Array.from({ length: 24 }, (_, i) => { const q = ga.clone().lerp(gb, i / 23); return new THREE.Vector3(q.x, height(q.x, q.z, false) + 0.006, q.z) }) // (under the heap between his thighs)
    marks.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.008, 4), grooveMat))
  }
  const fc = document.createElement('canvas'); fc.width = 512; fc.height = 64
  const fg = fc.getContext('2d')!
  for (let i = 0; i < 2200; i++) { const y = R() ** 1.6 * 64; fg.fillStyle = `rgba(245,250,255,${(1 - y / 64) * (0.1 + R() * 0.3)})`; fg.beginPath(); fg.arc(R() * 512, 64 - y, 0.4 + R() * 0.9, 0, 7); fg.fill() } // soft rime, no blocks
  const frostTex = new THREE.CanvasTexture(fc); frostTex.colorSpace = THREE.SRGBColorSpace
  const frost = new THREE.Mesh(new THREE.PlaneGeometry(6, 0.5).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: frostTex, transparent: true, roughness: 0.7, depthWrite: false }))
  frost.rotation.y = yaw + Math.PI / 2 // along the edge, densest at it
  const fcen = hp.clone().addScaledVector(h, e0 - 0.2)
  frost.position.set(fcen.x, 0.003, fcen.z); marks.add(frost)

  // the spray: a low cloud of flakes still settling over him, a few clumps of snow on his back and on the ice
  const fl: number[] = []
  for (let i = 0; i < 150; i++) { // most of it round his head and shoulders, where he went in
    const u = headU * (0.2 + R() ** 0.7 * 1.1), w = (R() - 0.5) * (0.6 + R())
    fl.push(hp.x + h.x * u + h.z * w, p.bank + 0.05 + R() ** 2 * 0.45, hp.z + h.z * u - h.x * w)
  }
  const flakes = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(fl, 3)),
    new THREE.PointsMaterial({ map: softDot(), color: '#f2f8ff', size: 0.03, transparent: true, opacity: 0.9, depthWrite: false }))
  const puff: number[] = [] // the cloud itself: a few big faint puffs
  for (let i = 0; i < 14; i++) { const u = headU * (0.4 + R() * 0.8), w = (R() - 0.5) * 0.9; puff.push(hp.x + h.x * u + h.z * w, p.bank + 0.1 + R() * 0.25, hp.z + h.z * u - h.x * w) }
  const cloud = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(puff, 3)),
    new THREE.PointsMaterial({ map: softDot(), color: '#eef5ff', size: 0.32, transparent: true, opacity: 0.22, depthWrite: false }))
  const clumps = new THREE.Group()
  const clump = (at: THREE.Vector3, r: number) => {
    const g = mergeVertices(new THREE.IcosahedronGeometry(r, 2).deleteAttribute('uv').deleteAttribute('normal'))
    const q = g.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < q.count; i++) { const k = 0.75 + R() * 0.45; q.setXYZ(i, q.getX(i) * k, q.getY(i) * k * 0.75, q.getZ(i) * k) }
    g.computeVertexNormals()
    const m = new THREE.Mesh(g, snow); m.position.copy(at); m.castShadow = m.receiveShadow = true; clumps.add(m)
  }
  const back = (a: string, b: string, t: number) => f.at(a).lerp(f.at(b), t)
  clump(back('Spine', 'Spine2', 0.3).add(new THREE.Vector3(0.03, 0.1, 0.05)), 0.05)
  clump(back('Spine1', 'Spine2', 0.8).add(new THREE.Vector3(-0.05, 0.1, -0.06)), 0.035)
  clump(back('Hips', 'LeftUpLeg', 0.9).add(new THREE.Vector3(0, 0.08, 0)), 0.03)
  for (let i = 0; i < 4; i++) {
    const u = e0 - 0.1 - R() * 0.4, w = (R() - 0.5) * 0.8
    clump(new THREE.Vector3(hp.x + h.x * u + h.z * w, 0.005, hp.z + h.z * u - h.x * w), 0.01 + R() * 0.015)
  }

  // sparkle on the bank (sparse) and a few pines along the top edge, out in the fog
  const gl: number[] = []
  for (let i = 0; i < 160; i++) {
    const x = hp.x + R() * 5 - 2.5, z = hp.z + R() * 5 - 2.5
    if (along(x, z) < edgeAt(across(x, z)) + 0.3 || d2(x, z)[0] < 0.02) continue
    gl.push(x, height(x, z) + 0.004, z)
  }
  const pines = new PineForest(p.pines.map(([nx, b, s]) => { // [screen x -1..1, metres in from the top edge, scale]: crowns cropped by it
    cam.updateMatrixWorld(true)
    const ray = new THREE.Vector3(nx, 1, 0.5).unproject(cam).sub(cam.position).normalize()
    let t = 0.5; while (t < 20 && cam.position.y + ray.y * t > height(cam.position.x + ray.x * t, cam.position.z + ray.z * t)) t += 0.02
    const g = cam.position.clone().addScaledVector(ray, t), back = new THREE.Vector3(ray.x, 0, ray.z).normalize()
    g.addScaledVector(back, -b)
    return [g.x, height(g.x, g.z) - 0.05, g.z, s]
  }), 3)

  if (!POSE_CHECK) scene.add(bank, ice, marks, flakes, cloud, clumps, glintPoints(gl))
  scene.add(pines.group)
  const lights = ctx.rig(scene, cam, V(p.target), 2.4, p)
  lights.key.shadow.radius = 6
  lights.fill.color.set('#a9c6f0'); lights.fill.intensity *= 0.3 // a weak fill and sky: the body's shadow reads on the bank
  scene.add(new THREE.HemisphereLight('#9fbde6', '#2e3e52', 0.2)) // snow in shadow goes blue-grey
  return { scene, vignette: p.vignette, env: 0.25 } // a dim sky: the low key's shadows carry
}
