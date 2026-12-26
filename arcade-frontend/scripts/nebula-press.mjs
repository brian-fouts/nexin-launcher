#!/usr/bin/env node
// Your first thrust press always counts in Nexin Nebula, in a real browser through the real launcher (nebula-stack.mjs) on a line
// with a 190 ms ping: W tapped (30 and 300 ms) or held, on the loading screen and 0 to 300 ms after the match appears, in a fresh
// match, its rematch and a running match. A few people side by side (more only on an idle Mac).
//   POSTGRES_HOST=... POSTGRES_PORT=... node scripts/nebula-press.mjs <out dir> --python <arcade python> --mm-python <matchmaker python> [--at-once 3] [--people 18]
import { sleep } from "./nebula-browser.mjs";
import { stack, underHarness } from "./nebula-stack.mjs";
underHarness("12m");
const args = process.argv.slice(2), out = args.shift(), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const errors = [], passed = [], check = (what, ok, more = "") => { passed.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${what}${more !== "" ? `: ${more}` : ""}`); };
let say = null; const onEvent = (m) => { if (m.method === "Page.javascriptDialogOpening") void say?.("Page.handleJavaScriptDialog", { accept: true }, m.sessionId); };
const { P, open, send, home, until, button, fill, field, signIn, inGame } = await stack({ out, teams: "2", tag: "press", opt, errors, onEvent, rehearse: { NEBULA_ENDS: "12" }, ping: 190 }); say = send;
const CASES = []; for (const at of [-1, 0, 15, 50, 100, 300]) for (const down of [30, 300, 0]) CASES.push({ at, down }); // at -1: on the loading screen; down 0: held
const AT_ONCE = Number(opt("at-once", 3)), COUNT = Number(opt("people", CASES.length)); // --people 6: a third of the cases
const name = (c) => `${c.down ? `a tap of ${c.down} ms` : "a held key"} ${c.at < 0 ? "while loading" : `${c.at} ms after the match appears`}`;
/** Runs in the page: presses at its moment in the nth match it opens, and notes where the ship is. */
const PRESS = (cases) => `(() => { if (location.port !== "${P.game}" || !/session_id/.test(location.search)) return; const n = Number(sessionStorage.nth ?? 0), c = ${JSON.stringify(cases)}[n]; if (!c) return;
  const w = window.__press = { from: null, shown: 0, at: 0, far: 0, most: 0, log: [] }, key = (type) => window.dispatchEvent(new KeyboardEvent(type, { code: "KeyW", key: "w" })), hit = () => { w.at = performance.now(); key("keydown"); if (c.down) setTimeout(() => key("keyup"), c.down); };
  const look = setInterval(() => { const o = document.querySelector(".overlay"), q = window.__nebula; if (!o) return; if (c.at < 0 && !w.at && o.querySelector(".card")) hit();
    if (q && q.frames > 0 && q.me.x) { w.from ??= [q.me.x, q.me.y]; w.far = Math.hypot(q.me.x - w.from[0], q.me.y - w.from[1]); w.most = Math.max(w.most, w.far); const say = document.querySelector(".neb-say")?.textContent ?? "", line = say.replace(/\\d+/g, "#"); if (w.last !== line) { w.last = line; w.log.push(Math.round(performance.now() - (w.at || 0)) + " ms: " + say.slice(0, 40)); } }
    if (!w.shown && q?.ready && q.frames > 0 && o.classList.contains("hidden")) { w.shown = performance.now(); sessionStorage.nth = n + 1; if (c.at >= 0) setTimeout(hit, c.at); else if (!w.at) hit(); } }, 2); })()`;
let starts = 0;
/** At most 10 a minute, as the matchmaker allows from one address (new names, new games). */
const tenAMinute = () => { const last = []; return async () => { const at = Math.max(Date.now(), last.length < 10 ? 0 : last[last.length - 10] + 62000); last.push(at); await sleep(at - Date.now()); }; };
const mayCreate = tenAMinute(), maySign = tenAMinute(); void maySign(); // the host
/** Out of the dock on the server too: under way and staying so for 1.5 s (a launch only this page believed in goes back to its berth). Up to
 *  45 s, for a slow Mac; nothing is pressed again, so a lost press stays lost. */
const judge = async (p, where, c, match = "") => {
  await until(p, `window.__press?.at > 0 && window.__press.shown > 0${match}`, `${where}, ${name(c)}`, 60); starts++;
  const look = () => p.ev(`({ ...window.__press, say: document.querySelector(".neb-say").textContent, ping: document.body.innerText.match(/(\\d+) ms/)?.[1] })`), away = (w) => w.far > 20 && !/launches you|Docks open/.test(w.say);
  let w, good = 0; const t0 = Date.now(); for (await sleep(1000); good < 4 && Date.now() - t0 < 45000; await sleep(500)) good = away(w = await look()) ? good + 1 : 0;
  check(`${where}: ${name(c)} launches`, good >= 4, `${Math.round(w.far)} px at a ping of ${w.ping} ms, at most ${Math.round(w.most)}; ${w.log.join(" | ")}`);
};
const create = async (p, kills) => { await mayCreate(); await until(p, button("Create game"), "create"); await until(p, `!!(${field("Teams")})`, "the form"); await p.ev(fill(field("Team kills"), String(kills))); await sleep(300); await until(p, button("Create"), "create button");
  await until(p, `(() => { const b = document.querySelector("[data-testid=start]"); if (location.port === "${P.game}") return true; if (b && !b.disabled) b.click(); return false; })()`, "start alone", 60); };
let bad = null;
try {
  const host = await open("host", home + "/games/nexin-nebula"); await signIn(host, "Host"); await create(host, 200); await inGame(host); await host.key("d", true); await sleep(600); await host.key("d", false);
  // a new person per case (whoever comes back to a match they left waits, or still flies), some at once; each then plays a match of
  // their own and its rematch, once the others have left the running match (or Join might find those)
  const page = home + "/games/nexin-nebula", sid = `new URLSearchParams(location.search).get("session_id")`;
  for (let from = 0; from < COUNT; from += AT_ONCE) {
    const pages = [], all = (one) => Promise.all(CASES.slice(from, Math.min(from + AT_ONCE, COUNT)).map(async (_, k) => { const i = from + k; try { await one(i, [0, 5, 10].map((n) => CASES[(i + n) % CASES.length])); } catch (e) { check(`person ${i}`, false, String(e.message ?? e).slice(0, 300)); } }));
    await all(async (i, c) => { const p = pages[i] = await open(`P${i}`, "about:blank"); await p.S("Page.addScriptToEvaluateOnNewDocument", { source: PRESS(c) }); await maySign(); await p.S("Page.navigate", { url: page }); await signIn(p, `Pilot${i}`);
      await until(p, button("Join"), "join"); await judge(p, "a running match", c[0]); await p.S("Page.navigate", { url: page }); });
    await all(async (i, c) => { const p = pages[i]; await create(p, 20); await judge(p, "a fresh match", c[1]); const first = await p.ev(sid);
      await until(p, button("Rematch"), "the rematch button", 90); await judge(p, "a rematch", c[2], ` && ${sid} !== "${first}"`); });
    await Promise.all(pages.map((p) => p?.close()));
  }
} catch (e) { bad = e; }
if (bad) check("the walk through", false, String(bad.message ?? bad).slice(0, 900)); check("enough starts", starts === 3 * COUNT, starts);
const real = errors.filter((e) => !/React Router Future Flag|Page entered Back-Forward Cache|ws proxy (socket )?error|Blocked attempt to show a 'beforeunload'|Attempt to send on a closed protocol/.test(e)); check("no console or server errors", !real.length, [...new Set(real)].join("\n").slice(0, 2500));
await send("Browser.close").catch(() => {}); process.exit(passed.every(Boolean) ? 0 : 1);
