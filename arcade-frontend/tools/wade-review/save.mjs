// Saves the Chonk Sticks wadeable ford review images (docs/art/chonk-sticks.md "River: a wadeable ford" D, images 1-3)
// from a built arcade-frontend (vite build output), with the Mac's Chrome headless over the DevTools protocol (Node 22:
// global WebSocket). Serves the build itself (SPA fallback; the private orc art from the live arcade). Muted. Also
// measures the river's per-frame cost (flow + fountain + wading) at a 4x CPU throttle with everything on.
// Usage: node save.mjs <dist dir> <out dir>
import { spawnSync as harnessSpawn } from "node:child_process";
import { realpathSync as harnessReal } from "node:fs";
import { fileURLToPath as harnessPath, pathToFileURL as harnessUrl } from "node:url";
if (process.argv[1] && import.meta.url === harnessUrl(harnessReal(process.argv[1])).href && !process.env.NEXIN_HARNESS) { // under scripts/harness.sh: no Chrome, profile or temp file outlives this script
  const h = harnessPath(new URL("../../../scripts/harness.sh", import.meta.url));
  process.exit(harnessSpawn(h, ["--max", "2h", "--", process.execPath, ...process.execArgv, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
import { spawn } from "child_process";
import fs from "fs";
import http from "http";
import os from "os";
import path from "path";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const [dist, outDir] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json",
  ".glb": "model/gltf-binary", ".webp": "image/webp", ".ogg": "audio/ogg", ".mp3": "audio/mpeg", ".svg": "image/svg+xml" };
const server = http.createServer(async (req, res) => {
  if (/^\/art\//.test(req.url) && !fs.existsSync(path.join(dist, new URL(req.url, "http://x").pathname))) { // private art (orcs): not in the
    const r = await fetch(`https://arcade.loki-console.com${req.url}`); // repo build, so from the live arcade
    res.writeHead(r.status, { "content-type": r.headers.get("content-type") || "application/octet-stream" });
    res.end(Buffer.from(await r.arrayBuffer())); return;
  }
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/\/(art|art-textures)\/_v\/[^/]+\//, "/$1/");
  let f = path.join(dist, p);
  if (!f.startsWith(dist) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dist, "index.html");
  res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
const port = 9300 + Math.floor(Math.random() * 500);
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "wade-review-"));
const chrome = spawn(CHROME, ["--headless=new", "--mute-audio", "--use-angle=metal", "--ignore-gpu-blocklist", `--remote-debugging-port=${port}`,
  `--user-data-dir=${prof}`, "--force-device-scale-factor=1", "--window-size=1920,1080", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 50; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); break; } catch { await sleep(200); } }
const page = targets.find((t) => t.type === "page");
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0; const pending = new Map();
ws.addEventListener("message", (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evalJs = async (expr) => {
  const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  return r.result?.result?.value;
};
const save = (name, b64) => { const f = path.join(outDir, name); fs.writeFileSync(f, Buffer.from(b64, "base64")); console.log(f); };
const size = async (w, h) => send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
async function open(query, w = 1280, h = 720) {
  await size(w, h);
  await send("Page.navigate", { url: `${base}/chonk-sticks?preview=wade&${query}` });
  for (let i = 0; i < 120; i++) { await sleep(500); if (await evalJs("!!window.__wadePreview")) break; }
  await sleep(query.includes("zoom=1") ? 30000 : 8000); // textures, the orc model (slower at 2x), the terrain bake, the sprite
}
const shot = async (name, clip) => save(name, (await send("Page.captureScreenshot", { format: "png", ...(clip ? { clip: { ...clip, scale: 2 } } : {}) })).result.data);

// a world box cut straight from the game canvas (its own pixels: with zoom=1 the canvas is drawn at twice the size)
const crop = async (name, [x0, y0, x1, y1]) => save(name, await evalJs(`(() => { const P = __wadePreview, f = P.fit(), cv = P.canvas, k = cv.width / cv.clientWidth;
  const sw = ${x1 - x0} * f.s * k, sh = ${y1 - y0} * f.s * k, out = document.createElement("canvas"); out.width = Math.round(sw); out.height = Math.round(sh);
  out.getContext("2d").drawImage(cv, (f.ox + ${x0} * f.s) * k, (f.oy + ${y0} * f.s) * k, sw, sh, 0, 0, sw, sh);
  return out.toDataURL("image/png").split(",")[1]; })()`));

// a sheet of frames of a world box, one every `dt` s of scene time from scene time `from` (mod the loop `period`), in
// the page (the preview runs slow=k: k x the wall time per frame, so every frame is caught)
const sheet = async (name, box, from, period, n, dt, cols = 6) => save(name, await evalJs(`(async () => {
  const P = __wadePreview, f = P.fit(), cv = P.canvas, k = cv.width / cv.clientWidth, [x0, y0, x1, y1] = ${JSON.stringify(box)};
  const sw = (x1 - x0) * f.s * k, sh = (y1 - y0) * f.s * k, n = ${n}, cols = ${cols}, dt = ${dt}, from = ${from}, period = ${period};
  const out = document.createElement("canvas"); out.width = Math.round(sw * cols); out.height = Math.round(sh * Math.ceil(n / cols));
  const o = out.getContext("2d"); o.font = "bold 13px sans-serif";
  const next = () => new Promise((r) => requestAnimationFrame(r));
  let base = period ? Math.ceil((P.sceneT() - from) / period + 0.05) * period + from : P.sceneT() + 0.2; // the next loop's start (0: now)
  while (P.sceneT() < base) await next();
  for (let i = 0; i < n; i++) { const at = base + i * dt; while (P.sceneT() < at) await next();
    const dx = (i % cols) * sw, dy = Math.floor(i / cols) * sh;
    o.drawImage(cv, (f.ox + x0 * f.s) * k, (f.oy + y0 * f.s) * k, sw, sh, dx, dy, sw, sh);
    o.fillStyle = "rgba(0,0,0,.5)"; o.fillRect(dx, dy, 74, 18); o.fillStyle = "#fff"; o.fillText("+" + (i * dt).toFixed(3) + " s", dx + 4, dy + 14); }
  return out.toDataURL("image/png").split(",")[1]; })()`));

// a world box (half-size hw x hh) round where chonk `who` is now, cut from the game canvas
const cropAt = async (name, who, hw, hh) => { const [x, y] = (await evalJs("__wadePreview.where()"))[who]; await crop(name, [x - hw, y - hh, x + hw, y + hh]); };
// wait for scene time `at` (mod `period`, the next loop)
const waitT = (at, period) => evalJs(`(async () => { const P = __wadePreview, next = () => new Promise((r) => requestAnimationFrame(r));
  const base = Math.ceil((P.sceneT() - ${at}) / ${period} + 0.05) * ${period} + ${at}; while (P.sceneT() < base) await next(); })()`);
// the same frames as sheet(), one PNG each in <out>/gif_frames/<name>/ (gif made outside the repo: ~/nexin-art-work/gif-tool)
const frames = async (name, box, from, period, n, dt) => {
  const n2 = await evalJs(`(async () => {
    const P = __wadePreview, f = P.fit(), cv = P.canvas, k = cv.width / cv.clientWidth, [x0, y0, x1, y1] = ${JSON.stringify(box)};
    const sw = (x1 - x0) * f.s * k, sh = (y1 - y0) * f.s * k, sc = Math.min(1, 640 / sw), next = () => new Promise((r) => requestAnimationFrame(r));
    const base = ${period} ? Math.ceil((P.sceneT() - ${from}) / ${period} + 0.05) * ${period} + ${from} : P.sceneT() + 0.2;
    window.__fr = [];
    for (let i = 0; i < ${n}; i++) { const at = base + i * ${dt}; while (P.sceneT() < at) await next();
      const o = document.createElement("canvas"); o.width = Math.round(sw * sc); o.height = Math.round(sh * sc);
      o.getContext("2d").drawImage(cv, (f.ox + x0 * f.s) * k, (f.oy + y0 * f.s) * k, sw, sh, 0, 0, o.width, o.height);
      __fr.push(o.toDataURL("image/png").split(",")[1]); }
    return __fr.length; })()`);
  const dir = path.join(outDir, "gif_frames", name); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  for (let i = 0; i < n2; i++) fs.writeFileSync(path.join(dir, String(i).padStart(3, "0") + ".png"), Buffer.from(await evalJs(`__fr[${i}]`), "base64"));
  console.log(dir, n2);
};

const want = (k) => !process.env.ONLY || process.env.ONLY.split(",").includes(k); // ONLY=1,2,3,perf: some of the images
try {
  // 1: the whole river with the fountain, two chonks wading (switch on, game camera), both sizes
  if (want("1")) for (const [w, h] of [[1280, 720], [1920, 1080]]) { await open("drag=0&throw=0", w, h); await shot(`1_ford_${h}.png`); }
  // 2: 2x crops at 1920x1080: the edge shelf with the bed showing; a chonk-0 and a chonk-6 idling at mid depth
  if (want("2")) {
    await open("zoom=1&follow=c0&drag=0&throw=0", 1920, 1080);
    await crop("2_shelf_left_2x.png", [560, 20, 760, 140]);
    const idle = async (id, at, box) => { // wait for the wader's idle stop, then crop round it
      const P = await evalJs(`__wadePreview.plans.${id}`);
      await evalJs(`(async () => { const P = __wadePreview; while (((P.sceneT() - ${at}) % ${P} + ${P}) % ${P} > 0.6) await new Promise((r) => requestAnimationFrame(r)); })()`);
      await crop(`2_${id}_mid_depth_2x.png`, box);
    };
    await idle("c0", 8.6, [850, 110, 1010, 260]);
    await open("zoom=1&follow=c6&drag=0&throw=0", 1920, 1080);
    await idle("c6", 7.0, [620, 290, 810, 470]);
  }
  // 3: strips at 1/15 s (>= 4 s): a chonk-0 entering, turning + idling, leaving; the chonk-6 crossing; a drag and a
  // throw landing (splash) at 1/30 s; the river before (switch off) and after
  if (want("3")) {
    const T0 = await (async () => { await open("drag=0&throw=0&slow=3", 1920, 1080); return evalJs("__wadePreview.plans.c0"); })();
    await sheet("3a_c0_entering_4s.png", [540, 50, 860, 220], 1.8, T0, 60, 1 / 15, 10);
    await sheet("3b_c0_turn_idle_ripples_5s.png", [820, 80, 1020, 290], 6.3, T0, 75, 1 / 15, 15);
    await sheet("3c_c0_leaving_4s.png", [900, 110, 1230, 290], 10.8, T0, 60, 1 / 15, 10);
    const T6 = await evalJs("__wadePreview.plans.c6");
    await sheet("3d_c6_crossing_4s.png", [690, 320, 1070, 580], 2.0, T6, 60, 1 / 15, 10);
    await open("zoom=1&follow=drag&wade=0&throw=0&slow=6", 1920, 1080);
    const D = await evalJs("__wadePreview.plans.drag");
    await sheet("3e_drag_into_water.png", [430, 300, 790, 450], D.tHit + 0.1 - 2 / 30, D.period, 36, 1 / 30, 6);
    await open("zoom=1&follow=throw&wade=0&drag=0&slow=6", 1920, 1080);
    const TH = await evalJs("__wadePreview.plans.throw");
    await sheet("3f_throw_landing_splash.png", [880, 250, 1250, 460], TH.tLand + 0.1 - 0.3, TH.period, 36, 1 / 30, 6);
    await open("old=1&wade=0&drag=0&throw=0", 1280, 720); await shot("3g_before_switch_off_720.png");
    await open("wade=0&drag=0&throw=0", 1280, 720); await shot("3g_after_switch_on_720.png");
  }
  // 2x crops at a footfall (a chonk-0 walking mid-river: ring + droplets at the planted foot) and at a throw landing
  if (want("2b")) {
    await open("zoom=1&follow=c0&drag=0&throw=0&slow=4", 1920, 1080);
    const T0 = await evalJs("__wadePreview.plans.c0");
    for (const [i, at] of [[1, 4.3], [2, 4.5], [3, 4.7]]) { await waitT(at, T0); await cropAt(`2_c0_footfall_2x_${i}.png`, "c0", 70, 55); }
    await open("zoom=1&follow=throw&wade=0&drag=0&slow=6", 1920, 1080);
    const TH = await evalJs("__wadePreview.plans.throw");
    for (const [i, dt] of [[1, 0.05], [2, 0.15], [3, 0.3]]) { await waitT(TH.tLand + dt, TH.period); await cropAt(`2_throw_landing_2x_${i}.png`, "throw", 90, 70); }
    await open("wade=0&drag=0&slow=6", 1280, 720); // the landing at the game's own 1280x720 size (1x)
    const TH1 = await evalJs("__wadePreview.plans.throw");
    await waitT(TH1.tLand + 0.12, TH1.period); await cropAt("2_throw_landing_720_1x.png", "throw", 160, 110);
  }
  // GIF frames for the owner: enter, cross, turn, leave (1/15 s), drag and throw landing (1/30 s)
  if (want("gif")) {
    const g = (k) => !process.env.GIFS || process.env.GIFS.split(",").includes(k);
    await open("drag=0&throw=0&slow=3", 1920, 1080);
    const T0 = await evalJs("__wadePreview.plans.c0"), T6 = await evalJs("__wadePreview.plans.c6");
    if (g("enter")) await frames("enter", [540, 50, 860, 220], 1.8, T0, 60, 1 / 15);
    if (g("turn")) await frames("turn", [800, 70, 1040, 300], 6.3, T0, 75, 1 / 15);
    if (g("leave")) await frames("leave", [900, 110, 1230, 290], 10.8, T0, 60, 1 / 15);
    if (g("cross")) await frames("cross", [690, 320, 1070, 580], 2.0, T6, 60, 1 / 15);
    if (g("drag")) { await open("zoom=1&follow=drag&wade=0&throw=0&slow=6", 1920, 1080);
    const D = await evalJs("__wadePreview.plans.drag");
    await frames("drag", [430, 300, 790, 450], D.tHit - 0.2, D.period, 45, 1 / 30); }
    if (g("throw_landing")) { await open("zoom=1&follow=throw&wade=0&drag=0&slow=6", 1920, 1080);
    const TH = await evalJs("__wadePreview.plans.throw");
    await frames("throw_landing", [880, 250, 1250, 460], TH.tLand - 0.4, TH.period, 36, 1 / 30); }
  }
  // the water's colour across the ford at one row (no units): the bed showing near the edges, deeper mid-channel
  if (want("probe")) {
    await open("wade=0&drag=0&throw=0", 1280, 720);
    const row = await evalJs(`(() => { const P = __wadePreview, f = P.fit(), cv = P.canvas, k = cv.width / cv.clientWidth, g = cv.getContext("2d"), out = [];
      for (let x = 560; x <= 820; x += 10) { const d = g.getImageData(Math.round((f.ox + x * f.s) * k), Math.round((f.oy + 150 * f.s) * k), 1, 1).data; out.push([x, d[0], d[1], d[2]]); }
      return out; })()`);
    fs.writeFileSync(path.join(outDir, "probe_row150.json"), JSON.stringify(row));
    console.log("row y=150:", JSON.stringify(row));
  }
  // the CTO budget: the river's per-frame cost (flow lines + fountain + wading for 6 chonks) at 4x, everything on
  if (want("perf")) {
    await open(process.env.PERFQ || "", 1280, 720); // PERFQ=old=1: today's river for the baseline
    await send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const perf = await evalJs(`(async () => { const xs = [], sum = { flow: 0, fountain: 0, wade: 0, update: 0, under: 0, over: 0 }; const t0 = performance.now();
      while (performance.now() - t0 < 5000) { await new Promise((r) => requestAnimationFrame(r)); const c = __wadePreview.cost();
        xs.push(c.flow + c.fountain + c.wade); for (const k in sum) sum[k] += c[k]; }
      const n = xs.length, mean = xs.reduce((a, b) => a + b, 0) / n; xs.sort((a, b) => a - b); for (const k in sum) sum[k] = +(sum[k] / n).toFixed(3);
      return { combinedMean: +mean.toFixed(3), frames: n, median: xs[n >> 1], p95: xs[Math.floor(n * 0.95)], meanParts: sum }; })()`);
    await send("Emulation.setCPUThrottlingRate", { rate: 1 });
    fs.writeFileSync(path.join(outDir, process.env.PERFQ ? "perf_720_4x_baseline.json" : "perf_720_4x.json"), JSON.stringify(perf, null, 1));
    console.log("river ms/frame at 4x:", JSON.stringify(perf));
  }
} finally { ws.close(); chrome.kill(); server.close(); }
