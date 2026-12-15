// Parts for the listing picture bake (bake.ts): seeded random, the Gunner's wink edit, Chonk's hook and iron, and
// the caption layer, and the snow shared by Polar Pickup and Ice Shenanigans. Code only (tech L3): nothing here reads or writes model files.
import * as THREE from 'three'

/** Seeded random in [0, 1) (mulberry32). The bake also replaces Math.random with one, so the games' particle code
 *  (smoke, embers) gives the same picture every time (P3). */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export type Wink = { eye: [number, number, number, number]; open: [number, number]; mouth: [[number, number], [number, number]]; close: number; smile: number; clearHair?: number }

/** Closes one eye and lifts the mouth corners on a skinned face, in its bind pose (so every clip carries it), selected
 *  by UV on a 1024 atlas: `eye` = [cx, cy, rx, ry] of the eye to close, `open` = the other eye's centre, `mouth` = the
 *  corners (near side first). The lids close by `close` x the eye height with a smooth falloff, the corners rise by
 *  `smile` x the eye-mouth distance (more on the winking side), the cheek under the closed eye lifts. The closed eye's
 *  texels are repainted: lid skin sampled from around it, a curved lash line, a soft crease. */
export function wink(mesh: THREE.SkinnedMesh, w: Wink): { eyesMid: THREE.Vector3; em: number } {
  const geo = mesh.geometry
  const pos = geo.attributes.position as THREE.BufferAttribute, uv = geo.attributes.uv as THREE.BufferAttribute
  const T = 1024
  const near = (u: number, v: number, cx: number, cy: number, rx: number, ry: number) => Math.hypot((u - cx) / rx, (v - cy) / ry)
  const mean = (pick: (u: number, v: number) => boolean) => {
    const c = new THREE.Vector3(); let n = 0
    for (let i = 0; i < pos.count; i++) if (pick(uv.getX(i) * T, uv.getY(i) * T)) { c.add(new THREE.Vector3().fromBufferAttribute(pos, i)); n++ }
    if (!n) throw new Error('wink: no vertices at the given face UVs')
    return c.divideScalar(n)
  }
  const [ex, ey, erx, ery] = w.eye
  const eyeC = mean((u, v) => near(u, v, ex, ey, erx, ery) < 1)
  const otherC = mean((u, v) => near(u, v, w.open[0], w.open[1], erx, ery) < 1)
  const mouthC = mean((u, v) => near(u, v, (w.mouth[0][0] + w.mouth[1][0]) / 2, w.mouth[0][1], 16, 6) < 1)
  const eyesMid = eyeC.clone().add(otherC).multiplyScalar(0.5)
  const up = eyesMid.clone().sub(mouthC)
  const em = up.length()
  up.normalize()
  const eyeH = em * 0.22
  const v = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i) * T, vv = uv.getY(i) * T
    v.fromBufferAttribute(pos, i)
    const d = near(u, vv, ex, ey, erx * 1.5, ery * 2.2)
    if (d < 1) { // the lids: the upper down to the line, the lower up a little (a squeezed, happy closed eye)
      const fall = d < 0.7 ? 1 : (1 - (d - 0.7) / 0.3) ** 2 // flat-topped: the corners shut too
      const above = vv < ey ? 1 : -0.45 // atlas v grows downward: smaller v is above
      v.addScaledVector(up, -above * w.close * eyeH * fall)
    }
    const cheek = near(u, vv, ex, ey + ery * 2.6, erx * 1.8, ery * 2)
    if (cheek < 1) v.addScaledVector(up, 0.06 * em * (1 - cheek * cheek) ** 2) // the cheek pushed up under the wink
    w.mouth.forEach(([mx, my], k) => {
      const dm = near(u, vv, mx, my, 9, 7)
      if (dm < 1) v.addScaledVector(up, w.smile * em * (k === 0 ? 1.25 : 1) * (1 - dm * dm) ** 2)
    })
    pos.setXYZ(i, v.x, v.y, v.z)
  }
  // the closed eye's eyeball (geometry near that eye, mapped off the face's atlas area) shrunk into the socket, so
  // nothing dark shows at the corners of the shut lid
  const offFace = (u: number, vv: number) => u < Math.min(ex, w.open[0]) - 45 || u > Math.max(ex, w.open[0]) + 45 || vv < ey - 50 || vv > w.mouth[0][1] + 40
  const ball: number[] = []
  for (let i = 0; i < pos.count; i++) if (offFace(uv.getX(i) * T, uv.getY(i) * T) && v.fromBufferAttribute(pos, i).distanceTo(eyeC) < 0.3 * em) ball.push(i)
  if (ball.length) {
    const bc = ball.reduce((c, i) => c.add(v.fromBufferAttribute(pos, i)), new THREE.Vector3()).divideScalar(ball.length)
    for (const i of ball) { v.fromBufferAttribute(pos, i).sub(bc).multiplyScalar(0.4).add(bc); pos.setXYZ(i, v.x, v.y, v.z) }
  }
  pos.needsUpdate = true
  geo.computeVertexNormals()
  // the closed eye's texels: lid skin (sampled above and below the eye) over the eye, a lash line curving down, a crease
  const mat = mesh.material as THREE.MeshStandardMaterial
  const img = mat.map!.image as CanvasImageSource & { width: number; height: number }
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(img, 0, 0)
  const k = img.width / T
  const sample = (y: number) => { const d = g.getImageData((ex - erx) * k, y * k, 2 * erx * k, 2 * k).data; const s = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2] } const n = d.length / 4; return s.map((x) => Math.round(x / n)) }
  const top = sample(ey - ery - 6), bot = sample(ey + ery + 3)
  g.save(); g.scale(k, k)
  const lg = g.createLinearGradient(0, ey - ery - 1, 0, ey + ery + 1)
  lg.addColorStop(0, `rgb(${top.map((x) => Math.round(x * 0.92)).join(',')})`); lg.addColorStop(0.55, `rgb(${top.join(',')})`); lg.addColorStop(1, `rgb(${bot.join(',')})`)
  g.fillStyle = lg
  g.filter = 'blur(1.2px)'
  g.beginPath(); g.ellipse(ex, ey - 1, erx + 4, ery + 3.5, 0, 0, Math.PI * 2); g.fill() // the whole socket, corners and upper lashes too
  g.filter = 'none'
  g.strokeStyle = 'rgba(28,16,10,1)'; g.lineWidth = 4.5; g.lineCap = 'round' // the lash line, convex down
  g.beginPath(); g.moveTo(ex - erx - 1.5, ey - 1); g.quadraticCurveTo(ex, ey + ery * 1.0, ex + erx + 1.5, ey - 2); g.stroke()
  g.lineWidth = 1.1 // a few lashes off the line
  for (let i = 1; i < 6; i++) { const t = i / 6, x = ex - erx + t * 2 * erx, y = ey - 0.5 + 2 * t * (1 - t) * (ery * 0.9 + 0.5) - t * 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 1.2 * (t - 0.3), y + 2.2); g.stroke() }
  g.strokeStyle = 'rgba(90,55,40,0.35)'; g.lineWidth = 1 // the lid crease above
  g.beginPath(); g.moveTo(ex - erx + 1, ey - ery * 0.4); g.quadraticCurveTo(ex, ey - ery * 0.1 + 1, ex + erx - 1, ey - ery * 0.6); g.stroke()
  // the open eye: a catch-light (a small bright highlight up on the iris)
  const [ox, oy] = w.open
  const cl = g.createRadialGradient(ox + 2, oy - 1.5, 0, ox + 2, oy - 1.5, 2.2)
  cl.addColorStop(0, 'rgba(255,255,255,0.95)'); cl.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = cl; g.fillRect(ox - 2, oy - 6, 8, 8)
  g.restore()
  const t = new THREE.CanvasTexture(c)
  t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  mat.map = t
  mat.needsUpdate = true
  return { eyesMid, em }
}

