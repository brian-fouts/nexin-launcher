import MODEL_CLIPS from './menagerieModelClips.json'
import { describe, expect, it } from 'vitest'
import { ALL, CHARACTERS, FANG_DRAG_VICTIMS, FIRST, LOOK_CHECKPOINTS, MONSTERS, buildFailText, buttons, defaultGait, label, ordered, search, startDetail, type Creature } from './menagerieLogic'

describe('menagerie', () => {
  it('the old Tower Defense beasts are real animals, all in the one list, with no game role now', () => {
    expect(MONSTERS.map((m) => m.id)).toEqual(['grunt', 'runner', 'swarm', 'brute'])
    expect(MONSTERS.map((m) => m.species)).toEqual(['spider', 'wolf', 'rat', 'bear'])
    for (const m of MONSTERS) expect(ALL).toContain(m)
    for (const m of MONSTERS) expect(m.role).toBeUndefined()
  })
  it('creatures flagged for review come first and the page opens on one (owner: not the spider); each part A-Z', () => {
    const flagged = ALL.filter((c) => c.review), rest = ALL.filter((c) => !c.review)
    expect(ALL).toEqual([...flagged, ...rest])
    const az = (l: Creature[]) => l.map((c) => c.name)
    expect(az(flagged)).toEqual([...az(flagged)].sort((a, b) => a.localeCompare(b)))
    expect(az(rest)).toEqual([...az(rest)].sort((a, b) => a.localeCompare(b)))
    if (flagged.length) expect(FIRST).toBe(flagged[0])
    else expect(FIRST).toBe(ALL[0])
    const c = (name: string, review?: string) => ({ id: name, species: 'x', name, seed: 1, review: review && [review] } as Creature)
    expect(ordered([c('Ant'), c('Zebra', 'new'), c('Bee'), c('Yak', 'fix')]).map((x) => x.name)).toEqual(['Yak', 'Zebra', 'Ant', 'Bee'])
    expect(ordered([c('Bee'), c('Ant')])[0].name).toBe('Ant')
  })
  it('search matches name, game role, species and review, any case, every word', () => {
    expect(search(ALL, '')).toBe(ALL)
    expect(search(ALL, '  ')).toBe(ALL)
    expect(search(ALL, 'WOLF').map((c) => c.id)).toEqual(expect.arrayContaining(['runner', 'wolf-grey', 'wolf-pale']))
    expect(search(ALL, 'tower defense').map((c) => c.id).sort()).toEqual(['centaur', 'goblin', 'minotaur', 'warrok'])
    expect(search(ALL, 'black wolf').map((c) => c.id)).toEqual(['runner'])
    expect(search(ALL, 'dragon').length).toBe(2) // (the Dragon Roost building is in the Stronghold)
    expect(search(ALL, 'review')).toEqual(ALL.filter((c) => c.review))
    // owner 2026-12-13: everything approved; since 2026-12-14 the archer's new arrow waits (heroes' idle OK'd 2026-12-14),
    // and the Gunner's die hip strings (open-work 2026-12-14 step 12)
    // and Of Fire and Fang's look checkpoint (plan v1 step 4a, 2026-12-16): its vampire and the red deer; the boar's new
    // side-lying poses (art-director round 4, 2026-12-18); the bear's drop and get-up (AS5, 2026-12-19)
    expect(ALL.filter((c) => c.review).map((c) => c.id).sort()).toEqual(['fang-soldier-axe', 'fang-vampire', 'fang-vampire-s3', 'fang-worker', 'fang-worker-girl', 'siege-built', 'siege-car', 'siege-delver', 'siege-diggings', 'siege-engineer', 'siege-heavy', 'siege-infiltrator', 'siege-medic', 'siege-moundjaw', 'siege-plasma', 'siege-plateback', 'siege-rifleman', 'siege-room', 'siege-scuttler', 'siege-slinger', 'siege-tender', 'skimmer-power']) // + Skimmer's power-ups (2026-12-29)
    // owner OK 2026-12-19: archer (e939819f), wolf (1d84f9b0), villager girl (29cf3f5d)
    // gunner: owner OK 2026-12-19 (hip strings), flag removed
    expect(ALL.find((c) => c.id === 'gunner')!.review).toBeUndefined()
    expect(search(ALL, 'double-bladed battle').map((c) => c.id)).toEqual(['fang-soldier-axe']) // the bullets are searched too
    expect(search(ALL, 'qwertyzz')).toEqual([])
  })
  it('has unique ids', () => {
    expect(new Set(ALL.map((c) => c.id)).size).toBe(ALL.length)
  })
  it('walk comes first and is the default; Die is last and called Die', () => {
    const b = buttons(['trot', 'walk', 'gallop'], ['idle', 'jump', 'death', 'attack', 'howl'])
    expect(b[0]).toEqual({ kind: 'gait', verb: 'walk', label: 'Walk' })
    expect(b.find((x) => x.kind === 'still')).toBeTruthy()
    expect(b[b.length - 1]).toEqual({ kind: 'action', verb: 'death', label: 'Die' })
    expect(b.map((x) => x.verb)).not.toContain('idle')
    expect(b.map((x) => x.label)).toContain('Howl')
    expect(defaultGait(['trot', 'walk'])).toBe('walk')
    expect(defaultGait(['crawl', 'hop'])).toBe('crawl')
  })
  it('names verbs for people', () => {
    expect(label('standup')).toBe('Stand up (hind legs)')
    expect(label('eat')).toBe('Eat')
  })
  it('detail comes from the address, high by default', () => {
    expect(startDetail('')).toBe('high')
    expect(startDetail('?detail=low')).toBe('low')
    expect(startDetail('?detail=ultra')).toBe('high')
  })
  it('only beasts the owner allows (each has an attack animation); the boar only as Of Fire and Fang\'s creature', () => {
    for (const c of ALL) if (!c.model && !c.vehicle) expect(['rat', 'spider', 'wolf', 'bear', 'snake', ...(c.beast ? ['boar'] : [])]).toContain(c.species)
  })
  it('Of Fire and Fang creatures: bear, boar and wolf each its own beast; all owner-OK', () => {
    for (const k of ['bear', 'boar', 'wolf'] as const) {
      const c = ALL.find((x) => x.id === `fang-${k}`)!
      expect(c.beast).toBe(k)
      expect(c.species).toBe(k)
      expect(c.review, k).toBeUndefined() // owner OK 2026-12-19 (wolf: 1d84f9b0)
    }
  })
  it('characters: walk and run are gaits, idle is Stand still, Die last', () => {
    const b = buttons(['walk', 'run'], ['cast', 'die', 'hit'])
    expect(b.map((x) => x.label)).toEqual(['Walk', 'Run', 'Stand still', 'Cast spell', 'Hit', 'Die'])
  })
  it('characters name their own moves', () => {
    expect(buttons([], ['attack', 'cast'], { attack: 'Bite', cast: 'Life drain' }).map((b) => b.label)).toEqual(['Stand still', 'Bite', 'Life drain'])
  })
  it('at most two guns among all characters (owner)', () => {
    expect(ALL.filter((c) => c.prop?.kind === 'pistol').length).toBeLessThanOrEqual(2)
  })
})

