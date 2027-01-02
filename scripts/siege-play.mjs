#!/usr/bin/env node
// Nexin Siege played for real on this machine: the game's own server (arcade.tools.local_game), this checkout's dev server and one
// headless Chrome (muted) with a page per player, who walk, aim and shoot with real keys and a real mouse. Local only.
//   --look   one player among bots: pictures of everything, frame times
//   --win    two players on different teams, no bots: one takes the flag and holds it to the win
//            (with --flags 3: all of them, one after the other), while the other's page is hidden at the end
//   --tabs   the same player opens the game a second time
//   --limit  two players to the time limit (shortened), one of them leaving and coming back
//   --again  the page is reloaded in a match, then the server dies and a new one starts
//   --shop   opens the shop and the classes, buys with real clicks, changes class
//            (with --money 3000: loads up until it can't move, and leaves something)
//   --heal   a medic heals itself; with a medkit too
//   --throw  a rifleman alone throws his two grenades
//   --blast  a heavy with its rockets and grenades, and a rifleman's grenades, among bots
//   --build  two engineers of one team put up a turret and a barricade together, an enemy rifleman is shot at by it, damages it,
//            sees it repaired and then breaks it
//   --hide   an infiltrator, a teammate and an enemy engineer: invisible, the shimmer, the blade, a sensor, and the scope; every message that the
//            enemy's page gets is kept and read
//   --ammo   shoots, comes back and fills up for money, switches buying by itself off and on, then buys a plasma sniper with its core and
//            recharges it
//   --plasma a rifleman buys the plasma rifle with its core, shoots at an enemy, his gun turret and a wall, runs dry and recharges, once cut
//            short by the pistol; then a medic shoots with the carbine
//   --bounty two enemies with five kills each: the amount in the tables and at the one under the cursor, and what the killing blow pays
//   --full   twelve players plus bots up to 24
//   --hunt   Bug Hunt (docs/arcade/nexin-siege-bug-hunt.md): one player, or two with --two, play it to the win; with --lose they leave it alone once
//            the ground shakes; --stage 2 begins there; --bots 3; --swarm: 24 soldiers and all the creatures there may be, for --secs, for the frame times
// Usage: node scripts/siege-play.mjs --look --out DIR [--python PATH] [--w 1920 --h 1080] [--ping 100] [--flags 3]
import { spawnSync as harnessSpawn } from "node:child_process";
import { realpathSync as harnessReal } from "node:fs";
import { fileURLToPath as harnessPath, pathToFileURL as harnessUrl } from "node:url";
if (process.argv[1] && import.meta.url === harnessUrl(harnessReal(process.argv[1])).href && !process.env.NEXIN_HARNESS) { // under scripts/harness.sh: nothing outlives this script
  const h = harnessPath(new URL("harness.sh", import.meta.url));
  process.exit(harnessSpawn(h, ["--max", process.argv.includes("--hunt") ? "15m" : "6m", "--", process.execPath, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chrome, devServer, freePort } from "./skimmer-hitch.mjs";

const argv = process.argv.slice(2), has = (k) => argv.includes(k), opt = (k, d) => (has(k) ? argv[argv.indexOf(k) + 1] : d);
const out = path.resolve(opt("--out", ".")), W = Number(opt("--w", 1280)), H = Number(opt("--h", 720)), port = await freePort(), ping = Number(opt("--ping", 0));
const root = harnessPath(new URL("..", import.meta.url)), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const settings = { flags: Number(opt("--flags", has("--blast") ? 5 : 1)), soldiers: has("--soldiers") ? Number(opt("--soldiers")) : has("--win") || has("--limit") || has("--again") || has("--tabs") || has("--shop") || has("--throw") || has("--build") || has("--car") || has("--hide") || has("--ammo") || has("--plasma") || has("--bounty") ? 0 : has("--full") ? 24 : 12 };
if (has("--hunt")) Object.assign(settings, { map: "The Diggings (co-op, 1 to 12)", bots: opt("--bots", "0") });
fs.mkdirSync(out, { recursive: true });
process.env.ARCADE_BACKEND_URL = `http://127.0.0.1:${port}`;
let session = "";
const serve = () => { const b = spawn(opt("--python", "python3"), ["-W", "ignore", "-m", "arcade.tools.local_game", "nexin-siege", String(port)], { cwd: path.join(root, "arcade-backend"),
  env: { ...process.env, PYTHONPATH: path.join(root, "sdk/python"), LOCAL_SETTINGS: JSON.stringify(settings), SIEGE_TIME_S: has("--limit") ? "45" : "", ...(has("--hunt") ? { SIEGE_HUNT: "1", SIEGE_STAGE: opt("--stage", ""), SIEGE_SWARM: has("--swarm") ? "1" : "" } : {}), LOCAL_MATES: has("--two") || has("--build") || has("--car") || has("--hide") ? "Test Bo" : "", SIEGE_MONEY: opt("--money", has("--blast") || has("--plasma") ? "3000" : has("--hide") || has("--ammo") || has("--car") ? "1000" : ""), SIEGE_STREAK: has("--bounty") ? "5" : "" }, stdio: ["ignore", "pipe", "inherit"] });
  b.stdout.on("data", (d) => { process.stdout.write(d); session = /session ([0-9a-f-]{36})/.exec(String(d))?.[1] ?? session; }); return b; };
let back = serve();
const dev = await devServer(), c = chrome(["--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost"]); // no name resolves: a way back leads to the live launcher, and nothing here may reach it
let bad = 0; const check = (what, ok, more = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what} ${more}`); if (!ok) bad++; };
const until = async (f, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(100)) if (await f()) return true; return false; };
const CODES = { w: "KeyW", s: "KeyS", a: "KeyA", d: "KeyD", r: "KeyR", q: "KeyQ", g: "KeyG", f: "KeyF", e: "KeyE", v: "KeyV", b: "KeyB", c: "KeyC", t: "KeyT", x: "KeyX", S: "ShiftLeft", 1: "Digit1", 2: "Digit2", 3: "Digit3", 4: "Digit4" };
// in the page: half the ping each way on its socket, its errors, and the next place on the way to (x, y)
const INSIDE = `window.__errors=[];addEventListener('error',e=>__errors.push(String(e.message)));const ce=console.error;console.error=(...a)=>{__errors.push(a.map(String).join(' '));ce(...a)};
{const W1=window.WebSocket;window.__said=null;window.__got=0;window.WebSocket=class extends W1{constructor(...a){super(...a);window.__ws=this;super.addEventListener('message',e=>{window.__got++;if(window.__said)__said.push(typeof e.data==='string'?e.data:'?')})}}}
{const W0=window.WebSocket,half=${ping / 2};if(half)window.WebSocket=class extends W0{constructor(...a){super(...a);this.__in=0}
 send(d){setTimeout(()=>{if(this.readyState===1)super.send(d)},half)}
 set onmessage(f){super.onmessage=(e)=>setTimeout(()=>f(e),half)} get onmessage(){return super.onmessage}
 addEventListener(t,f,o){super.addEventListener(t,t==='message'?(e)=>setTimeout(()=>f(e),half):f,o)}}}
window.__way=(x,y)=>{const q=__siege,m=q.M(),p=q.pos(),n=m.size,at=(a,b)=>b*n+a,free=(a,b)=>{const k=m.at(a,b);return k===0||k===3},from=at(Math.floor(p.x),Math.floor(p.y)),to=at(Math.floor(x),Math.floor(y)),was=new Int32Array(n*n).fill(-1);
 const line=[to];was[to]=to;for(let i=0;i<line.length&&was[from]<0;i++){const k=line[i],a=k%n,b=(k-a)/n;for(const [u,v] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){const g=a+u,h=b+v,j=at(g,h);if(g<0||h<0||g>=n||h>=n||was[j]>=0||!free(g,h)||u&&v&&(!free(a,h)||!free(g,b)))continue;was[j]=k;line.push(j)}}
 if(was[from]<0)return null;let k=from;for(let i=0;i<3&&k!==to;i++)k=was[k];const g=k===to?[x,y]:[k%n+.5,Math.floor(k/n)+.5];return {far:Math.hypot(x-p.x,y-p.y),at:q.screen(g[0],g[1])}};`;
const soon = (q, ms = 1500) => Promise.race([q.catch(() => null), sleep(ms).then(() => null)]); // a page on its way out may never answer
async function page(name, url) {
  const { targetId } = await c.send("Target.createTarget", { url: "about:blank", newWindow: true }), { sessionId } = await c.send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => c.send(m, p, sessionId), js = async (expression) => { const r = await s("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result.value; };
  await s("Page.enable"); await s("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false }); await s("Emulation.setFocusEmulationEnabled", { enabled: true });
  await s("Page.addScriptToEvaluateOnNewDocument", { source: INSIDE });
  await s("Page.navigate", { url: url ?? `${dev.url}/nexin-siege?ticket=${encodeURIComponent(name)}` });
  // in a match the page asks before you leave it: say yes, as somebody who means it does
  const leave = async (going) => { going.catch(() => {}); for (let i = 0; i < 10; i++) { await sleep(150); await soon(s("Page.handleJavaScriptDialog", { accept: true }), 400); } }; // the question may come after the answer to the command
  const p = { name, js, down: new Set(), x: W / 2, y: H / 2,
    key: (k, on) => { if (on === p.down.has(k)) return; if (on) p.down.add(k); else p.down.delete(k); return s("Input.dispatchKeyEvent", { type: on ? "rawKeyDown" : "keyUp", code: CODES[k], key: k }); },
    over: (x, y) => { p.x = Math.max(2, Math.min(W - 2, x)); p.y = Math.max(95, Math.min(H - 200, y)); return s("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y, buttons: p.fires ? 1 : 0 }); },
    point: (x, y) => { p.x = x; p.y = y; return s("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }); }, press: async (x, y) => { for (const type of ["mousePressed", "mouseReleased"]) { await s("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 }); await sleep(50); } },
    fire: (on) => { if (!!p.fires === on) return; p.fires = on; return s("Input.dispatchMouseEvent", { type: on ? "mousePressed" : "mouseReleased", x: p.x, y: p.y, button: "left", buttons: on ? 1 : 0, clickCount: 1 }); },
    button: (type) => s("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, button: "right", buttons: type === "mousePressed" ? 2 : 0, clickCount: 1 }),
    shot: async (f) => { const q = await soon(s("Page.captureScreenshot", { format: "png" }), 20000); if (!q) { const at = () => soon(js("[Math.round(performance.now()),__siege.perf.ms.length,'frames',document.visibilityState,'server time '+__siege.time(),'messages '+__got,'socket '+__ws.readyState,'to send '+__ws.bufferedAmount,'errors '+__errors.length].join()"), 4000), a = await at(); await sleep(2000); throw new Error(`no picture in 20 s: the browser draws nothing any more (${f}); the page itself: ${a}, 2 s later ${await at()}`); } fs.writeFileSync(path.join(out, `${f}.png`), Buffer.from(q.data, "base64")); },
    go: (u) => leave(s("Page.navigate", { url: u })), reload: () => leave(s("Page.reload")), asked: async () => { const h = await soon(s("Page.getNavigationHistory")); return h ? h.entries[h.currentIndex].url : ""; },
    text: () => js("document.body.innerText"), ready: () => js("!!(window.__siege&&__siege.perf.ready&&__siege.me.on&&__siege.time()>0)"),
    close: () => c.send("Target.closeTarget", { targetId }),
    now: () => js("(()=>{const q=__siege,p=q.pos(),f=[];for(const m of q.others().men.values())if(!m.mate&&!m.ghost)f.push([m.x,m.y,...q.screen(m.x,m.y)]);return {n:q.me.num,x:p.x,y:p.y,alive:q.me.alive,hp:q.me.health,t:q.time(),flag:q.match().flags[0],flags:q.match().flags,holder:q.match().holder,count:q.match().count,foes:f}})()") };
  return p;
}
/** One thought of a stand-in for a person: shoots at the nearest enemy on the screen, else walks to (x, y). Tells where it is. */
async function act(p, x, y, o = {}) {
  const n = await p.now();
  if (!n.alive) { await p.key("w", false); await p.key("S", false); await p.fire(false); return n; }
  const foe = o.fight === false ? null : n.foes.map((f) => [Math.hypot(f[0] - n.x, f[1] - n.y), f]).sort((a, b) => a[0] - b[0])[0];
  if (foe && foe[0] < 12) { await p.key("S", false); await p.over(foe[1][2], foe[1][3]); await p.fire(true); await p.key("w", foe[0] > 7); await p.key("d", Math.floor(n.t) % 2 === 0); await p.key("a", Math.floor(n.t) % 2 === 1); return n; }
  await p.fire(false); await p.key("a", false); await p.key("d", false);
  const w = await p.js(`__way(${x},${y})`);
  if (!w || w.far < (o.near ?? 0.5)) { await p.key("w", false); await p.key("S", false); return n; }
  const cx = W / 2, cy = 91 + (H - 285) / 2, d = Math.hypot(w.at[0] - cx, w.at[1] - cy) || 1; // the cursor well ahead in that direction
  await p.over(cx + ((w.at[0] - cx) / d) * 190, cy + ((w.at[1] - cy) / d) * 190); await p.key("w", true); await p.key("S", !!o.sprint && w.far > 8);
  return n;
}
const quant = (v, q) => [...v].sort((a, b) => a - b)[Math.floor((v.length - 1) * q)] ?? 0;
async function numbers(p) {
  const q = await p.js("({ms:__siege.perf.ms,gap:__siege.perf.gap,off:__siege.me.off,men:__siege.others().off,calls:__siege.perf.calls,tris:__siege.perf.tris})");
  console.log(`${p.name}: a frame costs ${quant(q.ms, 0.5).toFixed(1)} ms (95% ${quant(q.ms, 0.95).toFixed(1)}, most ${quant(q.ms, 1).toFixed(1)}), comes every ${quant(q.gap, 0.5).toFixed(1)} ms (95% ${quant(q.gap, 0.95).toFixed(1)}, most ${quant(q.gap, 1).toFixed(0)}); ${q.calls} calls, ${Math.round(q.tris / 1000)}k triangles; corrections of your own place: 95% ${quant(q.off, 0.95).toFixed(3)} m, most ${quant(q.off, 1).toFixed(2)} m of ${q.off.length}, of the others': 50% ${quant(q.men, 0.5).toFixed(2)}, 95% ${quant(q.men, 0.95).toFixed(2)} m`);
}
/** Which corrections of your own place were large, and what was the matter then: --why. */
const why = (p) => p.js(`(()=>{const q=__siege,o=q.me.off,push=o.push.bind(o);window.__why=[];o.push=(d)=>{if(d>.05){const a=q.pos(),h=q.hunt?.(),near=h?Math.min(99,...h.beasts.dots().map(b=>Math.hypot(b.x-a.x,b.y-a.y))):-1;__why.push([q.time().toFixed(1),d.toFixed(2),'hp '+q.me.health,'lead '+q.me.lead,'kg '+q.me.pack.kg,'creature at '+near.toFixed(1),q.perf.gap.at(-1)?.toFixed(0)+' ms frame'].join(', '))}return push(d)}})()`);
const fine = async (p) => check(`${p.name}: no errors on the page`, !(await p.js("window.__errors.length")), String(await p.js("window.__errors.slice(0,3)")));
async function arrive(...ps) { for (const p of ps) { const ok = await until(() => p.ready(), 60000); check(`${p.name} is in the match`, ok); if (!ok) { console.log(await p.text(), await p.js("window.__errors")); await p.shot("not-in"); throw new Error("not in"); } } }
const box = (p) => p.js("(()=>{const r=(s)=>{const e=document.querySelector(s);if(!e)return null;const b=e.getBoundingClientRect();return [b.x,b.y,b.width,b.height].map(Math.round).join()};return [r('canvas'),r('.sg-bar'),r('.sg-top'),r('.sg-meters'),r('.sg-map'),r('.hud-board'),r('.cmdbar-left')].join(' | ')})()");

async function look() {
  const ann = await page("Test Ann"); await sleep(400); await ann.shot("0-loading"); await arrive(ann); if (has("--why")) await why(ann); await sleep(600); await ann.shot("1-start"); const b0 = await box(ann); console.log(b0);
  let i = 0, dead = false, shot = 0; const until = Date.now() + Number(opt("--secs", 90)) * 1000;
  while (Date.now() < until && !(await ann.js("!document.querySelector('.overlay.hidden')"))) {
    const n = await act(ann, n0(ann)[0], n0(ann)[1], { sprint: true }); i++; ann.flag = n.flag;
    if (!n.alive && !dead) { await sleep(300); await ann.shot(`3-dead-${shot}`); await ann.key("2", true); await ann.key("2", false); await sleep(400); await ann.shot(`3-pad-${shot}`); }
    dead = !n.alive;
    if (i % 22 === 0) await ann.shot(`2-play-${String(shot++).padStart(2, "0")}`);
    await sleep(60);
  }
  const cut = await ann.js(`(()=>{const e=[...document.querySelectorAll('*')].filter(x=>!x.children.length&&/wins in|can be taken|free|down/.test(x.textContent)&&x.getClientRects().length)[0];if(!e)return 'no line found';const was=e.textContent,bad=[];for(const x of ["Flag down: Signal House, 60 s","Flag down: the Dynamo, 60 s","Flag free: Signal House","Flag free: the open","Sprocket's team wins in 60 s","Bartholomew ... wins in 60 s","You have 2 of 5 flags","Nobody has all the flags","Your team wins in 60 s","The flags can be taken in 20 s"]){e.textContent=x;let b=e;while(b&&getComputedStyle(b).overflow==='visible')b=b.parentElement;if(b.scrollWidth>b.clientWidth)bad.push(x+' '+b.scrollWidth+'>'+b.clientWidth)}e.textContent=was;return bad.join('; ')})()`);
  check("every line fits the top bar", cut === "", cut); check("no box of the HUD moved or changed size", (await box(ann)) === b0, await box(ann)); await numbers(ann); await fine(ann); if (has("--why")) console.log(await ann.js("__why.length+' large corrections\\n'+__why.slice(-40).join('\\n')"));
}
const n0 = (p) => (p.flag ? [p.flag[0], p.flag[1]] : [50, 50]);
async function win() {
  const ann = await page("Test Ann"); await sleep(300); const bo = await page("Test Bo"); await arrive(ann, bo); await ann.shot("w0-start");
  let n, took = 0, half = false; const t0 = Date.now();
  while (Date.now() - t0 < 240000) {
    const next = n && n.flags.filter((f) => f[3] !== n.n).sort((a, b) => Math.hypot(a[0] - n.x, a[1] - n.y) - Math.hypot(b[0] - n.x, b[1] - n.y))[0];
    n = await act(ann, ...(next ?? [50, 58]), { sprint: true }); await act(bo, 40, 50, { fight: false });
    if (n.flags.every((f) => f[3] === n.n) && !took) { took = Date.now(); check("Ann takes the flag only once it may be taken", n.t >= 20, `${n.t.toFixed(1)} s`); await sleep(500); await ann.shot("w1-ann-has-it"); await bo.shot("w1-bo-sees"); }
    if (took && !half && n.count > 15) { half = true; await ann.shot("w2-count"); await bo.shot("w2-count-bo"); await bo.js("(()=>{const r=requestAnimationFrame.bind(window),kept=[];window.requestAnimationFrame=f=>(kept.push(f),0);window.__back=()=>{window.requestAnimationFrame=r;kept.forEach(f=>r(f))}})()"); }
    if (/wins again|won/i.test(await ann.js("document.querySelector('.overlay:not(.hidden)')?.innerText ?? ''"))) break; await sleep(70);
  }
  await sleep(600); check("a page that is hidden when the match ends knows it", half && /won/i.test(await bo.js("document.querySelector('.overlay:not(.hidden)')?.innerText ?? ''"))); await bo.js("window.__back?.()"); await sleep(400);
  const end = await ann.js("document.querySelector('.overlay:not(.hidden)')?.innerText ?? ''"); await ann.shot("w3-end"); await bo.shot("w3-end-bo");
  check("holding the flag wins the match", /won/i.test(end), `${((Date.now() - took) / 1000).toFixed(0)} s after taking it: ${end.replace(/\s+/g, " ").slice(0, 200)}`); await numbers(ann); await fine(ann); await fine(bo);
}
async function limit() {
  const ann = await page("Test Ann"); await sleep(300); let bo = await page("Test Bo"); await arrive(ann, bo); const first = (await bo.now()).n;
  for (let i = 0; i < 40; i++) { await act(bo, 50, 50, { fight: false }); await sleep(70); }
  const was = await bo.now(); await bo.close(); await sleep(2500); await ann.shot("l1-bo-away"); bo = await page("Test Bo"); await arrive(bo); const is = await bo.now();
  check("who comes back in time is the same soldier where he was", is.n === first && Math.hypot(is.x - was.x, is.y - was.y) < 4, `${first} ${is.n}, ${Math.hypot(is.x - was.x, is.y - was.y).toFixed(1)} m`);
  await bo.close(); await sleep(11500); const left = await ann.js("__siege.people.size"); check("after ten seconds away the place is free", left === Math.max(1, settings.soldiers) || settings.soldiers > 1, String(left));
  bo = await page("Test Bo"); await arrive(bo); check("and the way in is still open", true); const over = await until(() => ann.js("!!document.querySelector('.overlay:not(.hidden)')"), 50000); await sleep(600); await ann.shot("l2-end");
  check("the match ends at its time limit", over, (await ann.js("document.querySelector('.overlay')?.innerText ?? ''")).replace(/\s+/g, " ").slice(0, 200)); await fine(ann); await fine(bo);
}
async function tabs() {
  const a = await page("Test Ann"); await arrive(a); await sleep(4000); const b = await page("Test Ann"); await arrive(b); await sleep(300); await b.over(W - 60, 300);
  const p = await b.now(); await b.key("w", true); await sleep(1200); await b.key("w", false); const q = await b.now();
  check("the new tab walks at once", Math.hypot(q.x - p.x, q.y - p.y) > 2, `${Math.hypot(q.x - p.x, q.y - p.y).toFixed(1)} m in 1.2 s`);
  check("the old one says why it stopped", /another tab/.test(await a.text()), (await a.text()).replace(/\s+/g, " ").slice(0, 120)); await a.shot("t1-old"); await b.shot("t2-new");
  await a.close(); await sleep(11000); const r = await b.now(); check("and stays in when the old one is closed", r.n === p.n && r.alive); await fine(b);
}
async function again() {
  await until(() => session); const at = (id) => `${dev.url}/nexin-siege?ticket=Test%20Ann&session_id=${id}`, ann = await page("Test Ann", at(session)); await arrive(ann);
  for (let i = 0; i < 60; i++) { await act(ann, 50, 50, { fight: false }); await sleep(70); }
  const was = await ann.now(); await ann.reload(); await until(async () => /rejoin/.test(await ann.asked())); const to = await ann.asked(); if (!/rejoin/.test(to)) console.log("the page now:", await soon(ann.js("location.href+' '+document.body.innerText.slice(0,200)")));
  check("a reload asks the launcher for the way back to this match", to.endsWith(`/rejoin/${session}`), to); // no launcher here: what it does then is open the page with a new ticket
  ann.down.clear(); const t0 = Date.now(); await ann.go(at(session)); await arrive(ann); const is = await ann.now();
  check("and it is the same soldier in the same match", is.n === was.n && is.t > was.t && (!was.alive || !is.alive || Math.hypot(is.x - was.x, is.y - was.y) < 4), `${was.n} ${is.n}, ${Math.hypot(is.x - was.x, is.y - was.y).toFixed(1)} m, ${was.t.toFixed(0)} s ${is.t.toFixed(0)} s, back in ${((Date.now() - t0) / 1000).toFixed(1)} s`); await ann.shot("a1-reloaded");
  for (let i = 0; i < 20; i++) { await act(ann, 50, 50, { fight: false }); await sleep(70); }
  const gone = new Promise((r) => back.once("exit", r)); back.kill("SIGKILL"); await gone; await sleep(1500); const p1 = await ann.now(); await ann.key("w", true); await sleep(1500); const p2 = await ann.now();
  check("the page says that the line is gone, and how to go back", /Connection lost/.test(await ann.text()) && /Go back to your game/.test(await ann.text())); await ann.shot("a2-server-gone");
  check("nobody walks on in a match that is gone", p1.alive && Math.hypot(p2.x - p1.x, p2.y - p1.y) < 0.05, `${Math.hypot(p2.x - p1.x, p2.y - p1.y).toFixed(2)} m`); await fine(ann);
  const old = session; back = serve(); await until(() => session !== old, 20000); await sleep(1500); ann.down.clear(); await ann.go(at(session)); await arrive(ann); check("a new match on the new server works", (await ann.now()).t < 15); await ann.shot("a3-new-match"); await fine(ann);
}
const have = (p) => p.js("(()=>{const q=__siege.me,k=q.pack;return {job:k.job,armour:k.armour,guns:k.guns.map(g=>[...g]),hold:k.hold,bought:[...k.bought],money:k.money,grenades:k.grenades,kits:k.kits,kg:k.kg,over:k.over,hp:q.health,heal:q.s.heal,energy:q.s.energy,booms:__siege.perf.booms}})()");
const tap = async (p, k) => { await p.key(k, true); await sleep(70); await p.key(k, false); await sleep(250); };
/** a real click on the middle of the first thing that matches, by the words in it */
async function click(p, sel, words = "") {
  const at = await p.js(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.getClientRects().length&&x.innerText.includes(${JSON.stringify(words)}));if(!e)return null;const b=e.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2;return [x,y,e.contains(document.elementFromPoint(x,y))]})()`);
  if (!at) return false; await p.point(at[0], at[1]); await sleep(120); await p.press(at[0], at[1]); await sleep(350); return at[2];
}
/** the popover lies whole over the play view, and nothing in it is cut off */
const fits = (p, sel) => p.js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}),b=e.getBoundingClientRect(),c=document.querySelector('canvas').getBoundingClientRect(),bad=[];if(b.top<c.top||b.bottom>c.bottom||b.left<c.left||b.right>c.right)bad.push('outside '+[b.top-c.top,c.bottom-b.bottom].map(Math.round));for(const x of e.querySelectorAll('*'))if(x.scrollWidth>x.clientWidth+1&&getComputedStyle(x).display!=='inline'&&x.clientWidth)bad.push(x.className+': '+x.textContent.slice(0,40)+' '+x.scrollWidth+'>'+x.clientWidth);if(e.scrollHeight>e.clientHeight+1)bad.push('too high');return bad.join('; ')})()`);
const isOpen = (p, sel) => p.js(`!document.querySelector(${JSON.stringify(sel)}).hidden`);
async function shop() {
  const ann = await page("Test Ann"); await arrive(ann); await sleep(700); const b0 = await box(ann); check("nothing opens by itself", !(await isOpen(ann, ".sg-shop")) && !(await isOpen(ann, ".sg-classes")));
  check("the HUD says what to do first", /one click buys all you need/.test(await ann.text())); const h0 = await have(ann); await tap(ann, "b"); check("B opens the shop", await isOpen(ann, ".sg-shop")); await ann.shot("s1-shop"); let cut = await fits(ann, ".sg-shop"); check("the shop fits", !cut, cut);
  check("a click lands on the ready-made set", await click(ann, ".sg-set")); await sleep(300); let h = await have(ann); check("one click buys the set", h.armour === "combat" && h.grenades === 4 && h.kits === 1 && h.money < 20, JSON.stringify(h)); await ann.shot("s2-bought"); const ammo = h.guns[0][1];
  await ann.js("__siege.me.pack.money"); check("no shot was fired by that click", ammo === 30);
  await tap(ann, "c"); check("C changes to the classes", (await isOpen(ann, ".sg-classes")) && !(await isOpen(ann, ".sg-shop"))); await ann.shot("s3-classes"); cut = await fits(ann, ".sg-classes"); check("the classes fit", !cut, cut);
  await click(ann, ".sg-job", "Heavy"); await sleep(300); h = await have(ann); check("a click makes you a heavy who keeps his armour", h.job === "heavy" && h.armour === "combat", JSON.stringify(h)); await ann.shot("s4-heavy"); await tap(ann, "b"); await ann.shot("s5-heavy-shop"); cut = await fits(ann, ".sg-shop"); check("the heavy's shop fits", !cut, cut); await tap(ann, "b"); check("B closes it", !(await isOpen(ann, ".sg-shop")));
  check("no box of the HUD moved or changed size", (await box(ann)) === b0, await box(ann));
  await tap(ann, "c"); await click(ann, ".sg-job", "Rifleman"); await tap(ann, "b"); const p0 = await ann.now(); void h0;
  await ann.key("w", true); await sleep(200); const open = await isOpen(ann, ".sg-shop"); let out = false; for (let i = 0; i < 120 && !out; i++) { await act(ann, 50, 50, { fight: false }); out = !(await ann.js("__siege.M().isHaven(Math.floor(__siege.pos().x),Math.floor(__siege.pos().y))")); await sleep(50); } await sleep(300);
  check("it closes when you walk out", open && out && !(await isOpen(ann, ".sg-shop")), JSON.stringify(p0)); await tap(ann, "b"); await sleep(200); check("outside B only tells you where", !(await isOpen(ann, ".sg-shop")) && /No shop here/.test(await ann.text())); await ann.shot("s6-outside"); await ann.key("w", false); await fine(ann);
}
async function ammo() {
  const ann = await page("Test Ann"); await arrive(ann); await sleep(600); const b0 = await box(ann), home = await ann.now(), dir = [50 - home.x, 50 - home.y].map((v) => v / Math.hypot(50 - home.x, 50 - home.y));
  const safe = () => ann.js("__siege.M().isHaven(Math.floor(__siege.pos().x),Math.floor(__siege.pos().y))"), out = async () => { await ann.key("w", true); for (let i = 0; i < 160 && await safe(); i++) { await act(ann, 50, 50, { fight: false }); await sleep(50); } await ann.key("w", false); };
  const back = async () => { await ann.key("w", true); for (let i = 0; i < 160 && !(await safe()); i++) { await act(ann, home.x, home.y, { fight: false }); await sleep(50); } await sleep(500); await ann.key("w", false); }, text = (c) => ann.js(`document.querySelector("${c}").textContent`);
  await tap(ann, "b"); await sleep(200); check("with full guns there is nothing to fill up", /Ammo is full/.test(await text(".sg-load"))); let cut = await fits(ann, ".sg-shop"); check("the shop fits", !cut, cut); await ann.shot("a1-full"); await tap(ann, "b"); void dir;
  await out(); await ann.fire(true); await sleep(11000); await ann.fire(false); await sleep(600); let h = await have(ann); const left = h.guns[0][1] + h.guns[0][2]; check("she shot more than a magazine", left <= 119, JSON.stringify(h.guns)); await back(); await sleep(1500); h = await have(ann); check("the safe area gives no ammo", h.guns[0][1] + h.guns[0][2] === left, JSON.stringify(h.guns));
  await tap(ann, "b"); await sleep(200); await ann.shot("a2-fill-up"); const say = await text(".sg-load"), price = Number(/for (\d+)/.exec(say)?.[1]), had = h.money; check("the button says what it costs", price > 0, say); await click(ann, ".sg-load"); await sleep(400); h = await have(ann); check("one click fills up, for that price", h.guns[0][1] + h.guns[0][2] > 120 && h.money - had + price < 9 && h.money < had, `${had} to ${h.money}, ${JSON.stringify(h.guns)}`); await ann.shot("a3-filled");
  await click(ann, ".sg-auto"); await sleep(300); check("buying by itself is switched off", (await ann.js("__siege.me.pack.auto")) === false); await ann.shot("a4-off"); await click(ann, ".sg-auto"); await sleep(300); check("and on", (await ann.js("__siege.me.pack.auto")) === true);
  await tap(ann, "c"); await click(ann, ".sg-job", "Infiltrator"); await tap(ann, "b"); await sleep(300); await ann.shot("a5-before-the-core"); await click(ann, ".sg-set"); await sleep(200); await ann.shot("a6-the-set"); await click(ann, ".sg-set"); await sleep(300); h = await have(ann); check("the sniper comes with the core", h.bought.includes("energy-core") && h.guns[0].join() === "11,5,-1" && Math.abs(h.kg - 21) < 0.01, JSON.stringify(h)); cut = await fits(ann, ".sg-shop"); check("the shop fits with the core", !cut, cut); await ann.shot("a7-core"); const [cx, cy] = JSON.parse(await ann.js(`(()=>{const b=document.querySelectorAll(".sg-card")[3].getBoundingClientRect();return JSON.stringify([b.x+b.width/2,b.y+20])})()`)); await ann.over(cx, cy); await sleep(200); await ann.shot("a8-leave"); await ann.over(W / 2, 200); await tap(ann, "b");
  await out(); const t0 = Date.now(); await ann.fire(true); await until(async () => (await have(ann)).guns[0][1] < 5, 5000); await ann.fire(false); await tap(ann, "r"); await sleep(600); check("the bar says it recharges", /Recharging/.test(await ann.text()) && /charging/.test(await ann.text())); await ann.shot("a9-recharging"); check("and it does, for nothing", await until(async () => (await have(ann)).guns[0][1] === 5, 5000), `${Date.now() - t0} ms`);
  await tap(ann, "t"); await ann.over(W / 2, 110); await sleep(1800); await ann.shot("a10-scope-past-the-edge"); await tap(ann, "t");
  check("no box of the HUD moved or changed size", (await box(ann)) === b0, await box(ann)); await fine(ann);
}
async function rich() { // more than he can carry
  const ann = await page("Test Ann"); await arrive(ann); await sleep(500); await tap(ann, "b"); for (const w of ["Plate armour", "Battle rifle", "Shotgun"]) { await click(ann, ".sg-card", w); if (w === "Shotgun") await ann.shot("r1-heavy-load"); }
  for (let i = 0; i < 9; i++) await click(ann, ".sg-card", "Grenade"); let h = await have(ann); check("too much weight is allowed, and said plainly", h.over > 0.05 && /Too heavy/.test(await ann.text()), `${h.kg} kg`); await ann.shot("r2-too-heavy"); await tap(ann, "b"); await ann.over(W / 2 + 200, 300);
  let p = await ann.now(); await ann.key("w", true); await sleep(1200); let q = await ann.now(); const slow = Math.hypot(q.x - p.x, q.y - p.y) / 1.2; await ann.shot("r3-walks-slowly"); check("he is clearly slower", slow < 3.4, `${slow.toFixed(1)} m/s`); await ann.key("w", false);
  await tap(ann, "b"); for (let i = 0; i < 14 && (await have(ann)).over < 0.5; i++) { await click(ann, ".sg-card", "Medkit"); if ((await have(ann)).over < 0.5) await click(ann, ".sg-card", "Magazine"); if ((await have(ann)).over < 0.5) await click(ann, ".sg-card", "Submachine"); } h = await have(ann);
  await tap(ann, "b"); if (await isOpen(ann, ".sg-shop")) await tap(ann, "b"); await sleep(900); p = await ann.now(); await ann.key("w", true); await sleep(1000); q = await ann.now(); await ann.shot("r4-stuck"); check("far over his limit he can't move", h.over >= 0.5 && Math.hypot(q.x - p.x, q.y - p.y) < 0.2 && /Too heavy to move/.test(await ann.text()), `${h.kg} kg, ${Math.hypot(q.x - p.x, q.y - p.y).toFixed(2)} m`); await ann.key("w", false);
  await tap(ann, "b"); await ann.js("0"); const at = await ann.js("(()=>{const e=[...document.querySelectorAll('.sg-card')].find(x=>x.innerText.includes('Plate')),b=e.getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})()"); await ann.point(...at); await sleep(200); await ann.shot("r5-leave"); await click(ann, ".sg-card:hover .sg-put"); h = await have(ann); check("he can leave something behind", h.armour === null && h.over < 0.5, JSON.stringify(h)); await fine(ann);
}
async function heal() {
  const ann = await page("Test Ann"); await arrive(ann); await sleep(400); await tap(ann, "c"); await click(ann, ".sg-job", "Medic"); await tap(ann, "b"); await click(ann, ".sg-set"); await tap(ann, "b"); let h = await have(ann); check("a medic with the set", h.job === "medic" && h.kits === 3, JSON.stringify(h)); await ann.shot("h1-medic");
  const end = Date.now() + 140000, better = async (ms, shot) => { let low = was, up = 0; for (const t = Date.now(); Date.now() - t < ms; await sleep(90)) { const v = (await have(ann)).hp; if (v > low + 2 && !up) { up = v - low; await ann.shot(shot); } low = Math.min(low, v); } return up; }; let healed = 0, kit = 0, was = 0;
  while (Date.now() < end && (!healed || !kit)) {
    const n = await act(ann, n0(ann)[0], n0(ann)[1]); ann.flag = n.flag; h = await have(ann);
    if (n.alive && n.hp < 90 && (!n.foes.length || n.hp < 60)) {
      await ann.fire(false); await ann.key("w", false); was = (await have(ann)).hp;
      if (!healed) { await ann.key("e", true); healed = await better(1300, "h2-heals-itself"); h = await have(ann); if (healed) { check("the energy goes with it", h.energy < 99, String(h.energy)); } await ann.key("e", false); }
      else { const k = h.kits; if (k) { await tap(ann, "f"); const up = await better(1300, "h3-medkit"); if ((await have(ann)).kits < k) kit = up; } }
    }
    await sleep(60);
  }
  check("E heals", healed > 0, `${healed}`); check("F uses a medkit", kit > 0, `${kit}`); await fine(ann);
}
async function lob() {
  const ann = await page("Test Ann"); await arrive(ann); await sleep(400); const was = await have(ann);
  await tap(ann, "g"); check("no grenade is thrown inside a safe area", (await have(ann)).grenades === was.grenades);
  await ann.key("w", true); for (let i = 0, out = false; i < 200 && !out; i++) { await act(ann, 50, 50, { fight: false }); out = !(await ann.js("__siege.M().isHaven(Math.floor(__siege.pos().x),Math.floor(__siege.pos().y))")); await sleep(50); } await sleep(700); await ann.key("w", false); await sleep(900);
  for (const i of [1, 2]) { await tap(ann, "g"); await ann.shot(`t${i}-thrown`); await sleep(1050); await ann.shot(`t${i}-blast`); await sleep(500); const h = await have(ann); check(`grenade ${i} is thrown and goes off`, h.grenades === was.grenades - i && h.booms >= i, `${h.grenades} left, ${h.booms} blasts, ${h.kg} kg of ${was.kg}`); }
  const last = await have(ann); await tap(ann, "g"); await sleep(1800); check("with none left G does nothing", (await have(ann)).booms === last.booms); await fine(ann);
}
async function blast() {
  const ann = await page("Test Ann"); await arrive(ann); await sleep(400); await tap(ann, "c"); await click(ann, ".sg-job", "Heavy"); await tap(ann, "b"); await click(ann, ".sg-set"); await click(ann, ".sg-set"); await click(ann, ".sg-card", "Medkit"); let h = await have(ann); console.log(JSON.stringify(h)); await ann.shot("b0-pack"); await tap(ann, "b"); await tap(ann, "q"); await ann.shot("b0-launcher");
  const end = Date.now() + Number(opt("--secs", 100)) * 1000; let i = 0, threw = 0, rockets = 0;
  while (Date.now() < end && i < 14) {
    const n = await act(ann, n0(ann)[0], n0(ann)[1]); ann.flag = n.flag; const g = await have(ann); if (n.alive && g.guns[g.hold]?.[0] === 2 && g.guns.some((q) => q[0] === 7 && q[1] + q[2] > 0)) await tap(ann, "q"); const b0 = (await have(ann)).booms, foe = n.foes.map((f) => Math.hypot(f[0] - n.x, f[1] - n.y)).sort((a, b) => a - b)[0];
    if (n.alive && foe < 12) {
      if (foe < 8 && (await have(ann)).grenades && threw <= rockets) { await ann.fire(false); await ann.key("g", true); await sleep(60); await ann.key("g", false); threw++; await sleep(480); await ann.shot(`b1-throw-${i}`); } else rockets++;
      for (let t = 0; t < 34; t++) { const b = (await have(ann)).booms; if (b > b0) { await ann.shot(`b2-boom-${i++}`); break; } await sleep(45); }
    }
    await sleep(40);
  }
  check("rockets and grenades went off in view", (await have(ann)).booms > 4, `${(await have(ann)).booms}, thrown ${threw}`); await numbers(ann); await fine(ann);
}
const off = async (p, x, y) => { const n = await p.now(); return Math.hypot(n.x - x, n.y - y); };
const go = async (p, x, y, ms = 45000) => { // runs there, then the last metre in short steps: a soldier takes a second to stop
  await until(async () => { const n = await act(p, x, y, { fight: false, near: 0.35, sprint: true }); return Math.hypot(n.x - x, n.y - y) < 1.2; }, ms); for (const k of ["w", "S"]) await p.key(k, false); await sleep(900);
  for (let i = 0; i < 14 && (await off(p, x, y)) > 0.35; i++) { const at = await p.js(`__siege.screen(${x},${y})`), [cx, cy] = [W / 2, 91 + (H - 285) / 2], d = Math.hypot(at[0] - cx, at[1] - cy) || 1; await p.over(cx + ((at[0] - cx) / d) * 150, cy + ((at[1] - cy) / d) * 150); await sleep(120); await p.key("w", true); await sleep(110); await p.key("w", false); await sleep(650); }
  return (await off(p, x, y)) < 0.5; };
