#!/usr/bin/env node
// Of Fire and Fang's Build popover, measured as Chrome renders it (verifier live r2): opens the bench scene
// (?bench=1, the server's prices), presses B, waits for the atlas, then reads getBoundingClientRect of every tile's
// slot number, price (its text and icons, via a Range) and picture, at 1280x720 and 1920x1080. Fails on any overlap
// (> 0 px^2) between them or anything outside its tile. Headless Chrome, always muted, under scripts/harness.sh.
//
// Usage: node scripts/fang-shop-check.mjs [--url http://localhost:5300/of-fire-and-fang?bench=1] [--shot dir]
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
if (!process.env.NEXIN_HARNESS) { // under scripts/harness.sh: no Chrome, profile or temp file outlives this script
  const h = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "scripts", "harness.sh");
  process.exit(spawnSync(h, ["--max", "10m", "--", process.execPath, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}

const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const url = arg("url", "http://localhost:5300/of-fire-and-fang?bench=1") + "&vamps=0&torches=4";
const shot = arg("shot", null);
const SIZES = [[1280, 720], [1920, 1080]];

const prof = mkdtempSync(join(tmpdir(), "fang-shop-"));
const chrome = spawn(CHROME, ["--headless=new", "--mute-audio", "--remote-debugging-pipe", "--no-first-run", "--no-default-browser-check",
  `--user-data-dir=${prof}`, "--window-size=1280,720", "--autoplay-policy=no-user-gesture-required", "about:blank"],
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

/** In the page: every tile's boxes (viewport px). Text boxes come from a Range over the span's contents (an absolutely
 *  placed span stretched left/right would measure the whole strip, not the price). */
const MEASURE = `(() => {
  const box = (r) => ({ x0: r.left, y0: r.top, x1: r.right, y1: r.bottom });
  const text = (el) => { if (!el || !el.textContent && !el.children.length) return null; const g = document.createRange(); g.selectNodeContents(el); return box(g.getBoundingClientRect()); };
  const shop = document.querySelector(".shop");
  if (!shop || shop.hidden) return null;
  return [...shop.querySelectorAll(".shop-cell")].map((c) => ({
    hot: c.querySelector(".hot").textContent, cost: c.querySelector(".cost").textContent,
    tile: box(c.getBoundingClientRect()), number: text(c.querySelector(".hot")), price: text(c.querySelector(".cost")),
    picture: box(c.querySelector(".pic").getBoundingClientRect()), art: getComputedStyle(c.querySelector(".pic")).backgroundImage,
  }));
})()`;

const area = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
const inside = (a, t) => a.x0 >= t.x0 - 0.5 && a.y0 >= t.y0 - 0.5 && a.x1 <= t.x1 + 0.5 && a.y1 <= t.y1 + 0.5;

async function main() {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => send(m, p, sessionId);
  const evalJs = async (expr) => (await s("Runtime.evaluate", { expression: expr, returnByValue: true })).result.value;
  await s("Page.enable");
  await s("Runtime.enable");
  let fails = 0;
  for (const [w, h] of SIZES) {
    await s("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    await s("Page.navigate", { url });
    let tiles = null;
    for (let i = 0; i < 120 && !tiles; i++) { // the client up, then B opens the popover; wait for the atlas pictures
      await sleep(500);
      if (!(await evalJs("!!document.querySelector('.shop')"))) continue;
      if (await evalJs("document.querySelector('.shop').hidden")) {
        await s("Input.dispatchKeyEvent", { type: "keyDown", key: "b", code: "KeyB", windowsVirtualKeyCode: 66, text: "b" });
        await s("Input.dispatchKeyEvent", { type: "keyUp", key: "b", code: "KeyB", windowsVirtualKeyCode: 66 });
        continue;
      }
      const t = await evalJs(MEASURE);
      if (t?.length && t.every((c) => c.art.includes("url(") && c.cost)) tiles = t;
    }
    if (!tiles) { console.log(`FAIL ${w}x${h}: the Build popover never showed its tiles with pictures and prices`); fails++; continue; }
    if (shot) writeFileSync(join(shot, `shop-${w}x${h}.png`), Buffer.from((await s("Page.captureScreenshot", { format: "png" })).data, "base64"));
    for (const c of tiles) {
      const tw = Math.round(c.tile.x1 - c.tile.x0), pw = Math.round(c.picture.x1 - c.picture.x0);
      const bad = [];
      for (const [a, b] of [["number", "price"], ["number", "picture"], ["price", "picture"]]) {
        const o = c[a] && c[b] ? area(c[a], c[b]) : 0;
        if (o > 0) bad.push(`${a}/${b} ${o.toFixed(1)} px²`);
      }
      for (const k of ["number", "price", "picture"]) if (c[k] && !inside(c[k], c.tile)) bad.push(`${k} outside the tile`);
      if (process.argv.includes("--boxes")) console.log(JSON.stringify({ t: c.tile, n: c.number, p: c.picture, c: c.price }));
      console.log(`${bad.length ? "FAIL" : "ok  "} ${w}x${h} tile ${c.hot} "${c.cost}" ${tw}px, picture ${pw}px (${Math.round(pw / tw * 100)}%)${bad.length ? ": " + bad.join(", ") : ""}`);
      fails += bad.length ? 1 : 0;
    }
  }
  console.log(fails ? `${fails} tile(s) failed` : "all tiles clear");
  return fails ? 1 : 0;
}

const clean = () => { chrome.kill(); try { rmSync(prof, { recursive: true, force: true }); } catch { /* the harness deletes it */ } };
main().then((code) => { clean(); process.exit(code); }, (e) => { console.error(e); clean(); process.exit(2); });
