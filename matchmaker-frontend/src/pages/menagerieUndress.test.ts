import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { undress } from './menagerieCharacter'

// the centaur.glb's gear layout: bow (Arco), quiver (Carcaj), arrows (Flechas) and the quiver's lid (Hombrera) meshes,
// each on a node named Object_<n>; the rig's pelvis hub marks it as the centaur
const MESHES = ['Centauro_CuerpoCaballo_0', 'Arco_CuerdaArco_0', 'Carcaj_MaderaArco_0', 'Flechas_Dientes_0', 'Hombrera_MaderaArco_0']
const json = { meshes: MESHES.map((name) => ({ name })), nodes: MESHES.map((_, i) => ({ name: `Object_${i}`, mesh: i })) }

function model(centaur: boolean) {
  const scene = new THREE.Group()
  if (centaur) scene.add(Object.assign(new THREE.Bone(), { name: 'CATRigHub001_01' }))
  MESHES.forEach((_, i) => scene.add(Object.assign(new THREE.Mesh(), { name: `Object_${i}` })))
  return scene
}
const hidden = (s: THREE.Group) => s.children.filter((o) => !o.visible).map((o) => o.name).sort()

describe('Menagerie centaur carries no bow (owner 2026-12-12)', () => {
  it('hides the bow, quiver, arrows and quiver lid on load, keeps the body', () => {
    expect(hidden(undress(model(true), json))).toEqual(['Object_1', 'Object_2', 'Object_3', 'Object_4'])
  })

  it('leaves every other model alone', () => {
    expect(hidden(undress(model(false), json))).toEqual([])
  })
})
