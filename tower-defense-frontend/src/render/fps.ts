/** Frames per second, averaged over half-second windows (owner: show the framerate). */
export class FpsMeter {
  private frames = 0;
  private since = 0;
  fps = 0;
  /** Count one frame at time `now` (seconds). Returns true when `fps` changed. */
  tick(now: number): boolean {
    if (!this.since) {
      this.since = now; // the first frame only starts the clock
      return false;
    }
    this.frames++;
    if (now - this.since < 0.5) return false;
    this.fps = Math.round(this.frames / (now - this.since));
    this.frames = 0;
    this.since = now;
    return true;
  }
}
