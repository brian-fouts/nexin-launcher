// Flintlock's gadget bar drag (feedback d0cc4645, tech FS3): drag a slot tile onto another slot to swap them. The tile
// captures the pointer and stops its events, so a drag never fires, walks or aims (the canvas never sees it, and the
// window's pointerup, which sends an input packet, never runs). A release anywhere but another slot does nothing.
// Tested in flintlockSlots.test.ts.

const DRAG_PX = 6; // movement before a press counts as a drag (a plain click still uses the gadget)

type El = {
  addEventListener(t: string, f: (e: any) => void): void;
  getBoundingClientRect(): { left: number; top: number; width: number; height: number };
  classList: { toggle(c: string, on?: boolean): unknown };
  setPointerCapture?(id: number): void;
  releasePointerCapture?(id: number): void;
};

export class SlotDrag {
  private from = -1;
  private el: El | null = null;
  private sx = 0;
  private sy = 0;
  private moved = false;
  private eatUntil = 0; // the click right after a drag's release (it lands on the captured tile) is eaten

  constructor(
    private readonly tile: (i: number) => El | null | undefined,
    private readonly filled: (i: number) => boolean,
    private readonly onSwap: (i: number, j: number) => void,
    private readonly count = 6, // the 6 slots (da285863)
  ) {}

  /** Hooks slot i's tile (call once per built bar). */
  attach(i: number) {
    const el = this.tile(i);
    if (!el) return;
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      if (!this.filled(i)) return;
      this.from = i; this.el = el; this.sx = e.clientX; this.sy = e.clientY; this.moved = false;
      try { el.setPointerCapture?.(e.pointerId); } catch { /* a synthetic pointer */ }
    });
    el.addEventListener("pointermove", (e) => {
      if (this.el !== el) return;
      e.stopPropagation();
      if (!this.moved && Math.hypot(e.clientX - this.sx, e.clientY - this.sy) > DRAG_PX) {
        this.moved = true;
        el.classList.toggle("dragging", true);
      }
    });
    el.addEventListener("pointerup", (e) => {
      e.stopPropagation(); // never the window's pointerup (it sends an input packet)
      if (this.el === el) this.end(e);
    });
    el.addEventListener("pointercancel", () => { if (this.el === el) this.end(null); });
  }

  /** True once right after a drag: the tile's click that follows the release must not use the gadget. */
  takeClick(): boolean {
    const ate = Date.now() <= this.eatUntil;
    this.eatUntil = 0;
    return ate;
  }

  /** The slot whose tile is under (x, y), or -1 (the arena, the rest of the HUD). */
  slotAt(x: number, y: number): number {
    for (let j = 0; j < this.count; j++) {
      const r = this.tile(j)?.getBoundingClientRect();
      if (r && x >= r.left && x < r.left + r.width && y >= r.top && y < r.top + r.height) return j;
    }
    return -1;
  }

  private end(e: { clientX: number; clientY: number; pointerId?: number } | null) {
    const el = this.el!, from = this.from;
    try { if (e) el.releasePointerCapture?.(e.pointerId ?? 0); } catch { /* already released */ }
    el.classList.toggle("dragging", false);
    if (this.moved) {
      this.eatUntil = Date.now() + 400;
      const j = e ? this.slotAt(e.clientX, e.clientY) : -1;
      if (j >= 0 && j !== from) this.onSwap(from, j);
    }
    this.el = null; this.from = -1; this.moved = false;
  }
}