describe('character detail (owner: full detail for cutscenes, a light version in play)', () => {
  it('hero is the full model, game the light one', async () => {
    const { characterUrl, characterDetail } = await import('./menagerieLogic')
    expect(characterUrl('knight', 'hero')).toBe('/art/characters/knight.glb')
    expect(characterUrl('knight', 'game')).toBe('/art/characters/game/knight.glb')
    expect(characterDetail('low')).toBe('game')
    expect(characterDetail('high')).toBe('hero')
  })
})

describe('dragons (owner: fire and ice dragons at least)', () => {
  it('both are in the list, big, with their own breath', async () => {
    const { CHARACTERS, buttons } = await import('./menagerieLogic')
    const fire = CHARACTERS.find((c) => c.id === 'fire-dragon')!, ice = CHARACTERS.find((c) => c.id === 'ice-dragon')!
    expect(fire.breath).toBe('fire'); expect(ice.breath).toBe('frost')
    expect(fire.height).toBeGreaterThan(2.5)
    expect(fire.flies && ice.flies).toBe(true) // owner: never land, attack from the air
    expect(fire.moves?.breath.clip).toBe('fly')
    const labels = buttons(['walk', 'run', 'fly'], ['breath', 'sit'], fire.labels).map((b) => b.label)
    expect(labels).toContain('Fire breath'); expect(labels).toContain('Fly')
  })
  it('both get a Hit button: a recoil over the fly loop, as long as dragonPose RECOIL (art brief 2026-12-11)', async () => {
    const { CHARACTERS, buttons } = await import('./menagerieLogic')
    const { RECOIL } = await import('./dragonPose')
    for (const id of ['fire-dragon', 'ice-dragon']) {
      const d = CHARACTERS.find((c) => c.id === id)!
      expect(d.moves?.hit).toEqual({ clip: 'fly', length: RECOIL.length })
      expect(buttons(['fly'], ['breath', 'hit', 'die'], d.labels).map((b) => b.label)).toContain('Hit')
    }
  })
})

describe('the harpy (Castle Squabble, owner 2026-12-10: "harpy would be my preference")', () => {
  it('flies, with fly, claw swipe, hit and die buttons', async () => {
    const { CHARACTERS, buttons } = await import('./menagerieLogic')
    const h = CHARACTERS.find((c) => c.id === 'harpy')!
    expect(h).toMatchObject({ model: 'harpy', flies: true })
    // its GLB's clips: fly (= walk = idle), attack, hit, die; a flier shows only the fly gait
    const labels = buttons(['fly'], ['attack', 'hit', 'die'], h.labels).map((b) => b.label)
    expect(labels).toEqual(expect.arrayContaining(['Fly', 'Talon rake']))
  })
  it('has a Shriek button (Castle Squabble step 9: the clip airborne.ts adds to every Mixamo flier)', async () => {
    const { CHARACTERS, buttons } = await import('./menagerieLogic')
    const h = CHARACTERS.find((c) => c.id === 'harpy')!
    const b = buttons(['fly'], ['attack', 'hit', 'shriek', 'die'], h.labels)
    expect(b.find((x) => x.verb === 'shriek')).toMatchObject({ kind: 'action', label: 'Shriek' })
  })
})

describe('ice monsters', () => {
  it('has an arctic wolf (the wolf library\'s pale, arctic-type coat)', async () => {
    const { ALL } = await import('./menagerieLogic')
    const w = ALL.find((c) => c.id === 'wolf-pale')
    expect(w).toMatchObject({ species: 'wolf', variant: 'pale', name: 'Arctic wolf' })
  })
})

