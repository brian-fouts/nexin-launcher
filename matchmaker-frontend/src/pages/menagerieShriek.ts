// The Harpy's Shriek button sound (Castle Squabble art step 11, docs/art/castle-squabble.md "Step 11 brief"; OW15):
// public/sfx/harpy_shriek.mp3, the same CC0 file the game plays (byte-identical copy), fetched and decoded once, started
// SHRIEK_AT after the press so it lands on the clip's scream frame. A held or spammed button obeys the game's limits:
// at most one start per 0.5 s and two playing at once (arcade-frontend castleShriekVoice.ts).
import { SHRIEK_AT } from './airborne'

export const SHRIEK_SOUND_URL = '/sfx/harpy_shriek.mp3'
export const SHRIEK_VOL = 0.45, SHRIEK_GAP_MS = 500, SHRIEK_MAX = 2, SHRIEK_SOUND_MS = 850

/** Creatures whose Shriek button has this voice (the Wendigo's "Shriek" is its roar clip: no sound in this step). */
export const hasShriekSound = (id: string, verb: string) => id === 'harpy' && verb === 'shriek'

/** The 0.5 s / 2-at-once gate; `now` in ms (the tests use a fake clock). */
export class ShriekGate {
  private ends: number[] = []
  private last = -Infinity

  allow(now: number, delayMs = SHRIEK_AT * 1000): boolean {
    const start = now + delayMs
    if (start - this.last < SHRIEK_GAP_MS) return false
    this.ends = this.ends.filter((t) => t > start)
    if (this.ends.length >= SHRIEK_MAX) return false
    this.last = start
    this.ends.push(start + SHRIEK_SOUND_MS)
    return true
  }

  playing(now: number): number { return this.ends.filter((t) => t > now).length }
}

type Ctx = Pick<AudioContext, 'currentTime' | 'state' | 'destination' | 'createBufferSource' | 'createGain' | 'resume'>
type Decoder = Pick<BaseAudioContext, 'decodeAudioData'>

/** One press of the Harpy's Shriek button -> its voice on the scream frame (if the gate allows). */
export class ShriekSound {
  private ctx: Ctx | null = null
  private buf: Promise<AudioBuffer | null> | null = null
  readonly gate = new ShriekGate()

  constructor(
    private makeCtx: () => Ctx = () => new AudioContext(),
    // decoding needs no user gesture in an offline context, so the file is ready before the first press
    private makeDecoder: () => Decoder = () => new OfflineAudioContext(1, 1, 44100),
    private clock: () => number = () => performance.now(),
  ) {}

  /** Fetch and decode the file once (when the Harpy is shown), so the first press is already in sync. */
  preload(): Promise<AudioBuffer | null> {
    return (this.buf ??= fetch(SHRIEK_SOUND_URL).then((r) => r.arrayBuffer()).then((b) => this.makeDecoder().decodeAudioData(b)).catch(() => null))
  }

  /** Call on the button press (a user gesture, so the context may start). */
  async press(): Promise<boolean> {
    if (!this.gate.allow(this.clock())) return false
    const decoded = this.preload(), ctx = (this.ctx ??= this.makeCtx())
    if (ctx.state === 'suspended') void ctx.resume()
    const at = ctx.currentTime + SHRIEK_AT // read at the press: the clip starts now
    const buf = await decoded
    if (!buf) return false
    const src = ctx.createBufferSource(), g = ctx.createGain()
    src.buffer = buf
    g.gain.value = SHRIEK_VOL
    src.connect(g).connect(ctx.destination)
    src.start(Math.max(at, ctx.currentTime)) // decoded at load, so this is the scream frame
    return true
  }
}
