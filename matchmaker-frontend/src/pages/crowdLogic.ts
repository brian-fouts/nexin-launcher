// The crowd test: how many characters a browser can show at game scale. Pure maths (tested), no three.js.
import { artItem, artView, type ArtRef } from '../feedback/artRef'

/** Camera height that shows a 1.8 m character `px` pixels tall, looking straight down (perspective, vertical fov). */
export function cameraHeightFor(px: number, viewportPx: number, fovDeg: number, height = 1.8): number {
  const pxPerMetre = px / height
  return viewportPx / (2 * Math.tan((fovDeg * Math.PI) / 360) * pxPerMetre)
}

/** The ground the camera sees at that height: [width, depth] in metres. */
export function groundInView(camHeight: number, fovDeg: number, aspect: number): [number, number] {
  const depth = 2 * camHeight * Math.tan((fovDeg * Math.PI) / 360)
  return [depth * aspect, depth]
}

/** A small seeded random (the same crowd every run, so runs compare). */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1_000_000) / 1_000_000 }
}

/** `n` start points spread over a w x d field centred on the origin, never two closer than `gap`. */
export function scatter(n: number, w: number, d: number, seed = 1, gap = 0.9): [number, number][] {
  const r = rng(seed), out: [number, number][] = []
  for (let tries = 0; out.length < n && tries < n * 200; tries++) {
    const p: [number, number] = [(r() - 0.5) * w, (r() - 0.5) * d]
    if (out.every(([x, z]) => (x - p[0]) ** 2 + (z - p[1]) ** 2 >= gap * gap)) out.push(p)
  }
  while (out.length < n) out.push([(r() - 0.5) * w, (r() - 0.5) * d]) // crowded: allow overlaps
  return out
}

/** Frames per second over a sliding window of frame times (ms). */
export class FpsMeter {
  private times: number[] = []
  constructor(private windowMs = 1000) {}
  tick(nowMs: number) {
    this.times.push(nowMs)
    while (this.times.length > 2 && nowMs - this.times[0] > this.windowMs) this.times.shift()
  }
  get fps(): number {
    if (this.times.length < 2) return 0
    return ((this.times.length - 1) * 1000) / (this.times[this.times.length - 1] - this.times[0])
  }
}

export const COUNTS = [25, 50, 100, 200] as const
/** The game's target (owner): 100 monsters at ~75 px on screen, never below 30 fps. */
export const TARGET = { count: 100, px: 75, fps: 30 }

/** Who may walk in the crowd: people-sized characters with a model (dragons breathe fire: bosses, not crowds). */
export function crowdRoster<T extends { model?: string; breath?: unknown }>(all: readonly T[]): T[] {
  return all.filter((c) => c.model && !c.breath)
}

/** `?only=<id>` (OW16): the one roster entry it names, or null (no param, an unknown or hostile id: the full crowd).
 *  Only an exact roster id matches; the param itself is never shown on the page. */
export function onlyFrom<T extends { id: string }>(search: string, roster: readonly T[]): T | null {
  const id = new URLSearchParams(search).get('only')
  return (id && roster.find((c) => c.id === id)) || null
}

/** The address for a crowd of one kind (`id`) or everyone (null), keeping the other params. */
export function onlySearch(search: string, id: string | null): string {
  const p = new URLSearchParams(search)
  if (id) p.set('only', id); else p.delete('only')
  const s = p.toString()
  return s ? `?${s}` : ''
}

/** Who stands where: `n` characters from `cast`, round robin (a cast of one: all the same kind). */
export function castOf<T>(n: number, cast: readonly T[]): T[] {
  return cast.length ? Array.from({ length: n }, (_, i) => cast[i % cast.length]) : []
}

/** Crowd animation LOD (CTO fix to OW17: animate ≤ 4 ms for 100 at 4x throttle): actor `i` animates on every other
 *  frame (odd/even by index, with the skipped frame's dt), and off screen it only advances clip time. */
export function animModeFor(i: number, frame: number, onScreen: boolean): 'full' | 'defer' | 'time' {
  if ((i & 1) !== (frame & 1)) return 'defer'
  return onScreen ? 'full' : 'time'
}

/** What the Crowd test shows, for art feedback (§12b): the "Who" id (or everyone) and the non-default controls. */
export function artRef(s: { only: { id: string } | null; count: number; detail: string; fire: boolean; shadows: boolean }): ArtRef {
  return {
    page: 'crowd', item: s.only ? artItem(s.only.id) : 'everyone',
    view: artView([['count', s.count, TARGET.count], ['detail', s.detail, 'game'], ['moves', s.fire ? 'attack' : null], ['shadows', s.shadows, false]]),
  }
}
