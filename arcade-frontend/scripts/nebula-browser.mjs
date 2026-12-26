// Real headless Chrome (muted, no way to the live site) over a CDP pipe, and a plain person at the controls of Nexin Nebula:
// shared by nebula-play.mjs, nebula-lobby.mjs and nebula-leave.mjs. Run through scripts/harness.sh.
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Counts what is drawn in instances (all of this game's shots, smoke and fire), a frame at a time: window.__quads. */
const QUADS = `(() => { const q = window.__quads = { now: 0, most: 0 }, P = WebGL2RenderingContext.prototype;
  for (const [f, at] of [["drawElementsInstanced", 4], ["drawArraysInstanced", 3]]) { const was = P[f]; P[f] = function (...a) { q.now += a[at]; return was.apply(this, a); }; }
  const go = () => { q.most = Math.max(q.most, q.now); q.now = 0; requestAnimationFrame(go); }; requestAnimationFrame(go); })()`;
/** `errors` collects everything a page's console or the browser complains about. `prefs`: the Chrome profile's own settings. */
export function browser({ out, W, H, errors, onFrame = () => {}, onEvent = () => {}, prefs = null }) {
const profile = mkdtempSync(join(tmpdir(), "nebula-")); if (prefs) { mkdirSync(join(profile, "Default")); writeFileSync(join(profile, "Default/Preferences"), JSON.stringify(prefs)); }
const chrome = spawn(process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--mute-audio", "--remote-debugging-pipe", "--no-first-run", "--no-default-browser-check",
  "--use-angle=metal", "--hide-scrollbars", "--host-resolver-rules=MAP *.loki-console.com ~NOTFOUND", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", `--user-data-dir=${profile}`, "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
let id = 1, buf = ""; const wait = new Map(), who = new Map();
chrome.stdio[4].on("data", (d) => { buf += d.toString("utf8"); let i; while ((i = buf.indexOf("\0")) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
  if (m.id) { const [ok, ko] = wait.get(m.id) ?? [() => {}, () => {}]; wait.delete(m.id); // (none: it came too late)
    m.error ? ko(new Error(JSON.stringify(m.error))) : ok(m.result); }
  else if (m.method === "Page.screencastFrame") { onFrame([m.params.data, m.params.metadata.timestamp]); void send("Page.screencastFrameAck", { sessionId: m.params.sessionId }, m.sessionId); }
  else if (m.method === "Runtime.exceptionThrown") errors.push(`${who.get(m.sessionId)}: ${m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text}`);
  else if (m.method === "Runtime.consoleAPICalled" && /error|warning/.test(m.params.type)) errors.push(`${who.get(m.sessionId)}: ` + m.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 800));
  else if (m.method === "Log.entryAdded" && m.params.entry.level === "error") errors.push(`${who.get(m.sessionId)}: ${m.params.entry.text} ${m.params.entry.url ?? ""}`); else if (m.method) onEvent(m); } });
/** Every call answers within 30 s or fails: one lost answer would hang the whole script. */
const send = (method, params = {}, sessionId) => new Promise((ok, ko) => { const my = id, late = setTimeout(() => { wait.delete(my); ko(new Error(`${method} on ${who.get(sessionId) ?? "the browser"}: no answer in 30 s`)); }, 30000);
  wait.set(my, [(v) => { clearTimeout(late); ok(v); }, (e) => { clearTimeout(late); ko(e); }]); chrome.stdio[3].write(JSON.stringify({ id: id++, method, params, ...(sessionId ? { sessionId } : {}) }) + "\0"); });
/** `steering`: the person below steers by the screen's axes, so that is the page's option too; null leaves the game's own. */
async function open(name, url, steering = "screen") {
  const { browserContextId } = await send("Target.createBrowserContext"), { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId }), { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  who.set(sessionId, name);
  const S = (m, p) => send(m, p, sessionId); await S("Page.enable"); await S("Runtime.enable"); await S("Log.enable"); await S("Emulation.setFocusEmulationEnabled", { enabled: true });
  await S("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  const ev = async (e) => (await S("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result.value;
  await S("Page.addScriptToEvaluateOnNewDocument", { source: QUADS });
  if (steering) await S("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.setItem("nexin-nebula-options", '{"steering":"${steering}"}'); } catch { /* about:blank */ }` });
  await S("Page.navigate", { url });
  const down = new Set();
  const key = async (k, on) => { if (down.has(k) === on) return; on ? down.add(k) : down.delete(k); await S("Input.dispatchKeyEvent", { type: on ? "keyDown" : "keyUp", code: `Key${k.toUpperCase()}`, key: k, windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0) }); };
  let btn = false;
  return { id: sessionId, S, ev, key, shot: async (f) => writeFileSync(join(out, f), Buffer.from((await S("Page.captureScreenshot", { format: "png" })).data, "base64")),
    aim: (x, y) => S("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: btn ? "left" : "none", buttons: btn ? 1 : 0 }),
    fire: async (on, x, y) => { if (on === btn) return; btn = on; await S("Input.dispatchMouseEvent", { type: on ? "mousePressed" : "mouseReleased", x, y, button: "left", clickCount: 1, buttons: on ? 1 : 0 }); },
    close: () => send("Target.closeTarget", { targetId }) };
}
return { open, send };
}
/** System glyphs and emoji in a page's visible text (none allowed in this game). */
export const GLYPHS = `(document.body.innerText.match(/[\\u2190-\\u21ff\\u2300-\\u27bf\\u2b00-\\u2bff]|\\p{Extended_Pictographic}/gu) ?? []).join(" ")`;
/** `n` ports nobody uses: every run has its own, so two at once never end up in each other's match. */
export async function freePorts(n) {
  const held = await Promise.all(Array.from({ length: n }, () => new Promise((ok, ko) => { const s = createServer(); s.once("error", ko); s.listen(0, "127.0.0.1", () => ok(s)); })));
  const ports = held.map((s) => s.address().port); await Promise.all(held.map((s) => new Promise((ok) => s.close(ok)))); return ports;
}
/** Stops the run, saying so, when one of its servers ends by itself. */
export const mustStay = (child, what) => { child.on("exit", (code) => { console.log(`STOPPED: the ${what} ended by itself (exit ${code})`); process.exit(1); }); return child; };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// what the person at this page sees, in px on its screen (nothing the page doesn't have)
export const see = (teams) => `(() => { const n = window.__nebula; if (!n || !n.ready || !n.frame) return null; const f = n.frame, M = 6000, d = (a, b) => ((b - a + 3000) % M + M) % M - 3000;
  const c = document.querySelector("canvas"), r = c.getBoundingClientRect(), k = r.width / f.w, per = 12 / ${teams};
  const s = f.ships.map((o, i) => o.on ? { i, t: Math.floor(i / per), x: d(f.cx, o.x), y: d(f.cy, o.y) } : null).filter(Boolean);
  const st = f.station; return { me: f.me, x: f.cx, y: f.cy, s, k, ox: r.left + r.width / 2, oy: r.top + r.height / 2, st: st && { x: d(f.cx, st.x), y: d(f.cy, st.y), team: st.look.team, arms: st.look.arms.slice(), orb: st.look.orb },
    hud: [...document.querySelectorAll(".sk-pen, .neb-station-text, .neb-num, .hud-goal, .hud-res-slot")].map((e) => e.textContent), end: !document.querySelector(".overlay").classList.contains("hidden") && /Game over/.test(document.querySelector(".overlay").textContent), log: [...document.querySelectorAll(".sk-feed-row")].map((e) => e.textContent).filter(Boolean),
    gap: n.me.gap, frames: n.frames, calls: n.calls, writes: n.writes, views: n.views }; })()`;
const ANGLES = [45, 135, 225, 315].map((a) => (a * Math.PI) / 180);
export async function steer(p, e, t, teams) { // plays like a plain person: to the station, shoot who is near, break what is theirs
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