/** Drops the dark hair strands of `mesh` (same bind space as the face) that hang within `r` of `centre` (any corner:
 *  the whole strand goes), so both eyes of a wink read. Only dark texels count as hair (the hood stays). */
export function clearHair(mesh: THREE.SkinnedMesh, centre: THREE.Vector3, r: number) {
  const geo = mesh.geometry
  const pos = geo.attributes.position as THREE.BufferAttribute, uv = geo.attributes.uv as THREE.BufferAttribute
  const img = (mesh.material as THREE.MeshStandardMaterial).map!.image as CanvasImageSource & { width: number; height: number }
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(img, 0, 0)
  const px = g.getImageData(0, 0, c.width, c.height).data
  const dark = (i: number) => {
    const x = Math.min(c.width - 1, Math.floor(uv.getX(i) * c.width)), y = Math.min(c.height - 1, Math.floor(uv.getY(i) * c.height))
    const k = (y * c.width + x) * 4
    return px[k] + px[k + 1] + px[k + 2] < 3 * 70
  }
  const idx = geo.index!.array, out: number[] = [], a = new THREE.Vector3()
  for (let t = 0; t < idx.length; t += 3) {
    let near = false, hair = true
    for (let q = 0; q < 3; q++) {
      const i = idx[t + q]
      if (a.fromBufferAttribute(pos, i).distanceTo(centre) < r) near = true
      if (!dark(i)) hair = false
    }
    if (!(near && hair)) out.push(idx[t], idx[t + 1], idx[t + 2])
  }
  if (out.length === idx.length) throw new Error('clearHair: no strands near the eyes')
  geo.setIndex(out)
}

