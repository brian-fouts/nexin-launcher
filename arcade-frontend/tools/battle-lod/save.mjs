// Drives tools/battle-lod (build.ts) in the Mac's headless Chrome over the DevTools protocol (Node 22: global
// WebSocket). Always muted.
// Usage: node save.mjs <dev server base> <out dir> <query> [<query> ...]
//   each query is the page's (e.g. "mode=build&kind=footman"); outputs land in <out dir>:
//   build  -> <model>-battle.glb, <model>-battle.json (stats), <model>-atlas.png
//   ab     -> ab-<kind>-<zoom>[-fight].png + .json
//   motion -> motion/<kind>/<row>/fNNN.png + clip.json
import { spawnSync as harnessSpawn } from "node:child_process";
import { realpathSync as harnessReal } from "node:fs";
import { fileURLToPath as harnessPath, pathToFileURL as harnessUrl } from "node:url";
if (process.argv[1] && import.meta.url === harnessUrl(harnessReal(process.argv[1])).href && !process.env.NEXIN_HARNESS) { // under scripts/harness.sh: no Chrome, profile or temp file outlives this script
  const h = harnessPath(new URL("../../../scripts/harness.sh", import.meta.url));
  process.exit(harnessSpawn(h, ["--max", "2h", "--", process.execPath, ...process.execArgv, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
import { spawn } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { CASTLE_MODEL } from "./kinds.mjs";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const [base, out, ...queries] = process.argv.slice(2);
const port = 9800 + Math.floor(Math.random() * 150);
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "battle-lod-"));
const chrome = spawn(CHROME, ["--headless=new", "--mute-audio", "--use-angle=metal", "--ignore-gpu-blocklist", `--remote-debugging-port=${port}`,
  "--window-size=1800,1200", `--user-data-dir=${prof}`, "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 50; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); break; } catch { await sleep(200); } }
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0; const pending = new Map();
ws.addEventListener("message", (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evalJs = async (expr) => (await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;
ws.addEventListener("message", (m) => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") console.error("page:", JSON.stringify(d.params.exceptionDetails).slice(0, 600)); if (d.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(d.params.type)) console.error("console:", JSON.stringify(d.params.args).slice(0, 300)); });
await send("Runtime.enable");
fs.mkdirSync(out, { recursive: true });
let fail = 0;
for (const query of queries) {
  const p = new URLSearchParams(query), mode = p.get("mode") ?? "build", kind = p.get("kind");
  await send("Page.navigate", { url: `${base}/tools/battle-lod/index.html?${query}` });
  let r = null;
  await sleep(500);
  let pageError = null;
  const onErr = (m) => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") pageError = JSON.stringify(d.params.exceptionDetails).slice(0, 300); };
  ws.addEventListener("message", onErr);
  for (let i = 0; i < 1200 && !r && !pageError; i++) { await sleep(250); r = await evalJs("window.__out ? JSON.stringify(window.__out) : null"); }
  ws.removeEventListener("message", onErr);
  if (!r && pageError) r = JSON.stringify({ error: pageError });
  r = r ? JSON.parse(r) : null;
  if (!r || r.error) { console.error(query, "failed:", r?.error ?? "timeout"); fail = 1; continue; }
  const model = CASTLE_MODEL[kind] ?? kind;
  if (mode === "build") {
    fs.writeFileSync(path.join(out, `${model}-battle.glb`), Buffer.from(r.glb, "base64"));
    fs.writeFileSync(path.join(out, `${model}-atlas.png`), Buffer.from(r.atlas, "base64"));
    fs.writeFileSync(path.join(out, `${model}-battle.json`), JSON.stringify(r.stats, null, 1));
    console.log(model, JSON.stringify(r.stats));
  } else if (mode === "ab") {
    const name = `ab-${kind}-${p.get("zoom") ?? "0.67"}${p.get("fight") === "1" ? "-fight" : ""}`;
    fs.writeFileSync(path.join(out, `${name}.png`), Buffer.from(r.png, "base64"));
    fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify({ ...r.numbers, vatMB: r.vatMB }, null, 1));
    console.log(name, JSON.stringify(r.numbers.total), JSON.stringify(r.vatMB));
  } else if (mode === "clipdiff") {
    console.log(kind, JSON.stringify(r.stats));
  } else if (mode === "wagon") {
    const dir = path.join(out, "motion", "wagon", (p.get("clip") ?? "move") + (p.get("zoom") ? "-" + p.get("zoom") : ""));
    fs.mkdirSync(dir, { recursive: true });
    r.frames.forEach((f, i) => fs.writeFileSync(path.join(dir, `f${String(i).padStart(3, "0")}.png`), Buffer.from(f, "base64")));
    fs.writeFileSync(path.join(dir, "clip.json"), JSON.stringify(r.clip, null, 1));
    console.log(dir, JSON.stringify(r.clip));
  } else if (mode === "motion") {
    const dir = path.join(out, "motion", kind, (p.get("row") ?? "0") + (p.get("at") || p.get("atf") ? "-" + (p.get("tag") ?? "at") : "") + (p.get("frames") && p.get("frames") !== "12" ? "-" + p.get("frames") : ""));
    fs.mkdirSync(dir, { recursive: true });
    r.frames.forEach((f, i) => fs.writeFileSync(path.join(dir, `f${String(i).padStart(3, "0")}.png`), Buffer.from(f, "base64")));
    fs.writeFileSync(path.join(dir, "clip.json"), JSON.stringify({ ...r.clip, vat: r.vat }, null, 1));
    console.log(dir, r.frames.length, "frames");
  }
}
ws.close(); chrome.kill(); process.exit(fail);