describe('camera focus', () => {
  it('follows a beast by its own position and a character by its object', async () => {
    const { focusOf } = await import('./menagerieLogic')
    const beast = { position: 'walking', object: { position: 'origin' } }
    expect(focusOf(beast, false)).toBe('walking')
    expect(focusOf(beast, true)).toBe('origin')
  })

  it('the review camera frames a beast by its body, not its spot (a sleeping beast lies up to 1 m beside it)', async () => {
    const { bodyFocus } = await import('./menagerieLogic')
    const out = { x: 0, y: 0, z: 0 }
    expect(bodyFocus({ x: 1, y: 0.2, z: 2 }, { x: 1.4, y: 0.3, z: 2.6 }, { x: 2, y: 0.35, z: 3 }, out)).toEqual({ x: 1.7, y: 0.2, z: 2.8 })
    expect(bodyFocus({ x: 1, y: 0.2, z: 2 }, undefined, undefined, out)).toEqual({ x: 1, y: 0.2, z: 2 })
  })

  it('follows a clip that carries the hips away, but not the sway inside the dead zone (17e framing)', async () => {
    const { driftShare, DRIFT_DEADZONE } = await import('./menagerieLogic')
    expect(DRIFT_DEADZONE).toBe(0.3)
    expect(driftShare(0.1, 0.2)).toBe(0) // walk/idle sway: the camera stays put
    expect(driftShare(0, 0.3)).toBe(0)
    // a dash 2.5 m to the side: the camera follows all but 0.3 m of it, so the body stays near the centre
    expect(2.5 * driftShare(2.5, 0)).toBeCloseTo(2.2, 6)
    expect(1.5 * driftShare(0, 1.5)).toBeCloseTo(1.2, 6) // die falls 1.5 m forward
    // continuous at the edge of the dead zone: no jump when the drift crosses it
    expect(driftShare(0.30001, 0)).toBeLessThan(1e-4)
  })
})

describe('the new creatures are in the Menagerie for review', () => {
  it('wendigo and frost giant', () => {
    const ids = CHARACTERS.map((c) => c.id)
    for (const id of ['wendigo', 'frost-giant']) expect(ids).toContain(id)
  })
  it('the flying fae sorceress is gone (owner: flies, mech arm, not a fae)', () => {
    expect(ALL.some((c) => /sorceress/i.test(c.name))).toBe(false)
  })
  it('the fae is a grounded forest beast with walk, attack, hit and die buttons (plan 15c)', () => {
    const f = CHARACTERS.find((c) => c.id === 'fae')!
    expect(f).toMatchObject({ model: 'fae', height: 2.4 })
    expect(f.flies).toBeFalsy()
    expect(f.name).not.toMatch(/sorceress/i)
    expect(f.name).toMatch(/forest beast/i)
    // its GLB's clips: idle, walk, attack, hit, die (no fly)
    const b = buttons(['walk'], ['attack', 'hit', 'die'], f.labels)
    expect(b.map((x) => x.verb)).toEqual(['walk', 'still', 'attack', 'hit', 'die'])
    expect(b.map((x) => x.label)).toContain('Claw swipe')
  })
})

describe('Shroom World heroes idle (docs/art/shroom-world.md "Hero idle breathing", feedback 8307bee6)', () => {
  it('the owner OK\'d the four heroes\' new idle (2026-12-14): no longer flagged', () => {
    for (const id of ['swordsman', 'knight', 'pirate', 'ganfaul'])
      expect(CHARACTERS.find((c) => c.id === id)?.review).toBeUndefined()
  })
})

describe('the Vampire (17R redo: a human in people clothes, bat traits)', () => {
  it('is a grounded human vampire beside Bloodreaver, unarmed, with walk, attack, hit and die buttons', () => {
    const v = CHARACTERS.find((c) => c.id === 'vampire-demon')!
    expect(v).toMatchObject({ name: 'Vampire', model: 'vampire-demon', height: 1.9 })
    expect(v.flies).toBeFalsy(); expect(v.prop).toBeUndefined()
    expect(CHARACTERS.find((c) => c.id === 'vampire')!.name).toBe('Bloodreaver')
    // its GLB's clips (17R): idle, walk, attack, hit, die
    const b = buttons(['walk'], ['attack', 'hit', 'die'], v.labels)
    for (const verb of ['walk', 'attack', 'hit', 'die']) expect(b.map((x) => x.verb)).toContain(verb)
    expect(b.find((x) => x.verb === 'attack')!.label).toBe('Claw rake')
    // 17Rd: the extra clips, each with its own button label (run is a gait: plain "Run")
    const x = buttons(['walk', 'run'], ['attack', 'bite', 'hiss', 'pounce', 'rise', 'dash', 'punch', 'wingstrike', 'hit', 'die'], v.labels)
    // 17Rf (owner: one attack with fists, one with the wings; the Claw rake stays)
    const want: Record<string, string> = { bite: 'Feed', hiss: 'Hiss', pounce: 'Pounce', rise: 'Rise', dash: 'Dash', punch: 'Fist strike', wingstrike: 'Wing strike', attack: 'Claw rake' }
    for (const [verb, l] of Object.entries(want)) expect(x.find((y) => y.verb === verb)!.label).toBe(l)
    expect(x.find((y) => y.verb === 'run')!.kind).toBe('gait')
    for (const id of ['harpy', 'fae']) expect(CHARACTERS.find((c) => c.id === id)).toBeDefined()
  })
})

