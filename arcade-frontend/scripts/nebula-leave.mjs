#!/usr/bin/env node
// How fast Nexin Nebula gives a leaver's seat back to a bot, and how people get back in, in a real browser through the real
// launcher (nebula-stack.mjs). Ann plays, Bob plays on and watches the scoreboard. Ann goes to the launcher in the same tab,
// comes back with the back button, leaves by the game's Launcher link, comes back again, and reloads.
//   POSTGRES_HOST=... POSTGRES_PORT=... node scripts/nebula-leave.mjs <out dir> --python <arcade python> --mm-python <matchmaker python>
// --without-fix serves the page as if it didn't close its socket on the way out: the checks must then fail.
import { sleep } from "./nebula-browser.mjs";
import { stack, underHarness } from "./nebula-stack.mjs";
underHarness("12m");
const args = process.argv.slice(2), out = args.shift(), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, broken = args.includes("--without-fix");
const errors = [], passed = [], check = (what, ok, more = "") => { passed.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${what}${more !== "" ? `: ${more}` : ""}`); };
let send, P, dialogs = 0;
// this machine stands in for the live hosts: the game page's launcher address, and the game addresses the launcher allows
const onEvent = async (m) => {
  if (m.method === "Page.javascriptDialogOpening") { dialogs++; return void send("Page.handleJavaScriptDialog", { accept: true }, m.sessionId); }
  if (m.method !== "Fetch.requestPaused") return;
  const { requestId, request } = m.params, u = new URL(request.url), answer = (o) => send("Fetch.fulfillRequest", { requestId, ...o }, m.sessionId).catch(() => {});
  if (u.hostname === "matchmaker.loki-console.com") return void answer({ responseCode: 302, responseHeaders: [{ name: "Location", value: `http://localhost:${P.launcher}${u.pathname}${u.search}` }] });
  let js = await (await fetch(request.url)).text();
  const swap = (a, b) => { if (!js.includes(a)) errors.push(`HARNESS no ${a} in ${u.pathname}`); js = js.replace(a, b); };
  if (u.pathname === "/src/v2/rejoin.ts") swap("u.protocol === \"https:\"", `(u.origin === "http://localhost:${P.game}" || u.protocol === "https:")`), swap("origins.includes(u.origin)", `(u.origin === "http://localhost:${P.game}" || origins.includes(u.origin))`);
  else if (broken) swap("freeSeatOnLeave(window,", "void (");
  answer({ responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "text/javascript" }], body: Buffer.from(js).toString("base64") });
};
const s = await stack({ out, teams: "2", tag: "leave", opt, errors, onEvent }), { open, home, SEE, until, button, fill, field, signIn, inGame, board, status } = s;
send = s.send; P = s.P;
const intercept = (p) => p.S("Fetch.enable", { patterns: [{ urlPattern: "https://matchmaker.loki-console.com/*" }, { urlPattern: `http://localhost:${P.launcher}/src/v2/rejoin.ts*` }, { urlPattern: `http://localhost:${P.game}/src/main.ts*` }] });
let bad = null;
try {
  const ann = await open("ann", "about:blank"); await intercept(ann);
  await ann.S("Page.addScriptToEvaluateOnNewDocument", { source: `addEventListener("pageshow", (e) => { if (e.persisted) sessionStorage.kept = (+(sessionStorage.kept || 0)) + 1; })` });
  await ann.S("Page.navigate", { url: home + "/games/nexin-nebula" }); await signIn(ann, "Ann"); await until(ann, button("Create game"), "create"); await until(ann, `!!(${field("Teams")})`, "the form");
  await ann.ev(fill(field("Team kills"), "25")); await ann.ev(fill(field("Time limit"), "7")); await sleep(300); await until(ann, button("Create"), "create button");
  await until(ann, `(() => { const b = document.querySelector("[data-testid=start]"); if (location.port === "${P.game}") return true; if (b && !b.disabled) b.click(); return false; })()`, "start alone"); await inGame(ann);
  const goal = await ann.ev(`document.querySelector(".hud-goal").textContent`);
  check("25 kills and 7 minutes reach the match", /First to 25/.test(goal) && /7:00|6:[45]\d/.test(goal), goal);
  const sid = await ann.ev(`new URLSearchParams(location.search).get("session_id")`), slot = (await until(ann, SEE, "ann's ship")).me;
  const bob = await open("bob", home + "/games/nexin-nebula"); await signIn(bob, "Bob"); await until(bob, button("Join"), "join"); await inGame(bob);
  await until(bob, `${board}.includes("Ann")`, "Ann on the scoreboard");
  const count = async () => { const d = await (await fetch(`${home}/api/v2/games/nexin-nebula`)).json(); return d.sessions.find((x) => x.session_id === sid)?.players.count; };
  for (let i = 0; i < 60 && (await count()) !== 2; i++) await sleep(200);
  check("the launcher counts both", (await count()) === 2, await count());
  const leave = async (how, go) => { // seconds until Bob's scoreboard and the launcher's count say so
    const t0 = Date.now(); let seat = null, seen = null; await go();
    while (Date.now() - t0 < 70000 && (seat === null || seen === null)) { if (seat === null && !(await bob.ev(board)).includes("Ann")) seat = (Date.now() - t0) / 1000; if (seen === null && (await count()) === 1) seen = (Date.now() - t0) / 1000; await sleep(40); }
    const names = await bob.ev(board); check(`${how}: a bot has the seat within 2 s`, seat !== null && seat < 2 && names.filter(Boolean).length === 12, `${seat?.toFixed(2)} s`);
    check(`${how}: the launcher counts one less at its next status report`, seen !== null && seen < 8, `${seen?.toFixed(1)} s`);
    await until(ann, `location.port === "${P.launcher}" && document.body.innerText.includes("Nexin Nebula")`, "the launcher");
  };
  const back = async (how, go, was = async () => {}) => { // in the same match, at the same ship, able to play
    const t0 = Date.now(); await go(); await sleep(150); await was(); await inGame(ann); const s2 = (Date.now() - t0) / 1000, e = await until(ann, SEE, "ann's ship");
    await until(bob, `${board}.includes("Ann")`, "Ann back on the scoreboard");
    const at = await ann.ev(`new URLSearchParams(location.search).get("session_id")`), word = await ann.ev(status), views = await ann.ev("window.__nebula.views"); await sleep(1000);
    check(`${how}: back in the same match, team and ship`, at === sid && e.me === slot && word === "playing as Ann" && (await ann.ev("window.__nebula.views")) > views + 5, `${s2.toFixed(1)} s, ship ${slot} -> ${e.me}, ${word}`);
  };
  const guard = () => sleep(31000), kept = () => ann.ev(`sessionStorage.kept || "0"`); // one automatic way back per 30 s and tab
  await ann.fire(true, 700, 300); await ann.fire(false, 700, 300); await sleep(500);
  await leave("another address in the same tab", () => ann.S("Page.navigate", { url: home + "/" }));
  await back("the back button", () => ann.ev("void history.back()")); check("the back button showed the kept page (bfcache)", (await kept()) !== "0", await kept());
  await guard(); await ann.shot("leave-back.png");
  const at = await ann.ev(`(() => { const r = [...document.querySelectorAll(".top a")].find((a) => /Launcher/.test(a.textContent)).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await leave("the Launcher button", async () => { await ann.aim(...at); await ann.fire(true, ...at); await ann.fire(false, ...at); });
  await back("the back button again", () => ann.ev("void history.back()"));
  await guard(); const docked = `/launches you/.test(document.querySelector(".sk-pen").textContent)`, pose = `(() => { const m = window.__nebula.me; return [m.x, m.y].map(Math.round).join(); })()`;
  await until(ann, docked, "her ship in the dock", 200); await sleep(500); const berth = await ann.ev(pose); await back("a reload", () => ann.S("Page.reload"));
  check("a reload in the dock finds the ship still in the dock, with its shop", (await ann.ev(docked)) && (await ann.ev(pose)) === berth && (await ann.ev(`getComputedStyle(document.querySelector(".neb-shop-hint")).display !== "none"`)), `${berth} -> ${await ann.ev(pose)}`);
} catch (e) { bad = e; }
if (bad) check("the walk through", false, String(bad.message ?? bad).slice(0, 900));
// the library's notice, Vite's own socket (not in a build), and the browser saying it asked nothing on a page nobody touched
const real = errors.filter((e) => !/React Router Future Flag|\/\?token=\S+' failed: Page entered Back-Forward Cache|Blocked attempt to show a 'beforeunload'/.test(e));
check("no console or server errors", !real.length, [...new Set(real)].join("\n").slice(0, 3000)); console.log(`${dialogs} leave prompts answered`);
await send("Browser.close").catch(() => {}); process.exit(passed.every(Boolean) ? 0 : 1);
