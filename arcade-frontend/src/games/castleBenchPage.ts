// The bench page (?bench=1, dev and prod builds; docs/arcade/castle-squabble.md "Performance", P1): Castle Squabble's
// real client fed the seeded late-game scene (castleBench.ts) at 10 Hz, no server, counters on (castlePerf.ts).
// Options: &seed=N, &castle=0..1 (castle health; 0.2 default), &zoom=game (the server's view width, camera on the West castle) instead of the whole map,
// &jump=middle|enemy (the camera jumps there once loaded), &landmarks=0 (no landmarks: art step 6's off rows).
import castle from "./castle";
import { BENCH_HZ, benchScene, benchStatic, benchTick } from "./castleBench";
import { perfOn } from "./castlePerf";

/** Counts the WebGL contexts the page creates (P8: ≤ 3). */
function countGl(): () => number {
  const seen = new WeakSet<object>();
  let n = 0;
  const orig = HTMLCanvasElement.prototype.getContext as any;
  (HTMLCanvasElement.prototype as any).getContext = function (this: HTMLCanvasElement, type: string, ...rest: any[]) {
    const ctx = orig.call(this, type, ...rest);
    if (ctx && /webgl/.test(type) && !seen.has(ctx)) { seen.add(ctx); n++; }
    return ctx;
  };
  return () => n;
}

export function benchPage(app: HTMLElement) {
  const q = new URLSearchParams(location.search);
  const seed = Number(q.get("seed")) || 1;
  let zoom: "map" | "game" = q.get("zoom") === "game" ? "game" : "map";
  const frac = q.has("castle") ? Number(q.get("castle")) : undefined; // &castle=1: intact castles (a look check)
  document.title = "Castle Squabble bench";
  const glContexts = countGl();
  perfOn();
  const canvas = document.createElement("canvas");
  const hud = document.createElement("div"); hud.className = "hud";
  const stage = document.createElement("div"); stage.className = "stage";
  stage.append(canvas, hud);
  app.append(stage);
  const g2 = canvas.getContext("2d")!;
  const opts = { fitAll: zoom === "map", hooks: true, landmarks: q.get("landmarks") !== "0" }; // (the bench switches it: setZoom)
  const client = castle({ canvas, g2, hud, send: () => {}, meId: "me", role: "player", toast: () => {} }, opts);
  const sc = benchScene(seed);
  let k = 0;
  const push = () => {
    const { g, events } = benchTick(sc, k, zoom, frac);
    client.state(g, events, k === 0 ? benchStatic() : undefined, performance.now());
    k++;
  };
  push();
  setInterval(push, 1000 / BENCH_HZ);
  const frame = (now: number) => {
    client.frame(now);
    const p = (window as any).__castlePerf;
    if (p) p.glContexts = glContexts();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  const spot = q.get("jump");
  if (spot === "middle" || spot === "enemy") setTimeout(() => (window as any).__castleCam?.jump(spot), 1500);
  // &camx=<world x>: Manual camera there (bounded like a pan; e.g. -1e6 = scrolled fully left, the corner bench)
  const camx = q.get("camx");
  if (camx != null) setTimeout(() => (window as any).__castleCam?.goto(Number(camx)), 1500);
  // setZoom: castle-bench.mjs --switch changes the zoom inside the measured window (CTO L3: the zoom re-bake burst)
  (window as any).__castleBench = { seed, zoom: () => zoom, tick: () => k, setZoom: (z: "map" | "game") => { zoom = z; opts.fitAll = z === "map"; } };
}
