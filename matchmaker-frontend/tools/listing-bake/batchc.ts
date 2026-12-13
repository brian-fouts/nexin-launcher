// Listing pictures, batch C (docs/art/game-listing.md 5, 7, 10): Ice Shenanigans' skates, the Checkers 3x3 position
// and Texas Hold'em's 7-2 offsuit, ALL IN. Built from bake.ts's shared helpers (passed in: rig, backdrop, textures),
// kept apart only for the tool's per-file size limit.
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { captionLayer, loadCinzel, rng } from './parts'
import { checkersSquares, type CheckersBoard } from './checkers'

type V3 = [number, number, number]
type Pic = { seed: number; camera: V3; target: V3; backdrop?: [string, string]; [k: string]: unknown }
type Rig = { key: THREE.DirectionalLight; fill: THREE.DirectionalLight; rim: THREE.DirectionalLight }
type Built = { scene: THREE.Scene; vignette?: number; env?: number; overlay?: string }
export type Ctx = {
  pic: Pic; N: number
  rig: (scene: THREE.Scene, cam: THREE.PerspectiveCamera, target: THREE.Vector3, span: number, pic: never) => Rig
  backdrop: (centre: string, corner: string, cx?: number, cy?: number) => THREE.Texture
  tex: (url: string, repeat?: number, srgb?: boolean) => Promise<THREE.Texture>
}

const V = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2])

/** A ground that shows only the shadows cast on it (contact shadows over the backdrop). */
function shadowCatcher(size: number, y: number, opacity: number) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity }))
  m.position.y = y
  m.receiveShadow = true
  return m
}

// ------------------------------------------------------------------------------------------------ Ice Shenanigans
/** Lake ice: blue-white, a few long skate scratches, frost crystals gathered toward the edges (canvas, seeded). */
function iceTexture(seed: number): THREE.CanvasTexture {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S
  const g = c.getContext('2d')!, R = rng(seed)
  const bg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * 0.7)
  bg.addColorStop(0, '#9ec4dc'); bg.addColorStop(0.6, '#86b0cc'); bg.addColorStop(1, '#b8d4e6')
  g.fillStyle = bg; g.fillRect(0, 0, S, S)
  for (let i = 0; i < 40; i++) { // cloudy depth under the surface
    const x = R() * S, y = R() * S, r = 40 + R() * 160
    const gr = g.createRadialGradient(x, y, 0, x, y, r)
    gr.addColorStop(0, `rgba(${R() < 0.5 ? '230,242,250' : '60,100,130'},${0.05 + R() * 0.08})`); gr.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  g.lineCap = 'round'
  for (let i = 0; i < 26; i++) { // skate scratches: long shallow arcs
    const x = R() * S, y = R() * S, a = R() * Math.PI, L = 200 + R() * 500, bend = (R() - 0.5) * 160
    g.strokeStyle = `rgba(240,248,255,${0.25 + R() * 0.35})`; g.lineWidth = 0.8 + R() * 1.6
    g.beginPath(); g.moveTo(x, y)
    g.quadraticCurveTo(x + Math.cos(a) * L / 2 - Math.sin(a) * bend, y + Math.sin(a) * L / 2 + Math.cos(a) * bend, x + Math.cos(a) * L, y + Math.sin(a) * L)
    g.stroke()
  }
  for (let i = 0; i < 900; i++) { // frost crystals, thicker toward the edges
    const x = R() * S, y = R() * S, e = Math.max(Math.abs(x / S - 0.5), Math.abs(y / S - 0.5)) * 2
    if (R() > e ** 3) continue
    const r = 2 + R() * 7, a0 = R() * Math.PI
    g.strokeStyle = `rgba(250,253,255,${0.4 + R() * 0.5})`; g.lineWidth = 0.7
    for (let k = 0; k < 3; k++) { const a = a0 + (k * Math.PI) / 3; g.beginPath(); g.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r); g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); g.stroke() }
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}

