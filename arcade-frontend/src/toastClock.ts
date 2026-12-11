// How long a toast stays up, counted in time the player could see it (Polar Pickup step 11 verifier: the level-clear
// toast was never seen; its 3.3 s timer ran out while the next board was built, a 3.4 s frame). The clock ages toasts
// once per drawn frame, by at most TOAST_STEP_MS a frame (a long frame shows nothing new), and not at all while the
// game holds them (its loading screen is up).

/** A toast's life on screen. */
export const TOAST_MS = 3300;
/** The most one frame ages a toast: a frame that blocked the page for seconds counts as this. */
export const TOAST_STEP_MS = 100;

export class ToastClock<T> {
  private items: { item: T; left: number }[] = [];
  private last: number | null = null;

  add(item: T, ms = TOAST_MS) { this.items.push({ item, left: ms }); }

  remove(item: T) { this.items = this.items.filter((t) => t.item !== item); }

  get size() { return this.items.length; }

  /** Called once per frame (`now` in ms): ages the toasts unless `hold`, and returns those whose time is up. */
  tick(now: number, hold = false): T[] {
    const dt = this.last === null ? 0 : Math.min(TOAST_STEP_MS, Math.max(0, now - this.last));
    this.last = now;
    if (hold) return [];
    const done: T[] = [];
    this.items = this.items.filter((t) => {
      t.left -= dt;
      if (t.left > 0) return true;
      done.push(t.item);
      return false;
    });
    return done;
  }
}
