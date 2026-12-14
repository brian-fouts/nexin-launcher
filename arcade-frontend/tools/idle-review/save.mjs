// Saves the Shroom World idle review (review.ts) as numbered JPEG frames at 30 fps, from a running arcade-frontend dev
// server, with the Mac's Chrome headless (always muted) driven over the DevTools protocol (Node 22's WebSocket).
// Usage: node save.mjs <base url, e.g. http://localhost:5300> <out dir>
import { spawnSync as harnessSpawn } from "node:child_process";
import { realpathSync as harnessReal } from "node:fs";
import { fileURLToPath as harnessPath, pathToFileURL as harnessUrl } from "node:url";
if (process.argv[1] && import.meta.url === harnessUrl(harnessReal(process.argv[1])).href && !process.env.NEXIN_HARNESS) { // under scripts/harness.sh: no Chrome, profile or temp file outlives this script
  const h = harnessPath(new URL("../../../scripts/harness.sh", import.meta.url));
  process.exit(harnessSpawn(h, ["--max", "2h", "--", process.execPath, ...process.execArgv, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [base, out] = process.argv.slice(2);
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn(CHROME, ["--headless=new", "--mute-audio", "--use-angle=metal", "--ignore-gpu-blocklist", `--remote-debugging-port=${port}`,
  "--window-size=960,540", "--force-device-scale-factor=2", `--user-data-dir=${join(out, ".chrome")}`, "about:blank"], { stdio: "ignore" });
// the heroes' strip (the camera follows the Paladin, so they stay here), at 3x: 1440 x 450 px
const CLIP = { x: 420, y: 190, width: 480, height: 150, scale: 1.5 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  let targets;
  for (let i = 0; i < 50 && !targets; i++) { await sleep(200); targets = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).catch(() => null); }
  const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  let id = 0; const pending = new Map();
  ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const evalJs = async (expr) => (await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;
  await send("Page.enable");
  await send("Page.navigate", { url: `${base}/tools/idle-review/index.html` });
  for (let i = 0; i < 300; i++) { await sleep(200); if (await evalJs("!!window.__ready || window.__error || false")) break; }
  const err = await evalJs("window.__error || ''");
  if (err) throw new Error(err);
  mkdirSync(out, { recursive: true });
  let n = 0;
  while (await evalJs("window.__step()")) {
    await evalJs("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))"); // layers composited
    const shot = await send("Page.captureScreenshot", { format: "jpeg", quality: 88, clip: CLIP });
    writeFileSync(join(out, `f${String(n++).padStart(4, "0")}.jpg`), Buffer.from(shot.result.data, "base64"));
  }
  console.log(`${n} frames in ${out}`);
  ws.close();
} finally { chrome.kill(); }
