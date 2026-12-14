#!/usr/bin/env node
// CTO HL5: Chonk chains + meat hooks cost per frame. Opens the bundled bench page (entry.ts, see run.sh) in the Mac's
// headless Chrome (muted), CPU throttled 4x over CDP, samples window.__hookBench.cost() every frame and prints mean/p95
// ms of chains, hooks and both. No dependencies (Node 16 ok).
// Usage: node run.mjs --page file:///tmp/x/index.html [--w 1920] [--h 1080] [--secs 5] [--throttle 4]
import { spawnSync as harnessSpawn } from "node:child_process";
import { realpathSync as harnessReal } from "node:fs";
import { fileURLToPath as harnessPath, pathToFileURL as harnessUrl } from "node:url";
if (process.argv[1] && import.meta.url === harnessUrl(harnessReal(process.argv[1])).href && !process.env.NEXIN_HARNESS) { // under scripts/harness.sh: no Chrome, profile or temp file outlives this script
  const h = harnessPath(new URL("../../../scripts/harness.sh", import.meta.url));
  process.exit(harnessSpawn(h, ["--max", "2h", "--", process.execPath, ...process.execArgv, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const page = arg("page"), w = Number(arg("w", 1920)), h = Number(arg("h", 1080)), secs = Number(arg("secs", 5)), throttle = Number(arg("throttle", 4));
const prof = mkdtempSync(join(tmpdir(), "hook-bench-"));
const chrome = spawn(CHROME, ["--headless=new", "--mute-audio", "--remote-debugging-pipe", "--no-first-run", "--no-default-browser-check",
  `--user-data-dir=${prof}`, `--window-size=${w},${h}`, "--allow-file-access-from-files", "about:blank"], { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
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
const SAMPLER = `(() => { const b = window.__hookBench; if (!b) return false; const s = window.__hookSamples = [];
  const tick = () => { s.push(b.cost()); requestAnimationFrame(tick); }; requestAnimationFrame(tick); return true; })()`;

async function main() {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => send(m, p, sessionId);
  const evalJs = async (expr) => (await s("Runtime.evaluate", { expression: expr, returnByValue: true })).result.value;
  await s("Page.enable");
  await s("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await s("Page.navigate", { url: page });
  await sleep(2000);
  await s("Emulation.setCPUThrottlingRate", { rate: throttle });
  await sleep(1500);
  if (!(await evalJs(SAMPLER))) throw new Error("no window.__hookBench");
  await sleep(secs * 1000);
  const rows = await evalJs("window.__hookSamples");
  const r2 = (v) => Math.round(v * 100) / 100;
  const stat = (k) => { const v = rows.map((x) => x[k]).sort((a, b) => a - b);
    return { mean: r2(v.reduce((a, x) => a + x, 0) / v.length), p95: r2(v[Math.min(v.length - 1, Math.ceil(0.95 * v.length) - 1)]) }; };
  console.log(JSON.stringify({ w, h, throttle, frames: rows.length, chains: stat("chains"), hooks: stat("hooks"), total: stat("total") }));
}
try { await main(); } catch (e) { console.error(e); process.exitCode = 1; }
chrome.kill();
await sleep(300);
try { rmSync(prof, { recursive: true, force: true }); } catch { /* chrome may still hold it */ }
