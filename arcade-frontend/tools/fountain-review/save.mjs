// Saves the Chonk Sticks river fountain review images (docs/art/chonk-sticks.md "Inventory plan step 3b", review images
// 1-4) from a built arcade-frontend (vite build output), with the Mac's Chrome headless over the DevTools protocol
// (Node 22: global WebSocket). Serves the build itself (SPA fallback; the private orc art from the live arcade). Muted.
// Also measures the sprite's waterline against the r 45 collision circle and the fountain's draw cost at 4x throttle.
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
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "fountain-review-"));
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
  await send("Page.navigate", { url: `${base}/chonk-sticks?preview=fountain&${query}` });
  for (let i = 0; i < 120; i++) { await sleep(500); if (await evalJs("!!window.__fountainPreview")) break; }
  await sleep(query.includes("zoom=1") ? 30000 : 5000); // textures, the orc model (slower at 2x), the terrain bake, the sprite
}
const shot = async (name, clip) => save(name, (await send("Page.captureScreenshot", { format: "png", ...(clip ? { clip: { ...clip, scale: 2 } } : {}) })).result.data);

// a world box cut straight from the game canvas (its own pixels: with zoom=1 the canvas is drawn at twice the size)
const crop = async (name, [x0, y0, x1, y1]) => save(name, await evalJs(`(() => { const P = __fountainPreview, f = P.fit(), cv = P.canvas, k = cv.width / cv.clientWidth;
  const sw = ${x1 - x0} * f.s * k, sh = ${y1 - y0} * f.s * k, out = document.createElement("canvas"); out.width = Math.round(sw); out.height = Math.round(sh);
  out.getContext("2d").drawImage(cv, (f.ox + ${x0} * f.s) * k, (f.oy + ${y0} * f.s) * k, sw, sh, 0, 0, sw, sh);
  return out.toDataURL("image/png").split(",")[1]; })()`));

