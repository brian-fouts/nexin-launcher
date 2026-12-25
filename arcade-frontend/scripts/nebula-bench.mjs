#!/usr/bin/env node
// Nexin Nebula's frame gate (docs/tech/nexin-nebula.md F): the twelve-ship art view at 1920x1080 for 10 s with the CPU
// slowed 4x. Prints median fps and the 95th percentile frame; exit 1 when it misses median >= 30 fps or p95 <= 33 ms.
//   node scripts/nebula-bench.mjs [view] [slowdown]
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const here = fileURLToPath(new URL("..", import.meta.url));
if (!process.env.NEXIN_HARNESS) process.exit(spawnSync(join(here, "../scripts/harness.sh"), ["--max", "4m", "--", process.execPath, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
const [view = "twelve", slow = "4"] = process.argv.slice(2), port = 5460 + Math.floor(Math.random() * 40), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
spawn(process.execPath, [join(here, "node_modules/vite/bin/vite.js"), "--port", String(port), "--strictPort", "--host", "127.0.0.1"], { cwd: here, stdio: "ignore" });
for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/`)).ok) break; } catch { /* not up yet */ } await sleep(250); }
const chrome = spawn(process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--mute-audio", "--remote-debugging-pipe", "--no-first-run",
  "--no-default-browser-check", "--use-angle=metal", `--user-data-dir=${mkdtempSync(join(tmpdir(), "nebula-"))}`, "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
let id = 1, buf = ""; const wait = new Map();
chrome.stdio[4].on("data", (d) => { buf += d.toString("utf8"); let i; while ((i = buf.indexOf("\0")) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); if (m.id) { wait.get(m.id)(m.result); wait.delete(m.id); } } });
const send = (method, params = {}, sessionId) => new Promise((ok) => { wait.set(id, ok); chrome.stdio[3].write(JSON.stringify({ id: id++, method, params, ...(sessionId ? { sessionId } : {}) }) + "\0"); });
const { targetId } = await send("Target.createTarget", { url: "about:blank" }), { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
const S = (m, p) => send(m, p, sessionId), ev = async (e) => (await S("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result?.value;
await S("Page.enable"); await S("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await S("Page.navigate", { url: `http://127.0.0.1:${port}/nexin-nebula?art&bare&view=${view}` });
for (let i = 0; i < 120 && !(await ev("!!window.__nebula?.ready")); i++) await sleep(250);
await S("Emulation.setCPUThrottlingRate", { rate: +slow }); await sleep(1500);
const f = await ev(`new Promise((ok) => { const out = []; let last = performance.now(); const end = last + 10000; const step = (t) => { out.push(t - last); last = t; t < end ? requestAnimationFrame(step) : ok(out.slice(1)); }; requestAnimationFrame(step); })`);
f.sort((a, b) => a - b); const med = f[f.length >> 1], p95 = f[Math.floor(f.length * 0.95)], pass = 1000 / med >= 30 && p95 <= 33.4;
console.log(`${pass ? "PASS" : "FAIL"} ${view} 1920x1080, CPU ${slow}x slower: median ${(1000 / med).toFixed(0)} fps, p95 ${p95.toFixed(1)} ms, worst ${f.at(-1).toFixed(1)} ms, ${f.length} frames`, JSON.stringify(await ev("window.__nebula")));
await send("Browser.close"); process.exit(pass ? 0 : 1);
