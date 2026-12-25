#!/usr/bin/env node
// Release rehearsal of Nexin Nebula through the real launcher, all on this machine: a throwaway matchmaker (its own empty
// Postgres database), the arcade backend, both frontends and headless Chrome. Ann picks a name, creates a match in the
// launcher's form and starts its lobby alone; Bob joins the running match from the game page, Cat watches it; after the
// results Ann and Bob play a rematch.
//   POSTGRES_HOST=... POSTGRES_PORT=... node scripts/nebula-lobby.mjs <out dir> --teams 2 --python <arcade python> --mm-python <matchmaker python>
// The database is used as it is: give it an empty one made for this. No live host is reachable from the browser.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { browser, freePorts, GLYPHS, mustStay, see, sleep, steer } from "./nebula-browser.mjs";
const here = fileURLToPath(new URL("..", import.meta.url)), root = join(here, "..");
if (!process.env.NEXIN_HARNESS) process.exit(spawnSync(join(root, "scripts/harness.sh"), ["--max", "15m", "--", process.execPath, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
const args = process.argv.slice(2), out = args.shift(), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const teams = opt("teams", "2"), W = 1280, H = 720, tag = `lobby-t${teams}`, [mmPort, arcadePort, launcherPort, gamePort] = await freePorts(4), P = { mm: mmPort, arcade: arcadePort, launcher: launcherPort, game: gamePort };
if (!/^(127\.0\.0\.1|localhost)$/.test(process.env.POSTGRES_HOST ?? "")) { console.log("POSTGRES_HOST must be this machine"); process.exit(1); }
mkdirSync(out, { recursive: true });
const errors = [], passed = [], check = (what, ok, more = "") => { passed.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${what}${more !== "" ? `: ${more}` : ""}`); };
// the matchmaker only takes games on the live domain; here, and only here, on localhost
const conf = mkdtempSync(join(tmpdir(), "nebula-mm-"));
writeFileSync(join(conf, "rehearsal_settings.py"), `from config.settings import *\nNEXIN_FRONTEND_URL_PATTERN = r"^http://localhost:\\d+(/[^\\s?#]*)?$"\nNEXIN_WRITE_ORIGINS = ["http://localhost:${P.launcher}"]\n`);
const mm = { ...process.env, DJANGO_SETTINGS_MODULE: "rehearsal_settings", PYTHONPATH: `${conf}:${join(root, "matchmaker-backend")}`, PYTHONDONTWRITEBYTECODE: "1", MATCHMAKER_FRONTEND_URL: `http://localhost:${P.launcher}`, NUM_PROXIES: "0" };
const app = { app_id: randomUUID(), secret: randomBytes(32).toString("hex"), name: "Nexin Nebula" }, py = opt("mm-python", "python3"), mmDir = join(root, "matchmaker-backend");
for (const [cmd, input] of [[["migrate", "--noinput"], ""], [["ensure_game_app"], JSON.stringify(app)]]) { const r = spawnSync(py, ["manage.py", ...cmd], { cwd: mmDir, env: mm, input }); if (r.status) { console.log(String(r.stderr).slice(-1500)); process.exit(1); } }
const run = (cmd, a, cwd, env) => { const p = mustStay(spawn(cmd, a, { cwd, env, stdio: ["ignore", "ignore", "pipe"] }), a.find((x) => /vite|daphne/.test(x)) + " in " + cwd); p.stderr.on("data", (d) => { const t = String(d); if (/Traceback|Error/.test(t)) errors.push("SERVER " + t.slice(-1500)); }); return p; };
run(py, ["-m", "daphne", "-b", "127.0.0.1", "-p", String(P.mm), "config.asgi:application"], mmDir, mm);
const vite = (dir, port, env) => run(process.execPath, [join(dir, "node_modules/vite/bin/vite.js"), "--port", String(port), "--strictPort", "--host", "localhost"], dir, { ...process.env, ...env });
vite(join(root, "matchmaker-frontend"), P.launcher, { BACKEND_URL: `http://127.0.0.1:${P.mm}` }); vite(here, P.game, { ARCADE_BACKEND_URL: `http://127.0.0.1:${P.arcade}` });
const up = async (u) => { for (let i = 0; i < 120; i++) { try { if ((await fetch(u)).ok) return; } catch { /* not up yet */ } await sleep(250); } throw new Error("not up: " + u); };
await up(`http://127.0.0.1:${P.mm}/api/v1/health/`);
run(opt("python", "python3"), ["-m", "daphne", "-b", "127.0.0.1", "-p", String(P.arcade), "config.asgi:application"], join(root, "arcade-backend"), { ...process.env, PYTHONPATH: join(root, "sdk/python"), PYTHONDONTWRITEBYTECODE: "1",
  NEXIN_NEBULA_APP_ID: app.app_id, NEXIN_NEBULA_SECRET: app.secret, BACKEND_URL: `http://127.0.0.1:${P.mm}`, ARCADE_FRONTEND_URL: `http://localhost:${P.game}`, CONTROL_URL: `http://127.0.0.1:${P.arcade}/internal` });
await up(`http://127.0.0.1:${P.arcade}/api/health/`); await up(`http://localhost:${P.launcher}/`); await up(`http://localhost:${P.game}/`);
const { open, send } = browser({ out, W, H, errors }), home = `http://localhost:${P.launcher}`, SEE = see(teams);
const until = async (p, e, what, s = 30) => { for (let i = 0; i < s * 5; i++) { const v = await p.ev(e).catch(() => null); if (v) return v; await sleep(200); } await p.shot(`${tag}-stuck.png`); throw new Error(`${what}: ${await p.ev("location.pathname + ' ' + document.body.innerText.slice(0, 500)").catch(() => "")}`); };
const button = (t) => `(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === ${JSON.stringify(t)} && !x.disabled); if (!b) return false; b.click(); return true; })()`;
const fill = (find, v) => `(() => { const e = ${find}; if (!e) return false; Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), "value").set.call(e, ${JSON.stringify(v)}); e.dispatchEvent(new Event(e.tagName === "SELECT" ? "change" : "input", { bubbles: true })); return true; })()`;
const field = (t) => `[...document.querySelectorAll("form[aria-label='Create game'] label")].find((l) => l.textContent.startsWith(${JSON.stringify(t)}))?.querySelector("input,select")`;
const signIn = async (p, name) => { await until(p, fill(`document.querySelector("input[aria-label=Name]")`, name), "name box"); await until(p, button("Play as this name"), "name button"); await until(p, `document.body.innerText.includes("Playing as")`, "signed in"); };
const inGame = (p) => until(p, `location.port === "${P.game}" && !!window.__nebula?.ready && document.querySelector(".overlay").classList.contains("hidden")`, "in the match", 60);
const board = `[...document.querySelectorAll(".neb-grid .sk-bn")].map((e) => e.textContent)`, status = `document.querySelector(".top .status").textContent`, glyphs = new Set();
let bad = null;
try {
  const ann = await open("ann", home + "/"); await until(ann, `document.body.innerText.includes("Nexin Nebula")`, "the listing"); await sleep(600); await ann.shot(`${tag}-launcher.png`);
  check("launcher shows picture and name", await ann.ev(`[...document.images].some((i) => /nexin-nebula/.test(i.src) && i.naturalWidth > 0)`));
  await ann.S("Page.navigate", { url: home + "/games/nexin-nebula" }); await signIn(ann, "Ann");
  check("game page shows the synopsis", await ann.ev(`/Break it, take it/.test(document.body.innerText)`));
  await until(ann, button("Create game"), "create"); await until(ann, `!!(${field("Teams")})`, "the form");
  await ann.ev(fill(field("Teams"), teams)); await ann.ev(fill(field("Team kills"), "20")); await ann.ev(fill(field("Time limit"), "5")); await sleep(300); await ann.shot(`${tag}-form.png`);
  await until(ann, button("Create"), "create button"); await until(ann, `!!document.querySelector("[data-testid=lobby-view] [data-testid=start]")`, "the lobby"); await sleep(400); await ann.shot(`${tag}-lobby.png`);
  check("lobby keeps the settings", await ann.ev(`new RegExp("Teams: ${teams}").test(document.querySelector("[data-testid=lobby-settings]").innerText)`), await ann.ev(`document.querySelector("[data-testid=lobby-settings]").innerText`));
  await until(ann, `(() => { const b = document.querySelector("[data-testid=start]"); if (location.port === "${P.game}") return true; if (b && !b.disabled) b.click(); return false; })()`, "start alone"); await inGame(ann);
  const first = await ann.ev(`new URLSearchParams(location.search).get("session_id")`), cols = Number(teams);
  check("a lobby starts with one person", (await ann.ev(status)) === "playing as Ann", await ann.ev(status));
  check(`${teams} teams, 12 ships`, (await ann.ev(`document.querySelectorAll(".neb-team").length`)) === cols && (await ann.ev(board)).filter(Boolean).length === 12, (await ann.ev(board)).join(" "));
  const t0 = Date.now(), T = () => (Date.now() - t0) / 1000; let bob = null, cat = null, ended = false, bobTeam = -1, annTeam = -1, catOut = false;
  while (T() < 330) {
    const e = await ann.ev(SEE).catch(() => null); if (!e) { await sleep(100); continue; } if (e.end) { ended = true; break; }
    await steer(ann, e, T(), teams); if (Math.random() < 0.05) glyphs.add(await ann.ev(GLYPHS)); annTeam = Math.floor(e.me / (12 / cols));
    if (!bob && T() > 12) { bob = await open("bob", home + "/games/nexin-nebula"); await signIn(bob, "Bob"); await until(bob, `!!document.querySelector("[data-testid=session]")`, "the running match"); await sleep(300); await bob.shot(`${tag}-running.png`); await until(bob, button("Join"), "join"); await inGame(bob);
      const b = await until(bob, SEE, "bob's ship"); bobTeam = Math.floor(b.me / (12 / cols)); await sleep(1500); await bob.shot(`${tag}-second.png`); const names = await bob.ev(board);
      check("a second account joins the running match", (await bob.ev(status)) === "playing as Bob" && b.me >= 0 && names.includes("Bob") && names.includes("Ann") && names.filter(Boolean).length === 12, names.join(" "));
      check("on a team without a person", bobTeam !== annTeam, `Ann ${annTeam}, Bob ${bobTeam}`); }
    if (bob && !cat && T() > 30) { cat = await open("cat", home + "/games/nexin-nebula"); await until(cat, button("Watch"), "watch"); await inGame(cat); await sleep(1500); await cat.shot(`${tag}-watch.png`);
      check("someone without a name watches it", /^watching as/.test(await cat.ev(status)) && (await cat.ev(SEE)).me === -1 && /You are watching/.test(await cat.ev(`document.querySelector(".sk-pen").textContent`)), await cat.ev(status)); glyphs.add(await cat.ev(GLYPHS)); }
    if (cat && !catOut && T() > 50) { catOut = true; await cat.close(); }
    if (bob) await steer(bob, await bob.ev(SEE).catch(() => null), T() + 2, teams); await sleep(40);
  }
  check("a full match ends in results", ended, `${Math.round(T())} s`); await sleep(900); await ann.shot(`${tag}-results.png`); glyphs.add(await ann.ev(GLYPHS)); glyphs.add(await bob.ev(GLYPHS));
  for (const p of [ann, bob]) for (const k of "wasd") await p.key(k, false);
  await until(ann, button("Rematch"), "rematch"); let how = "";
  const again = (p) => until(p, `location.port === "${P.game}" && new URLSearchParams(location.search).get("session_id") !== "${first}" && !!window.__nebula?.ready && document.querySelector(".overlay").classList.contains("hidden")`, "in the rematch", 60);
  await sleep(1500); how = await ann.ev("location.href.replace(/ticket=[^&]+/, 'ticket=...')"); if (await bob.ev(`document.querySelector(".overlay") && !document.querySelector(".overlay").classList.contains("hidden")`).catch(() => false)) await bob.ev(`[...document.querySelectorAll("button")].find((b) => /ematch/.test(b.textContent) && !b.disabled)?.click()`).catch(() => {});
  await again(ann); await again(bob); await sleep(1200); await ann.shot(`${tag}-rematch.png`); const names = await ann.ev(board);
  check("rematch: both are in a new match with the same teams", names.includes("Ann") && names.includes("Bob") && (await ann.ev(`document.querySelectorAll(".neb-team").length`)) === cols, `${names.join(" ")} (${how})`);
} catch (e) { bad = e; }
if (bad) check("the walk through", false, String(bad.message ?? bad).slice(0, 900));
check("no emoji or system glyph on the game's screens", ![...glyphs].some(Boolean), [...glyphs].filter(Boolean).join(" | "));
const real = errors.filter((e) => !/React Router Future Flag/.test(e)); // the library's own notice about its next version
check("no console or server errors", !real.length, [...new Set(real)].join("\n").slice(0, 3000));
await send("Browser.close").catch(() => {}); process.exit(passed.every(Boolean) ? 0 : 1);