describe('the Skeleton (owner 2026-12-10)', () => {
  it('is bare bones beside the Skeleton zombie, unarmed, with walk, run, attack, hit and die buttons', () => {
    const s = CHARACTERS.find((c) => c.id === 'bones')!
    expect(s).toMatchObject({ name: 'Skeleton', model: 'bones' })
    expect(s.flies).toBeFalsy(); expect(s.prop).toBeUndefined()
    expect(CHARACTERS.find((c) => c.id === 'skeleton')!.name).toBe('Skeleton zombie')
    // its GLB's clips: idle, walk, run, attack, hit, die
    const b = buttons(['walk', 'run'], ['attack', 'hit', 'die'], s.labels)
    for (const verb of ['walk', 'run', 'attack', 'hit', 'die']) expect(b.map((x) => x.verb)).toContain(verb)
    expect(b.find((x) => x.verb === 'attack')!.label).toBe('Right hook')
  })
})

describe('the Mummy (horror five, plan 2026-12-10 step 5)', () => {
  it('is 1.85 m, no prop, not flying, with walk, Grasp, hit, die and labelled Idle and Rise buttons', () => {
    const m = CHARACTERS.find((c) => c.id === 'mummy')!
    expect(m).toMatchObject({ name: 'Mummy', model: 'mummy', height: 1.85 })
    expect(m.flies).toBeFalsy(); expect(m.prop).toBeUndefined()
    // its GLB's clips: walk, attack, hit, die + extras idle, rise (the game LOD carries walk, attack, hit, die)
    const extra = ['idle', 'rise']
    const b = buttons(['walk'], ['attack', 'hit', 'die', ...extra], m.labels)
    // idle plays on Stand still (buttons() never lists idle as an action); rise gets its own button
    for (const verb of ['walk', 'still', 'attack', 'hit', 'die', 'rise']) expect(b.map((x) => x.verb)).toContain(verb)
    expect(b.find((x) => x.verb === 'attack')!.label).toBe('Grasp')
    for (const c of extra) expect(m.labels?.[c]).toBeTruthy()
    expect(b.find((x) => x.verb === 'rise')!.label).toBe('Rise')
  })
})

describe('the Wraith (horror five, plan 2026-12-10 step 11)', () => {
  it('is ~1.9 m, no prop, not flying, with Glide, Soul rake, hit and die buttons', () => {
    const w = CHARACTERS.find((c) => c.id === 'wraith')!
    expect(w).toMatchObject({ name: 'Wraith', model: 'wraith', height: 1.92 })
    expect(w.flies).toBeFalsy(); expect(w.prop).toBeUndefined()
    // its GLB's clips: walk, attack, hit, die (no extras); it floats upright by wraithFloat.ts, not by flying
    const b = buttons(['walk'], ['attack', 'hit', 'die'], w.labels)
    for (const verb of ['walk', 'still', 'attack', 'hit', 'die']) expect(b.map((x) => x.verb)).toContain(verb)
    expect(b.find((x) => x.verb === 'walk')!.label).toBe('Glide')
    expect(b.find((x) => x.verb === 'attack')!.label).toBe('Soul rake')
  })
  it('is approved, no longer flagged for review (owner 2026-12-13)', () => {
    expect(CHARACTERS.find((c) => c.id === 'wraith')!.review).toBeUndefined()
  })
})

describe('the Gunner (plan 18d)', () => {
  it('is not flying, holds the blunderbuss, with walk, Fire, hit, die and every extra labelled', () => {
    const g = CHARACTERS.find((c) => c.id === 'gunner')!
    expect(g).toMatchObject({ name: 'Gunner', model: 'gunner', species: 'human' })
    expect(g.flies).toBeFalsy()
    expect(g.prop).toMatchObject({ kind: 'longgun', gun: 'blunderbuss' })
    expect(g.prop!.shots!.attack.length).toBe(1); expect(g.prop!.shots!.kneel.length).toBe(1)
    expect(g.prop!.drop).toBeGreaterThan(0)
    // its GLB's clips: idle, walk, run, attack, hit, die + extras aim, kneel and the Flintlock jump (no reload: 18a;
    // no roll: plan "jump, not roll" step 4)
    const extra = ['aim', 'kneel', 'jump_up', 'jump_air', 'jump_land']
    const b = buttons(['walk', 'run'], ['attack', 'hit', 'die', ...extra], g.labels)
    for (const verb of ['walk', 'run', 'still', 'attack', 'hit', 'die', ...extra]) expect(b.map((x) => x.verb)).toContain(verb)
    expect(b.find((x) => x.verb === 'attack')!.label).toBe('Fire blunderbuss')
    for (const c of extra) expect(g.labels?.[c]).toBeTruthy()
    expect(b.map((x) => x.verb)).not.toContain('reload')
    expect(g.labels).toMatchObject({ jump_up: 'Jump up', jump_air: 'In the air', jump_land: 'Land' })
    expect(g.labels).not.toHaveProperty('roll')
    expect(g.moves?.jump_air).toEqual({ clip: 'jump_air', times: 3 })
  })
  it('has the directional legs as gait buttons (Flintlock brief AD5): Run back, Strafe left/right, Walk back/left/right', () => {
    const g = CHARACTERS.find((c) => c.id === 'gunner')!
    const dirs = ['run_back', 'run_left', 'run_right', 'walk_back', 'walk_left', 'walk_right']
    const b = buttons(['walk', 'run', ...dirs], ['attack', 'hit', 'die'], g.labels)
    const labels = Object.fromEntries(b.filter((x) => x.kind === 'gait').map((x) => [x.verb, x.label]))
    expect(labels).toMatchObject({ run_back: 'Run back', run_left: 'Strafe left', run_right: 'Strafe right',
      walk_back: 'Walk back', walk_left: 'Walk left', walk_right: 'Walk right' })
    expect(MODEL_CLIPS.gunner).toEqual(expect.arrayContaining(dirs))
  })
  it('keeps the other characters, the Gunslinger included', () => {
    for (const id of ['pirate', 'bones', 'mummy', 'vampire-demon', 'nightshade']) expect(CHARACTERS.find((c) => c.id === id)).toBeDefined()
    expect(CHARACTERS.find((c) => c.id === 'pirate')!.prop!.kind).toBe('pistol')
  })
})

