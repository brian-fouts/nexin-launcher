#!/usr/bin/env node
// A reload brings you back to your seat in Een, in a real browser through the real launcher (nebula-stack.mjs): the same hand, and a turn
// that is yours still is. A second reload at once only offers the way back, for a click. Leaving by the Launcher link leaves, and the
// launcher's own Rejoin brings you back. What the server tells the page is read off its socket.
//   POSTGRES_HOST=... POSTGRES_PORT=... node scripts/een-rejoin.mjs <out dir> --python <arcade python> --mm-python <matchmaker python>
import { sleep } from "./nebula-browser.mjs";
import { stack, standIn, underHarness } from "./nebula-stack.mjs";
underHarness("6m");
const args = process.argv.slice(2), out = args.shift(), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const errors = [], passed = [], check = (what, ok, more = "") => { passed.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${what}${more !== "" ? `: ${more}` : ""}`); };
let send, P, now = null, lines = 0, ids = [], openAt = 0; // now: the last view; lines: sockets that said hello
const { paused, intercept } = standIn(() => ({ send, P }), errors);
const onEvent = (m) => {
  if (m.method === "Page.javascriptDialogOpening") return void send("Page.handleJavaScriptDialog", { accept: true }, m.sessionId);
  if (m.method === "Fetch.requestPaused") return void paused(m);
  if (m.method !== "Network.webSocketFrameReceived" || m.params.response.opcode !== 1) return;
  let f; try { f = JSON.parse(m.params.response.payloadData); } catch { return; }
  if (f.type === "hello") { lines++; ids.push(f.you.id + " " + f.you.role); openAt = Date.now(); now = null; } else if (f.type === "state" && f.g?.me) now = { ...f.g, phase: f.phase, at: Date.now() };
};
const s = await stack({ out, teams: "2", tag: "een", opt, errors, onEvent, also: ["Een"] }), { open, home, until, button, signIn } = s; send = s.send; P = s.P;
const wait = async (ok, what, sec = 60) => { for (let i = 0; i < sec * 20; i++) { if (now && ok(now)) return now; await sleep(50); } throw new Error(`${what}: ${JSON.stringify(now)?.slice(0, 500)}`); };
const hand = (g) => [...g.me.hand].sort().join(" "), mine = (g) => g.phase === "playing" && g.turn === g.me.id && g.left > 8 && !g.me.pick;
try {
  const p = await open("ann", "about:blank", null); await intercept(p); await p.S("Network.enable");
  await p.S("Page.navigate", { url: home + "/games/een" }); await signIn(p, "Ann"); await until(p, button("Create game"), "create"); await until(p, button("Create"), "create button");
  await until(p, `(() => { const b = document.querySelector("[data-testid=start]"); if (location.port === "${P.game}") return true; if (b && !b.disabled) b.click(); return false; })()`, "start alone");
  const at = () => p.ev(`location.port + " " + (new URLSearchParams(location.search).get("session_id") ?? "")`), press = async (t) => { const [x, y] = await until(p, `(() => { const e = [...document.querySelectorAll("*")].find((x) => !x.children.length && x.textContent.trim() === ${JSON.stringify(t)} && x.getClientRects().length); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`, t); await p.fire(true, x, y); await p.fire(false, x, y); };
  // ------------------------------------------------ a reload in your own turn
  const a = await wait(mine, "her turn"), where = await at(), n = lines; const t0 = Date.now(); void p.S("Page.reload");
  while (lines === n && Date.now() - t0 < 30000) await sleep(20);
  const b = await wait((g) => g.phase === "playing", "back in play", 20), away = (openAt - t0) / 1000;
  check("a reload in her turn: back in the same match and seat", (await at()) === where && ids.at(-1) === ids[0] && b.me.id === a.me.id, `${away.toFixed(1)} s without a line; ${ids.join(", ")}`);
  check("within 5 s: the same hand, the same card on the table, still her turn", away < 5 && hand(b) === hand(a) && b.top === a.top && b.turn === a.me.id && b.left > 8, `${hand(b)}, ${b.left} s left`);
  await until(p, `document.querySelector(".overlay")?.classList.contains("hidden")`, "the table"); await sleep(1500); await p.shot("een-back.png");
  check("nothing was drawn or played for her", hand(now) === hand(a) && now.turn === a.me.id);
  await press("Draw"); const d = await wait((g) => g.me.hand.length === a.me.hand.length + Math.max(1, a.stack), "her own draw", 10); check("and she plays on: Draw draws", d.me.hand.length > a.me.hand.length, `${a.me.hand.length} -> ${d.me.hand.length} cards`);
  // ------------------------------------------------ again at once: only a click goes back
  const c = await wait((g) => g.turn !== g.me.id || mine(g), "a quiet moment"), m = lines; void p.S("Page.reload"); await until(p, `/Couldn't get you back/.test(document.querySelector(".status")?.textContent ?? "")`, "the notice"); await sleep(3000);
  const link = await p.ev(`document.querySelector(".status a").getAttribute("href") + " " + document.querySelector(".status a").textContent`);
  check("a second reload at once stays put and offers the way back", lines === m && (await at()) === where && link === `https://matchmaker.loki-console.com/rejoin/${where.split(" ")[1]} Go back to your game`, link); await p.shot("een-notice.png");
  await press("Go back to your game"); await until(p, `location.port === "${P.launcher}" && /rejoin/.test(location.pathname)`, "the launcher's rejoin page"); await sleep(800);
  await p.ev(button("Rejoin")); // the launcher sent this tab back less than 30 s ago, so it asks for a click too
  await until(p, `location.port === "${P.game}"`, "the game again"); const e = await wait((g) => g.phase === "playing", "back after the click", 20);
  check("the click leads back to her seat with her cards", (await at()) === where && ids.at(-1) === ids[0] && c.me.hand.every((x) => e.me.hand.includes(x)), `${hand(c)} -> ${hand(e)}`);
  // ------------------------------------------------ leaving on purpose, and the launcher's Rejoin
  const f = await wait(() => true, "a view"), k = lines, t1 = Date.now(); await p.ev(`document.querySelector(".top a[href]").click()`); await until(p, `location.port === "${P.launcher}"`, "the launcher"); await sleep(4000);
  check("the Launcher link leaves, and nothing brings her back", lines === k && (await at()).startsWith(String(P.launcher)));
  await p.S("Page.navigate", { url: home + "/" }); await until(p, button("Rejoin"), "Rejoin under Your games", 30); const offered = (Date.now() - t1) / 1000; check("the launcher offers Rejoin soon after she left", offered < 15, `${offered.toFixed(1)} s, 4 of them this script waiting`); await until(p, `location.port === "${P.game}"`, "the game by Rejoin"); const g = await wait((x) => x.phase === "playing", "back by Rejoin", 20);
  check("the launcher's Rejoin: the same seat, every card she had", ids.at(-1) === ids[0] && f.me.hand.every((x) => g.me.hand.includes(x)), `${hand(f)} -> ${hand(g)}${g.me.msg ? `, "${g.me.msg}"` : ""}`);
  // ------------------------------------------------ and the browser's back button after leaving
  const h = lines, more = now; await sleep(31000); await p.ev(`document.querySelector(".top a[href]").click()`); await until(p, `location.port === "${P.launcher}"`, "the launcher again"); await sleep(1000); await p.ev("history.back()");
  while (lines === h && Date.now() - t1 < 120000) await sleep(100); const z = await wait((x) => x.phase === "playing", "back by the back button", 20); await until(p, `location.port === "${P.game}"`, "the game by the back button");
  check("the back button brings her back to her seat too", ids.at(-1) === ids[0] && more.me.hand.every((x) => z.me.hand.includes(x)), `${hand(more)} -> ${hand(z)}`);
} catch (e) { check("the walk through", false, String(e.message ?? e).slice(0, 900)); }
const real = errors.filter((e) => !/React Router Future Flag|Back-Forward Cache|ws proxy|closed protocol|Blocked attempt to show/.test(e)); check("no console or server errors", !real.length, [...new Set(real)].join("\n").slice(0, 2000));
await send("Browser.close").catch(() => {}); process.exit(passed.every(Boolean) ? 0 : 1);
