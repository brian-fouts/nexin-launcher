#!/usr/bin/env node
// Renders the Skimmer power-up review sheets (page.ts) into .out/ (gitignored): headless Chrome, muted, nothing online.
// Usage: node tools/skimmer-power-review/run.mjs [sheet ...] [--perf]   (from arcade-frontend; all sheets by default)
import { spawnSync as harnessSpawn } from "node:child_process";
import { realpathSync as harnessReal } from "node:fs";
import { fileURLToPath as harnessPath, pathToFileURL as harnessUrl } from "node:url";
if (process.argv[1] && import.meta.url === harnessUrl(harnessReal(process.argv[1])).href && !process.env.NEXIN_HARNESS) { // under scripts/harness.sh: no Chrome, profile or temp file outlives this script
  const h = harnessPath(new URL("../../../scripts/harness.sh", import.meta.url));
  process.exit(harnessSpawn(h, ["--max", "20m", "--", process.execPath, ...process.execArgv, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";

const here = harnessPath(new URL(".", import.meta.url)), out = join(here, ".out"), tmp = join(out, "tmp");
mkdirSync(tmp, { recursive: true });
const PY = `
import json, random
from arcade.games import skimmer as sk
out = {}
for name in ("Orbital Yards", "Relay Station", "Spoke Station"):
    n = 4 if name.startswith("Spoke") else 2
    g = sk.Game({"mode": "capture the flag", "powerups": True, "teams": n, "arena": name, "map": name}, random.Random(1))
    s = g.static()
    assert s["arena"] == name, (s["arena"], name)
    out[name] = {k: s[k] for k in ("grid", "tile", "w", "h", "stands", "capture_r", "pw")}
print(json.dumps(out))`;
writeFileSync(join(tmp, "maps.json"), execFileSync("python3", ["-c", PY], { cwd: join(here, "../../../arcade-backend"), env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" } }));
await build({ configFile: false, root: here, logLevel: "error", publicDir: false, build: { outDir: tmp, emptyOutDir: false, target: "es2022", minify: false, lib: { entry: join(here, "page.ts"), formats: ["iife"], name: "review", fileName: () => "page.js" } } });
writeFileSync(join(tmp, "index.html"), '<!doctype html><meta charset="utf-8"><script src="page.js"></script>');

const prof = mkdtempSync(join(tmpdir(), "skimmer-power-"));
const chrome = spawn(process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", "--mute-audio", "--remote-debugging-pipe", "--no-first-run", "--no-default-browser-check", `--user-data-dir=${prof}`, "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
let nextId = 1, buf = "";
const waiting = new Map();
chrome.stdio[4].setEncoding("utf8").on("data", (d) => {
  buf += d;
  for (let i; (i = buf.indexOf("\0")) >= 0;) {
    const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    const w = waiting.get(m.id);
    if (w) { waiting.delete(m.id); if (m.error) w[1](new Error(JSON.stringify(m.error))); else w[0](m.result); }
  }
});
const send = (method, params = {}, sessionId) => new Promise((ok, ko) => { waiting.set(nextId, [ok, ko]); chrome.stdio[3].write(JSON.stringify({ id: nextId++, method, params, ...(sessionId ? { sessionId } : {}) }) + "\0"); });
let code = 0;
try {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const ev = async (expression) => { const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  await send("Page.enable", {}, sessionId); await send("Runtime.enable", {}, sessionId);
  await send("Page.navigate", { url: harnessUrl(join(tmp, "index.html")).href }, sessionId);
  let names;
  for (let i = 0; i < 120 && !names; i++) { await new Promise((r) => setTimeout(r, 500)); names = await ev("window.__names"); }
  if (!names) throw new Error("the page did not start");
  const want = process.argv.slice(2).filter((a) => !a.startsWith("--")), perf = process.argv.includes("--perf");
  for (const n of want.length ? names.filter((x) => want.includes(x)) : perf ? [] : names) { writeFileSync(join(out, n + ".png"), Buffer.from((await ev(`__sheet(${JSON.stringify(n)})`)).split(",")[1], "base64")); console.log(join(out, n + ".png")); }
  if (perf) { await send("Emulation.setCPUThrottlingRate", { rate: 4 }, sessionId); await ev("__perf()"); console.log("4x CPU throttle", JSON.stringify(await ev("__perf()"))); }
} catch (e) { console.error(e); code = 1; }
chrome.kill();
await new Promise((r) => setTimeout(r, 300));
try { rmSync(prof, { recursive: true, force: true }); } catch { /* chrome may still hold it */ }
process.exit(code);