// a sheet of frames of a world box, one every `dt` s of scene time from scene time `from` (mod the loop `period`), in
// the page (the preview runs slow=k: k x the wall time per frame, so every frame is caught)
const sheet = async (name, box, from, period, n, dt, cols = 6) => save(name, await evalJs(`(async () => {
  const P = __fountainPreview, f = P.fit(), cv = P.canvas, k = cv.width / cv.clientWidth, [x0, y0, x1, y1] = ${JSON.stringify(box)};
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

// the same frames one PNG each, in <out>/<name>/000.png... (for a GIF: scripts outside the repo encode them)
const frames = async (name, box, from, period, n, dt) => {
  const list = await evalJs(`(async () => {
  const P = __fountainPreview, f = P.fit(), cv = P.canvas, k = cv.width / cv.clientWidth, [x0, y0, x1, y1] = ${JSON.stringify(box)};
  const sw = (x1 - x0) * f.s * k, sh = (y1 - y0) * f.s * k, out = document.createElement("canvas"); out.width = Math.round(sw); out.height = Math.round(sh);
  const o = out.getContext("2d"), next = () => new Promise((r) => requestAnimationFrame(r)), res = [];
  const base = Math.ceil((P.sceneT() - ${from}) / ${period} + 0.05) * ${period} + ${from};
  for (let i = 0; i < ${n}; i++) { const at = base + i * ${dt}; while (P.sceneT() < at) await next();
    o.drawImage(cv, (f.ox + x0 * f.s) * k, (f.oy + y0 * f.s) * k, sw, sh, 0, 0, out.width, out.height); res.push(out.toDataURL("image/png").split(",")[1]); }
  return res; })()`);
  const dir = path.join(outDir, name); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  list.forEach((b64, i) => fs.writeFileSync(path.join(dir, String(i).padStart(3, "0") + ".png"), Buffer.from(b64, "base64")));
  console.log(dir, list.length, "frames");
};

const want = (k) => !process.env.ONLY || process.env.ONLY.split(",").includes(k); // ONLY=1,2,3,4,perf: some of the images
try {
  const FX = 814, FY = 306;
  // 1: the whole river with the fountain, both banks (switch on, game camera)
  if (want("1")) for (const [w, h] of [[1280, 720], [1920, 1080]]) { await open("t=4.2", w, h); await shot(`1_river_fountain_${h}.png`); }
  // 2: 2x close-up at 1920x1080 (the page at twice the size: the game's own drawing, not an upscale) with the chonk-0 and
  // chonk-6 waders beside it; the same with the collision circle as a 1 px outline
  const near = "hook=0&grapple=0"; // (running, not held: a held scene draws the orcs as plain discs)
  if (want("2")) {
  await open(`zoom=1&${near}`, 1920, 1080); await crop("2_closeup_2x_waders.png", [FX - 260, FY - 200, FX + 260, FY + 200]);
  await open(`zoom=1&debug=1&${near}`, 1920, 1080); await crop("2_closeup_2x_debug_r45.png", [FX - 120, FY - 120, FX + 120, FY + 90]);
  // the sprite's waterline against the circle: its opaque extent at ground level (left, right) and the front (alpha > .6)
  const fit = await evalJs(`(async () => { const im = new Image(); im.src = "/sprites/chonk-sticks/fountain.png"; await im.decode();
    const c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const g = c.getContext("2d"); g.drawImage(im, 0, 0);
    const a = g.getImageData(0, 0, c.width, c.height).data, S = c.width / 136, cx = 62 * S, cy = 96 * S; // FOUNTAIN_FRAME
    const op = (x, y) => a[(Math.round(y) * c.width + Math.round(x)) * 4 + 3] > 153;
    let L = cx, R = cx, F = cy; while (L > 0 && op(L - 1, cy)) L--; while (R < c.width - 1 && op(R + 1, cy)) R++; while (F < c.height - 1 && op(cx, F + 1)) F++;
    return { left: +((cx - L) / S).toFixed(1), right: +((R - cx) / S).toFixed(1), front: +((F - cy) / S).toFixed(1), want: 45, tolerance: 6, bytes: (await (await fetch(im.src)).blob()).size, px: [im.width, im.height] }; })()`);
  fs.writeFileSync(path.join(outDir, "2_waterline_fit.json"), JSON.stringify(fit, null, 1));
  console.log("waterline:", JSON.stringify(fit));
  }
  // 3: >= 3 s of the water at 1/15 s: spout, overflow, bow wave, wake, ripples (no hooks, no waders)
  if (want("3")) { await open("zoom=1&hook=0&grapple=0&wade=0&slow=3", 1920, 1080);
  await sheet("3_strip_water_3s.png", [FX - 90, FY - 110, FX + 90, FY + 170], 0, 0, 45, 1 / 15, 9); }
  // 4: the hook bouncing (1/60 s frames round the touch) and the grapple biting (1/30 s), slowed 8x
  if (want("4")) {
  await open("zoom=1&grapple=0&wade=0&slow=8", 1920, 1080);
  const plans = await evalJs("__fountainPreview.plans");
  await sheet("4_strip_hook_bounce.png", [FX - 150, FY - 120, FX + 60, FY + 90], plans.hook.tHit + 0.1 - 6 / 60, plans.hook.period, 24, 1 / 60); // (+0.1: the client draws 100 ms behind)
  }
  if (want("gif")) { // the bounce for the owner: 1/60 s frames, 0.6 s round the touch
    await open("zoom=1&grapple=0&wade=0&slow=8", 1920, 1080);
    const plans = await evalJs("__fountainPreview.plans");
    await frames("5_bounce_frames", [FX - 170, FY - 130, FX + 70, FY + 100], plans.hook.tHit + 0.1 - 12 / 60, plans.hook.period, 40, 1 / 60);
  }
  if (want("4")) {
  const plans = await evalJs("__fountainPreview.plans");
  await open("zoom=1&hook=0&wade=0&slow=8", 1920, 1080);
  await sheet("4_strip_grapple_bite.png", [FX - 150, FY - 90, FX + 60, FY + 230], plans.grapple.tBite + 0.1 - 3 / 30, plans.grapple.period, 24, 1 / 30);
  }
  // the CTO budget: the fountain's own cost per frame (water + sprite + overlay) at a 4x CPU throttle, everything on
  if (want("perf")) {
  await open("", 1280, 720);
  await send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const perf = await evalJs(`(async () => { const xs = [], part = { water: 0, sprite: 0, top: 0 }; const t0 = performance.now();
    while (performance.now() - t0 < 4000) { await new Promise((r) => requestAnimationFrame(r)); xs.push(__fountainPreview.cost());
      const p = __fountainPreview.parts(); for (const k in part) part[k] += p[k]; }
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length; xs.sort((a, b) => a - b); for (const k in part) part[k] = +(part[k] / xs.length).toFixed(3);
    return { mean, frames: xs.length, median: xs[xs.length >> 1], p95: xs[Math.floor(xs.length * 0.95)], max: xs[xs.length - 1], meanParts: part }; })()`);
  await send("Emulation.setCPUThrottlingRate", { rate: 1 });
  fs.writeFileSync(path.join(outDir, "perf_720_4x.json"), JSON.stringify(perf, null, 1));
  console.log("fountain ms/frame at 4x:", JSON.stringify(perf));
  }
} finally { ws.close(); chrome.kill(); server.close(); }
