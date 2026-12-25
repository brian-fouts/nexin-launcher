#!/usr/bin/env node
// Nobody flies a person's ship in Nexin Nebula, in a real browser through the real launcher (nebula-stack.mjs): Ann launches and
// lets go of everything for over a minute, Bob sits in his dock all that time. Then Ann goes away and comes back to her own things.
//   POSTGRES_HOST=... POSTGRES_PORT=... node scripts/nebula-idle.mjs <out dir> --python <arcade python> --mm-python <matchmaker python>
import { sleep } from "./nebula-browser.mjs";
import { stack, underHarness } from "./nebula-stack.mjs";
underHarness("6m");
const args = process.argv.slice(2), out = args.shift(), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const errors = [], passed = [], check = (what, ok, more = "") => { passed.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${what}${more !== "" ? `: ${more}` : ""}`); };
let say = null; const onEvent = (m) => { if (m.method === "Page.javascriptDialogOpening") void say?.("Page.handleJavaScriptDialog", { accept: true }, m.sessionId); };
const { P, open, send, home, until, button, field, signIn, inGame, board, ledger } = await stack({ out, teams: "2", tag: "idle", opt, errors, onEvent, rehearse: {} }); say = send;
// the server's word on a ship, and the page's on what it tells you
const look = async (p, name) => { const m = ledger(name) ?? {}; return { ...m, v: Math.hypot(m.vx, m.vy), line: await p.ev(`document.querySelector(".sk-pen").textContent`) }; };
let bad = null;
try {
  const ann = await open("ann", home + "/games/nexin-nebula"); await signIn(ann, "Ann"); await until(ann, button("Create game"), "create"); await until(ann, `!!(${field("Teams")})`, "the form"); await sleep(300); await until(ann, button("Create"), "create button");
  await until(ann, `(() => { const b = document.querySelector("[data-testid=start]"); if (location.port === "${P.game}") return true; if (b && !b.disabled) b.click(); return false; })()`, "start alone"); await inGame(ann); await sleep(500);
  await ann.key("w", true); await sleep(400); await ann.key("w", false);
  const bob = await open("bob", home + "/games/nexin-nebula"); await signIn(bob, "Bob"); await until(bob, button("Join"), "join"); await inGame(bob); await sleep(500);
  await sleep(300); if ((await look(ann, "Ann")).st !== "flying") { await ann.key("w", true); await sleep(400); await ann.key("w", false); }
  await sleep(700); const a0 = await look(ann, "Ann"), b0 = await look(bob, "Bob"), g0 = ledger("Ann"); check("Ann flies, Bob is in his dock", a0.st === "flying" && b0.st === "docked", `${a0.st}, ${b0.st}`);
  let v = a0.v, turned = 0, faster = 0, launched = 0, was = a0, bobMoved = 0, words = 0, flown = 0; const t0 = Date.now();
  while (Date.now() - t0 < 70000) { await sleep(500); const a = await look(ann, "Ann"), b = await look(bob, "Bob");
    if (a.st === "flying" && was.st === "flying") { flown++; if (Math.abs(a.aim - was.aim) > 1e-3) turned++; if (a.v > v + 1) faster++; v = a.v; } if (a.st === "flying" && was.st !== "flying") launched++;
    if (b.st !== "docked" || Math.hypot(b.x - b0.x, b.y - b0.y) > 0.5) bobMoved++; if (/bot flies/i.test(a.line + b.line)) words++; was = a; }
  const g1 = ledger("Ann"), b1 = ledger("Bob"); await ann.shot("idle-ann.png"); await bob.shot("idle-bob.png");
  check("70 s without a key in flight: nothing turned, pushed or launched her ship", flown > 5 && !turned && !faster && !launched, `${(flown / 2).toFixed(0)} s in flight, then ${was.st}; ${turned} turns, ${faster} pushes, ${launched} launches`);
  check("70 s in the dock: Bob's ship never left it", !bobMoved && b1.cls === "scout" && Math.abs(b1.gold - b1.should) < 1, `${Math.round(b1.gold)} gold, nothing bought`);
  check("no gold of hers was spent", Math.abs(g1.gold - g1.should) < 1 && g1.gun === g0.gun, `${Math.round(g1.gold)} gold`); check("no bot line in the HUD", !words);
  await bob.key("d", true); await sleep(700); await bob.key("d", false); await sleep(400); check("Bob's own press launches him", (await look(bob, "Bob")).st === "flying");
  const left = ledger("Ann"); await ann.S("Page.navigate", { url: home + "/games/nexin-nebula" }); await sleep(3000); check("a moment later her seat is still hers", (await bob.ev(board)).includes("Ann"));
  await sleep(10000); const names = await bob.ev(board); check("then a bot of its own has the seat", !names.includes("Ann") && names.filter(Boolean).length === 12);
  await until(ann, `(() => { const b = [...document.querySelectorAll("button, a")].find((x) => /^(Join|Rejoin|Back to your game|Rejoin game)$/i.test(x.textContent.trim()) && !x.disabled); if (!b) return false; b.click(); return true; })()`, "a way back in"); await inGame(ann); await sleep(700);
  const out5 = await look(ann, "Ann"); check("she left in flight, so the HUD counts down as after a death", out5.st === "dead" && /^Back in [1-5] s\./.test(out5.line), out5.line); await ann.shot("idle-back.png"); await sleep(5500);
  const back = await look(ann, "Ann"), g2 = ledger("Ann"); check("then she is in the dock, with her own gold", back.st === "docked" && /launches you/.test(back.line) && Math.abs(g2.gold - g2.should) < 1 && g2.gold >= left.gold / 2 - 1 && g2.gold < left.gold + 120, `${Math.round(left.gold)} -> ${Math.round(g2.gold)} gold`);
} catch (e) { bad = e; }
if (bad) check("the walk through", false, String(bad.message ?? bad).slice(0, 900));
const real = errors.filter((e) => !/React Router Future Flag|\/\?token=\S+' failed: Page entered Back-Forward Cache/.test(e)); check("no console or server errors", !real.length, [...new Set(real)].join("\n").slice(0, 3000));
await send("Browser.close").catch(() => {}); process.exit(passed.every(Boolean) ? 0 : 1);
