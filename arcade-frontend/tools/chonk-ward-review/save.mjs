// Saves the Chonk Sticks step 8 review shots (review.ts) from a running arcade-frontend dev server, with the Mac's
// Chrome headless over the DevTools protocol (Node 22: global WebSocket). Always muted (headless Chrome plays game
// sounds otherwise). The perf run sets a 4x CPU throttle.
// Usage: node save.mjs <base url, e.g. http://localhost:5317> <out dir> [scene:size ...]
import { spawnSync as harnessSpawn } from "node:child_process";
import { realpathSync as harnessReal } from "node:fs";
import { fileURLToPath as harnessPath, pathToFileURL as harnessUrl } from "node:url";
if (process.argv[1] && import.meta.url === harnessUrl(harnessReal(process.argv[1])).href && !process.env.NEXIN_HARNESS) { // under scripts/harness.sh: no Chrome, profile or temp file outlives this script
  const h = harnessPath(new URL("../../../scripts/harness.sh", import.meta.url));
  process.exit(harnessSpawn(h, ["--max", "2h", "--", process.execPath, ...process.execArgv, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
import { spawn } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const [base, outDir, ...jobs0] = process.argv.slice(2);
const jobs = jobs0.length ? jobs0 : ["ward:720", "ward:1080", "hook_base:1080", "hook_cap:1080", "perf:720", "perf:1080"];
fs.mkdirSync(outDir, { recursive: true });
const port = 9300 + Math.floor(Math.random() * 500);
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "chonk-review-"));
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
const evalJs = async (expr) => (await send("Runtime.evaluate", { expression: expr, returnByValue: true })).result?.result?.value;
try {
  for (const job of jobs) {
    const [scene, size] = job.split(":");
    await send("Emulation.setCPUThrottlingRate", { rate: scene === "perf" ? 4 : 1 });
    await send("Emulation.setDeviceMetricsOverride", { width: size === "1080" ? 1920 : 1280, height: size === "1080" ? 1080 : 720, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: `${base}/tools/chonk-ward-review/index.html?scene=${scene}&size=${size}` });
    let r;
    for (let i = 0; i < 900 && !r; i++) { await sleep(500); r = await evalJs("window.__review && JSON.stringify(window.__review)"); }
    if (!r) throw new Error(`${job}: no output`);
    const o = JSON.parse(r);
    if (o.error) throw new Error(`${job}: ${o.error}`);
    if (o.perf) { const f = path.join(outDir, `perf_${size}.json`); fs.writeFileSync(f, JSON.stringify({ throttle: 4, size, ...o.perf }, null, 1)); console.log(f, JSON.stringify(o.perf)); continue; }
    for (const [k, v] of Object.entries(o)) { const f = path.join(outDir, `${k}.png`); fs.writeFileSync(f, Buffer.from(v.split(",", 2)[1], "base64")); console.log(f); }
  }
} finally { ws.close(); chrome.kill(); }
