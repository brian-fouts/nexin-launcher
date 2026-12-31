#!/usr/bin/env node
// Nexin Tanks played for real on this machine: the game's own server (arcade.tools.local_game), this checkout's dev server
// and one headless Chrome (muted) with a page per player. Test Ann and Test Bo meet, drive, shoot; one is destroyed, walks
// the holding cell and comes back. Pictures and numbers go to --out. Local only.
// Usage: node scripts/tanks-play.mjs --out DIR [--python PATH] [--w 1920 --h 1080]
import { spawnSync as harnessSpawn } from "node:child_process";
import { realpathSync as harnessReal } from "node:fs";
import { fileURLToPath as harnessPath, pathToFileURL as harnessUrl } from "node:url";
if (process.argv[1] && import.meta.url === harnessUrl(harnessReal(process.argv[1])).href && !process.env.NEXIN_HARNESS) { // under scripts/harness.sh: nothing outlives this script
  const h = harnessPath(new URL("harness.sh", import.meta.url));
  process.exit(harnessSpawn(h, ["--max", "5m", "--", process.execPath, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chrome, devServer } from "./skimmer-hitch.mjs";

const argv = process.argv.slice(2), opt = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const out = path.resolve(opt("--out", ".")), W = Number(opt("--w", 1920)), H = Number(opt("--h", 1080)), port = 8100 + Math.floor(Math.random() * 800);
const root = harnessPath(new URL("..", import.meta.url)), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(out, { recursive: true });
process.env.ARCADE_BACKEND_URL = `http://127.0.0.1:${port}`;
const back = spawn(opt("--python", "python3"), ["-W", "ignore", "-m", "arcade.tools.local_game", "nexin-tanks", String(port)], { cwd: path.join(root, "arcade-backend"), env: { ...process.env, PYTHONPATH: path.join(root, "sdk/python") }, stdio: ["ignore", "ignore", "inherit"] });
const dev = await devServer(), c = chrome();
let bad = 0; const check = (what, ok, more = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what} ${more}`); if (!ok) bad++; };
const CODES = { w: "KeyW", s: "KeyS", a: "KeyA", d: "KeyD", " ": "Space" };
async function page(name) {
  const { targetId } = await c.send("Target.createTarget", { url: "about:blank", newWindow: true }), { sessionId } = await c.send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => c.send(m, p, sessionId), js = async (expression) => { const r = await s("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result.value; };
  await s("Page.enable"); await s("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false }); await s("Emulation.setFocusEmulationEnabled", { enabled: true });
  await s("Page.addScriptToEvaluateOnNewDocument", { source: "window.__errors=[];addEventListener('error',e=>__errors.push(String(e.message)));const ce=console.error;console.error=(...a)=>{__errors.push(a.map(String).join(' '));ce(...a)}" });
  await s("Page.navigate", { url: `${dev.url}/nexin-tanks?ticket=${encodeURIComponent(name)}` });
  const key = (k, down) => s("Input.dispatchKeyEvent", { type: down ? "rawKeyDown" : "keyUp", code: CODES[k], key: k });
  return { name, js, me: () => js("window.__tanks&&window.__tanks.me"), perf: () => js("({f:__tanks.frames,ms:[...__tanks.ms].sort((a,b)=>a-b),tanks:__tanks.tanks,shots:__tanks.shots,ppt:__tanks.ppt})"), key,
    hold: async (k, ms) => { await key(k, true); await sleep(ms); await key(k, false); },
    shot: async (f) => fs.writeFileSync(path.join(out, `${f}.png`), Buffer.from((await s("Page.captureScreenshot", { format: "png" })).data, "base64")),
    text: () => js("document.body.innerText") };
}
const turn = (to, a) => Math.atan2(Math.sin(to - a), Math.cos(to - a));
async function face(p, a) { for (let i = 0; i < 12; i++) { const m = await p.me(), d = turn(a, m.a); if (Math.abs(d) < 0.04) return; await p.hold(d > 0 ? "d" : "a", Math.max(8, Math.abs(d) / Math.PI * 1000 - 25)); await sleep(60); } }
try {
  const ann = await page("Test Ann"); await sleep(300);
  const bo = await page("Test Bo"), cy = await page("Test Cy"), di = await page("Test Di"), ed = await page("Test Ed");
  for (const p of [ann, bo, cy, di, ed]) { let ok = false; for (let i = 0; i < 120 && !ok; i++) { ok = await p.js("!!(window.__tanks&&window.__tanks.ready&&window.__tanks.me)"); if (!ok) await sleep(250); } check(`${p.name} is in the game`, ok); if (!ok) { console.log(await p.text(), await p.js("window.__errors")); await p.shot("not-loaded"); throw new Error("not loaded"); } }
  await sleep(700); await ann.shot("1-start");
  const a0 = await ann.me(); await ann.hold("w", 1000); await sleep(400); const a1 = await ann.me();
  check("W drives about 5 tiles in a second", Math.hypot(a1.x - a0.x, a1.y - a0.y) > 3.5 && Math.hypot(a1.x - a0.x, a1.y - a0.y) < 7, JSON.stringify([a0, a1]));
  await ed.hold("w", 300); const e = await ed.me(), n = await ann.me(); // Ed shares Ann's city: friendly fire tries the cell
  await face(ann, Math.atan2(e.y - n.y, e.x - n.x)); await ann.key(" ", true); await sleep(180); await ann.shot("2-firing"); await sleep(500); await ann.shot("3-hits"); await ed.shot("3-hits-seen-by-target");
  await sleep(1650); await ann.key(" ", false); await ann.shot("4-explosion"); await sleep(600); await ann.shot("5-wreck");
  check("five hits put Ed in the holding cell", /holding cell/i.test(await ed.text())); await ed.hold("d", 500); await ed.key("s", true); await sleep(250); await ed.shot("6-cell"); await ed.key("s", false);
  await sleep(500); const cell = await ed.me(); await sleep(14500); const again = await ed.me(); check("a new tank after 15 seconds", Math.hypot(again.x - cell.x, again.y - cell.y) > 3); await ed.shot("7-new-tank");
  await face(ann, -Math.PI / 4); await ann.key("w", true); for (let i = 0; i < 4; i++) { await sleep(1500); await ann.shot(`8-drive-${i}`); } await ann.key("w", false);
  const f0 = (await ann.perf()).f; await sleep(2000); const q = await ann.perf(); console.log(`frames a second ${(q.f - f0) / 2}; drawing: median ${q.ms[q.ms.length >> 1].toFixed(1)} ms, 95% ${q.ms[Math.floor(q.ms.length * 0.95)].toFixed(1)} ms, longest ${q.ms.at(-1).toFixed(1)} ms; ${q.ppt.toFixed(1)} px a tile`);
  check("every city's players fit in the score list", await ann.js("[...document.querySelectorAll('.hud-team b')].every((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.right <= innerWidth; })"));
  for (const p of [ann, bo, cy, di, ed]) check(`${p.name}: no errors on the page`, !(await p.js("window.__errors.length")), String(await p.js("window.__errors.slice(0,3)")));
} catch (e) { console.error(e); bad++; } finally { await c.close(); dev.close(); back.kill(); }
process.exit(bad ? 1 : 0);
