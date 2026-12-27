// fangShrink in a worker (docs/tech CR): the full bodies are drawn until a model's shorter list is in, so neither loading
// nor the first picture waits for it.
import type { Points } from "./fangShrink";

let worker: Worker | null = null, jobs = 0;
const waiting = new Map<number, (list: Uint32Array | null) => void>();
const settle = (id: number, list: Uint32Array | null) => {
  waiting.get(id)?.(list);
  waiting.delete(id);
  if (!waiting.size) { worker?.terminate(); worker = null; } // a match needs it once
};

/** `shrink(idx, pts, target)`, later; null where there is no worker or it fails: then everybody keeps the full body. */
export function shrinkLater(idx: Uint32Array, pts: Points, target: number): Promise<Uint32Array | null> {
  if (typeof Worker === "undefined") return Promise.resolve(null);
  try {
    if (!worker) {
      worker = new Worker(new URL("./fangShrink.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (e: MessageEvent<{ id: number; list: Uint32Array }>) => settle(e.data.id, e.data.list);
      worker.onerror = () => { for (const id of [...waiting.keys()]) settle(id, null); };
    }
    const id = ++jobs, w = worker;
    return new Promise((ok) => { waiting.set(id, ok); w.postMessage({ id, idx, pts, target }); });
  } catch { return Promise.resolve(null); }
}