const face = async (p, x, y) => { const at = await p.js(`__siege.screen(${x},${y})`); await p.over(at[0], at[1]); await sleep(150); };
async function build() {
  const ann = await page("Test Ann"), bo = await page("Test Bo"), cy = await page("Test Cy"); await arrive(ann, bo, cy); await sleep(600); const b0 = await box(ann);
  const team = (p) => p.js("(()=>{const q=__siege;return q.people.get(q.me.num).team})()"); check("Ann and Bo are one team, Cy is not", (await team(ann)) === (await team(bo)) && (await team(ann)) !== (await team(cy)));
  const long = await ann.js(`(()=>{const e=[...document.querySelectorAll('.sg-bar *')].filter(x=>!x.children.length&&/one click buys all you need/.test(x.textContent)&&x.getClientRects().length)[0];if(!e)return 'no line found';const was=e.textContent,bad=[];for(const x of ["South west camp (1-4: another). B: shop, C: class","It doesn't work until it is finished. Stay beside it","It blocks already, but it breaks easily until finished","Damaged. A repair pays when an enemy did it","Your team has all of these it may have","T puts down a rocket turret, hold E to build it","You can't heal until it has filled up a little","You can't move or see who is near. T: put it away","Within 6 m they may notice a shimmer. Attacks show you","E: invisible. The blade is deadly from behind","It uses energy, less when you stand still"]){e.textContent=x;let b=e;while(b&&getComputedStyle(b).overflow==='visible')b=b.parentElement;if(b.scrollWidth>b.clientWidth||b.scrollHeight>b.clientHeight+1)bad.push(x+' '+[b.scrollWidth,b.clientWidth,b.scrollHeight,b.clientHeight])}e.textContent=was;return bad.join('; ')})()`); check("every line fits the status box", long === "", long);
  for (const p of [ann, bo]) { await tap(p, "c"); if (p === ann) { await p.shot("e0-classes"); const cut = await fits(p, ".sg-classes"); check("five classes fit", !cut, cut); } await click(p, ".sg-job", "Engineer"); await tap(p, "b"); await sleep(300); if (p === ann) { await p.shot("e1-shop"); const cut = await fits(p, ".sg-shop"); check("the engineer's shop fits", !cut, cut); } await click(p, ".sg-set"); await tap(p, "b"); }
  const builds = (p) => p.js("[...__siege.me.pack.builds]"), things = (p) => p.js("[...__siege.works().all.values()].map(w=>({key:w.key,x:w.x,y:w.y,ours:w.ours,done:w.done,health:w.health}))"), one = async (p, k) => (await things(p)).find((w) => w.key === k);
  let h = await have(ann); check("an engineer with a free turret and a barricade", h.job === "engineer" && (await builds(ann)).join() === "1,0,1,0", JSON.stringify([h.kg, await builds(ann)]));
  await ann.over(W / 2 + 60, 240); await tap(ann, "t"); await sleep(300); check("not in the camp, and the status box says so", !(await things(ann)).length && /safe area/.test(await ann.js("document.querySelector('.sg-bar').innerText")), await ann.js("document.querySelector('.sg-bar').innerText.slice(0,160)"));
  await Promise.all([go(ann, 44.5, 61.5), go(cy, 64.5, 53.5)]); await face(ann, 46.5, 61.5); await ann.shot("e2-before"); check("T is offered", /T puts down a gun turret/.test(await ann.text()));
  await tap(ann, "t"); await sleep(200); let w = await one(ann, "turret-gun"); check("T puts the turret down", !!w && w.done === 0 && (await builds(ann))[0] === 0, JSON.stringify(w)); const T = w; await sleep(1500); check("it doesn't build itself", (await one(ann, "turret-gun")).done === 0); check("the status box says what to hold", /Hold E to build/.test(await ann.text()));
  await ann.key("e", true); await sleep(1400); await ann.shot("e3-building"); check("the status box counts", /Building: \d+%/.test(await ann.text())); const d0 = (await one(ann, "turret-gun")).done; await sleep(1000); const alone = (await one(ann, "turret-gun")).done - d0; await ann.key("e", false);
  await go(bo, T.x - 1.2, T.y - 1.6); check("Bo comes", (await off(bo, T.x, T.y)) < 2.6); check("Bo sees his team's turret", !!(await one(bo, "turret-gun"))?.ours); await ann.key("e", true); await bo.key("e", true); await sleep(400); const d1 = (await one(ann, "turret-gun")).done; await bo.shot("e4-together"); await sleep(1000); const both = (await one(ann, "turret-gun")).done - d1;
  check("two build faster than one", both > alone * 1.5, `${alone.toFixed(3)} a second alone, ${both.toFixed(3)} together`); check("it is finished", await until(async () => (await one(ann, "turret-gun")).done === 1, 9000)); await ann.key("e", false); await bo.key("e", false); await ann.shot("e5-ready");
  const c0 = await have(cy), fell = until(async () => { const n = await act(cy, 51.5, 61.5, { fight: false }); return n.hp < 90 || !n.alive; }, 40000); check("the turret shoots at an enemy who comes near", await fell, String(c0.hp)); await cy.shot("e6-shot-at"); await ann.shot("e7-fires"); for (const k of ["w", "S"]) await cy.key(k, false);
  await until(async () => !(await act(cy, T.x + 5, T.y, { fight: false })).alive, 20000); for (const k of ["w", "S"]) await cy.key(k, false); check("its kill is its engineer's", await until(async () => /Your turret shot/.test(await ann.text()), 3000)); await until(async () => (await cy.now()).alive, 14000);
  check("Ann puts down a barricade too", await go(ann, 46.5, 59.6).then(async () => { await face(ann, 48.8, 59.6); await tap(ann, "t"); await sleep(300); return !!(await one(ann, "barricade")); }), JSON.stringify(await things(ann))); await ann.key("e", true); check("and builds it", await until(async () => (await one(ann, "barricade"))?.done === 1, 9000)); await ann.key("e", false); await ann.shot("e8-barricade");
  const x0 = (await ann.now()).x; await face(ann, 54, 59.6); await ann.key("w", true); await sleep(1200); await ann.key("w", false); const x1 = (await ann.now()).x; check("nobody walks through it", x1 < 48.2, `${x0.toFixed(2)} to ${x1.toFixed(2)}`); await ann.shot("e9-behind");
  check("Cy stands out of its reach", await go(cy, T.x + 10.8, T.y, 60000), JSON.stringify(await cy.now())); const shoot = async (ok, ms) => { await face(cy, T.x, T.y); await cy.fire(true); const r = await until(ok, ms); await cy.fire(false); return r; };
  await go(ann, T.x - 1.7, T.y); await go(bo, T.x - 1.5, T.y - 1.5); const hp = (await cy.now()).hp; check("and damages it from there", await shoot(async () => (await one(ann, "turret-gun"))?.health < 0.6, 25000), JSON.stringify(await things(ann))); check("unharmed by it", (await cy.now()).hp >= hp); await cy.shot("e10-enemy-turret"); await ann.shot("e11-damaged");
  const m0 = (await have(ann)).money, s0 = (await ann.now()).t; await ann.key("e", true); await sleep(900); await ann.shot("e12-repairing"); check("repairs are counted", /Repairing: \d+%/.test(await ann.text())); check("Ann repairs it", await until(async () => (await one(ann, "turret-gun"))?.health === 1, 14000)); await ann.key("e", false); const paid = (await have(ann)).money - m0; check("and is paid for it", paid > 40, `${paid} in ${((await ann.now()).t - s0).toFixed(0)} s`);
  check("Cy breaks it", await shoot(async () => !(await one(cy, "turret-gun")), 45000)); await cy.shot("e13-wreck"); check("it is gone for everybody", !(await one(ann, "turret-gun")) && !(await one(bo, "turret-gun"))); check("and pays", await until(async () => /Destroyed what they built: \+60/.test(await cy.text()), 3000));
  check("no box of the HUD moved or changed size", (await box(ann)) === b0, await box(ann)); await numbers(ann); for (const p of [ann, bo, cy]) await fine(p);
}
/** Two people of one team build a car in their workshop, one drives and one shoots; an enemy watches, is shot at and run over, and destroys it. */
async function car() {
  const ann = await page("Test Ann"), bo = await page("Test Bo"), cy = await page("Test Cy"); await arrive(ann, bo, cy); await sleep(600); const b0 = await box(ann);
  const bar = (p) => p.js("document.querySelector('.sg-bar').innerText.replace(/\\s+/g,' ')"), ride = (p) => p.js("(()=>{const q=__siege,r=q.me.ride,a=q.carAt();return r?{id:r.id,seat:r.seat,...a,v:r.c.v}:null})()"), cars = (p) => p.js("[...__siege.cars().all.values()].map(k=>({id:k.id,x:k.x,y:k.y,a:k.a,ours:k.ours,done:k.done,paid:k.paid,health:k.health,seats:k.seats,ghost:k.ghost}))");
  const say = async (p, re, what) => { const ok = await until(async () => re.test(await bar(p)), 2500); check(what, ok, (await bar(p)).slice(0, 170)); };
  for (const p of [ann, bo]) { await tap(p, "c"); await click(p, ".sg-job", "Engineer"); await until(async () => (await have(p)).job === "engineer"); }
  const shop = await ann.js("(()=>{const p=__siege.pos();return [[6.5,50.5],[90.5,50.5]].sort((a,b)=>Math.hypot(a[0]-p.x,a[1]-p.y)-Math.hypot(b[0]-p.x,b[1]-p.y))[0]})()"), side = shop[0] < 48 ? 1 : -1; console.log("workshop", shop);
  await Promise.all([go(ann, shop[0] + 2.1 * side, shop[1]), go(bo, shop[0] + 2.1 * side, shop[1] + 1.4)]); await face(ann, ...shop); await say(ann, /V starts an armoured car/, "the workshop says what V does"); await ann.shot("c0-workshop");
  await tap(ann, "v"); check("V starts one", await until(async () => (await cars(ann)).length === 1, 2000), JSON.stringify(await cars(ann))); await say(ann, /V pays 200/, "it is paid in parts"); await ann.shot("c1-started"); const m0 = (await have(ann)).money;
  await ann.key("e", true); await bo.key("e", true); let n = 2, watcher = null, met = false; const t0 = (await ann.now()).t;
  for (let i = 0; i < 90; i++) { const k = (await cars(ann))[0]; if (!k || k.done >= 1) break; if (k.paid < 800 && k.done * 800 > k.paid - 130) { const who = k.paid % 400 ? bo : ann; const was = k.paid; await tap(who, "v"); await until(async () => (await cars(ann))[0]?.paid > was, 1500); } if (i === 1) watcher = go(cy, shop[0], 43.5, 30000); if (k.done > 0.75 && !met) { met = true; await cy.shot("c6-the-enemy"); } if (i % 9 === 0) { await ann.shot(`c${n}-building`); if (i === 18) await bo.shot("c3-bo"); n++; } await sleep(350); }
  const t9 = (await ann.now()).t; await watcher; await cy.shot("c7-the-enemy"); const other = (await cars(cy))[0]; check("an enemy who comes by sees it", !!other && !other.ours && !other.ghost && other.done > 0.1 && other.health > 0, JSON.stringify(other)); await ann.key("e", false); await bo.key("e", false); const made = (await cars(ann))[0]; check("they build it together", made?.done === 1 && made.paid === 800, JSON.stringify(made)); console.log("built in", (t9 - t0).toFixed(1), "s; Ann paid", m0 - (await have(ann)).money, "more"); await ann.shot("c8-ready");
  await say(ann, /V: get in and drive/, "V gets in"); await tap(ann, "v"); await until(async () => !!(await ride(ann)), 2000); await tap(bo, "v"); await until(async () => !!(await ride(bo)), 2000); check("Ann at the wheel, Bo at the gun", (await ride(ann))?.seat === 0 && (await ride(bo))?.seat === 1, JSON.stringify([await ride(ann), await ride(bo)]));
  await say(ann, /You drive the car/, "the driver is told how"); await say(bo, /car's gun/, "the gunner too"); await ann.shot("c9-driver"); await bo.shot("c9-gunner"); check("the HUD stays", (await box(ann)) === b0, await box(ann));
  // what each of them sees, frame by frame
  const watch = (p, f) => p.js(`(()=>{const l=window.__drive=[];let go=window.__on=true;const t=()=>{if(!window.__on)return;const c=(${f})();if(c)l.push([performance.now(),c.x,c.y,c.a]);requestAnimationFrame(t)};t()})()`), seen = async (p, name) => { const l = await p.js("(window.__on=false,window.__drive)"); let far = 0, turn = 0, back = 0; const sp = []; for (let i = 1; i < l.length; i++) { const dt = Math.max(8, l[i][0] - l[i - 1][0]), d = Math.hypot(l[i][1] - l[i - 1][1], l[i][2] - l[i - 1][2]), h = Math.cos(l[i][3]) * (l[i][1] - l[i - 1][1]) + Math.sin(l[i][3]) * (l[i][2] - l[i - 1][2]); far = Math.max(far, d); if (h < -0.05) back++; sp.push(d / dt * 1000); turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(l[i][3] - l[i - 1][3]), Math.cos(l[i][3] - l[i - 1][3])))); } console.log(`${name}: ${l.length} frames, most in one ${far.toFixed(2)} m and ${turn.toFixed(3)} rad, ${back} backwards; speed 95% ${quant(sp, 0.95).toFixed(1)} m/s`); return { far, turn, back, n: l.length }; };
  const WAY = (x, y) => `(()=>{const c=__siege.carAt(),d=Math.atan2(${y}-c.y,${x}-c.x)-c.a;return{turn:Math.atan2(Math.sin(d),Math.cos(d)),far:Math.hypot(${x}-c.x,${y}-c.y)}})()`; // straight on: the places below are in sight of each other
  const drive = async (x, y, o = {}) => { let w, still = 0, last = null; for (const t = Date.now(); Date.now() - t < (o.ms ?? 30000);) { w = await ann.js(WAY(x, y)); const r = await ride(ann); if (!w || !r || w.far < (o.near ?? 2)) break; still = last && Math.hypot(last.x - r.x, last.y - r.y) < 0.03 ? still + 1 : 0; last = r; if (still > 14) { await ann.key("w", false); await ann.key("a", w.turn > 0); await ann.key("d", w.turn <= 0); await ann.key("s", true); await sleep(1100); await ann.key("s", false); still = 0; console.log("backed off at", r.x.toFixed(1), r.y.toFixed(1)); } await ann.key("a", w.turn < -0.12); await ann.key("d", w.turn > 0.12); await ann.key("w", Math.abs(w.turn) < 0.9 || r.v < 2.5); if (o.each) await o.each(); await sleep(50); } for (const k of ["w", "a", "d"]) await ann.key(k, false); return w; };
  const start = await ride(ann), press = await ann.js("(()=>{window.__t0=0;addEventListener('keydown',()=>{if(!window.__t0)window.__t0=performance.now()},{capture:true});const c=__siege.carAt();const w=()=>{const d=__siege.carAt();if(window.__t0&&Math.hypot(d.x-c.x,d.y-c.y)>0.01){window.__t1=performance.now();return}requestAnimationFrame(w)};w()})()"); void press;
  const mid = [side > 0 ? 47 : 50, 66.5], third = go(cy, side > 0 ? 54 : 43, 69, 60000); await watch(ann, "()=>__siege.carAt()"); await watch(bo, "()=>__siege.carAt()"); await ann.key("w", true); await until(() => ann.js("!!window.__t1"), 1500); const lag = await ann.js("window.__t1-window.__t0"); check("the driver feels no delay", lag < 90, `${Math.round(lag)} ms from the key to the first move`);
  for (const [x, y] of side > 0 ? [[6.5, 36.5], [14, 31.8], [24, 31], [29.5, 32], [29.5, 42], [29.5, 58], [35, 67]] : [[90.5, 36.5], [83, 30], [74, 30], [71, 31], [71, 41], [70.6, 58], [62, 67]]) await drive(x, y, { near: 3.5, ms: 9000 }); let shots = 0; const w1 = await drive(...mid, { near: 3, ms: 45000, each: async () => { if (++shots % 40 === 20 && shots < 200) await ann.shot(`d${Math.floor(shots / 40)}-drive`); } }); const r1 = await ride(ann); check("out of the base and to the middle", !!w1 && w1.far < 3.5 && Math.hypot(r1.x - start.x, r1.y - start.y) > 15, JSON.stringify([w1, r1]));
  const a1 = await seen(ann, "Ann's own car"), b1 = await seen(bo, "the car she drives, for Bo"); check("no jumps for the driver or the gunner", a1.far < 0.75 && a1.turn < 0.25 && b1.far < 0.75 && b1.turn < 0.25, ""); await third; await ann.shot("d8-middle"); await cy.shot("d9-enemy-sees-it"); check("Cy sees it", (await cars(cy)).some((k) => !k.ours && !k.ghost && k.seats[0]), JSON.stringify(await cars(cy)));
  // round and round: what the enemy sees
  await watch(cy, "()=>{const q=__siege,k=[...q.cars().all.values()][0];return k&&!k.ghost?q.cars().at(k,q.others().clock+q.part()):null}"); const in_ = side > 0 ? "d" : "a"; await ann.key("w", true); await ann.key(in_, true); await sleep(5000); await cy.shot("d10-turning"); await sleep(1500); await ann.key(in_, false); await ann.key("w", false); const c1 = await seen(cy, "the same car for Cy"); check("and smoothly for the others", c1.n > 50 && c1.far > 0.08 && c1.far < 0.75 && c1.turn < 0.25, "");
  // the gun
  const near = async () => { const k = (await cars(cy))[0] ?? (await cars(ann))[0], me = await cy.now(); return Math.hypot(k.x - me.x, k.y - me.y); }; await drive(...mid, { near: 4, ms: 9000 }); await sleep(900); if ((await near()) > 9) { const k = (await cars(ann))[0]; await go(cy, k.x + 7, k.y, 15000); }
  const hp0 = (await cy.now()).hp, aim = async () => { const f = (await bo.now()).foes[0]; if (f) await bo.over(f[2], f[3]); }; await aim(); await bo.fire(true); let hurt = false; for (let i = 0; i < 40 && !hurt; i++) { await aim(); const q = await cy.now(); hurt = q.hp < hp0 || !q.alive; if (i === 4) { await bo.shot("e0-gun"); await cy.shot("e1-shot-at"); } await sleep(100); } await bo.fire(false); check("the gun hits an enemy", hurt, `${hp0} to ${(await cy.now()).hp}, ${await near()} m`);
  // the other seat, out and in
  await tap(bo, "v"); check("Bo gets out", await until(async () => !(await ride(bo)), 2000)); await sleep(300); await ann.shot("e2-bo-out"); await say(ann, /Q: to the gun/, "the other seat is free"); await ann.key("s", true); await sleep(700); await ann.key("s", false); await tap(ann, "q"); check("Q changes the seat", await until(async () => (await ride(ann))?.seat === 1, 2000)); await ann.shot("e3-ann-gun"); await tap(ann, "q"); await until(async () => (await ride(ann))?.seat === 0, 2000);
  // an enemy shoots at it, its builder repairs it, a launcher ends it
  await until(async () => (await cy.now()).alive, 15000); await sleep(400); const at = async (p, i = 0) => (await cars(p))[i]; let k = await at(ann); await go(cy, k.x + 8, k.y, 40000); await face(cy, k.x, k.y); await cy.fire(true); await sleep(3500); await cy.shot("e4-shoots-at-it"); await cy.fire(false); await sleep(300); k = await at(ann); check("a rifle dents it a little", k && k.health < 1 && k.health > 0.7, JSON.stringify(k)); await ann.shot("e5-dented");
  await bo.key("e", true); await go(bo, k.x, k.y + 1.9, 15000); await bo.key("e", true); const h0 = k.health; await sleep(1200); await bo.shot("e6-repairs"); check("Bo repairs it", (await at(ann)).health > h0, `${h0} to ${(await at(ann)).health}`); await bo.key("e", false);
  await cy.js("__siege.me.num"); await tap(ann, "v"); await until(async () => !(await ride(ann)), 2000); check("anybody gets into an empty one, and it changes sides", await (async () => { const e = await at(cy); await go(cy, e.x - 0.2, e.y - 2, 30000); await say(cy, /V: get in/, "the enemy is offered an empty car"); await tap(cy, "v"); return until(async () => !!(await ride(cy)) && !(await at(ann)).ours, 2500); })(), JSON.stringify(await cars(ann))); await cy.shot("e7-stolen"); await ann.shot("e8-stolen-for-ann");
  const gone = async () => !(await cars(ann)).length && !(await cars(cy)).length; for (const p of [ann, bo]) { const e = await at(p); if (e) { await face(p, e.x, e.y); await p.fire(true); } } const t2 = Date.now(); while (Date.now() - t2 < 100000 && !(await gone())) { for (const p of [ann, bo]) { if (!(await p.now()).alive) continue; const e = await at(p); if (e) await face(p, e.x, e.y); } await sleep(300); } await sleep(150); await ann.shot("e9-wreck"); for (const p of [ann, bo]) await p.fire(false); check("it can be destroyed, and who sat in it dies", (await gone()) && !(await cy.now()).alive, JSON.stringify(await cars(ann))); check("and it pays", await until(async () => /Destroyed a car/.test((await ann.text()) + (await bo.text())), 3000)); await sleep(1500); await ann.shot("e10-after");
  check("no box of the HUD moved or changed size", (await box(ann)) === b0, await box(ann)); for (const p of [ann, bo, cy]) { await numbers(p); await fine(p); }
}
/** Reads every message the enemy's page got: nothing in one may have this soldier's number or place, but news of a kill. With `her`, rows from
 *  steps in which the server had her in sight (her own messages say so: her energy ran out) are counted in `open`, not in `bad`. */
