#!/usr/bin/env node
// Nexin Nebula review pictures: starts a dev server, opens /nexin-nebula?art in headless Chrome (muted) at the size of
// the game's play view, and saves PNGs and frame strips. No dependencies: CDP over a pipe.
//   node scripts/nebula-shots.mjs <out dir> "<name>|<query>|<w>x<h>[@dpr][|<from>-<to>[|<x>,<y>,<w>,<h>]]" ...
// With <from>-<to> (seconds) it films: one picture every 1/30 s of the page's own clock, cut to the box if one is given.
// A size ending in "!" saves the canvas of a &sprite page with its clear ground.
// The play view (header, top bar and bottom panel taken off): 1280 x 720 -> 1280x430, 1920 x 1080 -> 1920x790.
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const here = fileURLToPath(new URL("..", import.meta.url));
if (!process.env.NEXIN_HARNESS) process.exit(spawnSync(join(here, "../scripts/harness.sh"), ["--max", "10m", "--", process.execPath, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
const [out, ...jobs] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const port = 5390 + Math.floor(Math.random() * 60), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
spawn(process.execPath, [join(here, "node_modules/vite/bin/vite.js"), "--port", String(port), "--strictPort", "--host", "127.0.0.1"], { cwd: here, stdio: "ignore" });
for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/`)).ok) break; } catch { /* not up yet */ } await sleep(250); }
const chrome = spawn(process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--mute-audio", "--remote-debugging-pipe", "--no-first-run",
  "--no-default-browser-check", "--use-angle=metal", "--hide-scrollbars", `--user-data-dir=${mkdtempSync(join(tmpdir(), "nebula-"))}`, "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
let id = 1, buf = ""; const wait = new Map(), logs = [];
chrome.stdio[4].on("data", (d) => { buf += d.toString("utf8"); let i; while ((i = buf.indexOf("\0")) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
  if (m.id) { const [ok, ko] = wait.get(m.id); wait.delete(m.id); m.error ? ko(new Error(JSON.stringify(m.error))) : ok(m.result); }
  else if (m.method === "Runtime.exceptionThrown") logs.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  else if (m.method === "Runtime.consoleAPICalled" && /error|warning/.test(m.params.type)) logs.push(m.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 1500)); } });
const send = (method, params = {}, sessionId) => new Promise((ok, ko) => { wait.set(id, [ok, ko]); chrome.stdio[3].write(JSON.stringify({ id: id++, method, params, ...(sessionId ? { sessionId } : {}) }) + "\0"); });
const { targetId } = await send("Target.createTarget", { url: "about:blank" }), { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
const S = (m, p) => send(m, p, sessionId); await S("Page.enable"); await S("Runtime.enable");
const ev = async (e) => (await S("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result.value;
const shot = async (file, clip) => writeFileSync(join(out, file), Buffer.from((await S("Page.captureScreenshot", { format: "png", ...(clip ? { clip } : {}) })).data, "base64"));
for (const j of jobs) {
  const [name, query, size, film, box] = j.split("|"), [, w, h, dpr] = size.match(/^(\d+)x(\d+)(?:@(\d))?!?$/);
  await S("Emulation.setDeviceMetricsOverride", { width: +w, height: +h, deviceScaleFactor: +(dpr || 1), mobile: false });
  await S("Page.navigate", { url: `http://127.0.0.1:${port}/nexin-nebula?art&bare&${film ? "step&" : ""}${query}` });
  let ok = false; for (let i = 0; i < 120 && !ok; i++) { await sleep(250); ok = await ev("!!window.__nebula?.ready").catch(() => false); }
  await sleep(300); if (!ok) console.log(`${name}: NOT READY`);
  if (size.endsWith("!")) { writeFileSync(join(out, `${name}.png`), Buffer.from((await ev("window.__nebula.png")).split(",")[1], "base64")); console.log(name); continue; }
  if (film) {
    const [from, to] = film.split("-").map(Number), [x, y, bw, bh] = (box || `0,0,${w},${h}`).split(",").map(Number);
    for (let i = 0; i <= Math.round(to * 30); i++) { await ev(`window.__nebulaStep(${i / 30})`); if (i / 30 >= from - 1e-6) await shot(`${name}-${String(i).padStart(3, "0")}.png`, { x, y, width: bw, height: bh, scale: 1 }); }
  }
  else await shot(`${name}.png`);
  console.log(name, JSON.stringify(await ev("window.__nebula")));
}
for (const l of new Set(logs)) console.log("LOG", l);
await send("Browser.close").catch(() => {}); process.exit(0);
