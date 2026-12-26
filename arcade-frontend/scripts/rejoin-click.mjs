#!/usr/bin/env node
// One click on "Go back to your game" puts you back in your seat, in a real browser through the real launcher (nebula-stack.mjs) with a
// 190 ms ping: clicked 0.3, 1 and 3 s after the notice, and on "Connection lost."; nothing goes on without a click, also after Back and
// a reload. And how soon the launcher offers Rejoin after you leave.
//   POSTGRES_HOST=... POSTGRES_PORT=... node scripts/rejoin-click.mjs <out dir> --game Een --python <arcade python> --mm-python <matchmaker python>
import { sleep } from "./nebula-browser.mjs";
import { stack, standIn, underHarness } from "./nebula-stack.mjs";
underHarness("6m");
const args = process.argv.slice(2), out = args.shift(), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const game = opt("game", "Een").replaceAll("_", " "), slug = game.toLowerCase().replaceAll(" ", "-"), nebula = slug === "nexin-nebula";
const errors = [], passed = [], check = (what, ok, more = "") => { passed.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${what}${more !== "" ? `: ${more}` : ""}`); };
let send, P; const hellos = [], limited = [], asks = []; // hellos: { at, who } per line that got in; asks: when the launcher asked for "Your games"
const { paused, intercept } = standIn(() => ({ send, P }), errors);
const onEvent = (m) => {
  if (m.method === "Page.javascriptDialogOpening") return void send("Page.handleJavaScriptDialog", { accept: true }, m.sessionId);
  if (m.method === "Fetch.requestPaused") return void paused(m);
  if (m.method === "Network.responseReceived") { const { url, status } = m.params.response; if (status === 429) limited.push(new URL(url).pathname); if (url.endsWith("/me/sessions")) asks.push(Date.now()); return; }
  if (m.method !== "Network.webSocketFrameReceived" || m.params.response.opcode !== 1 || !/^\{"type": ?"hello"/.test(m.params.response.payloadData)) return;
  const f = JSON.parse(m.params.response.payloadData); hellos.push({ at: Date.now(), who: `${f.you.role} ${nebula ? "" : f.you.id}` });
};
const s = await stack({ out, teams: "2", tag: slug, opt, errors, onEvent, ping: 190, also: nebula ? [] : [game] }), { open, home, until, button, signIn, cut } = s; send = s.send; P = s.P;
try {
  const p = await open("ann", "about:blank", null); await intercept(p); await p.S("Network.enable");
  await p.S("Page.navigate", { url: `${home}/games/${slug}` }); await signIn(p, "Ann"); await until(p, button("Create game"), "create"); await until(p, button("Create"), "create button");
  for (let i = 0; i < 30 && (await p.ev("location.port").catch(() => "")) !== String(P.game); i++) { await sleep(1200);
    await p.ev(`(() => { const all = [...document.querySelectorAll("button")].filter((x) => !x.disabled), b = all.find((x) => x.dataset.testid === "start"), bot = all.filter((x) => x.textContent.trim() === "Add bot").pop(); (${i % 2} ? bot : b ?? bot)?.click(); })()`).catch(() => ""); }
  const back = (n, sec = 25) => (async () => { const t = Date.now(); while (hellos.length === n && Date.now() - t < sec * 1000) await sleep(20); return hellos.length > n ? hellos.at(-1).at : 0; })();
  await back(0, 40); if (!hellos.length) throw new Error("never got into the game"); await sleep(2500);
  const id = await p.ev(`new URLSearchParams(location.search).get("session_id")`), notice = (re) => until(p, `${re}.test(document.querySelector(".top .status")?.textContent ?? "") && !!document.querySelector(".status a")`, "the notice", 25);
  const click = async () => { const [x, y] = await p.ev(`(() => { const r = document.querySelector(".status a").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`); await p.fire(true, x, y); await p.fire(false, x, y); };
  const path = () => p.ev("location.port + location.pathname + location.hash").catch(() => "");
  // a reload goes back by itself once in 30 s; the one after it stops at the notice
  const stopAtNotice = async () => { for (let i = 0; i < 3; i++) { const n = hellos.length; await p.S("Page.reload"); for (let k = 0; k < 500 && hellos.length === n; k++) { if (await p.ev(`location.port === "${P.game}" && /Couldn't get you back/.test(document.querySelector(".top .status")?.textContent ?? "")`).catch(() => false)) return; await sleep(20); } await sleep(1200); } throw new Error("no notice"); };
  for (const after of [0.3, 1, 3]) {
    await stopAtNotice(); const n = hellos.length; await sleep(after * 1000); check(`${game}: stays at the notice until a click`, hellos.length === n);
    const t = Date.now(); await click(); const at = await back(n); await sleep(1500);
    check(`${game}: one click ${after} s after the notice, back in the same seat`, at && hellos.length === n + 1 && hellos.at(-1).who === hellos[0].who && (await path()).startsWith(`${P.game}/`), at ? `${((at - t) / 1000).toFixed(1)} s` : `stuck at ${await path()}: ${(await p.ev("document.body.innerText")).replace(/\s+/g, " ").slice(0, 200)}`);
  }
  // ------------------------------------------------ the line breaks
  { const n = hellos.length; cut(); await notice("/Connection lost/"); await sleep(1500); await p.shot(`${slug}-lost.png`); check(`${game}: Connection lost only offers the way back`, hellos.length === n && (await p.ev(`document.querySelector(".status a").hash`)) === "#click");
    const t = Date.now(); await click(); const at = await back(n); check(`${game}: one click on Connection lost, back in the same seat`, at && hellos.at(-1).who === hellos[0].who, `${((at - t) / 1000).toFixed(1)} s`); await sleep(1000); }
  // ------------------------------------------------ Back, a reload and the plain address: at most one hop, never round and round
  { const n = hellos.length; await p.ev("history.back()"); await sleep(7000); const one = hellos.length; await p.S("Page.navigate", { url: `${home}/rejoin/${id}` }); await sleep(6000); const two = hellos.length; await p.S("Page.reload"); await sleep(5000);
    check(`${game}: Back, the rejoin page and a reload of it never go round`, one - n <= 1 && two - one <= 1 && hellos.length === two && (await path()) === `${P.launcher}/rejoin/${id}`, `${one - n}, ${two - one}, ${hellos.length - two} hops; ends at ${await path()}`);
    const txt = await p.ev("document.body.innerText"); check(`${game}: and that page offers the way in`, nebula ? /Join/.test(txt) : /Rejoin/.test(txt) && !/\(playing\)/.test(txt), txt.replace(/\s+/g, " ").slice(0, 200)); await p.shot(`${slug}-row.png`);
    const k = hellos.length; await p.ev(button(nebula ? "Join" : "Rejoin")); check(`${game}: its button leads back in`, await back(k)); await sleep(1500); }
  // ------------------------------------------------ leaving on purpose: how soon Rejoin is offered (Nebula frees the seat: no row)
  if (!nebula) { const took = [], from = asks.length; for (let i = 0; i < 5; i++) { const n = hellos.length, t = Date.now(); await p.ev(`document.querySelector(".top a[href]").click()`);
      while (!(await p.ev(`location.port === "${P.launcher}" && [...document.querySelectorAll("[data-testid=my-game] button")].some((b) => b.textContent === "Rejoin")`).catch(() => false))) { if (Date.now() - t > 30000) throw new Error("no Rejoin"); await sleep(50); }
      took.push((Date.now() - t) / 1000); await sleep(i * 700); await p.ev(button("Rejoin")); await back(n); await sleep(1500 + i * 900); }
    check(`${game}: Rejoin soon after leaving`, Math.max(...took) < 8, `${took.map((x) => x.toFixed(1)).join(", ")} s; ${asks.length - from} questions to the launcher's server for 5 times`); }
  check(`${game}: no request was refused for coming too often`, !limited.length, limited.join(" "));
} catch (e) { check("the walk through", false, String(e.message ?? e).slice(0, 900)); }
const real = errors.filter((e) => !/React Router Future Flag|Back-Forward Cache|ws proxy|closed protocol|art failed to load|Blocked attempt to show|THREE\.\S+ .*(removed|renamed)/.test(e) && !e.includes(`localhost:${P.launcher}/api/`)); check(`${game}: no console or server errors`, !real.length, [...new Set(real)].join("\n").slice(0, 1500));
await send("Browser.close").catch(() => {}); process.exit(passed.every(Boolean) ? 0 : 1);
