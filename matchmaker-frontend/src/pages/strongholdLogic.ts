// The Stronghold: the buildings our games use (owner: buildings on the matchmaker page), one at a time. Pure data,
// tested. The models are Tower Defense's own (src/stronghold/td is a copy of tower-defense-frontend's render code,
// checked by scripts/tests/test_shared_art.sh).

export type Building = {
  id: string
  name: string
  kind: 'tower' | 'castle'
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
]

/** Upgrade levels worth a look: each changes the build (twin weapons at 5, quad at 10). */
export const LEVELS = [1, 3, 5, 7, 10] as const

/** The castle's damage stages (castle.ts setStage), mildest first. */
export const STAGES: [number, string][] = [[0, 'Intact'], [1, 'Scratched'], [2, 'Damaged'], [3, 'Crumbling'], [4, 'Ruined']]
