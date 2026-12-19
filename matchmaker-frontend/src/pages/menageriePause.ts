/**
 * The Menagerie's pause/play toggle (owner 2026-12-19: "animations cannot be paused", so a problem frame can't be
 * screenshotted). A paused clock stands still: the mixers get no time and the animation graph's clock (which runs on
 * wall time) does not move either, so on Play a one-shot resumes where it stopped instead of ending at once.
 * The camera still orbits while paused, so the frozen pose can be looked at from any side.
 */
export class PauseClock {
  private pausedMs = 0 // wall time spent paused before the current pause
  private since: number | null = null // wall time the current pause began; null = playing

  constructor(private wall: () => number = () => performance.now()) {}

  get paused(): boolean { return this.since !== null }

  /** Pauses or plays; returns the new paused state. */
  toggle(): boolean {
    const t = this.wall()
    if (this.since === null) this.since = t
    else { this.pausedMs += t - this.since; this.since = null }
    return this.paused
  }

  /** Animation time in ms: wall time less every pause (frozen while paused). */
  ms(): number { return (this.since ?? this.wall()) - this.pausedMs }

  /** Animation time in seconds (the animation graph's clock). */
  sec(): number { return this.ms() / 1000 }
}

/**
 * The toggle's icon (feedback a18a52d6: no text, just two icons that toggle): two bars while playing, a triangle while
 * paused. `label` (its aria-label and title) says what pressing it will do.
 */
export function pauseIcon(paused: boolean): { icon: 'bars' | 'triangle'; label: 'Pause' | 'Play' } {
  return paused ? { icon: 'triangle', label: 'Play' } : { icon: 'bars', label: 'Pause' }
}

/** The Menagerie's rows above the clip buttons, top to bottom (Menagerie.tsx renders them in this order). */
export type MngRow = 'detail' | 'levels' | 'colors' | 'look' | 'victims' | 'guns' | 'team'

/**
 * Where the pause toggle goes (feedback a18a52d6): first in the top row, left of its label. That is the Detail row;
 * the skimmer has none, so it opens the first row the creature has, or the clip buttons when it has no row at all.
 */
export function pauseRow(rows: Record<MngRow, boolean>): MngRow | 'buttons' {
  const order: MngRow[] = ['detail', 'levels', 'colors', 'look', 'victims', 'guns', 'team']
  return order.find((r) => rows[r]) ?? 'buttons'
}

/**
 * A paused frame for "Report this frame" (owner 2026-12-19): the clip showing and its clip time, and the camera's
 * position and aim relative to the character, in the character's own frame (it faces +z), so the frame can be
 * rebuilt wherever the character stood. `clip` is null for creatures without clips (the procedural animals).
 */
export type PausedFrame = { clip: string | null; t: number; cam: number[] }

const CLIP_CHARS = /[^A-Za-z0-9._+-]/g // the feedback line's charset less ':' and ',', which separate fields here
/** A clip name as it travels in a report or link (both sides compare names this way). */
export const clipKey = (name: string) => name.replace(CLIP_CHARS, '').slice(0, 32)
const num = (v: number, d: number) => (Math.round(v * 10 ** d) / 10 ** d).toString()

/** The report's leading key=value pairs (before the page's own, so the 160-character line never cuts them). */
export function framePairs(f: PausedFrame): [string, string][] {
  const out: [string, string][] = []
  if (f.clip) out.push(['frame', `${clipKey(f.clip)}:${num(f.t, 3)}`])
  out.push(['cam', f.cam.map((v) => num(v, 2)).join(',')])
  return out
}

/** ?frame=<clip>:<t>&cam=<6 numbers>: the frame a report names, or null when the address has none or a bad one. */
export function parseFrameLink(search: string): { clip: string; t: number; cam: number[] } | null {
  const q = new URLSearchParams(search)
  const f = q.get('frame'), c = q.get('cam')
  if (!f || !c) return null
  const i = f.lastIndexOf(':')
  if (i <= 0) return null
  const clip = clipKey(f.slice(0, i)), t = Number(f.slice(i + 1))
  const cam = c.split(',').map(Number)
  if (!clip || !Number.isFinite(t) || t < 0 || cam.length !== 6 || !cam.every(Number.isFinite)) return null
  if (cam.some((v) => Math.abs(v) > 1000)) return null
  return { clip, t, cam }
}
