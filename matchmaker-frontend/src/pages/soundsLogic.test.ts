import { describe, expect, it } from 'vitest'
import { artItem } from '../feedback/artRef'
import { artRef, flaggedSounds, GAMES, groupByGame, homeGroup, REVIEW_GROUP, SOUND_HOSTS, soundFromQuery, SOUNDS, soundUrl, UNUSED_GROUP, type Sound } from './soundsLogic'

const live = { protocol: 'https:', hostname: 'matchmaker.loki-console.com' }
const local = { protocol: 'http:', hostname: 'localhost' }
const mk = (id: string, games: string[], extra: Partial<Sound> = {}): Sound => {
  const [host, file] = id.split('.') as [Sound['host'], string]
  return { id, file, host, games, name: file, usedFor: 'x', source: 'CC0', hash: 'abcd1234', ...extra }
}

/** Pass B (docs/art/sounds-game-start.md, 2026-12-19): the deeper, fuller replacements, all waiting for the owner's review. */
const PASS_B = [
  'arcade.beam', 'arcade.bubbles', 'arcade.chips1', 'arcade.chips2', 'arcade.e_boing', 'arcade.e_cheer',
  'arcade.e_moneyrain', 'arcade.ff_stone', 'arcade.ff_wall_break', 'arcade.harpy_shriek', 'arcade.headshot',
  'arcade.ratchet', 'arcade.sk2_belt', 'arcade.sk2_kill', 'arcade.sk2_laser1', 'arcade.sk2_laser2',
  'arcade.sk2_laser3', 'arcade.sk2_obelisk', 'arcade.sk2_portal', 'arcade.sk2_return', 'arcade.sk2_taken',
  'arcade.sk2_toss', 'arcade.slime1', 'arcade.splash1', 'arcade.splash2', 'arcade.turn', 'arcade.wrench',
  'holdem.blinds_up', 'holdem.chat', 'holdem.check', 'holdem.chips1', 'holdem.chips2', 'holdem.chipsbig',
  'holdem.e_boing', 'holdem.e_cheer', 'holdem.e_clap', 'holdem.e_gg', 'holdem.e_kiss', 'holdem.e_moneyrain',
  'holdem.e_rimshot', 'holdem.flip', 'holdem.fold', 'holdem.shuffle', 'holdem.t_foghorn', 'holdem.turn',
  'towerdefense.beam', 'towerdefense.bubbles', 'towerdefense.cannon1', 'towerdefense.cannon2', 'towerdefense.glass',
  'towerdefense.ice1', 'towerdefense.ice2', 'towerdefense.ratchet', 'towerdefense.saucer', 'towerdefense.slime1',
  'towerdefense.slime2', 'towerdefense.splash1', 'towerdefense.splash2', 'towerdefense.tick', 'towerdefense.torch',
  'towerdefense.wrench',
]

