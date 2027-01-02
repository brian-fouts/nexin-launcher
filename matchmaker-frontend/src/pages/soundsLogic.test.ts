import { describe, expect, it } from 'vitest'
import { artItem } from '../feedback/artRef'
import { artRef, flaggedSounds, GAMES, groupByGame, homeGroup, REVIEW_GROUP, SOUND_HOSTS, soundFromQuery, SOUNDS, soundUrl, UNUSED_GROUP, type Sound } from './soundsLogic'

const live = { protocol: 'https:', hostname: 'matchmaker.loki-console.com' }
const local = { protocol: 'http:', hostname: 'localhost' }
const mk = (id: string, games: string[], extra: Partial<Sound> = {}): Sound => {
  const [host, file] = id.split('.') as [Sound['host'], string]
  return { id, file, host, games, name: file, usedFor: 'x', source: 'CC0', hash: 'abcd1234', ...extra }
}

describe('sound catalogue', () => {
  it('lists every host file from the inventory (arcade 339 incl. 158 Nexin Siege ns_* and 12 nb_* steps, 5 Skimmer power-up sk2_*, 4 Fang repairs and the anvil, 38 Nexin Nebula neb_*, 4 owner-recorded skimmer_* recordings and chonk_headshot, Fang ff_* (+ff_loon), Een een_* and Chonk chonk_* (+7 Chonk step 10), Tower Defense 40, Hold\'em 31; pass B removed 6 unplayed; e_gasp removed from arcade and Hold\'em, owner e762df8a)', () => {
    const count = (h: string) => SOUNDS.filter((s) => s.host === h).length
    expect([count('arcade'), count('towerdefense'), count('holdem')]).toEqual([339, 40, 31]) // + 158 ns_* and 12 nb_* (Nexin Siege, 2027-01-02); + Fang's 4 repair sounds; + 38 neb_*; + chonk_headshot (the owner's announcer, 12-25); + Fang's ff_loon; - the rifle headshot (removed for good, 83119caa); - thud1 and thud2 on both hosts (deleted, 9826b80d)
    expect(new Set(SOUNDS.map((s) => s.id)).size).toBe(SOUNDS.length)
    for (const s of SOUNDS) {
      expect(s.id).toBe(`${s.host}.${s.file}`)
      expect(s.hash).toMatch(/^[0-9a-f]{8}$/)
    }
  })

  it('knows every game, including Polar Pickup, Shroom World, Checkers and Of Fire and Fang', () => {
    for (const g of ['Bling My Grunt', 'Bounty Hunters', 'Capture the Flag', 'Castle Squabble', 'Checkers', 'Chonk Sticks',
      "Hold'em", 'Ice Shenanigans', 'Nexin Nebula', 'Of Fire and Fang', 'Polar Pickup', 'Shroom World', 'Skimmer Skirmish', 'Tower Defense']) {
      expect(GAMES).toContain(g)
    }
    for (const s of SOUNDS) for (const g of s.games) expect(GAMES).toContain(g)
  })

  it('owner 2026-12-20: no game plays the rejected wrench or start drum; both are marked to be replaced', () => {
    for (const id of ['arcade.start_drum', 'arcade.wrench', 'towerdefense.wrench']) {
      const s = SOUNDS.find((x) => x.id === id)!
      expect(s.games, id).toEqual([])
      expect(s.replace, id).toBeTruthy()
      expect(s.review, id).toBeUndefined()
    }
  })

  it('the gong, zap1, the gasp, the clapper, the cork and the death thuds never come back (owner 2026-12-19, gasp 2026-12-20, thuds 9826b80d)', () => {
    for (const s of SOUNDS) for (const banned of ['gong', 'zap1', 'e_gasp', 'gasp', 'clapper', 'cork', 'thud1', 'thud2']) {
      expect(s.file).not.toBe(banned)
      expect(s.id.split('.')[1]).not.toBe(banned)
    }
  })

  it("Fang's repairs: five recorded CC0 sounds flagged with one short note each, no gasp in any source (repairs brief 7, 10)", () => {
    for (const f of ['ff_feed', 'ff_repair', 'ff_repair_stone', 'ff_bar_break', 'ff_brazier_fall']) {
      const s = SOUNDS.find((x) => x.file === f)!
      expect(s.games, f).toEqual(['Of Fire and Fang'])
      expect(s.source, f).toMatch(/\(Freesound\), CC0$/)
      expect(s.review, f).toHaveLength(1)
    }
    expect(SOUNDS.find((s) => s.file === 'ff_feed')!.review).toEqual(['Feeding sound without the gasp.'])
    for (const s of SOUNDS) expect(s.source, s.id).not.toMatch(/gasp/i)
  })

  it("Fang's anvil: one recorded CC0 blow, flagged, not called a sound of the game yet (skills brief 12, 17)", () => {
    const s = SOUNDS.find((x) => x.file === 'ff_anvil')!
    expect(s.source).toMatch(/\(Freesound\), CC0$/); expect(s.usedFor).toMatch(/not in the game yet/)
    expect(s.review).toEqual(['One low, heavy blow on the anvil.'])
  })

  it('Chonk has no bullseye any more, so no sound claims one (owner 2026-12-19)', () => {
    expect(SOUNDS.filter((s) => /bullseye/i.test(s.usedFor))).toEqual([])
    expect(SOUNDS.find((s) => s.id === 'arcade.e_cheer')?.games).not.toContain('Chonk Sticks')
  })

  it('every "To be replaced" has a reason; the planned set is marked', () => {
    const replaced = SOUNDS.filter((s) => 'replace' in s)
    for (const s of replaced) expect(s.replace!.trim()).not.toBe('')
    expect(replaced).toHaveLength(49) // - thud1 and thud2 on both hosts (deleted, 9826b80d); + TD arc4 (owner rejected 2026-12-20); pass B replaced the rest; + wrench x2, start_drum, e_moneyrain, ff_amb_day and every Hold'em sound (owner rejected 2026-12-20); minus Hold'em e_gasp (removed, owner e762df8a) and the rifle headshot (removed: "never want to see this again", 83119caa)
    const ids = new Set(replaced.map((s) => s.id))
    for (const id of ['arcade.ice_die', 'arcade.e_trombone', 'holdem.e_trombone', 'holdem.t_kazoo']) expect(ids).toContain(id)
    // every tuned-note sk2_/ice_ clip is marked; the owner's Epidemic picks and BigSoundBank's recordings are not
    for (const s of SOUNDS.filter((x) => /^(sk2|ice)_/.test(x.file) && !/Epidemic|BigSoundBank/.test(x.source))) expect(ids).toContain(s.id)
  })

  it('Een has shipped: its 7 een_* sounds show under the Een group, none says "coming soon" (live check 2026-12-20)', () => {
    const een = SOUNDS.filter((s) => s.file.startsWith('een_'))
    expect(een.length).toBe(7)
    // each shows in Needs review while flagged, else under Een
    const groups = groupByGame()
    for (const s of een) expect(groups.find((g) => g.game === homeGroup(s))!.sounds, s.id).toContain(s)
    // een_deal2: an approved second take, not played (owner 2026-12-20: one take kept)
    for (const s of een) expect([REVIEW_GROUP, 'Een', ...(s.file === 'een_deal2' ? [UNUSED_GROUP] : [])], s.id).toContain(homeGroup(s))
    for (const s of SOUNDS) expect(s.usedFor).not.toMatch(/coming soon/i)
  })

  it('CC BY sounds are only ever ones marked "To be replaced"', () => {
    for (const s of SOUNDS.filter((x) => /\bCC BY\b/.test(x.source))) expect(s.replace).toBeTruthy()
  })

  // owner 2026-12-20: every flagged sound reviewed; one take kept where several were OKed. Still waiting: the Een call
  // (now a Dutch "één", 7a98f1dd) and Fang's loon (added after the pass), Fang's repair, sabotage and new feeding clips (12-25), and Nexin Nebula's first set (12-25). An OK removes the id here.
  it('pinned: the sounds waiting for review', () => {
    expect(flaggedSounds().map((s) => s.id).sort()).toEqual(['arcade.een_call', 'arcade.ff_anvil', 'arcade.ff_bar_break', 'arcade.ff_brazier_fall', 'arcade.ff_feed', 'arcade.ff_loon', 'arcade.ff_repair', 'arcade.ff_repair_stone',
      ...['fall1', 'fall2', 'fall3', 'pad1', 'pad2', 'pad3', 'slap1', 'slap2', 'slap3', 'trot1', 'trot2', 'trot3'].map((f) => `arcade.nb_${f}`), // the steps of its creatures
      ...['arm_break', 'big_down', 'blast_charged', 'blast_missile', 'blast_plasma', 'blast_remote', 'blast_shock', 'blast_siege', 'buy', 'cannon', 'capture', 'charge', 'charged', 'dock', 'engine', 'focus', 'gold', 'gun', 'hit1', 'hit2', 'laser', 'launch', 'missile', 'needle1', 'needle2', 'orb_down', 'plasma', 'rail', 'rail_charge', 'remote', 'ship_down', 'shock', 'shot1', 'shot2', 'shot3', 'siege', 'start', 'weld'].map((f) => `arcade.neb_${f}`),
      ...['ballair', 'ballearth1', 'ballearth2', 'ballsteel1', 'ballsteel2', 'battle1', 'battle2', 'blade1', 'blade2', 'boom1', 'boom2', 'boomfar1', 'boomfar2', 'bounce1', 'bounce2', 'burner1', 'burner2', 'burner3', 'burst1', 'burst2', 'buy', 'cannon1', 'cannon2', 'cansteel1', 'cansteel2', 'cardrive', 'cargun1', 'cargun2', 'caridle', 'carstart1', 'carwreck1', 'charge1', 'cough1', 'cough2', 'cough3', 'cough4', 'count', 'crash1', 'cut1', 'cut2', 'die1', 'die2', 'die3', 'dirt1', 'dirt2', 'dirt3', 'dirt4', 'dirtfall1', 'dirtfall2', 'empty1', 'empty2', 'flung1', 'flung2', 'fuse1', 'hatch1', 'heal1', 'heavydirt1', 'heavydirt2', 'heavydirt3', 'heavyrundirt1', 'heavyrundirt2', 'heavyrundirt3', 'heavyrunsteel1', 'heavyrunsteel2', 'heavyrunsteel3', 'heavysteel1', 'heavysteel2', 'heavysteel3', 'hit1', 'hit2', 'hmg1', 'hmg2', 'knock1', 'knock2', 'launch1', 'launch2', 'lock1', 'lock2', 'lock3', 'metalfall1', 'metalfall2', 'pistol1', 'pistol2', 'plasma1', 'plasma2', 'plate1', 'plate2', 'plate3', 'pulse1', 'pulse2', 'recharge', 'recharge_full', 'recharge_long', 'reload', 'reload_long', 'reload_short', 'rundirt1', 'rundirt2', 'rundirt3', 'rundirt4', 'runsteel1', 'runsteel2', 'runsteel3', 'runsteel4', 'shot1', 'shot2', 'shot3', 'shotgun1', 'shotgun2', 'sizzle1', 'sizzle2', 'sizzle3', 'skid1', 'smg1', 'smg2', 'smoke1', 'smoke2', 'softdirt1', 'softdirt2', 'softdirt3', 'softrundirt1', 'softrundirt2', 'softrundirt3', 'softrunsteel1', 'softrunsteel2', 'softrunsteel3', 'softsteel1', 'softsteel2', 'softsteel3', 'splash1', 'splash2', 'stab1', 'stab2', 'steel1', 'steel2', 'steel3', 'steel4', 'takeammo1', 'takefrag1', 'takepulse1', 'takesmoke1', 'throw1', 'torch1', 'torch2', 'torch3', 'turn1', 'turn2', 'turret1', 'turret2', 'unveil1', 'veil1', 'weld1', 'weld2', 'work1', 'work2', 'work3', 'wreck1', 'wreck2'].map((f) => `arcade.ns_${f}`), // Nexin Siege (2027-01-02)
      ...['emp', 'emp_hit', 'gas', 'power', 'well'].map((f) => `arcade.sk2_${f}`)]) // Skimmer's power-ups (2026-12-29)
    for (const s of flaggedSounds()) for (const b of s.review!) expect(b.trim()).not.toBe('')
  })

  it('a flag shows in flaggedSounds and is gone once review is removed', () => {
    const s = mk('arcade.a', ['Chonk Sticks'], { review: ['new sound'] })
    expect(flaggedSounds([s])).toEqual([s])
    const { review: _r, ...ok } = s
    expect(flaggedSounds([ok])).toEqual([])
  })
})