/** Rusted iron (Chonk's hook and chain): dark worn iron with rust blotches, matte. */
export function rustedIron(seed: number, ghost = 0): THREE.MeshStandardMaterial {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const r = rng(seed)
  g.fillStyle = '#4a4540'; g.fillRect(0, 0, 128, 128)
  for (let i = 0; i < 70; i++) {
    const rust = r() < 0.55
    g.fillStyle = rust ? `rgba(${120 + r() * 40},${58 + r() * 20},${30 + r() * 10},0.5)` : `rgba(${50 + r() * 30},${46 + r() * 26},${42 + r() * 20},0.5)`
    g.beginPath(); g.arc(r() * 128, r() * 128, 3 + r() * 12, 0, Math.PI * 2); g.fill()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.78, metalness: 0.45, bumpMap: t, bumpScale: 0.6 })
  if (ghost) { m.transparent = true; m.opacity = ghost; m.depthWrite = false }
  return m
}

/** Chonk's meat hook in 3D (as shop-bake builds it): chonkArt's outline extruded, an eye for the chain, a barb.
 *  Hook units (about 40 long): the shank toward -x (the eye at x = -16), the curve at +x, hanging below. */
export function meatHook(mat: THREE.Material): THREE.Group {
  // one round-section iron rod (r 1.6, game units) bent along the hook: the straight shank, the bend round a centre
  // 8 below it, the point coming back up; a cone tip on the end, an eye ring on the shank's far end
  const g = new THREE.Group()
  const R = 8, r = 1.6, pts: THREE.Vector3[] = []
  for (let x = -12; x < 0; x += 2) pts.push(new THREE.Vector3(x, 0, 0))
  for (let i = 0; i <= 16; i++) { const t = Math.PI / 2 - (i / 16) * Math.PI * 1.3; pts.push(new THREE.Vector3(Math.cos(t) * R, -R + Math.sin(t) * R, 0)) }
  const path = new THREE.CatmullRomCurve3(pts)
  g.add(new THREE.Mesh(new THREE.TubeGeometry(path, 96, r, 14, false), mat))
  const end = path.getPoint(1), tan = path.getTangent(1)
  const tip = new THREE.Mesh(new THREE.ConeGeometry(r, 4.5, 14).translate(0, 2.25, 0), mat) // the point
  tip.position.copy(end)
  tip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tan)
  g.add(tip)
  const cap = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 8), mat) // the shank's rounded end under the eye
  cap.position.set(-12, 0, 0)
  g.add(cap)
  const eye = new THREE.Mesh(new THREE.TorusGeometry(4.5, 1.3, 10, 24), mat)
  eye.position.set(-17, 0, 0)
  g.add(eye)
  g.userData.strike = new THREE.Vector3(R + r, -R, 0) // the outside of the bend: what hits
  return g
}

/** The HEADSHOT caption (brief "Captions"): Cinzel Black, dried-blood red gradient, 3 px dark stroke outside, soft
 *  2 px drop shadow down-right, tilted -6 degrees, across the top third. A transparent layer save.py lays on top. */
