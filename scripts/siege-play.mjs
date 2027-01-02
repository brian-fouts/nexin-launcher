#!/usr/bin/env node
// Nexin Siege played for real on this machine: the game's own server (arcade.tools.local_game), this checkout's dev server and one
// headless Chrome (muted) with a page per player, who walk, aim and shoot with real keys and a real mouse. Local only.
//   --look   one player among bots: pictures of everything, frame times
//   --win    two players on different teams, no bots: one takes the flag and holds it to the win
//            (with --flags 3: all of them, one after the other), while the other's page is hidden at the end
//   --tabs   the same player opens the game a second time
//   --limit  two players to the time limit (shortened), one of them leaving and coming back
//   --again  the page is reloaded in a match, then the server dies and a new one starts
//   --full   twelve players plus bots up to 24
// Usage: node scripts/siege-play.mjs --look --out DIR [--python PATH] [--w 1920 --h 1080] [--ping 100] [--flags 3]
import { spawnSync as harnessSpawn } from "node:child_process";
import { realpathSync as harnessReal } from "node:fs";
import { fileURLToPath as harnessPath, pathToFileURL as harnessUrl } from "node:url";
if (process.argv[1] && import.meta.url === harnessUrl(harnessReal(process.argv[1])).href && !process.env.NEXIN_HARNESS) { // under scripts/harness.sh: nothing outlives this script
  const h = harnessPath(new URL("harness.sh", import.meta.url));
  process.exit(harnessSpawn(h, ["--max", "6m", "--", process.execPath, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chrome, devServer } from "./skimmer-hitch.mjs";

const argv = process.argv.slice(2), has = (k) => argv.includes(k), opt = (k, d) => (has(k) ? argv[argv.indexOf(k) + 1] : d);
const out = path.resolve(opt("--out", ".")), W = Number(opt("--w", 1280)), H = Number(opt("--h", 720)), port = 8100 + Math.floor(Math.random() * 800), ping = Number(opt("--ping", 0));
const root = harnessPath(new URL("..", import.meta.url)), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const settings = { flags: Number(opt("--flags", 1)), soldiers: has("--soldiers") ? Number(opt("--soldiers")) : has("--win") || has("--limit") || has("--again") || has("--tabs") ? 0 : has("--full") ? 24 : 12 };
fs.mkdirSync(out, { recursive: true });
process.env.ARCADE_BACKEND_URL = `http://127.0.0.1:${port}`;
let session = "";
const serve = () => { const b = spawn(opt("--python", "python3"), ["-W", "ignore", "-m", "arcade.tools.local_game", "nexin-siege", String(port)], { cwd: path.join(root, "arcade-backend"),
  env: { ...process.env, PYTHONPATH: path.join(root, "sdk/python"), LOCAL_SETTINGS: JSON.stringify(settings), SIEGE_TIME_S: has("--limit") ? "45" : "" }, stdio: ["ignore", "pipe", "inherit"] });
  b.stdout.on("data", (d) => { process.stdout.write(d); session = /session ([0-9a-f-]{36})/.exec(String(d))?.[1] ?? session; }); return b; };
let back = serve();
const dev = await devServer(), c = chrome(["--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost"]); // no name resolves: a way back leads to the live launcher, and nothing here may reach it
let bad = 0; const check = (what, ok, more = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what} ${more}`); if (!ok) bad++; };
const until = async (f, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(100)) if (await f()) return true; return false; };
const CODES = { w: "KeyW", s: "KeyS", a: "KeyA", d: "KeyD", r: "KeyR", S: "ShiftLeft", 1: "Digit1", 2: "Digit2", 3: "Digit3", 4: "Digit4" };
// in the page: half the ping each way on its socket, its errors, and the next place on the way to (x, y)
const INSIDE = `window.__errors=[];addEventListener('error',e=>__errors.push(String(e.message)));const ce=console.error;console.error=(...a)=>{__errors.push(a.map(String).join(' '));ce(...a)};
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
    fire: (on) => { if (!!p.fires === on) return; p.fires = on; return s("Input.dispatchMouseEvent", { type: on ? "mousePressed" : "mouseReleased", x: p.x, y: p.y, button: "left", buttons: on ? 1 : 0, clickCount: 1 }); },
    shot: async (f) => fs.writeFileSync(path.join(out, `${f}.png`), Buffer.from((await s("Page.captureScreenshot", { format: "png" })).data, "base64")),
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
const fine = async (p) => check(`${p.name}: no errors on the page`, !(await p.js("window.__errors.length")), String(await p.js("window.__errors.slice(0,3)")));
async function arrive(...ps) { for (const p of ps) { const ok = await until(() => p.ready(), 60000); check(`${p.name} is in the match`, ok); if (!ok) { console.log(await p.text(), await p.js("window.__errors")); await p.shot("not-in"); throw new Error("not in"); } } }
const box = (p) => p.js("(()=>{const r=(s)=>{const e=document.querySelector(s);if(!e)return null;const b=e.getBoundingClientRect();return [b.x,b.y,b.width,b.height].map(Math.round).join()};return [r('canvas'),r('.sg-bar'),r('.sg-top'),r('.sg-meters'),r('.sg-map'),r('.hud-board'),r('.cmdbar-left')].join(' | ')})()");

async function look() {
  const ann = await page("Test Ann"); await sleep(400); await ann.shot("0-loading"); await arrive(ann); await sleep(600); await ann.shot("1-start"); const b0 = await box(ann); console.log(b0);
  let i = 0, dead = false, shot = 0; const until = Date.now() + Number(opt("--secs", 90)) * 1000;
  while (Date.now() < until && !(await ann.js("!document.querySelector('.overlay.hidden')"))) {
    const n = await act(ann, n0(ann)[0], n0(ann)[1], { sprint: true }); i++; ann.flag = n.flag;
    if (!n.alive && !dead) { await sleep(300); await ann.shot(`3-dead-${shot}`); await ann.key("2", true); await ann.key("2", false); await sleep(400); await ann.shot(`3-pad-${shot}`); }
    dead = !n.alive;
    if (i % 22 === 0) await ann.shot(`2-play-${String(shot++).padStart(2, "0")}`);
    await sleep(60);
  }
  const cut = await ann.js(`(()=>{const e=[...document.querySelectorAll('*')].filter(x=>!x.children.length&&/wins in|can be taken|free|down/.test(x.textContent)&&x.getClientRects().length)[0];if(!e)return 'no line found';const was=e.textContent,bad=[];for(const x of ["Flag down: Signal House, 60 s","Flag down: the Dynamo, 60 s","Flag free: Signal House","Flag free: the open","Sprocket's team wins in 60 s","Bartholomew ... wins in 60 s","You have 2 of 5 flags","Nobody has all the flags","Your team wins in 60 s","The flags can be taken in 20 s"]){e.textContent=x;let b=e;while(b&&getComputedStyle(b).overflow==='visible')b=b.parentElement;if(b.scrollWidth>b.clientWidth)bad.push(x+' '+b.scrollWidth+'>'+b.clientWidth)}e.textContent=was;return bad.join('; ')})()`);
  check("every line fits the top bar", cut === "", cut); check("no box of the HUD moved or changed size", (await box(ann)) === b0, await box(ann)); await numbers(ann); await fine(ann);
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
async function full() {
  const ps = []; for (let i = 0; i < 12; i++) ps.push(await page(i ? `Test ${["", "Bo", "Cy", "Di", "Ed", "Flo", "Gus", "Hal", "Ida", "Jon", "Kim", "Lee"][i]}` : "Test Ann"));
  await arrive(...ps); const end = Date.now() + Number(opt("--secs", 60)) * 1000; let k = 0;
  while (Date.now() < end) { await Promise.all(ps.map(async (p) => { p.flag = (await act(p, ...n0(p), { sprint: true })).flag; })); if (++k % 30 === 0) await ps[0].shot(`f-${String(k / 30).padStart(2, "0")}`); await sleep(40); }
  console.log("people", await ps[0].js("[...__siege.people.values()].map(p=>p.name+':'+p.team).join(' ')")); for (const p of ps.slice(0, 3)) await numbers(p); for (const p of ps) await fine(p);
}
try { if (has("--win")) await win(); else if (has("--limit")) await limit(); else if (has("--again")) await again(); else if (has("--tabs")) await tabs(); else if (has("--full")) await full(); else await look(); } catch (e) { console.error(e); bad++; } finally { await c.close(); dev.close(); back.kill(); }
process.exit(bad ? 1 : 0);
