// Saves the Chonk Sticks Wall review images (docs/art/chonk-sticks.md "Inventory plan step 6: the Wall": the 1280x720
// game view, 2x crops of each damage stage, the fallen pose and the waterline, the 24 x 120 rect over the drawn wall,
// 1/15 s strips of planting, a hit, the timeout's last 3 s, the collapse and a grapple bite) from a built arcade-frontend
// (vite build output), with the Mac's Chrome headless over the DevTools protocol (Node 22: global WebSocket). Serves the
// build itself (SPA fallback; the private orc art from the live arcade). Muted. Also measures the Walls' per-frame cost.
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
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "wall-review-"));
const chrome = spawn(CHROME, ["--headless=new", "--mute-audio", "--use-angle=metal", "--ignore-gpu-blocklist", `--remote-debugging-port=${port}`,
  `--user-data-dir=${prof}`, "--force-device-scale-factor=1", "--window-size=1920,1080", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 50; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); break; } catch { await sleep(200); } }
const page = targets.find((t) => t.type === "page");
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0; const pending = new Map();
ws.addEventListener("message", (m) => { const d = JSON.parse(m.data);
  if (d.method === "Runtime.exceptionThrown") console.log("page error:", JSON.stringify(d.params.exceptionDetails).slice(0, 400));
  if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evalJs = async (expr) => {
  const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  return r.result?.result?.value;
};
await send("Runtime.enable");
const save = (name, b64) => { const f = path.join(outDir, name); fs.writeFileSync(f, Buffer.from(b64, "base64")); console.log(f); };
const size = async (w, h) => send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
async function open(query, w = 1280, h = 720) {
  await size(w, h);
  await send("Page.navigate", { url: `${base}/chonk-sticks?preview=wall&${query}` });
  for (let i = 0; i < 120; i++) { await sleep(500); if (await evalJs("!!window.__wallPreview")) break; }
  await sleep(query.includes("zoom=1") ? 30000 : 8000); // textures, the orc model (slower at 2x), the terrain bake, the sprite
}
const shot = async (name, clip) => save(name, (await send("Page.captureScreenshot", { format: "png", ...(clip ? { clip: { ...clip, scale: 2 } } : {}) })).result.data);

// a world box cut straight from the game canvas (its own pixels: with zoom=1 the canvas is drawn at twice the size)
const crop = async (name, [x0, y0, x1, y1]) => save(name, await evalJs(`(() => { const P = __wallPreview, f = P.fit(), cv = P.canvas, k = cv.width / cv.clientWidth;
  const sw = ${x1 - x0} * f.s * k, sh = ${y1 - y0} * f.s * k, out = document.createElement("canvas"); out.width = Math.round(sw); out.height = Math.round(sh);
  out.getContext("2d").drawImage(cv, (f.ox + ${x0} * f.s) * k, (f.oy + ${y0} * f.s) * k, sw, sh, 0, 0, sw, sh);
  return out.toDataURL("image/png").split(",")[1]; })()`));

// a sheet of frames of a world box, one every `dt` s of scene time from scene time `from` (mod the loop `period`), in
// the page (the preview runs slow=k: k x the wall time per frame, so every frame is caught)
const sheet = async (name, box, from, period, n, dt, cols = 6) => save(name, await evalJs(`(async () => {
  const P = __wallPreview, f = P.fit(), cv = P.canvas, k = cv.width / cv.clientWidth, [x0, y0, x1, y1] = ${JSON.stringify(box)};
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

// wait for scene time `at` (mod `period`, the next loop)
const waitT = (at, period) => evalJs(`(async () => { const P = __wallPreview, next = () => new Promise((r) => requestAnimationFrame(r));
  const base = Math.ceil((P.sceneT() - ${at}) / ${period} + 0.05) * ${period} + ${at}; while (P.sceneT() < base) await next(); })()`);
// the same frames as sheet(), one PNG each in <out>/gif_frames/<name>/ (gif made outside the repo: ~/nexin-art-work/gif-tool)
const frames = async (name, box, from, period, n, dt) => {
  const n2 = await evalJs(`(async () => {
    const P = __wallPreview, f = P.fit(), cv = P.canvas, k = cv.width / cv.clientWidth, [x0, y0, x1, y1] = ${JSON.stringify(box)};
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

// the same crop with the server's 24 x 120 rect outlined (1 px magenta): the drawn wall stands on it
const cropRect = async (name, box, [rx, ry]) => save(name, await evalJs(`(() => { const P = __wallPreview, f = P.fit(), cv = P.canvas, k = cv.width / cv.clientWidth;
  const [x0, y0, x1, y1] = ${JSON.stringify(box)}, s = f.s * k, sw = (x1 - x0) * s, sh = (y1 - y0) * s, out = document.createElement("canvas");
  out.width = Math.round(sw); out.height = Math.round(sh); const o = out.getContext("2d");
  o.drawImage(cv, (f.ox + x0 * f.s) * k, (f.oy + y0 * f.s) * k, sw, sh, 0, 0, sw, sh);
  o.strokeStyle = "#ff00ff"; o.lineWidth = 1; o.strokeRect((${rx} - 12 - x0) * s + 0.5, (${ry} - 60 - y0) * s + 0.5, 24 * s, 120 * s);
  return out.toDataURL("image/png").split(",")[1]; })()`));

const want = (k) => !process.env.ONLY || process.env.ONLY.split(",").includes(k); // ONLY=1,2,3,perf: some of them
try {
  const PER = await (async () => { await open("", 1280, 720); return evalJs("__wallPreview.period"); })();
  const { bank: B, river: R } = await evalJs("__wallPreview.spots");
  const HIT0 = 3.6, DT = 0.65, DOWN = HIT0 + 9 * DT, RIVER_END = 8.6, BITE = 1.25; // chonkWallScene
  const box = (s) => [s.x - 70, s.y - 115, s.x + 90, s.y + 75];
  // 1: the game view: a Wall on the bank (a grapple lodged in it), one in the river, a chonk 0 and a chonk 6 beside them
  if (want("1")) { await waitT(2.2, PER); await shot("1_game_1280x720.png"); }
  // 2: 2x crops (zoom=1: the game drawing itself at twice the size) of each stage, the fallen pose, the waterline, the rect
  if (want("2")) {
    await open("zoom=1", 1920, 1080);
    for (const [nm, t] of [["stage0", 3.2], ["stage1", HIT0 + DT + 0.35], ["stage2", HIT0 + 4 * DT + 0.35], ["stage3", HIT0 + 7 * DT + 0.35], ["fallen", DOWN + 0.75]]) {
      await waitT(t, PER); await crop(`2_${nm}_2x.png`, box(B));
    }
    await waitT(3.2, PER); await cropRect("2_rect_debug_2x.png", box(B), [B.x, B.y]);
    await open("zoom=1&follow=river", 1920, 1080);
    await waitT(3.2, PER); await crop("2_waterline_2x.png", box(R));
    await cropRect("2_rect_debug_river_2x.png", box(R), [R.x, R.y]);
  }
  // 3: 1/15 s strips (slow=4 so every frame is caught)
  if (want("3")) {
    await open("zoom=1&slow=4", 1920, 1080);
    await sheet("3_plant_strip.png", box(B), 0, PER, 8, 1 / 15, 8);
    await sheet("3_grapple_bite_strip.png", [B.x - 40, B.y - 110, B.x + 240, B.y + 40], BITE - 0.3, PER, 12, 1 / 15, 6);
    await sheet("3_hit_strip.png", box(B), HIT0 + 3 * DT - 0.02, PER, 6, 1 / 15, 6);
    await sheet("3_collapse_strip.png", box(B), DOWN + 0.05, PER, 21, 1 / 15, 7);
    await open("zoom=1&follow=river&slow=4", 1920, 1080);
    await sheet("3_timeout_last3s_strip.png", box(R), RIVER_END - 3, PER, 45, 1 / 15, 9);
    await sheet("3_timeout_collapse_strip.png", box(R), RIVER_END - 0.05, PER, 21, 1 / 15, 7);
  }
  if (want("perf")) { // the Walls' own cost per frame, 4x CPU throttle
    await open("", 1280, 720); await send("Emulation.setCPUThrottlingRate", { rate: 4 }); await waitT(2, PER);
    const ms = await evalJs(`(async () => { const a = []; for (let i = 0; i < 120; i++) { await new Promise((r) => requestAnimationFrame(r)); a.push(__wallPreview.cost().wall); }
      a.sort((x, y) => x - y); return { median: a[60], p95: a[114] }; })()`);
    console.log("wall ms/frame (4x throttle, 2 walls):", JSON.stringify(ms));
    await send("Emulation.setCPUThrottlingRate", { rate: 1 });
  }
} finally { ws.close(); chrome.kill(); server.close(); }
