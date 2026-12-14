#!/usr/bin/env node
// Shroom World frame bench + look shots (plan docs/feedback-2026-12-13.md step 1, SW3, A8). Drives perf.ts (index.html)
// in the Mac's headless Chrome (always --mute-audio), CDP over --remote-debugging-pipe, no dependencies.
//   node bench.mjs perf --rec L1 [--secs 10] [--throttle 1] [--w 1920 --h 1080 --dpr 1] [--json out.json]
//      FPS, frame p50/p95, and from a CPU profile: fillRect self time and the Shroom 2D draw (inclusive) per frame.
//      --cpu2d: 2D canvas on the CPU (--disable-accelerated-2d-canvas), as on machines where Chrome does not
//      accelerate canvas (the player's profile: fillRect on the CPU).
//   node bench.mjs shot --rec L1 --trip 0 [--t 6] [--n 1] [--fps 30] [--warm 8] [--half] --out <prefix>   (screenshots of the page, all layers: <prefix>-<i>.png, --half: half-size .jpg)
// Needs the arcade-frontend dev server (default --url http://localhost:5300).
import { spawnSync as harnessSpawn } from "node:child_process";
import { realpathSync as harnessReal } from "node:fs";
import { fileURLToPath as harnessPath, pathToFileURL as harnessUrl } from "node:url";
if (process.argv[1] && import.meta.url === harnessUrl(harnessReal(process.argv[1])).href && !process.env.NEXIN_HARNESS) { // under scripts/harness.sh: no Chrome, profile or temp file outlives this script
  const h = harnessPath(new URL("../../../scripts/harness.sh", import.meta.url));
  process.exit(harnessSpawn(h, ["--max", "2h", "--", process.execPath, ...process.execArgv, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const cmd = process.argv[2];
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const base = arg("url", "http://localhost:5300"), rec = arg("rec", "L1");
const W = Number(arg("w", 1920)), H = Number(arg("h", 1080)), dpr = Number(arg("dpr", 1));
/** The Shroom 2D draw (SW3): patchwork + giant mushrooms + marks/tells/fires + hazards, inclusive time. */
export const SHROOM_2D = ["drawPatchwork", "drawGiantShroom", "drawMarks", "drawTells", "drawFires", "shroomHazard2D", "drawShroom"];

/** The effects line (SW19): ground marks, tells, fires, archers' arrows (timing, landing, the 3D arrows), inclusive. */
export const EFFECTS = ["drawMarks", "drawTells", "drawFires", "shroomHazard2D", "land", "drawArrows"];

const prof = mkdtempSync(join(tmpdir(), "shroom-perf-"));
const chrome = spawn(CHROME, ["--headless=new", "--mute-audio", "--remote-debugging-pipe", "--no-first-run", "--no-default-browser-check",
  `--user-data-dir=${prof}`, `--window-size=${W},${H}`, "--use-angle=metal", "--ignore-gpu-blocklist",
  ...(process.argv.includes("--cpu2d") ? ["--disable-accelerated-2d-canvas"] : []), "about:blank"],
  { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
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
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

/** Self and inclusive ms per function name in a CPU profile (inclusive counts a name once per stack). */
function profileTimes(p) {
  const byId = new Map(p.nodes.map((n) => [n.id, n]));
  const parent = new Map();
  for (const n of p.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const self = new Map(), incl = new Map(), inclAt = new Map(); // inclAt: "fn@file" (same-named functions apart)
  for (let i = 0; i < p.samples.length; i++) {
    const dt = (p.timeDeltas[i + 1] ?? p.timeDeltas[i]) / 1000;
    let id = p.samples[i];
    const name = byId.get(id).callFrame.functionName || "(anonymous)";
    self.set(name, (self.get(name) ?? 0) + dt);
    const seen = new Set();
    for (; id !== undefined; id = parent.get(id)) {
      const cf = byId.get(id).callFrame, fn = cf.functionName;
      if (fn && !seen.has(fn)) { seen.add(fn); incl.set(fn, (incl.get(fn) ?? 0) + dt); }
      const at = `${fn}@${(cf.url ?? "").split("/").pop().split("?")[0]}`;
      if (fn && !seen.has(at)) { seen.add(at); inclAt.set(at, (inclAt.get(at) ?? 0) + dt); }
    }
  }
  const where = new Map(); // "fn <- caller:line" self ms (to find which call site a flush lands on)
  for (let i = 0; i < p.samples.length; i++) {
    const n = byId.get(p.samples[i]), par = byId.get(parent.get(n.id));
    const k = `${n.callFrame.functionName} <- ${par?.callFrame.functionName}:${(par?.callFrame.url ?? "").split("/").pop()}:${n.positionTicks ? "" : ""}${par ? par.callFrame.lineNumber + 1 : ""}`;
    where.set(k, (where.get(k) ?? 0) + (p.timeDeltas[i + 1] ?? p.timeDeltas[i]) / 1000);
  }
  return { self, incl, inclAt, where };
}

async function main() {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => send(m, p, sessionId);
  const evalJs = async (expr) => (await s("Runtime.evaluate", { expression: expr, returnByValue: true })).result.value;
  await s("Page.enable");
  await s("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: dpr, mobile: false });
  if (cmd === "perf") {
    const secs = Number(arg("secs", 10)), throttle = Number(arg("throttle", 1));
    await s("Page.navigate", { url: `${base}/tools/shroom-perf/index.html?mode=run&rec=${rec}&trip=${arg("trip", 0)}` });
    for (let k = 0; !(await evalJs("!!window.__ready")); k++) { if (k > 120 || (await evalJs("window.__error"))) throw new Error(await evalJs("window.__error") ?? "never ready"); await sleep(500); }
    await s("Emulation.setCPUThrottlingRate", { rate: throttle });
    await sleep(1500);
    await s("Profiler.enable"); await s("Profiler.setSamplingInterval", { interval: 200 }); await s("Profiler.start");
    await evalJs("window.__frames.length = 0");
    await sleep(secs * 1000);
    const frames = await evalJs("window.__frames.slice()");
    const { profile } = await s("Profiler.stop");
    const { self, incl, inclAt, where } = profileTimes(profile);
    const n = frames.length, sum = frames.reduce((a, b) => a + b, 0);
    const per = (ms) => +(ms / n).toFixed(2);
    const r = { rec, cpu2d: process.argv.includes("--cpu2d"), w: W, h: H, dpr, throttle, secs, frames: n, fps: +(1000 * n / sum).toFixed(1), p50: +pct(frames, 0.5).toFixed(1), p95: +pct(frames, 0.95).toFixed(1),
      fillRectSelfMsPerFrame: per(self.get("fillRect") ?? 0), fillRectSelfMsTotal: +(self.get("fillRect") ?? 0).toFixed(0),
      shroom2dMsPerFrame: per(SHROOM_2D.reduce((a, k) => a + (incl.get(k) ?? 0), 0)),
      parts: Object.fromEntries(SHROOM_2D.map((k) => [k, per(incl.get(k) ?? 0)])),
      effectsMsPerFrame: per(EFFECTS.reduce((a, k) => a + (incl.get(k) ?? 0), 0)),
      effects: Object.fromEntries(EFFECTS.map((k) => [k, per(incl.get(k) ?? 0)])),
      frameMsPerFrame: per(incl.get("frame") ?? 0),
      // plan step 1c (SW23): three.js update + projection = scene matrices + projection (skeletons included) + the
      // characters' Horde update (mixers); modelLayer = all of ModelLayer.render (that plus the WebGL draw calls)
      threeUpdateProjMsPerFrame: per((incl.get("updateMatrixWorld") ?? 0) + (incl.get("projectObject") ?? 0) + (inclAt.get("update@horde.ts") ?? 0)),
      modelLayerMsPerFrame: per(inclAt.get("render@modelLayer.ts") ?? 0),
      topSites: [...where].sort((a, b) => b[1] - a[1]).slice(0, Number(process.env.TOPN ?? 4)).map(([k, v]) => [k, per(v)]),
      topSelf: [...self].filter(([k]) => !k.startsWith("(")).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => [k, per(v)]) };
    console.log(JSON.stringify(r));
    if (arg("json", null)) writeFileSync(arg("json"), JSON.stringify(r, null, 1));
  } else if (cmd === "shot") {
    const prefix = arg("out", "shot");
    const n = Number(arg("n", 1)), half = process.argv.includes("--half");
    await s("Page.navigate", { url: `${base}/tools/shroom-perf/index.html?mode=shot&rec=${rec}&trip=${arg("trip", 0)}&t=${arg("t", 6)}&n=${n}&fps=${arg("fps", 30)}&warm=${arg("warm", 8)}` });
    for (let k = 0; !(await evalJs("typeof window.__shot === 'function'")); k++) { if (k > 600 || (await evalJs("window.__error"))) throw new Error(await evalJs("window.__error") ?? "never ready"); await sleep(500); }
    for (let i = 0; i < n; i++) {
      await evalJs(`window.__shot(${i})`);
      await s("Runtime.evaluate", { expression: "new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))", awaitPromise: true });
      const { data } = await s("Page.captureScreenshot", { format: half ? "jpeg" : "png", ...(half ? { quality: 90 } : {}),
        clip: { x: 0, y: 0, width: W, height: H, scale: half ? 0.5 : 1 } });
      writeFileSync(`${prefix}-${String(i).padStart(3, "0")}.${half ? "jpg" : "png"}`, Buffer.from(data, "base64"));
    }
    console.log(`${n} ${half ? "jpg" : "png"} -> ${prefix}-*`);
  } else throw new Error("usage: bench.mjs perf|shot ...");
}
main().then(() => 0, (e) => { console.error(e.message); return 1; }).then((code) => { chrome.kill(); setTimeout(() => { rmSync(prof, { recursive: true, force: true }); process.exit(code); }, 300); });
