// Owner's hard rule (2026-12-08): "you may not ever import managerie creatures that are missing an animation for:
// movement, attack, being hit, or dying." Plan docs/feedback-2026-12-08.md step 13. Every Menagerie creature, as the
// page plays it, needs a move gait and an attack, hit and die action. The model clip names come from the .glb files
// (menagerieModelClips.json, kept in step with the files by scripts/art-check.mjs rule clip-list); the beasts are
// built here with procedural-animals; code-made clips (centaur, dragon death) are added as menagerieCharacter adds them.
import * as THREE from 'three'
import { createAnimal } from 'procedural-animals'
import { describe, expect, it } from 'vitest'
import { ALL, CLIP_KINDS, LOOK_CHECKPOINTS, PENDING_PIN, type Creature } from './menagerieLogic'
import { WagonActor } from './menagerieWagon'
import modelClips from './menagerieModelClips.json'
import { weaponClips } from './soldierWeapon'

type Kind = 'move' | 'attack' | 'hit' | 'die'
const KINDS: Kind[] = ['move', 'attack', 'hit', 'die']

/**
 * TEMPORARY exceptions: creatures already in the Menagerie on 2026-12-08 that fail the rule, by Menagerie id, with the
 * kinds they lack and why. Never add a creature here: a new one must pass. An entry whose creature passes now fails
 * the test (remove it). Audit and fix plan: docs/art/menagerie.md "Animation rule audit".
 */
const CLIP_RULE_EXCEPTIONS: Record<string, { missing: Kind[]; reason: string }> = {
  // empty since 2026-12-11: the centaur's hit is made in code (centaurClips.ts), the dragons' is a recoil (dragonPose)
}

/** Clips menagerieCharacter makes in code for a model (centaurClips.ts: only when the file has no walk). */
const CODE_CLIPS: Record<string, string[]> = { centaur: ['walk', 'run', 'attack', 'die', 'hit'] }
const MANIFEST = modelClips as unknown as Record<string, string[]>

/** A model's gaits and actions as menagerieCharacter derives them (gaits = walk/run/fly; the rest are actions). */
function characterClips(c: Creature, fileClips: string[]): { gaits: string[]; actions: string[] } {
  // F2b's soldier: one file, clips per weapon, played under plain names as menagerieCharacter does (soldierWeapon.ts)
  let names = c.weapon ? weaponClips(fileClips.map((name) => ({ name })), c.weapon, (_, name) => ({ name })).map((x) => x.name) : fileClips
  if (CODE_CLIPS[c.model!] && !names.includes('walk')) names = [...names.filter((n) => n.toLowerCase() !== 'idle'), 'idle', ...CODE_CLIPS[c.model!]]
  const gaits = c.flies ? (names.includes('fly') ? ['fly'] : []) : ['walk', 'run', 'fly'].filter((g) => names.includes(g))
  const actions = [...names.filter((n) => !['walk', 'run', 'idle', 'fly'].includes(n)), ...Object.keys(c.moves ?? {}),
    ...(c.breath && !names.includes('die') ? ['die'] : [])]
  return { gaits, actions }
}

/** The kinds a creature lacks: move from its gaits, attack/hit/die from its actions (CLIP_KINDS names). */
function missingKinds(gaits: string[], actions: string[]): Kind[] {
  const has = (k: Kind) => (k === 'move' ? gaits.length > 0 : actions.some((a) => CLIP_KINDS[k].includes(a.toLowerCase())))
  return KINDS.filter((k) => !has(k))
}

const rule = (c: Creature, clips: string[]) => { const { gaits, actions } = characterClips(c, clips); return missingKinds(gaits, actions) }
const creatures = ALL
/** A TEMPORARY look checkpoint (menagerieLogic LOOK_CHECKPOINTS: idle + walk only) lacks exactly attack, hit and die. */
const LOOK_MISSING: Kind[] = ['attack', 'hit', 'die']
const expected = (c: Creature) => CLIP_RULE_EXCEPTIONS[c.id]?.missing ?? (LOOK_CHECKPOINTS[c.id] ? LOOK_MISSING : [])

