#!/usr/bin/env node
// The lines after a death: every tip, with the widest pilot and gun name, and the line that sends you home after two quick deaths must fit the HUD's message box, whoever got you (the log names them, here with the widest pilot and gun name):
// measured in real headless Chrome on the HUD's own page (nebulaHudPage.ts, no server), in small and usual windows.
//   node scripts/nebula-lines.mjs <out dir>
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { browser, freePorts, mustStay, sleep } from "./nebula-browser.mjs";
const here = fileURLToPath(new URL("..", import.meta.url));
if (!process.env.NEXIN_HARNESS) process.exit(spawnSync(join(here, "../scripts/harness.sh"), ["--max", "2m", "--", process.execPath, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
const out = process.argv[2]; mkdirSync(out, { recursive: true });
const errors = [], passed = [], check = (what, ok, more = "") => { passed.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${what}${more !== "" ? `: ${more}` : ""}`); };
const [port] = await freePorts(1), base = `http://127.0.0.1:${port}`;
mustStay(spawn(process.execPath, [join(here, "node_modules/vite/bin/vite.js"), "--port", String(port), "--strictPort", "--host", "127.0.0.1"], { cwd: here, stdio: "ignore" }), "page server");
for (let i = 0; i < 80; i++) { try { if ((await fetch(base)).ok) break; } catch { /* not up yet */ } await sleep(250); }
const { open, send } = browser({ out, W: 1280, H: 720, errors }), p = await open("hud", "about:blank");
/** The words' own boxes against the message box: lines, and whether all of them lie inside it. */
const MEASURE = `(() => { const e = document.querySelector(".neb-say"), box = document.querySelector(".sk-pen").getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(e); const q = [...r.getClientRects()], css = getComputedStyle(e);
  return { text: e.textContent, lines: new Set(q.map((b) => Math.round(b.top))).size, fits: q.length > 0 && q.every((b) => b.left >= box.left && b.right <= box.right && b.top >= box.top && b.bottom <= box.bottom), box: [box.width, box.height].map(Math.round), font: css.fontSize + "/" + css.lineHeight }; })()`;
let failed = null;
try {
  const boxes = new Set();
  for (const [w, h] of [[1024, 600], [1024, 640], [1280, 720]]) for (const [state, name] of [["lowdead", "dead"], ["lowfly", "in flight"]]) {
    await p.S("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await p.S("Page.navigate", { url: `${base}/nexin-nebula?art&hud=${state}` }); await sleep(300);
    for (let i = 0; i < 80 && !(await p.ev(`window.__nebula?.state === "${state}"`).catch(() => false)); i++) await sleep(100); await sleep(150);
    const m = await p.ev(MEASURE); boxes.add(`${m.box[1]} px, ${m.font}`); await p.shot(`${state}-${w}x${h}.png`);
    check(`${w}x${h}, ${name}: the whole line is in the box`, m.fits && /Break off/.test(m.text) && (name !== "dead" || /^Back in \d s\./.test(m.text) && (await p.ev(`document.querySelector(".sk-feed").textContent.includes("W".repeat(24))`))), `${m.lines} lines in ${m.box.join(" x ")}, "${m.text}"`);
  }
  for (const [w, h] of [[1024, 600], [1024, 640], [1280, 720]]) for (let tip = 0; tip < 7; tip++) {
    await p.S("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await p.S("Page.navigate", { url: `${base}/nexin-nebula?art&hud=dead&tip=${tip}` }); await sleep(200);
    for (let i = 0; i < 80 && !(await p.ev(`window.__nebula?.state === "dead" && location.search.endsWith("tip=${tip}")`).catch(() => false)); i++) await sleep(100); await sleep(150);
    const m = await p.ev(MEASURE); boxes.add(`${m.box[1]} px, ${m.font}`); if (!m.fits) await p.shot(`tip${tip}-${w}x${h}.png`);
    check(`${w}x${h}, tip ${tip}`, m.fits && /got you/.test(m.text), `${m.lines} lines, ${m.text.length} characters, "${m.text}"`);
  }
  check("the box keeps its height and font", boxes.size === 1 && boxes.has("50 px, 12px/16px"), [...boxes].join("; ")); check("no console errors", !errors.length, errors.slice(0, 3).join("\n"));
} catch (e) { failed = e; console.log("FAIL", e); }
await send("Browser.close").catch(() => {}); process.exit(failed || passed.includes(false) ? 1 : 0);