const veils = (p) => p.js("(()=>{const l=[];for(const d of __said){if(d==='?')continue;const find=(o)=>{if(!o||typeof o!=='object')return;if(Array.isArray(o.me)&&o.u){l.push([o.s,o.me.at(-3),o.me[11]]);return}for(const v of Object.values(o))find(v)};find(JSON.parse(d))}return l})()");
const leaks = async (p, n, her = null) => { const l = await told(p, n); if (!her) return l; const v = await veils(her), at = (s) => [v.filter((q) => q[0] <= s).at(-1), v.find((q) => q[0] >= s)].filter(Boolean);
  const shown = (r) => at(r.s).some((q) => q[1] < 15); return { ...l, open: l.bad.filter(shown).length, unseen: v.filter((q) => q[1] === 15).length, bad: l.bad.filter((r) => !shown(r)) }; };
const told = (p, n) => p.js(`(()=>{const bad=[];let h=0;for(const d of __said){if(d==='?'){bad.push({s:0,r:'not text'});continue}const find=(o)=>{if(!o||typeof o!=='object')return;if(Array.isArray(o.me)&&o.u){for(const r of o.e||[])if(r[0]===${n})bad.push({s:o.s,r:'e '+r});for(const e of o.f||[])if(e[0]!=='kill'&&e[3]===${n})bad.push({s:o.s,r:'f '+e});h+=(o.h||[]).length;for(const r of o.h||[])if(r.length!==4||r[1]%50||r[2]%50)bad.push({s:0,r:'h '+r});return}for(const v of Object.values(o))find(v)};find(JSON.parse(d))}return {n:__said.length,bad,h}})()`);
async function hide() {
  const ann = await page("Test Ann"), bo = await page("Test Bo"), cy = await page("Test Cy"); await arrive(ann, bo, cy); await sleep(600); const b0 = await box(ann), Y = 31.5, N = (await ann.now()).n;
  const bar = (p) => p.js("document.querySelector('.sg-bar').innerText"), sees = (p, n) => p.js(`(()=>{const m=__siege.others().men.get(${n});return m?(m.ghost?'ghost':m.mate?'mate':'seen'):''})()`), hidden = (p) => p.js("__siege.me.s.veil===15"), veil = (p) => p.js("[__siege.me.s.veil,Math.round(__siege.me.s.energy),__siege.me.s.tired,__siege.wishes.cloak,__siege.me.s.shown].join()"), put = (x, y) => [W / 2 + x, 91 + (H - 285) / 2 + y];
  const right = async (p) => { for (const type of ["mousePressed", "mouseReleased"]) await p.button(type); await sleep(150); };
  await tap(ann, "c"); await ann.shot("i0-classes"); let cut = await fits(ann, ".sg-classes"); check("five classes fit", !cut, cut); await click(ann, ".sg-job", "Infiltrator"); await tap(ann, "b"); await sleep(300); await ann.shot("i1-shop"); cut = await fits(ann, ".sg-shop"); check("the infiltrator's shop fits", !cut, cut);
  await click(ann, ".sg-set"); await click(ann, ".sg-set"); await tap(ann, "b"); let h = await have(ann); check("two clicks: grenades, medkit and the plasma sniper, within his limit", h.guns.map((g) => g[0]).join() === "11,12,8" && h.bought.includes("energy-core") && h.over === 0 && h.grenades === 2 && h.kits === 1, JSON.stringify(h));
  await tap(cy, "c"); await click(cy, ".sg-job", "Engineer"); await tap(cy, "b"); await sleep(300); await click(cy, ".sg-card", "Sensor"); await cy.shot("i2-engineers-shop"); cut = await fits(cy, ".sg-shop"); check("the engineer's shop fits with the sensor", !cut, cut); await tap(cy, "b"); check("he has a sensor", (await cy.js("__siege.me.pack.builds.join()")) === "1,0,0,1", await cy.js("__siege.me.pack.builds.join()"));
  await Promise.all([go(ann, 55, Y), go(cy, 47, Y), go(bo, 62, 29)]); await face(cy, 55, Y); await face(ann, 47, Y); await sleep(400); check("Cy sees Ann", (await sees(cy, N)) === "seen"); await cy.shot("i3-in-sight");
  const fresh = async () => { if ((await hidden(ann)) && (await ann.js("__siege.me.s.energy")) > 30) return; if (await ann.js("__siege.wishes.cloak")) await tap(ann, "e"); await until(async () => (await ann.js("__siege.me.s.energy")) > 99, 15000); await tap(ann, "e"); await until(() => hidden(ann), 3000); }; // on a slow machine she runs dry on the way
  // invisible
  await until(async () => (await ann.js("__siege.me.s.energy")) > 99, 15000); await tap(ann, "e"); await until(() => hidden(ann), 3000); check("E makes her invisible, and the status box says so", (await hidden(ann)) && /Invisible/.test(await bar(ann)), (await bar(ann)).slice(0, 90)); await ann.shot("i4-ann-invisible"); await bo.shot("i5-her-teammate-sees-her"); check("her teammate sees her", (await sees(bo, N)) === "mate"); await sleep(400);
  for (const p of [ann, cy]) await p.js("window.__said=[]"); const near = await go(ann, 51, Y, 12000); await fresh(); await sleep(900); await ann.shot("i6-ann-near"); await cy.shot("i7-shimmer"); await sleep(250); await cy.shot("i7-shimmer-moves"); check("she came near", near, JSON.stringify(await ann.now())); let l = await leaks(cy, N, ann); check("no message told Cy of her while she was invisible", l.unseen > 20 && !l.bad.length, JSON.stringify(l)); await fresh(); await sleep(300); check("but of a shimmer, close by", l.h > 0 && (await hidden(ann)), `${l.h} ${await veil(ann)}`); check("his page has her where he saw her last, or not at all", (await sees(cy, N)) !== "seen");
  // from behind
  await go(ann, 50, 29, 6000); await go(ann, 45.2, 29.5, 8000); await until(async () => (await ann.js("__siege.me.s.w.n")) === 12 || (await tap(ann, "q"), false), 6000); check("Q brings the blade", (await ann.js("__siege.me.s.w.n")) === 12); await ann.shot("i8-blade"); await cy.js("window.__said=[]");
  if (await ann.js("__siege.wishes.cloak")) await tap(ann, "e"); await until(async () => (await ann.js("__siege.me.s.energy")) > 99, 15000); await tap(ann, "e"); // fresh, or she runs dry on the way
  await until(() => hidden(ann), 4000); await sleep(300); for (const p of [ann, cy]) await p.js("window.__said=[]"); const c = await cy.now(); await go(ann, c.x - 1.1, c.y, 6000); l = await leaks(cy, N, ann); check("still no word of her behind him", l.unseen > 10 && !l.bad.length && l.h === 0, JSON.stringify(l)); const hp0 = (await cy.now()).hp; await face(ann, c.x, c.y); const low = until(async () => { const n = await cy.now(); return !n.alive || n.hp < 35; }, 4000); await ann.fire(true); await sleep(250); await ann.shot("i9-stab"); await cy.shot("i10-stabbed"); await sleep(900); await ann.fire(false); const c1 = await low;
  check("the blade hurts far more from behind: two blows at most", hp0 === 100 && c1, String(hp0)); check("the attack shows her", (await cy.js(`window.__said.some(d=>d.includes('"e":[[${N},')||d.includes('"stab"'))`))); await until(async () => /stabbed you/.test(await cy.text()), 3000).then((ok) => check("the log says who stabbed him", ok));
  // the sensor
  await until(async () => (await cy.now()).alive, 20000); await sleep(500); if (await ann.js("__siege.wishes.cloak")) await tap(ann, "e"); await go(ann, 66, Y); await go(cy, 47, Y); await face(cy, 49, Y); const wants = () => cy.js("__siege.next()"); for (let i = 0; i < 4 && (await wants()) !== "sensor"; i++) await tap(cy, "x"); check("X chooses the sensor", (await wants()) === "sensor"); await tap(cy, "t"); await cy.key("e", true); await sleep(2500); await cy.shot("i11-builds-a-sensor");
  check("it is built in 5 s", await until(() => cy.js("[...__siege.works().all.values()].some(w=>w.key==='sensor'&&w.done===1)"), 6000), await cy.js("JSON.stringify([...__siege.works().all.values()])")); await cy.key("e", false); await until(async () => (await ann.js("__siege.me.s.energy")) > 95, 12000); await tap(ann, "e"); await sleep(900); check("outside its reach he doesn't see her", (await sees(cy, N)) !== "seen" && (await hidden(ann)));
  await go(ann, 54.5, Y, 9000); await fresh(); await sleep(300); check("the sensor finds her", (await hidden(ann)) && (await sees(cy, N)) === "seen", `${await veil(ann)} ${await sees(cy, N)} ${JSON.stringify(await ann.now())}`); await cy.shot("i12-found"); await tap(ann, "e");
  // the scope
  await go(ann, 20.5, 27.5); await go(cy, 47, Y); await until(async () => (await ann.js("__siege.me.s.w.n")) === 11 || (await tap(ann, "q"), false), 6000); await sleep(600); check("from here she can't see him", (await sees(ann, (await cy.now()).n)) !== "seen"); const a0 = await ann.now(), C = (await cy.now()).n; await ann.over(...put(170, 30)); await sleep(200); await tap(ann, "t"); await sleep(1300);
  check("T looks through the scope", (await ann.js("__siege.me.s.scope")) === 15 && /Looking through your scope/.test(await bar(ann)), JSON.stringify(await ann.js("[__siege.lens.x,__siege.lens.y]"))); await ann.shot("i13-scope");
  check("there she sees him", await until(async () => (await sees(ann, C)) === "seen", 3000), JSON.stringify(await ann.js("[__siege.cam.x,__siege.cam.y]"))); await ann.key("w", true); await sleep(600); await ann.key("w", false); const a1 = await ann.now(); check("and can't walk", Math.hypot(a1.x - a0.x, a1.y - a0.y) < 0.1);
  const aimAt = async () => { const at = await ann.js(`(()=>{const m=__siege.others().men.get(${C});return m?__siege.screen(m.x,m.y):null})()`); if (at) await ann.over(ann.x + (at[0] - ann.x) * 0.24, ann.y + (at[1] - ann.y) * 0.24); return at ? Math.hypot(at[0] - ann.x, at[1] - ann.y) : 999; };
  let off1 = 99; for (let i = 0; i < 24 && (off1 > 6 || i < 6); i++) { off1 = await aimAt(); await sleep(160); } check("the cursor can be put on him and stays there", off1 < 9, `${off1.toFixed(1)} px`); await ann.shot("i14-aimed"); const hp1 = (await cy.now()).hp, m0 = Date.now(); await ann.fire(true); await sleep(900); await ann.shot("i15-plasma"); await cy.shot("i16-plasma-comes"); await ann.fire(false);
  check("the plasma hits him from 27 m", await until(async () => { const n = await cy.now(); return !n.alive || n.hp < hp1 - 40; }, 4000), `${hp1} to ${(await cy.now()).hp}, ${Date.now() - m0} ms`); await right(ann); await sleep(1300); check("the right button puts it away", (await ann.js("[__siege.me.s.scope,__siege.lens.x,__siege.lens.y].join()")) === "0,0,0", await ann.js("[__siege.me.s.scope,__siege.lens.x,__siege.lens.y].join()"));
  check("no box of the HUD moved or changed size", (await box(ann)) === b0, await box(ann)); for (const p of [ann, cy]) await numbers(p); for (const p of [ann, bo, cy]) await fine(p);
}
async function plasma() {
  const ann = await page("Test Ann"), cy = await page("Test Cy"); await arrive(ann, cy); await sleep(600); const b0 = await box(ann), Y = 31.5, gun = () => ann.js("JSON.stringify(__siege.me.pack.guns[__siege.me.pack.hold])"), bar = () => ann.js("document.querySelector('.sg-bar').innerText"), C = (await cy.now()).n;
  await tap(ann, "b"); await click(ann, ".sg-set", "Ready to go"); await sleep(300); await ann.shot("p0-two-sets"); let cut = await fits(ann, ".sg-shop"); check("the shop fits with two sets", !cut, cut); const was = await have(ann); await click(ann, ".sg-set", "Never runs dry"); await sleep(300); let h = await have(ann);
  check("one click: the plasma rifle with its core, within his limit", h.guns[0].join() === "13,18,-1" && h.bought.includes("energy-core") && h.over === 0, `${was.money} to ${Math.round(h.money)}, ${JSON.stringify(h)}`); await ann.shot("p1-bought"); await tap(ann, "b");
  await tap(cy, "c"); await click(cy, ".sg-job", "Engineer"); await Promise.all([go(ann, 60.3, Y), go(cy, 47.5, Y)]); await face(cy, 49, Y); await tap(cy, "t"); await cy.key("e", true); const works = (p) => p.js("JSON.stringify([...__siege.works().all.values()].map(w=>[w.key,w.done,w.health,w.x,w.y]))");
  check("the enemy has a turret", await until(async () => JSON.parse(await works(cy)).some((w) => w[1] === 1), 12000), await works(cy)); await cy.key("e", false); await sleep(300); const t = JSON.parse(await works(ann))[0];
  await face(ann, t[3], t[4]); await ann.fire(true); await sleep(500); await ann.shot("p2-drops-in-the-air"); await cy.shot("p3-they-come"); const broke = await until(async () => !JSON.parse(await works(ann)).length, 9000); await ann.fire(false); await ann.shot("p4-turret-gone"); check("it breaks the turret", broke, await works(ann));
  // recharge
  await until(async () => (await ann.js("__siege.me.s.reload")) === 0, 4000); await ann.fire(true); await until(async () => JSON.parse(await gun())[1] < 16, 4000); await ann.fire(false);
  await ann.key("r", true); await sleep(80); await ann.key("r", false); await sleep(300); check("it recharges, and the box says so", /Recharging/.test(await bar())); await tap(ann, "q"); await sleep(300); await tap(ann, "q"); await sleep(300);
  check("another gun in hand cuts it short", (await ann.js("__siege.me.s.reload")) === 0 && JSON.parse(await gun())[1] < 18, await gun()); await tap(ann, "r"); await sleep(700); await ann.shot("p5-recharging"); check("then it fills up, for nothing", await until(async () => JSON.parse(await gun())[1] === 18, 5000), await gun());
  // a man
  await go(cy, 50.5, Y); await go(ann, 58.5, Y); const hp = (await cy.now()).hp, aim = async () => { const at = await ann.js(`(()=>{const m=__siege.others().men.get(${C});return m?__siege.screen(m.x,m.y):null})()`); if (at) await ann.over(...at); }; await aim(); await sleep(200); await aim(); const hurt = until(async () => { const n = await cy.now(); return !n.alive || n.hp < hp - 40; }, 6000); await ann.fire(true); await sleep(900); await ann.shot("p6-at-a-man"); await cy.shot("p7-he-is-hit"); check("it hurts a man", await hurt, `${hp} to ${(await cy.now()).hp}`);
  // a wall: the one of Keystone, south of the field
  await ann.fire(false); await tap(ann, "r"); await sleep(2700); const wall = await ann.js(`(()=>{const m=__siege.M(),p=__siege.pos();for(let r=3;r<11;r++)for(let a=0;a<64;a++){const x=p.x+Math.cos(a/10.2)*r,y=p.y+Math.sin(a/10.2)*r;if(m.at(Math.floor(x),Math.floor(y))===1&&y<p.y&&m.at(Math.floor(x),Math.floor(y)+1)===0)return [x,y]}return null})()`);
  if (wall) { await face(ann, ...wall); await ann.fire(true); await sleep(1300); await ann.shot("p8-wall"); await ann.fire(false); await sleep(500); await ann.shot("p9-burns"); } else console.log("no wall near");
  await ann.fire(true); await until(async () => JSON.parse(await gun())[1] === 0, 9000); await ann.fire(false); await sleep(150); await ann.fire(true); await sleep(100); await ann.fire(false); check("empty, it recharges by itself", await until(async () => JSON.parse(await gun())[1] === 18, 5000), await gun());
  // the carbine
  await tap(cy, "1"); if (await cy.js("__siege.me.alive")) { await cy.js("0"); } await go(cy, 84, 22); await tap(cy, "c"); if (await isOpen(cy, ".sg-classes")) { await click(cy, ".sg-job", "Medic"); await tap(cy, "b"); await click(cy, ".sg-card", "Plasma carbine"); h = await have(cy); check("a medic has the carbine and the core", h.guns.some((g) => g[0] === 14) && h.bought.includes("energy-core"), JSON.stringify(h)); await cy.shot("p10-medic"); await tap(cy, "b"); await go(cy, 70, 28); await face(cy, 74, 28); await tap(cy, "q"); await sleep(600); await cy.fire(true); await sleep(900); await cy.shot("p11-carbine"); await cy.fire(false); } else check("Cy reached the safe area", false);
  check("no box of the HUD moved or changed size", (await box(ann)) === b0, await box(ann)); for (const p of [ann, cy]) { await numbers(p); await fine(p); }
}
async function bounty() {
  const ann = await page("Test Ann"), cy = await page("Test Cy"); await arrive(ann, cy); await sleep(600); const b0 = await box(ann), C = (await cy.now()).n; await ann.shot("b0-start");
  check("the amount is in the tables", /Bounty/.test(await ann.text()) && /400/.test(await ann.text()));
  await Promise.all([go(ann, 58.5, 31.5), go(cy, 50.5, 31.5)]); await ann.fire(false); const at = await ann.js(`(()=>{const m=__siege.others().men.get(${C});return m?__siege.screen(m.x,m.y):null})()`); check("she sees him", !!at); if (at) await ann.over(...at);
  check("under the cursor: what he is worth", await until(async () => /Test Cy: bounty 400/.test(await ann.text()), 3000)); await ann.shot("b1-at-him"); await ann.fire(true);
  check("the killing blow gets all of it", await until(async () => /shot Test Cy: \+100, bounty \+400/.test(await ann.text()), 12000)); await ann.fire(false); await sleep(200); await ann.shot("b2-paid"); await cy.shot("b3-lost");
  check("his is gone, hers went up", await until(() => ann.js(`(()=>{const p=__siege.people;return p.get(${C}).price===0&&p.get(__siege.me.num).price===800})()`), 3000), await ann.js("JSON.stringify([...__siege.people.values()])")); check("she is told so", /You: 6 kills, bounty 800/.test(await ann.text()));
  check("no box of the HUD moved or changed size", (await box(ann)) === b0, await box(ann)); for (const p of [ann, cy]) await fine(p);
}
async function full() {
  const ps = []; for (let i = 0; i < 12; i++) ps.push(await page(i ? `Test ${["", "Bo", "Cy", "Di", "Ed", "Flo", "Gus", "Hal", "Ida", "Jon", "Kim", "Lee"][i]}` : "Test Ann"));
  await arrive(...ps); const end = Date.now() + Number(opt("--secs", 60)) * 1000; let k = 0;
  while (Date.now() < end) { await Promise.all(ps.map(async (p) => { p.flag = (await act(p, ...n0(p), { sprint: true })).flag; })); if (++k % 30 === 0) await ps[0].shot(`f-${String(k / 30).padStart(2, "0")}`); await sleep(40); }
  console.log("people", await ps[0].js("[...__siege.people.values()].map(p=>p.name+':'+p.team).join(' ')")); for (const p of ps.slice(0, 3)) await numbers(p); for (const p of ps) await fine(p);
}
/** One thought of somebody in a Bug Hunt: shoots at the creature nearest to him, or at a mouth or the core; else goes where the stage wants him. */
async function hunter(p) {
  const n = await p.js(`(()=>{const q=__siege,h=q.hunt(),p=q.pos(),s=h.stage,at=(o)=>[o.x,o.y,...q.screen(o.x,o.y),Math.hypot(o.x-p.x,o.y-p.y),q.fog().sees(o.x,o.y)];return {x:p.x,y:p.y,t:q.time(),alive:q.me.alive,hp:q.me.health,spare:q.me.s.spare,kits:q.me.pack.kits,money:Math.floor(q.me.pack.money),guns:q.me.pack.guns.map(g=>[...g]),grenades:q.me.pack.grenades,haven:q.M().isHaven(Math.floor(p.x),Math.floor(p.y)),crate:[...h.places.all.values()].filter(a=>a.kind==='crate').map(a=>[a.x,a.y]).sort((a,b)=>Math.hypot(a[0]-p.x,a[1]-p.y)-Math.hypot(b[0]-p.x,b[1]-p.y))[0],atcrate:h.places.crate(p.x,p.y),pistol:/^R[\\s\\d/]*Pistol/.test(document.querySelector('.cmdbar')?.innerText??''),kind:s?.kind,bugs:h.beasts.dots().map(at),targets:h.places.foes(s).filter(f=>{const c=[...h.places.all.values()].find(a=>a.x===f.x&&a.y===f.y);return c.open}).map(at),gen:h.places.generator.health,line:document.querySelector('.hud-msg')?.innerText}})()`);
  if (!n.alive || n.kind === undefined) { for (const k of ["w", "a", "d", "s", "S"]) await p.key(k, false); await p.fire(false); return n; }
  const gone = has("--lose") && n.kind > 1, near = (l, m) => l.filter((b) => b[4] < m && b[5]).sort((a, b) => a[4] - b[4])[0], bug = near(n.bugs, 11), foe = bug ?? (n.kind === 1 ? near(n.targets, 9) : null), flip = Math.floor(n.t * 1.2) % 2 === 0;
  if (n.hp < 50 && n.kits && n.t - (p.cured ?? -9) > 5) { p.cured = n.t; await tap(p, "f"); }
  if (foe && !gone && !has("--swarm")) { await p.key("S", false); await p.over(foe[2], foe[3]); await p.fire(true); const back = bug && foe[4] < 4; await p.key("w", !bug && foe[4] > 6); await p.key("s", !!back); await p.key("d", !!bug && flip); await p.key("a", !!bug && !flip); return n; }
  for (const k of ["a", "d", "s"]) await p.key(k, false); await p.fire(false); if (n.atcrate && (n.pistol || n.spare < 60)) { await tap(p, "b"); if (n.pistol) await tap(p, "q"); }
  if (!has("--lose") && n.haven && (n.pistol || (n.kind === 4 && p.stocked !== 1)) && n.t - (p.shopped ?? -99) > 8) { // the camp fills up his ammo by itself; then what else the money buys, and the rifle in hand again
    p.shopped = n.t; if (n.kind === 4) p.stocked = 1; await p.key("w", false); await p.key("S", false); await tap(p, "b"); await click(p, ".sg-set"); await tap(p, "b"); if (n.pistol) await tap(p, "q"); console.log(`${n.t.toFixed(0)} s: shops with ${n.spare} bullets and ${n.money} money, left with ${await p.js("__siege.me.s.spare+' and '+Math.floor(__siege.me.pack.money)")}`); return n;
  }
  const mouth = [...n.targets].sort((a, b) => a[4] - b[4])[0], to = gone || (n.money >= 20 && (n.kind === 4 ? p.stocked !== 1 : n.kind !== 1 && n.spare < 30)) ? [50, 91.5] : n.kind === 1 ? (n.spare < 30 && n.money >= 20 && n.crate ? (Math.hypot(n.crate[0] - n.x, n.crate[1] - n.y) < Math.hypot(50 - n.x, 91.5 - n.y) ? n.crate : [50, 91.5]) : mouth) : n.kind === 0 ? [44, 76] : [46.5, 79.5], w = to && await p.js(`(()=>{const x=${to[0]},y=${to[1]};for(const [a,b] of [[0,0],[3,0],[-3,0],[0,3],[0,-3]]){const w=__way(x+a,y+b);if(w)return w}return null})()`); // what stands there is in its own way: then beside it
  if (!w || w.far < 0.6) { await p.key("w", false); await p.key("S", false); return n; }
  const cx = W / 2, cy = 91 + (H - 285) / 2, d = Math.hypot(w.at[0] - cx, w.at[1] - cy) || 1; await p.over(cx + ((w.at[0] - cx) / d) * 190, cy + ((w.at[1] - cy) / d) * 190); await p.key("w", true); await p.key("S", w.far > 8); return n;
}
const ending = (p) => p.js("document.querySelector('.overlay:not(.hidden)')?.innerText ?? ''");
async function bugHunt() {
  const ps = [await page("Test Ann")]; const told = await until(() => ps[0].js("/Everybody is on one side/.test(document.querySelector('.overlay:not(.hidden)')?.innerText??'')"), 60000); await ps[0].shot("h0-loading"); check("the loading card tells how to play this map", told); if (has("--two")) ps.push(await page("Test Bo")); await arrive(...ps); await sleep(500); const ann = ps[0], b0 = await box(ann); await ann.shot("h1-start");
  if (!Number(opt("--stage", 0))) for (const p of ps) { await tap(p, "b"); check(`${p.name} buys the set of the shop`, await click(p, ".sg-set")); await tap(p, "b"); } if (has("--why")) for (const p of ps) await why(p);
  const pics = Object.fromEntries(Object.entries({ climb: "q.state===1", warns: "q.state===2", leaps: "q.state===3", gnaws: "q.state===5", many: "false" }).map(([k, v]) => [k, v])), took = new Set(), lines = new Set(), t0 = Date.now(), most = Number(opt("--secs", 700)) * 1000; const cuts = new Set(); let was = -1, k = 0, low = 1, deaths = 0, alive = true, end = "", swarm = 0, broke = 0;
  if (has("--swarm")) await ann.js("__siege.perf.ms.length=__siege.perf.gap.length=0");
  let last = null; // as it was before the result
  while (Date.now() - t0 < most && !end) {
    const ns = await Promise.race([Promise.all(ps.map(hunter)), sleep(25000).then(() => { throw new Error("the browser no longer answers"); })]), n = ns[0]; if (n.kind !== undefined) last = n; lines.add((n.line ?? "").replace(/\d+/g, "N")); low = Math.min(low, n.gen ?? 1); if (alive && !n.alive) { deaths++; await sleep(200); await ann.shot(`h-dead-${deaths}`); } alive = n.alive;
    if (n.gen === 0 && !broke) { broke = Date.now(); const at = async () => [(await ending(ann)).trim(), await ann.js("JSON.stringify([__siege.pos(),__siege.me.pack.money])")], q0 = await at(); for (const p of ps) { await p.key("w", true); await p.fire(true); } await sleep(600); const q1 = await at(); await ann.shot("h4-broken"); check("the generator is seen breaking before the result covers it, and nothing is earned then", !q0[0] && !q1[0] && JSON.parse(q0[1])[1] === JSON.parse(q1[1])[1], q0 + " " + q1); check("then the result comes", await until(async () => !!(await ending(ann)).trim(), 4000), `${Date.now() - broke} ms`); }
    if (n.kind !== was) { was = n.kind; console.log(`${n.t.toFixed(0)} s: ${n.line}`); await sleep(250); await ann.shot(`h2-stage-${was}`); }
    const seen = await ann.js(`(()=>{const c=__siege.pos(),b=[...__siege.hunt().beasts.others.men.values()].filter(m=>!m.ghost&&Math.hypot(m.x-c.x,m.y-c.y)<9);return [b.map(m=>m.n).length,...[1,2,3,5].map(s=>b.some(m=>__siege.hunt().dig.pack.state(String(m.n))===({1:'climb_out',2:'crouch',3:'hop_bite',5:'gnaw'})[s]))]})()`); swarm = Math.max(swarm, has("--swarm") ? await ann.js("(()=>{const q=__siege;let n=0;for(const m of q.hunt().beasts.others.men.values()){const [x,y]=q.screen(m.x,m.y);if(!m.ghost&&x>0&&x<innerWidth&&y>91&&y<innerHeight-194)n++}return n})()") : seen[0]);
    for (const [i, name] of ["climb", "warns", "leaps", "gnaws"].entries()) if (seen[i + 1] && !took.has(name)) { took.add(name); await ann.shot(`h3-${name}`); } if (seen[0] >= 4 && !took.has("many")) { took.add("many"); await ann.shot("h3-many"); }
    for (const t of await ann.js(`[...document.querySelectorAll('.hud-msg,.hud-msg *,.cmdbar *')].filter(x=>!x.children.length&&x.textContent.trim()&&x.scrollWidth>x.clientWidth+1&&getComputedStyle(x).textOverflow==='ellipsis').map(x=>x.textContent)`)) cuts.add(t);
    if (++k % 90 === 0) await ann.shot(`h4-play-${String(k / 90).padStart(2, "0")}`); end = (await ending(ann)).replace(/\s+/g, " ").trim(); await sleep(50);
  }
  for (const p of ps) { for (const q of [...p.down]) await p.key(q, false); await p.fire(false); } if (has("--swarm")) { await numbers(ann); console.log(`at most ${swarm} creatures on the screen`); } await sleep(500); await ann.shot("h5-end");
  console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s, ${deaths} deaths, generator at its lowest ${Math.round(low * 100)}%, at most ${swarm} creatures ${has("--swarm") ? "on the screen" : "near him"}, pictures of ${[...took]}; the bar said: ${[...lines].join(" / ")}`);
  if (last) console.log(`END ${last.t.toFixed(0)} s, stage "${last.line}": generator ${Math.round(last.gen * 100)}%, ${Math.round(last.hp)} health, guns [kind, loaded, spare] ${JSON.stringify(last.guns)}, ${last.grenades} grenades, ${last.kits} medkits, ${last.money} money`);
  check("every line fits its place", !cuts.size, [...cuts].join(" / "));
  if (!has("--swarm")) check(has("--lose") ? "the generator breaks and the match is lost" : "the match is won", has("--lose") ? /lost|lose|generator/i.test(end) && !/won/i.test(end) : /won|win|quiet/i.test(end), end.slice(0, 220));
  check("no box of the HUD moved or changed size", (await box(ann)) === b0, `${b0} -> ${await box(ann)}`); for (const p of ps) { await numbers(p); await fine(p); if (has("--why")) console.log(p.name, (await p.js("__why.length+' large corrections\\n'+__why.slice(-40).join('\\n')"))); }
}
try { if (has("--hunt")) await bugHunt(); else if (has("--win")) await win(); else if (has("--limit")) await limit(); else if (has("--again")) await again(); else if (has("--tabs")) await tabs(); else if (has("--full")) await full(); else if (has("--bounty")) await bounty(); else if (has("--shop")) await (Number(opt("--money", 0)) > 1000 ? rich() : shop()); else if (has("--heal")) await heal(); else if (has("--throw")) await lob(); else if (has("--blast")) await blast(); else if (has("--build")) await build(); else if (has("--car")) await car(); else if (has("--hide")) await hide(); else if (has("--ammo")) await ammo(); else if (has("--plasma")) await plasma(); else await look(); } catch (e) { console.error(e); bad++; } finally { await c.close(); dev.close(); back.kill(); }
process.exit(bad ? 1 : 0);
