// Of Fire and Fang listing picture (docs/art/of-fire-and-fang.md step 4b, docs/art/game-listing.md "Scenes"): night,
// the moonlit end of the palisade with one torch, the hero inside the torchlight facing out, the pale vampire half in
// tree shadow at the treeline. Everything is the game's own: the Terrain page's palisade, torch, flame and trees
// (src/pages/fang*.ts, CC0 photo textures from public/art-textures/fang), fang-hero (player-red sash) and fang-vampire
// (private art, read in place from /art/). Night is the picture's per-noun light change: a cool moon key (the only
// hard shadow besides the torch), the torch's warm pool, a faint sky fill; vignette applied by save.py.
import * as THREE from 'three'
import { TORCH } from '../../src/pages/fangLogic'
import { TexCache, flameMaterial, foliageMaterial, photoMaterial } from '../../src/pages/fangMaterials'
import { palisadeSegment, torchParts, walkwayGeometry } from '../../src/pages/fangLand'
import { buildBirch, buildOak, buildSpruce } from '../../src/pages/fangTrees'
import { dyeMaterials } from '../../src/pages/characterDye'

type V3 = [number, number, number]
export type FangPic = {
  seed: number; camera: V3; target: V3
  /** palisade segments' centres along x at z (4 m each) */ palisade: { x: number[]; z: number }
  torch: V3; hero: { at: V3; clip: string; phase: number; face: V3 }; vampire: { at: V3; clip: string; phase: number; face: V3 }
  /** [kind, x, z, height, yaw] */ trees: [string, number, number, number, number][]
  moon: { az: number; el: number; color: string; intensity: number }; sky: { color: string; ground: string; intensity: number }
  torchLight: { intensity: number; distance: number }; fog: [string, number, number]; vignette: number; red: string
  /** a narrow moon shaft on the vampire alone (pale face and hands at 96 px): from az/el (moon convention) at distance m,
   *  aimed at height aim; its reach ends 1.2 m past him, so no pool on the ground behind */
  vampireMoon?: { color: string; intensity: number; angle: number; distance: number; aim: number; az: number; el: number }
}
type Fig = { wrap: THREE.Group; root: THREE.Object3D }
export type FangCtx = { pic: FangPic; figure: (url: string, clip: string, phase: number, height: number, yaw?: number) => Promise<Fig> }

const yawTo = (from: V3, to: V3) => Math.atan2(to[0] - from[0], to[2] - from[2])