async function skatesScene(ctx: Ctx, cam: THREE.PerspectiveCamera): Promise<Built> {
  const p = ctx.pic
  const scene = new THREE.Scene()
  scene.background = ctx.backdrop(p.backdrop![0], p.backdrop![1], 0.5, 0.42)
  // the pair as modelled (one standing, one tipped onto its side), without the model's own ice and stray helpers
  const gl = await new GLTFLoader().loadAsync('/art/skates/skates.glb')
  const keep = /^(blades|shoe|tongue|lace)default/ // (three drops the ":" from node names)
  const drop: THREE.Object3D[] = []
  gl.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && !keep.test(o.name)) drop.push(o) })
  for (const o of drop) o.removeFromParent()
  gl.scene.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    m.castShadow = m.receiveShadow = true
    const mt = m.material as THREE.MeshStandardMaterial
    if (/^blades/.test(m.name)) Object.assign(mt, { metalness: 1, roughness: 0.2, envMapIntensity: 2.5 }) // steel
    else if (/^lace/.test(m.name)) Object.assign(mt, { roughness: 0.85 })
    else Object.assign(mt, { metalness: 0, roughness: 0.6 }) // leather
  })
  const box = new THREE.Box3().setFromObject(gl.scene)
  const pair = new THREE.Group()
  pair.add(gl.scene)
  gl.scene.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2)
  pair.scale.setScalar(1 / (box.max.y - box.min.y)) // the pair one unit tall
  pair.rotation.y = (p.yaw as number) ?? 0
  scene.add(pair)
  // the ice: glossy, a little clear, reflecting the studio
  // a patch of ice that fades into the night backdrop at its rim (no hard horizon)
  const fc = document.createElement('canvas'); fc.width = fc.height = 256
  const fg = fc.getContext('2d')!, fr = fg.createRadialGradient(128, 128, 0, 128, 128, 128)
  fr.addColorStop(0, '#fff'); fr.addColorStop(0.45, '#fff'); fr.addColorStop(1, '#000')
  fg.fillStyle = fr; fg.fillRect(0, 0, 256, 256)
  const ice = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 4.5).rotateX(-Math.PI / 2),
    new THREE.MeshPhysicalMaterial({ map: iceTexture(p.seed), color: (p.ice as string) ?? '#a8c0d4', alphaMap: new THREE.CanvasTexture(fc), transparent: true,
      roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.2 }))
  ice.receiveShadow = true
  scene.add(ice)
  const target = V(p.target)
  ctx.rig(scene, cam, target, 1.4, p as never)
  return { scene, vignette: 0.9 }
}


// ------------------------------------------------------------------------------------------------ Checkers
/** A checkers man: a lathe with a ridged rim (diameter 1, height `h`), lacquer, the rim's top edge worn paler. */
function checkerMan(color: string, h: number, seed: number): THREE.Mesh {
  const prof: [number, number][] = [[0, 0], [0.47, 0], [0.5, 0.02], [0.5, h - 0.02], [0.47, h], [0.42, h], [0.4, h - 0.015], [0.36, h - 0.02], [0.33, h - 0.01], [0.3, h - 0.02], [0.27, h - 0.01], [0.24, h - 0.02], [0.2, h - 0.025], [0, h - 0.025]]
  const geo = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 64)
  // the edge ridges on the side (coin-like knurl), as vertex displacement
  const pos = geo.attributes.position as THREE.BufferAttribute, R = rng(seed)
  const base = new THREE.Color(color), col: number[] = []
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), r = Math.hypot(x, z), a = Math.atan2(z, x)
    if (r > 0.49 && y > 0.03 && y < h - 0.03) { const k = 1 + 0.012 * Math.cos(a * 36); pos.setXYZ(i, x * k, y, z * k) }
    const wear = r > 0.44 && y > h - 0.03 && R() < 0.5 ? 0.25 + R() * 0.25 : 0 // rubbed lacquer on the rim's top edge
    const c = base.clone().lerp(new THREE.Color('#8a7a68'), wear)
    col.push(c.r, c.g, c.b)
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  geo.computeVertexNormals()
  const m = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.2 }))
  m.castShadow = m.receiveShadow = true
  return m
}

async function checkersScene(ctx: Ctx, cam: THREE.PerspectiveCamera): Promise<Built> {
  const p = ctx.pic
  const squares = checkersSquares(p.board as CheckersBoard) // throws unless legal (and tested in listingBake.test.ts)
  const scene = new THREE.Scene()
  scene.background = ctx.backdrop(p.backdrop![0], p.backdrop![1], 0.5, 0.42)
  const [light, dark] = await Promise.all([ctx.tex('/art/textures/wood/ash_veneer_diff_1k.jpg', 0.5), ctx.tex('/art/textures/wood/black_walnut_veneer_02_diff_1k.jpg', 0.5)])
  const board = new THREE.Group()
  for (const q of squares) { // 1 unit squares; row 0 nearest the camera (+z), col 0 on the left (-x)
    const t = (q.dark ? dark : light).clone() // walnut stained dark, the ash kept maple-pale
    t.offset.set(q.col * 0.31, q.row * 0.27); t.rotation = q.row % 2 ? 0 : Math.PI / 2; t.needsUpdate = true
    const sq = new THREE.Mesh(new THREE.BoxGeometry(1, 0.06, 1), new THREE.MeshPhysicalMaterial({ map: t, color: q.dark ? '#7a5238' : '#f4e6cc', roughness: 0.35, clearcoat: 0.4, clearcoatRoughness: 0.3 }))
    sq.position.set(q.col - 1, -0.03, 1 - q.row)
    sq.receiveShadow = true
    board.add(sq)
  }
  const frameMat = new THREE.MeshPhysicalMaterial({ map: dark, color: '#6a4a34', roughness: 0.35, clearcoat: 0.4 })
  for (const [w, d, x, z] of [[3.36, 0.18, 0, 1.59], [3.36, 0.18, 0, -1.59], [0.18, 3.0, 1.59, 0], [0.18, 3.0, -1.59, 0]]) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, d), frameMat)
    f.position.set(x, -0.02, z); f.castShadow = f.receiveShadow = true
    board.add(f)
  }
  const H = 0.78 / 5.5
  for (const q of squares) if (q.piece) {
    const man = checkerMan(q.piece === 'red' ? '#9e1f1a' : '#151313', H / 0.78, p.seed + q.row * 3 + q.col)
    man.scale.setScalar(0.78)
    man.position.set(q.col - 1, 0, 1 - q.row)
    man.rotation.y = q.row + q.col
    board.add(man)
  }
  scene.add(board, shadowCatcher(12, -0.07, 0.55))
  ctx.rig(scene, cam, V(p.target), 2.6, p as never)
  return { scene, vignette: 0.9 }
}

