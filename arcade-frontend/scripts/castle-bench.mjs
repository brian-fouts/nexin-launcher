#!/usr/bin/env node
// Castle Squabble's frame bench (docs/arcade/castle-squabble.md "Performance", P1): opens the bench scene (?bench=1:
// 400 units, 120 buildings, both castles burning) in the Mac's headless Chrome (always muted), CPU throttled 4x over
// CDP, 1280x800, and prints window.__castlePerf averaged over 10 s. Exits non-zero when a P2-P8 limit fails.
// No dependencies (runs on Node 16): CDP over --remote-debugging-pipe.
//
// Usage: node scripts/castle-bench.mjs [--url http://localhost:5300/castle-squabble?bench=1] [--secs 10] [--warm 45]
//        [--throttle 4] [--dpr 2] [--zoom map|game] [--castle 0..1] [--shot out.png] [--only P2,P3] [--swiftshader] [--json] [--probe expr.js] [--switch]
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
if (!process.env.NEXIN_HARNESS) { // under scripts/harness.sh: no Chrome, profile or temp file outlives this script
  const h = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "scripts", "harness.sh");
  process.exit(spawnSync(h, ["--max", "30m", "--", process.execPath, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}

const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const flag = (k) => process.argv.includes(`--${k}`);
const zoom = arg("zoom", "map");
const url = arg("url", "http://localhost:5300/castle-squabble?bench=1") + (zoom === "game" ? "&zoom=game" : "") + (arg("castle", null) ? `&castle=${arg("castle")}` : "");
const secs = Number(arg("secs", 10)), warm = Number(arg("warm", 45)), throttle = Number(arg("throttle", 4));
const dpr = Number(arg("dpr", 2)), shot = arg("shot", null), only = arg("only", null)?.split(",") ?? null;

// ---------------------------------------------------------------------------------------------------- the limits
/** [requirement, label, value from the result, max] (docs "Performance" P2-P8). */
export const LIMITS = [
  ["P2", "total ms", (r) => r.ms.total, 33], ["P2", "p95 frame ms", (r) => r.p95, 50],
  ["P2", "logic ms", (r) => r.ms.logic, 3], ["P2", "units ms", (r) => r.ms.units, 4], ["P2", "castles ms", (r) => r.ms.castles, 1],
  ["P2", "fx ms", (r) => r.ms.fx, 3], ["P2", "canvas2d ms", (r) => r.ms.canvas2d, 5], ["P2", "gl ms", (r) => r.ms.gl, 8],
  ["P2", "ui ms", (r) => r.ms.ui, 2], ["P2", "draw calls", (r) => r.calls, 150], ["P2", "triangles", (r) => r.tris, 300000],
  ["P3", "castle calls", (r) => r.groupCalls.castles ?? 0, 10],
  ["P4", "sprite MB", (r) => r.spriteMB, 48],
  ["P4", "sprites live over 13x2 + composites in use", (r) => r.spritesLive - (r.spritesInUse ?? r.spritesLive), 26],
  ["P5", "units + wagons + fx calls (P5 12 + P7 14)", (r) => r.groupCalls.units ?? 0, 26],
  ["P4", "building re-bakes in the measured window (the 13-bake cache does not churn; new levels bake once)", (r) => (r.switches ? 0 : r.rebakes ?? 0), 0],
  ["P4", "re-bakes per zoom switch (--switch: ZOOM_REBAKES)", (r) => Math.max(0, ...(r.switches ?? []).map((x) => x.rebakes)), 13],
  ["P2", "p95 frame ms over the 5 s after a zoom switch (--switch)", (r) => Math.max(0, ...(r.switches ?? []).map((x) => x.p95)), 50],
  ["P8", "WebGL contexts", (r) => r.glContexts, 3], ["P8", "heap growth MB/s", (r) => r.heapMBps, 1],
];

// ---------------------------------------------------------------------------------------------------- CDP over a pipe
const prof = mkdtempSync(join(tmpdir(), "castle-bench-"));
const chromeArgs = ["--headless=new", "--mute-audio", "--remote-debugging-pipe", "--no-first-run", "--no-default-browser-check",
  `--user-data-dir=${prof}`, "--window-size=1280,800", "--enable-precise-memory-info", "--autoplay-policy=no-user-gesture-required",
  ...(flag("swiftshader") ? ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : []), "about:blank"];
const chrome = spawn(CHROME, chromeArgs, { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
chrome.stderr.on("data", () => {});
const out = chrome.stdio[3], inp = chrome.stdio[4];
let nextId = 1, buf = "";
const waiting = new Map();
inp.on("data", (d) => {
  buf += d.toString("utf8");
  let i;
  while ((i = buf.indexOf("\0")) >= 0) {
    const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    if (m.id && waiting.has(m.id)) { const [ok, ko] = waiting.get(m.id); waiting.delete(m.id); m.error ? ko(new Error(JSON.stringify(m.error))) : ok(m.result); }
  }
});
const send = (method, params = {}, sessionId) => new Promise((ok, ko) => {
  const id = nextId++;
  waiting.set(id, [ok, ko]);
  out.write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + "\0");
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => send(m, p, sessionId);
  const evalJs = async (expr, awaitPromise = false) => (await s("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise })).result.value;
  await s("Page.enable");
  await s("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: dpr, mobile: false });
  await s("Page.navigate", { url });
  // warm-up, unthrottled (45 s: one bake a frame fills 130 levels x 2 team layers past the 13-bake cache, ~30 s): models
  // load, every building sprite bakes, corpses pile up to their steady ~30
  const t0 = Date.now();
  while (Date.now() - t0 < warm * 1000) await sleep(500);
  const gl = await evalJs(`(() => { const c = new OffscreenCanvas(1, 1).getContext("webgl2"); const e = c && c.getExtension("WEBGL_debug_renderer_info"); return e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : "?"; })()`);
  await s("Emulation.setCPUThrottlingRate", { rate: throttle });
  await sleep(2000);
  const heap0 = await evalJs("performance.memory.usedJSHeapSize");
  await evalJs("window.__castleFrames.length = 0"); // (the counters' own array: 1200 at most, > 10 s at 60 fps)
  const samples = [];
  const bakes0 = await evalJs("window.__castlePerf?.bakes ?? 0"), rebakes0 = await evalJs("window.__castlePerf?.rebakes ?? 0");
  const m0 = Date.now(), sample = async () => samples.push(await evalJs("JSON.parse(JSON.stringify(window.__castlePerf))"));
  const p95of = (xs) => { const o = [...xs].sort((a, b) => a - b); return Math.round((o[Math.min(o.length - 1, Math.ceil(0.95 * o.length) - 1)] ?? 0) * 100) / 100; };
  let ivs = [], switches = null;
  if (flag("switch")) {
    // --switch (CTO L3): the measured window is two zoom switches, the other zoom then back, 5 s after each
    switches = [];
    for (const to of [zoom === "game" ? "map" : "game", zoom]) {
      const rb0 = await evalJs("window.__castlePerf?.rebakes ?? 0");
      await evalJs("window.__castleFrames.length = 0");
      await evalJs(`window.__castleBench.setZoom(${JSON.stringify(to)})`);
      for (let i = 0; i < 5; i++) { await sleep(1000); await sample(); }
      const fr = await evalJs("window.__castleFrames.slice()");
      ivs = ivs.concat(fr);
      switches.push({ to, p95: p95of(fr), rebakes: (samples[samples.length - 1].rebakes ?? 0) - rb0 });
    }
  } else {
    for (let i = 0; i < secs; i++) { await sleep(1000); await sample(); }
    ivs = await evalJs("window.__castleFrames.slice()");
  }
  const heap1 = await evalJs("performance.memory.usedJSHeapSize"), dur = (Date.now() - m0) / 1000;
  await s("Emulation.setCPUThrottlingRate", { rate: 1 });
  if (shot) {
    const { data } = await s("Page.captureScreenshot", { format: "png" });
    writeFileSync(shot, Buffer.from(data, "base64"));
  }
  // --probe <file.js>: an expression run in the page after the measurement, its value (awaited if a promise) printed
  if (arg("probe", null)) console.log("probe:", JSON.stringify(await evalJs(readFileSync(arg("probe"), "utf8"), true)));
  const mean = (f) => samples.reduce((a, x) => a + (f(x) ?? 0), 0) / samples.length;
  const r2 = (v) => Math.round(v * 100) / 100;
  const last = samples[samples.length - 1];
  const sorted = [...ivs].sort((a, b) => a - b);
  const r = {
    url, gl, throttle, dpr, secs: r2(dur), frames: ivs.length, fps: r2(ivs.length / dur),
    p95: r2(sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)] ?? 0),
    ms: Object.fromEntries(Object.keys(last.ms).map((k) => [k, r2(mean((x) => x.ms[k]))])),
    calls: r2(mean((x) => x.calls)), tris: Math.round(mean((x) => x.tris)),
    groupCalls: Object.fromEntries(Object.keys(last.groupCalls).map((k) => [k, r2(mean((x) => x.groupCalls[k]))])),
    spritesLive: last.spritesLive, spritesInUse: last.spritesInUse, spriteMB: last.spriteMB, spriteBaseMB: last.spriteBaseMB, spriteStep: last.spriteStep, glContexts: last.glContexts,
    bakes: (last.bakes ?? 0) - bakes0, rebakes: (last.rebakes ?? 0) - rebakes0, bakes10s: last.bakes10s, levelsInUse: last.levelsInUse,
    heapMB: r2(heap1 / 1048576), heapMBps: r2((heap1 - heap0) / 1048576 / dur),
    ...(switches ? { switches } : {}),
  };
  const checks = LIMITS.filter(([p]) => !only || only.includes(p)).map(([p, label, f, max]) => ({ p, label, value: f(r), max, ok: f(r) <= max }));
  if (flag("json")) console.log(JSON.stringify({ result: r, checks }));
  else {
    console.log(JSON.stringify(r, null, 1));
    for (const c of checks) console.log(`${c.ok ? "ok  " : "FAIL"} ${c.p} ${c.label}: ${c.value} (max ${c.max})`);
  }
  return checks.every((c) => c.ok) ? 0 : 1;
}

let code = 2;
try { code = await main(); } catch (e) { console.error(e); }
chrome.kill();
await sleep(300);
try { rmSync(prof, { recursive: true, force: true }); } catch { /* chrome may still hold it */ }
process.exit(code);