describe('groupByGame', () => {
  const a = mk('arcade.zap', ['Chonk Sticks', 'Bounty Hunters'])
  const b = mk('arcade.anvil', ['Chonk Sticks'])
  const c = mk('arcade.thud', ['Chonk Sticks'], { replace: 'owner wants it gone' })
  const d = mk('arcade.yell', ['Chonk Sticks'], { review: ['new'] })
  const e = mk('arcade.kiss', [])
  const groups = groupByGame([a, b, c, d, e], ['Bounty Hunters', 'Checkers', 'Chonk Sticks'])

  it('Needs review first (owner 2026-12-20), then one group per game in order, a sound in every game it is used in, empty games kept', () => {
    expect(groups.map((g) => g.game)).toEqual([REVIEW_GROUP, 'Bounty Hunters', 'Checkers', 'Chonk Sticks', UNUSED_GROUP])
    expect(groups[1].sounds).toEqual([a])
    expect(groups[2].sounds).toEqual([])
  })

  it('a flagged sound is only in Needs review, not under its games', () => {
    expect(groups[0].sounds).toEqual([d])
    for (const g of groups.slice(1)) expect(g.sounds).not.toContain(d)
    expect(homeGroup(d)).toBe(REVIEW_GROUP)
    expect(homeGroup(a)).toBe('Chonk Sticks') // its first game
  })

  it('in a game: to be replaced first, then by name', () => {
    expect(groups[3].sounds.map((s) => s.file)).toEqual(['thud', 'anvil', 'zap'])
  })

  it('sounds no game plays get their own group, and no group without them', () => {
    expect(groups[4].sounds).toEqual([e])
    expect(groupByGame([a], ['Bounty Hunters']).map((g) => g.game)).toEqual(['Bounty Hunters'])
  })

  it('the real catalogue: every file appears in at least one group', () => {
    const seen = new Set(groupByGame().flatMap((g) => g.sounds.map((s) => s.id)))
    expect(seen.size).toBe(SOUNDS.length)
    expect(groupByGame().find((g) => g.game === 'Checkers')!.sounds).toEqual([])
  })
})

