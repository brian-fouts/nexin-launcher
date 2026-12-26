#!/usr/bin/env node
// Every arcade game starts in a browser that blocks the game site's storage (Chrome's own "block cookies and site data" setting, for
// that site only: the launcher keeps your name there), through the real launcher (nebula-stack.mjs). Then a reload, which can't go back
// in by itself but says so, and Een's results when nobody won: said once.
//   POSTGRES_HOST=... POSTGRES_PORT=... node scripts/nebula-storage.mjs <out dir> --python <arcade python> --mm-python <matchmaker python> [--games Een,Chonk_Sticks] [--allowed: storage as usual, to compare]
import { sleep } from "./nebula-browser.mjs";
import { stack, standIn, underHarness } from "./nebula-stack.mjs";
underHarness("8m");
const args = process.argv.slice(2), out = args.shift(), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const GAMES = { "Nexin Nebula": "nexin-nebula", Een: "een", "Chonk Sticks": "chonk-sticks", "Of Fire and Fang": "of-fire-and-fang", "Castle Squabble": "castle-squabble", "Capture the Flag": "capture-the-flag", "Skimmer Skirmish": "skimmer-skirmish",
  "Bling My Grunt": "bling-my-grunt", "Bounty Hunters": "bounty-hunters", "Ice Shenanigans": "ice-shenanigans", "Polar Pickup": "polar-pickup", "Shroom World": "shroom-world" };
const names = opt("games", "").replaceAll("_", " ").split(",").filter(Boolean), games = names.length ? names : Object.keys(GAMES);
const errors = [], passed = [], check = (what, ok, more = "") => { passed.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${what}${more !== "" ? `: ${more}` : ""}`); };
let say = null, ports = null; const { paused, intercept } = standIn(() => ({ send: say, P: ports }), errors);
const onEvent = (m) => { if (m.method === "Page.javascriptDialogOpening") void say?.("Page.handleJavaScriptDialog", { accept: true }, m.sessionId); else if (m.method === "Fetch.requestPaused") void paused(m); };
const { P, open, send, home, until, button, signIn } = await stack({ out, teams: "2", tag: "storage", opt, errors, onEvent, rehearse: { EEN_NO_PLAY: "15" }, also: games.filter((g) => g !== "Nexin Nebula"),
  prefs: (P) => args.includes("--allowed") ? null : ({ profile: { content_settings: { exceptions: { cookies: { [`http://localhost:${P.game},*`]: { setting: 2 } } } } } }) }); say = send; ports = P;
const BLOCKED = `["localStorage", "sessionStorage"].map((k) => { try { void window[k]; return "open"; } catch (e) { return e.name; } }).join()`;
try {
  for (const g of games) { errors.length = 0; const p = await open(g, "about:blank", null); await intercept(p); await p.S("Page.navigate", { url: `${home}/games/${GAMES[g]}` }); try { // a person each: nobody may have more than 2 games on
    await signIn(p, "Ann");
    await until(p, button("Create game"), "create"); await until(p, button("Create"), "create button");
    // a click every 1.2 s (the matchmaker counts requests): Start, and after each one it refuses one more bot, across from you
    for (let i = 0; i < 30 && (await p.ev("location.port").catch(() => "")) !== String(P.game); i++) { await sleep(1200);
      await p.ev(`(() => { const all = [...document.querySelectorAll("button")].filter((x) => !x.disabled), b = all.find((x) => x.dataset.testid === "start"), bot = all.filter((x) => x.textContent.trim() === "Add bot").pop(); (${i % 2} ? bot : b ?? bot)?.click(); })()`).catch(() => ""); }
    await until(p, `location.port === "${P.game}"`, "the game page", 10); await sleep(500); const how = await p.ev(BLOCKED); check(`${g}: its storage is blocked`, how === "SecurityError,SecurityError", how);
    const on = await until(p, `!!document.querySelector(".stage canvas") && document.querySelector(".overlay")?.classList.contains("hidden")`, "in the match", 45).catch(() => false); await sleep(1500); await p.shot(`${GAMES[g]}.png`);
    check(`${g}: the match is on`, on, await p.ev(`document.querySelector(".top .status")?.textContent ?? "a blank page"`));
    if (on && g === "Een") { await until(p, `/Game over/.test(document.querySelector(".overlay").textContent)`, "the end", 60); await sleep(300); const t = await p.ev(`document.querySelector(".overlay").innerText`); await p.shot("een-nobody.png");
      check("Een: nobody won, said once above one table", t.split("Nobody won: no card was played for 5 minutes").length === 2 && (await p.ev(`document.querySelectorAll(".summary table").length + "," + document.querySelectorAll(".summary h2").length`)) === "1,0", t.replace(/\s+/g, " ").slice(0, 200)); }
    else if (on) { await p.ev(`document.querySelector(".top button").click()`); check(`${g}: the sound button works`, /off|\u{1F507}/iu.test(await p.ev(`document.querySelector(".top button").textContent`)), await p.ev(`document.querySelector(".top button").textContent`)); }
    if (on && g === "Nexin Nebula") { await p.S("Page.reload"); await sleep(4000); const t = (await p.ev("document.body.innerText")) ?? ""; check(`${g}: after a reload the page says where to go`, /Couldn't get you back/.test(t), t.replace(/\s+/g, " ").slice(0, 160));
      const back = `document.querySelector(".status a")`; await sleep(2000); check(`${g}: the page waits for a click, which leads back in`, (await p.ev(`location.port`)) === String(P.game) && /\/rejoin\/[0-9a-f-]{36}#click$/.test(await p.ev(`${back}.href`)) && (await p.ev(`${back}.click()`), await until(p, `location.port === "${P.game}" && /playing as Ann/.test(document.querySelector(".top .status")?.textContent ?? "")`, "back in by the link", 30))); }
    const real = errors.filter((e) => !e.includes(`localhost:${P.launcher}/api/`) && /* the launcher answered a click too early */ !/React Router Future Flag|Back-Forward Cache|ws proxy|closed protocol|art failed to load|THREE\.\S+ .*(removed|renamed)|Blocked attempt to show/.test(e)); check(`${g}: no errors`, !real.length, [...new Set(real)].join("\n").slice(0, 900));
  } catch (e) { check(g, false, String(e.message ?? e).slice(0, 500)); } await p.close(); }
} catch (e) { check("the walk through", false, String(e.message ?? e).slice(0, 900)); }
await send("Browser.close").catch(() => {}); process.exit(passed.every(Boolean) ? 0 : 1);
