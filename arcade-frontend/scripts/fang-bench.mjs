#!/usr/bin/env node
// Of Fire and Fang's frame bench (cto B1/L1, plan v1 step 4b): opens the bench scene (?bench=1: night, 32 torches, 24
// palisade runs, 6 vampires, 30 deer) in the Mac's headless Chrome (always muted) at 1280x800, CPU throttled 4x over
// CDP, and prints the real frame's renderer.info (draw calls, triangles, programs) and frame times. Exits non-zero
// when a limit fails. No dependencies: CDP over --remote-debugging-pipe, under scripts/harness.sh.
//
// --marks out.json: every torch pool's centre and rim point on the canvas (step 11 review overlay).
// --pools (with --shot, a bench URL with &torches=1): torch 0's ground pool measured on the screenshot against the
// art-director's firelight targets (6a): sRGB luma per ring (median over 24 bearings, 3x3 px) and the saturation inside.
// Usage: node scripts/fang-bench.mjs [--url http://localhost:5300/of-fire-and-fang?bench=1] [--secs 10] [--warm 25]
//        [--throttle 4] [--dpr 1] [--side 0|1] [--shot out.png [--frames n --every ms [--half]]] [--json] [--day] (noon instead of night: SH9 by day)
//        [--probe pairs|seq] [--pairs n] (SH9 shadow probe mode, see probeMode)
//        [--size WxH] (the page, default 1280x800; phone landscape 844x390)
//        [--crowd] (docs/tech CR: 48 people round you, held to CROWD_LIMITS as well)
//        [--film dir] (the load at 15 fps until the textures are in) [--no-tex-wait]
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { inflateSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
if (!process.env.NEXIN_HARNESS) { // under scripts/harness.sh: no Chrome, profile or temp file outlives this script
  const h = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "scripts", "harness.sh");
  process.exit(spawnSync(h, ["--max", "15m", "--", process.execPath, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}

const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const flag = (k) => process.argv.includes(`--${k}`);
const url = arg("url", "http://localhost:5300/of-fire-and-fang?bench=1") + `&side=${arg("side", "0")}` + (flag("day") ? "&phase=day&t=150" : "") + (flag("crowd") ? "&crowd=48" : "");
const secs = Number(arg("secs", 10)), warm = Number(arg("warm", 25)), throttle = Number(arg("throttle", 4));
const dpr = Number(arg("dpr", 1)), shot = arg("shot", null), pools = flag("pools");
// SH9 probe: "pairs" (default; alternating with/without frames, median difference + IQR, load-proof) or "seq" (the old
// 30 with, then 30 without, mean minus mean); --pairs n frames of each (default 60 pairs, seq 30).
const probeMode = arg("probe", "pairs") === "seq" ? "seq" : "pairs", probeN = Number(arg("pairs", probeMode === "seq" ? 30 : 60));

const [vw, vh] = arg("size", "1280x800").split("x").map(Number);

/** Art-director 6a firelight targets: [label, d / R rings, min, max] of the median sRGB luma on the meadow. */
export const POOL_TARGETS = [["hot spot (d <= 1.5 m)", [0.1, 0.15], 0.62, 0.70], ["0.5 R", [0.5], 0.40, 0.46], ["0.9 R", [0.9], 0.17, 0.21],
  ["just outside R", [1.03, 1.08], 0.08, 0.12]];
export const POOL_MAX_SAT = 0.5;
/** Night vision's pools (step 11 task 1, art 1.4b): warm and bright, flat to ~0.6 R, the firmer edge, moonlit past R. */
export const POOL_TARGETS_NV = [["hot spot (d <= 1.5 m)", [0.1, 0.15], 0.60, 0.80], ["0.5 R", [0.5], 0.60, 0.80], ["0.9 R", [0.9], 0.24, 0.5],
  ["just outside R", [1.03, 1.08], 0.17, 0.26]];

/** A PNG (8-bit RGB/RGBA, non-interlaced, as Chrome's screenshots) to { w, h, px(x, y) -> [r, g, b] 0..1 }. */
export function decodePng(buf) {
  let i = 8, w = 0, h = 0, ct = 0;
  const idat = [];
  while (i < buf.length) {
    const len = buf.readUInt32BE(i), type = buf.toString("latin1", i + 4, i + 8), data = buf.subarray(i + 8, i + 8 + len);
    if (type === "IHDR") { w = data.readUInt32BE(0); h = data.readUInt32BE(4); ct = data[9]; }
    if (type === "IDAT") idat.push(data);
    i += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat)), bpp = ct === 6 ? 4 : 3, stride = w * bpp, img = Buffer.alloc(h * stride);
  for (let y = 0, k = 0; y < h; y++) {
    const f = raw[k++];
    for (let x = 0; x < stride; x++, k++) {
      const a = x >= bpp ? img[y * stride + x - bpp] : 0, b = y ? img[(y - 1) * stride + x] : 0, c = x >= bpp && y ? img[(y - 1) * stride + x - bpp] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const pred = f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : f === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? b : c) : 0;
      img[y * stride + x] = (raw[k] + pred) & 255;
    }
  }
  return { w, h, px: (x, y) => { const o = (Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * bpp; return [img[o] / 255, img[o + 1] / 255, img[o + 2] / 255]; } };
}

/** The pool checks from a decoded screenshot and the page's probe points ([d / R, bearing, css x, css y]). */
export function poolChecks(png, probe, side = 0) {
  const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const sat = ([r, g, b]) => { const mx = Math.max(r, g, b); return mx > 0 ? (mx - Math.min(r, g, b)) / mx : 0; };
  const at = (cx, cy) => { const c = [0, 0, 0]; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) png.px(Math.round(cx * probe.dpr) + dx, Math.round(cy * probe.dpr) + dy).forEach((v, j) => (c[j] += v / 9)); return c; };
  const inView = probe.pts.filter(([, , x, y]) => x >= 2 && y >= 2 && x * probe.dpr < png.w - 2 && y * probe.dpr < png.h - 2);
  const med = (v) => { const o = [...v].sort((a, b) => a - b); return o.length ? o[Math.floor(o.length / 2)] : NaN; };
  const checks = (side === 1 ? POOL_TARGETS_NV : POOL_TARGETS).map(([label, rings, min, max]) => {
    const v = med(inView.filter(([x]) => rings.includes(x)).map(([, , x, y]) => luma(at(x, y))));
    return { p: "6a", label: `pool luma ${label}`, value: Math.round(v * 1000) / 1000, max: `${min}-${max}`, ok: v >= min && v <= max };
  });
  const rings = [...new Set(inView.map(([x]) => x))].sort((a, b) => a - b);
  console.log("pool profile (d/R: median luma): " + rings.map((r) => `${r}: ${med(inView.filter(([x]) => x === r).map(([, , x, y]) => luma(at(x, y)))).toFixed(3)}`).join(", "));
  if (process.env.POOL_RINGS) for (const r of [0.5, 0.9, 1.08]) console.log(`ring ${r}: ` + inView.filter(([x]) => x === r).map(([, a, x, y]) => `${a}:${luma(at(x, y)).toFixed(2)}`).join(" "));
  const inside = inView.filter(([x]) => x < 1).map(([, , x, y]) => sat(at(x, y)));
  const s = inside.reduce((a, x) => a + x, 0) / Math.max(1, inside.length);
  if (side !== 1) checks.push({ p: "6a", label: "pool mean saturation inside R", value: Math.round(s * 1000) / 1000, max: POOL_MAX_SAT, ok: s <= POOL_MAX_SAT });
  else checks.push({ p: "1.4b", label: "pool mean saturation inside R (night vision: warm, the only saturated colour)", value: Math.round(s * 1000) / 1000, max: ">= 0.25", ok: s >= 0.25 });
  return checks;
}

/** [requirement, label, value, max] (docs/tech/of-fire-and-fang.md B1, L1). */
export const LIMITS = [
  ["B1", "draw calls", (r) => r.calls, 250], ["B1", "triangles", (r) => r.triangles, 1500000],
  ["B1", "p95 frame ms (4x throttle)", (r) => r.p95, 50],
  // SH9: the shadow pass alone (FangScene.shadowProbe: frames with minus without a shadow-map update;
  // by default the median of alternating pairs, the IQR printed next to it). Its ms are the processor's: Chrome's
  // gl.finish doesn't wait for the graphics card, so this says nothing about the card
  ["SH9", "shadow pass draw calls", (r) => r.shadow?.calls ?? Infinity, 60], ["SH9", "shadow pass triangles", (r) => r.shadow?.triangles ?? Infinity, 150000],
  ["SH9", "shadow pass processor ms (4x throttle)", (r) => r.shadow?.ms ?? Infinity, 2.5],
  // FB5 (cto FB, 2026-12-20): the frame split into its main pass (the frame without a shadow-map update: scene + grade)
  // and its shadow pass (the probe's difference), each from the probe's frames (steady: no animation noise)
  ["FB", "frame draw calls (main + shadow)", (r) => r.split ? r.split.main.calls + r.split.shadow.calls : Infinity, 85],
  ["FB", "frame triangles (main + shadow)", (r) => r.split ? r.split.main.triangles + r.split.shadow.triangles : Infinity, 300000],
  ["FB", "shadow pass draw calls", (r) => r.split?.shadow.calls ?? Infinity, 35],
  ["FB", "shadow pass triangles", (r) => r.split?.shadow.triangles ?? Infinity, 110000],
];
/** CR: the frame (main + shadow) with the whole village round you: [calls, triangles] on a wide page and on a phone. */
export const CROWD_LIMITS = { wide: [125, 370000], phone: [135, 400000] };
/** FB6: the day bench's shadow pass draws at least this many triangles (the shadow-only layer is in it). */
export const SHADOW_FLOOR = 60000;
/** FB5: the main / shadow split of a run from its shadow probe (null without one). */
export const splitOf = (shadow) => shadow?.main ? { main: shadow.main, shadow: { calls: shadow.calls, triangles: shadow.triangles } } : null;

// ---------------------------------------------------------------------------------------------------- CDP over a pipe
const prof = mkdtempSync(join(tmpdir(), "fang-bench-"));
const chromeArgs = ["--headless=new", "--mute-audio", "--remote-debugging-pipe", "--no-first-run", "--no-default-browser-check",
  `--user-data-dir=${prof}`, "--window-size=1280,800", "--enable-precise-memory-info", "--autoplay-policy=no-user-gesture-required",
  ...(flag("swiftshader") ? ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : []), "about:blank"];
const chrome = spawn(CHROME, chromeArgs, { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
chrome.stderr.on("data", () => {});
const out = chrome.stdio[3], inp = chrome.stdio[4];
let nextId = 1, buf = "";
const waiting = new Map();
const errors = []; // the page's console errors and uncaught exceptions (a shader that fails to compile shows here)
inp.on("data", (d) => {
  buf += d.toString("utf8");
  let i;
  while ((i = buf.indexOf("\0")) >= 0) {
    const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 300));
    if (m.method === "Runtime.exceptionThrown") errors.push(String(m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text).slice(0, 300));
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
  const evalJs = async (expr) => (await s("Runtime.evaluate", { expression: expr, returnByValue: true })).result.value;
  await s("Page.enable");
  await s("Runtime.enable");
  await s("Emulation.setDeviceMetricsOverride", { width: vw, height: vh, deviceScaleFactor: dpr, mobile: false });
  await s("Page.navigate", { url });
  const t0 = Date.now();
  const texIn = async () => { const t = await evalJs("window.__fangTex ? window.__fangTex() : null").catch(() => null); return !!t && t.asked > 0 && t.pending === 0; };
  // --film dir (art 15 Done means 1, art 20 item 2): the page load from the game camera at 15 fps, unthrottled,
  // from navigation until every texture file is in, plus 1 s; frames dir/f-000.png ...; times in dir/film.json
  if (arg("film", null)) {
    const dir = arg("film"), times = []; let inAt = null;
    for (let f = 0; f < 15 * 90; f++) {
      const want = t0 + f * (1000 / 15); if (Date.now() < want) await sleep(want - Date.now());
      const data = (await s("Page.captureScreenshot", { format: "png", optimizeForSpeed: true }).catch(() => null))?.data;
      if (data) { writeFileSync(join(dir, `f-${String(f).padStart(3, "0")}.png`), Buffer.from(data, "base64")); times.push([f, Date.now() - t0]); }
      if (inAt === null && f % 3 === 0 && await texIn()) inAt = Date.now() - t0;
      if (inAt !== null && Date.now() - t0 > inAt + 1000) break;
    }
    writeFileSync(join(dir, "film.json"), JSON.stringify({ texturesInMs: inAt, frames: times }));
    console.log(`film: ${times.length} frames, textures in at ${inAt} ms`);
  }
  while (Date.now() - t0 < warm * 1000) await sleep(500);
  // art 20 item 1: never shoot the stand-ins; wait (up to 60 s more) until every texture file asked for is in
  const tw = Date.now();
  while (!flag("no-tex-wait") && !(await texIn()) && Date.now() - tw < 60000) await sleep(250);
  console.log(`textures: ${JSON.stringify(await evalJs("window.__fangTex ? window.__fangTex() : null"))} at ${Date.now() - t0} ms`);
  await sleep(500); // two frames for the upload
  await s("Emulation.setCPUThrottlingRate", { rate: throttle });
  await sleep(2000);
  await evalJs("window.__fangFrames.length = 0");
  const samples = [];
  for (let i = 0; i < secs; i++) { await sleep(1000); samples.push(await evalJs("JSON.parse(JSON.stringify(window.__fangInfo ?? {}))")); }
  const fr = await evalJs("window.__fangFrames.slice()");
  const shadow = await evalJs(`window.__fangShadowProbe ? window.__fangShadowProbe(${probeN}, "${probeMode}") : null`); // still throttled
  await s("Emulation.setCPUThrottlingRate", { rate: 1 });
  const png = shot || pools ? Buffer.from((await s("Page.captureScreenshot", { format: "png" })).data, "base64") : null;
  if (shot) writeFileSync(shot, png);
  // --frames n (with --shot): n more shots every --every ms (default 500) after it, out-01.png ... (art-motion strips of
  // the burn smoke, step 11 task 4; unthrottled, so the motion is the game's own)
  // --half: the frames at half size, encoded for speed (walk-through GIFs, art 13.10 round 2: about 10 a second)
  const fopt = flag("half") ? { format: "png", optimizeForSpeed: true, clip: { x: 0, y: 0, width: vw, height: vh, scale: 0.5 } } : { format: "png" };
  for (let f = 1; shot && f <= Number(arg("frames", 0)); f++) {
    await sleep(Number(arg("every", 500)));
    writeFileSync(shot.replace(/\.png$/, "") + `-${String(f).padStart(Number(arg("frames", 0)) > 99 ? 3 : 2, "0")}.png`, Buffer.from((await s("Page.captureScreenshot", fopt)).data, "base64"));
  }
  const probe = pools ? await evalJs("window.__fangPoolProbe ? window.__fangPoolProbe() : null") : null;
  // --marks out.json: every torch pool's centre and rim point on the canvas (the review's side-by-side overlay, never in the game)
  if (arg("marks", null)) writeFileSync(arg("marks"), JSON.stringify(await evalJs("window.__fangPoolMarks ? window.__fangPoolMarks() : null")));
  if (probe && shot) writeFileSync(shot.replace(/\.png$/, "") + "-probe.json", JSON.stringify(probe)); // the measured points (review overlays)
  // --dump file expr (AS6 round 3): a page value (e.g. window.__fangAnimLog) written as JSON for the review
  if (arg("dump", null)) writeFileSync(arg("dump"), JSON.stringify(await evalJs(process.argv[process.argv.indexOf("--dump") + 2])));
  const mean = (f) => Math.round(samples.reduce((a, x) => a + (f(x) ?? 0), 0) / samples.length);
  const o = [...fr].sort((a, b) => a - b);
  const r = { url, throttle, frames: fr.length, fps: Math.round(fr.length / secs * 10) / 10, p95: Math.round(o[Math.min(o.length - 1, Math.ceil(0.95 * o.length) - 1)] ?? 0),
    calls: mean((x) => x.calls), triangles: mean((x) => x.triangles), programs: samples.at(-1)?.programs ?? 0, shadow, split: splitOf(shadow),
    models: await evalJs("window.__fangModels ? window.__fangModels() : null"), // WC3: which models loaded
    programsBySec: samples.map((x) => x.programs), maxFrame: Math.round(o.at(-1) ?? 0) }; // AS6: no compile at a drain
  const [cc, ct] = vh < 500 ? CROWD_LIMITS.phone : CROWD_LIMITS.wide;
  const limits = !flag("crowd") ? LIMITS : [...LIMITS.filter(([p]) => p !== "FB"), // FB5's limits are the empty village's
    ["CR", "crowd: frame draw calls (main + shadow)", (r) => r.split ? r.split.main.calls + r.split.shadow.calls : Infinity, cc],
    ["CR", "crowd: frame triangles (main + shadow)", (r) => r.split ? r.split.main.triangles + r.split.shadow.triangles : Infinity, ct]];
  const checks = limits.map(([p, label, f, max]) => ({ p, label, value: f(r), max, ok: f(r) <= max }));
  // FB6: a floor on the day bench's shadow pass: the shadow-only layer (fangShadowCast.castOnLayer) hooks three's render
  // order; a three change that drops those meshes from the shadow pass (proxies alone ~48k) fails here
  if (flag("day")) { const v = r.split?.shadow.triangles ?? 0; checks.push({ p: "FB6", label: "shadow pass triangles (day floor)", value: v, max: `>= ${SHADOW_FLOOR}`, ok: v >= SHADOW_FLOOR }); }
  checks.push({ p: "B1", label: "page errors (console.error, exceptions)", value: errors.length, max: 0, ok: errors.length === 0 });
  if (pools) checks.push(...(probe ? poolChecks(decodePng(png), probe, Number(arg("side", 0))) : [{ p: "6a", label: "pool probe (bench page)", value: "missing", max: "-", ok: false }]));
  for (const e of errors.slice(0, 5)) console.error(`page error: ${e}`);
  if (flag("json")) console.log(JSON.stringify({ result: r, checks }));
  else { console.log(r); for (const c of checks) console.log(`${c.ok ? "ok  " : "FAIL"} ${c.p} ${c.label}: ${c.value} (max ${c.max})`); }
  return checks.every((c) => c.ok) ? 0 : 1;
}

const clean = () => { chrome.kill(); try { rmSync(prof, { recursive: true, force: true }); } catch { /* Chrome still closing: the harness deletes it */ } };
main().then((code) => { clean(); process.exit(code); },
  (e) => { console.error(e); clean(); process.exit(2); });
