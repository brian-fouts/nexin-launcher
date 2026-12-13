// Parts for the listing picture bake (bake.ts): seeded random, the Gunner's wink edit, Chonk's hook and iron, and
// the caption layer. Code only (tech L3): nothing here reads or writes model files.
import * as THREE from 'three'
import { hookOutline } from '../../../arcade-frontend/src/games/chonkArt'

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

export type Wink = { eye: [number, number, number, number]; open: [number, number]; mouth: [[number, number], [number, number]]; close: number; smile: number }

/** Closes one eye and lifts the mouth corners on a skinned face, in its bind pose (so every clip carries it), selected
 *  by UV on a 1024 atlas: `eye` = [cx, cy, rx, ry] of the eye to close, `open` = the other eye's centre, `mouth` = the
 *  corners (near side first). The lids close by `close` x the eye height with a smooth falloff, the corners rise by
 *  `smile` x the eye-mouth distance (more on the winking side), the cheek under the closed eye lifts. The closed eye's
 *  texels are repainted: lid skin sampled from around it, a curved lash line, a soft crease. */
export function wink(mesh: THREE.SkinnedMesh, w: Wink) {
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
      const fall = (1 - d * d) ** 2
      const above = vv < ey ? 1 : -0.45 // atlas v grows downward: smaller v is above
      v.addScaledVector(up, -above * w.close * eyeH * fall)
    }
    const cheek = near(u, vv, ex, ey + ery * 2.6, erx * 1.8, ery * 2)
    if (cheek < 1) v.addScaledVector(up, 0.035 * em * (1 - cheek * cheek) ** 2)
    w.mouth.forEach(([mx, my], k) => {
      const dm = near(u, vv, mx, my, 9, 7)
      if (dm < 1) v.addScaledVector(up, w.smile * em * (k === 0 ? 1.25 : 1) * (1 - dm * dm) ** 2)
    })
    pos.setXYZ(i, v.x, v.y, v.z)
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
  const top = sample(ey - ery - 4), bot = sample(ey + ery + 2)
  g.save(); g.scale(k, k)
  const lg = g.createLinearGradient(0, ey - ery - 1, 0, ey + ery + 1)
  lg.addColorStop(0, `rgb(${top.map((x) => Math.round(x * 0.92)).join(',')})`); lg.addColorStop(0.55, `rgb(${top.join(',')})`); lg.addColorStop(1, `rgb(${bot.join(',')})`)
  g.fillStyle = lg
  g.filter = 'blur(1.2px)'
  g.beginPath(); g.ellipse(ex, ey, erx + 1.5, ery + 1.5, 0, 0, Math.PI * 2); g.fill()
  g.filter = 'none'
  g.strokeStyle = 'rgba(32,18,12,1)'; g.lineWidth = 2.4; g.lineCap = 'round' // the lash line, convex down
  g.beginPath(); g.moveTo(ex - erx, ey - 0.5); g.quadraticCurveTo(ex, ey + ery * 0.9, ex + erx, ey - 1.5); g.stroke()
  g.lineWidth = 1.1 // a few lashes off the line
  for (let i = 1; i < 6; i++) { const t = i / 6, x = ex - erx + t * 2 * erx, y = ey - 0.5 + 2 * t * (1 - t) * (ery * 0.9 + 0.5) - t * 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 1.2 * (t - 0.3), y + 2.2); g.stroke() }
  g.strokeStyle = 'rgba(90,55,40,0.35)'; g.lineWidth = 1 // the lid crease above
  g.beginPath(); g.moveTo(ex - erx + 1, ey - ery * 0.4); g.quadraticCurveTo(ex, ey - ery * 0.1 + 1, ex + erx - 1, ey - ery * 0.6); g.stroke()
  g.restore()
  const t = new THREE.CanvasTexture(c)
  t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  mat.map = t
  mat.needsUpdate = true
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
  const g = new THREE.Group()
  const pts = hookOutline(28)
  const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, -y)))
  g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 3, bevelEnabled: true, bevelThickness: 0.8, bevelSize: 0.6, bevelSegments: 2, curveSegments: 4 }).translate(0, 0, -1.5), mat))
  const shank = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.8, 14, 10).rotateZ(Math.PI / 2), mat)
  shank.position.set(-6, 0, 0)
  g.add(shank)
  const eye = new THREE.Mesh(new THREE.TorusGeometry(4.5, 1.3, 10, 24), mat)
  eye.position.set(-16, 0, 0)
  g.add(eye)
  const th = -Math.PI / 2 + Math.PI * 1.05, bx = 6 + Math.cos(th) * 8, by = 10 + Math.sin(th) * 8
  g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(bx + 1.5, -(by - 1.5)), new THREE.Vector2(bx - 6, -(by + 4.5)), new THREE.Vector2(bx + 2.5, -(by + 1.5))]),
    { depth: 2, bevelEnabled: false }).translate(0, 0, -1), mat))
  let mx = -Infinity, my = 0
  for (const [x, y] of pts) if (x > mx) { mx = x; my = -y }
  g.userData.strike = new THREE.Vector3(mx + 1, my, 0) // the outside of the bend: what hits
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

export async function captionLayer(N: number, text: string, cx: number, cy: number, tilt: number, colors: [string, string]): Promise<string> {
  await loadCinzel()
  const c = document.createElement('canvas')
  c.width = c.height = N
  const g = c.getContext('2d')!
  const k = N / 256 // brief sizes are at 256 px
  // the biggest size whose tilted box fits inside the 12 px safe margin, letters set a touch tight
  const a = THREE.MathUtils.degToRad(Math.abs(tilt))
  let size = 80 * k, m = g.measureText(text)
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