/** Cinzel Black (SIL OFL, LISTING_FONT) as the 'CinzelBake' family, loaded before any canvas text is drawn: a font
 *  that is still loading would fall back and the picture would differ between bakes (P3). */
export async function loadCinzel() {
  if ([...document.fonts].some((f) => f.family === 'CinzelBake')) return
  const face = new FontFace('CinzelBake', 'url(/font/Cinzel-Black.ttf)')
  await face.load()
  document.fonts.add(face)
}

export async function captionLayer(N: number, text: string, cx: number, cy: number, tilt: number, colors: [string, string], maxSize = 80): Promise<string> {
  await loadCinzel()
  const c = document.createElement('canvas')
  c.width = c.height = N
  const g = c.getContext('2d')!
  const k = N / 256 // brief sizes are at 256 px
  // the biggest size whose tilted box fits inside the 12 px safe margin, letters set a touch tight
  const a = THREE.MathUtils.degToRad(Math.abs(tilt))
  let size = maxSize * k, m = g.measureText(text) // maxSize: letter size at 256 (ALL IN keeps to the bottom quarter)
  for (; size > 10; size -= k / 4) {
    g.font = `900 ${size}px CinzelBake`
    g.letterSpacing = `${(-0.035 * size).toFixed(1)}px`
    m = g.measureText(text)
    if (m.width * Math.cos(a) + m.actualBoundingBoxAscent * Math.sin(a) <= (256 - 2 * 12) * k) break
  }
  const cap = m.actualBoundingBoxAscent
  if (cap / k < 28) throw new Error(`caption cap height ${(cap / k).toFixed(1)} px at 256 (< 28)`)
  g.translate(cx * N, cy * N)
  g.rotate(THREE.MathUtils.degToRad(tilt))
  g.textAlign = 'center'; g.textBaseline = 'alphabetic'
  const y = cap / 2
  g.lineJoin = 'round'
  g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowOffsetX = 2 * k; g.shadowOffsetY = 2 * k; g.shadowBlur = 2 * k
  g.strokeStyle = '#120d0a'; g.lineWidth = 6 * k // 3 px outside the letter (half the line is under the fill)
  g.strokeText(text, 0, y)
  g.shadowColor = 'transparent'
  const gr = g.createLinearGradient(0, y - cap, 0, y)
  gr.addColorStop(0, colors[0]); gr.addColorStop(1, colors[1])
  g.fillStyle = gr
  g.fillText(text, 0, y)
  console.warn(`caption: ${text} cap ${(cap / k).toFixed(1)} px, width ${(m.width / k).toFixed(0)} px at 256`)
  return c.toDataURL('image/png')
}

/** Hides the red spiked pauldron on Warrok's right shoulder (brief: at most a red trim line shows): drops every
 *  triangle whose texels are red and that sits within `reach` metres of the right shoulder, at the posed position. */
export function hidePauldron(root: THREE.Object3D, sh: THREE.Vector3, reach: number) {
  root.updateMatrixWorld(true)
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh) return
    const img = (m.material as THREE.MeshStandardMaterial).map!.image as CanvasImageSource & { width: number; height: number }
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
    const g = c.getContext('2d', { willReadFrequently: true })!
    g.drawImage(img, 0, 0)
    const px = g.getImageData(0, 0, c.width, c.height).data
    const uv = m.geometry.attributes.uv as THREE.BufferAttribute
    const n = uv.count, red = new Uint8Array(n)
    const v = new THREE.Vector3()
    for (let i = 0; i < n; i++) {
      const x = Math.min(c.width - 1, Math.floor(uv.getX(i) * c.width)), y = Math.min(c.height - 1, Math.floor(uv.getY(i) * c.height))
      const k = (y * c.width + x) * 4, r = px[k], gg = px[k + 1], b = px[k + 2]
      m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld)
      red[i] = r > 35 && r > gg * 1.2 && r > b * 1.15 && v.distanceTo(sh) < reach ? 1 : 0
    }
    const idx = m.geometry.index!.array, keep: number[] = []
    for (let t = 0; t < idx.length; t += 3) if (red[idx[t]] + red[idx[t + 1]] + red[idx[t + 2]] < 2) keep.push(idx[t], idx[t + 1], idx[t + 2])
    m.geometry = m.geometry.clone()
    m.geometry.setIndex(keep)
  })
}

