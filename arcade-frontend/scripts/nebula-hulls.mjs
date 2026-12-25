#!/usr/bin/env node
// Nexin Nebula with other hulls on, through the real launcher on this machine only (nebula-stack.mjs, whose server has the hulls
// on and pays more gold a second: arcade/tools/nebula_rehearsal.py). Ann pays in for a Dreadnought over several docks, dies with
// gold paid in, reloads, buys and flies it, fires both guns, is caught in a blast, and swaps back to the Scout. Then she buys the
// others with their better guns: every hull and gun in both steerings, and the sounds that last.
//   POSTGRES_HOST=... POSTGRES_PORT=... node scripts/nebula-hulls.mjs <out dir> --python <arcade python> --mm-python <matchmaker python>
//     [--teams 2|3|4] [--fly fighter,frigate]: only those ships, without the Dreadnought's story; several runs fit side by side
// --hulls <list>: only those are on (default all five), and nothing else may be sold, flown or drawn.
import { sleep, steer } from "./nebula-browser.mjs";
import { stack, standIn, underHarness } from "./nebula-stack.mjs";
underHarness("28m");
const args = process.argv.slice(2), out = args.shift(), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, teams = opt("teams", "2"), only = opt("fly", null)?.split(",");
const errors = [], passed = [], check = (what, ok, more = "") => { passed.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${what}${more !== "" ? `: ${more}` : ""}`); };
let say = null, ports = null; const { paused, intercept } = standIn(() => ({ send: say, P: ports }), errors);
const onEvent = (m) => { if (m.method === "Fetch.requestPaused") void paused(m); else if (m.method === "Page.javascriptDialogOpening") void say?.("Page.handleJavaScriptDialog", { accept: true }, m.sessionId); };
const NAMES = { scout: "Scout", interceptor: "Interceptor", fighter: "Fighter", gunship: "Gunship", frigate: "Missile frigate", dreadnought: "Dreadnought" };
const ON = opt("hulls", "interceptor,fighter,gunship,frigate,dreadnought"), FLY = ["scout", ...ON.split(",")], DONE = FLY, ROW = [...FLY.map((c) => NAMES[c]), "Needle gun"].join(), CELLS = FLY.length + 4, GUNS = ["light", "needle", "laser", "focus", "cannon", "rail", "plasma", "charged", "missile", "remote", "siege", "shock", "arm"];
const { P, open, send, home, SEE, until, button, fill, field, signIn, inGame, ledger } = await stack({ out, teams, tag: "hulls", opt, errors, onEvent, rehearse: { NEBULA_HULLS: ON, NEBULA_RICH: only ? "14" : "6" } }); say = send; ports = P;
// every drawn frame: which hulls and guns are on it, which hulls the server told of, and every blast near her with her health
const WATCH = `(() => { if (window.__seen) return; const S = window.__seen = { drawn: {}, told: {}, guns: {}, mine: {}, bursts: {}, hits: [] }; const M = 6000, d = (a, b) => ((b - a + 3000) % M + M) % M - 3000; const done = new Set();
  const go = () => { const n = window.__nebula, f = n.frame, me = f.ships[f.me];
    f.ships.forEach((s, i) => { S.told[s.cls] = 1; if (s.on) S.drawn[s.cls] = (S.drawn[s.cls] ?? 0) + 1; });
    for (const o of f.shots) if (!o.done) { S.guns[o.w] = 1; if (o.mine) S.mine[o.w] = 1; } for (const b of f.beams) if (b.on) { S.guns[b.w] = 1; if (b.i === f.me) S.mine[b.w] = 1; }
    for (const b of f.bursts) if (b.on && f.now - b.t < 1) { const k = b.t + b.w; S.bursts[b.w] = 1; if (me?.on && f.me >= 0 && !done.has(k) && b.team !== Math.floor(f.me / (12 / ${teams})) && Math.hypot(d(b.x, me.x), d(b.y, me.y)) < b.r + 40) { done.add(k); S.hits.push({ w: b.w, hud: document.querySelector(".neb-meter.hull > span").textContent, sh: document.querySelector(".neb-meter.shield > span")?.textContent, cls: me.cls }); } }
    requestAnimationFrame(go); }; go(); })()`;
const SHOP = `(() => { const open = !document.querySelector(".shop").hidden; return { open, cells: [...document.querySelectorAll(".shop-cell")].map((e) => { const r = e.getBoundingClientRect(); return { say: e.getAttribute("aria-label") ?? "", x: r.left + r.width / 2, y: r.top + r.height / 2 }; }), tip: document.querySelector(".shop-tip")?.innerText ?? "" }; })()`;
const ME = `(() => { const n = window.__nebula, f = n.frame, s = f.ships[f.me]; return { cls: s.cls, on: s.on, a: s.a, x: n.me.x, y: n.me.y, docked: s.docked, back: /Back in \\d/.test(document.querySelector(".sk-pen")?.textContent ?? "") }; })()`;
// what sounds: every running loop's level and every sound started or cut, by its file (the page itself is muted)
const LISTEN = `(() => { const S = window.__snd = { on: [], began: {}, cut: {} }, A = window.AudioContext; if (!A) return; const name = new WeakMap(), buf = Response.prototype.arrayBuffer;
  Response.prototype.arrayBuffer = async function () { const b = await buf.call(this), m = /sfx\\/(\\w+)\\.mp3/.exec(this.url); if (m) name.set(b, m[1]); return b; };
  const dec = BaseAudioContext.prototype.decodeAudioData; BaseAudioContext.prototype.decodeAudioData = function (b, ...x) { const n = name.get(b), p = dec.call(this, b, ...x); return p.then((o) => { if (n) name.set(o, n); return o; }); };
  const N = AudioBufferSourceNode.prototype, start = N.start, stop = N.stop, join = AudioNode.prototype.connect;
  N.connect = function (to, ...x) { this.__to = to; return join.call(this, to, ...x); };
  N.start = function (...x) { const n = name.get(this.buffer) ?? "?"; this.__n = n; S.began[n] = (S.began[n] ?? 0) + 1; if (this.loop) S.on.push(this); return start.apply(this, x); };
  N.stop = function (...x) { S.cut[this.__n] = (S.cut[this.__n] ?? 0) + 1; const i = S.on.indexOf(this); if (i >= 0) S.on.splice(i, 1); return stop.apply(this, x); };
  window.__level = (n) => Math.max(0, ...S.on.filter((q) => q.__n === n).map((q) => q.__to.gain.value)); })()`;
const turn = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b)), d = (a, b) => ((((b - a + 3000) % 6000) + 6000) % 6000) - 3000;
let bad = null;
try {
  const ann = await open("ann", "about:blank"); await intercept(ann); await ann.S("Page.addScriptToEvaluateOnNewDocument", { source: LISTEN }); await ann.S("Page.navigate", { url: home + "/games/nexin-nebula" }); await signIn(ann, "Ann"); await until(ann, button("Create game"), "create"); await until(ann, `!!(${field("Teams")})`, "the form");
  await ann.ev(fill(field("Teams"), teams)); await ann.ev(fill(field("Team kills"), "300")); await sleep(300); await until(ann, button("Create"), "create button");
  await until(ann, `(() => { const b = document.querySelector("[data-testid=start]"); if (location.port === "${P.game}") return true; if (b && !b.disabled) b.click(); return false; })()`, "start alone"); await inGame(ann); await until(ann, `window.__nebula.frame.me >= 0`, "her ship"); await ann.ev(WATCH);
  const keysUp = async () => { for (const k of "wasd") await ann.key(k, false); await ann.fire(false, 640, 300); }, held = () => ledger("Ann");
  const seen = { drawn: {}, told: {}, guns: {}, mine: {}, bursts: {}, hits: [] }, keep = async () => { const s = await ann.ev("window.__seen"); for (const k of ["drawn", "told", "guns", "mine", "bursts"]) for (const w in s[k]) seen[k][w] = (seen[k][w] ?? 0) + s[k][w]; seen.hits.push(...s.hits); await ann.ev(`Object.assign(window.__seen, { hits: [] })`); };
  const shop = async (want) => { if ((await ann.ev(SHOP)).open !== want) { await ann.key("b", true); await ann.key("b", false); await sleep(300); } const s = await ann.ev(SHOP); if (s.open !== want) throw new Error(`the shop won't ${want ? "open" : "close"}: ${JSON.stringify(await ann.ev(ME))}`); return s; };
  const offers = (s) => s.cells.map((c) => c.say.split(",")[0]);
  const tile = async (name, f) => { const s = await shop(true), c = s.cells.find((x) => x.say.startsWith(name)); if (!c) throw new Error(`no ${name} in the shop: ${s.cells.map((x) => x.say)}`); await ann.aim(c.x, c.y); await sleep(200); const tip = (await ann.ev(SHOP)).tip; if (f) await ann.shot(f); await ann.fire(true, c.x, c.y); await ann.fire(false, c.x, c.y); await sleep(500); return { tip, say: c.say, after: (await ann.ev(SHOP)).cells.find((x) => x.say.startsWith(name))?.say }; };
  const play = async (stop, s, what) => { const t0 = Date.now(); while (Date.now() - t0 < s * 1000) { const e = await ann.ev(SEE).catch(() => null); if (e?.end) throw new Error("the match ended"); await steer(ann, e, (Date.now() - t0) / 1000, teams); if (await stop()) { await keysUp(); return true; } } await keysUp(); if (what) throw new Error("not in time: " + what); return false; };
  const fly = async (k, ms) => { await ann.key(k, true); await sleep(ms); await ann.key(k, false); };
  const inDock = async () => (await ann.ev(ME)).docked, gold = (n, s = 240) => (async () => { for (let i = 0; i < s * 5; i++) { if ((held()?.gold ?? 0) >= n) return; await sleep(200); } throw new Error(`no ${n} gold`); })();
  const die = (s) => { const was = held().deaths; return play(async () => held().deaths > was, s, "a death"); }, respawn = async () => { await until(ann, `!(${ME}).back && (${ME}).docked`, "her new ship", 20); await sleep(400); };
  {
    if (!only) {
    const s0 = await shop(true); check("the shop offers the Scout and the ships that are on, no other", offers(s0).slice(0, FLY.length + 1).join() === ROW && s0.cells.length === CELLS, s0.cells.map((c) => c.say).join(" | ")); await shop(false);
    await gold(300); let t = await tile("Dreadnought", "hulls-shop.png"), p1 = held().in.dreadnought ?? 0;
    check("first dock: a click pays in what she carries", p1 >= 300 && p1 < 2200 && t.after === `Dreadnought, ${2200 - p1}g`, `${p1} paid in, tile "${t.after}", tip "${t.tip.replace(/\n/g, " / ")}"`); await shop(false);
    // out of the dock's ring and back into it
    await ann.aim(640, 100); const h = await ann.ev(ME), st = d(h.x, 3000) > 0 ? ["d", "a"] : ["a", "d"]; await fly(st[0], 1300); check("she flies out of her dock", !(await inDock())); await sleep(300);
    { let was = null, calm = 0; for (let i = 0; i < 300 && calm < 4; i++) { // to a stop where she lay
      const m = await ann.ev(ME), now = Date.now(); if (m.back || m.docked) { await keysUp(); await respawn(); break; }
      if (was) { const dt = (now - was.now) / 1000, ax = [["d", "a", d(m.x, h.x), d(was.x, m.x) / dt], ["s", "w", d(m.y, h.y), d(was.y, m.y) / dt]]; let ok = true;
        for (const [plus, minus, far, v] of ax) { const want = Math.max(-140, Math.min(140, far * 1.2)) - v; await ann.key(plus, want > 25); await ann.key(minus, want < -25); if (Math.abs(far) > 60 || Math.abs(v) > 40) ok = false; } calm = ok ? calm + 1 : 0; }
      was = { x: m.x, y: m.y, now }; await sleep(70); } }
    await keysUp(); await gold(300); t = await tile("Dreadnought"); const p2 = held().in.dreadnought ?? 0; check("second dock: she pays in more", p2 >= p1 + 300 && t.after === `Dreadnought, ${2200 - p2}g`, `${p1} -> ${p2}`); await shop(false);
    await die(240); const dead = held(); check("dying halves what she carries and leaves what she paid in", (dead.in.dreadnought ?? 0) === p2 && Math.abs(dead.gold - dead.should) < 1, `${dead.in.dreadnought} paid in, ${Math.round(dead.gold)} gold`); await respawn();
    await keep(); await ann.S("Page.reload"); await sleep(700); await inGame(ann); await until(ann, `window.__nebula.frame.me >= 0 && window.__nebula.frames > 3`, "her ship again"); await ann.ev(WATCH);
    const m = await ann.ev(ME), to = d(m.x, 3000) > 0 ? 0 : Math.PI, dock = m.docked, off = Math.abs(turn(m.a, to)) * 180 / Math.PI; s0.cells = (await shop(true)).cells; const tag = s0.cells.find((c) => c.say.startsWith("Dreadnought"))?.say;
    check("a reload keeps what she paid in", (held().in.dreadnought ?? 0) === p2 && tag === `Dreadnought, ${2200 - p2}g`, tag); check("after the reload the ship in its dock faces the station", dock && off < 1, `${off.toFixed(1)} degrees off`); await shop(false);
    await gold(2200 - p2 + 20); t = await tile("Dreadnought"); const big = await ann.ev(ME), l = held();
    check("the rest of the gold buys the Dreadnought, and it is drawn", l.cls === "dreadnought" && !l.in.dreadnought && big.cls === "dreadnought" && big.on, `gun ${l.gun}, tile "${t.after}"`); await ann.shot("hulls-dreadnought-shop.png"); await shop(false); await sleep(300); await ann.shot("hulls-dreadnought-dock.png");
    const fires = async (gun, f) => { // out of the ring, and a shell into open space
      await ann.aim(640, 120); await fly(st[0], 2600); for (let i = 0; i < 5; i++) { await ann.aim(640, 200); await ann.fire(true, 640, 200); await sleep(250); if (!i) await ann.shot(`${f}-shot.png`); await ann.fire(false, 640, 200); await sleep(700); if (!i) await ann.shot(`${f}-blast.png`); await sleep(1800); await keep(); if (seen.mine[gun] && seen.bursts[gun]) return true; } return false; };
    check("she flies it and the siege gun fires and bursts", await fires("siege", "hulls-siege"), `drawn: ${Object.keys(seen.mine)}`);
    let hit = null; const n0 = seen.hits.length; await play(async () => { await keep(); if ((await ann.ev(ME)).back) { await keysUp(); await respawn(); } hit = seen.hits.slice(n0).find((x) => /siege|shock/.test(x.w)); return !!hit; }, 400, "an enemy's blast"); await sleep(120); await ann.shot("hulls-hit.png"); await sleep(400);
    check("an enemy's blast catches her", !!hit, `${hit.w} on a ${hit.cls}, ${hit.hud} hull at the burst, then ${(await ann.ev(`document.querySelector(".neb-meter.hull > span").textContent`))}`);
    if (!(await ann.ev(ME)).docked) { if (!(await ann.ev(ME)).back) await die(300); await respawn(); }
    check("a new life is a Dreadnought again", (await ann.ev(ME)).cls === "dreadnought"); await gold(400); t = await tile("Shockwave shell"); const g1 = held().in.shock ?? 0; check("its better gun is paid in the same way", g1 >= 400 && t.after === `Shockwave shell, level 0 of 1, ${1500 - g1}g`, t.after); await shop(false);
    await gold(1500 - g1 + 20); await tile("Shockwave shell"); check("and bought", held().gun === "shock"); await shop(false); check("the shockwave shell fires and bursts", await fires("shock", "hulls-shock"));
    if (!(await ann.ev(ME)).back) await die(300); await respawn(); await sleep(800); t = await tile("Scout", "hulls-swap.png"); const sc = await ann.ev(ME); check("she swaps back to the Scout", held().cls === "scout" && sc.cls === "scout" && sc.on && t.after === "Scout, flying", `tip "${t.tip.replace(/\n/g, " / ")}", then "${t.after}"`); await shop(false); await ann.shot("hulls-scout.png");
    const end = held(); check("the ledger agrees with one hull", Math.abs(end.gold - end.should) < 1 && end.payments === end.earned, `${Math.round(end.gold)} gold, ${end.payments} payments for ${end.earned} deeds`);
    }
    const popovers = `[!document.querySelector(".neb-shop").hidden, !!document.querySelector(".neb-options")].join()`, press = async (k) => { await ann.key(k, true); await ann.key(k, false); await sleep(200); };
    /** The options' other steering, by a click like anybody's. */
    const choose = async (n) => { if (!(await ann.ev(`!!document.querySelector(".neb-options")`))) await press("o"); const at = await ann.ev(`(() => { const r = document.querySelectorAll(".neb-choice")[${n}].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`); await ann.aim(...at); await ann.fire(true, ...at); await ann.fire(false, ...at); await sleep(150); await press("o"); };
    const velocity = `(async () => { const n = window.__nebula, d = (a, b) => ((b - a + 3000) % 6000 + 6000) % 6000 - 3000, x = n.me.x, y = n.me.y, t = performance.now(); await new Promise((r) => setTimeout(r, 200)); const s = (performance.now() - t) / 1000; return [d(x, n.me.x) / s, d(y, n.me.y) / s]; })()`;
    const away = async () => { if ((await ann.ev(ME)).back) await respawn(); if ((await ann.ev(ME)).docked) { await ann.aim(640, 120); const side = d((await ann.ev(ME)).x, 3000) > 0 ? "d" : "a"; await fly(side, 1900); } return !(await ann.ev(ME)).back; };
    /** W for a moment, the mouse at `deg`: which way the speed changed, and where the nose points. */
    const pushes = async (deg) => { const a = (deg * Math.PI) / 180; await ann.aim(640 + 200 * Math.cos(a), 300 + 200 * Math.sin(a)); await sleep(100); const v = await ann.ev(velocity); await ann.key("w", true); await sleep(900); const w = await ann.ev(velocity); await ann.key("w", false); const m = await ann.ev(ME); return m.back ? null : { push: (Math.atan2(w[1] - v[1], w[0] - v[0]) * 180) / Math.PI, nose: (m.a * 180) / Math.PI, gap: await ann.ev("window.__nebula.me.gap") }; };
    const both = async (hull) => { for (const [n, mode] of [[0, "ship"], [1, "screen"]]) { let r = null, ok = false; await choose(n); for (let i = 0; i < 6 && !ok; i++) { if (!(await away())) continue; const deg = [35, 145, -35, -145][i % 4]; r = await pushes(deg); if (!r) continue; const nose = Math.abs(turn((r.nose * Math.PI) / 180, Math.atan2(200 * Math.sin((deg * Math.PI) / 180) + 300 - (await middle())[1], 200 * Math.cos((deg * Math.PI) / 180)))) * 57.3; ok = Math.abs(turn((r.push * Math.PI) / 180, mode === "ship" ? (r.nose * Math.PI) / 180 : -Math.PI / 2)) * 57.3 < 15 && nose < 3; }
      check(`${NAMES[hull]}, steering with the ${mode}: W pushes ${mode === "ship" ? "where the nose points" : "up"}`, ok, r && `pushed ${Math.round(r.push)}, nose ${Math.round(r.nose)} degrees, ${r.gap.toFixed(1)} px corrected`); } };
    const middle = () => ann.ev(`(() => { const r = document.querySelector("canvas").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    const buy = async (name, price, own) => { for (let i = 0; i < 4; i++) { if (own()) return; await gold(price + 20); if (!(await ann.ev(ME)).docked) { if (!(await ann.ev(ME)).back) await die(300); await respawn(); } await tile(name); await shop(false); } if (!own()) throw new Error(`no ${name}`); };
    const level = (n) => ann.ev(`window.__level(${JSON.stringify(n)})`), sounds = (k, n) => ann.ev(`window.__snd.${k}[${JSON.stringify(n)}] ?? 0`);
    if ((await ann.ev(ME)).docked) { await shop(true); await press("o"); const a = await ann.ev(popovers); await press("b"); const b = await ann.ev(popovers); await shop(false); check("the options and the shop are never open together", a === "false,true" && b === "true,false", `${a} then ${b}`); }
    for (const [hull, price, guns] of [["interceptor", 400, [["laser", "", 0], ["focus", "Focusing beam", 600]]], ["fighter", 800, [["cannon", "", 0], ["rail", "Railgun", 800]]], ["gunship", 1200, [["plasma", "", 0], ["charged", "Charged plasma", 1000]]], ["frigate", 1500, [["missile", "", 0], ["remote", "Remote warhead", 1200]]]].filter(([h]) => FLY.includes(h) && (!only || only.includes(h)))) {
      await keysUp(); if (!(await ann.ev(ME)).docked) { if (!(await ann.ev(ME)).back) await die(300); await respawn(); }
      await buy(NAMES[hull], price, () => held().cls === hull); const m = await ann.ev(ME); check(`she buys the ${NAMES[hull]}, and it is drawn`, m.cls === hull && m.on, `gun ${held().gun}`); await ann.shot(`hulls-${hull}-dock.png`);
      for (const [gun, name, more] of guns) {
        if (more) { if (!(await ann.ev(ME)).docked) { if (!(await ann.ev(ME)).back) await die(300); await respawn(); } await buy(name, more, () => held().gun === gun); }
        const to = hull === "frigate" ? [1000, 307] : [640, 180]; // a missile is quickly off the view's top
        const swell = { charged: "neb_charge", rail: "neb_rail_charge" }[gun], beam = hull === "interceptor", began = swell ? await sounds("began", swell) : 0; let ok = false, heard = 0, quiet = 1, set = "";
        const picture = `document.querySelector(".neb-gun > *").dataset.gun`;
        for (let i = 0; i < 8 && !ok; i++) {
          if (!(await away())) continue; await ann.aim(...to); await sleep(100); await ann.fire(true, ...to); await sleep(swell ? 1500 : gun === "remote" ? 150 : 700); if (beam) heard = await level(`neb_${gun}`); if (gun !== "remote") await ann.shot(`hulls-${gun}-fires.png`); await ann.fire(false, ...to);
          if (gun === "remote") { await sleep(200); /* it flies 0.9 s: no picture before the click */ const n = await ann.ev(`window.__nebula.frame.shots.filter((o) => o.mine && !o.done).length`); set = await ann.ev(picture); await ann.fire(true, ...to); await ann.fire(false, ...to); await sleep(60); await ann.shot("hulls-remote-burst.png"); set += ` ${n} -> ${await ann.ev(`window.__nebula.frame.shots.filter((o) => o.mine && !o.done).length`)}`; }
          await sleep(beam ? 700 : 350); if (beam) quiet = await level(`neb_${gun}`); else await ann.shot(`hulls-${gun}-shot.png`); await sleep(900); await keep(); ok = !!seen.mine[gun] && (beam ? heard > 0.05 && quiet < 0.01 : /cannon|rail|missile/.test(gun) || !!seen.bursts[gun]) && (gun !== "remote" || /\|burst 1 -> 0$/.test(set)); }
        check(`its ${gun} gun ${beam ? "burns and hums, and is quiet once let go" : gun === "remote" ? "fires, and a second click sets it off" : "fires"}`, ok, beam ? `${heard.toFixed(2)} then ${quiet.toFixed(2)}` : `sound started ${await sounds("began", `neb_${gun}`)} times ${set}`);
        if (swell) check("the charge is heard", (await sounds("began", swell)) > began, `${(await sounds("began", swell)) - began} times`);
        if (beam) { // while it burns, she dies or the tab goes: both are quiet at once
          let q = null; for (let i = 0; i < 5 && !q; i++) { if (!(await away())) continue; await ann.aim(640, 180); await ann.fire(true, 640, 180); await sleep(600); const was = await level(`neb_${gun}`); const now = await ann.ev(`(() => { Object.defineProperty(document, "hidden", { get: () => true, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); const v = window.__level("neb_${gun}"); delete document.hidden; document.dispatchEvent(new Event("visibilitychange")); return v; })()`); await ann.fire(false, 640, 180); if (was > 0.05) q = [was, now]; }
          check(`a hidden tab silences the ${gun} beam at once`, !!q && q[1] === 0, String(q)); }
      }
      await both(hull);
    }
    const last = held(); check("the ledger agrees after the other hulls", Math.abs(last.gold - last.should) < 1 && last.payments === last.earned, `${Math.round(last.gold)} gold, ${last.payments} payments for ${last.earned} deeds`);
    check("the bots flew only finished ships", ledger("fleet").every((c) => DONE.includes(c)) && Object.keys(seen.told).every((c) => DONE.includes(c)), ledger("fleet").join(" "));
  }
  await keep(); check("no ship without finished art was drawn, nor what its guns fire", Object.keys(seen.drawn).every((c) => DONE.includes(c)) && [...Object.keys(seen.guns), ...Object.keys(seen.bursts)].every((w) => GUNS.includes(w)), `drawn ${Object.keys(seen.drawn)}; guns ${Object.keys(seen.guns)}; blasts ${Object.keys(seen.bursts)}`);
} catch (e) { bad = e; }
if (bad) check("the walk through", false, String(bad.stack ?? bad).slice(0, 900));
const real = errors.filter((e) => !/React Router Future Flag|\/\?token=\S+' failed: Page entered Back-Forward Cache|Blocked attempt to show a 'beforeunload'/.test(e));
check("no console or server errors", !real.length, [...new Set(real)].join("\n").slice(0, 3000));
await send("Browser.close").catch(() => {}); process.exit(passed.every(Boolean) ? 0 : 1);
