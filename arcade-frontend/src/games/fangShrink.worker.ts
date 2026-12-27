// Runs fangShrink off the main thread: no frame waits for a list.
import { shrink, type Points } from "./fangShrink";

self.onmessage = (e: MessageEvent<{ id: number; idx: Uint32Array; pts: Points; target: number }>) => {
  const list = shrink(e.data.idx, e.data.pts, e.data.target);
  (self as unknown as Worker).postMessage({ id: e.data.id, list }, [list.buffer]);
};