describe('Menagerie animation rule: move, attack, hit and die for every creature (owner 2026-12-08)', () => {
  it('the exception list is empty (every creature passes)', () => {
    expect(CLIP_RULE_EXCEPTIONS).toEqual({})
  })

  it('look checkpoints are temporary: fang-worker-recast (F9) and fang-vampire-s3 (W3a) name the step that deletes them, and they move', () => {
    expect(Object.keys(LOOK_CHECKPOINTS)).toEqual(['fang-worker-recast', 'fang-vampire-s3'])
    for (const [id, why] of Object.entries(LOOK_CHECKPOINTS)) {
      expect(why, id).toMatch(/TEMPORARY: (the F9 full set|W3b) .* deletes this entry/)
      const c = [...creatures, ...PENDING_PIN].find((x) => x.id === id)! // fang-vampire-s3: listed at its pin
      expect(c, id).toBeTruthy()
      expect(rule(c, MANIFEST[c.model!] ?? [])).not.toContain('move')
    }
  })

  it('checks every entry (buildings live in the Stronghold), and the exceptions name real creatures', () => {
    expect(creatures.length).toBeGreaterThan(30)
    expect(ALL.some((c) => c.species === 'building')).toBe(false)
    for (const id of Object.keys(CLIP_RULE_EXCEPTIONS)) expect(creatures.map((c) => c.id)).toContain(id)
  })

  it('every model creature has its .glb clips recorded (menagerieModelClips.json)', () => {
    const missing = creatures.filter((c) => c.model && !MANIFEST[c.model]).map((c) => c.model)
    expect(missing, 'record them: node scripts/art-check.mjs --clip-list <art folder>').toEqual([])
  })

  for (const c of creatures.filter((x) => x.model)) {
    it(`${c.name} (${c.model}.glb): ${expected(c).length ? 'temporary exception, missing ' + expected(c).join(', ') : 'move, attack, hit, die'}`, () => {
      expect(rule(c, MANIFEST[c.model!] ?? [])).toEqual(expected(c))
    })
  }

  for (const c of creatures.filter((x) => x.vehicle)) {
    it(`${c.name} (code-animated): move, attack, hit, die`, () => {
      const w = new (WagonActor as unknown as new (at: THREE.Vector3, col: string) => WagonActor)(new THREE.Vector3(), '#fff')
      expect(missingKinds(w.gaits, w.actions)).toEqual(expected(c))
    })
  }

  it('every procedural-animals beast (the TD spider, wolf, rat and bear among them): a gait, attack, hit and death', async () => {
    const out: Record<string, Kind[]> = {}
    for (const c of creatures.filter((x) => !x.model && !x.vehicle)) {
      const a = await createAnimal(c.species, { seed: c.seed, variant: c.variant, overrides: c.overrides, quality: 'crowd' })
      const miss = missingKinds(a.gaits, a.actions)
      if (miss.join() !== expected(c).join()) out[c.id] = miss
    }
    expect(out).toEqual({})
  }, 60000)

  it('the rule itself: a model without hit, or with only an idle, fails; code clips and moves count', () => {
    const base = { id: 'x', species: 'human', name: 'X', seed: 1, model: 'x' } as Creature
    expect(rule(base, ['walk', 'attack', 'die'])).toEqual(['hit'])
    expect(rule(base, ['idle'])).toEqual(['move', 'attack', 'hit', 'die'])
    expect(rule({ ...base, model: 'centaur' }, ['Idle'])).toEqual([])
    const dragon = { ...base, flies: true, breath: 'fire', moves: { breath: { clip: 'fly' } } } as Creature
    expect(rule(dragon, ['fly', 'idle', 'sit', 'walk'])).toEqual(['hit'])
    expect(rule({ ...base, flies: true }, ['walk', 'attack', 'hit', 'die'])).toEqual(['move'])
  })
})
