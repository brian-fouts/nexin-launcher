#!/usr/bin/env node
// Of Fire and Fang soldier CA8 measure (F2b): perf.ts (index.html) in the Mac's headless Chrome (always --mute-audio)
// at a 4x CPU throttle, CDP over --remote-debugging-pipe, no dependencies. Prints window.__result as JSON:
// renderer.info (calls, triangles, textures, texture MB estimate) and the mixer + skinning ms per frame over 10 s.
//   node bench.mjs [--url http://localhost:5300] [--throttle 4] [--w 1920 --h 1080] [--shot out.png]
// Needs the arcade-frontend dev server with the private art at /art (copy the art build into public/art; never commit it).
import { spawnSync as harnessSpawn } from "node:child_process";
import { realpathSync as harnessReal } from "node:fs";
import { fileURLToPath as harnessPath, pathToFileURL as harnessUrl } from "node:url";
if (process.argv[1] && import.meta.url === harnessUrl(harnessReal(process.argv[1])).href && !process.env.NEXIN_HARNESS) { // under scripts/harness.sh
  const h = harnessPath(new URL("../../../scripts/harness.sh", import.meta.url));
  process.exit(harnessSpawn(h, ["--max", "10m", "--", process.execPath, ...process.execArgv, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const base = arg("url", "http://localhost:5300"), rate = Number(arg("throttle", 4)), W = Number(arg("w", 1920)), H = Number(arg("h", 1080));
const prof = mkdtempSync(join(tmpdir(), "fang-soldier-perf-"));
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
  await s("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await s("Emulation.setCPUThrottlingRate", { rate });
  await s("Page.navigate", { url: `${base}/tools/fang-soldier-perf/index.html` });
  for (let i = 0; i < 600; i++) {
    await sleep(1000);
    const r = (await s("Runtime.evaluate", { expression: "JSON.stringify(window.__result || null)", returnByValue: true })).result.value;
    if (r && r !== "null") {
      const shot = arg("shot", "");
      if (shot) { const { data } = await s("Page.captureScreenshot", { format: "png" }); (await import("node:fs")).writeFileSync(shot, Buffer.from(data, "base64")); }
      console.log(JSON.stringify({ throttle: rate, ...JSON.parse(r) })); return 0;
    }
  }
  console.error("no result in 10 min"); return 1;
}
main().then((c) => { chrome.kill(); process.exit(c); }, (e) => { console.error(e); chrome.kill(); process.exit(1); });
