// Skimmer Skirmish art worker: runs a generation job (jobs.ts) off the main thread and hands the pixels back.
import { buffers, runJob, type Job } from "./jobs";

self.onmessage = (e: MessageEvent<{ id: number; job: Job }>) => {
  const t0 = performance.now();
  const pics = runJob(e.data.job);
  (self as unknown as Worker).postMessage({ id: e.data.id, pics, ms: performance.now() - t0 }, buffers(pics));
};
