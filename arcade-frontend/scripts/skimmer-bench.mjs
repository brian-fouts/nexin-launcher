#!/usr/bin/env node
// Skimmer Skirmish's frame bench (v2 step 5, tech B2/V6): opens the bench scene (?bench=1: 12 ships on Ley Crossing,
// the galaxy and the platform chunks) in the Mac's headless Chrome (always muted), CPU throttled 4x over CDP, 1280x800,
// and prints window.__skimPerf. Exits non-zero when a limit fails. No dependencies: CDP over --remote-debugging-pipe.
//
// Usage: node scripts/skimmer-bench.mjs [--url http://localhost:5300/skimmer-skirmish?bench=1] [--secs 10] [--warm 5]
//        [--throttle 4] [--dpr 2] [--w 1280 --h 800] [--me x,y] [--power] [--shot out.png] [--json]
// --power (tech PW26): the power-ups mode at its fullest (24 ships, 4 clouds, 4 wells); run it at --w 1920 --h 1080 --dpr 1.
import { spawnSync as harnessSpawn } from "node:child_process";
import { realpathSync as harnessReal } from "node:fs";
import { fileURLToPath as harnessPath, pathToFileURL as harnessUrl } from "node:url";
if (process.argv[1] && import.meta.url === harnessUrl(harnessReal(process.argv[1])).href && !process.env.NEXIN_HARNESS) { // under scripts/harness.sh: no Chrome, profile or temp file outlives this script
  const h = harnessPath(new URL("../../scripts/harness.sh", import.meta.url));
  process.exit(harnessSpawn(h, ["--max", "2h", "--", process.execPath, ...process.execArgv, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const flag = (k) => process.argv.includes(`--${k}`);
const url = arg("url", "http://localhost:5300/skimmer-skirmish?bench=1") + (arg("me", null) ? `&me=${arg("me")}` : "") + (flag("power") ? "&power=1" : "");
const secs = Number(arg("secs", 10)), warm = Number(arg("warm", 5)), throttle = Number(arg("throttle", 4));
const dpr = Number(arg("dpr", 2)), shot = arg("shot", null);
const width = Number(arg("w", 1280)), height = Number(arg("h", 800));

/** [requirement, label, value, limit, "min" | "max"] (tech B2, V6). */
export const LIMITS = [
  ["B2", "median fps", (r) => r.fpsMedian, 30, "min"],
  ["B2", "arena ms (galaxy + chunks)", (r) => r.ms.arena, 8, "max"],
  ["V6b", "offscreen MB (measured total; budget 96, 64 below 4 GB)", (r) => r.offscreenMB, 96, "max"],
  ["V6", "galaxy layers", (r) => r.layers, 3, "max"],
];
/** With --power as well (tech PW26). */
export const POWER_LIMITS = [
  ["PW26", "power-ups ms", (r) => r.ms.power, 1.5, "max"],
  ["PW26", "p95 frame ms", (r) => r.p95, 33, "max"],
];

// ---------------------------------------------------------------------------------------------------- CDP over a pipe
const prof = mkdtempSync(join(tmpdir(), "skimmer-bench-"));
const chromeArgs = ["--headless=new", "--mute-audio", "--remote-debugging-pipe", "--no-first-run", "--no-default-browser-check",
  `--user-data-dir=${prof}`, `--window-size=${width},${height}`, "--enable-precise-memory-info", "--autoplay-policy=no-user-gesture-required",
  ...(flag("swiftshader") ? ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : []), "about:blank"];
const chrome = spawn(CHROME, chromeArgs, { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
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
  await s("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: dpr, mobile: false });
  await s("Page.navigate", { url });
  await sleep(warm * 1000);
  await s("Emulation.setCPUThrottlingRate", { rate: throttle });
  await sleep(2000);
  await evalJs("window.__skimPerf.frames.length = 0");
  const samples = [];
  for (let i = 0; i < secs; i++) { await sleep(1000); samples.push(await evalJs("JSON.parse(JSON.stringify(window.__skimPerf))")); }
  await s("Emulation.setCPUThrottlingRate", { rate: 1 });
  if (shot) {
    const { data } = await s("Page.captureScreenshot", { format: "png" });
    writeFileSync(shot, Buffer.from(data, "base64"));
  }
  const last = samples[samples.length - 1], r2 = (v) => Math.round(v * 100) / 100;
  const fr = [...last.frames].sort((a, b) => a - b), med = fr[Math.floor(fr.length / 2)] ?? 1e9;
  const mean = (f) => samples.reduce((a, x) => a + (f(x) ?? 0), 0) / samples.length;
  const r = { url, throttle, dpr, frames: fr.length, fpsMedian: r2(1000 / med),
    p95: r2(fr[Math.min(fr.length - 1, Math.ceil(0.95 * fr.length) - 1)] ?? 0),
    ms: Object.fromEntries(Object.keys(last.ms).map((k) => [k, r2(mean((x) => x.ms[k]))])),
    offscreenMB: last.offscreenMB, budgetMB: last.budgetMB, layers: last.layers, cam: last.cam };
  const checks = [...LIMITS, ...(flag("power") ? POWER_LIMITS : [])].map(([p, label, f, lim, kind]) => ({ p, label, value: f(r), lim, ok: kind === "min" ? f(r) >= lim : f(r) <= lim, kind }));
  if (flag("json")) console.log(JSON.stringify({ result: r, checks }));
  else {
    console.log(JSON.stringify(r, null, 1));
    for (const c of checks) console.log(`${c.ok ? "ok  " : "FAIL"} ${c.p} ${c.label}: ${c.value} (${c.kind} ${c.lim})`);
  }
  return checks.every((c) => c.ok) ? 0 : 1;
}

let code = 2;
try { code = await main(); } catch (e) { console.error(e); }
chrome.kill();
await sleep(300);
try { rmSync(prof, { recursive: true, force: true }); } catch { /* chrome may still hold it */ }
process.exit(code);
