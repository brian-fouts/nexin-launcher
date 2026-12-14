// Saves the archer volley review (review.ts) as numbered PNG frames every 1/15 s, from a running arcade-frontend dev
// server, with the Mac's Chrome headless (always muted) over the DevTools protocol (Node 22's WebSocket). Full frames,
// plus 3x crops when CLIP="x,y,w,h" (page px) is set.
// Usage: [CLIP=x,y,w,h] node save.mjs <base url, e.g. http://localhost:5300> <out dir> [rec, default L2]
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

const [base, out, rec = "L2"] = process.argv.slice(2);
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn(CHROME, ["--headless=new", "--mute-audio", "--use-angle=metal", "--ignore-gpu-blocklist", `--remote-debugging-port=${port}`,
  "--window-size=1280,720", "--force-device-scale-factor=1", `--user-data-dir=${join(out, ".chrome")}`, "about:blank"], { stdio: "ignore" });
const clip = process.env.CLIP?.split(",").map(Number);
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
  await send("Page.navigate", { url: `${base}/tools/arrow-review/index.html?rec=${rec}` });
  for (let i = 0; i < 300; i++) { await sleep(200); if (await evalJs("!!window.__ready || window.__error || false")) break; }
  const err = await evalJs("window.__error || ''");
  if (err) throw new Error(err);
  const { tb } = await evalJs("window.__info()");
  await evalJs(`window.__seek(${tb - 1.6})`);
  mkdirSync(out, { recursive: true });
  let n = 0;
  for (let t = tb - 1.6; t <= tb + 0.5; t += 1 / 15) {
    const ft = await evalJs("window.__step(4)");
    await evalJs("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))"); // layers composited
    const name = `${rec}_${String(n++).padStart(2, "0")}_${String(Math.round((ft - tb) * 1000)).replace("-", "m")}ms`;
    const full = await send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(out, `${name}.png`), Buffer.from(full.result.data, "base64"));
    if (clip) {
      const c = await send("Page.captureScreenshot", { format: "png", clip: { x: clip[0], y: clip[1], width: clip[2], height: clip[3], scale: 3 } });
      writeFileSync(join(out, `${name}_crop3x.png`), Buffer.from(c.result.data, "base64"));
    }
  }
  console.log(`${n} frames in ${out}`);
  ws.close();
} finally { chrome.kill(); }
