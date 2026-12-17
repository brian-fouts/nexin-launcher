// Saves the Ice Shenanigans board review shots (review.ts): starts the arcade-frontend dev server and the Mac's Chrome
// headless (always muted) under scripts/harness.sh, then writes one PNG per recording and size.
// Usage: node save.mjs <out dir> <rec[@seconds]...>   (recordings from record.py in tools/ice-review/.out/<rec>.json;
// @seconds stops the replay at that time, e.g. two shots of one recording to compare frames)
import { spawnSync as harnessSpawn } from "node:child_process";
import { realpathSync as harnessReal } from "node:fs";
import { fileURLToPath as harnessPath, pathToFileURL as harnessUrl } from "node:url";
if (process.argv[1] && import.meta.url === harnessUrl(harnessReal(process.argv[1])).href && !process.env.NEXIN_HARNESS) { // under scripts/harness.sh: no Chrome, server or temp file outlives this script
  const h = harnessPath(new URL("../../../scripts/harness.sh", import.meta.url));
  process.exit(harnessSpawn(h, ["--max", "15m", "--", process.execPath, ...process.execArgv, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
import { spawn } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const root = harnessPath(new URL("../../", import.meta.url));
const outDir = path.resolve(process.argv[2] ?? "ice-review");
const recs = process.argv.slice(3);
fs.mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const vport = 5400 + Math.floor(Math.random() * 400), port = 9300 + Math.floor(Math.random() * 500);
const vite = spawn(process.execPath, [path.join(root, "node_modules/vite/bin/vite.js"), "--port", String(vport), "--strictPort"], { cwd: root, stdio: "ignore" });
const base = `http://127.0.0.1:${vport}`;
for (let i = 0; i < 100; i++) { try { await fetch(base); break; } catch { await sleep(200); } }
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "ice-review-"));
const chrome = spawn(CHROME, ["--headless=new", "--mute-audio", "--use-angle=metal", "--ignore-gpu-blocklist", `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`,
  "--force-device-scale-factor=1", "--window-size=1280,720", "about:blank"], { stdio: "ignore" });
let targets;
for (let i = 0; i < 50; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); break; } catch { await sleep(200); } }
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0; const pending = new Map();
ws.addEventListener("message", (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
  else if (d.method === "Runtime.exceptionThrown") console.error("page:", JSON.stringify(d.params.exceptionDetails).slice(0, 600));
  else if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") console.error("page:", JSON.stringify(d.params.args).slice(0, 400));
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evalJs = async (expr) => (await send("Runtime.evaluate", { expression: expr, returnByValue: true })).result?.result?.value;
await send("Runtime.enable");
try {
  for (const spec of recs) {
    const [rec, until] = spec.split("@");
    await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: `${base}/tools/ice-review/index.html?rec=${rec}${until ? `&until=${until}` : ""}` });
    let r;
    for (let i = 0; i < 240 && !r; i++) { await sleep(250); r = await evalJs("window.__review && JSON.stringify(window.__review)"); }
    if (!r) console.error("import:", (await send("Runtime.evaluate", { expression: "import('/tools/ice-review/review.ts').then(() => 'ok', (e) => String(e))", awaitPromise: true, returnByValue: true })).result?.result?.value);
    if (!r || r !== '"done"') throw new Error(`${rec}: ${r ?? "no output"} (${await evalJs("window.__prog")}) ${await evalJs("location.href + ' ' + document.readyState + ' ' + document.title")}`);
    const shot = await send("Page.captureScreenshot", { format: "png" });
    const f = path.join(outDir, `${spec.replace("@", "_at")}.png`);
    fs.writeFileSync(f, Buffer.from(shot.result.data, "base64"));
    console.log(f);
  }
} finally { ws.close(); chrome.kill(); vite.kill(); }
