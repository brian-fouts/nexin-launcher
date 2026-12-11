// How long a toast stays up, counted in time the player could see it (Polar Pickup step 11 verifier: the level-clear
// toast was never seen; its 3.3 s timer ran out while the next board was built, a 3.4 s frame). The clock ages toasts
// once per drawn frame, by at most TOAST_STEP_MS a frame (a long frame shows nothing new), and not at all while the
// game holds them (its loading screen is up). The clock also drives the toast's look (fade in, stay, fade out) from
// its time left: a CSS animation ran on wall time and faded the level-clear toast out 0.8 s after the next board drew
// (step 11 live verify), while the clock still held it.

/** A toast's life on screen. */
export const TOAST_MS = 3300;
/** The most one frame ages a toast: a frame that blocked the page for seconds counts as this. */
export const TOAST_STEP_MS = 100;

/** Share of a toast's life spent fading in, and the point (share of life) where it starts fading out. */
export const FADE_IN = 0.08;
export const FADE_OUT_AT = 0.8;

/** A toast's look at `left` ms of `total`: opacity 0..1 and a drop-in offset in px (the old CSS keyframes). */
export function toastLook(left: number, total = TOAST_MS): { opacity: number; y: number } {
  const p = total > 0 ? Math.min(1, Math.max(0, 1 - left / total)) : 1; // share of life used
  if (p < FADE_IN - 1e-9) { const k = p / FADE_IN; return { opacity: k, y: -6 * (1 - k) }; }
  if (p <= FADE_OUT_AT + 1e-9) return { opacity: 1, y: 0 };
  return { opacity: Math.max(0, 1 - (p - FADE_OUT_AT) / (1 - FADE_OUT_AT)), y: 0 };
}

/** Writes a look onto an element's inline style. */
export function paintToast(el: { style: { opacity: string; transform: string } }, look: { opacity: number; y: number }) {
  el.style.opacity = look.opacity.toFixed(3);
  el.style.transform = look.y ? `translateY(${look.y.toFixed(2)}px)` : "";
}

export class ToastClock<T> {
  private items: { item: T; left: number; total: number }[] = [];
  private last: number | null = null;

  add(item: T, ms = TOAST_MS) { this.items.push({ item, left: ms, total: ms }); }

  /** Each live toast with its look now. */
  looks(): [T, { opacity: number; y: number }][] { return this.items.map((t) => [t.item, toastLook(t.left, t.total)]); }

  remove(item: T) { this.items = this.items.filter((t) => t.item !== item); }

  get size() { return this.items.length; }

  /** Called once per frame (`now` in ms): ages the toasts unless `hold`, and returns those whose time is up. While
   *  held a toast still finishes fading in (so it reads on the loading screen) but never ages past that. */
  tick(now: number, hold = false): T[] {
    const dt = this.last === null ? 0 : Math.min(TOAST_STEP_MS, Math.max(0, now - this.last));
    this.last = now;
    if (hold) {
      for (const t of this.items) t.left = Math.max(Math.min(t.left, t.total * (1 - FADE_IN)), t.left - dt);
      return [];
    }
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
