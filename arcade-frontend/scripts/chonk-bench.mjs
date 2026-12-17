#!/usr/bin/env node
// Chonk Sticks' frame bench (tech C44, the step-4 switch-on gate): opens /chonk-sticks?preview=bench (a 5v5 with 4 Flares,
// the bank fog, the fountain, waders) in the Mac's headless Chrome (always muted), 1280x720, CPU throttled 4x over CDP,
// samples window.__chonkBench.cost() every animation frame and prints mean/p95 of fog, fountain, wading, river flow and
// the whole frame, plus the frame rate. The 3D orcs need the private art served at /art/ (else the 2D fallback). Exits non-zero when a limit fails. No dependencies.
//
// Usage: node scripts/chonk-bench.mjs [--url http://localhost:5300/chonk-sticks?preview=bench] [--secs 10] [--warm 5]
//        [--throttle 4] [--dpr 1] [--shot out.png] [--json]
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
const url = arg("url", "http://localhost:5300/chonk-sticks?preview=bench");
const secs = Number(arg("secs", 10)), warm = Number(arg("warm", 5)), throttle = Number(arg("throttle", 4)), dpr = Number(arg("dpr", 1));

/** [requirement, label, value, limit, "min" | "max"] (docs/tech/chonk-sticks.md C44-C46). */
export const LIMITS = [
  ["C44", "fog p95 ms", (r) => r.fog.p95, 1, "max"],
  ["C46", "fps (median)", (r) => r.fps, 30, "min"],
  ["K8", "frame p95 ms", (r) => r.frame.p95, 33, "max"], // CTO K8 (feedback 2026-12-17 step 14): 5v5 at 4x
];

const prof = mkdtempSync(join(tmpdir(), "chonk-bench-"));
const chromeArgs = ["--headless=new", "--mute-audio", "--remote-debugging-pipe", "--no-first-run", "--no-default-browser-check",
  `--user-data-dir=${prof}`, "--window-size=1280,720", "--autoplay-policy=no-user-gesture-required", "about:blank"];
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

const SAMPLER = `(() => { const b = window.__chonkBench; const s = window.__chonkSamples = []; let last = performance.now();
  const tick = (now) => { const c = b.cost(); s.push({ dt: now - last, ...c }); last = now; requestAnimationFrame(tick); };
  requestAnimationFrame(tick); return true; })()`;

async function main() {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => send(m, p, sessionId);
  const evalJs = async (expr) => (await s("Runtime.evaluate", { expression: expr, returnByValue: true })).result.value;
  await s("Page.enable");
  await s("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: dpr, mobile: false });
  await s("Page.navigate", { url });
  await sleep(warm * 1000);
  await s("Emulation.setCPUThrottlingRate", { rate: throttle });
  await sleep(2000);
  if (!(await evalJs(SAMPLER))) throw new Error("no window.__chonkBench (is the page the bench preview?)");
  await sleep(secs * 1000);
  const rows = await evalJs("JSON.parse(JSON.stringify(window.__chonkSamples))");
  await s("Emulation.setCPUThrottlingRate", { rate: 1 });
  if (arg("shot", null)) writeFileSync(arg("shot"), Buffer.from((await s("Page.captureScreenshot", { format: "png" })).data, "base64"));
  const r2 = (v) => Math.round(v * 100) / 100;
  const stat = (k) => { const v = rows.map((x) => x[k]).sort((a, b) => a - b);
    return { mean: r2(v.reduce((a, x) => a + x, 0) / v.length), p95: r2(v[Math.min(v.length - 1, Math.ceil(0.95 * v.length) - 1)]) }; };
  const dts = rows.map((x) => x.dt).sort((a, b) => a - b);
  const r = { url, throttle, dpr, frames: rows.length, fps: r2(1000 / dts[Math.floor(dts.length / 2)]),
    frame: stat("dt"), fog: stat("fog"), fountain: stat("fountain"), wade: stat("wade"), flow: stat("flow"), total: stat("total") };
  const checks = LIMITS.map(([p, label, f, lim, kind]) => ({ p, label, value: f(r), lim, ok: kind === "min" ? f(r) >= lim : f(r) <= lim, kind }));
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
