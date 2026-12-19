// Terrain entries drawn by a game's own client (2D canvas art), shown in a frame on the Terrain page: the arcade
// serves a preview page with the real drawing code, so what the owner reviews here is exactly what the game draws.
// Pure (tested).
import { PIECES, type Piece } from './terrainLogic'
import { fromAddress } from './shareLink'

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
  {
    id: 'chonk-totem', name: 'Chonk totem', group: 'Chonk Sticks', game: 'arcade', path: '/chonk-sticks', query: { preview: 'items' },
    blurb: 'Two totems driven in on the grass: one is left until its time runs out (run short), an enemy hook kills the other. The scene also has the mines. A chonk 0 and a chonk 6 stand nearby. Game camera; Close-up shows them at twice the size.',
    review: 'a carved weathered post (crude face, herbs, bones, rope and leather wraps, ochre smears); driven in from above with a small shudder, topples and fades at the end, snaps and falls away from the hook when killed; no timer, radius, ring or glow',
    toggles: [
      { key: 'zoom', label: 'Close-up (2x)', on: false },
    ],
  },
  {
    id: 'chonk-mines', name: 'Chonk mines', group: 'Chonk Sticks', game: 'arcade', path: '/chonk-sticks', query: { preview: 'items', follow: 'mines' },
    blurb: 'Three mines dropped: an enemy hooks one and drags it across to his feet, one goes off on the grass, one in the river. The scene also has the totems. Game camera; Close-up shows them at twice the size, or the river one.',
    review: 'a tarred clay powder pot with rusty spikes and a fuse, sunk to its shoulder; settles in when dropped; no armed tell; a fireball-and-dirt burst and a short dark smoke puff (a white water column in the river); on a hook it hangs by a spike and swings',
    toggles: [
      { key: 'zoom', label: 'Close-up (2x)', on: false },
      { key: 'river', label: 'Close-up on the river one', on: false },
    ],
  },
  {
    id: 'chonk-giants-arm', name: 'Chonk giant\'s arm', group: 'Chonk Sticks', game: 'arcade', path: '/chonk-sticks', query: { preview: 'items', set: 'moves', follow: 'arm' },
    blurb: 'Giant\'s Arm: you grab your ally and lob it onto an enemy, then grab an enemy and lob it onto your big ally. The scene also has the grapples and a Backhook. Game camera; Close-up shows it at twice the size.',
    review: 'the thrower heaves (slow two-handed swing); the thrown chonk leaves the hand, arcs high and tumbles head over heels once, then lands and staggers; nothing drawn round it (no ring, trail or dust)',
    toggles: [{ key: 'zoom', label: 'Close-up (2x)', on: false }],
  },
  {
    id: 'chonk-grapple', name: 'Chonk grapple', group: 'Chonk Sticks', game: 'arcade', path: '/chonk-sticks', query: { preview: 'items', set: 'moves', follow: 'grapple' },
    blurb: 'Grappling hook: one bites a Wall and pulls its caster in, one bites the fountain\'s rim, one misses and is dragged back. Game camera; Close-up shows the Wall one at twice the size.',
    review: 'a small dark iron grapnel on a pale hemp rope (not a chain); the rope sags in flight, goes taut on the bite and pulls; a miss comes back low with the rope slack',
    toggles: [{ key: 'zoom', label: 'Close-up (2x)', on: false }],
  },
  {
    id: 'chonk-backhook', name: 'Chonk backhook', group: 'Chonk Sticks', game: 'arcade', path: '/chonk-sticks', query: { preview: 'items', set: 'moves', follow: 'backhook' },
    blurb: 'Backhook: its owner\'s meat hook carries a second barb on the shank, raking back toward the chain, so an empty hook can catch on the way home. Game camera; Close-up shows it at twice the size.',
    review: 'the same dark worn iron meat hook with a reverse barb on the shank, clear while it flies; other players\' hooks unchanged',
    toggles: [{ key: 'zoom', label: 'Close-up (2x)', on: false }],
  },
  {
    id: 'chonk-item-icons', name: 'Chonk item icons', group: 'Chonk Sticks', game: 'arcade', path: '/chonk-sticks', query: { preview: 'itemicons' },
    blurb: 'The nine item icons (flare, wall, totem, backhook, bouncy, grapple, giant\'s arm, mines, Bloodletter) at the 84 px bar tile size and at full 160 px, on the HUD stone.',
    review: 'new: the Bloodletter (last): a jagged hook that makes them bleed: no chain, saw teeth on the inside curve, dark drips and a trail of drops; same rig and iron as the other eight',
    toggles: [],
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
  q.set('embed', '1') // the preview sends its caption, buttons and framerate here: nothing drawn over the view
  return `${gameOrigin(e.game, loc)}${e.path}?${q}`
}

/** What a framed preview shows around the view (arcade previewEmbed.ts): its caption above, its buttons and
 *  framerate below (owner rule: nothing over the view). */
export type FrameView = { caption: string | null; buttons: { id: string; label: string }[]; on: string | null; fps: number | null }
export const EMPTY_VIEW: FrameView = { caption: null, buttons: [], on: null, fps: null }
export const FROM_PREVIEW = 'nexin-preview', TO_PREVIEW = 'nexin-terrain'
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max

/** A preview's message folded into what the page shows; null if it isn't one (or isn't well formed). Only strings
 *  and numbers are taken; React draws them as text. */
export function readPreview(prev: FrameView, data: unknown): FrameView | null {
  if (!data || typeof data !== 'object' || (data as { source?: unknown }).source !== FROM_PREVIEW) return null
  const d = data as { caption?: unknown; buttons?: unknown; on?: unknown; fps?: unknown }
  const next = { ...prev }
  if (text(d.caption, 300)) next.caption = d.caption
  if (Array.isArray(d.buttons) && d.buttons.length <= 40 && d.buttons.every((b) => b && text(b.id, 64) && text(b.label, 80)))
    next.buttons = d.buttons.map((b: { id: string; label: string }) => ({ id: b.id, label: b.label }))
  if (text(d.on, 64)) next.on = d.on
  if (typeof d.fps === 'number' && Number.isFinite(d.fps) && d.fps >= 0 && d.fps < 1000) next.fps = Math.round(d.fps)
  return next
}

/** The toggles' starting state. */
export const toggleState = (e: FrameEntry): Record<string, boolean> => Object.fromEntries(e.toggles.map((t) => [t.key, t.on]))

/** The frame entry the page opens on: ?pick=<id> if it names one, else the first flagged for review, else none. */
export function initialFrame(search: string): FrameEntry | null {
  const id = new URLSearchParams(search).get('pick')
  if (id) return FRAMES.find((f) => f.id === id) ?? null
  return FRAMES.find((f) => f.review) ?? null
}

/** Every entry the Terrain page lists, for share links (/terrain/<name>): the game-drawn frames, then the 3D pieces. */
export const TERRAIN_ENTRIES: (FrameEntry | Piece)[] = [...FRAMES, ...PIECES]

/** What the Terrain page opens on: the entry /terrain/<name> or ?pick=<id> names, else the first flagged frame. */
export function initialTerrain(search: string, pathname = ''): { frame: FrameEntry | null; piece: Piece } {
  const hit = fromAddress(TERRAIN_ENTRIES, 'terrain', pathname, search)
  if (hit && (FRAMES as (FrameEntry | Piece)[]).includes(hit)) return { frame: hit as FrameEntry, piece: PIECES[0] }
  if (hit) return { frame: null, piece: hit as Piece }
  return { frame: initialFrame(search), piece: PIECES[0] }
}
