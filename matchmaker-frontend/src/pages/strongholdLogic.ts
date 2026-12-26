// The Stronghold: the buildings our games use (owner: buildings on the matchmaker page), one at a time. Pure data,
// tested. The models are Tower Defense's own (src/stronghold/td is a copy of tower-defense-frontend's render code,
// checked by scripts/tests/test_shared_art.sh).
import { fromAddress } from './shareLink'
import { artItem, artView, type ArtRef } from '../feedback/artRef'
import type { YardScene } from './fangYard'

export type Building = {
  id: string
  name: string
  kind: 'tower' | 'castle' | 'model' | 'squabble' | 'shop' | 'fang'
  /** an Of Fire and Fang piece: the building kind (fangBuildings.ts), the mixed wall run or the berry bushes */
  yard?: YardScene
  /** a 'squabble' building or the 'shop': its Castle Squabble RECIPES kind (src/castle/castleBuildingsLogic.ts) or
   *  'shop', built live by strongholdBuilding.ts */
  recipe?: string
  /** it carries its owner's colour in the game: the page offers the player colours */
  colors?: boolean
  /** a 'model': its private-art file, /art/buildings/<model>.glb (realistic Sketchfab buildings, CC-BY: credits page) */
  model?: string
  /** Tower Defense tower type (models.ts buildTower) and its colour (tower-defense-backend game.json). */
  type?: string
  color?: string
  blurb: string
  usedIn: string
  /** waiting for the owner's review: what to look at (a Review flag in the list, the note under the caption) */
  review?: string[]
}

const TOWERS: [string, string, string, string][] = [
  ['machine_gun', 'Machine gun', '#8a9bb0', 'Fast bullets at one target; twin and quad guns at levels 5 and 10.'],
  ['laser', 'Laser', '#3fd8ff', 'A particle-accelerator beam that pierces enemies at higher levels.'],
  ['flamethrower', 'Flamethrower', '#ff6a2a', 'A jet of fire; lights oil slicks.'],
  ['cannon', 'Cannon', '#4a4f57', 'Heavy shells that splash.'],
  ['ice', 'Ice', '#9fe6ff', 'Frost balls that slow, and shatter at level 10.'],
  ['rocket', 'Rocket launcher', '#e8e4dc', 'Aiming rockets that veer onto their targets.'],
  ['slime', 'Slime', '#74d13a', 'Snail slime that slows the road.'],
  ['plague', 'Plague', '#a24bd6', 'A rat barn that spreads disease.'],
  ['tesla', 'Tesla', '#c98a3c', 'Lightning that chains between enemies.'],
  ['marker', 'Marker', '#ff3b4e', 'A radar that marks enemies so others hit harder.'],
  ['oil', 'Oil rig', '#2b2622', 'Pumps oil onto the road; grows from a pumpjack to a refinery.'],
  ['beacon', 'Beacon', '#ffd25a', 'Boosts the towers around it.'],
  ['arrow', 'Arrow', '#8a6a44', 'A wooden ballista that looses heavy bolts; twin and four bows at levels 5 and 10. Ready for Tower Defense, not in it yet.'],
]

export const BUILDINGS: Building[] = [
  { id: 'castle', name: 'Castle', kind: 'castle', blurb: 'Stone walls, hexagon towers and a keep; it crumbles as lives drop and burns near the end.',
    usedIn: 'Tower Defense, Castle Squabble' },
  ...TOWERS.map(([type, name, color, blurb]) => ({ id: type, name: name + ' tower', kind: 'tower' as const, type, color, blurb,
    usedIn: type === 'arrow' ? 'nothing yet (drop-in for Tower Defense)' : 'Tower Defense' })),
  // owner: the Castle Kit towers "dont match the art style at all": realistic buildings for Bling My Grunt and Castle
  // Squabble, up for review here first (CC-BY, Sketchfab; see the credits page)
  ...([
    ['fortress', 'Fortress', 'A walled castle with a keep and four bastions (Medieval Castle by UgurYksk).', 'candidate: Bling Garage, Castle Squabble castles'],
    ['fortress-kit', 'Fortress kit', 'Stone towers, walls and a gate after Het Steen (Medieval Fortress Kit by ayarady).', 'candidate: Castle Squabble buildings'],
    ['wall-tower', 'Wall tower', 'A battlemented stone tower (Tower and Castle Walls by LucasPresoto).', 'candidate: arrow tower, Bling tower'],
    ['battlement', 'Battlement wall', 'A stretch of crenellated wall (Tower and Castle Walls by LucasPresoto).', 'candidate: Bling barricade'],
    ['gatehouse', 'Gatehouse', 'A wall with a wooden gate (Tower and Castle Walls by LucasPresoto).', 'candidate: Minotaur Pen'],
    ['mage-tower', 'Mage tower', 'Stone and timber tower with a slate cap (Medieval Tower by dfomenco).', 'candidate: Shaman Hut'],
    ['kit-house', 'Gable house', 'A stepped-gable stone house (from the Medieval Fortress Kit by ayarady).', 'Orc War Camp'],
    ['kit-hall', 'Arcade hall', 'A roofed hall on stone arches (from the Medieval Fortress Kit by ayarady).', 'Centaur Grove'],
    ['kit-spire', 'Spire tower', 'A slender tower with a tall spire (from the Medieval Fortress Kit by ayarady).', 'Shaman Hut'],
    ['kit-gable-tower', 'Gabled round tower', 'A round tower with a stepped gable (from the Medieval Fortress Kit by ayarady).', 'Troll Quarry'],
    ['kit-spire-tower', 'Spired gate tower', 'A tall gate tower with a spire (from the Medieval Fortress Kit by ayarady).', 'Dragon Roost'],
    ['kit-round-tower', 'Tall round tower', 'A tall round stone tower (from the Medieval Fortress Kit by ayarady).', 'Frost Aerie'],
    ['log-house-1', 'Log house 1', 'A log house (Asset medieval log building by kifir).', 'candidate: Orc War Camp'],
    ['log-house-2', 'Log house 2', 'A log house (Asset medieval log building by kifir).', 'candidate: Goblin Den'],
    ['log-house-3', 'Log house 3', 'A log house (Asset medieval log building by kifir).', 'candidate: Centaur Grove'],
    ['log-house-4', 'Log house 4', 'A long log hall (Asset medieval log building by kifir).', 'candidate: Troll Quarry'],
    ['log-house-5', 'Log house 5', 'A large log hall (Asset medieval log building by kifir).', 'candidate: Dragon Roost / Frost Aerie'],
    ['log-tower', 'Log tower', 'A timber watchtower (Asset medieval log building by kifir).', 'candidate: Bling tower'],
  ] as const).map(([id, name, blurb, usedIn]) => ({ id, name, kind: 'model' as const, model: id, blurb, usedIn })),
]

