// F2b soldier in the Menagerie and the yard (soldierWeapon.ts): one model, the weapon a prop bone, clips per weapon.
import { describe, expect, it } from 'vitest'
import { SOLDIER_WEAPONS, hiddenBones, showWeapon, weaponBones, weaponClips } from './soldierWeapon'

const FILE = ['attack_axe', 'attack_bow', 'attack_pike', 'attack_pike_swing', 'attack_sword', 'die', 'die_pike', 'guard_sword', 'hit', 'hit_pike', 'idle_axe', 'idle_bow',
  'idle_pike', 'idle_sword', 'run_axe', 'run_bow', 'run_melee', 'run_pike', 'walk_bow', 'walk_melee', 'walk_pike']
const play = (names: string[], w: (typeof SOLDIER_WEAPONS)[number]) =>
  weaponClips(names.map((name) => ({ name, from: name })), w, (c, name) => ({ ...c, name })).map((c) => `${c.name}<${c.from}`).sort()

describe('F2b: the soldier plays one weapon under plain clip names', () => {
  it('each weapon: its own idle, walk, run, attack; shared hit and die unless it has its own; nobody else\'s', () => {
    expect(play(FILE, 'pike')).toEqual(['attack<attack_pike', 'attack_swing<attack_pike_swing', 'die<die_pike', 'hit<hit_pike', 'idle<idle_pike', 'run<run_pike', 'walk<walk_pike'])
    expect(play(FILE, 'sword')).toEqual(['attack<attack_sword', 'die<die', 'guard<guard_sword', 'hit<hit', 'idle<idle_sword', 'run<run_melee', 'walk<walk_melee'])
    expect(play(FILE, 'bow')).toEqual(['attack<attack_bow', 'die<die', 'hit<hit', 'idle<idle_bow', 'run<run_bow', 'walk<walk_bow'])
    expect(play(FILE, 'axe')).toEqual(['attack<attack_axe', 'die<die', 'hit<hit', 'idle<idle_axe', 'run<run_axe', 'walk<walk_melee']) // AD round 3: the axe is carried on the run
  })

  it('sword and axe fall back to the shared melee walk/run; their own clip wins over it; the bow and pike never take it', () => {
    const f = ['walk_melee', 'run_melee', 'run_axe', 'walk_bow', 'walk_pike']
    expect(play(f, 'sword')).toEqual(['run<run_melee', 'walk<walk_melee'])
    expect(play(f, 'axe')).toEqual(['run<run_axe', 'walk<walk_melee'])
    expect(play(f, 'pike')).toEqual(['walk<walk_pike'])
  })

  it('shows only its weapon and kit: quiver with the bow, scabbard with the sword', () => {
    expect(weaponBones('bow')).toEqual(['prop_bow', 'prop_quiver'])
    expect(weaponBones('sword')).toEqual(['prop_sword', 'prop_scabbard'])
    expect(hiddenBones('pike')).toEqual(['prop_bow', 'prop_quiver', 'prop_sword', 'prop_scabbard', 'prop_axe'])
    const bones = ['prop_bow', 'prop_quiver', 'prop_sword', 'prop_scabbard', 'prop_axe', 'prop_pike', 'Hips'].map((name) => {
      const b = { name, s: -1, scale: { setScalar: (n: number) => { b.s = n } } }
      return b
    })
    const root = { traverse: (f: (o: (typeof bones)[number]) => void) => bones.forEach(f) }
    showWeapon(root, 'sword')
    expect(bones.map((b) => b.s)).toEqual([0, 0, 1, 1, 0, 0, -1])
    showWeapon(root, 'axe')
    expect(bones.map((b) => b.s)).toEqual([0, 0, 0, 0, 1, 0, -1])
  })
  it('the soldier served before F2b (bow, quiver, spear; plain clips) is left as it is: nothing hidden, every clip plays', () => {
    const old = ['prop_bow', 'prop_quiver', 'prop_spear', 'Hips'].map((name) => {
      const b = { name, s: -1, scale: { setScalar: (n: number) => { b.s = n } } }
      return b
    })
    showWeapon({ traverse: (f: (o: (typeof old)[number]) => void) => old.forEach(f) }, 'sword')
    expect(old.map((b) => b.s)).toEqual([-1, -1, -1, -1])
    const OLD = ['attack', 'die', 'hit', 'idle', 'run', 'shoot', 'walk']
    for (const w of SOLDIER_WEAPONS) expect(play(OLD, w)).toEqual(OLD.map((n) => `${n}<${n}`))
  })
})
