// Saves the Chonk Sticks inventory step 3 review images (docs/art/chonk-sticks.md "Inventory plan step 3", review
// images 1-7) from a built arcade-frontend (vite build output), with the Mac's Chrome headless over the DevTools
// protocol (Node 22: global WebSocket). Serves the build itself (SPA fallback). Always muted. The perf job sets a 4x
// CPU throttle and reads BankFog's own per-frame cost (C41).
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
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "chonk-bank-review-"));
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
  await send("Page.navigate", { url: `${base}/chonk-sticks?preview=bank&${query}` });
  for (let i = 0; i < 120; i++) { await sleep(500); if (await evalJs("!!window.__bankPreview")) break; }
  await sleep(5000); // textures, the orc model, the terrain bake
}
const shot = async (name, clip) => save(name, (await send("Page.captureScreenshot", { format: "png", ...(clip ? { clip: { ...clip, scale: 2 } } : {}) })).result.data);
/** World rect -> screen clip (CSS px) on the current page. */
const clipOf = async (x0, y0, x1, y1) => evalJs(`(() => { const f = __bankPreview.fit(), c = __bankPreview.canvas.getBoundingClientRect();
  return { x: c.left + f.ox + ${x0} * f.s, y: c.top + f.oy + ${y0} * f.s, width: ${x1 - x0} * f.s, height: ${y1 - y0} * f.s }; })()`);

// greyscale stats over world-space boxes / discs of the game canvas, in the page
const STATS = `window.__stats = (boxes) => { const P = __bankPreview, f = P.fit(), cv = P.canvas, k = cv.width / cv.clientWidth;
  const im = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
  return boxes.map(([x0, y0, x1, y1, disc]) => { let g = 0, s = 0, n = 0, R = 0, G = 0, B = 0;
    for (let y = y0; y <= y1; y += 1.5) for (let x = x0; x <= x1; x += 1.5) {
      if (disc && Math.hypot(x - (x0 + x1) / 2, y - (y0 + y1) / 2) > (x1 - x0) / 2) continue;
      if (x < 0 || y < 0 || x > P.W || y > P.H) continue;
      const px = Math.round((f.ox + x * f.s) * k), py = Math.round((f.oy + y * f.s) * k), o = (py * cv.width + px) * 4;
      const r = im[o] / 255, gg = im[o + 1] / 255, b = im[o + 2] / 255, mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
      R += r; G += gg; B += b; g += 0.299 * r + 0.587 * gg + 0.114 * b; s += mx ? (mx - mn) / mx : 0; n++; }
    return { grey: g / n, sat: s / n, n, rgb: [R, G, B].map((v) => Math.round(255 * v / n)), rg: R / G }; }); };`;

// 8: the Flare's warm tint at t 1 s of its life (art check r1): R/G in the Flare circle vs the same disc unlit (flare=0)
// and vs the ally's circle (both revealed, neutral)
async function flareRun() {
  const flare = [1270 - 90, 190 - 90, 1270 + 90, 190 + 90, 1], ally = [1300 - 70, 450 - 70, 1300 + 70, 450 + 70, 1];
  await open("hook=0&t=1", 1280, 720); await shot("8_flare_t1_720.png"); await evalJs(STATS);
  const [on, al] = await evalJs(`__stats(${JSON.stringify([flare, ally])})`);
  await open("hook=0&flare=0&ally=0&fog=0&t=1", 1280, 720); await evalJs(STATS);
  const [bare] = await evalJs(`__stats(${JSON.stringify([flare])})`);
  const r = { flareRGB: on.rgb, flareRG: +on.rg.toFixed(3), allyRGB: al.rgb, allyRG: +al.rg.toFixed(3), sameDiscNoFogRGB: bare.rgb,
    sameDiscNoFogRG: +bare.rg.toFixed(3), rgRiseVsAlly: +(on.rg / al.rg - 1).toFixed(3), rgRiseVsSameDisc: +(on.rg / bare.rg - 1).toFixed(3) };
  fs.writeFileSync(path.join(outDir, "8_flare_measure.json"), JSON.stringify(r, null, 1));
  console.log("flare:", JSON.stringify(r));
}

async function perfRun() {
  // C41: BankFog's cost per frame at a 4x CPU throttle (every source on)
  await open("t=0.75", 1280, 720);
  await send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const perf = await evalJs(`(async () => { const xs = []; const t0 = performance.now(); __bankPreview.setT(null);
    while (performance.now() - t0 < 4000) { await new Promise((r) => requestAnimationFrame(r)); xs.push(window.__bankFogMs ?? -1); }
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    xs.sort((a, b) => a - b); return { mean, frames: xs.length, median: xs[xs.length >> 1], p95: xs[Math.floor(xs.length * 0.95)], max: xs[xs.length - 1] }; })()`);
  await send("Emulation.setCPUThrottlingRate", { rate: 1 });
  fs.writeFileSync(path.join(outDir, "c41_perf_720_4x.json"), JSON.stringify(perf, null, 1));
  console.log("C41 fog ms/frame at 4x:", JSON.stringify(perf));
}