describe('soundUrl', () => {
  const s = (host: Sound['host']) => ({ host, file: 'boom1', hash: '0a1b2c3d' })
  it.each([['arcade', 5300], ['towerdefense', 5180], ['holdem', 5200]] as const)('%s: live game host and local dev port', (host, port) => {
    expect(soundUrl(s(host), live)).toBe(`https://${host}.loki-console.com/sfx/boom1.mp3?v=0a1b2c3d`)
    expect(soundUrl(s(host), local)).toBe(`http://localhost:${port}/sfx/boom1.mp3?v=0a1b2c3d`)
  })

  it('every catalogue URL points at one of the three game hosts with its hash', () => {
    const hosts = new Set(Object.values(SOUND_HOSTS).map((h) => `${h.sub}.loki-console.com`))
    for (const x of SOUNDS) {
      const u = new URL(soundUrl(x, live))
      expect(hosts.has(u.host)).toBe(true)
      expect(u.searchParams.get('v')).toBe(x.hash)
    }
  })

  it('an unknown host in the data still only maps to a fixed host (X2)', () => {
    expect(new URL(soundUrl({ host: 'evil.com' as Sound['host'], file: 'a', hash: '1' }, live)).host).toBe('arcade.loki-console.com')
  })
})

describe('soundFromQuery and artRef', () => {
  it('opens a known id and ignores an unknown one (X1)', () => {
    expect(soundFromQuery('?sound=holdem.turn')!.id).toBe('holdem.turn')
    expect(soundFromQuery('?sound=nope.x')).toBeNull()
    expect(soundFromQuery('?sound=<script>')).toBeNull()
    expect(soundFromQuery('')).toBeNull()
  })

  it('art feedback on a sound: page sounds, item = the id in the server charset', () => {
    expect(artRef({ id: 'towerdefense.boom1' })).toEqual({ page: 'sounds', item: 'towerdefense.boom1', view: '' })
    for (const x of SOUNDS) expect(artItem(x.id)).toBe(x.id)
  })
})

