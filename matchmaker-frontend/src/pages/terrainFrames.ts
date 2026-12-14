// Terrain entries drawn by a game's own client (2D canvas art), shown in a frame on the Terrain page: the arcade
// serves a preview page with the real drawing code, so what the owner reviews here is exactly what the game draws.
// Pure (tested).

export type Toggle = { key: string; label: string; on: boolean }
export type FrameEntry = {
  id: string; name: string; group: string; blurb: string
  /** The game's path and preview query on its host (arcade). */
  game: string; path: string; query: Record<string, string>
  toggles: Toggle[]
  /** Waiting for the owner's review: what to look at (the entry goes to the top and the page opens on it). */
  review?: string
}

export const FRAMES: FrameEntry[] = [
  {
    id: 'ctf-quarry', name: 'Capture the Flag: Quarry', group: 'Capture the Flag', game: 'arcade', path: '/capture-the-flag', query: { preview: 'arena', arena: 'quarry' },
    blurb: 'The Quarry as the game draws it, touring each level, every set of rock steps (two Gunners walking up and down them), mid-map and both flag rooms: gravel and broken-rock floor, rock blocks with broken tops, rock lips on the cliff edges, rubble on the block tops.',
    toggles: [
      { key: 'gunners', label: 'Red and Green Gunners', on: true },
      { key: 'watcher', label: 'Whole map (watcher camera)', on: false },
      { key: 'close', label: 'Close-up camera', on: false },
    ],
  },
  {
    id: 'ctf-old-fort', name: 'Capture the Flag: Old Fort', group: 'Capture the Flag', game: 'arcade', path: '/capture-the-flag', query: { preview: 'arena', arena: 'fort' },
    blurb: 'The Old Fort as the game draws it, touring each level, every stair (two Gunners walking up and down), mid-map and both flag rooms: cobblestone floors, stone castle walls, pillars, stairs and parapets.',
    toggles: [
      { key: 'gunners', label: 'Red and Green Gunners', on: true },
      { key: 'watcher', label: 'Whole map (watcher camera)', on: false },
      { key: 'close', label: 'Close-up camera', on: false },
    ],
  },
  {
    id: 'ctf-gunner-motion', name: 'Capture the Flag: Gunner motion', group: 'Capture the Flag', game: 'arcade', path: '/capture-the-flag', query: { preview: 'motion' },
    blurb: 'One Gunner as the game draws it, on a flat yard at the game camera: the buttons pick run, strafe right or left, backpedal, the 45 and 135 degree diagonals, turning through every angle, the volley gun cranking while walking or strafing, and die -> body on the ground -> respawn. The legs step the way she moves while she faces the aim; firing plays on the upper body only.',
    review: 'walk and shoot: legs stride the way she moves while aiming or firing (no slide, no moonwalk); bodies lie until respawn',
    toggles: [
      { key: 'fire', label: 'Firing while moving', on: true },
      { key: 'close', label: 'Close-up camera', on: false },
    ],
  },
  {
    id: 'chonk-bank', name: 'Chonk bank: rockless + fog', group: 'Chonk Sticks', game: 'arcade', path: '/chonk-sticks', query: { preview: 'bank' },
    blurb: 'Both banks without rocks, flat dressing only (dirt, trampled grass, drag marks, bones, pebbles), and the fog over the whole enemy bank, seen as the left bank.',
    toggles: [
      { key: 'fog', label: 'Fog', on: true },
      { key: 'ally', label: 'Allies on their bank', on: true },
      { key: 'hook', label: 'Hook in flight', on: true },
      { key: 'flare', label: 'Flare', on: true },
      { key: 'old', label: 'Today\'s map (before)', on: false },
    ],
  },
  {
    id: 'chonk-fountain', name: 'Chonk fountain', group: 'Chonk Sticks', game: 'arcade', path: '/chonk-sticks', query: { preview: 'fountain' },
    blurb: 'The stone fountain in the middle of the river: hooks bounce off it (sparks), grapples bite its rim, chonks walk round it in the water. Game camera; Close-up shows it at twice the size.',
    toggles: [
      { key: 'hook', label: 'Hook bouncing off it', on: true },
      { key: 'grapple', label: 'Grapple biting it', on: true },
      { key: 'wade', label: 'Chonks wading past', on: true },
      { key: 'zoom', label: 'Close-up (2x)', on: false },
      { key: 'debug', label: 'Collision circle', on: false },
    ],
  },
  {
    id: 'chonk-wading', name: 'Chonk wading', group: 'Chonk Sticks', game: 'arcade', path: '/chonk-sticks', query: { preview: 'wade' },
    blurb: 'The river as a shallow ford: chonks walk in from a bank, cross, turn, stand mid-river and walk out, cut at the water line, with a wake and splashes. Game camera; Close-up follows the small wader at twice the size.',
    toggles: [
      { key: 'wade', label: 'Chonks wading across', on: true },
      { key: 'drag', label: 'A drag into the water', on: true },
      { key: 'throw', label: 'A throw landing in it', on: true },
      { key: 'zoom', label: 'Close-up (2x)', on: false },
      { key: 'old', label: 'Before (today\'s deep river)', on: false },
    ],
  },
  {
    id: 'chonk-flare', name: 'Chonk flare', group: 'Chonk Sticks', game: 'arcade', path: '/chonk-sticks', query: { preview: 'flare' },
    blurb: 'Two Flares thrown from the left bank: one lands on the enemy bank\'s grass, one floats on the river. Each burns 10 seconds with the fog cleared round it, gutters out, then 2 seconds dark and again. Game camera; Close-up follows one at twice the size; As the enemy shows the same flare from the other side.',
    review: 'a flare stick with a burning tip and one thin smoke wisp; tumbles in flight, lies still on grass, bobs on the river; no glow, ring or tint',
    toggles: [
      { key: 'zoom', label: 'Close-up (2x)', on: false },
      { key: 'follow', label: 'Close-up on the river one', on: false },
      { key: 'enemy', label: 'As the enemy', on: false },
    ],
  },
  {
    id: 'chonk-wall', name: 'Chonk wall', group: 'Chonk Sticks', game: 'arcade', path: '/chonk-sticks', query: { preview: 'wall' },
    blurb: 'Two Walls planted at once, one on the grass and one in the river. A grapple bites the bank one and pulls an ally to it, then enemy hooks hit it until it breaks; the river one is left to time out (its minute run short). A chonk 0 and a chonk 6 stand beside them. Game camera; Close-up shows one at twice the size.',
    review: 'a war-camp wall of barked stakes, rope and rusted bands; rises out of the ground, wears down in 4 stages, shudders on hits, leans in its last 3 s, topples into a heap along its line and fades; nothing else drawn',
    toggles: [
      { key: 'zoom', label: 'Close-up (2x)', on: false },
      { key: 'follow', label: 'Close-up on the river one', on: false },
    ],
  },
]

