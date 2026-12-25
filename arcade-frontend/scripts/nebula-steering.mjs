#!/usr/bin/env node
// Nexin Nebula's two steerings and the options popover in real headless Chrome (muted) against a local match with bots
// (arcade/tools/nebula_play.py): what the keys do to the ship's speed, what goes over the wire, and that a reload keeps the choice.
//   node scripts/nebula-steering.mjs <out dir> [--python <arcade python>]
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { browser, freePorts, GLYPHS, mustStay, sleep } from "./nebula-browser.mjs";
const here = fileURLToPath(new URL("..", import.meta.url));
if (!process.env.NEXIN_HARNESS) process.exit(spawnSync(join(here, "../scripts/harness.sh"), ["--max", "6m", "--", process.execPath, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
const args = process.argv.slice(2), out = args.shift(), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }; mkdirSync(out, { recursive: true });
const errors = [], passed = [], check = (what, ok, more = "") => { passed.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${what}${more !== "" ? `: ${more}` : ""}`); };
const [port, back] = await freePorts(2), W = 1280, H = 720;
mustStay(spawn(opt("python", "python3"), ["-m", "arcade.tools.nebula_play", "--port", String(back), "--kills", "200", "--garage"], { cwd: join(here, "../arcade-backend"), env: { ...process.env, PYTHONPATH: "../sdk/python", PYTHONDONTWRITEBYTECODE: "1" }, stdio: ["ignore", "ignore", "pipe"] }), "match server").stderr.on("data", (d) => { if (/Traceback|Error/.test(String(d))) errors.push("SERVER " + String(d).slice(-1500)); });
mustStay(spawn(process.execPath, [join(here, "node_modules/vite/bin/vite.js"), "--port", String(port), "--strictPort", "--host", "127.0.0.1"], { cwd: here, stdio: "ignore", env: { ...process.env, ARCADE_BACKEND_URL: `http://127.0.0.1:${back}` } }), "page server");
for (const u of [`http://127.0.0.1:${port}/`, `http://127.0.0.1:${back}/api/health/`]) for (let i = 0; i < 80; i++) { try { if ((await fetch(u)).ok) break; } catch { /* not up yet */ } await sleep(250); }
const { open, send } = /* leaving asks "Leave site?": yes */ browser({ out, W, H, errors, onEvent: (m) => { if (m.method === "Page.javascriptDialogOpening") void send("Page.handleJavaScriptDialog", { accept: true }, m.sessionId); } }), url = `http://127.0.0.1:${port}/nexin-nebula?ticket=ann&session_id=s1`, p = await open("ann", "about:blank", null);
await p.S("Page.addScriptToEvaluateOnNewDocument", { source: `(() => { window.__sent = []; const was = WebSocket.prototype.send; WebSocket.prototype.send = function (d) { try { const m = JSON.parse(d); window.__sent.push([performance.now(), m.d ?? m.input ?? m]); } catch { /* not ours */ } return was.call(this, d); }; })()` });
const ready = async () => { for (let i = 0; i < 160; i++) { if (await p.ev("!!window.__nebula?.ready && document.querySelector('.overlay').classList.contains('hidden')").catch(() => false)) return; await sleep(250); } throw new Error("not ready"); };
const box = `(() => { const r = document.querySelector("canvas").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; })()`;
let cx = 0, cy = 0; const aim = (deg, r = 150) => p.aim(cx + r * Math.cos((deg * Math.PI) / 180), cy + r * Math.sin((deg * Math.PI) / 180)); // clockwise from the right, as on the screen
// the ship's place (unwrapped speed over 0.25 s, px/s), whether it is out and flying
const speed = `(async () => { const n = window.__nebula, d = (a, b) => ((b - a + 3000) % 6000 + 6000) % 6000 - 3000, x = n.me.x, y = n.me.y, t = performance.now(); await new Promise((r) => setTimeout(r, 250)); const s = (performance.now() - t) / 1000; return [d(x, n.me.x) / s, d(y, n.me.y) / s]; })()`;
const alive = `!/Back in/.test(document.querySelector(".sk-pen").textContent)`, tap = async (k) => { await p.key(k, true); await p.key(k, false); await sleep(150); };
const angle = (x, y) => (Math.atan2(y, x) * 180) / Math.PI, off = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
/** Holds `key` for a moment and says which way the speed changed. */
const pushed = async (key, ms) => { const a = await p.ev(speed); await p.key(key, true); await sleep(ms); const b = await p.ev(speed); await p.key(key, false); return { from: a.map(Math.round), to: b.map(Math.round), a: angle(b[0] - a[0], b[1] - a[1]) }; };
const launch = async () => { await p.key("w", true); await sleep(200); await p.key("w", false); }; // longer than a tick of the match, or it never sees the key
/** In flight, in your dock's neighborhood, with the engine off. A death on the way starts it over. */
const flight = async (deg) => { for (let i = 0; i < 60 && !(await p.ev(alive)); i++) await sleep(250); await aim(deg); await sleep(150); if (Math.hypot(...(await p.ev(speed))) < 1) { await launch(); await sleep(300); } };
const measured = async (what, deg, key, ms, want) => { for (let i = 0; i < 3; i++) { await flight(deg); const m = await pushed(key, ms); if (!(await p.ev(alive))) continue; check(what, off(m.a, want) < 20, `speed ${m.from} -> ${m.to}: changed towards ${Math.round(m.a)} degrees, expected ${Math.round(((want + 540) % 360) - 180)}`); return m; } check(what, false, "shot down three times"); return null; };
const choices = `[...document.querySelectorAll(".neb-choice")].map((e) => e.getAttribute("aria-checked")).join()`, isOpen = `!!document.querySelector(".neb-options")`;
const mid = (s) => `(() => { const r = document.querySelector(${JSON.stringify(s)}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`, click = async (s) => { const [x, y] = await p.ev(mid(s)); await p.aim(x, y); await p.fire(true, x, y); await p.fire(false, x, y); await sleep(150); };
const key = async (code, k, vk) => { for (const type of ["rawKeyDown", "keyUp"]) await p.S("Input.dispatchKeyEvent", { type, code, key: k, windowsVirtualKeyCode: vk }); await sleep(120); };
/** W held for 3 s with the mouse going round: messages, the most in a second, the largest correction of your own ship. */
const round = async () => { await flight(0); await p.key("w", true); await sleep(300); await p.ev("window.__sent.length = 0; window.__gap = 0; (() => { const end = performance.now() + 3000, go = () => { window.__gap = Math.max(window.__gap, window.__nebula.me.gap); if (performance.now() < end) requestAnimationFrame(go); }; go(); })()"); for (let i = 0; i < 180; i++) { await aim(i * 4); await sleep(14); } await p.key("w", false);
  return p.ev(`(() => { const t = window.__sent.filter(([, m]) => "mx" in m && (m.mx || m.my)), at = t.map((x) => x[0]), turn = t.map(([, m]) => { const d = Math.atan2(m.my, m.mx) - m.aim; return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); }); return { n: t.length, most: Math.max(...at.map((x) => at.filter((y) => y >= x && y < x + 1000).length)), off: Math.max(...turn), gap: Math.round(window.__gap * 10) / 10 }; })()`); };
let bad = null;
try {
  await p.S("Page.navigate", { url }); await ready(); await sleep(700); [cx, cy] = await p.ev(box); const size = await p.ev(box);
  check("closed at the start, and nothing of it over the play view", !(await p.ev(isOpen)) && !(await p.ev(`[...document.querySelectorAll(".hud > *")].some((e) => !e.hidden && !/hud-top|cmdbar/.test(e.className) && e.offsetHeight)`))); await p.shot("options-closed.png");
  await launch(); await sleep(400); const v0 = await p.ev(speed), away = await p.ev(`(() => { const n = window.__sent.filter(([, m]) => m.mx || m.my)[0][1]; return [n.mx, n.my, "aim" in n]; })()`); check("before the mouse moves, W is the ship's own heading", !away[2] && off(angle(away[0], away[1]), angle(...v0)) < 6, `thrust ${away.slice(0, 2)}, speed ${v0.map(Math.round)}`);
  // the side it didn't launch to first, then back: at full speed a push along the way shows little
  const both = [["up to the right", -30], ["down to the left", 135]]; if (v0[0] > 0) both.reverse(); for (const [where, deg] of both) await measured(`with the ship: W flies towards the crosshair, ${where}`, deg, "w", 700, deg);
  await flight(60); await p.key("w", true); await sleep(1600); await p.key("w", false); const m = await measured("with the ship: S pushes straight back", 60, "s", 1700, 240); if (m) { const on = (v) => Math.round(v[0] * Math.cos(Math.PI / 3) + v[1] * Math.sin(Math.PI / 3)); check("S brakes and then backs up", on(m.from) > 100 && on(m.to) < -100, `${on(m.from)} -> ${on(m.to)} px/s along the nose`); }
  await measured("with the ship: D slides to its right", 0, "d", 700, 90); const ship = await round(); check("W held, mouse going round: the thrust fits the aim it is sent with", ship.n > 30 && ship.off < 0.01, JSON.stringify(ship));
  await tap("o"); check("O opens the options, the ship's steering chosen", (await p.ev(isOpen)) && (await p.ev(choices)) === "true,false"); await p.shot("options-open.png");
  check("the HUD and the play view keep their size", String(await p.ev(box)) === String(size)); const fires = await p.ev(`window.__sent.filter(([, m]) => m.fire).length`);
  await click(".neb-choice:nth-of-type(2)"); check("a click chooses the screen's steering and fires nothing", (await p.ev(choices)) === "false,true" && (await p.ev(`window.__sent.filter(([, m]) => m.fire).length`)) === fires); await p.shot("options-screen.png");
  await aim(20); await sleep(100); await p.fire(true, cx + 100, cy); await p.fire(false, cx + 100, cy); await sleep(200); check("a click beside it puts it away and fires nothing", !(await p.ev(isOpen)) && (await p.ev(`window.__sent.filter(([, m]) => m.fire).length`)) === fires);
  await measured("with the screen: W flies up, wherever you aim", 135, "w", 700, -90); await measured("with the screen: S flies down", -30, "s", 700, 90); const screen = await round();
  // 20 a second by the page's frame clock (nebulaOptions.test.ts has that exactly); read off this script's own clock, one may fall over the edge
  check("steering with the ship sends no more messages than with the screen, and corrects your ship no more", ship.n <= screen.n * 1.1 + 2 && ship.most <= 21 && ship.gap <= Math.max(12, screen.gap * 1.5), `ship ${JSON.stringify(ship)}, screen ${JSON.stringify(screen)}`);
  await p.S("Page.navigate", { url }); await sleep(1500); await ready(); await sleep(700); await tap("o"); check("a reload keeps the choice", (await p.ev(choices)) === "false,true"); await key("Escape", "Escape", 27); check("Esc closes it", !(await p.ev(isOpen)));
  await measured("after the reload W still flies up", 135, "w", 700, -90);
  const at = `document.activeElement?.className ?? ""`; for (let i = 0; i < 30 && !/neb-options-btn/.test(await p.ev(at)); i++) await key("Tab", "Tab", 9); check("Tab reaches the button", /neb-options-btn/.test(await p.ev(at))); await p.shot("options-button-focus.png");
  await p.S("Input.dispatchKeyEvent", { type: "keyDown", code: "Enter", key: "Enter", text: "\r", windowsVirtualKeyCode: 13 }); await p.S("Input.dispatchKeyEvent", { type: "keyUp", code: "Enter", key: "Enter", windowsVirtualKeyCode: 13 }); await sleep(150); await key("ArrowUp", "ArrowUp", 38); check("Enter opens it, an arrow chooses", (await p.ev(choices)) === "true,false" && /neb-choice/.test(await p.ev(at))); await p.shot("options-keyboard.png");
  check("no system glyphs", !(await p.ev(GLYPHS)), await p.ev(GLYPHS)); await key("Escape", "Escape", 27); check("Esc gives the keyboard back to the button", /neb-options-btn/.test(await p.ev(at)));
  for (const [w, h] of [[1024, 640], [1920, 1080]]) { await p.S("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await sleep(400); await p.shot(`options-closed-${w}.png`); await tap("o"); await p.shot(`options-open-${w}.png`);
    check(`${w}x${h}: the popover is whole, off the ship, its texts uncut`, await p.ev(`(() => { const e = document.querySelector(".neb-options"), r = e.getBoundingClientRect(), v = document.querySelector("canvas").getBoundingClientRect(); return r.top >= v.top && r.bottom <= v.bottom && r.right <= v.right && r.left > v.left + v.width / 2 + 40 && [...e.querySelectorAll("*")].every((x) => x.scrollWidth <= x.clientWidth + 1 || !x.clientWidth); })()`)); await tap("o"); }
} catch (e) { bad = e; }
if (bad) check("the walk through", false, String(bad.stack ?? bad).slice(0, 900));
check("no console or server errors", !errors.length, [...new Set(errors)].join("\n").slice(0, 2000));
await send("Browser.close").catch(() => {}); process.exit(passed.every(Boolean) ? 0 : 1);
