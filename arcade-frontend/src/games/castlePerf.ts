// Castle Squabble's frame counters (docs/arcade/castle-squabble.md "Performance", P1): off in the game, on in the bench
// scene (?bench=1), where window.__castlePerf holds the last 60 frames' averages for scripts/castle-bench.mjs. The
// timers are a few performance.now() calls a frame; off, every call is a cheap early return.

import type { Line, Mesh, Object3D, Points } from "three";

/** The frame's parts (ms each): logic+interp, unit animation, castles (incl. their GL), effects, 2D canvas (ground,
 *  buildings, rings, bars), GL submit + composite of the units' layer, UI/DOM; total = the whole frame() call. */
export const PERF_KEYS = ["logic", "units", "castles", "fx", "canvas2d", "gl", "ui", "total"] as const;
export type PerfKey = (typeof PERF_KEYS)[number];

/** A running mean over the last `n` values (pure: tested). */
export class Rolling {
  private buf: number[] = [];
  private i = 0;
  private sum = 0;
  constructor(readonly n = 60) {}
  push(v: number) {
    if (this.buf.length < this.n) this.buf.push(v);
    else { this.sum -= this.buf[this.i]; this.buf[this.i] = v; this.i = (this.i + 1) % this.n; }
    this.sum += v;
  }
  get mean() { return this.buf.length ? this.sum / this.buf.length : 0; }
  get count() { return this.buf.length; }
}

/** The p-th percentile (0..100) of `xs` (nearest rank; 0 for none). */
export function percentile(xs: readonly number[], p: number): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))];
}

/** What a WebGL renderer reports (three.js renderer.info), the part the counters read. */
type Info = { autoReset: boolean; render: { calls: number; triangles: number }; reset(): void };
type Renderer = { info: Info };

let on = false;
const acc = Object.fromEntries(PERF_KEYS.map((k) => [k, 0])) as Record<PerfKey, number>;
const roll = Object.fromEntries(PERF_KEYS.map((k) => [k, new Rolling()])) as Record<PerfKey, Rolling>;
const renderers: { r: Renderer; group: string }[] = [];
const calls = new Rolling(), tris = new Rolling();
const groupCalls = new Map<string, Rolling>();
/** Frame intervals (ms, rAF to rAF) for the bench's p95: the last 1200. */
const intervals: number[] = [];
let lastFrame = 0;

/** Turns the counters on; the bench reads window.__castlePerf (60-frame means) and __castleFrames (intervals, ms). */
export function perfOn(v = true) {
  on = v;
  if (on && typeof window !== "undefined") (window as any).__castleFrames = intervals;
}
export const perfEnabled = () => on;
/** A timer start (0 when off). */
export const pnow = () => (on ? performance.now() : 0);
/** Adds the time since `t0` (a pnow()) to `key`. */
export function perfAdd(key: PerfKey, t0: number) { if (on) acc[key] += performance.now() - t0; }

/** Counts this renderer's draw calls and triangles in `group` (castles, units, bakes): autoReset off, reset by
 *  perfFrame once a frame. */
export function perfRenderer(r: Renderer, group: string) {
  if (!on) return;
  r.info.autoReset = false;
  r.info.reset();
  renderers.push({ r, group });
}
/** Effects drawn through another group's renderer (the wagons' spin blur, dragon breath in the units' layer: OW13,
 *  "dust and motion blur do not count in units"): each draw of a mesh under `root` is moved from `group` to "fx".
 *  Tags meshes added since the last call (cheap: effects are a few objects). */
export function perfFx(root: Object3D, group: string) {
  if (!on) return;
  root.traverse((o) => {
    const d = o as Partial<Mesh & Points & Line>;
    if (!(d.isMesh || d.isPoints || d.isLine) || o.userData.perfFx) return;
    o.userData.perfFx = group;
    // the renderer's own count around the object (an empty InstancedMesh draws nothing but still gets the callbacks)
    let c0 = 0;
    const before = o.onBeforeRender, after = o.onAfterRender;
    o.onBeforeRender = function (...a) { c0 = a[0].info.render.calls; before.apply(this, a); };
    o.onAfterRender = function (...a) {
      const n = a[0].info.render.calls - c0;
      if (n > 0) fxShift.set(group, (fxShift.get(group) ?? 0) + n);
      after.apply(this, a);
    };
  });
}
const fxShift = new Map<string, number>();

export function perfDropRenderer(r: Renderer) {
  const i = renderers.findIndex((x) => x.r === r);
  if (i >= 0) renderers.splice(i, 1);
}

/** Ends a frame: rolls the timers and the renderers' counters into the 60-frame means and publishes them. */
export function perfFrame(extra: Record<string, number> = {}) {
  if (!on) return;
  const now = performance.now();
  if (lastFrame) { intervals.push(now - lastFrame); if (intervals.length > 1200) intervals.shift(); }
  lastFrame = now;
  for (const k of PERF_KEYS) { roll[k].push(acc[k]); acc[k] = 0; }
  let c = 0, t = 0;
  const byGroup = new Map<string, number>();
  for (const { r, group } of renderers) {
    c += r.info.render.calls; t += r.info.render.triangles;
    byGroup.set(group, (byGroup.get(group) ?? 0) + r.info.render.calls);
    r.info.reset();
  }
  for (const [g, n] of fxShift) { byGroup.set(g, (byGroup.get(g) ?? 0) - n); byGroup.set("fx", (byGroup.get("fx") ?? 0) + n); }
  fxShift.clear();
  calls.push(c); tris.push(t);
  for (const [g, n] of byGroup) { if (!groupCalls.has(g)) groupCalls.set(g, new Rolling()); groupCalls.get(g)!.push(n); }
  for (const [g, r] of groupCalls) if (!byGroup.has(g)) r.push(0);
  (window as any).__castlePerf = {
    frames: roll.total.count, calls: round(calls.mean), tris: Math.round(tris.mean),
    ms: Object.fromEntries(PERF_KEYS.map((k) => [k, round(roll[k].mean)])),
    groupCalls: Object.fromEntries([...groupCalls].map(([g, r]) => [g, round(r.mean)])),
    ...extra,
  };
}


const round = (v: number) => Math.round(v * 100) / 100;
