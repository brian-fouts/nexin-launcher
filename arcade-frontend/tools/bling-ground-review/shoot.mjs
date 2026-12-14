#!/usr/bin/env node
// Bling ground review driver (review.ts): headless Chrome (--mute-audio), CDP over a pipe, no dependencies.
//   node shoot.mjs --out <dir> [--w 1280 --h 720] [--url http://localhost:5300] [--steps steps.json]
// Each step: { "name", "dx", "dy", "wheel", "eval"? } -> <dir>/<name>.png and the eval result printed as JSON.
// Without --steps: game zoom over your yard, max zoom in a yard corner and on the grass, and the check (d) table.
import { spawnSync as harnessSpawn } from "node:child_process";
import { realpathSync as harnessReal } from "node:fs";
import { fileURLToPath as harnessPath, pathToFileURL as harnessUrl } from "node:url";
if (process.argv[1] && import.meta.url === harnessUrl(harnessReal(process.argv[1])).href && !process.env.NEXIN_HARNESS) { // under scripts/harness.sh: no Chrome, profile or temp file outlives this script
  const h = harnessPath(new URL("../../../scripts/harness.sh", import.meta.url));
  process.exit(harnessSpawn(h, ["--max", "30m", "--", process.execPath, ...process.execArgv, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const base = arg("url", "http://localhost:5300"), outDir = arg("out", "shots");
const W = Number(arg("w", 1280)), H = Number(arg("h", 720));
mkdirSync(outDir, { recursive: true });
const DEFAULT = [
  { name: "yard-game", dx: 0, dy: 0, wheel: 0, eval: "__grounds()" },
  { name: "yard-max", dx: -330, dy: -330, wheel: -12 },
  { name: "yard-max-se", dx: 330, dy: 330, wheel: -12 },
];
const steps = arg("steps", null) ? JSON.parse(readFileSync(arg("steps"), "utf8")) : DEFAULT;

const prof = mkdtempSync(join(tmpdir(), "bling-review-"));
const chrome = spawn(CHROME, ["--headless=new", "--mute-audio", "--remote-debugging-pipe", "--no-first-run", "--no-default-browser-check",
  `--user-data-dir=${prof}`, `--window-size=${W},${H}`, "--use-angle=metal", "--ignore-gpu-blocklist", "about:blank"],
  { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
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
  const evalJs = async (expr) => {
    const r = await s("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600));
    return r.result.value;
  };
  await s("Page.enable");
  await s("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await s("Page.navigate", { url: `${base}/tools/bling-ground-review/index.html?perf=1` });
  for (let k = 0; !(await evalJs("!!window.__ready")); k++) {
    const e = await evalJs("window.__error");
    if (e || k > 240) throw new Error(e ?? "never ready");
    await sleep(500);
  }
  const results = {};
  for (const st of steps) {
    const view = await evalJs(`__at(${st.dx ?? 0}, ${st.dy ?? 0}, ${st.wheel ?? 0})`);
    if (st.eval) results[st.name] = await evalJs(st.eval);
    results[`${st.name}.view`] = view.map((v) => Math.round(v));
    if (st.shot !== false) {
      const { data } = await s("Page.captureScreenshot", { format: "png" });
      writeFileSync(join(outDir, `${st.name}.png`), Buffer.from(data, "base64"));
    }
  }
  console.log(JSON.stringify(results, null, 1));
  writeFileSync(join(outDir, "results.json"), JSON.stringify(results, null, 1));
}
main().then(() => 0, (e) => { console.error(e.message); return 1; }).then((code) => { chrome.kill(); setTimeout(() => { rmSync(prof, { recursive: true, force: true }); process.exit(code); }, 300); });
