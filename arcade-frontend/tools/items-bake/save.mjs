// Saves the baked item frames (tools/items-bake/items.html: the totem and mine sprites; icons.html: the item icon atlas) with the Mac's Chrome headless over the DevTools protocol
// (Node 22: global WebSocket). Always muted.
// Usage: node save.mjs <vite dev server, e.g. http://localhost:5300> <out dir, e.g. public/sprites/chonk-sticks> <items|icons>
// Writes the frames as <name>.webp (or <name>.png / .json as the page says) into <out dir>, *-debug.png only if
// --debug-dir <dir> is given (the debug frame never ships). Fails if the frames together pass 256 KB (icons) / 400 KB (items).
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
const [base, out, page] = process.argv.slice(2);
const dbgAt = process.argv.indexOf("--debug-dir"), dbgDir = dbgAt > 0 ? process.argv[dbgAt + 1] : null;
const port = 9800 + Math.floor(Math.random() * 150);
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "items-bake-"));
const chrome = spawn(CHROME, ["--headless=new", "--mute-audio", "--use-angle=metal", "--ignore-gpu-blocklist", `--remote-debugging-port=${port}`,
  `--user-data-dir=${prof}`, "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 50; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); break; } catch { await sleep(200); } }
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0; const pending = new Map();
ws.addEventListener("message", (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evalJs = async (expr) => (await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;
ws.addEventListener("message", (m) => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") console.error("page:", JSON.stringify(d.params.exceptionDetails).slice(0, 400)); if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") console.error("console:", JSON.stringify(d.params.args).slice(0, 400)); });
await send("Runtime.enable");
await send("Page.navigate", { url: `${base}/tools/items-bake/${page}.html` });
let bake = null;
for (let i = 0; i < 600 && !bake; i++) { await sleep(500); bake = await evalJs("window.__bake || null"); }
if (!bake || bake.error) { console.error("bake failed:", bake?.error ?? "timeout"); chrome.kill(); process.exit(1); }
let total = 0;
const CAP = page.startsWith("icons") ? 256 : 400; // KB: the icon atlas (brief G: <= 256 KB); the item sprites together
for (const [name, url] of Object.entries(bake.frames)) {
  const debug = name.endsWith("-debug"), ext = url.startsWith("data:image/png") ? "png" : "webp";
  if (!debug) total += url.length * 0.75;
  if (debug && !dbgDir) continue;
  const f = path.join(debug ? dbgDir : out, `${name}.${ext}`);
  fs.writeFileSync(f, Buffer.from(url.split(",", 2)[1], "base64"));
  console.log(f, fs.statSync(f).size, "bytes");
}
if (bake.json) for (const [name, j] of Object.entries(bake.json)) { fs.writeFileSync(path.join(out, name), JSON.stringify(j, null, 1) + "\n"); console.log(path.join(out, name)); }
console.log("total", Math.round(total / 1024), "KB");
if (total > CAP * 1024) { console.error(`the frames total ${Math.round(total / 1024)} KB: over ${CAP} KB`); chrome.kill(); process.exit(1); }
const shotAt = process.argv.indexOf("--shot");
if (shotAt > 0) { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(process.argv[shotAt + 1], Buffer.from(r.result.data, "base64")); }
ws.close(); chrome.kill(); process.exit(0);
