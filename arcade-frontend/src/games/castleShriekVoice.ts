// The Harpy's shriek voice (art step 11, docs/art/castle-squabble.md "Step 11 brief"; tech OW15): public/sfx/
// harpy_shriek.mp3 (decoded once by audio.ts), started on the clip's scream frame, only for a Harpy inside the camera
// view, at most one start per SHRIEK_VOICE_GAP_MS and SHRIEK_VOICE_MAX playing at once, so a flock is not a wall of noise.
// The Menagerie's Shriek button (matchmaker-frontend menagerieShriek.ts) obeys the same limits.
import { SHRIEK_SCREAM_MS } from "./castleShriek";

export const SHRIEK_VOICE = "harpy_shriek";
/** Game volume (brief: ≤ 0.5; above the arrow whooshes at 0.3, below a strike's boom at 0.9). */
export const SHRIEK_VOICE_VOL = 0.45;
/** At most one start per this many ms (all Harpies together) and this many playing at once. */
export const SHRIEK_VOICE_GAP_MS = 500, SHRIEK_VOICE_MAX = 2;
/** The file's length (ms, rounded up): how long one play counts as playing. */
export const SHRIEK_VOICE_MS = 850;

/** Decides whether a shriek event gets a voice; `now` in ms (any clock: the tests use a fake one). */
export class ShriekVoice {
  private ends: number[] = []; // when each play still sounding stops (ms)
  private last = -Infinity; // when the last play starts (ms)

  /** A shriek event at `now`, its scream frame `delayMs` later: true (and counted) if it may play. */
  allow(now: number, onScreen: boolean, delayMs = SHRIEK_SCREAM_MS): boolean {
    if (!onScreen) return false;
    const start = now + delayMs;
    if (start - this.last < SHRIEK_VOICE_GAP_MS) return false;
    this.ends = this.ends.filter((t) => t > start);
    if (this.ends.length >= SHRIEK_VOICE_MAX) return false;
    this.last = start;
    this.ends.push(start + SHRIEK_VOICE_MS);
    return true;
  }

  /** Plays still sounding at `now` (ms). */
  playing(now: number): number {
    return this.ends.filter((t) => t > now).length;
  }
}
