#!/usr/bin/env node
// Plays Nexin Nebula in real headless Chrome (muted) against the local room of arcade/tools/nebula_play.py: one player
// (real key and mouse events) with 11 bots, from the launch to the results. Saves stills and a frame strip, and prints
// what it measured. No dependencies: CDP over a pipe.
//   node scripts/nebula-play.mjs <out dir> [--teams 2] [--kills 20] [--minutes 10] [--size 1280x720] [--film 4] [--second] [--slow 4]
//     [--seconds 400] [--seam] [--events] [--garage] [--python <python>]
// --second: another browser joins as a player after 25 s and leaves after 45 s. --slow: CPU slowdown. --seam: first a trip
// over the map's edge. --events: films the first station arm breaking off and the first orb blown up under one or more
// ships, 60 frames a second as pictures named by event and time (ms), with the station's place on the screen beside them. --film: that many seconds of frames, taken in the middle of a fight.
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { browser, freePorts, GLYPHS, mustStay, see, sleep, steer } from "./nebula-browser.mjs";
const here = fileURLToPath(new URL("..", import.meta.url));
if (!process.env.NEXIN_HARNESS) process.exit(spawnSync(join(here, "../scripts/harness.sh"), ["--max", "15m", "--", process.execPath, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
const args = process.argv.slice(2), out = args.shift(), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, has = (n) => args.includes(`--${n}`);
mkdirSync(out, { recursive: true });
const teams = opt("teams", "2"), kills = opt("kills", "20"), [W, H] = opt("size", "1280x720").split("x").map(Number), slow = Number(opt("slow", 1)), most = Number(opt("seconds", 400)), film = Number(opt("film", 0));
const [port, back] = await freePorts(2), tag = `t${teams}-${W}`;
const errors = [];
const srv = mustStay(spawn(opt("python", "python3"), ["-m", "arcade.tools.nebula_play", "--port", String(back), "--teams", teams, "--kills", kills, "--minutes", opt("minutes", "10"), ...(has("garage") ? ["--garage"] : [])], { cwd: join(here, "../arcade-backend"), env: { ...process.env, PYTHONPATH: "../sdk/python", PYTHONDONTWRITEBYTECODE: "1" }, stdio: ["ignore", "ignore", "pipe"] }), "match server");
srv.stderr.on("data", (d) => { const t = String(d); if (/Traceback|Error/.test(t)) errors.push("SERVER " + t.slice(-1500)); });
mustStay(spawn(process.execPath, [join(here, "node_modules/vite/bin/vite.js"), "--port", String(port), "--strictPort", "--host", "127.0.0.1"], { cwd: here, stdio: "ignore", env: { ...process.env, ARCADE_BACKEND_URL: `http://127.0.0.1:${back}` } }), "page server");
for (const u of [`http://127.0.0.1:${port}/`, `http://127.0.0.1:${back}/api/health/`]) for (let i = 0; i < 80; i++) { try { if ((await fetch(u)).ok) break; } catch { /* not up yet */ } await sleep(250); }
let cast = [], reel = [], castEnd = 0;
const { open: tab, send } = browser({ out, W, H, errors, onFrame: (f) => cast.push(f) }), open = (n) => tab(n, `http://127.0.0.1:${port}/nexin-nebula?ticket=${n}&session_id=s1`), SEE = see(teams), glyphs = new Set();
const ann = await open("ann"); let ready = false;
await sleep(700); await ann.shot(`${tag}-loading.png`); glyphs.add(await ann.ev(GLYPHS));
for (let i = 0; i < 160 && !ready; i++) { ready = await ann.ev("!!window.__nebula?.ready && document.querySelector('.overlay').classList.contains('hidden')").catch(() => false); await sleep(250); }
if (!ready) { console.log("NOT READY", errors); process.exit(1); }
await sleep(400); await ann.shot(`${tag}-dock.png`);
if (slow > 1) await ann.S("Emulation.setCPUThrottlingRate", { rate: slow });
const seen = { captures: 0, orbs: 0, arms: 0, deaths: 0, held: new Set(), lines: new Set(), calls: 0, gap: 0 }; let heap = null, bob = null, t0 = Date.now(), e = null, shots = new Set(), filmed = !film, ended = false, joined = false, left = false;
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
  if (!heap && t > 14 && e.s.length > 4 && e.st && Math.hypot(e.st.x, e.st.y) < 420) { await ann.S("HeapProfiler.collectGarbage"); const u = (await ann.S("Runtime.getHeapUsage")).usedSize; heap = { from: u, last: u, made: 0, t }; }
  if (heap && !heap.done) { const u = (await ann.S("Runtime.getHeapUsage")).usedSize; heap.made += Math.max(0, u - heap.last); heap.last = u;
    if (t - heap.t >= 10) { await ann.S("HeapProfiler.collectGarbage"); heap.done = true; const mb = (v) => Math.round((v / 1048576) * 100) / 100; console.log(`heap over ${(t - heap.t).toFixed(1)} s of fight: kept ${mb((await ann.S("Runtime.getHeapUsage")).usedSize - heap.from)} MB (F5: at most 2), allocated ${mb(heap.made)} MB in passing, this script's own looks included`); } }
  if (has("second") && !joined && t > 25) { joined = true; bob = await open("bob"); }
  if (bob && !left) { const b = await bob.ev(SEE).catch(() => null); if (b) { if (!shots.has("bob")) { shots.add("bob"); await sleep(600); await bob.shot(`${tag}-second.png`); console.log("second browser in, ship", b.me, b.hud[0]); } await steer(bob, b, t + 2, teams); } if (t > 55) { left = true; await bob.close(); console.log("second browser out"); } }
  await steer(ann, e, t, teams); if (Math.random() < 0.05) glyphs.add(await ann.ev(GLYPHS)); await sleep(45);
}
await ann.key("w", false); await ann.key("a", false); await ann.key("s", false); await ann.key("d", false);
await sleep(600); await ann.shot(`${tag}-results.png`); glyphs.add(await ann.ev(GLYPHS)); console.log("emoji or glyphs seen:", JSON.stringify([...glyphs].filter(Boolean)));
const f = (await ann.ev("window.__frames")).slice(30).sort((a, b) => a - b), q = (v, p) => Math.round((v[Math.floor(v.length * p)] ?? 0) * 10) / 10, js = (await ann.ev("window.__nebula.ms.slice()")).sort((a, b) => a - b);
console.log(JSON.stringify({ teams, size: `${W}x${H}`, slow, ended, seconds: Math.round((Date.now() - t0) / 1000), stationHolders: [...seen.held], frameMs: { median: q(f, 0.5), p95: q(f, 0.95), worst: q(f, 0.99999) }, jsMs: { median: q(js, 0.5), p95: q(js, 0.95) }, drawCalls: seen.calls, quads: await ann.ev("window.__quads.most"), gap: Math.round(seen.gap), hud: e?.hud, views: e?.views, hudWrites: e?.writes }));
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