describe('the Werewolf (pulled 2026-12-11, plan feedback-2026-12-11 Werewolf redo step 1)', () => {
  // owner: "the werewolf has no redeeming qualities"; flipped back when the rebuilt werewolf ships (step 5)
  it('has no Menagerie entry: not by id, name or model', () => {
    expect(CHARACTERS.find((c) => c.id === 'werewolf')).toBeUndefined()
    expect(CHARACTERS.find((c) => c.model === 'werewolf' || /werewolf/i.test(c.name))).toBeUndefined()
  })
  it('gait buttons still use a character\'s own labels (the centaur\'s run shows as Gallop)', () => {
    const c = CHARACTERS.find((x) => x.labels?.run)
    if (c) expect(buttons(['walk', 'run'], [], c.labels).find((x) => x.verb === 'run')!.label).toBe(c.labels!.run)
    expect(buttons(['walk', 'run'], []).find((x) => x.verb === 'run')!.label).toBe('Run')
    expect(buttons(['walk', 'run'], [], { run: 'Lope' }).find((x) => x.verb === 'run')!.label).toBe('Lope')
  })
})

describe('the Scarecrow (horror five, plan 2026-12-10 step 9)', () => {
  it('is 2.05 m, no prop, not flying, with walk, Reap, hit, die, Idle and Wake buttons', () => {
    const m = CHARACTERS.find((c) => c.id === 'scarecrow')!
    expect(m).toMatchObject({ name: 'Scarecrow', model: 'scarecrow', height: 2.12 })
    expect(m.flies).toBeFalsy(); expect(m.prop).toBeUndefined()
    // its GLB's clips: walk, slash, hit, die + extras idle, rise (the game LOD carries walk, slash, hit, die)
    const b = buttons(['walk'], ['slash', 'hit', 'die', 'idle', 'rise'], m.labels)
    for (const verb of ['walk', 'still', 'slash', 'hit', 'die', 'rise']) expect(b.map((x) => x.verb)).toContain(verb)
    expect(b.find((x) => x.verb === 'slash')!.label).toBe('Reap')
    expect(b.find((x) => x.verb === 'rise')!.label).toBe('Wake')
    expect(b[b.length - 1].verb).toBe('die')
  })
})

describe('the Flesh golem (horror five, plan 2026-12-10 step 7)', () => {
  it('is 2.6 m, no prop, not flying, with walk, Crush, hit, die and Bellow buttons (idle = Stand still)', () => {
    const m = CHARACTERS.find((c) => c.id === 'flesh-golem')!
    expect(m).toMatchObject({ name: 'Flesh golem', model: 'flesh-golem', height: 2.6 })
    expect(m.flies).toBeFalsy(); expect(m.prop).toBeUndefined()
    // its GLB's clips: walk, smash, hit, die + extras roar, idle (the game LOD carries walk, smash, hit, die)
    const b = buttons(['walk'], ['smash', 'hit', 'die', 'roar', 'idle'], m.labels)
    for (const verb of ['walk', 'still', 'smash', 'hit', 'die', 'roar']) expect(b.map((x) => x.verb)).toContain(verb)
    expect(b.find((x) => x.verb === 'smash')!.label).toBe('Crush')
    expect(b.find((x) => x.verb === 'roar')!.label).toBe('Bellow')
    expect(m.labels!.idle).toBe('Idle')
    expect(b.map((x) => x.label)).not.toContain('Smash')
  })
  it('is approved, no longer flagged for review (owner 2026-12-13)', () => {
    expect(CHARACTERS.find((c) => c.id === 'flesh-golem')!.review).toBeUndefined()
  })
})

describe('the Ice golem (plan 2026-12-08 step 14)', () => {
  it('is 2.7 m, no prop, no tint, not flying, with walk, Hammer blow, hit and die buttons (idle = Idle)', () => {
    const m = CHARACTERS.find((c) => c.id === 'ice-golem')!
    expect(m).toMatchObject({ name: 'Ice golem', model: 'ice-golem', species: 'human', height: 2.7 })
    expect(m.flies).toBeFalsy(); expect(m.prop).toBeUndefined(); expect(m.tint).toBeUndefined()
    // its GLB's clips: walk, attack, hit, die + idle (the game LOD: walk, attack, hit, die, as the flesh golem's)
    const b = buttons(['walk'], ['attack', 'hit', 'die', 'idle'], m.labels)
    for (const verb of ['walk', 'still', 'attack', 'hit', 'die']) expect(b.map((x) => x.verb)).toContain(verb)
    expect(b.find((x) => x.verb === 'attack')!.label).toBe('Hammer blow')
    expect(m.labels!.idle).toBe('Idle')
    // 14b round 3: the hammer blow starts at the raise, so it eases in over 0.25 s instead of the default 0.15 s
    expect(m.moves?.attack).toEqual({ clip: 'attack', blendIn: 0.25 })
    // next to the frost giant
    const ids = CHARACTERS.map((c) => c.id)
    expect(ids.indexOf('ice-golem')).toBe(ids.indexOf('frost-giant') + 1)
  })
})

