#!/usr/bin/env node
// Nexin Nebula with other hulls on, through the real launcher on this machine only (nebula-stack.mjs, whose server has the hulls
// on and pays more gold a second: arcade/tools/nebula_rehearsal.py). Ann pays in for a Dreadnought over several docks, dies with
// gold paid in, reloads, buys and flies it, fires both guns, is caught in a blast, and swaps back to the Scout.
//   POSTGRES_HOST=... POSTGRES_PORT=... node scripts/nebula-hulls.mjs <out dir> --python <arcade python> --mm-python <matchmaker python>
// Only hulls with finished art are on (--hulls, default "dreadnought"), so the bots fly nothing the page can't show.
// --guard: all five are on and the bots fly them: the page must neither offer nor draw the ones without finished art.
import { sleep, steer } from "./nebula-browser.mjs";
import { stack, standIn, underHarness } from "./nebula-stack.mjs";
underHarness("18m");
const args = process.argv.slice(2), out = args.shift(), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, guard = args.includes("--guard");
const errors = [], passed = [], check = (what, ok, more = "") => { passed.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${what}${more !== "" ? `: ${more}` : ""}`); };
let say = null, ports = null; const { paused, intercept } = standIn(() => ({ send: say, P: ports }), errors);
const onEvent = (m) => { if (m.method === "Fetch.requestPaused") void paused(m); else if (m.method === "Page.javascriptDialogOpening") void say?.("Page.handleJavaScriptDialog", { accept: true }, m.sessionId); };
const DONE = ["scout", "dreadnought"], GUNS = ["light", "needle", "siege", "shock", "arm"];
const { P, open, send, home, SEE, until, button, fill, field, signIn, inGame, ledger } = await stack({ out, teams: "2", tag: "hulls", opt, errors, onEvent, rehearse: { NEBULA_HULLS: guard ? "all" : opt("hulls", "dreadnought"), NEBULA_RICH: guard ? "20" : "6" } }); say = send; ports = P;
// every drawn frame: which hulls and guns are on it, which hulls the server told of, and every blast near her with her health
const WATCH = `(() => { if (window.__seen) return; const S = window.__seen = { drawn: {}, told: {}, guns: {}, mine: {}, bursts: {}, hits: [] }; const M = 6000, d = (a, b) => ((b - a + 3000) % M + M) % M - 3000; const done = new Set();
  const go = () => { const n = window.__nebula, f = n.frame, me = f.ships[f.me];
    f.ships.forEach((s, i) => { S.told[s.cls] = 1; if (s.on) S.drawn[s.cls] = (S.drawn[s.cls] ?? 0) + 1; });
    for (const o of f.shots) if (!o.done) { S.guns[o.w] = 1; if (o.mine) S.mine[o.w] = 1; } for (const b of f.beams) if (b.on) S.guns[b.w] = 1;
    for (const b of f.bursts) if (b.on && f.now - b.t < 1) { const k = b.t + b.w; S.bursts[b.w] = 1; if (me?.on && f.me >= 0 && !done.has(k) && b.team !== Math.floor(f.me / 6) && Math.hypot(d(b.x, me.x), d(b.y, me.y)) < b.r + 40) { done.add(k); S.hits.push({ w: b.w, hud: document.querySelector(".neb-meter.hull > span").textContent, sh: document.querySelector(".neb-meter.shield > span")?.textContent, cls: me.cls }); } }
    requestAnimationFrame(go); }; go(); })()`;
const SHOP = `(() => { const open = !document.querySelector(".shop").hidden; return { open, cells: [...document.querySelectorAll(".shop-cell")].map((e) => { const r = e.getBoundingClientRect(); return { say: e.getAttribute("aria-label") ?? "", x: r.left + r.width / 2, y: r.top + r.height / 2 }; }), tip: document.querySelector(".shop-tip")?.innerText ?? "" }; })()`;
const ME = `(() => { const n = window.__nebula, f = n.frame, s = f.ships[f.me]; return { cls: s.cls, on: s.on, a: s.a, x: n.me.x, y: n.me.y, docked: s.docked, back: /Back in \\d/.test(document.querySelector(".sk-pen")?.textContent ?? "") }; })()`;
const turn = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b)), d = (a, b) => ((((b - a + 3000) % 6000) + 6000) % 6000) - 3000;
let bad = null;
try {
  const ann = await open("ann", "about:blank"); await intercept(ann); await ann.S("Page.navigate", { url: home + "/games/nexin-nebula" }); await signIn(ann, "Ann"); await until(ann, button("Create game"), "create"); await until(ann, `!!(${field("Teams")})`, "the form");
  await ann.ev(fill(field("Team kills"), "300")); await sleep(300); await until(ann, button("Create"), "create button");
  await until(ann, `(() => { const b = document.querySelector("[data-testid=start]"); if (location.port === "${P.game}") return true; if (b && !b.disabled) b.click(); return false; })()`, "start alone"); await inGame(ann); await until(ann, `window.__nebula.frame.me >= 0`, "her ship"); await ann.ev(WATCH);
  const keysUp = async () => { for (const k of "wasd") await ann.key(k, false); await ann.fire(false, 640, 300); }, held = () => ledger("Ann");
  const seen = { drawn: {}, told: {}, guns: {}, mine: {}, bursts: {}, hits: [] }, keep = async () => { const s = await ann.ev("window.__seen"); for (const k of ["drawn", "told", "guns", "mine", "bursts"]) for (const w in s[k]) seen[k][w] = (seen[k][w] ?? 0) + s[k][w]; seen.hits.push(...s.hits); await ann.ev(`Object.assign(window.__seen, { hits: [] })`); };
  const shop = async (want) => { if ((await ann.ev(SHOP)).open !== want) { await ann.key("b", true); await ann.key("b", false); await sleep(300); } const s = await ann.ev(SHOP); if (s.open !== want) throw new Error(`the shop won't ${want ? "open" : "close"}: ${JSON.stringify(await ann.ev(ME))}`); return s; };
  const offers = (s) => s.cells.map((c) => c.say.split(",")[0]);
  const tile = async (name, f) => { const s = await shop(true), c = s.cells.find((x) => x.say.startsWith(name)); if (!c) throw new Error(`no ${name} in the shop: ${s.cells.map((x) => x.say)}`); await ann.aim(c.x, c.y); await sleep(200); const tip = (await ann.ev(SHOP)).tip; if (f) await ann.shot(f); await ann.fire(true, c.x, c.y); await ann.fire(false, c.x, c.y); await sleep(500); return { tip, say: c.say, after: (await ann.ev(SHOP)).cells.find((x) => x.say.startsWith(name))?.say }; };
  const play = async (stop, s, what) => { const t0 = Date.now(); while (Date.now() - t0 < s * 1000) { const e = await ann.ev(SEE).catch(() => null); if (e?.end) throw new Error("the match ended"); await steer(ann, e, (Date.now() - t0) / 1000, "2"); if (await stop()) { await keysUp(); return true; } } await keysUp(); if (what) throw new Error("not in time: " + what); return false; };
  const fly = async (k, ms) => { await ann.key(k, true); await sleep(ms); await ann.key(k, false); };
  const inDock = async () => (await ann.ev(ME)).docked, gold = (n, s = 240) => (async () => { for (let i = 0; i < s * 5; i++) { if ((held()?.gold ?? 0) >= n) return; await sleep(200); } throw new Error(`no ${n} gold`); })();
  const die = (s) => { const was = held().deaths; return play(async () => held().deaths > was, s, "a death"); }, respawn = async () => { await until(ann, `!(${ME}).back && (${ME}).docked`, "her new ship", 20); await sleep(400); };
  if (guard) {
    const first = await shop(true); check("the shop offers the finished ships only, though the server has all six", offers(first).slice(0, 3).join() === "Scout,Dreadnought,Needle gun" && first.cells.length === 6, offers(first).join(", ")); await ann.shot("hulls-guard-shop.png"); await shop(false);
    await play(async () => { await keep(); const others = ledger("fleet").filter((c) => !DONE.includes(c)).length; if ((await ann.ev(ME)).back) { await keysUp(); await respawn(); } return others >= 6 && Object.keys(seen.told).filter((c) => !DONE.includes(c)).length >= 3; }, 420, "ships without finished art in sight");
    await play(async () => { await keep(); if ((await ann.ev(ME)).back) { await keysUp(); await respawn(); } return false; }, 60);
    await ann.shot("hulls-guard.png"); console.log(`the server's ships: ${ledger("fleet").join(" ")}`);
    check("the server told of ships without finished art", Object.keys(seen.told).some((c) => !DONE.includes(c)), Object.keys(seen.told).join(", "));
  } else {
    const s0 = await shop(true); check("the shop offers the Scout and the Dreadnought, no other ship", offers(s0).slice(0, 3).join() === "Scout,Dreadnought,Needle gun" && s0.cells.length === 6, s0.cells.map((c) => c.say).join(" | ")); await shop(false);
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
    const end = held(); check("the ledger agrees to the end", Math.abs(end.gold - end.should) < 1 && end.payments === end.earned, `${Math.round(end.gold)} gold, ${end.payments} payments for ${end.earned} deeds`);
    check("the bots flew only finished ships", ledger("fleet").every((c) => DONE.includes(c)) && Object.keys(seen.told).every((c) => DONE.includes(c)), ledger("fleet").join(" "));
  }
  await keep(); check("no ship without finished art was drawn, nor what its guns fire", Object.keys(seen.drawn).every((c) => DONE.includes(c)) && [...Object.keys(seen.guns), ...Object.keys(seen.bursts)].every((w) => GUNS.includes(w)), `drawn ${Object.keys(seen.drawn)}; guns ${Object.keys(seen.guns)}; blasts ${Object.keys(seen.bursts)}`);
} catch (e) { bad = e; }
if (bad) check("the walk through", false, String(bad.stack ?? bad).slice(0, 900));
const real = errors.filter((e) => !/React Router Future Flag|\/\?token=\S+' failed: Page entered Back-Forward Cache|Blocked attempt to show a 'beforeunload'/.test(e));
check("no console or server errors", !real.length, [...new Set(real)].join("\n").slice(0, 3000));
await send("Browser.close").catch(() => {}); process.exit(passed.every(Boolean) ? 0 : 1);
