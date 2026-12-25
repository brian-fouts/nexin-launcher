#!/usr/bin/env node
// Nexin Nebula's garage through the real launcher (nebula-stack.mjs): Ann signs in, starts a match, earns gold, buys an engine
// step in her dock, dies (half of the unspent gold goes) with a key still down, shops with it, launches with a new press, leaves, and comes back to her own ship with its gold and parts.
//   POSTGRES_HOST=... POSTGRES_PORT=... node scripts/nebula-garage.mjs <out dir> --python <arcade python> --mm-python <matchmaker python>
// --pay-twice: the server gives your gold again when you come back: "nothing came in twice" must then fail.
import { sleep, steer } from "./nebula-browser.mjs";
import { stack, underHarness } from "./nebula-stack.mjs";
underHarness("10m");
const args = process.argv.slice(2), out = args.shift(), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const errors = [], passed = [], check = (what, ok, more = "") => { passed.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${what}${more !== "" ? `: ${more}` : ""}`); };
let say = null; // leaving asks "Leave site?": yes
const onEvent = (m) => { if (m.method === "Page.javascriptDialogOpening") void say?.("Page.handleJavaScriptDialog", { accept: true }, m.sessionId); };
const { P, open, send, home, SEE, until, button, fill, field, signIn, inGame, board, status, ledger } = await stack({ out, teams: "2", tag: "garage", opt, errors, onEvent, rehearse: args.includes("--pay-twice") ? { NEBULA_PAY_TWICE: "1" } : {} }); say = send;
// what the page shows: gold, hull, each part's step, whether you are out, the shop, the hint
const HUD = `(() => { const t = (s) => document.querySelector(s)?.textContent ?? ""; return { gold: Number(t(".hud-res-gold b")), hull: Number(t(".neb-meter.hull > span").split("/")[0]), parts: [...document.querySelectorAll(".neb-part")].map((e) => Number((e.title.match(/\\d/) ?? [0])[0])), back: /Back in \\d/.test(t(".sk-pen")), pen: t(".sk-pen"), shop: !document.querySelector(".shop")?.hidden, hint: getComputedStyle(document.querySelector(".neb-shop-hint")).display !== "none" }; })()`;
const cell = (name) => `(() => { const r = [...document.querySelectorAll(".shop-cell")].find((e) => e.getAttribute("aria-label")?.startsWith(${JSON.stringify(name)})).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`;
let bad = null;
try {
  const ann = await open("ann", home + "/games/nexin-nebula"); await signIn(ann, "Ann"); await until(ann, button("Create game"), "create"); await until(ann, `!!(${field("Teams")})`, "the form");
  await ann.ev(fill(field("Team kills"), "200")); await sleep(300); await until(ann, button("Create"), "create button");
  await until(ann, `(() => { const b = document.querySelector("[data-testid=start]"); if (location.port === "${P.game}") return true; if (b && !b.disabled) b.click(); return false; })()`, "start alone"); await inGame(ann);
  const sid = await ann.ev(`new URLSearchParams(location.search).get("session_id")`), slot = (await until(ann, SEE, "ann's ship")).me, start = await ann.ev(HUD);
  check("the shop stays shut by itself, its hint shows in the dock", !start.shop && start.hint, `${start.gold} gold`);
  const came = Date.now(); let shut = start; // she only shops, so the docks open by themselves after a minute; the mouse says she is there
  while (/Docks open/.test(shut.pen) && Date.now() - came < 90000) { await ann.aim(700 + ((Date.now() - came) % 90), 300); await sleep(500); shut = await ann.ev(HUD); }
  const t0 = Date.now(); check("nobody pressed: the docks open after a minute, with no gold paid until then", t0 - came > 50000 && t0 - came < 63000 && shut.gold - start.gold < 5 && /launches you/.test(shut.pen), `${Math.round((t0 - came) / 1000)} s, ${start.gold} -> ${shut.gold} gold`);
  await until(ann, `(${HUD}).gold >= 200`, "200 gold", 40); const secs = (Date.now() - t0) / 1000, rich = await ann.ev(HUD);
  check("gold comes in: the first part within a minute", rich.gold >= 200 && secs < 60, `${start.gold} -> ${rich.gold} in ${secs.toFixed(0)} s`);
  await ann.key("b", true); await ann.key("b", false); await sleep(300); check("B opens the shop", (await ann.ev(HUD)).shop); const [x, y] = await ann.ev(cell("Engine")); await ann.aim(x, y); await sleep(200); await ann.shot("garage-shop.png");
  await ann.fire(true, x, y); await ann.fire(false, x, y); await sleep(500); const got = await ann.ev(HUD);
  check("a click buys engine step 1 for 200 gold", got.parts[0] === 1 && Math.abs(got.gold - (rich.gold - 200)) < 12, `${rich.gold} -> ${got.gold}, parts ${got.parts}`); await ann.key("b", true); await ann.key("b", false); await sleep(200);
  const pose = `(() => { const m = window.__nebula.me; return [m.x, m.y]; })()`, moved = (a, b) => Math.round(Math.hypot(a[0] - b[0], a[1] - b[1])), was = await ann.ev(pose);
  const again = () => ann.S("Input.dispatchKeyEvent", { type: "keyDown", autoRepeat: true, code: "KeyW", key: "w", windowsVirtualKeyCode: 87 });
  await ann.ev(`window.dispatchEvent(new Event("blur"))`); for (let i = 0; i < 10; i++) { await again(); await sleep(60); } await sleep(300); check("a key still down on the way back to the window doesn't launch", moved(was, await ann.ev(pose)) < 1); await ann.S("Input.dispatchKeyEvent", { type: "keyUp", code: "KeyW", key: "w", windowsVirtualKeyCode: 87 });
  await until(ann, `(${HUD}).gold >= 120`, "gold to lose", 60); // so half of it is plain to see
  let last = await ann.ev(HUD), dead = null; const t1 = Date.now();
  while (!dead && Date.now() - t1 < 240000) { const e = await ann.ev(SEE).catch(() => null); if (e?.end) break; await steer(ann, e, (Date.now() - t1) / 1000, "2"); const h = await ann.ev(HUD); if (h.back) dead = h; else last = h; }
  for (const k of "wasd") await ann.key(k, false); await ann.key("w", true); await ann.fire(false, 640, 300); // she goes on steering
  check("dying costs half of the unspent gold, and no part", dead && Math.abs(dead.gold - last.gold / 2) <= Math.max(3, last.gold * 0.02) && dead.parts[0] === 1, dead ? `${last.gold} -> ${dead.gold}, parts ${dead.parts}; "${dead.pen}"` : "never died"); await ann.shot("garage-dead.png");
  await until(ann, `!(${HUD}).back`, "the respawn"); await sleep(2500);
  const spot = `(() => { const m = window.__nebula.me; return [m.x, m.y]; })()`, far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), s0 = await ann.ev(spot), kept = await ann.ev(HUD); await sleep(1500);
  check("a key held through death doesn't launch the new ship, and the hint says B", far(s0, await ann.ev(spot)) < 1 && kept.hint, kept.pen); await ann.shot("garage-held.png");
  await ann.key("b", true); await ann.key("b", false); await sleep(400); check("B opens the shop with the key still down", (await ann.ev(HUD)).shop); await ann.key("b", true); await ann.key("b", false);
  await ann.key("w", false); await sleep(600); const s1 = await ann.ev(spot); await ann.key("w", true); await sleep(700); const s2 = await ann.ev(spot); await ann.key("w", false);
  check("let go and pressed again, it launches", far(s0, s1) < 1 && far(s1, s2) > 60, `${Math.round(far(s1, s2))} px in 0.7 s`); const left = await ann.ev(HUD), had = ledger("Ann"), away = Date.now();
  await ann.S("Page.navigate", { url: home + "/games/nexin-nebula" }); await sleep(12000);
  await until(ann, `(() => { const b = [...document.querySelectorAll("button, a")].find((x) => /^(Join|Rejoin|Back to your game|Rejoin game)$/i.test(x.textContent.trim()) && !x.disabled); if (!b) return false; b.click(); return true; })()`, "a way back in"); await inGame(ann); await sleep(700);
  const back = await ann.ev(HUD), gone = (Date.now() - away) / 1000, e = await until(ann, SEE, "ann's ship");
  check("comes back to her own ship in the dock, with its gold and parts", (await ann.ev(`new URLSearchParams(location.search).get("session_id")`)) === sid && Math.floor(e.me / 6) === Math.floor(slot / 6) && back.parts[0] === 1 && back.gold >= left.gold / 2 && (await ann.ev(status)) === "playing as Ann" && (await ann.ev(board)).includes("Ann"), `ship ${slot} -> ${e.me}, ${left.gold} -> ${back.gold} gold after ${gone.toFixed(0)} s, parts ${back.parts}`);
  // the server's ledger: her income, every payment and every death, and one payment for each kill, assist, capture and broken part
  const a = ledger("Ann"); await sleep(400); const page = (await ann.ev(HUD)).gold; await sleep(400); const b = ledger("Ann"), fair = (l) => Math.abs(l.gold - l.should) < 1 && l.payments === l.earned;
  check("nothing came in twice while away", had && fair(had) && fair(a) && fair(b) && (b.deaths > a.deaths || (page >= a.gold - 1 && page <= b.gold + 1)), `the page says ${page}, the server ${Math.round(b.gold)}, by its ledger ${Math.round(b.should)}; ${b.payments - had.payments} payments for ${b.earned - had.earned} deeds while away`); await ann.shot("garage-back.png");
} catch (e) { bad = e; }
if (bad) check("the walk through", false, String(bad.message ?? bad).slice(0, 900));
const real = errors.filter((e) => !/React Router Future Flag|\/\?token=\S+' failed: Page entered Back-Forward Cache/.test(e)); // the library's notice; Vite's own socket (not in a build)
check("no console or server errors", !real.length, [...new Set(real)].join("\n").slice(0, 3000));
await send("Browser.close").catch(() => {}); process.exit(passed.every(Boolean) ? 0 : 1);