describe('banned sounds in the catalogue source (owner 2026-12-19, e762df8a: e_gasp)', () => {
  it('sounds.json names no banned clip as an id, file or name', async () => {
    // @ts-ignore: no @types/node here; vitest runs in node
    const { readFileSync } = await import('node:fs')
    const raw = readFileSync(new URL('./sounds.json', import.meta.url), 'utf8') as string
    for (const banned of ['gong', 'zap1', 'e_gasp', 'thud1', 'thud2']) {
      expect(raw, banned).not.toMatch(new RegExp(`"(arcade|holdem|tower|matchmaker)\\.${banned}"`))
      expect(raw, banned).not.toMatch(new RegExp(`"(file|name)": "${banned}"`))
    }
    // 9826b80d: nor the thuds' recordings or their very files under another name
    expect(raw).not.toMatch(/BigSoundBank #2452\b|impact_punch_heavy_000|"hash": "(e8100d19|9e5e3498)"/)
  })
})

describe('the Een call (owner 7a98f1dd: "the sound must be een in dutch")', () => {
  it('is the CC0 Dutch recording, not the English "one", flagged for his ear', () => {
    const s = SOUNDS.find((x) => x.id === 'arcade.een_call')!
    expect(s.source).toMatch(/Nl-een-tweecombinatie.*CC0/)
    expect(s.source).not.toMatch(/Epidemic|Says One/)
    expect(s.review?.join(' ')).toMatch(/Dutch/)
  })
})

describe('rejected for good (owner 2026-12-20, 83119caa)', () => {
  it('the rifle headshot is gone from the Sounds page, not just marked rejected', () => {
    expect(SOUNDS.find((s) => s.id === 'arcade.headshot')).toBeUndefined()
    expect(SOUNDS.find((s) => s.id === 'arcade.chonk_headshot')?.source).toMatch(/^Owner's own recording/) // the announcer took its place
  })
})