try {
  if (process.env.PERF_ONLY) { await perfRun(); process.exit(0); }
  if (process.env.FLARE_ONLY) { await flareRun(); process.exit(0); }
  const quiet = "ally=0&hook=0&flare=0&t=0";
  // 1, 2: switch on, fog off / fog on with no sources
  for (const [w, h] of [[1280, 720], [1920, 1080]]) {
    await open(`fog=0&${quiet}`, w, h); await shot(`1_banks_nofog_${h}.png`);
    await open(`fog=1&${quiet}`, w, h); await shot(`2_fog_nosources_${h}.png`);
  }
  // 3: every source, two circles overlapping (t 0.75: hook over their bank, the Flare lit, the walker by it)
  for (const [w, h] of [[1280, 720], [1920, 1080]]) { await open("t=0.75", w, h); await shot(`3_fog_sources_${h}.png`); }
  // 4: 2x crops at 1920x1080
  const dress = await evalJs("__bankPreview.dress");
  const crops = [["reveal_edge", 1300 - 200, 450 - 60, 1300 + 40, 612], ["overlap", 1180, 230, 1628, 612]];
  const drag = dress.find((d) => d.kind === "drag" && d.x > 1088), bone = dress.filter((d) => d.kind === "bone" && d.x > 1088)[0];
  if (drag) crops.push(["drag_mark", drag.x - 90, drag.y - 60, drag.x + 90, drag.y + 60]);
  if (bone) crops.push(["bones", bone.x - 70, bone.y - 45, bone.x + 70, bone.y + 45]);
  const peb = dress.find((d) => d.kind === "pebbles" && d.x > 1088);
  if (peb) crops.push(["pebbles", peb.x - 60, peb.y - 40, peb.x + 60, peb.y + 40]);
  const sk = dress.find((d) => d.kind === "skull");
  if (sk) crops.push(["skull", sk.x - 50, sk.y - 35, sk.x + 50, sk.y + 35]);
  for (const [n, x0, y0, x1, y1] of crops) await shot(`4_crop_${n}.png`, await clipOf(x0, y0, x1, y1));
  // art check r1: the dirt patches (no orcs on them) at 2x, each bone kind at 4x
  await open(`fog=0&units=0&${quiet}`, 1920, 1080);
  for (const [i, d] of dress.filter((d) => d.kind === "scuff").slice(0, 10).filter((_, i) => i % 3 === 0).entries())
    await shot(`4_crop_scuff_${i}.png`, await clipOf(d.x - d.size * 2, d.y - d.size * 1.4, d.x + d.size * 2, d.y + d.size * 1.4));
  const shot4 = async (name, clip) => save(name, (await send("Page.captureScreenshot", { format: "png", clip: { ...clip, scale: 4 } })).result.data);
  for (const n of [0, 1, 2]) { const b = dress.find((d) => d.kind === "bone" && d.n === n);
    if (b) await shot4(`4_crop_bone_${["long", "rib", "jaw"][n]}_4x.png`, await clipOf(b.x - 22, b.y - 15, b.x + 22, b.y + 15)); }
  save("4_bone_sheet_12px_per_unit.png", await evalJs("__bankPreview.boneSheet(12)"));
  await open(`fog=1&${quiet}`, 1920, 1080);
  await shot("4_crop_mud_edge.png", await clipOf(1040, 300, 1260, 560));
  await open(`fog=0&${quiet}`, 1920, 1080);
  const own = dress.filter((d) => d.x < 540);
  const s0 = own.filter((d) => d.kind === "scuff")[1], s6 = own.find((d) => d.kind === "drag");
  await shot("4_crop_orc_chonk0_on_scuff.png", await clipOf(s0.x - 90, s0.y - 150, s0.x + 90, s0.y + 60));
  await shot("4_crop_orc_chonk6_on_drag.png", await clipOf(s6.x - 110, s6.y - 230, s6.x + 110, s6.y + 80));
  // 5: 1/15 s strips (3 s): the hook across and back with its circle; the walker with its circle
  await open("flare=0&t=0", 1280, 720);
  const strip = async (name, t0, secs, box) => {
    const b64 = await evalJs(`(async () => { const P = __bankPreview, f = P.fit(), cv = P.canvas, k = cv.width / cv.clientWidth;
      const [x0, y0, x1, y1] = ${JSON.stringify(box)}, sw = (x1 - x0) * f.s * k, sh = (y1 - y0) * f.s * k, n = ${Math.round(secs * 15)}, cols = 6;
      const out = document.createElement("canvas"); out.width = Math.round(sw * cols / 2); out.height = Math.round(sh * Math.ceil(n / cols) / 2);
      const o = out.getContext("2d"); o.font = "12px sans-serif"; o.fillStyle = "#fff";
      for (let i = 0; i < n; i++) { const t = ${t0} + i / 15; P.setT(t); await new Promise((r) => setTimeout(r, 260));
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const dx = (i % cols) * sw / 2, dy = Math.floor(i / cols) * sh / 2;
        o.drawImage(cv, (f.ox + x0 * f.s) * k, (f.oy + y0 * f.s) * k, sw, sh, dx, dy, sw / 2, sh / 2); o.fillText(t.toFixed(2) + " s", dx + 4, dy + 14); }
      return out.toDataURL("image/png").split(",")[1]; })()`);
    save(name, b64);
  };
  await strip("5_strip_hook.png", 0, 3, [900, 120, 1628, 560]);
  await open("hook=0&flare=0&t=0", 1280, 720);
  await strip("5_strip_walker.png", 0, 3.5, [1088, 0, 1628, 612]);
  // 6: before / after (same view)
  await open(`old=1&${quiet}`, 1280, 720); await shot("6_before_live.png");
  await open(`fog=1&${quiet}`, 1280, 720); await shot("6_after_switch_on.png");
  // 7: greyscale: fogged vs lit (the same enemy-bank boxes, no sources), dressing vs its grass, team colours
  const boxes = [[1180, 60, 1360, 220], [1180, 400, 1360, 560], [1380, 80, 1560, 240], [1400, 420, 1560, 560]];
  await open(`fog=0&units=0&${quiet}`, 1280, 720); await evalJs(STATS); // (no orcs on the dressing: they'd darken it)
  const lit = await evalJs(`__stats(${JSON.stringify(boxes)})`);
  const items = dress.filter((d) => d.kind === "scuff" || d.kind === "trample" || d.kind === "drag" || d.kind === "pebbles");
  const reach = (d) => d.kind === "scuff" ? d.size : d.kind === "pebbles" ? d.size + 4 : d.size * 0.35;
  const inner = await evalJs(`__stats(${JSON.stringify(items.map((d) => [d.x - reach(d), d.y - reach(d), d.x + reach(d), d.y + reach(d), 1]))})`);
  const ring = await evalJs(`__stats(${JSON.stringify(items.map((d) => [d.x - reach(d) - 60, d.y - reach(d) - 60, d.x + reach(d) + 60, d.y + reach(d) + 60, 1]))})`);
  await open(`fog=1&${quiet}`, 1280, 720); await evalJs(STATS);
  const fogged = await evalJs(`__stats(${JSON.stringify(boxes)})`);
  const team = [["#ff7b54", 0.299 * 255 + 0.587 * 123 + 0.114 * 84], ["#4cc9f0", 0.299 * 76 + 0.587 * 201 + 0.114 * 240]].map(([c, v]) => [c, v / 255]);
  const rows = items.map((d, i) => ({ kind: d.kind, x: Math.round(d.x), y: Math.round(d.y), patch: +inner[i].grey.toFixed(3),
    around: +ring[i].grey.toFixed(3), diff: +Math.abs(inner[i].grey - ring[i].grey).toFixed(3),
    teamGap: Math.min(...team.map(([, v]) => Math.abs(v - inner[i].grey))).toFixed(3) }));
  const fog = boxes.map((b, i) => ({ box: b, lit: +lit[i].grey.toFixed(3), fogged: +fogged[i].grey.toFixed(3),
    darker: +(1 - fogged[i].grey / lit[i].grey).toFixed(3), satLit: +lit[i].sat.toFixed(3), satFog: +fogged[i].sat.toFixed(3),
    desat: +(1 - fogged[i].sat / lit[i].sat).toFixed(3) }));
  const m = { fog, dressing: rows, maxDressDiff: Math.max(...rows.map((r) => r.diff)), minTeamGap: Math.min(...rows.map((r) => +r.teamGap)), team };
  fs.writeFileSync(path.join(outDir, "7_measurements.json"), JSON.stringify(m, null, 1));
  console.log(JSON.stringify({ fog, maxDressDiff: m.maxDressDiff, minTeamGap: m.minTeamGap }));
  await flareRun();
  await perfRun();
} finally { ws.close(); chrome.kill(); server.close(); }
