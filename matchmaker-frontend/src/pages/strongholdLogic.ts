// The Stronghold: the buildings our games use (owner: buildings on the matchmaker page), one at a time. Pure data,
// tested. The models are Tower Defense's own (src/stronghold/td is a copy of tower-defense-frontend's render code,
// checked by scripts/tests/test_shared_art.sh).

export type Building = {
  id: string
  name: string
  kind: 'tower' | 'castle' | 'model'
  /** a 'model': its private-art file, /art/buildings/<model>.glb (realistic Sketchfab buildings, CC-BY: credits page) */
  model?: string
  /** Tower Defense tower type (models.ts buildTower) and its colour (tower-defense-backend game.json). */
  type?: string
  color?: string
  blurb: string
  usedIn: string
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

/** Upgrade levels worth a look: each changes the build (twin weapons at 5, quad at 10). */
export const LEVELS = [1, 3, 5, 7, 10] as const

/** The castle's damage stages (castle.ts setStage), mildest first. */
export const STAGES: [number, string][] = [[0, 'Intact'], [1, 'Scratched'], [2, 'Damaged'], [3, 'Crumbling'], [4, 'Ruined']]
