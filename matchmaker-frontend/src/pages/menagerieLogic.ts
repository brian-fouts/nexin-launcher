// The Menagerie: which creatures it shows and which buttons each one gets. Pure data, no three.js (tested).

export type Creature = {
  id: string
  /** Species id in procedural-animals. */
  species: string
  name: string
  /** Where it appears in our games, if anywhere. */
  role?: string
  variant?: string
  seed: number
}

/** The monsters of Tower Defense (tower-defense-frontend/src/render/realMonsters.ts uses the same animals). */
export const MONSTERS: Creature[] = [
  { id: 'grunt', species: 'boar', name: 'Wild boar', role: 'Tower Defense: Grunt', variant: 'adult', seed: 2 },
  { id: 'runner', species: 'wolf', name: 'Black wolf', role: 'Tower Defense: Runner', variant: 'black', seed: 3 },
  { id: 'swarm', species: 'rat', name: 'Brown rat', role: 'Tower Defense: Swarmling', variant: 'wild', seed: 1 },
  { id: 'brute', species: 'bear', name: 'Grizzly bear', role: 'Tower Defense: Brute', variant: 'grizzly', seed: 4 },
]

/** Every other land creature the package can build (swimmers need water, so they're not here). */
export const CREATURES: Creature[] = [
  ['spider', 'Tarantula', 'tarantula'], ['snake', 'Rattlesnake', 'rattlesnake'], ['wolf', 'Grey wolf', 'grey'],
  ['bear', 'Black bear', 'black'], ['lion', 'Lion', 'tawny'], ['cheetah', 'Cheetah', undefined], ['fox', 'Red fox', 'red'],
  ['dog', 'Dog', 'shepherd'], ['cat', 'Cat', 'mackerel'], ['rat', 'Hooded rat', 'hooded'], ['rabbit', 'Rabbit', 'wild'],
  ['horse', 'Horse', 'bay'], ['deer', 'White-tailed deer', 'summer'], ['cow', 'Cow', 'highland'], ['pig', 'Pig', 'largewhite'],
  ['sheep', 'Sheep', 'suffolk'], ['goat', 'Goat', 'alpine'], ['frog', 'Bullfrog', 'bullfrog'], ['chicken', 'Chicken', 'red'],
  ['crow', 'Crow', 'carrion'], ['eagle', 'Eagle', 'bald'],
].map(([species, name, variant]) => ({ id: `${species}-${variant ?? 'x'}`, species: species!, name: name!, variant, seed: 1 }))

export const DETAIL = [['high', 'High'], ['medium', 'Medium'], ['low', 'Low']] as const
export type Detail = (typeof DETAIL)[number][0]

/** Starting detail: ?detail=low in the address, else high. */
export function startDetail(search: string): Detail {
  const d = new URLSearchParams(search).get('detail')
  return DETAIL.some(([k]) => k === d) ? (d as Detail) : 'high'
}

/** One list, no categories (owner), A to Z. */
export const ALL: Creature[] = [...MONSTERS, ...CREATURES].sort((a, b) => a.name.localeCompare(b.name))

/** Shown first when the page opens. */
export const FIRST: Creature = MONSTERS[0]

const LABELS: Record<string, string> = { death: 'Die', standup: 'Stand up (hind legs)', playbow: 'Play bow', slowblink: 'Slow blink' }

export function label(verb: string): string {
  return LABELS[verb] ?? verb.charAt(0).toUpperCase() + verb.slice(1)
}

/** Perching needs something to perch on, which the demo ground doesn't have. */
const SKIP = new Set(['perch'])

export type Button = { kind: 'gait' | 'action' | 'still'; verb: string; label: string }

/** The buttons for one animal: its gaits (walk first), standing still, then every action, Die last. */
export function buttons(gaits: string[], actions: string[]): Button[] {
  const g = [...gaits].sort((a, b) => (a === 'walk' ? -1 : b === 'walk' ? 1 : 0))
  const out: Button[] = g.map((v) => ({ kind: 'gait' as const, verb: v, label: label(v) }))
  out.push({ kind: 'still', verb: 'still', label: 'Stand still' })
  const acts = actions.filter((a) => !SKIP.has(a) && a !== 'idle')
  acts.sort((a, b) => (a === 'death' ? 1 : b === 'death' ? -1 : 0))
  for (const a of acts) out.push({ kind: 'action', verb: a, label: label(a) })
  return out
}

/** The gait the page starts in: walk if the animal has one, else its slowest. */
export function defaultGait(gaits: string[]): string {
  return gaits.includes('walk') ? 'walk' : gaits[0]
}
