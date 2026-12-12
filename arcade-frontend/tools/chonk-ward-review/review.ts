// Chonk Sticks step 8 review shots (docs/art/chonk-sticks.md "Review images"): recordings of the real server game
// (record.py) replayed through the real client (chonk.ts), every 60 Hz frame, at the game camera (the play area of a
// 1280x720 or 1920x1080 window). Out: frame strips (crops round one orc, one frame per 0.5 s or 1/15 s), 2x crops and
// full frames as PNG data URLs; scene=perf: fps with 10 shielded orcs (run under a CPU throttle) + ward ms/frame.
//
// Run: python3 record.py .out; copy the private warrok game LOD to .out/art/warrok.glb (gitignored); start the
// arcade-frontend dev server; node save.mjs <base url> <out dir>.
import * as THREE from "three";
import chonk from "../../src/games/chonk";
import { SITE_HEADER_H, chonkFit } from "../../src/games/chonkFitLogic";
import { Wards } from "../../src/games/chonkShieldLogic";

THREE.DefaultLoadingManager.setURLModifier((u) => u.replace(/^\/art\/characters\/game\//, "/tools/chonk-ward-review/.out/art/"));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const q = new URLSearchParams(location.search);
const scene = q.get("scene") ?? "ward", size = Number(q.get("size") ?? 720);
const winW = size === 1080 ? 1920 : 1280, winH = size === 1080 ? 1080 : 720;
const canvas = document.getElementById("game") as HTMLCanvasElement;
const wrap = document.getElementById("wrap")!; // the page under the site header, as in the launcher; the HUD sizes the canvas
wrap.style.width = `${winW}px`; wrap.style.height = `${winH - SITE_HEADER_H}px`;
const T0 = 100_000, at = (t: number) => T0 + t * 1000;
const out: Record<string, string> = {};

type Crop = { name: string; t: number; who: (g: any) => { x: number; y: number } | null; w: number; h: number; scale: number };
type Strip = { name: string; times: number[]; rows: { label: string; who: (g: any) => { x: number; y: number } | null }[]; w: number; h: number };

const orc = (id: string) => (g: any) => g.chonks.find((c: any) => c.id === id) ?? null;
const hookOf = (o: string) => (g: any) => g.hooks.find((h: any) => h.o === o) ?? null;
const range = (a: number, b: number, step: number) => { const r: number[] = []; for (let t = a; t <= b + 1e-6; t += step) r.push(+t.toFixed(4)); return r; };

async function replay(name: string, strips: Strip[], crops: Crop[], fulls: { name: string; t: number }[]) {
  const data = await (await fetch(`/tools/chonk-ward-review/.out/${name}.json`)).json();
  const g2 = canvas.getContext("2d")!;
  const client = chonk({ canvas, g2, hud: document.getElementById("hud")!, send: () => {}, meId: "watch", role: "watcher", toast: () => {} });
  const snaps: any[] = data.snaps;
  // warm-up: the first state and frames load the orcs (real time) before the replay runs
  client.state(structuredClone(snaps[0].g), [], data.static, at(0));
  for (let k = 0; k < 40; k++) { client.frame(at(0) + 1); await wait(200); }
  const shots = new Map<number, HTMLCanvasElement[]>(); // per strip time: a copy of the canvas
  const want = new Set<number>([...strips.flatMap((s) => s.times), ...crops.map((c) => c.t), ...fulls.map((f) => f.t)]);
  const times = [...want].sort((a, b) => a - b);
  let ti = 0, last: any = snaps[0].g;
  const lastAt = new Map<number, any>();
  for (let i = 0; i < snaps.length; i++) {
    const s = snaps[i], next = snaps[i + 1]?.t ?? s.t + 1 / 30;
    client.state(structuredClone(s.g), s.fx, undefined, at(s.t));
    last = s.g;
    for (let ft = s.t; ft < next - 1e-6; ft += 1 / 60) {
      client.frame(at(ft));
      while (ti < times.length && ft + 1 / 60 > times[ti]) {
        await wait(20);
        client.frame(at(ft));
        const copy = document.createElement("canvas"); copy.width = canvas.width; copy.height = canvas.height;
        copy.getContext("2d")!.drawImage(canvas, 0, 0);
        shots.set(times[ti], [copy]); lastAt.set(times[ti], last);
        ti++;
      }
    }
    if (i % 30 === 0) await wait(0);
  }
  client.destroy();
  const f = chonkFit(canvas.clientWidth, canvas.clientHeight, snaps[0].g.w, snaps[0].g.h), dpr = canvas.width / canvas.clientWidth; // the HUD sizes the play area
  const toPx = (p: { x: number; y: number }) => [(f.ox + p.x * f.s) * dpr, (f.oy + p.y * f.s) * dpr];
  for (const s of strips) {
    const cell = [s.w * f.s * dpr, s.h * f.s * dpr];
    const strip = document.createElement("canvas");
    strip.width = Math.ceil(cell[0] * s.times.length); strip.height = Math.ceil((cell[1] + 18) * s.rows.length);
    const sg = strip.getContext("2d")!;
    sg.fillStyle = "#000"; sg.fillRect(0, 0, strip.width, strip.height);
    s.rows.forEach((row, ri) => s.times.forEach((t, k) => {
      const p = row.who(lastAt.get(t)); const im = shots.get(t)![0];
      if (!p) return;
      const [px, py] = toPx(p);
      sg.drawImage(im, px - cell[0] / 2, py - cell[1] * 0.62, cell[0], cell[1], k * cell[0], ri * (cell[1] + 18) + 18, cell[0], cell[1]);
      sg.fillStyle = "#fff"; sg.font = "11px monospace"; sg.fillText(k ? t.toFixed(2) : `${row.label} ${t.toFixed(2)}`, k * cell[0] + 3, ri * (cell[1] + 18) + 13);
    }));
    out[s.name] = strip.toDataURL("image/png");
  }
  for (const c of crops) {
    const p = c.who(lastAt.get(c.t)); const im = shots.get(c.t)![0];
    if (!p) continue;
    const [px, py] = toPx(p), w = c.w * f.s * dpr, h = c.h * f.s * dpr;
    const cv = document.createElement("canvas"); cv.width = Math.round(w * c.scale); cv.height = Math.round(h * c.scale);
    const cg = cv.getContext("2d")!; cg.imageSmoothingEnabled = false;
    cg.drawImage(im, px - w / 2, py - h / 2, w, h, 0, 0, cv.width, cv.height);
    out[c.name] = cv.toDataURL("image/png");
  }
  for (const fl of fulls) out[fl.name] = shots.get(fl.t)![0].toDataURL("image/png");
}

async function perf() {
  // fps: the client live (rAF) with 10 shielded orcs standing (the ward recording's first 1.9 s, looped), 4 s
  const data = await (await fetch(`/tools/chonk-ward-review/.out/ward.json`)).json();
  const g2 = canvas.getContext("2d")!;
  const client = chonk({ canvas, g2, hud: document.getElementById("hud")!, send: () => {}, meId: "watch", role: "watcher", toast: () => {} });
  const snaps: any[] = data.snaps.slice(0, 57);
  client.state(structuredClone(snaps[0].g), [], data.static, performance.now());
  for (let k = 0; k < 30; k++) { client.frame(performance.now()); await wait(200); }
  const frames: number[] = [];
  await new Promise<void>((done) => {
    const t0 = performance.now(); let si = 0, sent = t0;
    const loop = (now: number) => {
      while (now - sent >= 1000 / 30) { const s = snaps[si++ % snaps.length]; { const g = structuredClone(s.g); for (const c of g.chonks) c.sh = 4; client.state(g, [], undefined, now); }; sent += 1000 / 30; }
      const a = performance.now(); client.frame(now); frames.push(performance.now() - a);
      if (now - t0 < 4000) requestAnimationFrame(loop); else done();
    };
    requestAnimationFrame(loop);
  });
  client.destroy();
  // the ward alone: 10 wards a frame on a real canvas with real baked images, 1000 frames
  const w = new Wards(), cv = document.createElement("canvas"); cv.width = 1920; cv.height = 1080;
  const g = cv.getContext("2d")!, ids = Array.from({ length: 10 }, (_, i) => ({ id: `o${i}`, sh: 5 }));
  w.update(ids, 0);
  for (let f = 0; f < 24; f++) for (const o of ids) w.draw(g, o.id, 100, 0, 60, 26, 1.6, f * 125); // bake first
  const t = performance.now();
  for (let f = 0; f < 1000; f++) ids.forEach((o, i) => w.draw(g, o.id, 100 + i * 150, 300, 360, 26, 1.6, f * 16));
  const wardMs = (performance.now() - t) / 1000;
  const sorted = [...frames].sort((a, b) => a - b);
  return { frames: frames.length, fps: +(frames.length / 4).toFixed(1), frameMsMedian: +sorted[sorted.length >> 1].toFixed(2),
    frameMsP95: +sorted[Math.floor(sorted.length * 0.95)].toFixed(2), wardMsPerFrame10: +wardMs.toFixed(4), bakes: w.bakes };
}

async function run() {
  const S = size;
  if (scene === "perf") { (window as any).__perf = await perf(); show({ perf: (window as any).__perf }); return; }
  if (scene === "ward") {
    const rows = [{ label: "left p0", who: orc("p0") }, { label: "right p1", who: orc("p1") }];
    await replay("ward", [
      { name: `ward${S}_full_strip`, times: range(0.2, 5.2, 0.5), rows, w: 110, h: 150 },
      { name: `ward${S}_flicker_strip`, times: range(4.0, 5.07, 1 / 15), rows, w: 110, h: 150 },
      { name: `ward${S}_pop_strip`, times: range(1.95, 2.45, 1 / 15), rows: [{ label: "left p2", who: orc("p2") }, { label: "right p3", who: orc("p3") }], w: 110, h: 150 },
    ], [
      { name: `ward${S}_right_bank_2x`, t: 2.6, who: (g) => { const a = orc("p1")(g), b = orc("p3")(g); return a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a; }, w: 220, h: 220, scale: 2 },
    ], [{ name: `ward${S}_frame_t1`, t: 1.0 }, { name: `ward${S}_frame_t2.6`, t: 2.6 }]);
  } else {
    const hk = scene; // hook_base | hook_cap
    await replay(hk, [], [
      { name: `${hk}${S}_river_near_orc_2x`, t: 0.34, who: hookOf("a"), w: 260, h: 200, scale: 2 },
      { name: `${hk}${S}_river_2x`, t: 0.6, who: hookOf("a"), w: 220, h: 180, scale: 2 },
      { name: `${hk}${S}_grass_2x`, t: 0.88, who: hookOf("a"), w: 220, h: 180, scale: 2 },
      { name: `${hk}${S}_grass_left_2x`, t: 1.54, who: hookOf("b"), w: 220, h: 180, scale: 2 },
      { name: `grass${S}_2x`, t: 0.1, who: () => ({ x: 250, y: 520 }), w: 220, h: 140, scale: 2 },
    ], [{ name: `${hk}${S}_frame_river`, t: 0.6 }]);
  }
  show(out);
}
function show(r: unknown) { (window as any).__review = r; const pre = document.createElement("pre"); pre.id = "out"; pre.textContent = JSON.stringify(r); document.body.append(pre); }
run().catch((e) => show({ error: String(e?.stack ?? e) }));
