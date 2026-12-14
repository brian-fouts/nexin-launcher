#!/usr/bin/env node
// Shroom World click check (plan docs/feedback-2026-12-13.md step 4, CTO SW6, feedback 4ed033c6), headless Chrome
// (--mute-audio), CDP over a pipe, no dependencies. For a few path-tile centres near the player: reads where the trip
// picture shows each one (click.ts __spot), clicks there with real mouse input, then walks the real server game
// (walk.py) to what the client sent. Pass: every walk stops within half a tile of the spot clicked.
//   node click.mjs --rec L1 [--trip 2] [--t 6] [--url http://localhost:5300]
// Needs the recording (python3 record.py 1 .out/L1.json) and the arcade-frontend dev server.
import { spawnSync as harnessSpawn } from "node:child_process";
import { realpathSync as harnessReal } from "node:fs";
import { fileURLToPath as harnessPath, pathToFileURL as harnessUrl } from "node:url";
if (process.argv[1] && import.meta.url === harnessUrl(harnessReal(process.argv[1])).href && !process.env.NEXIN_HARNESS) { // under scripts/harness.sh: no Chrome, profile or temp file outlives this script
  const h = harnessPath(new URL("../../../scripts/harness.sh", import.meta.url));
  process.exit(harnessSpawn(h, ["--max", "2h", "--", process.execPath, ...process.execArgv, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const base = arg("url", "http://localhost:5300"), rec = arg("rec", "L1"), trip = Number(arg("trip", 2)), t = Number(arg("t", 6));
const level = Number(rec.replace(/\D/g, "")), here = dirname(fileURLToPath(import.meta.url));
const chrome = spawn(CHROME, ["--headless=new", "--mute-audio", "--remote-debugging-pipe", "--no-first-run", "--no-default-browser-check",
  `--user-data-dir=${mkdtempSync(join(tmpdir(), "shroom-click-"))}`, "--window-size=1600,900", "about:blank"],
  { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
chrome.stderr.on("data", () => {});
const out = chrome.stdio[3], inp = chrome.stdio[4];
let nextId = 1, buf = "";
const waiting = new Map();
inp.on("data", (d) => {
  buf += d.toString("utf8");
  for (let i; (i = buf.indexOf("\0")) >= 0;) {
    const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    if (m.id && waiting.has(m.id)) { const [ok, ko] = waiting.get(m.id); waiting.delete(m.id); m.error ? ko(new Error(JSON.stringify(m.error))) : ok(m.result); }
  }
});
const send = (method, params = {}, sessionId) => new Promise((ok, ko) => {
  const id = nextId++; waiting.set(id, [ok, ko]);
  out.write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + "\0");
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function page(tripLevel) {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => send(m, p, sessionId);
  const ev = async (e) => (await s("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result.value;
  await s("Page.navigate", { url: `${base}/tools/shroom-perf/click.html?rec=${rec}&trip=${tripLevel}&t=${t}` });
  for (let k = 0; !(await ev("!!window.__ready")); k++) { const e = await ev("window.__error"); if (e || k > 240) throw new Error(e ?? "never ready"); await sleep(250); }
  return { s, ev };
}

try {
  const { s, ev } = await page(trip);
  const flat = await page(0); // the same frame with no trip: how far the picture moved (what the old clicks missed by)
  const me = await ev("({ x: window.__me.x, y: window.__me.y })"), map = await ev("window.__map.map");
  const T = 32, tiles = [];
  // open path tiles 2-6 tiles away with a straight walk there (no void '#' within 10 units of the line), one per
  // direction (8 sectors), the farthest in each
  const open = (x, y) => { const ch = map[Math.floor(y / T)]?.[Math.floor(x / T)]; return !!ch && ch !== "#" && ch !== "r"; };
  const clear = (x1, y1) => {
    const L = Math.hypot(x1 - me.x, y1 - me.y), nx = -(y1 - me.y) / L, ny = (x1 - me.x) / L;
    for (let k = 0; k <= L; k += 4) for (const o of [-10, 0, 10]) {
      const x = me.x + (x1 - me.x) * k / L + nx * o, y = me.y + (y1 - me.y) * k / L + ny * o;
      if (!open(x, y)) return false;
    }
    return true;
  };
  const c0 = Math.floor(me.x / T), r0 = Math.floor(me.y / T), best = new Map();
  for (let r = r0 - 6; r <= r0 + 6; r++) for (let c = c0 - 6; c <= c0 + 6; c++) {
    const d = Math.hypot(c - c0, r - r0);
    if (d < 2 || d > 6 || !clear((c + 0.5) * T, (r + 0.5) * T)) continue;
    const sec = Math.round((Math.atan2(r - r0, c - c0) + Math.PI) / (Math.PI / 4)) % 8;
    if (!best.has(sec) || best.get(sec)[0] < d) best.set(sec, [d, (c + 0.5) * T, (r + 0.5) * T]);
  }
  for (const [, x, y] of best.values()) tiles.push([x, y]);
  if (tiles.length < 3) throw new Error(`only ${tiles.length} open tiles near the player`);
  let worst = 0, drift = 0;
  for (const [wx, wy] of tiles) {
    await ev("window.__frame()");
    const p = await ev(`window.__spot(${wx}, ${wy})`), p0 = await flat.ev(`window.__spot(${wx}, ${wy})`);
    const n = await ev("window.__sent.length");
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"])
      await s("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
    const sent = (await ev(`window.__sent.slice(${n})`)).find((m) => "tx" in m);
    const walk = JSON.parse(execFileSync("python3", [join(here, "walk.py"), String(level), String(me.x), String(me.y), String(trip), String(sent.tx), String(sent.ty)], { encoding: "utf8" }));
    const err = Math.hypot(walk.x - wx, walk.y - wy), moved = Math.hypot(p.x - p0.x, p.y - p0.y);
    worst = Math.max(worst, err); drift = Math.max(drift, moved);
    console.log(JSON.stringify({ spot: [wx, wy], screen: [+p.x.toFixed(1), +p.y.toFixed(1)], sent: [sent.tx, sent.ty], stopped: [walk.x, walk.y], off: +err.toFixed(1), pictureMovedPx: +moved.toFixed(1), alive: walk.alive }));
  }
  const ok = worst <= T / 2;
  console.log(JSON.stringify({ rec, trip, t, worstOffWorldUnits: +worst.toFixed(1), halfTile: T / 2, maxPictureMovedPx: +drift.toFixed(1), pass: ok }));
  process.exitCode = ok ? 0 : 1;
} finally { chrome.kill(); }
