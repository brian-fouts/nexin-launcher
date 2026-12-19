#!/usr/bin/env node
// Een's frame bench and motion capture (tech docs/tech/een.md F6, plan step 5/6). Opens /een?bench (the real client
// on the heaviest table: 25-card hand, 3 x 25 backs, discard, pile; a scripted loop of deal, draws, plays, a stack, a
// Wild and a Catch) in the Mac's headless Chrome (always muted), 1280x800 at dpr 2:
//   1. renderer.info (calls, triangles, textures) and render/skip counts (window.__eenPerf);
//   2. a 10 s Performance trace at 4x CPU throttle: animation-frame task times, GC pauses (F1, F4);
//   3. --out <dir>: the trace JSON, screenshots of held steps, a screencast of one loop (JPEG frames) and a WebM of the
//      table canvas (MediaRecorder) for the art-director's in-motion review.
// Under 1 minute in all. No dependencies: CDP over --remote-debugging-pipe (Node 16 ok).
//
// Usage: node scripts/een-bench.mjs [--url http://localhost:5300/een?bench] [--out dir] [--throttle 4] [--secs 10]
import { spawnSync as harnessSpawn } from "node:child_process";
import { realpathSync as harnessReal } from "node:fs";
import { fileURLToPath as harnessPath, pathToFileURL as harnessUrl } from "node:url";
if (process.argv[1] && import.meta.url === harnessUrl(harnessReal(process.argv[1])).href && !process.env.NEXIN_HARNESS) { // under scripts/harness.sh: no Chrome, profile or temp file outlives this script
  const h = harnessPath(new URL("../../scripts/harness.sh", import.meta.url));
  process.exit(harnessSpawn(h, ["--max", "10m", "--", process.execPath, ...process.execArgv, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const base = arg("url", "http://localhost:5300/een?bench"), out = arg("out", null);
const secs = Number(arg("secs", 10)), throttle = Number(arg("throttle", 4));
if (out) mkdirSync(out, { recursive: true });

/** [requirement, label, value, limit] (tech F1-F5): all "max". */
const LIMITS = [
  ["F2", "draw calls", (r) => r.info.calls, 30],
  ["F2", "triangles", (r) => r.info.triangles, 5000],
  ["F1", "animation frame p95 ms (4x)", (r) => r.trace.frameP95, 33],
  ["F4", "longest GC pause ms", (r) => r.trace.gcMax, 5],
];

const prof = mkdtempSync(join(tmpdir(), "een-bench-"));
const chrome = spawn(CHROME, ["--headless=new", "--mute-audio", "--remote-debugging-pipe", "--no-first-run", "--no-default-browser-check",
  `--user-data-dir=${prof}`, "--window-size=1280,800", "--autoplay-policy=no-user-gesture-required", "about:blank"],
{ stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
chrome.stderr.on("data", () => {});
const pipeOut = chrome.stdio[3], pipeIn = chrome.stdio[4];
let nextId = 1, buf = "";
const waiting = new Map(), listeners = [];
pipeIn.on("data", (d) => {
  buf += d.toString("utf8");
  let i;
  while ((i = buf.indexOf("\0")) >= 0) {
    const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    if (m.id && waiting.has(m.id)) { const [ok, ko] = waiting.get(m.id); waiting.delete(m.id); m.error ? ko(new Error(JSON.stringify(m.error))) : ok(m.result); }
    else if (m.method) for (const f of listeners) f(m);
  }
});
const send = (method, params = {}, sessionId) => new Promise((ok, ko) => {
  const id = nextId++;
  waiting.set(id, [ok, ko]);
  pipeOut.write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + "\0");
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const consoleErrors = []; // V2: shader compile errors (three logs them with console.error), exceptions
listeners.push((m) => {
  if (m.method === "Runtime.consoleAPICalled" && (m.params.type === "error" || m.params.type === "warning")) {
    consoleErrors.push(m.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 300));
  } else if (m.method === "Runtime.exceptionThrown") consoleErrors.push(String(m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text).slice(0, 300));
});
const r2 = (v) => Math.round(v * 100) / 100;

async function open(url, sessionCb, metrics = { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false }) {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => send(m, p, sessionId);
  await s("Page.enable");
  await s("Runtime.enable");
  await s("Emulation.setDeviceMetricsOverride", metrics);
  if (sessionCb) sessionCb(sessionId);
  await s("Page.navigate", { url });
  const evalJs = async (expr) => (await s("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true })).result.value;
  for (let i = 0; i < 100 && !(await evalJs("!!(window.__eenPerf && window.__eenPerf.calls)")); i++) await sleep(100);
  return { s, evalJs, sessionId, targetId };
}

/** Phone HUD (art review round 1): at 360 and 390 px wide every bottom tile and every top-bar readout is on screen. */
async function phoneHud(width, height) {
  const pg = await open(base.replace("bench", "bench&step=4"), undefined, { width, height, deviceScaleFactor: 3, mobile: true });
  await sleep(1500);
  if (process.env.PROBE_JS) { await pg.evalJs(process.env.PROBE_JS); await sleep(300); } // layout experiments (dev only)
  if (process.env.PROBE_SHOT) writeFileSync(`${process.env.PROBE_SHOT}-${width}.png`, Buffer.from((await pg.s("Page.captureScreenshot", { format: "png" })).data, "base64"));
  const res = await pg.evalJs(`(() => { const W = innerWidth, r = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.right), Math.round(b.width)]; };
    const tiles = [...document.querySelectorAll(".cmdtile")].map(r), slots = [...document.querySelectorAll(".hud-res-slot")].map((e) => [e.className.split(" ")[1], ...r(e), getComputedStyle(e).display]);
    const top = [...document.querySelector(".hud-top").children].map((e) => [e.className.split(" ")[0], ...r(e), getComputedStyle(e).display]);
    const bad = [...tiles.filter((t) => t[0] < 0 || t[1] > W), ...slots.filter((t) => t[4] === "none" || t[3] < 20 || t[1] < 0 || t[2] > W)];
    return { W, tiles, slots, top, bad: bad.length }; })()`);
  await send("Target.closeTarget", { targetId: pg.targetId });
  return res;
}

/** Screencasts a page from its first paint (frames `<prefix>-NNNN.jpg`) for `ms`; `shot` also saves `<prefix>.png`. */
async function clip(url, ms, prefix, metrics, shot = false) {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => send(m, p, sessionId);
  let n = 0;
  listeners.push((ev) => {
    if (ev.sessionId !== sessionId || ev.method !== "Page.screencastFrame") return;
    writeFileSync(join(out, `${prefix}-${String(n++).padStart(4, "0")}.jpg`), Buffer.from(ev.params.data, "base64"));
    void send("Page.screencastFrameAck", { sessionId: ev.params.sessionId }, sessionId);
  });
  await s("Page.enable"); await s("Runtime.enable");
  await s("Emulation.setDeviceMetricsOverride", metrics);
  await s("Page.startScreencast", { format: "jpeg", quality: 80, maxWidth: metrics.width * 2, maxHeight: metrics.height * 2, everyNthFrame: 1 });
  await s("Page.navigate", { url });
  await sleep(ms);
  await s("Page.stopScreencast");
  if (shot) writeFileSync(join(out, `${prefix}.png`), Buffer.from((await s("Page.captureScreenshot", { format: "png" })).data, "base64"));
  await send("Target.closeTarget", { targetId });
  return n;
}

async function trace(s, sessionId) {
  const events = [];
  let done;
  const finished = new Promise((r) => { done = r; });
  listeners.push((m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === "Tracing.dataCollected") events.push(...m.params.value);
    if (m.method === "Tracing.tracingComplete") done();
  });
  await s("Tracing.start", { traceConfig: { includedCategories: ["devtools.timeline", "v8", "disabled-by-default-devtools.timeline"] }, transferMode: "ReportEvents" });
  await sleep(secs * 1000);
  await s("Tracing.end");
  await finished;
  const dur = (names) => events.filter((e) => names.includes(e.name) && e.ph === "X" && e.dur).map((e) => e.dur / 1000).sort((a, b) => a - b);
  const frames = dur(["FireAnimationFrame"]), gc = dur(["MajorGC", "MinorGC", "V8.GCScavenger", "V8.GCFinalizeMC"]);
  const pick = (a, q) => a.length ? r2(a[Math.min(a.length - 1, Math.ceil(q * a.length) - 1)]) : 0;
  return { events, stats: { rafCallbacks: frames.length, frameP50: pick(frames, 0.5), frameP95: pick(frames, 0.95), frameMax: pick(frames, 1), gcCount: gc.length, gcMax: pick(gc, 1) } };
}

async function main() {
  // 1 + 2: the looping bench at 4x
  const a = await open(base);
  await sleep(6000); // warm-up past load: V8's memory reducer runs one major GC a few seconds after load (frees ~0.2 MB)
  const info = await a.evalJs("({ ...window.__eenPerf, ms: undefined })");
  await a.s("Emulation.setCPUThrottlingRate", { rate: throttle });
  const before = await a.evalJs("({ r: __eenPerf.renders, k: __eenPerf.skipped })");
  const t = await trace(a.s, a.sessionId);
  const after = await a.evalJs("({ r: __eenPerf.renders, k: __eenPerf.skipped, ms: __eenPerf.ms.slice() })");
  await a.s("Emulation.setCPUThrottlingRate", { rate: 1 });
  const ms = after.ms.sort((x, y) => x - y);
  const r = {
    url: base, throttle, secs,
    info: { calls: info.calls, triangles: info.triangles, textures: info.textures },
    trace: t.stats,
    renders: after.r - before.r, skipped: after.k - before.k,
    renderMsP50: r2(ms[Math.floor(ms.length / 2)] ?? 0), renderMsP95: r2(ms[Math.ceil(0.95 * ms.length) - 1] ?? 0),
  };
  if (out) writeFileSync(join(out, "een-trace.json"), JSON.stringify({ traceEvents: t.events }));
  await send("Target.closeTarget", { targetId: a.targetId });

  // idle: a held step renders nothing (F5)
  const idle = await open(base.replace("bench", "bench&step=9"));
  r.idleSeries = []; // renders, sampled every 0.5 s from load: settles once the deal lands
  for (let i = 0; i < 6; i++) { r.idleSeries.push(await idle.evalJs("__eenPerf.renders")); await sleep(500); }
  const i0 = await idle.evalJs("__eenPerf.renders");
  const h0 = (await idle.s("Runtime.getHeapUsage")).usedSize;
  await sleep(2000);
  r.idleRenders2s = (await idle.evalJs("__eenPerf.renders")) - i0;
  r.idleHeapKb2s = Math.round(((await idle.s("Runtime.getHeapUsage")).usedSize - h0) / 1024); // F4: frames allocate ~0
  if (out) for (const step of [0, 4, 7, 9]) {
    await idle.s("Page.navigate", { url: base.replace("bench", `bench&step=${step}`) });
    await sleep(1500);
    const { data } = await idle.s("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(out, `een-step${step}.png`), Buffer.from(data, "base64"));
  }
  await send("Target.closeTarget", { targetId: idle.targetId });

  // 3: motion: one loop of the script as a screencast + a WebM of the table canvas
  if (out) {
    let sid = "";
    let n = 0;
    const m = await open(base.replace("bench", "bench&every=1200"), (id) => { sid = id; });
    listeners.push((ev) => {
      if (ev.sessionId !== sid || ev.method !== "Page.screencastFrame") return;
      writeFileSync(join(out, `motion-${String(n++).padStart(4, "0")}.jpg`), Buffer.from(ev.params.data, "base64"));
      void send("Page.screencastFrameAck", { sessionId: ev.params.sessionId }, sid);
    });
    await m.evalJs(`(() => { const c = document.querySelector("canvas"); const rec = new MediaRecorder(c.captureStream(30), { mimeType: "video/webm" });
      window.__rec = { chunks: [], rec }; rec.ondataavailable = (e) => window.__rec.chunks.push(e.data); rec.start(); return true; })()`);
    await m.s("Page.startScreencast", { format: "jpeg", quality: 80, maxWidth: 1280, maxHeight: 800, everyNthFrame: 2 });
    await sleep(14_000); // one loop: 11 steps x 1.2 s
    await m.s("Page.stopScreencast");
    const webm = await m.evalJs(`new Promise((ok) => { window.__rec.rec.onstop = async () => { const b = new Blob(window.__rec.chunks, { type: "video/webm" });
      const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); ok(btoa(s)); }; window.__rec.rec.stop(); })`);
    writeFileSync(join(out, "een-motion.webm"), Buffer.from(webm, "base64"));
    r.motionFrames = n;
  }

  // 4: review clips (art-director round 1): the opening deal from a blank page, and a phone (390 x 844, four seats)
  if (out) {
    r.dealFrames = await clip(base.replace("bench", "bench&every=600000"), 3500, "deal", { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false });
    r.phoneFrames = await clip(base.replace("bench", "bench&every=1200"), 15_000, "phone", { width: 390, height: 844, deviceScaleFactor: 3, mobile: true }, true);
  }

  const checks = LIMITS.map(([p, label, f, lim]) => ({ p, label, value: f(r), lim, ok: f(r) <= lim }));
  // the /een?cards gallery shares the card shader: it must still draw (verifier 2026-12-19: a mid-line #include drew none)
  const gal = await open(base.replace(/\?bench.*/, "?cards&view=table"));
  for (let i = 0; i < 50 && !(await gal.evalJs("!!window.__eenGallery")); i++) await sleep(100);
  await sleep(800);
  r.gallery = await gal.evalJs("window.__eenGallery && { cards: __eenGallery.cards, calls: __eenGallery.calls }");
  if (out) writeFileSync(join(out, "een-gallery-table.png"), Buffer.from((await gal.s("Page.captureScreenshot", { format: "png" })).data, "base64"));
  await send("Target.closeTarget", { targetId: gal.targetId });
  checks.push({ p: "V2", label: "gallery draws cards", value: r.gallery?.cards ?? 0, lim: 1, min: true, ok: (r.gallery?.cards ?? 0) > 0 && (r.gallery?.calls ?? 0) > 0 });
  for (const [pw, ph] of [[360, 780], [390, 844]]) {
    const hud = await phoneHud(pw, ph); (r.phoneHud ??= {})[pw] = hud;
    checks.push({ p: "V2", label: `phone ${pw} px: HUD tiles/readouts off screen or hidden`, value: hud.bad, lim: 0, ok: hud.bad === 0 });
  }
  r.consoleErrors = consoleErrors.slice(0, 10);
  checks.push({ p: "V2", label: "console errors and warnings", value: consoleErrors.length, lim: 0, ok: consoleErrors.length === 0 });
  checks.push({ p: "F5", label: "renders while idle (2 s)", value: r.idleRenders2s, lim: 0, ok: r.idleRenders2s === 0 });
  console.log(JSON.stringify(r, null, 1));
  for (const c of checks) console.log(`${c.ok ? "ok  " : "FAIL"} ${c.p} ${c.label}: ${c.value} (${c.min ? "min" : "max"} ${c.lim})`);
  return checks.every((c) => c.ok) ? 0 : 1;
}

let code = 2;
try { code = process.argv.includes("--phone-hud") ? await (async () => { for (const w of [360, 390]) console.log(JSON.stringify(await phoneHud(w, w === 360 ? 780 : 844))); return 0; })() : await main(); } catch (e) { console.error(e); }
chrome.kill();
await sleep(300);
try { rmSync(prof, { recursive: true, force: true }); } catch { /* chrome may still hold it */ }
process.exit(code);
