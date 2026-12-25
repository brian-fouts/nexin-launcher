#!/usr/bin/env node
// The start of a Nexin Nebula match in a real browser through the real launcher (nebula-stack.mjs): the docks stay shut until
// everybody is ready. Alone Cat's first press opens them; Ann and Bob wait for each other, and read in the HUD what they wait for.
//   POSTGRES_HOST=... POSTGRES_PORT=... node scripts/nebula-start.mjs <out dir> --python <arcade python> --mm-python <matchmaker python>
import { sleep } from "./nebula-browser.mjs";
import { stack, underHarness } from "./nebula-stack.mjs";
underHarness("6m");
const args = process.argv.slice(2), out = args.shift(), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const errors = [], passed = [], check = (what, ok, more = "") => { passed.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${what}${more !== "" ? `: ${more}` : ""}`); };
const { P, open, send, home, until, button, field, signIn, inGame } = await stack({ out, teams: "2", tag: "start", opt, errors });
const pen = (p) => p.ev(`document.querySelector(".neb-say").textContent`), clock = (p) => p.ev(`document.querySelector(".hud-goal").textContent`);
const at = (p) => p.ev(`(() => { const m = window.__nebula.me; return [m.x, m.y]; })()`), gone = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const create = async (p, name) => {
  await p.S("Page.navigate", { url: home + "/games/nexin-nebula" }); await signIn(p, name); await until(p, button("Create game"), "create"); await until(p, `!!(${field("Teams")})`, "the form"); await sleep(300);
  await until(p, button("Create"), "create button"); await until(p, `(() => { const b = document.querySelector("[data-testid=start]"); if (location.port === "${P.game}") return true; if (b && !b.disabled) b.click(); return false; })()`, "start alone"); await inGame(p);
};
/** The words lie inside the bottom panel, whole. */
const fits = (p) => p.ev(`(() => { const e = document.querySelector(".neb-say"), r = e.getBoundingClientRect(), b = document.querySelector(".neb-bar").getBoundingClientRect(), q = e.parentElement; return r.top >= b.top - 1 && r.bottom <= b.bottom + 1 && q.scrollHeight <= q.clientHeight + 1; })()`);
let bad = null;
try {
  const cat = await open("cat", home + "/"); await create(cat, "Cat"); await sleep(2500); const c0 = await at(cat), was = await clock(cat), said = await pen(cat); await cat.shot("start-alone.png");
  check("alone: the HUD says how long the docks stay shut and what opens them", /^Docks open in 5\d s\. Press W, A, S or D to start now$/.test(said) && (await fits(cat)), said);
  check("the match hasn't begun", /10030:00/.test(was), was);
  await cat.key("w", true); await sleep(500); const c1 = await at(cat); await cat.shot("start-alone-open.png"); await cat.key("w", false); check("one press and she flies at once", gone(c0, c1) > 40, `${Math.round(gone(c0, c1))} px in 0.5 s`);
  await sleep(700); check("the clock runs", /29:5\d/.test(await clock(cat)), await clock(cat)); check("and the line is gone", !/Docks/.test(await pen(cat)), await pen(cat)); await cat.close();

  const ann = await open("ann", home + "/"); await create(ann, "Ann"); const sid = await ann.ev(`new URLSearchParams(location.search).get("session_id")`), bob = await open("bob", home + "/games/nexin-nebula"); await signIn(bob, "Bob");
  await until(bob, `(() => { const b = [...document.querySelectorAll("[data-testid=session]")].map((e) => [...e.querySelectorAll("button")].find((x) => x.textContent.trim() === "Join")).filter(Boolean); if (!b.length) return false; b[b.length - 1].click(); return true; })()`, "join"); await inGame(bob); await sleep(700);
  check("Bob is in Ann's match", (await bob.ev(`new URLSearchParams(location.search).get("session_id")`)) === sid); const a0 = await at(ann), b0 = await at(bob), both = await pen(ann); await ann.shot("start-two.png");
  check("with two: until everybody is ready", /^Docks open in \d+ s\. Ready\? Press W, A, S or D$/.test(both) && (await fits(ann)), both);
  await ann.key("d", true); await sleep(700); const ready = await pen(ann), told = await pen(bob); await ann.shot("start-ready.png"); await bob.shot("start-waited-for.png");
  check("Ann's press registers and doesn't launch her", /^You're ready, waiting for 1 more\. Docks open in 1\d s$/.test(ready) && gone(a0, await at(ann)) < 1 && (await fits(ann)), ready);
  check("Bob sees that it is up to him", /^Docks open in 1\d s\. Press W, A, S or D to start now$/.test(told), told);
  await bob.key("a", true); await sleep(600); const a1 = await at(ann), b1 = await at(bob); await ann.shot("start-open.png");
  check("Bob presses: both fly at once, Ann with the key she still holds", gone(a0, a1) > 40 && gone(b0, b1) > 40, `${Math.round(gone(a0, a1))} and ${Math.round(gone(b0, b1))} px`);
  await ann.key("d", false); await bob.key("a", false);
} catch (e) { bad = e; }
if (bad) check("the walk through", false, String(bad.message ?? bad).slice(0, 900));
const real = errors.filter((e) => !/React Router Future Flag/.test(e)); check("no console or server errors", !real.length, [...new Set(real)].join("\n").slice(0, 3000));
await send("Browser.close").catch(() => {}); process.exit(passed.every(Boolean) ? 0 : 1);
