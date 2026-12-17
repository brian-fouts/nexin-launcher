#!/usr/bin/env node
// Of Fire and Fang's frame bench (cto B1/L1, plan v1 step 4b): opens the bench scene (?bench=1: night, 32 torches, 24
// palisade runs, 6 vampires, 30 deer) in the Mac's headless Chrome (always muted) at 1280x800, CPU throttled 4x over
// CDP, and prints the real frame's renderer.info (draw calls, triangles, programs) and frame times. Exits non-zero
// when a limit fails. No dependencies: CDP over --remote-debugging-pipe, under scripts/harness.sh.
//
// Usage: node scripts/fang-bench.mjs [--url http://localhost:5300/of-fire-and-fang?bench=1] [--secs 10] [--warm 25]
//        [--throttle 4] [--dpr 1] [--side 0|1] [--shot out.png] [--json] [--day] (noon instead of night: SH9 by day)
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
if (!process.env.NEXIN_HARNESS) { // under scripts/harness.sh: no Chrome, profile or temp file outlives this script
  const h = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "scripts", "harness.sh");
  process.exit(spawnSync(h, ["--max", "15m", "--", process.execPath, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}

const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const flag = (k) => process.argv.includes(`--${k}`);
const url = arg("url", "http://localhost:5300/of-fire-and-fang?bench=1") + `&side=${arg("side", "0")}` + (flag("day") ? "&phase=day&t=150" : "");
const secs = Number(arg("secs", 10)), warm = Number(arg("warm", 25)), throttle = Number(arg("throttle", 4));
const dpr = Number(arg("dpr", 1)), shot = arg("shot", null);

/** [requirement, label, value, max] (docs/tech/of-fire-and-fang.md B1, L1). */
export const LIMITS = [
  ["B1", "draw calls", (r) => r.calls, 250], ["B1", "triangles", (r) => r.triangles, 1500000],
  ["B1", "p95 frame ms (4x throttle)", (r) => r.p95, 50],
  // SH9: the shadow pass alone (FangScene.shadowProbe: frames with minus without a shadow-map update, gl.finish timed)
  ["SH9", "shadow pass draw calls", (r) => r.shadow?.calls ?? Infinity, 60], ["SH9", "shadow pass triangles", (r) => r.shadow?.triangles ?? Infinity, 150000],
  ["SH9", "shadow pass ms (4x throttle)", (r) => r.shadow?.ms ?? Infinity, 2.5],
];

// ---------------------------------------------------------------------------------------------------- CDP over a pipe
const prof = mkdtempSync(join(tmpdir(), "fang-bench-"));
const chromeArgs = ["--headless=new", "--mute-audio", "--remote-debugging-pipe", "--no-first-run", "--no-default-browser-check",
  `--user-data-dir=${prof}`, "--window-size=1280,800", "--enable-precise-memory-info", "--autoplay-policy=no-user-gesture-required",
  ...(flag("swiftshader") ? ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : []), "about:blank"];
const chrome = spawn(CHROME, chromeArgs, { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
chrome.stderr.on("data", () => {});
const out = chrome.stdio[3], inp = chrome.stdio[4];
let nextId = 1, buf = "";
const waiting = new Map();
const errors = []; // the page's console errors and uncaught exceptions (a shader that fails to compile shows here)
inp.on("data", (d) => {
  buf += d.toString("utf8");
  let i;
  while ((i = buf.indexOf("\0")) >= 0) {
    const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 300));
    if (m.method === "Runtime.exceptionThrown") errors.push(String(m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text).slice(0, 300));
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
  await s("Runtime.enable");
  await s("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: dpr, mobile: false });
  await s("Page.navigate", { url });
  const t0 = Date.now();
  while (Date.now() - t0 < warm * 1000) await sleep(500);
  await s("Emulation.setCPUThrottlingRate", { rate: throttle });
  await sleep(2000);
  await evalJs("window.__fangFrames.length = 0");
  const samples = [];
  for (let i = 0; i < secs; i++) { await sleep(1000); samples.push(await evalJs("JSON.parse(JSON.stringify(window.__fangInfo ?? {}))")); }
  const fr = await evalJs("window.__fangFrames.slice()");
  const shadow = await evalJs("window.__fangShadowProbe ? window.__fangShadowProbe(30) : null"); // still throttled
  await s("Emulation.setCPUThrottlingRate", { rate: 1 });
  if (shot) writeFileSync(shot, Buffer.from((await s("Page.captureScreenshot", { format: "png" })).data, "base64"));
  const mean = (f) => Math.round(samples.reduce((a, x) => a + (f(x) ?? 0), 0) / samples.length);
  const o = [...fr].sort((a, b) => a - b);
  const r = { url, throttle, frames: fr.length, fps: Math.round(fr.length / secs * 10) / 10, p95: Math.round(o[Math.min(o.length - 1, Math.ceil(0.95 * o.length) - 1)] ?? 0),
    calls: mean((x) => x.calls), triangles: mean((x) => x.triangles), programs: samples.at(-1)?.programs ?? 0, shadow };
  const checks = LIMITS.map(([p, label, f, max]) => ({ p, label, value: f(r), max, ok: f(r) <= max }));
  checks.push({ p: "B1", label: "page errors (console.error, exceptions)", value: errors.length, max: 0, ok: errors.length === 0 });
  for (const e of errors.slice(0, 5)) console.error(`page error: ${e}`);
  if (flag("json")) console.log(JSON.stringify({ result: r, checks }));
  else { console.log(r); for (const c of checks) console.log(`${c.ok ? "ok  " : "FAIL"} ${c.p} ${c.label}: ${c.value} (max ${c.max})`); }
  return checks.every((c) => c.ok) ? 0 : 1;
}

const clean = () => { chrome.kill(); try { rmSync(prof, { recursive: true, force: true }); } catch { /* Chrome still closing: the harness deletes it */ } };
main().then((code) => { clean(); process.exit(code); },
  (e) => { console.error(e); clean(); process.exit(2); });
