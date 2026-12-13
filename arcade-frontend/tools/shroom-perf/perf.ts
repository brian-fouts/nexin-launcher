// Shroom World frame bench and look check (plan docs/feedback-2026-12-13.md step 1, SW3, A8): a recording of the real
// server game (record.py: ~12 s of a level, one player standing in the middle) replayed through the real client
// (escape.ts) at the game camera, full window. The player's trip (`su`) is forced to ?trip=0..5.
//   ?mode=run  : real time, requestAnimationFrame; window.__frames holds the frame intervals (ms) once __ready.
//   ?mode=shot&t=6[&n=1&fps=30&half=1] : deterministic clock; renders n frames from t s at fps and puts PNG (half: JPEG
//                at half size) data URLs in
//                <pre id="out"> (bench.mjs saves them).
// Run: python3 record.py 1 .out/L1.json; python3 record.py 5 .out/L5.json; copy the private Shroom World models to
// ../shroom-review/.out/art/ (as tools/shroom-review); start the arcade-frontend dev server; node bench.mjs.
import * as THREE from "three";
import escape from "../../src/games/escape";

THREE.DefaultLoadingManager.setURLModifier((u) => u.replace(/^\/art\/characters\/game\//, "/tools/shroom-review/.out/art/"));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const q = new URLSearchParams(location.search);
const W = window as any;

async function run() {
  const rec = q.get("rec") ?? "L1", trip = Number(q.get("trip") ?? 0), mode = q.get("mode") ?? "run";
  const data = await (await fetch(`/tools/shroom-perf/.out/${rec}.json`)).json();
  const snaps: any[] = data.snaps;
  for (const s of snaps) for (const p of s.g.pl) if (p.id === "p1") p.su = trip;
  const canvas = document.getElementById("game") as HTMLCanvasElement;
  const g2 = canvas.getContext("2d")!;
  const client = escape({ canvas, g2, hud: document.getElementById("hud")!, send: () => {}, meId: "p1", role: "watcher", toast: () => {} } as any);
  const dur = snaps[snaps.length - 1].t - snaps[0].t;
  const T0 = 100_000;
  let si = 0, lap = 0;
  /** Feeds the states up to recording time `rt` (s, looping) and returns the client clock for it. */
  const feed = (el: number) => { // el: seconds since the start
    const now = T0 + el * 1000;
    while (true) {
      const s = snaps[si], st = lap * dur + (s.t - snaps[0].t);
      if (st > el) break;
      client.state(structuredClone(s.g), s.fx, si === 0 && lap === 0 ? data.static : undefined, T0 + st * 1000);
      si++;
      if (si >= snaps.length) { si = 1; lap++; }
    }
    return now;
  };
  // warm-up: the models load (real time)
  const warm = Number(q.get("warm") ?? 8);
  const w0 = performance.now();
  if (mode === "shot") {
    const t = Number(q.get("t") ?? 6), n = Number(q.get("n") ?? 1), fps = Number(q.get("fps") ?? 30);
    feed(0);
    while (performance.now() - w0 < warm * 1000) { client.frame(feed(0) + 1); await wait(50); }
    const out: string[] = [];
    const half = q.get("half") === "1"; // recordings: half size JPEG frames (a 3 s clip stays small)
    const small = Object.assign(document.createElement("canvas"), { width: canvas.width / 2, height: canvas.height / 2 });
    for (let el = 0; el < t; el += 1 / 60) client.frame(feed(el));
    for (let k = 0; k < 60; k++) client.frame(feed(t)); // caches fill (at most one bake a frame)
    for (let i = 0; i < n; i++) {
      const now = feed(t + i / fps);
      client.frame(now);
      if (half) { small.getContext("2d")!.drawImage(canvas, 0, 0, small.width, small.height); out.push(small.toDataURL("image/jpeg", 0.9)); }
      else out.push(canvas.toDataURL("image/png"));
      if (i % 10 === 9) await wait(0);
    }
    const pre = document.createElement("pre"); pre.id = "out"; pre.textContent = JSON.stringify(out); document.body.append(pre);
    return;
  }
  const frames: number[] = (W.__frames = []);
  let last = 0;
  const tick = (ts: number) => {
    const el = (ts - w0) / 1000;
    client.frame(feed(el));
    if (W.__ready) { if (last) frames.push(ts - last); last = ts; }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  await wait(warm * 1000);
  W.__ready = true;
}
run().catch((e) => { const pre = document.createElement("pre"); pre.id = "out"; pre.textContent = JSON.stringify({ error: String(e) }); document.body.append(pre); W.__error = String(e); });
