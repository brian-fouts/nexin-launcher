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

/** The toggle's label: what pressing it will do. */
export function pauseLabel(paused: boolean): string {
  return paused ? '▶ Play' : '⏸ Pause'
}