describe('the clip names (one list shared with the asset gate, scripts/art-check.mjs)', () => {
  it('move, attack, hit and die, as the plan names them (CTO F2), each clip > 0.2 s', async () => {
    const { CLIP_KINDS, MIN_CLIP_SECONDS } = await import('./menagerieLogic')
    expect(CLIP_KINDS).toEqual({
      move: ['walk', 'run', 'fly', 'gallop'],
      attack: ['attack', 'bite', 'slash', 'shoot', 'cast', 'smash', 'breath'],
      hit: ['hit', 'react'],
      die: ['die', 'death'],
    })
    expect(MIN_CLIP_SECONDS).toBe(0.2)
  })
  it('the gaits the character plays (walk, run, fly) are move clips, and every die clip is the last button', async () => {
    const { CLIP_KINDS } = await import('./menagerieLogic')
    for (const g of ['walk', 'run', 'fly']) expect(CLIP_KINDS.move).toContain(g)
    for (const d of CLIP_KINDS.die) { const b = buttons(['walk'], [d, 'attack', 'hit']); expect(b[b.length - 1].verb).toBe(d) }
  })
})

describe('motion review camera (?review, scripts/art-motion.py)', () => {
  it('is off without ?review, side by default, and takes a named view', async () => {
    const { reviewView } = await import('./menagerieLogic')
    expect(reviewView('?pick=harpy')).toBeNull()
    expect(reviewView('?pick=harpy&review')).toBe('side')
    expect(reviewView('?review=game')).toBe('game')
    expect(reviewView('?review=nonsense')).toBe('side')
  })
  it('puts the camera on the named side of the creature, at a distance from its span', async () => {
    const { reviewOffset, REVIEW_VIEWS } = await import('./menagerieLogic')
    expect(reviewOffset('side', 2)[0]).toBeGreaterThan(0)
    expect(reviewOffset('front', 2)[2]).toBeGreaterThan(0)
    expect(reviewOffset('back', 2)[2]).toBeLessThan(0)
    const [, y, z] = reviewOffset('game', 2)
    expect(y).toBeGreaterThan(Math.abs(z)) // steep, from above and behind
    expect(z).toBeLessThan(0)
    for (const v of REVIEW_VIEWS) expect(Math.hypot(...reviewOffset(v, 4))).toBeCloseTo(2 * Math.hypot(...reviewOffset(v, 2)))
  })
  it('reads the game camera heading from &yaw, in degrees, normalised (owner 2026-12-19: any facing)', async () => {
    const { reviewYaw } = await import('./menagerieLogic')
    expect(reviewYaw('?review=game')).toBe(0)
    expect(reviewYaw('?review=game&yaw=90')).toBe(90)
    expect(reviewYaw('?review=game&yaw=-45')).toBe(315)
    expect(reviewYaw('?review=game&yaw=720')).toBe(0)
    expect(reviewYaw('?review=game&yaw=abc')).toBe(0)
    expect(reviewYaw('?review=game&yaw=')).toBe(0)
  })
  it('walks the game camera round the creature at the arcade tilt: 0 behind, 90 its right, 180 in front', async () => {
    const { reviewOffset } = await import('./menagerieLogic')
    const { GAME_TILT } = await import('./menagerieFrames')
    const tilt = ([x, y, z]: number[]) => Math.atan2(Math.hypot(x, z), y)
    const [bx, , bz] = reviewOffset('game', 2, 0)
    expect(bz).toBeLessThan(0); expect(bx).toBeCloseTo(0) // behind (+z = forward)
    const [rx, , rz] = reviewOffset('game', 2, 90)
    expect(rx).toBeLessThan(0); expect(rz).toBeCloseTo(0) // its right (+x = its left)
    const [fx, , fz] = reviewOffset('game', 2, 180)
    expect(fz).toBeGreaterThan(0); expect(fx).toBeCloseTo(0) // in front
    expect(reviewOffset('game', 2, 270)[0]).toBeGreaterThan(0) // its left
    const base = Math.hypot(...reviewOffset('game', 2, 0))
    for (const yaw of [0, 45, 90, 135, 180, 225, 270, 315]) {
      const o = reviewOffset('game', 2, yaw)
      expect(tilt(o)).toBeCloseTo(GAME_TILT) // the games' real tilt from vertical at every heading
      expect(Math.hypot(...o)).toBeCloseTo(base) // same distance all round
    }
    expect(reviewOffset('game', 2)).toEqual(reviewOffset('game', 2, 0))
  })
})

// Castle Squabble art step 3: each walking kind's march is a Menagerie gait button ('March'; the Centaur's 'Gallop')
describe('the castle march in the Menagerie (art step 3)', () => {
  it('each castle walker with a march look is a Menagerie character, and its button reads March', async () => {
    const { MARCH_LOOKS } = await import('../castle/marchClips')
    for (const m of Object.keys(MARCH_LOOKS)) expect(CHARACTERS.some((c) => c.model === m), m).toBe(true)
    expect(buttons(['walk', 'run', 'march'], []).map((b) => b.label).slice(0, 3)).toEqual(['Walk', 'Run', 'March'])
  })
  it("the Centaur's trot-run reads Canter, its march Gallop", () => {
    const c = CHARACTERS.find((x) => x.id === 'centaur')!
    const b = buttons(['walk', 'run', 'gallop'], [], c.labels)
    expect(b.find((x) => x.verb === 'run')!.label).toBe('Canter')
    expect(b.find((x) => x.verb === 'gallop')!.label).toBe('Gallop')
  })
})

