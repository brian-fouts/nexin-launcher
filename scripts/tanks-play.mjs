#!/usr/bin/env node
// Nexin Tanks played for real on this machine: the game's own server (arcade.tools.local_game), this checkout's dev server
// and one headless Chrome (muted) with a page per player. Ann's city starts as a complete town (arcade/tools/tanks_demo.py).
// Without --raid: main menu, joining, building, driving, the holding cell. With --raid: items, traps, turrets, a city's end,
// tearing down. With --orb: bots have built cities; Ann flattens one with the orb. Pictures and numbers go to --out. Local only.
// Usage: node scripts/tanks-play.mjs --out DIR [--raid | --orb] [--python PATH] [--w 1920 --h 1080]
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
const GRID = process.argv.includes("--grid"), ORB = process.argv.includes("--orb"), RAID = process.argv.includes("--raid"); // the second scenario: an attack on the demo town
fs.mkdirSync(out, { recursive: true });
process.env.ARCADE_BACKEND_URL = `http://127.0.0.1:${port}`;
const back = spawn(opt("--python", "python3"), ["-W", "ignore", "-m", "arcade.tools.local_game", "nexin-tanks", String(port)], { cwd: path.join(root, "arcade-backend"), env: { ...process.env, PYTHONPATH: path.join(root, "sdk/python"), TANKS_DEMO: ORB ? "orb" : RAID ? "raid" : "1" }, stdio: ["ignore", "ignore", "inherit"] });
const dev = await devServer(), c = chrome();
let bad = 0; const check = (what, ok, more = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what} ${more}`); if (!ok) bad++; };
const CODES = { w: "KeyW", s: "KeyS", a: "KeyA", d: "KeyD", " ": "Space", e: "KeyE", f: "KeyF", b: "KeyB", q: "KeyQ", t: "KeyT", x: "Escape", 1: "Digit1", 2: "Digit2", 3: "Digit3", 4: "Digit4", 5: "Digit5", 6: "Digit6", 7: "Digit7", 9: "Digit9" };
async function page(name) {
  const { targetId } = await c.send("Target.createTarget", { url: "about:blank", newWindow: true }), { sessionId } = await c.send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => c.send(m, p, sessionId), js = async (expression) => { const r = await s("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result.value; };
  await s("Page.enable"); await s("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false }); await s("Emulation.setFocusEmulationEnabled", { enabled: true });
  await s("Page.addScriptToEvaluateOnNewDocument", { source: "window.__errors=[];addEventListener('error',e=>__errors.push(String(e.message)));const ce=console.error;console.error=(...a)=>{__errors.push(a.map(String).join(' '));ce(...a)}" });
  await s("Page.navigate", { url: `${dev.url}/nexin-tanks?ticket=${encodeURIComponent(name)}` });
  const key = (k, down) => s("Input.dispatchKeyEvent", { type: down ? "rawKeyDown" : "keyUp", code: CODES[k], key: String(k) });
  return { name, js, me: () => js("window.__tanks&&window.__tanks.me"), perf: () => js("({f:__tanks.frames,ms:[...__tanks.ms].sort((a,b)=>a-b),tanks:__tanks.tanks,buildings:__tanks.buildings,placed:__tanks.placed,shots:__tanks.shots,ppt:__tanks.ppt})"), key,
    hold: async (k, ms) => { await key(k, true); await sleep(ms); await key(k, false); },
    shot: async (f) => fs.writeFileSync(path.join(out, `${f}.png`), Buffer.from((await s("Page.captureScreenshot", { format: "png" })).data, "base64")),
    at: (x, y, button = "left") => s("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }).then(() => s("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button, clickCount: 1 })).then(() => s("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button, clickCount: 1 })),
    over: (x, y) => s("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }),
    press: async (sel, n = 0) => { for (let i = 0; i < 60 && !(await js(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})][${n}];if(!e)return false;const r=e.getBoundingClientRect(),o=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !!o&&(o===e||e.contains(o))})()`)); i++) await sleep(100); const b = await js(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})][${n}];if(!e)return null;const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`); if (!b) throw new Error(`${name}: no ${sel}`); await s("Input.dispatchMouseEvent", { type: "mouseMoved", ...b }); await s("Input.dispatchMouseEvent", { type: "mousePressed", ...b, button: "left", clickCount: 1 }); await s("Input.dispatchMouseEvent", { type: "mouseReleased", ...b, button: "left", clickCount: 1 }); await sleep(250); },
    text: () => js("document.body.innerText") };
}
const pick = (name) => `.tk-opt[aria-label="${name}"]`;
/** The build list opens where the right button goes down, and hovering its rows changes neither its place nor its size. */
async function dropdown(p) {
  const box = () => p.js("(()=>{const e=document.querySelector('.tk-build');if(e.hidden)return null;const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round)})()"), shots = (await p.perf()).shots;
  await p.at(W - 3, H * 0.6, "right"); await sleep(250); const edge = await box(), bar = await p.js("document.querySelector('.tk-bar').getBoundingClientRect().y");
  check(`${p.name}: the list stays on the play view at its edge`, edge && edge[0] + edge[2] <= W && edge[1] >= 40 && edge[1] + edge[3] <= bar, `${edge}, bar at ${bar}`); await p.at(W * 0.3, H * 0.3); await sleep(150);
  check(`${p.name}: a click beside the list closes it, without a shot`, !(await box()) && (await p.perf()).shots <= shots);
  await p.at(W * 0.45, 100, "right"); await sleep(250); const first = await box(); check(`${p.name}: a right click opens the list at the mouse`, first && Math.abs(first[0] - W * 0.45) < 2 && Math.abs(first[1] - 100) < 2, String(first));
  const rows = await p.js("[...document.querySelectorAll('.tk-opt')].map((b)=>{const r=b.getBoundingClientRect();return [r.x+r.width-20,r.y+r.height/2]})"), odd = [];
  for (const [x, y] of rows) { await p.over(x, y); await sleep(60); const now = await box(), cut = await p.js("(()=>{const t=document.querySelector('.tk-does');return t.scrollHeight>t.clientHeight||[...document.querySelectorAll('.tk-opt')].some((b)=>b.scrollWidth>b.clientWidth)?t.textContent:''})()"); if (String(now) !== String(first) || cut) odd.push(`${now} ${cut}`); }
  check(`${p.name}: the list keeps its size and shows all its words over each of ${rows.length} rows`, !!first && rows.length > 3 && !odd.length, odd.join(" | ")); await p.shot(`5-list-${p.name.slice(5)}`);
  const long = "Drop it on a rival's command centre: the whole city is gone. Makes them on its bay, earns 4 coins a second. Rivals can orb your city after this"; // the longest there is
  check(`${p.name}: the longest description fits`, await p.js(`(()=>{const t=document.querySelector('.tk-does'),was=t.textContent;t.textContent=${JSON.stringify(long)};const ok=t.scrollHeight<=t.clientHeight;t.textContent=was;return ok})()`));
}
const turn = (to, a) => Math.atan2(Math.sin(to - a), Math.cos(to - a));
async function face(p, a) { for (let i = 0; i < 12; i++) { const m = await p.me(), d = turn(a, m.a); if (Math.abs(d) < 0.04) return; await p.hold(d > 0 ? "d" : "a", Math.max(8, Math.abs(d) / Math.PI * 1000 - 25)); await sleep(60); } }
const until = async (f, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(120)) if (await f()) return true; return false; };
async function raid() {
  const ann = await page("Test Ann"), tap = async (p, k, ms = 60) => { await p.key(k, true); await sleep(ms); await p.key(k, false); };
  await until(() => ann.js("!!(window.__tanks&&__tanks.menu&&__tanks.ready)"), 30000); await ann.press(".tk-city button"); check("Ann starts a city", await until(() => ann.js("!!__tanks.me"))); await sleep(500);
  const p0 = (await ann.perf()).placed; await tap(ann, 3); await face(ann, Math.PI); await ann.hold("w", 3200); /* off the ground kept free for arrivals */ for (const k of [5]) { await tap(ann, k); await sleep(300); await ann.hold("s", 700); await face(ann, Math.PI + (k === 5 ? 0.5 : 0)); } check("the wall is used up", /Wall/.test(await ann.text()) && await until(async () => (await ann.perf()).placed > 0, 3000)); await sleep(500); await ann.shot("r1-placed"); console.log("placed", p0, (await ann.perf()).placed, (await ann.text()).split("\n").slice(-12).join(" | "));
  await ann.key(" ", true); await sleep(160); await ann.shot("r2-laser"); await sleep(400); await ann.key(" ", false);
  const bo = await page("Test Bo"); await until(() => bo.js("!!(window.__tanks&&__tanks.menu&&__tanks.ready)"), 30000); await bo.press(".tk-city button", 1); check("Bo arrives as a raider", await until(() => bo.js("!!__tanks.me")));
  const life = async () => Number((await bo.text()).match(/(\d+) \/ 100/)?.[1] ?? 0); let least = 100, shot = 0;
  await bo.key("w", true); const held = await until(async () => /Held by a DFG/.test(await bo.text()), 3000); await bo.shot("r3-held"); check("a DFG holds the raider", held); await bo.key("w", false);
  for (let i = 0; i < 8; i++) { await sleep(180); await bo.shot(`r4-turrets-${i}`); shot = Math.max(shot, (await bo.perf()).shots); least = Math.min(least, await life()); }
  check("turrets hit the raider", least < 100, `${shot} shots in the air, health ${least}`);
  check("its lone mayor's end ends the city", await until(() => bo.js("__tanks.menu"), 15000)); await sleep(300); await bo.shot("r5-news"); console.log((await bo.js("document.querySelector('.tk-menu p').innerText")));
  // Ann blows up a building of her own and tears another down
  const n = (await ann.perf()).buildings; await ann.key("b", true); await ann.key("b", false); await sleep(200); await dropdown(ann); await ann.press(pick("Tear down")); await ann.shot("r6-raze"); await ann.at(W * 0.65, H * 0.22); await sleep(350); await ann.shot("r7-falling"); await sleep(900); await ann.shot("r8-rubble"); console.log("buildings on screen", n, (await ann.perf()).buildings);
  for (const p of [ann, bo]) check(`${p.name}: no errors on the page`, !(await p.js("window.__errors.length")), String(await p.js("window.__errors.slice(0,3)")));
}
/** Drives to the rocks left of the command centre and holds a house beside them and over them: pictures to look at the grid. */
async function grid() {
  const bo = await page("Test Bo"); await until(() => bo.js("!!(window.__tanks&&__tanks.menu&&__tanks.ready)"), 30000); await bo.press(".tk-city button", 1); check("Bo starts a city", await until(() => bo.js("!!__tanks.me"))); await sleep(500);
  await face(bo, Math.PI); for (let n = 0; n < 25 && (await bo.me()).x > 264; n++) await bo.hold("w", 150); await sleep(1500);
  const m = await bo.me(), ppt = (await bo.perf()).ppt, r = await bo.js("(()=>{const r=document.querySelector('canvas').getBoundingClientRect();return [r.y,r.height]})()");
  const x = W / 2 + (251 - m.x) * ppt, y = r[0] + r[1] / 2 + (102 - m.y) * ppt;
  await bo.shot("g0-rocks"); await bo.key("b", true); await bo.key("b", false); await bo.press(pick("House"));
  for (const [i, dx, dy] of [[1, 0, 0], [2, 0, -4], [3, 7, 0], [4, 5, 2]]) { await bo.over(x + dx * ppt, y + dy * ppt); await sleep(250); await bo.shot(`g${i}-house`); }
  check("no errors on the page", !(await bo.js("window.__errors.length")));
}
async function orb() {
  const ann = await page("Test Ann"); await until(() => ann.js("!!(window.__tanks&&__tanks.menu&&__tanks.ready)"), 30000); await ann.press(".tk-city button");
  check("bots have built while Ann waited", await until(() => ann.js("!!__tanks.me&&__tanks.buildings>3"), 60000)); await ann.shot("o1-on-the-bay"); const n = (await ann.perf()).buildings; check("a bots' city is on the screen", n > 5, String(n));
  await ann.key("9", true); await sleep(50); await ann.key("9", false);
  for (let i = 0; i < 9; i++) { await sleep(180); await ann.shot(`o4-blast-${i}`); }
  await sleep(1200); await ann.shot("o5-after"); check("the city is gone", /orbed \w+'s city/.test(await ann.text()) && (await ann.perf()).buildings === 0, String((await ann.perf()).buildings));
  check("points for it", /[1-9]\d{2}/.test(await ann.js("document.querySelector('.tk-score,.hud-score,#hud')?.innerText ?? document.body.innerText")));
  const rockets = () => ann.js("__tanks.bag?.rocket ?? 0"), r0 = await rockets();
  await ann.press(".tk-bar .cmdtile"); await ann.press(".tk-bar .cmdtile"); // the Build tile, open and shut: Space must not press it again
  await ann.key(" ", true); await sleep(350); await ann.shot("o2-rocket"); await sleep(300); await ann.shot("o3-rocket"); await ann.key(" ", false); await sleep(200);
  check("Space fires the bazooka, which stays, also after a click on a tile", r0 === 1 && (await rockets()) === 1 && await ann.js("document.querySelector('.tk-build').hidden"), `${r0} rockets, then ${await rockets()}`);
  await ann.key("t", true); await ann.key("t", false); await sleep(400); await ann.shot("o6-people"); await ann.key("x", true); await ann.key("x", false);
  const f0 = (await ann.perf()).f; await sleep(3000); const q = await ann.perf(); console.log(`frames a second ${((q.f - f0) / 3).toFixed(0)}; drawing: median ${q.ms[q.ms.length >> 1].toFixed(1)} ms, longest ${q.ms.at(-1).toFixed(1)} ms`);
  check("no errors on the page", !(await ann.js("window.__errors.length")), String(await ann.js("window.__errors.slice(0,3)")));
}
try {
  if (GRID) await grid(); else if (ORB) await orb(); else if (RAID) await raid(); else {
  const ann = await page("Test Ann"); await sleep(300); const bo = await page("Test Bo"), cy = await page("Test Cy"), all = [ann, bo, cy];
  for (const p of all) { const ok = await until(() => p.js("!!(window.__tanks&&__tanks.ready&&__tanks.menu)"), 30000); check(`${p.name} arrives in the main menu`, ok); if (!ok) { console.log(await p.text(), await p.js("window.__errors")); await p.shot("not-loaded"); throw new Error("not loaded"); } }
  await until(() => ann.js("!!document.elementFromPoint(innerWidth/2, innerHeight*0.4)?.closest('.tk-menu')")); await ann.shot("1-menu"); await ann.press(".tk-city button"); check("Ann starts a city", await until(() => ann.js("!!__tanks.me"))); await sleep(900); await ann.shot("2-city");
  await bo.press(".tk-city button", 1); check("Bo starts another", await until(() => bo.js("!!__tanks.me")));
  // Bo opens as a real player does: no gun, a house, then laser research; 30 seconds later its factory is on offer
  const offer = () => bo.js("[...document.querySelectorAll('.tk-build .tk-opt')].filter((b)=>b.offsetParent).map((b)=>b.getAttribute('aria-label')).join(', ')");
  await bo.key(" ", true); await sleep(500); await bo.key(" ", false); check("no gun at the start", (await bo.perf()).shots === 0 && /No gun yet/.test(await bo.text())); await bo.shot("2b-bo-starts");
  await bo.key("b", true); await bo.key("b", false); await sleep(300); await bo.shot("2c-first-menu"); { const bad = await bo.js(`[...document.querySelectorAll(".tk-bar .cmdtile")].filter((t)=>{const i=t.querySelector(".ic img"),n=t.querySelector(".nm");if(!i||!n)return false;const a=i.getBoundingClientRect(),b=n.getBoundingClientRect(),c=t.getBoundingClientRect();return a.bottom>b.top+1||b.bottom>c.bottom}).map((t)=>t.innerText.trim()).join()`); check("every item's name is clear of its picture", !bad, bad); } check("only what can be built is on offer", (await offer()) === "House, Hospital, Laser research, Turret research, Tear down", await offer());
  await bo.press(pick("Laser research")); await bo.over(W * 0.36, H * 0.3); await sleep(300); await bo.shot("2d-no-house-yet"); await bo.over(W * 0.5, H * 0.3); await sleep(300); await bo.shot("2e-refused"); await bo.key("x", true); await bo.key("x", false); await bo.key("b", true); await bo.key("b", false); await sleep(300);
  await bo.press(pick("House")); await bo.at(W * 0.36, H * 0.62); check("Bo's house stands", await until(async () => (await bo.perf()).buildings === 2));
  if (!(await offer())) { await bo.key("b", true); await bo.key("b", false); await sleep(300); } await bo.press(pick("Laser research")); await bo.at(W * 0.36, H * 0.3); check("Bo's research stands where he clicked", await until(async () => (await bo.perf()).buildings === 3)); const began = Date.now(); await sleep(400); await bo.shot("9-first-research");
  await cy.press(".tk-city button"); check("Cy waits for the mayor", await until(async () => /Waiting for the mayor/.test(await cy.text()))); await cy.shot("3-asking");
  await ann.key("t", true); await ann.key("t", false); await sleep(400); await ann.shot("4-people"); check("the bots switch", /Bots may join/.test(await ann.text())); await ann.press(".tk-person.ask .tk-btn"); check("the mayor lets Cy in", await until(() => cy.js("!!__tanks.me"))); await ann.key("x", true); await ann.key("x", false);
  await dropdown(ann); await ann.shot("5-build"); await ann.press(pick("House")); await ann.over(W * 0.62, H * 0.3); await sleep(300); await ann.shot("6-placing"); await ann.key("x", true); await ann.key("x", false);
  await ann.shot("7-town"); const n = (await ann.perf()).buildings; check("a town is on the screen", n > 3, String(n));
  await ann.key("s", true); await sleep(900); await ann.key("s", false);
  await face(ann, 0); await ann.key("w", true); for (let i = 0; i < 3; i++) { await sleep(1300); await ann.shot(`8-drive-${i}`); } await ann.key("w", false);
  // a tank fight between teammates to try the cell
  const c0 = await cy.me(), a1 = await ann.me(); await cy.key("s", true); await sleep(200); await cy.key("s", false);
  await ann.js("0"); let shots = 0; for (; shots < 14 && !/holding cell/i.test(await cy.text()); shots++) { const e = await cy.me(), n = await ann.me(); if (!e || !n) break; const far = Math.hypot(e.x - n.x, e.y - n.y); await face(ann, Math.atan2(e.y - n.y, e.x - n.x)); if (far > 9) await ann.hold("w", 500); else { await ann.key(" ", true); await sleep(1100); await ann.key(" ", false); } }
  check("a teammate's tank goes to the cell", /holding cell/i.test(await cy.text()), JSON.stringify([c0, a1])); await cy.hold("d", 400); await cy.shot("10-cell");
  const told = await until(async () => /Laser research complete/.test(await bo.text()), 40000); await bo.shot("11-research-done"); check("the mayor is told that the research is done", told, `${((Date.now() - began) / 1000).toFixed(0)} s after building it`);
  if (!(await offer())) { await bo.key("b", true); await bo.key("b", false); } await until(async () => /Laser factory/.test(await offer()), 3000); await bo.shot("12-menu-after"); check("its factory and the next research are on offer", /Bomb research, Turret research, Laser factory/.test(await offer()) && !/Laser research/.test(await offer()), await offer());
  await dropdown(bo);
  const f0 = (await ann.perf()).f; await sleep(2000); const q = await ann.perf(); console.log(`frames a second ${(q.f - f0) / 2}; drawing: median ${q.ms[q.ms.length >> 1].toFixed(1)} ms, 95% ${q.ms[Math.floor(q.ms.length * 0.95)].toFixed(1)} ms, longest ${q.ms.at(-1).toFixed(1)} ms; ${q.ppt.toFixed(1)} px a tile, ${q.buildings} buildings, ${q.placed} placed`);
  for (const p of all) check(`${p.name}: no errors on the page`, !(await p.js("window.__errors.length")), String(await p.js("window.__errors.slice(0,3)")));
  }
} catch (e) { console.error(e); bad++; } finally { await c.close(); dev.close(); back.kill(); }
process.exit(bad ? 1 : 0);