/** The blunderbuss read as a gun: the game model's dark grey iron (vertex colours) at the muzzle end becomes a polished
 *  brass bell, the rest of the iron a lit gunmetal barrel, each on its own metal material; the wood keeps its colours. */
export function brassBell(gun: THREE.Object3D) {
  gun.updateMatrixWorld(true)
  const parts: THREE.Mesh[] = []
  gun.traverse((o) => { if ((o as THREE.Mesh).isMesh) parts.push(o as THREE.Mesh) })
  for (const m of parts) {
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()
    const col = g.attributes.color as THREE.BufferAttribute | undefined, ps = g.attributes.position as THREE.BufferAttribute
    if (!col) continue
    g.computeBoundingBox()
    const zTop = g.boundingBox!.max.z, zLen = zTop - g.boundingBox!.min.z
    const brass = new Uint8Array(ps.count / 3)
    for (let t = 0; t < ps.count; t += 3) {
      let iron = true, muzzle = true
      for (let q = 0; q < 3; q++) {
        const r = col.getX(t + q), gg = col.getY(t + q), b = col.getZ(t + q)
        if (Math.max(r, gg, b) > 0.25 || Math.max(r, gg, b) - Math.min(r, gg, b) > 0.06) iron = false
        if (ps.getZ(t + q) < zTop - 0.3 * zLen) muzzle = false
      }
      brass[t / 3] = iron ? (muzzle ? 1 : 2) : 0 // 1 the brass bell, 2 the iron barrel and lock, 0 the wood
    }
    const pick = (want: number) => {
      const out = new THREE.BufferGeometry()
      for (const name of Object.keys(g.attributes)) {
        const a = g.attributes[name] as THREE.BufferAttribute, arr: number[] = []
        for (let t = 0; t < ps.count; t += 3) if (brass[t / 3] === want) for (let q = 0; q < 3; q++) for (let c = 0; c < a.itemSize; c++) arr.push(a.array[(t + q) * a.itemSize + c])
        out.setAttribute(name, new THREE.Float32BufferAttribute(arr, a.itemSize, a.normalized))
      }
      return out
    }
    if (!brass.some((x) => x)) throw new Error('gunner: no dark iron at the muzzle end to make brass')
    m.geometry = pick(0)
    const bell = new THREE.Mesh(pick(1), new THREE.MeshStandardMaterial({ color: '#b4893c', metalness: 0.9, roughness: 0.32, envMapIntensity: 2.5, side: THREE.DoubleSide }))
    bell.geometry.deleteAttribute('color')
    const barrel = new THREE.Mesh(pick(2), new THREE.MeshStandardMaterial({ color: '#9a9ea6', metalness: 0.8, roughness: 0.38, envMapIntensity: 2.5, side: THREE.DoubleSide }))
    barrel.geometry.deleteAttribute('color')
    for (const x of [bell, barrel]) { x.castShadow = x.receiveShadow = true; m.add(x) }
  }
}

/** A soft round dot (flakes, smoke, glow sprites). */
export function softDot(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.75)'); r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r; g.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(c)
}

type Tex = (url: string, repeat?: number, srgb?: boolean) => Promise<THREE.Texture>

/** The Terrain snow (Snow006: /art-textures/ice), soft and matte, `repeat` tiles across its mesh's UVs. */
export async function snowMaterial(tex: Tex, repeat: number, roughness = 0.82) {
  const [sc, sn] = await Promise.all([tex('/art-textures/ice/snow_color.jpg', repeat), tex('/art-textures/ice/snow_normal.jpg', repeat, false)])
  return new THREE.MeshStandardMaterial({ map: sc, normalMap: sn, normalScale: new THREE.Vector2(0.8, 0.8), color: '#eef5ff', roughness })
}

/** Snow sparkle: tiny additive glints at the given points (x, y, z flat), a fixed 2.2 px at any distance. */
export function glintPoints(xyz: number[]) {
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
  return new THREE.Points(geo, new THREE.PointsMaterial({ color: '#ffffff', size: 2.2, sizeAttenuation: false, transparent: true,
    opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }))
}
