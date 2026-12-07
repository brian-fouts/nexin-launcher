// Every game shows its framerate at all times (owner, 2026-12-07: "all games must show the framerate at all times").
// A small fixed badge in the bottom-right corner, counting real browser frames over the last second. The same file
// is copied into every game frontend (scripts/tests/test_shared_art.sh keeps the copies identical).

/** Frames seen in the last `windowMs` milliseconds, as frames per second. */
export class FpsCounter {
  private times: number[] = [];
  constructor(private readonly windowMs = 1000) {}

  /** Call once per frame with the frame's timestamp (ms). */
  tick(now: number) {
    this.times.push(now);
    while (this.times.length && now - this.times[0] > this.windowMs) this.times.shift();
  }

  get fps(): number {
    const n = this.times.length;
    if (n < 2) return 0;
    const span = this.times[n - 1] - this.times[0];
    return span > 0 ? ((n - 1) * 1000) / span : 0;
  }
}

/** The badge's text, and its colour: green when smooth, amber when choppy, red when struggling. */
export function fpsLabel(fps: number): { text: string; color: string } {
  const v = Math.round(fps);
  return { text: `${v} FPS`, color: v >= 50 ? "#69db7c" : v >= 30 ? "#ffd43b" : "#ff6b6b" };
}

/** Puts the badge on the page and keeps it updated (4 times a second). Returns a function that removes it. */
export function mountFps(parent: HTMLElement = document.body): () => void {
  const el = document.createElement("div");
  el.setAttribute("data-fps", "");
  el.style.cssText = "position:fixed;right:6px;bottom:6px;z-index:2147483647;pointer-events:none;" +
    "font:600 11px/1 ui-monospace,Menlo,Consolas,monospace;padding:3px 6px;border-radius:4px;background:rgba(0,0,0,.55)";
  parent.append(el);
  const counter = new FpsCounter();
  let shown = 0, raf = 0;
  const loop = (now: number) => {
    counter.tick(now);
    if (now - shown > 250) {
      shown = now;
      const { text, color } = fpsLabel(counter.fps);
      el.textContent = text;
      el.style.color = color;
    }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return () => { cancelAnimationFrame(raf); el.remove(); };
}