/** The game host for a frame: the sibling subdomain on the live site (matchmaker.loki-console.com -> arcade.), else the
 *  local dev arcade. */
export function gameOrigin(game: string, loc: { protocol: string; hostname: string }): string {
  const m = /^[^.]+\.(loki-console\.com)$/.exec(loc.hostname)
  return m ? `https://${game}.${m[1]}` : `${loc.protocol}//${loc.hostname}:5300`
}

/** The frame's address with the toggles: each on/off as 1/0 (the `old` toggle only when on). */
export function frameUrl(e: FrameEntry, state: Record<string, boolean>, loc: { protocol: string; hostname: string }): string {
  const q = new URLSearchParams(e.query)
  for (const t of e.toggles) {
    const on = state[t.key] ?? t.on
    if (t.key === 'old') { if (on) q.set('old', '1') } else q.set(t.key, on ? '1' : '0')
  }
  return `${gameOrigin(e.game, loc)}${e.path}?${q}`
}

/** The toggles' starting state. */
export const toggleState = (e: FrameEntry): Record<string, boolean> => Object.fromEntries(e.toggles.map((t) => [t.key, t.on]))

/** The frame entry the page opens on: ?pick=<id> if it names one, else the first flagged for review, else none. */
export function initialFrame(search: string): FrameEntry | null {
  const id = new URLSearchParams(search).get('pick')
  if (id) return FRAMES.find((f) => f.id === id) ?? null
  return FRAMES.find((f) => f.review) ?? null
}
