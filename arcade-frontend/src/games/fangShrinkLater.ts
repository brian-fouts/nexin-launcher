// fangShrink in a worker (docs/tech CR): the full bodies are drawn until a model's shorter list is in, so neither loading
// nor the first picture waits for it.
import type { BodyLists } from "./fangCrowd";
import type { Points } from "./fangShrink";

/** One scene's worker: started with the first list, ended after the last or with the scene. */
export class Shrinker {
  private worker: Worker | null = null;
  private jobs = 0;
  private ended = false;
  private waiting = new Map<number, (list: Uint32Array | null) => void>();

  /** Gives a model its far body, later. Whatever goes wrong, its people keep the full one. */
  async far(lists: Pick<BodyLists, "body" | "points" | "setFar">, target: number): Promise<void> {
    try {
      const far = await this.shrink(lists.body, lists.points(), target);
      if (far && !this.ended) lists.setFar(far);
    } catch (e) { console.warn("fang: a model keeps its full body far away", e); }
  }

  /** `shrink(idx, pts, target)`, later; null where there is no worker, it fails or the scene ends first. */
  shrink(idx: Uint32Array, pts: Points, target: number): Promise<Uint32Array | null> {
    if (this.ended || typeof Worker === "undefined") return Promise.resolve(null);
    const id = ++this.jobs;
    return new Promise((ok) => {
      this.waiting.set(id, ok);
      try {
        if (!this.worker) {
          this.worker = new Worker(new URL("./fangShrink.worker.ts", import.meta.url), { type: "module" });
          this.worker.onmessage = (e: MessageEvent<{ id: number; list: Uint32Array }>) => this.settle(e.data.id, e.data.list);
          this.worker.onerror = this.worker.onmessageerror = () => this.none();
        }
        this.worker.postMessage({ id, idx, pts, target });
      } catch { this.settle(id, null); }
    });
  }

  /** The scene is over: a worker that hasn't answered yet ends with it. */
  dispose() { this.ended = true; this.none(); }

  private none() { for (const id of [...this.waiting.keys()]) this.settle(id, null); }
  private settle(id: number, list: Uint32Array | null) {
    this.waiting.get(id)?.(list);
    this.waiting.delete(id);
    if (!this.waiting.size) { this.worker?.terminate(); this.worker = null; } // a match needs it once
  }
}