/** A Castle Squabble building's upgrade levels: every one adds a piece (docs/art/castle-levels.md). */
export const SQUABBLE_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const

/** Castle Squabble's buildings (owner 2026-12-11: buildings belong in the Stronghold, not the Menagerie): every
 *  spawner plus the Arrow Tower, Healing Shrine and Bank, each built live from the game's recipe in the player's colour. */
export const SQUABBLE: Building[] = ([
  ['barracks', 'Orc War Camp'], ['kennel', 'Goblin Den'], ['stable', 'Minotaur Pen'], ['range', 'Centaur Grove'],
  ['archery', 'Archery Range'], ['mage', 'Shaman Hut'], ['workshop', 'Siege Workshop'],
  ['roost', 'Dragon Roost'], ['aerie', 'Harpy Eyrie'], ['quarry', 'Troll Quarry'],
  ['tower', 'Arrow Tower'], ['shrine', 'Healing Shrine'],
  // owner 2026-12-11: "the bank building should look like a bank. at least put like a dollar sign on it or something"
  ['bank', 'Bank'],
] as [string, string][]).map(([recipe, name]) => ({
  id: `building-${recipe}`, name, kind: 'squabble' as const, recipe, colors: true,
  blurb: 'Built live from the game\'s recipe; pick a player colour, or see the baked sprite at the game camera.',
  usedIn: 'Castle Squabble',
}))

/** The shop building every game with a walk-up shop uses (docs/art/shop-stall.md): the shared merchant stall. */
export const SHOP_STALL: Building = {
  id: 'building-shop', name: 'Merchant Stall', kind: 'shop', recipe: 'shop',
  blurb: 'The shared merchant stall, lanterns lit; the same for every side.', usedIn: 'Chonk Sticks and every game with a walk-up shop',
}

/** Of Fire and Fang's village (art brief 5.3-5.4): code-built, shared with the game (src/pages/fangBuildings.ts). */
/** The repairs brief's notes (6), as short as it wants them. */
const DAMAGE = 'Damage now shows in two steps.'
const R = [DAMAGE, 'sized right next to a person', 'wood and stone versions', 'build stages, damage and rubble', 'looks right by day and night']
export const FANG_BUILDINGS: Building[] = ([
  ['wall', 'Wall', 'Pointed logs on a bark-stripped rail, or dry-laid stone with a squared coping; 4 m long, 2.8 m high.', R],
  ['gate', 'Gate', 'Two plank leaves on iron strap hinges, barred inside; they swing inward in a second. Press Open/Close.', ['A broken bar now looks clearly broken.', ...R, 'the gate swings open and shut']],
  ['watchtower', 'Watchtower', 'Four posts with cross braces, a ladder, a plank platform at 5.8 m and a shingled roof; the stone tier stands on a 3 m plinth.', R],
  ['storehouse', 'Storehouse', 'A log store with a shingled roof and a lean-to over the log pile, barrels and sacks. Wood only.', R],
  ['torch', 'Torch', 'A 2 m pitch-headed post; it burns at dusk and night (one of the four pooled lights).', R],
  ['brazier', 'Brazier', 'An iron bowl on a dry-stone stand, burning bright at night; lights a wider circle than a torch.', ['The brazier is torn down.', ...R]],
  ['bell', 'Alarm bell', 'A bronze bell in a 3 m timber frame; press Ring: it swings, the clapper lags, it settles.', [...R, 'the bell swings and settles']],
  ['forge', 'Forge', 'A stone hearth and chimney under half a roof, an anvil in the open yard, a rack with a bow, a sword, an axe and a pike. The fire is banked: it gives no light.', ['New building: the forge.']],
  ['run', 'Wall run', 'Wood and stone wall sections side by side with the gate, a watchtower and a torch, as a village grows.', ['Walls now join up at corners and steps.', 'wood and stone sections join neatly']],
  ['bush', 'Berry bush', 'Dark berries on a low shrub, full to picked (left to right); picking takes the berries one cluster at a time.', ['berries easy to see from the game camera', 'bush empties as berries are picked']],
  ['plan', 'Plan outlines', 'A planned town marked on the ground: walls, gates, watchtower, forge, bell, brazier, torch and a corner.', ['How planned buildings are marked on the ground.', 'The three town plans.']],
] as [YardScene, string, string, string[]][]).map(([yard, name, blurb, review]) => ({ id: `fang-${yard}`, name, kind: 'fang' as const, yard, blurb, usedIn: 'Of Fire and Fang', review }))

