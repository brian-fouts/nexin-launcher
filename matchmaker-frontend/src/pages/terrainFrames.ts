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
    id: 'chonk-bank', name: 'Chonk bank: rockless + fog', group: 'Chonk Sticks', game: 'arcade', path: '/chonk-sticks', query: { preview: 'bank' },
    blurb: 'Both banks without rocks, flat dressing only (dirt, trampled grass, drag marks, bones, pebbles), and the fog over the whole enemy bank, seen as the left bank.',
    toggles: [
      { key: 'fog', label: 'Fog', on: true },
      { key: 'ally', label: 'Allies on their bank', on: true },
      { key: 'hook', label: 'Hook in flight', on: true },
      { key: 'flare', label: 'Flare (placeholder)', on: true },
      { key: 'old', label: 'Today\'s map (before)', on: false },
    ],
    review: 'Chonk Sticks step 3: rockless banks with flat dressing, whole-bank fog with feathered reveals (ally, hook tip, Flare)',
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
