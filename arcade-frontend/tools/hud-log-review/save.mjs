// Saves the bottom-panel log review shots (review.ts): starts the arcade-frontend dev server and the Mac's Chrome
// headless (always muted) under scripts/harness.sh, then writes full frames and bottom-panel crops as PNG.
// Usage: node save.mjs <out dir>
import { spawnSync as harnessSpawn } from "node:child_process";
import { realpathSync as harnessReal } from "node:fs";
import { fileURLToPath as harnessPath, pathToFileURL as harnessUrl } from "node:url";
if (process.argv[1] && import.meta.url === harnessUrl(harnessReal(process.argv[1])).href && !process.env.NEXIN_HARNESS) { // under scripts/harness.sh: no Chrome, server or temp file outlives this script
  const h = harnessPath(new URL("../../../scripts/harness.sh", import.meta.url));
  process.exit(harnessSpawn(h, ["--max", "10m", "--", process.execPath, ...process.execArgv, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
import { spawn } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const root = harnessPath(new URL("../../", import.meta.url));
const outDir = path.resolve(process.argv[2] ?? "hud-log-review");
fs.mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const vport = 5400 + Math.floor(Math.random() * 400), port = 9300 + Math.floor(Math.random() * 500);
const vite = spawn(process.execPath, [path.join(root, "node_modules/vite/bin/vite.js"), "--port", String(vport), "--strictPort"], { cwd: root, stdio: "ignore" });
const base = `http://127.0.0.1:${vport}`;
for (let i = 0; i < 100; i++) { try { await fetch(base); break; } catch { await sleep(200); } }
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "hud-log-review-"));
const chrome = spawn(CHROME, ["--headless=new", "--mute-audio", `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`,
  "--force-device-scale-factor=1", "--window-size=1920,1080", "about:blank"], { stdio: "ignore" });
let targets;
for (let i = 0; i < 50; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); break; } catch { await sleep(200); } }
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0; const pending = new Map();
ws.addEventListener("message", (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evalJs = async (expr) => (await send("Runtime.evaluate", { expression: expr, returnByValue: true })).result?.result?.value;
const jobs = [];
for (const scene of ["chonk", "ice"]) for (const size of [720, 1080]) for (const v of ["before", "log", "hover"]) jobs.push({ scene, size, v });
try {
  for (const { scene, size, v } of jobs) {
    const w = size === 1080 ? 1920 : 1280;
    await send("Emulation.setDeviceMetricsOverride", { width: w, height: size, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: `${base}/tools/hud-log-review/index.html?scene=${scene}&size=${size}&log=${v === "before" ? 0 : 1}&hover=${v === "hover" ? 1 : 0}` });
    let r;
    for (let i = 0; i < 60 && !r; i++) { await sleep(250); r = await evalJs("window.__review && JSON.stringify(window.__review)"); }
    if (!r) throw new Error(`${scene} ${size} ${v}: no output`);
    const geo = JSON.parse(await evalJs(`JSON.stringify((() => { const c = document.getElementById("game").getBoundingClientRect(), b = document.querySelector(".cmdbar").getBoundingClientRect(), w = document.getElementById("wrap").getBoundingClientRect(); return { canvasTop: c.top, canvasH: c.height, barTop: b.top, barH: b.height, wrapH: w.height }; })())`));
    const name = `${scene}_${w}_${v}`;
    const full = await send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(outDir, `${name}_full.png`), Buffer.from(full.result.data, "base64"));
    const crop = await send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: geo.barTop, width: w, height: geo.barH, scale: 1 } });
    fs.writeFileSync(path.join(outDir, `${name}_panel.png`), Buffer.from(crop.result.data, "base64"));
    console.log(name, JSON.stringify(geo));
  }
} finally { ws.close(); chrome.kill(); vite.kill(); }
