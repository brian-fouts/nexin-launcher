#!/usr/bin/env node
// Step 14 art review capture: opens the bundled review page (page.ts, see run.sh) in the Mac's headless Chrome
// (muted, 1280x720 at devicePixelRatio 2, as on a Retina screen) and saves a PNG every 1/15 s of game time until the
// throw is home (fNNN.png), plus a 4x close-up of the same frame around the hook head (zNNN.png: the real render
// magnified, 320x180 page px), and the per-capture chain measures (stats.json). No dependencies (Node 16 ok).
// Usage: node run.mjs --page file:///tmp/x/index.html --out <folder>
import { spawnSync as harnessSpawn } from "node:child_process";
import { realpathSync as harnessReal } from "node:fs";
import { fileURLToPath as harnessPath, pathToFileURL as harnessUrl } from "node:url";
if (process.argv[1] && import.meta.url === harnessUrl(harnessReal(process.argv[1])).href && !process.env.NEXIN_HARNESS) { // under scripts/harness.sh: no Chrome, profile or temp file outlives this script
  const h = harnessPath(new URL("../../../scripts/harness.sh", import.meta.url));
  process.exit(harnessSpawn(h, ["--max", "20m", "--", process.execPath, ...process.execArgv, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const page = arg("page"), outDir = arg("out");
mkdirSync(outDir, { recursive: true });
const prof = mkdtempSync(join(tmpdir(), "chain-review-"));
const chrome = spawn(CHROME, ["--headless=new", "--mute-audio", "--remote-debugging-pipe", "--no-first-run", "--no-default-browser-check",
  `--user-data-dir=${prof}`, "--window-size=1280,720", "--allow-file-access-from-files", "about:blank"], { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
chrome.stderr.on("data", () => {});
const out = chrome.stdio[3], inp = chrome.stdio[4];
let nextId = 1, buf = "";
const waiting = new Map();
inp.on("data", (d) => {
  buf += d.toString("utf8");
  let i;
  while ((i = buf.indexOf("\0")) >= 0) {
    const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    if (m.id && waiting.has(m.id)) { const [ok, ko] = waiting.get(m.id); waiting.delete(m.id); m.error ? ko(new Error(JSON.stringify(m.error))) : ok(m.result); }
  }
});
const send = (method, params = {}, sessionId) => new Promise((ok, ko) => {
  const id = nextId++;
  waiting.set(id, [ok, ko]);
  out.write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + "\0");
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => send(m, p, sessionId);
  const evalJs = async (expr) => (await s("Runtime.evaluate", { expression: expr, returnByValue: true })).result.value;
  await s("Page.enable");
  await s("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 2, mobile: false });
  await s("Page.navigate", { url: page });
  await sleep(1500);
  const ticks = await evalJs("window.__review.ticks");
  if (!ticks) throw new Error("no window.__review");
  let n = 0;
  for (let tick = 0; tick < ticks - 1; n++) {
    const { data } = await s("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(outDir, `f${String(n).padStart(3, "0")}.png`), Buffer.from(data, "base64"));
    const h = await evalJs("window.__review.hook");
    const x = Math.max(0, Math.min(1280 - 320, h.x - 160)), y = Math.max(0, Math.min(720 - 180, h.y - 90));
    const z = await s("Page.captureScreenshot", { format: "png", clip: { x, y, width: 320, height: 180, scale: 2 } });
    writeFileSync(join(outDir, `z${String(n).padStart(3, "0")}.png`), Buffer.from(z.data, "base64"));
    tick = await evalJs("window.__review.step()");
  }
  const stats = await evalJs("window.__review.stats");
  writeFileSync(join(outDir, "stats.json"), JSON.stringify(stats));
  const worst = (k) => stats.reduce((m, r) => (r[k] > m[k] ? r : m), stats[0] ?? { [k]: 0, frame: -1 });
  const r = worst("ring"), hd = worst("head");
  console.log(`${n} frames (1/15 s apart) in ${outDir}; ring turn worst ${r.ring} deg (f${r.frame}), head turn per capture worst ${hd.head} deg (f${hd.frame})`);
}
try { await main(); } catch (e) { console.error(e); process.exitCode = 1; }
chrome.kill();
await sleep(300);
try { rmSync(prof, { recursive: true, force: true }); } catch { /* chrome may still hold it */ }
