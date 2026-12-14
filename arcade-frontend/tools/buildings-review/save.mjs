#!/usr/bin/env node
// Saves a review page's images (window.__review: { name: PNG data URL, ..., stats }) without Playwright: the Mac's
// own headless Chrome (always muted) over CDP (--remote-debugging-pipe), as scripts/castle-bench.mjs. Node 16 ok.
// Usage: node tools/buildings-review/save.mjs <page url, e.g. http://127.0.0.1:5300/tools/buildings-review/levels.html> <out dir>
import { spawnSync as harnessSpawn } from "node:child_process";
import { realpathSync as harnessReal } from "node:fs";
import { fileURLToPath as harnessPath, pathToFileURL as harnessUrl } from "node:url";
if (process.argv[1] && import.meta.url === harnessUrl(harnessReal(process.argv[1])).href && !process.env.NEXIN_HARNESS) { // under scripts/harness.sh: no Chrome, profile or temp file outlives this script
  const h = harnessPath(new URL("../../../scripts/harness.sh", import.meta.url));
  process.exit(harnessSpawn(h, ["--max", "2h", "--", process.execPath, ...process.execArgv, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [url, outDir] = process.argv.slice(2);
if (!url || !outDir) { console.error("usage: save.mjs <url> <out dir>"); process.exit(2); }
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const prof = mkdtempSync(join(tmpdir(), "review-save-"));
const chrome = spawn(CHROME, ["--headless=new", "--mute-audio", "--remote-debugging-pipe", "--no-first-run",
  "--no-default-browser-check", `--user-data-dir=${prof}`, "--window-size=1400,900", "about:blank"],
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

let code = 1;
try {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const ev = async (expr) => (await send("Runtime.evaluate", { expression: expr, returnByValue: true }, sessionId)).result.value;
  await send("Page.navigate", { url }, sessionId);
  const t0 = Date.now();
  while (!(await ev("!!window.__review").catch(() => false))) {
    if (Date.now() - t0 > 600000) throw new Error("timed out waiting for window.__review");
    await sleep(500);
  }
  const keys = await ev("Object.keys(window.__review)");
  mkdirSync(outDir, { recursive: true });
  const stats = {};
  for (const k of keys) {
    const v = await ev(`window.__review[${JSON.stringify(k)}]`);
    if (typeof v === "string" && v.startsWith("data:image/png")) writeFileSync(join(outDir, `${k}.png`), Buffer.from(v.slice(v.indexOf(",") + 1), "base64"));
    else stats[k] = v;
  }
  console.log(JSON.stringify(stats, null, 1));
  code = stats.error ? 1 : 0;
} catch (e) { console.error(e); }
chrome.kill();
await sleep(300);
try { rmSync(prof, { recursive: true, force: true }); } catch { /* chrome may still hold it */ }
process.exit(code);
