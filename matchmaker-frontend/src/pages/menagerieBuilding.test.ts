import { describe, expect, it } from 'vitest'
import { ALL, BUILDING, BUILDINGS, FIRST, SHOP_BUILDINGS, WAGON, gameViewSize, search, startCreature } from './menagerieLogic'
import { SHOP } from './menagerieBuilding'
import { RECIPES, SPAWNERS, TILE_UNITS, imageUnits } from '../castle/castleBuildingsLogic'
import pageSrc from './Menagerie.tsx?raw'
import sceneSrc from './menagerieScene.ts?raw'
import actorSrc from './menagerieBuilding.ts?raw'

describe('Menagerie Buildings group (art brief 2026-12-10: the owner reviews new building art here)', () => {
  it('lists every Castle Squabble building: all spawners plus Arrow Tower, Healing Shrine and Bank, each a live recipe', () => {
    const kinds = BUILDINGS.map((b) => b.building)
    expect(new Set(kinds)).toEqual(new Set([...SPAWNERS, 'tower', 'shrine', 'bank']))
    for (const b of BUILDINGS) {
      expect(RECIPES[b.building!], b.id).toBeTruthy()
      expect(b).toMatchObject({ colors: true, species: 'building', role: 'Castle Squabble building' })
      expect(ALL).toContain(b)
    }
    expect(new Set(BUILDINGS.map((b) => b.name)).size).toBe(BUILDINGS.length)
  })

  it('flags the two new buildings for review, and the Troll Quarry as back', () => {
    const by = (k: string) => BUILDINGS.find((b) => b.building === k)!
    expect(by('archery').review).toMatch(/^New: /)
    expect(by('workshop').review).toMatch(/^New: /)
    expect(by('quarry').review).toBe("Back: the Troll's building")
    expect(BUILDINGS.filter((b) => b.review)).toHaveLength(3)
    expect(FIRST.review).toBeTruthy() // flagged items open first
    expect(startCreature('?pick=building-workshop').building).toBe('workshop')
    expect(search(ALL, 'archery range').map((c) => c.id)).toContain('building-archery')
    expect(search(ALL, 'castle squabble building')).toHaveLength(BUILDINGS.length)
  })

  it('built live at the game scale: a kit tile is 65 game units, a game unit the wagon\'s 0.0225 m', () => {
    expect(BUILDING.metres).toBeCloseTo(TILE_UNITS * WAGON.metres)
    expect(actorSrc).toMatch(/recipeGeometry\(kit, RECIPES\[kind\]\)/) // from the game's RECIPES
    expect(actorSrc).toMatch(/buildingMaterial\(/) // the game's one stone material
    expect(actorSrc).toMatch(/new BakeRig\(/) // the game's own bake for the game-camera view
    expect(sceneSrc).toMatch(/BuildingActor\.load\(start, c\.building, this\.color\)/)
    expect(sceneSrc).toMatch(/instanceof BuildingActor\) this\.animal\.setColor\(css\)/) // the swatches recolour it
  })

  it('the "game camera" view: the baked sprite at 1x (full-map camera) and 3x, on grass', () => {
    const v = gameViewSize(imageUnits())
    expect(v.one.size).toBeCloseTo(imageUnits() * BUILDING.pxPerUnit)
    expect(v.three.size).toBeCloseTo(3 * v.one.size)
    expect(v.w).toBeGreaterThan(v.one.size)
    expect(BUILDING.pxPerUnit).toBeCloseTo(0.7, 1) // the review sheets' 1.4 px/unit on a 2x screen
    expect(pageSrc).toMatch(/Game camera \(baked sprite, 1x\)/)
    expect(pageSrc).toMatch(/sceneRef\.current\?\.gameView\(\)/)
    expect(pageSrc).toMatch(/c\.building \? \[\] : buttons\(/) // a building has no moves
  })
})

describe('the shop building in the Menagerie (docs/art/shop-stall.md)', () => {
  it('lists the merchant stall once, flagged for review, with no player colours', () => {
    expect(SHOP_BUILDINGS).toHaveLength(1)
    const shop = SHOP_BUILDINGS[0]
    expect(shop).toMatchObject({ id: 'building-shop', species: 'building', building: SHOP.kind })
    expect(shop.colors).toBeFalsy() // the same stall for every side
    expect(shop.review).toMatch(/^New: /)
    expect(ALL).toContain(shop)
    expect(startCreature('?pick=building-shop').building).toBe('shop')
    expect(search(ALL, 'merchant stall').map((c) => c.id)).toContain('building-shop')
    expect(RECIPES[SHOP.kind]).toBeUndefined() // built from the shared stall, not a castle recipe
  })
  it('is built from the shared stall at the units\' scale (a grunt is 80 units, 1.8 m) on Chonk\'s footprint', () => {
    expect(SHOP.metres).toBeCloseTo(WAGON.metres)
    expect([SHOP.w, SHOP.d]).toEqual([36, 60])
    expect(actorSrc).toMatch(/buildMerchantStall\(\{ w: SHOP\.w, d: SHOP\.d, lit: true \}\)/)
    expect(actorSrc).toMatch(/l\.distance \*= SHOP\.metres; l\.intensity \*= Math\.pow\(SHOP\.metres, l\.decay\)/) // lanterns don't blow out the scaled stall
  })
})
