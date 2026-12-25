#!/usr/bin/env node
// Nexin Nebula's shop and options popovers at the window sizes of small laptops, in real headless Chrome (muted) against a local
// match (arcade/tools/nebula_play.py): every tile in sight, reachable and readable, nothing cut off, and the HUD the same size.
//   node scripts/nebula-shop-sizes.mjs <out dir> [--python <arcade python>] [--sizes 1024x600,1366x625]   (under a minute)
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { browser, freePorts, mustStay, sleep } from "./nebula-browser.mjs";
const here = fileURLToPath(new URL("..", import.meta.url));
if (!process.env.NEXIN_HARNESS) process.exit(spawnSync(join(here, "../scripts/harness.sh"), ["--max", "3m", "--", process.execPath, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
const args = process.argv.slice(2), out = args.shift(), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }; mkdirSync(out, { recursive: true });
const errors = [], passed = [], check = (what, ok, more = "") => { passed.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${what}${more !== "" ? `: ${more}` : ""}`); };
const [port, back] = await freePorts(2), W = 1280, H = 720;
mustStay(spawn(opt("python", "python3"), ["-m", "arcade.tools.nebula_play", "--port", String(back), "--kills", "200", "--garage"], { cwd: join(here, "../arcade-backend"), env: { ...process.env, PYTHONPATH: "../sdk/python", PYTHONDONTWRITEBYTECODE: "1" }, stdio: ["ignore", "ignore", "pipe"] }), "match server").stderr.on("data", (d) => { if (/Traceback|Error/.test(String(d))) errors.push("SERVER " + String(d).slice(-1500)); });
mustStay(spawn(process.execPath, [join(here, "node_modules/vite/bin/vite.js"), "--port", String(port), "--strictPort", "--host", "127.0.0.1"], { cwd: here, stdio: "ignore", env: { ...process.env, ARCADE_BACKEND_URL: `http://127.0.0.1:${back}` } }), "page server");
for (const u of [`http://127.0.0.1:${port}/`, `http://127.0.0.1:${back}/api/health/`]) for (let i = 0; i < 80; i++) { try { if ((await fetch(u)).ok) break; } catch { /* not up yet */ } await sleep(250); }
const { open, send } = /* leaving asks "Leave site?": yes */ browser({ out, W, H, errors, onEvent: (m) => { if (m.method === "Page.javascriptDialogOpening") void send("Page.handleJavaScriptDialog", { accept: true }, m.sessionId); } }), url = `http://127.0.0.1:${port}/nexin-nebula?ticket=ann&session_id=s1`, p = await open("ann", "about:blank", null);
const list = opt("sizes", "1024x600,1024x640,1366x625,1366x657,1280x720,1920x1080").split(",").map((v) => v.split("x").map(Number)), LONGEST = "Hold 1 s until full, then let go: sooner, it won't fire"; // the longest line of a better gun
const tap = async (k) => { await p.key(k, true); await p.key(k, false); await sleep(250); }, ready = `!!window.__nebula?.ready && document.querySelector(".overlay").classList.contains("hidden")`;
/** What sticks out of the popover `sel`, or can't be clicked where it is drawn; and where the popover lies in the play view. */
const look = (sel, parts) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}), r = e.getBoundingClientRect(), c = document.querySelector("canvas").getBoundingClientRect(), bad = [], grid = e.querySelector(".shop-grid");
  if (r.left < c.left || r.right > c.right || r.top < c.top || r.bottom > c.bottom) bad.push("out of the play view: " + [r.left, r.top, r.right, r.bottom].map(Math.round)); if (e.scrollHeight > e.clientHeight || e.scrollWidth > e.clientWidth) bad.push("cut off inside");
  for (const q of e.querySelectorAll(${JSON.stringify(parts)})) { const b = q.getBoundingClientRect(), hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); if (!hit || !(q === hit || q.contains(hit) || hit.closest?.(".shop-cell") && q.closest(".shop-cell") === hit.closest(".shop-cell")) || b.top < r.top || b.bottom > r.bottom || b.left < r.left || b.right > r.right || q.scrollWidth > q.clientWidth + 1) bad.push(q.className + " " + q.textContent); }
  const cells = [...e.querySelectorAll(".shop-cell")].map((q) => { const b = q.getBoundingClientRect(), say = q.getAttribute("aria-label"), cost = q.querySelector(".cost").getBoundingClientRect(); if (cost.left < b.left || cost.right > b.right) bad.push("price of " + say); return { x: b.left + b.width / 2, y: b.top + b.height / 2, say }; });
  return { bad, cells, size: [r.width, r.height].map(Math.round), scrolls: !!grid && grid.scrollHeight > grid.clientHeight, bar: Math.round(document.querySelector(".cmdbar").getBoundingClientRect().height), view: [c.width, c.height].map(Math.round) }; })()`;
const TIP = `(() => { const t = document.querySelector(".neb-shop .shop-tip"), bad = t.scrollHeight > t.clientHeight || [...t.querySelectorAll("div")].some((d) => d.scrollWidth > d.clientWidth || d.scrollHeight > d.clientHeight + 1); return { bad, text: t.innerText }; })()`;
let failed = null;
try {
  const bars = new Set();
  for (const [w, h] of list) {
    const at = `${w}x${h}`; await p.S("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await p.S("Page.navigate", { url }); await sleep(400);
    for (let i = 0; i < 80 && !(await p.ev(ready).catch(() => false)); i++) await sleep(250);
    for (let i = 0; i < 60 && !(await p.ev(`!!document.querySelector(".neb-shop") && !document.querySelector(".neb-shop-hint")?.hidden && window.__nebula.me.docked !== false`).catch(() => false)); i++) await sleep(250);
    await tap("b"); await sleep(200); const s = await p.ev(look(".neb-shop", ".shop-cell, .shop-group, .shop-close")), tips = []; bars.add(s.bar);
    for (const c of s.cells) { await p.aim(c.x, c.y); await sleep(60); const t = await p.ev(TIP); if (t.bad || !t.text.startsWith(c.say.split(",")[0])) tips.push(`${c.say}: ${t.text}`); if (c.say.startsWith("Dreadnought")) await p.shot(`shop-${at}.png`); }
    const long = await p.ev(`(() => { const d = document.querySelector(".neb-shop .shop-tip-lines div"), was = d.textContent; d.textContent = ${JSON.stringify(LONGEST)}; const ok = d.scrollWidth <= d.clientWidth; d.textContent = was; return ok; })()`);
    check(`${at}: all ${s.cells.length} tiles in the shop are in sight and can be clicked`, s.cells.length === 10 && !s.bad.length && !s.scrolls && s.size[0] >= 440, `popover ${s.size.join(" x ")} in a view of ${s.view.join(" x ")} ${s.bad.join("; ")}`); check(`${at}: every tooltip can be read whole`, !tips.length && long, tips.join("; "));
    await tap("b"); await tap("o"); const o = await p.ev(look(".neb-options", ".neb-choice, .neb-choice > b, .shop-close, .shop-group")); await p.shot(`options-${at}.png`); check(`${at}: the options are whole`, !o.bad.length, `${o.size.join(" x ")} ${o.bad.join("; ")}`); await tap("o");
  }
  check("the bottom panel has one size", bars.size === 1, [...bars].join()); check("no console or server errors", !errors.length, errors.slice(0, 3).join("\n"));
} catch (e) { failed = e; console.log("FAIL", e); }
await send("Browser.close").catch(() => {}); process.exit(failed || passed.includes(false) ? 1 : 0);
