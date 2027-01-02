import { describe, expect, it } from 'vitest'
import { CREDITS } from './creditsData'

const all = CREDITS.flatMap((s) => s.items)

describe('credits', () => {
  it('credits the Of Fire and Fang vampire\'s drag clips (F6)', () => {
    const c = all.find((x) => x.what.startsWith('Eric Rigged 001 (Of Fire and Fang'))!
    expect(c.what).toMatch(/Crouch Walking Backwards/); expect(c.what).toMatch(/drag hold/)
  })
  it('credits every Freesound recording of the Of Fire and Fang ff_* sounds (CC0, step 11 task 3)', () => {
    const ff = all.filter((c) => c.usedIn === 'Of Fire and Fang' && c.url.startsWith('https://freesound.org/'))
    expect(ff.length).toBe(42)
    for (const c of ff) { expect(c.license).toContain('CC0'); expect(c.what).toMatch(/ff_[a-z_]+/) }
    const clips = new Set(ff.flatMap((c) => c.what.match(/ff_[a-z_]+/g) ?? []))
    for (const n of ['ff_bell', 'ff_bow_loose', 'ff_hiss', 'ff_burn', 'ff_amb_night', 'ff_dusk', 'ff_torch', 'ff_wolf']) expect(clips).toContain(n)
  })
  it('credits every Een source: Cinzel, the oak table, the card art and both voices (docs/art/een.md step 2)', () => {
    const een = all.filter((c) => c.usedIn.includes('Een'))
    expect(een.some((c) => c.what.includes('Cinzel') && c.license.includes('Open Font'))).toBe(true)
    expect(een.some((c) => c.url === 'https://polyhaven.com/a/dark_wooden_planks' && c.license.startsWith('CC0'))).toBe(true)
    expect(een.some((c) => c.what.startsWith('Een cards'))).toBe(true)
    expect(een.some((c) => c.what.includes('Aha, Surprised') && c.license === 'Epidemic Sound (subscription)')).toBe(true)
    expect(een.some((c) => c.what.includes('een_call') && c.url.endsWith('File:Nl-een-tweecombinatie.ogg') && c.license.startsWith('CC0'))).toBe(true)
    expect(all.some((c) => c.what.includes('Says One'))).toBe(false) // the English "one" (owner 7a98f1dd)
  })
  it('credits every source of Nexin Siege\'s soldier and base (docs/art/nexin-siege.md, step 1)', () => {
    const s = all.filter((c) => c.usedIn.includes('Nexin Siege')).map((c) => c.what + ' ' + c.url).join('\n')
    for (const n of ['metal_plate_02', 'DiamondPlate008C', 'MetalWalkway012', 'PaintedMetal006', 'rocky_trail', 'mixamo.com']) expect(s).toContain(n)
  })
  it('every entry says what, who, where from, license and where it is used', () => {
    for (const c of all) {
      expect(c.what && c.by && c.license && c.usedIn).toBeTruthy()
      expect(c.url).toMatch(/^https:\/\//)
    }
  })
  it('credits the sources the art backlog relies on', () => {
    const by = all.map((c) => c.by + ' ' + c.url).join('\n')
    for (const s of ['mixamo.com', 'threejs-procedural-animals', 'ez-tree', 'polyhaven.com', 'ambientcg.com', 'Kenney'])
      expect(by).toContain(s)
  })
  it('credits every source of Bling My Grunt\'s ground dressing atlas (CC0, plan 2026-12-11 step 6)', () => {
    const b = all.filter((c) => c.usedIn.includes('Bling My Grunt')).map((c) => c.what + ' ' + c.by + ' ' + c.license).join('\n')
    for (const s of ['Namaqualand Stones 01', 'Rock Moss Set 02', 'Stone 01', 'Grass Medium 01', 'Weed Plant 02', 'Dandelion 01',
      'Celandine 01', 'Dry Branches Medium 01', 'Ground037', 'Ground048', 'ThatchedRoof001A', 'weathered_planks', 'CC0']) expect(b).toContain(s)
  })
  it('credits the Harpy\'s shriek sound (CC0 Freesound owl screech) and names it on the Harpy entry (art step 11)', () => {
    const snd = all.find((c) => c.url === 'https://freesound.org/people/Yacob_l/sounds/397690/')!
    expect(snd.by).toContain('Yacob_l'); expect(snd.license).toContain('CC0'); expect(snd.what).toMatch(/Harpy/)
    expect(snd.usedIn).toContain('Castle Squabble'); expect(snd.usedIn).toContain('Menagerie')
    expect(CREDITS.find((s) => s.title === 'Sounds')!.items).toContain(snd)
    const harpy = all.find((c) => c.url.includes('756739260dc04c4b89bc38f31683eb27'))!
    expect(harpy.note).toMatch(/Owl Screeches.*Yacob_l/)
  })
  it('credits the fae\'s source model, its author, CC-BY and what we changed (plan 15c)', () => {
    const f = all.find((c) => c.url.includes('leshy-foggy-faun-710f985f55f845b98c350bfd10a858cf'))!
    expect(f.by).toContain('viky.zhohova')
    expect(f.license).toContain('BY')
    expect(f.what).toMatch(/fae/); expect(f.what).toMatch(/Mixamo/); expect(f.what).toMatch(/LOD/)
    expect(f.usedIn).toContain('Menagerie')
  })
  it('credits the Vampire\'s human source model, its author, CC-BY and what we changed (17R redo)', () => {
    const v = all.find((c) => c.url.includes('eric-rigged-001-rigged-3d-business-man-a46bc9f67aaa415bb4f3241eef900e7f'))!
    expect(v.by).toContain('Renderpeople'); expect(v.license).toContain('BY 4.0')
    expect(v.what).toMatch(/Vampire/); expect(v.what).toMatch(/tie removed/); expect(v.what).toMatch(/Mixamo/); expect(v.what).toMatch(/LOD/)
    expect(v.usedIn).toContain('Menagerie')
  })
  it('credits the Albine wings on Of Fire and Fang\'s vampire at levels 7-8 (W3)', () => {
    const v = all.find((c) => c.url.includes('albine-vampire-96dc3c5227f746ab988e8fcbdb3f611b'))!
    expect(v.usedIn).toContain('Of Fire and Fang'); expect(v.what).toMatch(/Of Fire and Fang's vampire at levels 7-8/)
    const e = all.find((x) => x.what.startsWith('Eric Rigged 001 (Of Fire and Fang'))!
    expect(e.what).toMatch(/Albine wings grafted on at level 7/)
  })
  it('credits the Albine Vampire for the wings only (17R redo)', () => {
    const v = all.find((c) => c.url.includes('albine-vampire-96dc3c5227f746ab988e8fcbdb3f611b'))!
    expect(v.by).toContain('Pebegou'); expect(v.license).toContain('BY')
    expect(v.what).toMatch(/wings only/)
    expect(v.usedIn).toContain('Menagerie')
  })
  it('credits the Skeleton\'s source model, its author, CC-BY and what we changed (owner 2026-12-10)', () => {
    const s = all.find((c) => c.url.includes('9210377c7a514cf6b48a31b9d3991ff3'))!
    expect(s.by).toContain('danielmclogan'); expect(s.license).toContain('BY')
    expect(s.what).toMatch(/Skeleton/); expect(s.what).toMatch(/Mixamo/); expect(s.what).toMatch(/LOD/)
    expect(s.usedIn).toContain('Menagerie')
  })
  it('credits the Blunderbuss\'s source model, its author, CC-BY and what we changed (plan 18c)', () => {
    const g = all.find((c) => c.url.includes('low-poly-blunderbuss-34418471b8f541749a64bb12592226a8'))!
    expect(g.by).toContain('Luka92'); expect(g.license).toContain('BY')
    expect(g.what).toMatch(/Blunderbuss/); expect(g.what).toMatch(/anchors/); expect(g.what).toMatch(/LOD/)
    expect(g.usedIn).toContain('Menagerie'); expect(g.usedIn).toContain('Effects')
  })
  it('credits the Gunner (Arissa) and the Blunderbuss in Capture the Flag, where every player is the Gunner (art redo step 2)', () => {
    const a = all.find((c) => c.what.startsWith('Arissa (our Gunner'))!
    expect(a.usedIn).toContain('Menagerie'); expect(a.usedIn).toContain('Capture the Flag')
    expect(a.what).toMatch(/team colour/)
    expect(a.what).toMatch(/walk forward\/backward\/left\/right, run backward, strafe left\/right/) // directional legs + forward walk swap (Flintlock AD5)
    const g = all.find((c) => c.url.includes('low-poly-blunderbuss-34418471b8f541749a64bb12592226a8'))!
    expect(g.usedIn).toContain('Capture the Flag')
  })
  it('credits the Mummy\'s linen source, its authors, CC0 and what we changed (plan 2026-12-10 step 5)', () => {
    const m = all.find((c) => c.url === 'https://polyhaven.com/a/rough_linen')!
    expect(m.by).toContain('Poly Haven'); expect(m.license).toContain('CC0')
    expect(m.what).toMatch(/Mummy/); expect(m.what).toMatch(/Mixamo/); expect(m.what).toMatch(/LOD/)
    expect(m.usedIn).toContain('Menagerie')
  })
  it('credits the Werewolf\'s source and its denim, authors, licenses and what we changed (plan 2026-12-10 step 3)', () => {
    const w = all.find((c) => c.url === 'https://sketchfab.com/3d-models/howling-dcfbf9904cd64ea598d5600e7451a6d1')!
    expect(w.by).toContain('danieledefilippis'); expect(w.license).toContain('BY')
    expect(w.what).toMatch(/Werewolf/); expect(w.what).toMatch(/Mixamo/); expect(w.what).toMatch(/LOD/)
    expect(w.what).toMatch(/fur cards added/)   // art review round 1: cards were added, not only thinned
    const d = all.find((c) => c.url === 'https://polyhaven.com/a/denim_fabric')!
    expect(d.by).toContain('Rob Tuytel'); expect(d.license).toContain('CC0'); expect(d.what).toMatch(/Werewolf/)
    for (const c of [w, d]) expect(c.usedIn).toContain('Menagerie')
    // pulled 2026-12-11 (owner): the files still ship in the art image, so the credits stay, marked parked
    for (const c of [w, d]) { expect(c.what).toMatch(/\(parked, not shown\)/); expect(c.usedIn).toMatch(/\(parked, not shown\)/) }
  })
  it('credits the Of Fire and Fang soldier\'s new look: Adam in Castle Guard 01\'s refitted clothes (F2a)', () => {
    const c = all.find((x) => x.what.startsWith('Adam and Castle Guard 01'))!
    expect(c.by).toBe('Adobe Mixamo'); expect(c.url).toBe('https://www.mixamo.com'); expect(c.usedIn).toContain('Menagerie')
    expect(c.what).toMatch(/gambeson/); expect(c.what).toMatch(/kettle helmet/); expect(c.what).toMatch(/LOD/)
    // F2b: four weapons on one soldier, no old spear
    expect(c.what).toMatch(/sword, scabbard, axe and pike/); expect(c.what).not.toMatch(/spear/)
  })
  it('credits the Of Fire and Fang villager man\'s new look on the same Adam body (F9)', () => {
    const c = all.find((x) => x.what.includes('villager man, new look'))!
    expect(c.by).toBe('Adobe Mixamo'); expect(c.usedIn).toContain('Menagerie')
    expect(c.what).toMatch(/bald/); expect(c.what).toMatch(/white beard/); expect(c.what).toMatch(/ankle boots/); expect(c.what).toMatch(/LOD/)
    // F11: the body moved onto fang-worker in the game with his full keyed work set; shipped privately inside the games
    expect(c.usedIn).toContain('Of Fire and Fang'); expect(c.what).toMatch(/working boots/); expect(c.what).toMatch(/full work set .*F11/); expect(c.note).toMatch(/never published/)
  })
  it('credits the villager man\'s CC0 Rough Linen cloth (F9 look fix round 1)', () => {
    const t = all.find((c) => c.url === 'https://polyhaven.com/a/rough_linen' && c.what.includes('villager man'))!
    expect(t.by).toContain('Poly Haven'); expect(t.license).toContain('CC0'); expect(t.what).toMatch(/villager man/); expect(t.what).toMatch(/tunic/)
  })
  it('credits the Scarecrow\'s CC0 textures, authors and what we changed (plan 2026-12-10 step 9)', () => {
    const h = all.find((c) => c.url === 'https://polyhaven.com/a/hessian_230')!
    expect(h.by).toContain('Poly Haven'); expect(h.license).toContain('CC0')
    expect(h.what).toMatch(/Scarecrow/); expect(h.what).toMatch(/Peasant Man/); expect(h.what).toMatch(/Mixamo/); expect(h.what).toMatch(/LOD/)
    const r = all.find((c) => c.url === 'https://polyhaven.com/a/reed_roof_04')!
    const b = all.find((c) => c.url === 'https://polyhaven.com/a/bark_willow_02')!
    expect(r.by).toContain('Rob Tuytel'); expect(b.by).toContain('Charlotte Baglioni')
    for (const c of [h, r, b]) { expect(c.license).toContain('CC0'); expect(c.what).toMatch(/Scarecrow/); expect(c.usedIn).toContain('Menagerie') }
  })
  it('credits the Wraith\'s robe (CC-BY), its Mixamo skull and hands and its linen weave (plan 2026-12-10 step 11)', () => {
    const r = all.find((c) => c.url === 'https://sketchfab.com/3d-models/cloaked-figure-f4e2c262ed4e456484f232d6afa99629')!
    expect(r.by).toMatch(/mysterypancake/); expect(r.license).toBe('CC BY 4.0'); expect(r.what).toMatch(/Wraith/); expect(r.what).toMatch(/LOD/)
    const s = all.find((c) => c.what.startsWith('Skeletonzombie'))!
    expect(s.by).toBe('Adobe Mixamo'); expect(s.what).toMatch(/legs removed/)
    expect(all.find((c) => c.url === 'https://polyhaven.com/a/rough_linen')!.what).toMatch(/Wraith/)
  })
  it('credits the Flesh golem\'s Mixamo source and what we changed (plan 2026-12-10 step 7)', () => {
    const g = all.find((c) => c.what.includes('Flesh golem'))!
    expect(g.by).toContain('Mixamo'); expect(g.license).toMatch(/Mixamo/)
    expect(g.what).toMatch(/Brute/); expect(g.what).toMatch(/patchwork/); expect(g.what).toMatch(/LOD/)
    expect(g.usedIn).toContain('Menagerie')
  })
  it('credits the Ice golem\'s CC-BY source, its CC0 ice and snow, and what we changed (plan 2026-12-08 step 14)', () => {
    const g = all.find((c) => c.url === 'https://sketchfab.com/3d-models/rune-golem-free-023b0543be71480784ba7a90e82baed0')!
    expect(g.by).toContain('Red_Ilya'); expect(g.license).toBe('CC BY 4.0')
    expect(g.what).toMatch(/Ice golem/); expect(g.what).toMatch(/ice/); expect(g.what).toMatch(/Mixamo/); expect(g.what).toMatch(/LOD/)
    for (const id of ['Ice002', 'Snow005']) {
      const c = all.find((x) => x.url === `https://ambientcg.com/view?id=${id}`)!
      expect(c.license).toContain('CC0'); expect(c.usedIn).toContain('Menagerie'); expect(c.what).toMatch(/Ice golem/)
    }
  })
  it('credits every source of the Capture the Flag weapon and gadget pictures (2026-12-28 step 5)', () => {
    const all = CREDITS.flatMap((s) => s.items).filter((c) => /Capture the Flag\'s weapon|Capture the Flag.*picture/.test(c.what) && c.usedIn.includes('Capture the Flag'))
    const want: Record<string, string[]> = { 'low-poly-blunderbuss': ['Luka92'], wine_barrel_01: ['James Ray Cock'], ceramic_pot: ['Aron Lyczek'], weathered_planks: ['Dario Barresi', 'Dimitrios Savva'],
      rusty_metal_02: ['Rob Tuytel'], brown_leather: ['Rob Tuytel'], rough_linen: ['colormass', 'Rico Cilliers'] }
    for (const [id, by] of Object.entries(want)) {
      const c = all.find((x) => x.url.includes(id))!
      expect(c, id).toBeDefined()
      for (const n of by) expect(c.by).toContain(n)
      expect(c.license).toContain(id === 'low-poly-blunderbuss' ? 'BY' : 'CC0')
    }
  })
  it('credits the Capture the Flag arena textures with their Poly Haven authors (level art plan step 2)', () => {
    const want: Record<string, string[]> = {
      cobblestone_floor_08: ['Rob Tuytel'], stone_brick_wall_001: ['Dimitrios Savva', 'Rico Cilliers'],
      forest_ground_04: ['Rob Tuytel', 'Rico Cilliers'], rocks_ground_01: ['Rob Tuytel'],
      quarry_wall: ['Dimitrios Savva'], rock_ground: ['Rob Tuytel'],
      // the props and marks (art redo steps 5-6)
      barrel_03: ['Serhii Khromov'], stone_fire_pit: ['Sebastian Platen'], ceramic_pot: ['Aron Lyczek'],
      weathered_planks: ['Dario Barresi', 'Dimitrios Savva'], burned_ground_01: ['Rob Tuytel'], asphalt_02: ['Rob Tuytel'],
      poly_wool_herringbone: ['colormass', 'Rico Cilliers'], // the flag-room wool (step 6 fix 1)
    }
    for (const [id, authors] of Object.entries(want)) {
      const c = all.find((x) => x.url === `https://polyhaven.com/a/${id}`)!
      expect(c, id).toBeTruthy()
      for (const a of authors) expect(c.by).toContain(a)
      expect(c.license).toContain('CC0'); expect(c.usedIn).toContain('Capture the Flag')
    }
  })
  it('attribution licenses name their author', () => {
    for (const c of all.filter((x) => x.license.includes('BY'))) expect(c.by.length).toBeGreaterThan(3)
  })
  it('credits the game listing pictures\' HDRI (plan 11, L7)', () => {
    const h = all.find((c) => c.what.startsWith('Studio Small 09'))!
    expect(h.by).toContain('Sergej Majboroda'); expect(h.license).toContain('CC0'); expect(h.usedIn).toMatch(/listing/)
  })
  it('credits the batch C listing sources: the skate in the Ice Shenanigans picture (CC BY) and the checkers woods (CC0) (icon plan step 3, L7)', () => {
    expect(all.find((x) => x.what.startsWith('Ice Shenanigans launcher picture (temporary'))).toBeUndefined() // danger-skates no longer ships
    const sk = all.find((x) => x.what.startsWith('Ice Skates'))!
    expect(sk.by).toContain('IsaacTheMaverick'); expect(sk.license).toContain('BY'); expect(sk.url).toContain('623771273fd44848bd3e4e55dc358190'); expect(sk.usedIn).toMatch(/listing/)
    const w = all.find((x) => x.what.startsWith('Ash Veneer'))!
    expect(w.what).toContain('Black Walnut Veneer 02'); expect(w.by).toContain('Jenelle van Heerden'); expect(w.license).toContain('CC0')
  })
  it('credits the listing caption font (Cinzel, OFL; plan 11 step 4, L7)', () => {
    const c = all.find((x) => x.what.startsWith('Cinzel'))!
    expect(c.by).toContain('Natanael Gama'); expect(c.license).toContain('Open Font License'); expect(c.usedIn).toMatch(/listing/)
  })
})
