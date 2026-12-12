import { describe, expect, it } from 'vitest'
import { ALL, WAGON, search } from './menagerieLogic'
import { BUILDING, BUILDINGS, GROUPS, LEVELS_REVIEW, SHOP_STALL, SQUABBLE, SQUABBLE_LEVELS, gameViewSize, startBuilding } from './strongholdLogic'
import { SHOP } from './strongholdBuilding'
import { RECIPES, SPAWNERS, TILE_UNITS, imageUnits, levelRecipe } from '../castle/castleBuildingsLogic'
import pageSrc from './Stronghold.tsx?raw'
import sceneSrc from './strongholdScene.ts?raw'
import actorSrc from './strongholdBuilding.ts?raw'
import menagerieSrc from './Menagerie.tsx?raw'
import menagerieSceneSrc from './menagerieScene.ts?raw'

describe('Castle Squabble buildings live in the Stronghold (owner 2026-12-11: "those are meant to be in stronghold")', () => {
  it('lists every Castle Squabble building: all spawners plus Arrow Tower, Healing Shrine and Bank, each a live recipe', () => {
    expect(new Set(SQUABBLE.map((b) => b.recipe))).toEqual(new Set([...SPAWNERS, 'tower', 'shrine', 'bank']))
    for (const b of SQUABBLE) {
      expect(RECIPES[b.recipe!], b.id).toBeTruthy()
      expect(b).toMatchObject({ kind: 'squabble', colors: true, usedIn: 'Castle Squabble' })
      expect(BUILDINGS).toContain(b)
    }
    expect(new Set(SQUABBLE.map((b) => b.name)).size).toBe(SQUABBLE.length)
    expect(GROUPS.map(([k]) => k)).toEqual(expect.arrayContaining(['squabble', 'shop', 'model', 'castle', 'tower']))
  })

  it('is gone from the Menagerie: no building entries, no building code', () => {
    expect(ALL.some((c) => c.species === 'building' || c.id.startsWith('building-'))).toBe(false)
    expect(search(ALL, 'castle squabble building')).toEqual([])
    expect(menagerieSrc).not.toMatch(/gameView|\.building\b/)
    expect(menagerieSceneSrc).not.toMatch(/BuildingActor/)
  })

  it('flags every Castle Squabble building for the owner\'s review of its levels (art step 4), the Bank keeps its note', () => {
    expect(BUILDINGS.filter((b) => b.review).map((b) => b.id).sort()).toEqual(SQUABBLE.map((b) => b.id).sort())
    for (const b of SQUABBLE) expect(b.review).toContain(LEVELS_REVIEW)
    expect(startBuilding('?pick=building-bank').review).toMatch(/\$/)
    expect(pageSrc).toMatch(/x\.review && <em className="mng-flag">Review<\/em>/)
  })

  it('shows a Castle Squabble building at any level 1-10, built from the game\'s levelRecipe', () => {
    expect([...SQUABBLE_LEVELS]).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(actorSrc).toMatch(/recipeGeometry\(kit, levelRecipe\(RECIPES\[kind\], level\)\)/)
    expect(sceneSrc).toMatch(/BuildingActor\.load\(new THREE\.Vector3\(\), b\.recipe!, this\.color, b\.kind === 'squabble' \? level : 1\)/)
    expect(pageSrc).toMatch(/SQUABBLE_LEVELS\.map\(\(l\) =>/)
    expect(pageSrc).toMatch(/onClick=\{\(\) => \{ setLevel\(l\); rebuild\(b, l\) \}\}/)
    // every level 2-10 changes the build
    for (let l = 2; l <= 10; l++) expect(JSON.stringify(levelRecipe(RECIPES.barracks, l))).not.toBe(JSON.stringify(levelRecipe(RECIPES.barracks, l - 1)))
  })

  it('opens on a building from ?pick=<id> (review links), else the first in the list', () => {
    expect(startBuilding('?pick=building-workshop').recipe).toBe('workshop')
    expect(startBuilding('?pick=building-shop')).toBe(SHOP_STALL)
    expect(startBuilding('')).toBe(BUILDINGS[0])
    expect(startBuilding('?pick=nope')).toBe(BUILDINGS[0])
  })

  it('built live at the game scale: a kit tile is 65 game units, a game unit the wagon\'s 0.0225 m', () => {
    expect(BUILDING.metres).toBeCloseTo(TILE_UNITS * WAGON.metres)
    expect(actorSrc).toMatch(/recipeGeometry\(kit, levelRecipe\(RECIPES\[kind\], level\)\)/) // from the game's RECIPES
    expect(actorSrc).toMatch(/buildingMaterial\(/) // the game's one stone material
    expect(actorSrc).toMatch(/new BakeRig\(/) // the game's own bake for the game-camera view
    expect(sceneSrc).toMatch(/BuildingActor\.load\(new THREE\.Vector3\(\), b\.recipe!, this\.color/)
    expect(sceneSrc).toMatch(/this\.built\?\.setColor\(css\)/) // the swatches recolour it
    expect(pageSrc).toMatch(/b\.colors && \(/)
  })

  it('the "game camera" view: the baked sprite at 1x (full-map camera) and 3x, on grass', () => {
    const v = gameViewSize(imageUnits())
    expect(v.one.size).toBeCloseTo(imageUnits() * BUILDING.pxPerUnit)
    expect(v.three.size).toBeCloseTo(3 * v.one.size)
    expect(v.w).toBeGreaterThan(v.one.size)
    expect(BUILDING.pxPerUnit).toBeCloseTo(0.7, 1) // the review sheets' 1.4 px/unit on a 2x screen
    expect(pageSrc).toMatch(/Game camera \(baked sprite, 1x\)/)
    expect(pageSrc).toMatch(/sceneRef\.current\?\.gameView\(\)/)
  })
})

describe('the shop building in the Stronghold (docs/art/shop-stall.md)', () => {
  it('lists the merchant stall once, with no player colours', () => {
    expect(BUILDINGS.filter((b) => b.kind === 'shop')).toEqual([SHOP_STALL])
    expect(SHOP_STALL).toMatchObject({ id: 'building-shop', recipe: SHOP.kind })
    expect(SHOP_STALL.colors).toBeFalsy() // the same stall for every side
    expect(RECIPES[SHOP.kind]).toBeUndefined() // built from the shared stall, not a castle recipe
  })
  it('is built from the shared stall at the units\' scale (a grunt is 80 units, 1.8 m) on Chonk\'s footprint', () => {
    expect(SHOP.metres).toBeCloseTo(WAGON.metres)
    expect([SHOP.w, SHOP.d]).toEqual([36, 60])
    expect(actorSrc).toMatch(/buildMerchantStall\(\{ w: SHOP\.w, d: SHOP\.d, lit: true \}\)/)
    expect(actorSrc).toMatch(/l\.distance \*= SHOP\.metres; l\.intensity \*= Math\.pow\(SHOP\.metres, l\.decay\)/) // lanterns don't blow out the scaled stall
  })
})
