// The fire and ice dragons, from "European Dragon" by ReginaCachoa (Sketchfab 82f393a2e6c0, CC BY 4.0; credited on
// /credits). One rig, two looks: the grey base texture tinted per element; clips renamed to ours.
// Run in node:22 with @gltf-transform/{core,extensions,functions}@4.2.1 and sharp@0.33.5:
//   node scripts/art-dragon.mjs <downloaded dragon.glb> <out dir>   -> fire-dragon.glb, ice-dragon.glb
// Outputs go to the private art stage, never to git.
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import sharp from 'sharp'

export const CLIPS = { 'Idle Stand': 'idle', Walk: 'walk', Run: 'run', Fly: 'fly', 'Idle Sit': 'sit' }
export const LOOKS = {
  // multiply colour, then lift: fire = ember red scales, ice = frosted pale blue
  'fire-dragon': { tint: { r: 255, g: 96, b: 60 }, brightness: 1.05, saturation: 1.5 },
  'ice-dragon': { tint: { r: 170, g: 215, b: 255 }, brightness: 1.6, saturation: 0.8 },
}

const [src, outDir] = process.argv.slice(2)
if (src && outDir) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  for (const [name, look] of Object.entries(LOOKS)) {
    const doc = await io.read(src)
    for (const a of doc.getRoot().listAnimations()) a.setName(CLIPS[a.getName()] ?? a.getName())
    for (const m of doc.getRoot().listMaterials()) {
      const t = m.getBaseColorTexture()
      if (!t || m.getName() !== 'Low_Poly_Bake') continue // the body; eyes and teeth keep their colours
      const img = await sharp(Buffer.from(t.getImage())).modulate({ brightness: look.brightness, saturation: look.saturation })
        .tint(look.tint).png().toBuffer()
      t.setImage(new Uint8Array(img)).setMimeType('image/png')
    }
    await io.write(`${outDir}/${name}.glb`, doc)
    console.log(name, 'ok')
  }
}