BUILDINGS.push(...SQUABBLE, SHOP_STALL, ...FANG_BUILDINGS)

/** The list's groups, in order, and their headings. */
export const GROUPS: [Building['kind'], string][] = [
  ['model', 'New buildings (for review)'], ['fang', 'Of Fire and Fang'], ['squabble', 'Castle Squabble'], ['shop', 'Shop'], ['castle', 'Castles'], ['tower', 'Towers'],
]

/** The building the page opens on: /stronghold/<name> or ?pick=<id> in the address (a shared link), else the first. */
export function startBuilding(search: string, pathname = ''): Building {
  return fromAddress(BUILDINGS, 'stronghold', pathname, search) ?? BUILDINGS[0]
}

/** Castle Squabble buildings at the game's scale (a kit tile is 65 game units, a game unit 0.0225 m: an orc grunt is
 *  80 units and 1.8 m) and the "game camera" view: the baked sprite on grass at the full-map camera (~0.7 CSS px a
 *  game unit, the review sheets' 1.4 on Retina) and 3x; grass drawn with one 2.5 m tile (the meadow's) every grassPx. */
export const BUILDING = { metres: 65 * (1.8 / 80), pxPerUnit: 0.7, grassPx: (2.5 / (1.8 / 80)) * 0.7 }

/** The game-camera panel (CSS px): the 1x and 3x sprites side by side; a sprite covers imageUnits() game units
 *  (2 x VIEW 2.4 x 65 = 312), drawn centred a little low (the building's foot is the image centre). */
export function gameViewSize(units = 2 * 2.4 * 65) {
  const one = units * BUILDING.pxPerUnit, three = 3 * one * 0.6 // the 3x view is cropped to the middle 60%
  const w = Math.round(one + three + 24), h = Math.round(Math.max(one, three) + 24)
  return { w, h, one: { x: one / 2 + 8, y: h / 2 + 12, size: one }, three: { x: one + 16 + three / 2, y: h / 2 + 12, size: 3 * one } }
}

/** Upgrade levels worth a look: each changes the build (twin weapons at 5, quad at 10). */
export const LEVELS = [1, 3, 5, 7, 10] as const

/** The castle's damage stages (castle.ts setStage), mildest first. */
export const STAGES: [number, string][] = [[0, 'Intact'], [1, 'Scratched'], [2, 'Damaged'], [3, 'Crumbling'], [4, 'Ruined']]

/** What the Stronghold shows, for art feedback (§12b): only the controls this building has, and only changed ones. */
export function artRef(s: {
  b: Pick<Building, 'id' | 'kind'>; level: number; stage: number; burning: boolean; firing: boolean; gameCam: boolean
  fang: { tier: string; state: string; sabotaged?: boolean; corners?: boolean; next?: boolean; time: string; gameCam: boolean }; fill: number; pictures?: boolean
}): ArtRef {
  const k = s.b.kind
  const pairs: Parameters<typeof artView>[0] = k === 'fang'
    ? [['tier', s.fang.tier, 'wood'], ['state', s.fang.state, 'built'], ['broken', !!s.fang.sabotaged, false], ['corners', !!s.fang.corners && s.b.id === 'fang-run', false], ['next', !!s.fang.next && s.b.id === 'fang-plan', false], ['pictures', !!s.pictures && s.b.id === 'fang-plan', false], ['light', s.fang.time, 'noon'], ['cam', s.fang.gameCam ? 'game' : null], ['fill', s.fill, -1]]
    : k === 'squabble' || k === 'shop' ? [['cam', s.gameCam ? 'game' : null], ['level', k === 'squabble' ? s.level : null, 1]]
      : k === 'tower' ? [['level', s.level, 1], ['fire', s.firing, false]]
        : k === 'model' ? [] : [['stage', s.stage, 0], ['fire', s.burning, false]]
  return { page: 'stronghold', item: artItem(s.b.id), view: artView(pairs) }
}