describe('buildFailText (live bug 2026-12-12: a skinning error read as missing art)', () => {
  it('"not in this build" only for a missing art file; other errors are shown as they are', () => {
    expect(buildFailText('Harpy', true, new Error('fetch for "/art/characters/game/harpy.glb" responded with 404: Not Found'))).toMatch(/isn't in this build/)
    expect(buildFailText('Harpy', true, new SyntaxError("Unexpected token '<', \"<!doctype \"... is not valid JSON"))).toMatch(/isn't in this build/)
    const t = buildFailText('Harpy', true, new TypeError("Cannot read properties of undefined (reading 'matrixWorld')"))
    expect(t).toBe("Could not build Harpy: Cannot read properties of undefined (reading 'matrixWorld')")
    expect(buildFailText('Wolf', false, new Error('fetch for "x" responded with 404'))).toMatch(/^Could not build Wolf/)
  })
})

// Of Fire and Fang plan v1 step 4a (docs/art/of-fire-and-fang.md): its vampire and the red deer wait for the owner
describe('Of Fire and Fang creatures are in the Menagerie for review', () => {
  it('has the wingless vampire and the red deer stag and hind, flagged, with every clip kind', () => {
    const clips = MODEL_CLIPS as unknown as Record<string, string[]>
    for (const id of ['fang-hero', 'fang-vampire', 'red-deer', 'red-deer-hind', 'fang-worker', 'fang-worker-girl']) {
      const c = CHARACTERS.find((x) => x.id === id)!
      expect(c, id).toMatchObject({ model: id })
      if (['fang-hero', 'red-deer', 'red-deer-hind'].includes(id)) expect(c.review, id).toBeUndefined() // owner OK 2026-12-19 (fang-vampire re-flagged at its pin; the girl at step 15)
      else expect(c.review, id).toBeTruthy()
      const have = clips[id]
      expect(have.some((n) => ['walk', 'run', 'gallop'].includes(n)), id).toBe(true) // move
      for (const k of ['attack', 'hit', 'die', 'idle']) expect(have, id).toContain(k)
    }
    expect(clipsFang('red-deer')).toEqual(expect.arrayContaining(['graze', 'walk', 'run', 'gallop']))
    // art review 4a round 1: the stag butts with his antlers, the hind rears and strikes with her forelegs
    expect(CHARACTERS.find((c) => c.id === 'red-deer')!.labels).toMatchObject({ run: 'Trot', gallop: 'Flee (gallop)', attack: 'Antler butt' })
    expect(CHARACTERS.find((c) => c.id === 'red-deer-hind')!.labels).toMatchObject({ attack: 'Rear and strike' })
    // the hero wears the player colour (sash and hat band) and swings an axe
    expect(CHARACTERS.find((c) => c.id === 'fang-hero')).toMatchObject({ colors: true, height: 1.8, labels: { run: 'Jog', attack: 'Axe swing' } })
    // the vampire has no wing clips (wings removed: no wingstrike)
    expect(clipsFang('fang-vampire')).not.toContain('wingstrike')
    // F6: the drag hold and the drop (release) clips are listed and labelled
    expect(clipsFang('fang-vampire')).toEqual(expect.arrayContaining(['hide-drag', 'hide-drag-hold', 'hide-cover', 'hide-release']))
    expect(CHARACTERS.find((c) => c.id === 'fang-vampire')!.labels).toMatchObject({ 'hide-drag-hold': 'Drag hold', 'hide-release': 'Drop body' })
    // AS5 T3/T4: the kneel into and the rise out of the feed get their own buttons, the victim lying at the feed spot
    const v = CHARACTERS.find((c) => c.id === 'fang-vampire')!
    expect(v.labels).toMatchObject({ 'feed-kneel': 'Kneel to feed', 'feed-rise': 'Rise from feed' })
    expect(v.victim!.buttons).toMatchObject({ 'feed-kneel': 'feed', 'feed-rise': 'feed' })
    // repairs (docs/art/of-fire-and-fang-repairs.md 10): the tear in its three parts, the villagers' repair, in plain notes
    expect(clipsFang('fang-vampire')).toEqual(expect.arrayContaining(['tear-in', 'tear', 'tear-end']))
    expect(clipsFang('fang-vampire-s3')).not.toContain('tear')
    expect(v.labels).toMatchObject({ tear: 'Tear', 'tear-in': 'Tear: take hold', 'tear-end': 'Tear: it gives' })
    expect(v.review).toContain('Rips at a gate or brazier with both hands.')
    for (const id of ['fang-worker', 'fang-worker-girl']) {
      expect(clipsFang(id), id).toEqual(expect.arrayContaining(['repair-in', 'repair', 'repair-end', 'smith']))
      expect(clipsFang(id), id).not.toContain('smith-in') // made at load from the repair's (animGraph.ts smithWays)
      expect(CHARACTERS.find((c) => c.id === id), id).toMatchObject({ labels: { 'repair-in': 'Repair: steps up', repair: 'Repair', 'repair-end': 'Repair: steps back' } })
      expect(CHARACTERS.find((c) => c.id === id)!.review, id).toContain('Mends at chest height with a mallet.')
    }
    // the villagers (step 5): every work clip of brief 5.7; the soldier thrusts a spear and shoots a bow
    for (const id of ['fang-worker', 'fang-worker-girl']) expect(clipsFang(id), id).toEqual(expect.arrayContaining(['carry_wood', 'carry_stone', 'carry_water', 'carry_berries', 'carry_meat', 'chop', 'mine', 'fill', 'pick', 'build', 'butcher']))
    // F2b: one fang-soldier model, one flagged entry per weapon (feedback f589127a + 10c7f47a), its own clips and the shared hit/die
    const soldiers = CHARACTERS.filter((c) => c.model === 'fang-soldier')
    expect(soldiers.map((c) => [c.id, c.weapon, c.height])).toEqual([['fang-soldier-bow', 'bow', 1.86], ['fang-soldier-sword', 'sword', 1.86],
      ['fang-soldier-axe', 'axe', 1.86], ['fang-soldier-pike', 'pike', 2.36]])
    for (const c of soldiers) {
      if (c.weapon === 'bow' || c.weapon === 'sword' || c.weapon === 'pike') expect(c.review, c.id).toBeUndefined() // owner OK 2026-12-19
      else expect(c.review!.length, c.id).toBeGreaterThan(0)
      // the sword walks and runs on the shared melee clips; the axe has its own carried walk and run (brief 12.4, AD round 3)
      for (const k of ['idle', 'walk', 'run', 'attack']) expect(clipsFang('fang-soldier'), c.id).toContain(`${k}_${c.weapon === 'sword' && (k === 'walk' || k === 'run') ? 'melee' : c.weapon}`)
    }
    expect(clipsFang('fang-soldier')).toEqual(expect.arrayContaining(['hit', 'die', 'guard_sword']))
    // feedback 13bef1b6: the double-bladed battle axe in both fists; the pike thrust level from the hip (what the owner checks)
    expect(CHARACTERS.find((c) => c.id === 'fang-soldier-axe')!.review).toEqual(['double-bladed battle axe', 'holds it the right way',
      'winds up over his shoulder, then chops', 'two chops in a row flow together', 'axe head looks like steel, also in shade']) // 13bef1b6
    expect(CHARACTERS.find((c) => c.id === 'fang-soldier-pike')!.review).toBeUndefined() // owner OK 2026-12-19
    expect(soldiers.map((c) => c.labels!.attack)).toEqual(['Bow shot', 'Sword slash', 'Axe chop', 'Pike thrust'])
    expect(CHARACTERS.find((c) => c.id === 'fang-soldier-sword')!.labels).toMatchObject({ guard: 'Guard' })
    expect(CHARACTERS.some((c) => c.id === 'fang-soldier-recast' || c.model === 'fang-soldier-recast')).toBe(false) // F2a checkpoint deleted
    expect(CHARACTERS.find((c) => c.id === 'fang-worker')!.review!.join(' ')).toMatch(/legs.*carrying.*axe/)
    // F8-H (owner 2026-12-19): the girl's review note names what changed, in plain bullets
    // step 15 (feedback 2026-12-19-b): re-flagged only for the three re-made clips, in plain notes; the man gets the same notes
    const grips = ['butcher: axe edge faces the work, off hand holds the carcass', 'mine stone: both hands on the pick haft', 'build: off hand holds the work, palm down']
    expect(CHARACTERS.find((c) => c.id === 'fang-worker-girl')!.review).toEqual([...grips, 'earth tones: brown skirt and shawl, linen headband (art C2)', 'Mends at chest height with a mallet.', 'Steps up to the work.', 'Puts the mallet away.', 'Hammers at an anvil.'])
    // art C2: both workers carry the earth-tone note until the owner OKs the new colours
    for (const id of ['fang-worker', 'fang-worker-girl']) expect(CHARACTERS.find((c) => c.id === id)!.review!.join(' '), id).toMatch(/earth tones/)
    expect(CHARACTERS.find((c) => c.id === 'fang-worker')!.review).toEqual(expect.arrayContaining(grips))
    expect(Object.keys(LOOK_CHECKPOINTS)).toEqual(['fang-vampire-s3'])
    // F11: the F9 body moved onto fang-worker with the full set; the temporary recast entry is gone and the drag victim is no longer marked temporary
    expect(CHARACTERS.some((c) => c.id === 'fang-worker-recast' || c.model === 'fang-worker-recast')).toBe(false)
    expect(clipsFang('fang-worker')).toContain('chop')
    expect(FANG_DRAG_VICTIMS.find((v) => v.id === 'worker')).toMatchObject({ name: 'Villager man', body: 'fang-drag-worker', lying: 'fang-worker' })
    // W3a: the vampire with wings, beside the wingless one, flagged; static, idle, walk and run until W3b
    const s3 = CHARACTERS.find((c) => c.id === 'fang-vampire-s3')!
    expect(s3).toMatchObject({ model: 'fang-vampire-s3', height: 1.9, name: 'Vampire, level 7-8 (Of Fire and Fang)' })
    expect(CHARACTERS.indexOf(s3)).toBe(CHARACTERS.findIndex((c) => c.id === 'fang-vampire') + 1)
    expect(s3.review!.join(' ')).toMatch(/wings/)
    expect(clipsFang('fang-vampire-s3')).toEqual(['idle', 'run', 'walk'])
    expect(LOOK_CHECKPOINTS['fang-vampire-s3']).toMatch(/TEMPORARY: W3b .* deletes this entry/)
    // stag shoulder 1.3 m with antlers on top: the taller; the hind is the smaller animal
    expect(CHARACTERS.find((c) => c.id === 'red-deer')!.height!).toBeGreaterThan(CHARACTERS.find((c) => c.id === 'red-deer-hind')!.height!)
  })
})
const clipsFang = (id: string) => (MODEL_CLIPS as unknown as Record<string, string[]>)[id]