// ------------------------------------------------------------------------------------------------ Texas Hold'em
/** A suit pip as a path centred on (0, 0), `s` tall: spade or heart. */
function pip(g: CanvasRenderingContext2D, suit: 'S' | 'H', x: number, y: number, s: number, flip = false) {
  g.save(); g.translate(x, y); g.scale(s / 100, (flip ? -1 : 1) * s / 100)
  g.beginPath()
  if (suit === 'H') {
    g.moveTo(0, 42); g.bezierCurveTo(-30, 18, -50, 0, -50, -22); g.bezierCurveTo(-50, -44, -24, -54, 0, -30)
    g.bezierCurveTo(24, -54, 50, -44, 50, -22); g.bezierCurveTo(50, 0, 30, 18, 0, 42)
  } else {
    g.moveTo(0, -50); g.bezierCurveTo(20, -26, 50, -10, 50, 12); g.bezierCurveTo(50, 32, 26, 38, 6, 24)
    g.lineTo(14, 48); g.lineTo(-14, 48); g.lineTo(-6, 24)
    g.bezierCurveTo(-26, 38, -50, 32, -50, 12); g.bezierCurveTo(-50, -10, -20, -26, 0, -50)
  }
  g.fill(); g.restore()
}

/** A card face (own drawing): ivory stock, the standard pip layout for 2-10 (here 7 and 2), corner indices in Cinzel. */
async function cardFace(rank: number, suit: 'S' | 'H', seed: number): Promise<THREE.CanvasTexture> {
  await loadCinzel()
  const W = 500, Hh = 700, c = document.createElement('canvas'); c.width = W; c.height = Hh
  const g = c.getContext('2d')!, R = rng(seed)
  g.fillStyle = '#f3ecdc'; g.fillRect(0, 0, W, Hh)
  for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(120,100,70,${R() * 0.05})`; const x = R() * W, y = R() * Hh; g.fillRect(x, y, 2 + R() * 30, 1 + R() * 3) } // handling marks
  const ink = suit === 'H' ? '#b3171c' : '#16120f'
  g.fillStyle = ink
  // pip positions (x, y in 0-1 of the pip field; flipped below the middle), the standard layouts
  const L: Record<number, [number, number][]> = { 2: [[0.5, 0], [0.5, 1]], 7: [[0, 0], [1, 0], [0, 0.5], [1, 0.5], [0.5, 0.25], [0, 1], [1, 1]] }
  const fx = [140, 360], fy = [150, 550]
  for (const [u, v] of L[rank]) pip(g, suit, fx[0] + u * (fx[1] - fx[0]), fy[0] + v * (fy[1] - fy[0]), 92, v > 0.5)
  for (const flip of [false, true]) { // corner indices (rank over a small pip), the second upside down
    g.save(); if (flip) { g.translate(W, Hh); g.rotate(Math.PI) }
    g.font = '900 78px CinzelBake'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'
    g.fillText(String(rank), 52, 92)
    pip(g, suit, 52, 132, 44)
    g.restore()
  }
  g.strokeStyle = 'rgba(90,70,40,0.35)'; g.lineWidth = 6; g.strokeRect(3, 3, W - 6, Hh - 6) // worn edge
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}

/** A playing card, 0.63 x 0.88, round corners, a faint bend along its length. */
function card(face: THREE.Texture): THREE.Mesh {
  const w = 0.63, h = 0.88, r = 0.04, s = new THREE.Shape()
  s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r); s.lineTo(w / 2, h / 2 - r)
  s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); s.lineTo(-w / 2 + r, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r)
  s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2)
  const geo = new THREE.ShapeGeometry(s, 12)
  const pos = geo.attributes.position as THREE.BufferAttribute, uv = geo.attributes.uv as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i)
    uv.setXY(i, x / w + 0.5, y / h + 0.5)
    pos.setZ(i, 0.012 * (1 - (2 * x / w) ** 2)) // bowed a touch across its width
  }
  geo.computeVertexNormals()
  geo.rotateX(-Math.PI / 2)
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: face, roughness: 0.5, side: THREE.DoubleSide }))
  m.castShadow = m.receiveShadow = true
  return m
}

/** A clay chip: diameter 1, 0.085 thick, coloured with white edge spots. */
function chip(color: string): THREE.Mesh {
  const c = document.createElement('canvas'); c.width = 256; c.height = 16
  const g = c.getContext('2d')!
  g.fillStyle = color; g.fillRect(0, 0, 256, 16)
  g.fillStyle = '#efe8da'; for (let i = 0; i < 8; i++) g.fillRect(i * 32 + 6, 0, 14, 16)
  const side = new THREE.CanvasTexture(c); side.colorSpace = THREE.SRGBColorSpace
  const top = new THREE.MeshStandardMaterial({ color, roughness: 0.55 })
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.085, 40), [new THREE.MeshStandardMaterial({ map: side, roughness: 0.55 }), top, top])
  m.castShadow = m.receiveShadow = true
  return m
}

async function holdemScene(ctx: Ctx, cam: THREE.PerspectiveCamera): Promise<Built> {
  const p = ctx.pic
  const scene = new THREE.Scene()
  scene.background = ctx.backdrop(p.backdrop![0], p.backdrop![1], 0.5, 0.42)
  // the felt: dark green, faint nap, fading into the backdrop at its rim
  const fc = document.createElement('canvas'); fc.width = fc.height = 512
  const fg = fc.getContext('2d')!, fr = fg.createRadialGradient(256, 256, 0, 256, 256, 256)
  fr.addColorStop(0, '#1f5a34'); fr.addColorStop(0.55, '#174a2a'); fr.addColorStop(1, '#0b2414')
  fg.fillStyle = fr; fg.fillRect(0, 0, 512, 512)
  const felt = new THREE.Mesh(new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(fc), roughness: 0.95 }))
  ;(felt.material.map as THREE.Texture).colorSpace = THREE.SRGBColorSpace
  felt.receiveShadow = true
  scene.add(felt)
  // 7 of spades and 2 of hearts, fanned ~12 degrees, the 2 on top
  const [f7, f2] = await Promise.all([cardFace(7, 'S', p.seed), cardFace(2, 'H', p.seed + 1)])
  const c7 = card(f7), c2 = card(f2)
  c7.position.set(-0.33, 0.004, 0.03); c7.rotation.y = THREE.MathUtils.degToRad(6)
  c2.position.set(0.33, 0.012, 0.0); c2.rotation.y = THREE.MathUtils.degToRad(-6) // fanned 12 degrees: every pip in view
  scene.add(c7, c2)
  // the pushed stack of clay chips behind them, a little toppled
  const R = rng(p.seed + 7)
  const colors = ['#a8221c', '#1d3f7a', '#151515', '#a8221c', '#e8e0d0']
  for (let s = 0; s < 3; s++) {
    const n = 7 + Math.floor(R() * 5), x0 = -0.5 + s * 0.42, z0 = -0.75 - (s % 2) * 0.12
    for (let i = 0; i < n; i++) {
      const ch = chip(colors[(s + i) % colors.length])
      ch.scale.setScalar(0.34)
      ch.position.set(x0 + (R() - 0.5) * 0.02 + i * 0.003, 0.0145 + i * 0.0292, z0 + (R() - 0.5) * 0.02)
      ch.rotation.y = R() * 6
      scene.add(ch)
    }
  }
  ctx.rig(scene, cam, V(p.target), 1.6, p as never)
  const [cx, cy, size] = p.caption as number[]
  const overlay = await captionLayer(ctx.N, 'ALL IN', cx, cy, 0, ['#e0b553', '#a87a26'], size)
  return { scene, vignette: 0.9, overlay }
}

// ------------------------------------------------------------------------------------------------ registry
export function batchC(ctx: Ctx): Record<string, (cam: THREE.PerspectiveCamera) => Promise<Built>> {
  return {
    'ice-shenanigans': (cam) => skatesScene(ctx, cam),
    checkers: (cam) => checkersScene(ctx, cam),
    'texas-holdem': (cam) => holdemScene(ctx, cam),
  }
}
