#!/usr/bin/env node
// Plays Nexin Nebula in real headless Chrome (muted) against the local room of arcade/tools/nebula_play.py: one player
// (real key and mouse events) with 11 bots, from the launch to the results. Saves stills and a frame strip, and prints
// what it measured. No dependencies: CDP over a pipe.
//   node scripts/nebula-play.mjs <out dir> [--teams 2] [--kills 20] [--minutes 10] [--size 1280x720] [--film 4] [--second] [--slow 4]
//     [--seconds 400] [--seam] [--events] [--python <python>]
// --second: another browser joins as a player after 25 s and leaves after 45 s. --slow: CPU slowdown. --seam: first a trip
// over the map's edge. --events: films the first station arm breaking off and the first orb blown up under one or more
// ships, 60 frames a second as pictures named by event and time (ms), with the station's place on the screen beside them. --film: that many seconds of frames, taken in the middle of a fight.
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const here = fileURLToPath(new URL("..", import.meta.url));
if (!process.env.NEXIN_HARNESS) process.exit(spawnSync(join(here, "../scripts/harness.sh"), ["--max", "15m", "--", process.execPath, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
const args = process.argv.slice(2), out = args.shift(), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, has = (n) => args.includes(`--${n}`);
mkdirSync(out, { recursive: true });
const teams = opt("teams", "2"), kills = opt("kills", "20"), [W, H] = opt("size", "1280x720").split("x").map(Number), slow = Number(opt("slow", 1)), most = Number(opt("seconds", 400)), film = Number(opt("film", 0));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), port = 5400 + Math.floor(Math.random() * 80), back = port + 100, tag = `t${teams}-${W}`;
const errors = [];
const srv = spawn(opt("python", "python3"), ["-m", "arcade.tools.nebula_play", "--port", String(back), "--teams", teams, "--kills", kills, "--minutes", opt("minutes", "10")], { cwd: join(here, "../arcade-backend"), env: { ...process.env, PYTHONPATH: "../sdk/python", PYTHONDONTWRITEBYTECODE: "1" }, stdio: ["ignore", "ignore", "pipe"] });
srv.stderr.on("data", (d) => { const t = String(d); if (/Traceback|Error/.test(t)) errors.push("SERVER " + t.slice(-1500)); });
spawn(process.execPath, [join(here, "node_modules/vite/bin/vite.js"), "--port", String(port), "--strictPort", "--host", "127.0.0.1"], { cwd: here, stdio: "ignore", env: { ...process.env, ARCADE_BACKEND_URL: `http://127.0.0.1:${back}` } });
for (const u of [`http://127.0.0.1:${port}/`, `http://127.0.0.1:${back}/api/health/`]) for (let i = 0; i < 80; i++) { try { if ((await fetch(u)).ok) break; } catch { /* not up yet */ } await sleep(250); }
const chrome = spawn(process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--mute-audio", "--remote-debugging-pipe", "--no-first-run", "--no-default-browser-check",
  "--use-angle=metal", "--hide-scrollbars", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", `--user-data-dir=${mkdtempSync(join(tmpdir(), "nebula-"))}`, "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
let id = 1, buf = "", cast = [], reel = [], castEnd = 0; const wait = new Map(), who = new Map();
chrome.stdio[4].on("data", (d) => { buf += d.toString("utf8"); let i; while ((i = buf.indexOf("\0")) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
  if (m.id) { const [ok, ko] = wait.get(m.id); wait.delete(m.id); m.error ? ko(new Error(JSON.stringify(m.error))) : ok(m.result); }
  else if (m.method === "Page.screencastFrame") { cast.push([m.params.data, m.params.metadata.timestamp]); void send("Page.screencastFrameAck", { sessionId: m.params.sessionId }, m.sessionId); }
  else if (m.method === "Runtime.exceptionThrown") errors.push(`${who.get(m.sessionId)}: ${m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text}`);
  else if (m.method === "Runtime.consoleAPICalled" && /error|warning/.test(m.params.type)) errors.push(`${who.get(m.sessionId)}: ` + m.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 800));
  else if (m.method === "Log.entryAdded" && m.params.entry.level === "error") errors.push(`${who.get(m.sessionId)}: ${m.params.entry.text} ${m.params.entry.url ?? ""}`); } });
const send = (method, params = {}, sessionId) => new Promise((ok, ko) => { wait.set(id, [ok, ko]); chrome.stdio[3].write(JSON.stringify({ id: id++, method, params, ...(sessionId ? { sessionId } : {}) }) + "\0"); });
async function open(name) {
  const { browserContextId } = await send("Target.createBrowserContext"), { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId }), { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  who.set(sessionId, name);
  const S = (m, p) => send(m, p, sessionId); await S("Page.enable"); await S("Runtime.enable"); await S("Log.enable"); await S("Emulation.setFocusEmulationEnabled", { enabled: true });
  await S("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  const ev = async (e) => (await S("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result.value;
  await S("Page.navigate", { url: `http://127.0.0.1:${port}/nexin-nebula?ticket=${name}&session_id=s1` });
  const down = new Set();
  const key = async (k, on) => { if (down.has(k) === on) return; on ? down.add(k) : down.delete(k); await S("Input.dispatchKeyEvent", { type: on ? "keyDown" : "keyUp", code: `Key${k.toUpperCase()}`, key: k, windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0) }); };
  let btn = false;
  return { S, ev, key, shot: async (f) => writeFileSync(join(out, f), Buffer.from((await S("Page.captureScreenshot", { format: "png" })).data, "base64")),
    aim: (x, y) => S("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: btn ? "left" : "none", buttons: btn ? 1 : 0 }),
    fire: async (on, x, y) => { if (on === btn) return; btn = on; await S("Input.dispatchMouseEvent", { type: on ? "mousePressed" : "mouseReleased", x, y, button: "left", clickCount: 1, buttons: on ? 1 : 0 }); },
    close: () => send("Target.closeTarget", { targetId }) };
}
// what the person at this page sees, in px on its screen (nothing the page doesn't have)
const SEE = `(() => { const n = window.__nebula; if (!n || !n.ready || !n.frame) return null; const f = n.frame, M = 6000, d = (a, b) => ((b - a + 3000) % M + M) % M - 3000;
  const c = document.querySelector("canvas"), r = c.getBoundingClientRect(), k = r.width / f.w, per = 12 / ${teams};
  const s = f.ships.map((o, i) => o.on ? { i, t: Math.floor(i / per), x: d(f.cx, o.x), y: d(f.cy, o.y) } : null).filter(Boolean);
  const st = f.station; return { me: f.me, x: f.cx, y: f.cy, s, k, ox: r.left + r.width / 2, oy: r.top + r.height / 2, st: st && { x: d(f.cx, st.x), y: d(f.cy, st.y), team: st.look.team, arms: st.look.arms.slice(), orb: st.look.orb },
    hud: [...document.querySelectorAll(".sk-pen, .neb-station-text, .neb-num, .hud-goal, .hud-res-slot")].map((e) => e.textContent), end: !document.querySelector(".overlay").classList.contains("hidden") && /Game over/.test(document.querySelector(".overlay").textContent), log: [...document.querySelectorAll(".sk-feed-row")].map((e) => e.textContent).filter(Boolean),
    gap: n.me.gap, frames: n.frames, calls: n.calls, writes: n.writes, views: n.views }; })()`;
const ANGLES = [45, 135, 225, 315].map((a) => (a * Math.PI) / 180);
async function steer(p, e, t) { // plays like a plain person: to the station, shoot who is near, break what is theirs
  if (!e) return; const per = 12 / Number(teams), mine = Math.floor(e.me / per), hull = Number((e.hud.find((h) => /^Hull/.test(h)) ?? "Hull 150").match(/\d+/)[0]);
  const foes = e.s.filter((o) => o.t !== mine).sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y)), foe = foes[0]; let gx = e.st ? e.st.x : 0, gy = e.st ? e.st.y : 0, tx = gx, ty = gy, fire = false;
  const wob = Math.sin(t * 1.7) * 90, theirs = e.st && e.st.team >= 0 && e.st.team !== mine;
  if (theirs) { let best = 1e9; const n = e.st.arms.some((a) => a === "whole" || a === "hurt"); ANGLES.forEach((a, i) => { if (!/whole|hurt/.test(e.st.arms[i])) return; const x = e.st.x + Math.cos(a) * 217, y = e.st.y + Math.sin(a) * 217, d = Math.hypot(x, y); if (d < best) { best = d; tx = x; ty = y; } }); const d = Math.hypot(tx, ty); fire = d < 420; if (d < 330) { gx = -tx + wob; gy = -ty; } void n; }
  if (foe && Math.hypot(foe.x, foe.y) < 400 && (!theirs || Math.hypot(foe.x, foe.y) < 220)) { tx = foe.x; ty = foe.y; fire = true; }
  gx += wob; gy += Math.cos(t * 1.3) * 70; void hull;
  await p.key("w", gy < -45); await p.key("s", gy > 45); await p.key("a", gx < -45); await p.key("d", gx > 45);
  const l = Math.hypot(tx, ty) || 1, far = Math.min(l, 260), x = e.ox + (tx / l) * far * e.k, y = e.oy + (ty / l) * far * e.k;
  await p.aim(x, y); await p.fire(fire, x, y);
}
const ann = await open("ann"); let ready = false;
await sleep(700); await ann.shot(`${tag}-loading.png`);
for (let i = 0; i < 160 && !ready; i++) { ready = await ann.ev("!!window.__nebula?.ready && document.querySelector('.overlay').classList.contains('hidden')").catch(() => false); await sleep(250); }
if (!ready) { console.log("NOT READY", errors); process.exit(1); }
await sleep(400); await ann.shot(`${tag}-dock.png`);
if (slow > 1) await ann.S("Emulation.setCPUThrottlingRate", { rate: slow });
const seen = { captures: 0, orbs: 0, arms: 0, deaths: 0, held: new Set(), lines: new Set(), calls: 0, gap: 0 }; let bob = null, t0 = Date.now(), e = null, shots = new Set(), filmed = !film, ended = false, joined = false, left = false;
await ann.ev(`(() => { const f = window.__frames = []; let l = performance.now(); const go = (n) => { f.push(n - l); l = n; requestAnimationFrame(go); }; requestAnimationFrame(go); })()`);
if (has("seam")) { // over the left edge and out on the right, looking for a jump
  const y0 = 0; void y0; await ann.ev(`window.__track = []; (() => { const go = () => { const n = window.__nebula; window.__track.push([performance.now(), n.me.x, n.me.y]); requestAnimationFrame(go); }; go(); })()`);
  await ann.aim(40, H / 2 - 77); await ann.key("a", true);
  for (let i = 0; i < 40; i++) { await sleep(250); e = await ann.ev(SEE); if (i === 14 || (e && (e.x > 5000 || e.x < 160) && !shots.has("seam"))) { if (e.x > 5000 || e.x < 160) { shots.add("seam"); await ann.shot(`${tag}-seam.png`); } } }
  await ann.key("a", false);
  console.log("seam", JSON.stringify(await ann.ev(`(() => { const M = 6000, d = (a, b) => ((b - a + 3000) % M + M) % M - 3000, k = window.__track; let worst = 0, crossed = 0; for (let i = 1; i < k.length; i++) { const v = Math.hypot(d(k[i-1][1], k[i][1]), d(k[i-1][2], k[i][2])), dt = Math.max(8, k[i][0] - k[i-1][0]); if (Math.abs(k[i][1] - k[i-1][1]) > 3000) { crossed++; } if (v < 1200) worst = Math.max(worst, v / dt * 16.7); } return { crossed, worstPxPerFrame: Math.round(worst * 10) / 10 }; })()`)));
}
let was = null, before = null, event = null; const events = has("events") ? { arm: 0, orb: 0 } : null, places = [];
if (events) await ann.S("Page.startScreencast", { format: "jpeg", quality: 96, everyNthFrame: 1 });
while ((Date.now() - t0) / 1000 < most) {
  const t = (Date.now() - t0) / 1000; e = await ann.ev(SEE).catch(() => null); if (!e) { await sleep(100); continue; }
  if (e.end) { ended = true; break; }
  for (const l of e.log) seen.lines.add(l); seen.calls = Math.max(seen.calls, e.calls); seen.gap = Math.max(seen.gap, e.gap);
  if (e.st) { const h = e.st.team; if (was !== null && h >= 0 && was !== h) { seen.captures++; } was = h; if (h >= 0) seen.held.add(h); }
  const name = e.hud[0]?.startsWith("Back in") ? "dead" : e.st && Math.hypot(e.st.x, e.st.y) < 420 ? (e.st.team < 0 ? (e.st.orb === "none" && seen.captures ? "burnt" : "open") : e.st.arms.some((a) => /whole|hurt/.test(a)) ? "held" : "orb") : null;
  if (name && !shots.has(name)) { await sleep(name === "dead" ? 120 : 500); shots.add(name); await ann.shot(`${tag}-${name}.png`); }
  if (!filmed && t > 12 && e.s.length > 5 && e.st && Math.hypot(e.st.x, e.st.y) < 380) { filmed = true; cast = []; await ann.S("Page.startScreencast", { format: "jpeg", quality: 88, everyNthFrame: 2 }); castEnd = Date.now() + film * 1000; }
  if (castEnd && Date.now() > castEnd) { castEnd = 0; await ann.S("Page.stopScreencast"); cast.forEach((f, n) => writeFileSync(join(out, `film-${tag}-${String(n).padStart(3, "0")}.jpg`), Buffer.from(f[0], "base64"))); console.log(`film: ${cast.length} frames, ${(cast.length / film).toFixed(1)} a second`); reel = cast; cast = []; }
  if (events && e.st) {
    const now = Date.now(), px = [e.ox + e.st.x * e.k, e.oy + e.st.y * e.k]; places.push([now, ...px]); const on = Math.abs(e.st.x) < 420 && Math.abs(e.st.y) < 260, still = before && Math.hypot(e.st.x - before.x, e.st.y - before.y) < 120; // not across a respawn
    if (!event && still && on) {
      const i = e.st.arms.findIndex((a, n) => /whole|hurt/.test(before.arms[n]) && a === "gone"), over = e.s.filter((o) => Math.hypot(o.x - e.st.x, o.y - e.st.y) < 95).length;
      if (i >= 0 && events.arm < 2) event = { name: `arm${++events.arm}`, at: now, arm: i, s: 3.0 };
      else if (before.orb !== "none" && e.st.orb === "none" && over > 0 && events.orb < 4) event = { name: `orb${++events.orb}`, at: now, over, s: 1.9 };
    }
    before = e.st;
    if (event && now > event.at + event.s * 1000) { const v = event; event = null; for (const [d, at] of cast) if (at * 1000 > v.at - 250) writeFileSync(join(out, `${v.name}-${String(Math.round(at * 1000 - v.at + 1000)).padStart(5, "0")}.jpg`), Buffer.from(d, "base64"));
      writeFileSync(join(out, `${v.name}.json`), JSON.stringify({ ...v, places: places.map(([a, x, y]) => [a - v.at + 1000, x, y]) })); console.log("filmed", v.name, v.over ?? ""); }
    if (!event && cast.length > 40) cast.splice(0, cast.length - 40);
  }
  if (has("second") && !joined && t > 25) { joined = true; bob = await open("bob"); }
  if (bob && !left) { const b = await bob.ev(SEE).catch(() => null); if (b) { if (!shots.has("bob")) { shots.add("bob"); await sleep(600); await bob.shot(`${tag}-second.png`); console.log("second browser in, ship", b.me, b.hud[0]); } await steer(bob, b, t + 2); } if (t > 55) { left = true; await bob.close(); console.log("second browser out"); } }
  await steer(ann, e, t); await sleep(45);
}
await ann.key("w", false); await ann.key("a", false); await ann.key("s", false); await ann.key("d", false);
await sleep(600); await ann.shot(`${tag}-results.png`);
const f = (await ann.ev("window.__frames")).slice(30).sort((a, b) => a - b), q = (v, p) => Math.round((v[Math.floor(v.length * p)] ?? 0) * 10) / 10, js = (await ann.ev("window.__nebula.ms.slice()")).sort((a, b) => a - b);
console.log(JSON.stringify({ teams, size: `${W}x${H}`, slow, ended, seconds: Math.round((Date.now() - t0) / 1000), stationHolders: [...seen.held], frameMs: { median: q(f, 0.5), p95: q(f, 0.95), worst: q(f, 0.99999) }, jsMs: { median: q(js, 0.5), p95: q(js, 0.95) }, drawCalls: seen.calls, gap: Math.round(seen.gap), hud: e?.hud, views: e?.views, hudWrites: e?.writes }));
console.log("log lines", JSON.stringify([...seen.lines].filter((l) => /station|orb|arm/.test(l)).slice(0, 14)));
console.log(errors.length ? "ERRORS\n" + [...new Set(errors)].join("\n") : "no console errors");
if (reel.length) { // the frames as one film, at the speed they were taken, recorded by Chrome itself
  const { targetId } = await send("Target.createTarget", { url: "about:blank" }), { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const ev = async (e) => { const r = await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true }, sessionId); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
  await ev("window.reel = []; 0"); for (const [d, at] of reel) await ev(`(async () => { const i = new Image(); i.src = "data:image/jpeg;base64,${d}"; await i.decode(); reel.push([i, ${at - reel[0][1]}]); return 0; })()`);
  const film64 = await ev(`(async () => { const c = document.createElement("canvas"); c.width = reel[0][0].naturalWidth; c.height = reel[0][0].naturalHeight; const g = c.getContext("2d"); document.body.append(c); g.drawImage(reel[0][0], 0, 0);
    const r = new MediaRecorder(c.captureStream(30), { mimeType: "video/webm", videoBitsPerSecond: 9e6 }), parts = []; r.ondataavailable = (e) => parts.push(e.data); r.start(500); const t0 = performance.now();
    for (const [i, at] of reel) { const w = at * 1000 - (performance.now() - t0); if (w > 0) await new Promise((k) => setTimeout(k, w)); g.drawImage(i, 0, 0); }
    await new Promise((k) => { r.onstop = k; r.stop(); }); const b = new Uint8Array(await new Blob(parts).arrayBuffer()); let s = ""; for (let k = 0; k < b.length; k += 32768) s += String.fromCharCode(...b.subarray(k, k + 32768)); return btoa(s); })()`);
  writeFileSync(join(out, `film-${tag}.webm`), Buffer.from(film64, "base64")); console.log(`film-${tag}.webm`);
}
await send("Browser.close").catch(() => {}); srv.kill(); process.exit(0);