describe('sound catalogue', () => {
  it('lists every host file from the inventory (arcade 119 incl. Fang ff_* (+ff_loon), Een een_* and Chonk chonk_* (+7 Chonk step 10), Tower Defense 42, Hold\'em 31; pass B removed 6 unplayed; e_gasp removed from arcade and Hold\'em, owner e762df8a)', () => {
    const count = (h: string) => SOUNDS.filter((s) => s.host === h).length
    expect([count('arcade'), count('towerdefense'), count('holdem')]).toEqual([119, 42, 31])
    expect(new Set(SOUNDS.map((s) => s.id)).size).toBe(SOUNDS.length)
    for (const s of SOUNDS) {
      expect(s.id).toBe(`${s.host}.${s.file}`)
      expect(s.hash).toMatch(/^[0-9a-f]{8}$/)
    }
  })

  it('knows every game, including Polar Pickup, Shroom World, Checkers and Of Fire and Fang', () => {
    for (const g of ['Bling My Grunt', 'Bounty Hunters', 'Capture the Flag', 'Castle Squabble', 'Checkers', 'Chonk Sticks',
      "Hold'em", 'Ice Shenanigans', 'Of Fire and Fang', 'Polar Pickup', 'Shroom World', 'Skimmer Skirmish', 'Tower Defense']) {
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

  it('the gong, zap1, the gasp, the clapper and the cork never come back (owner 2026-12-19, gasp 2026-12-20)', () => {
    for (const s of SOUNDS) for (const banned of ['gong', 'zap1', 'e_gasp', 'gasp', 'clapper', 'cork']) {
      expect(s.file).not.toBe(banned)
      expect(s.id.split('.')[1]).not.toBe(banned)
    }
  })

  it('Chonk has no bullseye any more, so no sound claims one (owner 2026-12-19)', () => {
    expect(SOUNDS.filter((s) => /bullseye/i.test(s.usedFor))).toEqual([])
    expect(SOUNDS.find((s) => s.id === 'arcade.e_cheer')?.games).not.toContain('Chonk Sticks')
  })

  it('every "To be replaced" has a reason; the planned set is marked', () => {
    const replaced = SOUNDS.filter((s) => 'replace' in s)
    for (const s of replaced) expect(s.replace!.trim()).not.toBe('')
    expect(replaced).toHaveLength(53) // pass B replaced the rest; + wrench x2, start_drum, headshot, e_moneyrain, ff_amb_day and every Hold'em sound (owner rejected 2026-12-20); minus Hold'em e_gasp (removed, owner e762df8a)
    const ids = new Set(replaced.map((s) => s.id))
    for (const id of ['arcade.thud1', 'arcade.thud2', 'towerdefense.thud1', 'towerdefense.thud2',
      'arcade.ice_die', 'arcade.e_trombone', 'holdem.e_trombone', 'holdem.t_kazoo']) expect(ids).toContain(id)
    // every tuned-note sk2_/ice_ clip is marked; the owner's Epidemic picks that replaced some of them are not
    for (const s of SOUNDS.filter((x) => /^(sk2|ice)_/.test(x.file) && !/Epidemic/.test(x.source))) expect(ids).toContain(s.id)
  })

  it('Een has shipped: its 7 een_* sounds show under the Een group, none says "coming soon" (live check 2026-12-20)', () => {
    const een = SOUNDS.filter((s) => s.file.startsWith('een_'))
    expect(een.length).toBe(7)
    // each shows in Needs review while flagged, else under Een
    const groups = groupByGame()
    for (const s of een) expect(groups.find((g) => g.game === homeGroup(s))!.sounds, s.id).toContain(s)
    for (const s of een) expect([REVIEW_GROUP, 'Een'], s.id).toContain(homeGroup(s))
    for (const s of SOUNDS) expect(s.usedFor).not.toMatch(/coming soon/i)
  })

  it('CC BY sounds are only ever ones marked "To be replaced"', () => {
    for (const s of SOUNDS.filter((x) => /\bCC BY\b/.test(x.source))) expect(s.replace).toBeTruthy()
  })

  // owner 2026-12-20: Bling, Bounty, Capture the Flag and Castle sounds OK; wrench and start_drum rejected
  const OKED_2026_12_20 = new Set(['anvil', 'beam', 'bubbles', 'chips1', 'chips2', 'e_cheer', 'flag', 'flag_return', 'heal',
    'powder_flare', 'ratchet', 'slime1', 'turret', 'harpy_shriek', 'magic', 'wrench', 'start_drum', 'e_moneyrain'].map((f) => `arcade.${f}`)
    .concat('towerdefense.wrench', 'holdem.e_moneyrain', 'holdem.e_rimshot'))
  it('pinned: the sounds waiting for review (Of Fire and Fang, the gong and zap1 replacements, the bell replacements, the deeper anvil); an OK removes the id here', () => {
    expect(flaggedSounds().map((s) => s.id).sort()).toEqual([...new Set(
      ['towerdefense.arc1', 'towerdefense.arc2', 'towerdefense.arc3', 'towerdefense.arc4', 'towerdefense.wardrum'].concat(('start_drum powder_flare flag magic teleport turret '
        + 'sk2_burst sk2_capture sk2_hit sk2_pen sk2_ric1 sk2_ric2 sk2_seeker sk2_seeker_hit ff_amb_day ff_amb_night ff_arrow_body ff_arrow_ground ff_arrow_wood ff_batter ff_bear ff_bell ff_boar ff_bow_loose '
        + 'ff_build ff_burn ff_chop ff_claw ff_dawn ff_deer ff_dusk ff_fall ff_feed ff_fire_catch ff_fire_loop ff_hiss '
        + 'ff_hit_body ff_hurt ff_stone ff_swing ff_torch ff_wall_break ff_water ff_wolf anvil flag_return heal '
        + 'een_shuffle een_deal1 een_deal2 een_play een_turn een_call een_catch '
        + 'chonk_throw chonk_hooked chonk_death chonk_bounce1 chonk_bounce2 chonk_bounce3 chonk_revive '
        + 'chonk_catch1 chonk_catch2 chonk_save chonk_snag chonk_snack chonk_buy chonk_bite').split(' ').map((f) => `arcade.${f}`))
        .concat(['holdem.blinds_up', 'towerdefense.anvil']).concat(PASS_B))].filter((id) => !OKED_2026_12_20.has(id) && !id.startsWith('holdem.') && !id.startsWith('arcade.ff_') && !id.startsWith('arcade.sk2_')).concat(['arcade.ff_loon']).sort()) // + the Fang loon (2026-12-20, waiting) // Of Fire and Fang and Skirmish OKed 2026-12-20 // Of Fire and Fang OKed 2026-12-20 // every Hold'em sound rejected 2026-12-20 // + the bell's replacements and the deeper anvil (2026-12-19), pass A and the owner's Epidemic picks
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
    for (const banned of ['gong', 'zap1', 'e_gasp']) {
      expect(raw, banned).not.toMatch(new RegExp(`"(arcade|holdem|tower|matchmaker)\\.${banned}"`))
      expect(raw, banned).not.toMatch(new RegExp(`"(file|name)": "${banned}"`))
    }
  })
})
