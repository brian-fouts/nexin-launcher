// Frame-cost probe (art review: one live 1024 your-turn shot showed 11 FPS). Opens a scenario in headless Chrome
// (muted) over the DevTools protocol, records a 4 s performance trace and counts frames, long tasks, React renders
// of the bars and layouts. Usage: node tools/hud-shots/perf.mjs [shot] [width] [height]  (dev server must not run)
import { spawnSync as harnessSpawn } from "node:child_process";
import { realpathSync as harnessReal } from "node:fs";
import { fileURLToPath as harnessPath, pathToFileURL as harnessUrl } from "node:url";
if (process.argv[1] && import.meta.url === harnessUrl(harnessReal(process.argv[1])).href && !process.env.NEXIN_HARNESS) { // under scripts/harness.sh: no Chrome, profile or temp file outlives this script
  const h = harnessPath(new URL("../../../scripts/harness.sh", import.meta.url));
  process.exit(harnessSpawn(h, ["--max", "2h", "--", process.execPath, ...process.execArgv, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";

const [shot = "myturn", w = "1024", h = "720"] = process.argv.slice(2);
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const vite = spawn("npx", ["vite", "--port", "5198", "--strictPort"], { stdio: "ignore" });
const chrome = spawn(CHROME, ["--headless=new", "--mute-audio", "--remote-debugging-port=9333", `--window-size=${w},${Number(h) + 87}`,
  "--user-data-dir=/tmp/holdem-perf/profile", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(4000);
try {
  const targets = await (await fetch("http://127.0.0.1:9333/json")).json();
  const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  let id = 0; const pending = new Map(); const trace = [];
  ws.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { if (m.error) console.error(m.error); pending.get(m.id)(m.result); pending.delete(m.id); }
    if (m.method === "Tracing.dataCollected") trace.push(...m.params.value);
    if (m.method === "Tracing.tracingComplete") pending.get("done")?.();
  });
  const cdp = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  await cdp("Page.enable");
  await cdp("Page.navigate", { url: `http://localhost:5198/tools/hud-shots/index.html?ticket=x&shot=${shot}` });
  await sleep(2500);
  await cdp("Tracing.start", { categories: "devtools.timeline,disabled-by-default-devtools.timeline.frame,blink.user_timing", transferMode: "ReportEvents" });
  const probe = `new Promise((res) => { let n = 0, worst = 0, last = performance.now(); const t0 = last;
    const f = (now) => { n++; worst = Math.max(worst, now - last); last = now; if (now - t0 < 4000) requestAnimationFrame(f); else res({ fps: n / 4, worstFrameMs: Math.round(worst) }); };
    requestAnimationFrame(f); })`;
  let r = await cdp("Runtime.evaluate", { expression: probe, awaitPromise: true, returnByValue: true });
  if (!r?.result) { await sleep(1000); r = await cdp("Runtime.evaluate", { expression: probe, awaitPromise: true, returnByValue: true }); }
  const done = new Promise((res) => pending.set("done", res));
  await cdp("Tracing.end"); await done;
  const dur = (name) => trace.filter((e) => e.name === name && e.dur).reduce((a, e) => a + e.dur, 0) / 1000;
  const count = (name) => trace.filter((e) => e.name === name).length;
  const out = { shot, size: `${w}x${h}`, ...r.result.value, layouts: count("Layout"), layoutMs: Math.round(dur("Layout")),
    styleMs: Math.round(dur("UpdateLayoutTree")), paints: count("Paint"), paintMs: Math.round(dur("Paint")),
    scriptMs: Math.round(dur("FunctionCall") + dur("EvaluateScript")), longTasks: trace.filter((e) => e.name === "RunTask" && e.dur > 50000).length };
  writeFileSync(`/tmp/holdem-perf/${shot}-${w}.json`, JSON.stringify(trace));
  console.log(JSON.stringify(out));
  ws.close();
} finally { chrome.kill(); vite.kill(); }
