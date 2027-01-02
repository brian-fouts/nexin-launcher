// Reads a model in a test.
// @ts-expect-error node only, as in favicon.test.ts
import { readFileSync } from 'node:fs'
import type * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

/** a .glb without its pictures (node can't decode them) */
export async function bare(path: string): Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }> {
  const b = new Uint8Array(readFileSync(path) as Uint8Array), n = new DataView(b.buffer).getUint32(12, true), j = JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + n)))
  for (const k of ['images', 'textures', 'samplers', 'materials', 'extensionsUsed', 'extensionsRequired']) delete j[k]
  for (const m of j.meshes) for (const p of m.primitives) delete p.material
  const t = new TextEncoder().encode(JSON.stringify(j)), len = Math.ceil(t.length / 4) * 4, rest = b.subarray(20 + n), all = new Uint8Array(20 + len + rest.length).fill(32), d = new DataView(all.buffer)
  all.set(b.subarray(0, 20)); d.setUint32(8, all.length, true); d.setUint32(12, len, true); all.set(t, 20); all.set(rest, 20 + len)
  return new GLTFLoader().parseAsync(all.buffer, '')
}