export async function fangScene(ctx: FangCtx, cam: THREE.PerspectiveCamera): Promise<{ scene: THREE.Scene; vignette: number; env: number }> {
  const p = ctx.pic, scene = new THREE.Scene(), tex = new TexCache()
  scene.background = new THREE.Color(p.fog[0])
  scene.fog = new THREE.Fog(p.fog[0], p.fog[1], p.fog[2])
  // ground: the meadow photo at 4 m a repeat, a little darker and wetter under the trees by distance (fog does that)
  const ground = new THREE.PlaneGeometry(120, 120).rotateX(-Math.PI / 2)
  const uv = ground.attributes.uv as THREE.BufferAttribute
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 30, uv.getY(i) * 30)
  const g = new THREE.Mesh(ground, photoMaterial(tex, 'meadow_diff.jpg', 'meadow_nor.jpg', { roughness: 0.95 }))
  g.receiveShadow = true
  scene.add(g)
  // the palisade's end: its segments and walkway planks, as on the Terrain page
  const segMat = photoMaterial(tex, 'pine_bark_diff.jpg', 'pine_bark_nor.jpg', { vertexColors: true })
  const plankMat = photoMaterial(tex, 'planks_diff.jpg', 'planks_nor.jpg')
  for (const x of p.palisade.x) {
    for (const [geo, mat] of [[palisadeSegment(), segMat], [walkwayGeometry(), plankMat]] as const) {
      const m = new THREE.Mesh(geo, mat)
      m.position.set(x, 0, p.palisade.z)
      m.castShadow = m.receiveShadow = true
      scene.add(m)
    }
  }
  // the torch: post, iron basket, pitch rag, a still flame (fixed time), and its warm pool light
  const t = torchParts(), [tx, ty, tz] = p.torch
  const iron = new THREE.MeshStandardMaterial({ color: '#2a2622', metalness: 0.6, roughness: 0.55 })
  for (const [geo, mat] of [[t.post, photoMaterial(tex, 'pine_bark_diff.jpg', 'pine_bark_nor.jpg')], [t.iron, iron], [t.rag, new THREE.MeshStandardMaterial({ color: '#1c1612', roughness: 0.95 })]] as const) {
    const m = new THREE.Mesh(geo, mat); m.position.set(tx, ty, tz); m.castShadow = true; scene.add(m)
  }
  const fm = flameMaterial()
  fm.uniforms.fTime.value = 1.7
  const flame = new THREE.Mesh(t.flame, fm); flame.position.set(tx, ty, tz); flame.renderOrder = 2; scene.add(flame)
  const pool = new THREE.PointLight(TORCH.color, p.torchLight.intensity, p.torchLight.distance, 2)
  pool.position.set(tx, ty + TORCH.flame + 0.25, tz)
  pool.castShadow = true
  pool.shadow.mapSize.set(1024, 1024)
  pool.shadow.bias = -0.002
  scene.add(pool)
  // the treeline: the game's spruce, oak and birch builders with their bark and leaf cards
  const kinds = {
    spruce: { build: buildSpruce, base: 17, bark: photoMaterial(tex, 'pine_bark_diff.jpg', 'pine_bark_nor.jpg'), leaf: foliageMaterial(tex, 'spruce_branch.png') },
    oak: { build: buildOak, base: 14, bark: photoMaterial(tex, 'oak_bark_diff.jpg', 'oak_bark_nor.jpg'), leaf: foliageMaterial(tex, 'oak_leaves.png') },
    birch: { build: buildBirch, base: 12, bark: photoMaterial(tex, 'birch_bark_diff.jpg', null), leaf: foliageMaterial(tex, 'birch_leaves.png') },
  } as const
  p.trees.forEach(([kind, x, z, h, yaw], i) => {
    const k = kinds[kind as keyof typeof kinds]
    const parts = k.build(p.seed + i * 7, h)
    for (const [geo, mat] of [[parts.trunk, k.bark], [parts.leaves, k.leaf]] as const) {
      const m = new THREE.Mesh(geo, mat)
      m.position.set(x, -0.2, z); m.rotation.y = yaw
      m.castShadow = m.receiveShadow = true
      scene.add(m)
    }
  })
  // the hero in the torchlight facing out, the vampire at the treeline facing the village
  const hero = await ctx.figure('/art/characters/game/fang-hero.glb', p.hero.clip, p.hero.phase, 1.8, yawTo(p.hero.at, p.hero.face))
  hero.wrap.position.set(...p.hero.at)
  dyeMaterials(hero.root, p.red)
  const vamp = await ctx.figure('/art/characters/game/fang-vampire.glb', p.vampire.clip, p.vampire.phase, 1.9, yawTo(p.vampire.at, p.vampire.face))
  vamp.wrap.position.set(...p.vampire.at)
  scene.add(hero.wrap, vamp.wrap)
  // night light: the moon (cool, the long hard shadows), a faint sky fill
  const e = THREE.MathUtils.degToRad(p.moon.el), a = THREE.MathUtils.degToRad(p.moon.az)
  const moon = new THREE.DirectionalLight(p.moon.color, p.moon.intensity)
  const focus = new THREE.Vector3(...p.target)
  moon.position.copy(focus).add(new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).multiplyScalar(60))
  moon.target.position.copy(focus)
  moon.castShadow = true
  moon.shadow.mapSize.set(2048, 2048)
  moon.shadow.bias = -0.0004
  moon.shadow.normalBias = 0.05
  Object.assign(moon.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 160 })
  scene.add(moon, moon.target, new THREE.HemisphereLight(p.sky.color, p.sky.ground, p.sky.intensity))
  // the moon finding the vampire through a gap in the crowns: a tight cone from high in front of him, only on him (the
  // hero, torch and palisade keep their light), so his pale face and hands read against the treeline at card size
  if (p.vampireMoon) {
    const v = p.vampireMoon, at = new THREE.Vector3(p.vampire.at[0], v.aim, p.vampire.at[2])
    const ve = THREE.MathUtils.degToRad(v.el), va = THREE.MathUtils.degToRad(v.az)
    const shaft = new THREE.SpotLight(v.color, v.intensity, v.distance + 1.2, THREE.MathUtils.degToRad(v.angle), 0.6, 1)
    shaft.position.copy(at).add(new THREE.Vector3(Math.sin(va) * Math.cos(ve), Math.sin(ve), -Math.cos(va) * Math.cos(ve)).multiplyScalar(v.distance))
    shaft.target.position.copy(at)
    scene.add(shaft, shaft.target)
  }
  await tex.ready()
  cam.lookAt(focus)
  return { scene, vignette: p.vignette, env: 0.05 }
}
