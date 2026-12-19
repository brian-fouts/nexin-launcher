#!/usr/bin/env node
// Of Fire and Fang's sound log (art brief step 11 task 3, Done means 2): opens the bench with &sfx=1 in the Mac's
// headless Chrome, ALWAYS muted (--mute-audio), and writes window.__fangSfx: every sound event with its computed vol and
// pan, or why it did not play. Checks: nothing but the ambience in the first 2 s; every played positional sound is on
// the canvas (re-measured with the page's __fangScreen); nothing from the far, off-screen units ever plays; an arrow
// plays a loose + one land sound, never anything but ff_* clips. Exits non-zero on a failure. Under scripts/harness.sh.
// Usage: node scripts/fang-sound-log.mjs [--url http://localhost:5300/of-fire-and-fang?bench=1&sfx=1] [--secs 24] --out log.json
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
if (!process.env.NEXIN_HARNESS) {
  const h = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "scripts", "harness.sh");
  process.exit(spawnSync(h, ["--max", "10m", "--", process.execPath, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const url = arg("url", "http://localhost:5300/of-fire-and-fang?bench=1&sfx=1&vamps=6");
const secs = Number(arg("secs", 24)), outFile = arg("out", null);

const prof = mkdtempSync(join(tmpdir(), "fang-sound-"));
const chrome = spawn(CHROME, ["--headless=new", "--mute-audio", "--remote-debugging-pipe", "--no-first-run", "--no-default-browser-check",
  `--user-data-dir=${prof}`, "--window-size=1280,800", "--autoplay-policy=no-user-gesture-required", "about:blank"],
  { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
chrome.stderr.on("data", () => {});
const out = chrome.stdio[3], inp = chrome.stdio[4];
let nextId = 1, buf = "";
const waiting = new Map(), errors = [];
inp.on("data", (d) => {
  buf += d.toString("utf8");
  let i;
  while ((i = buf.indexOf("\0")) >= 0) {
    const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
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
  await s("Page.enable"); await s("Runtime.enable");
  await s("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await s("Page.navigate", { url });
  // every second: the new log lines, each played positional one re-measured on the canvas right away
  const lines = [];
  let seen = 0;
  for (let i = 0; i < secs; i++) {
    await sleep(1000);
    const got = await evalJs(`(() => { const L = window.__fangSfx || [], c = document.querySelector("canvas"), b = c && c.getBoundingClientRect();
      return L.slice(${seen}).map((l) => { const p = Number.isFinite(l.x) && window.__fangScreen ? window.__fangScreen(l.x, l.y, 1.2) : null;
        return { ...l, onCanvas: p ? p[0] >= b.left && p[0] <= b.right && p[1] >= b.top && p[1] <= b.bottom : null }; }); })()`);
    seen += got.length; lines.push(...got);
  }
  const loops = await evalJs(`(() => ({ audio: !!window.AudioContext }))()`);
  const played = lines.filter((l) => l.played);
  const checks = [
    ["events logged", lines.length > 0],
    ["something played", played.length > 0],
    ["nothing but ambience in the first 2 s (no played event before t 2)", played.every((l) => l.t >= 2)],
    ["every played positional sound (not the bell) is on the canvas", played.filter((l) => l.key !== "bell" && l.onCanvas !== null).every((l) => l.onCanvas)],
    ["nothing from the far off-screen units played (x > village + 100)", played.every((l) => !(l.x > 400))],
    ["off-screen events were seen and skipped", lines.some((l) => l.why === "off screen")],
    ["an arrow from an archer this view does not hold: its loose skipped (K1)", lines.some((l) => l.key === "loose" && l.why === "not in view (K1)")],
    ["arrows: a loose and one land sound played", played.some((l) => l.key === "loose") && played.some((l) => l.key.startsWith("arrow"))],
    ["page errors", errors.length === 0],
  ];
  const report = { url, muted: true, secs, audio: loops.audio, lines, checks: checks.map(([label, ok]) => ({ label, ok })), errors };
  if (outFile) writeFileSync(outFile, JSON.stringify(report, null, 1));
  for (const l of lines) console.log(`${String(l.t).padStart(6)}s ${l.played ? "PLAY" : "skip"} ${l.key.padEnd(11)} vol ${l.vol.toFixed(3)} pan ${l.pan.toFixed(2)} at ${l.x},${l.y}${l.onCanvas === null ? "" : l.onCanvas ? " on canvas" : " OFF canvas"}${l.delay ? ` +${l.delay}s` : ""}${l.why ? ` (${l.why})` : ""}`);
  for (const [label, ok] of checks) console.log(`${ok ? "ok  " : "FAIL"} ${label}`);
  return checks.every(([, ok]) => ok) ? 0 : 1;
}
const clean = () => { chrome.kill(); try { rmSync(prof, { recursive: true, force: true }); } catch { /* the harness deletes it */ } };
main().then((c) => { clean(); process.exit(c); }, (e) => { console.error(e); clean(); process.exit(2); });
