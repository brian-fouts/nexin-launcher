#!/usr/bin/env node
// Of Fire and Fang's SH7 shadow-mask check (cto SH7 harness test, step 6a): opens ?shademask=1 (fangShadeMaskPage.ts)
// in the Mac's headless Chrome (always muted, under scripts/harness.sh), which renders the real scene's shadows
// top-down at the server's shares (fangShadeMask.json from scripts/fang-map-export.py, one with 20 walls / towers) and
// compares every nav cell with the server's shade_layer. Pass per case: >= 95% of cells agree and every mismatch is
// within 1 cell of a shadow edge. --out <dir> keeps the diff pictures (grey both shade, red server only, blue drawn
// only, yellow roofed covers left out). Exits non-zero on a fail.
//
// Usage: node scripts/fang-shade-mask.mjs [--url http://localhost:5300/of-fire-and-fang?shademask=1] [--out dir]
//        [--tile 60] [--json]
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
const url = arg("url", "http://localhost:5300/of-fire-and-fang?shademask=1") + `&tile=${arg("tile", "40")}`;
const outDir = arg("out", null);
const dpr = 1;

// ---------------------------------------------------------------------------------------------------- CDP over a pipe
const prof = mkdtempSync(join(tmpdir(), "fang-mask-"));
const chromeArgs = ["--headless=new", "--mute-audio", "--remote-debugging-pipe", "--no-first-run", "--no-default-browser-check",
  `--user-data-dir=${prof}`, "--window-size=800,800", "--enable-precise-memory-info", "--autoplay-policy=no-user-gesture-required",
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
  await s("Emulation.setDeviceMetricsOverride", { width: 800, height: 800, deviceScaleFactor: dpr, mobile: false });
  await s("Page.navigate", { url });
  const t0 = Date.now();
  let res = null;
  while (Date.now() - t0 < 240000 && !(res = await evalJs("window.__shadeMask ?? null"))) await sleep(1000);
  if (!res) { console.error("no result in 240 s", errors.slice(0, 5)); return 2; }
  if (outDir) {
    mkdirSync(outDir, { recursive: true });
    for (const c of res) writeFileSync(join(outDir, `mask-u${c.u}${c.built ? "-built" : ""}.png`), Buffer.from(c.png.split(",")[1], "base64"));
  }
  const rows = res.map(({ png, ...c }) => c);
  if (flag("casters")) console.log(await evalJs("window.__shadeCasters"));
  for (const e of errors.slice(0, 5)) console.error(`page error: ${e}`);
  if (flag("json")) console.log(JSON.stringify(rows));
  else for (const c of rows) console.log(`${c.pass ? "ok  " : "FAIL"} SH7 share ${c.u} (bucket ${c.bucket}, sun ${c.sun.map((v) => v.toFixed(1)).join("/")})${c.built ? ` + ${c.built} built` : ""}: ${c.share}% of ${c.cells} cells agree, ${c.far} mismatches away from an edge (by distance ${JSON.stringify(c.depth)}, largest group ${c.biggest}${c.lowSun ? `, sun ${c.el} deg: specks allowed (${c.el < 12 ? "<= 3 cells, <= 40" : "<= 2 cells, <= 20"})` : ""})${c.far ? ` e.g. ${JSON.stringify(c.farAt.slice(0, 12))}` : ""} (${c.ms} ms, drawn shaded ${c.drawn})`);
  return rows.length >= 8 && rows.every((c) => c.pass) ? 0 : 1; // 7 shares (0.01 ... 0.99) + the built case
}

const clean = () => { chrome.kill(); try { rmSync(prof, { recursive: true, force: true }); } catch { /* Chrome still closing: the harness deletes it */ } };
main().then((code) => { clean(); process.exit(code); },
  (e) => { console.error(e); clean(); process.exit(2); });
