// Nexin Nebula as people reach it, all on this machine: a throwaway matchmaker (its own empty Postgres database), the arcade
// backend, both frontends and headless Chrome, with what a script needs to walk through them. Used by nebula-lobby.mjs,
// nebula-leave.mjs, nebula-garage.mjs and nebula-hulls.mjs. `rehearse`: settings for arcade/tools/nebula_rehearsal.py; the backend
// then also keeps a ledger, `ledger("Ann")` = what her ship holds and should hold. No live host is reachable from the browser.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { connect, createServer } from "node:net";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { browser, freePorts, mustStay, see, sleep } from "./nebula-browser.mjs";
const ENV = { "Shroom World": "SUGAR_RUSH", "Capture the Flag": "FLINTLOCK_FLAGS" }; // named before their names
const here = fileURLToPath(new URL("..", import.meta.url)), root = join(here, "..");
/** Runs the calling script under scripts/harness.sh, which cleans up after it. */
export function underHarness(max) { if (!process.env.NEXIN_HARNESS) process.exit(spawnSync(join(root, "scripts/harness.sh"), ["--max", max, "--", process.execPath, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1); }
/** This machine stands in for the live hosts: the game page's launcher address, and the game addresses the launcher allows, so a
 *  reload finds its way back. `at()` gives { send, P } once the stack is up; `edit(path, swap)` may change more of the page's code. */
export function standIn(at, errors, edit = () => false) {
  const paused = async (m) => {
    const { send, P } = at(), { requestId, request } = m.params, u = new URL(request.url), answer = (o) => send("Fetch.fulfillRequest", { requestId, ...o }, m.sessionId).catch(() => {});
    if (u.hostname === "matchmaker.loki-console.com") return void answer({ responseCode: 302, responseHeaders: [{ name: "Location", value: `http://localhost:${P.launcher}${u.pathname}${u.search}` }] });
    let js = await (await fetch(request.url)).text();
    const swap = (a, b) => { if (!js.includes(a)) errors.push(`HARNESS no ${a} in ${u.pathname}`); js = js.replace(a, b); };
    if (u.pathname === "/src/v2/rejoin.ts") swap("u.protocol === \"https:\"", `(u.origin === "http://localhost:${P.game}" || u.protocol === "https:")`), swap("origins.includes(u.origin)", `(u.origin === "http://localhost:${P.game}" || origins.includes(u.origin))`);
    else edit(u.pathname, swap);
    answer({ responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "text/javascript" }], body: Buffer.from(js).toString("base64") });
  };
  const intercept = (p) => { const { P } = at(); return p.S("Fetch.enable", { patterns: [{ urlPattern: "https://matchmaker.loki-console.com/*" }, { urlPattern: `http://localhost:${P.launcher}/src/v2/rejoin.ts*` }, { urlPattern: `http://localhost:${P.game}/src/main.ts*` }] }); };
  return { paused, intercept };
}
/** A port that hands everything on to `port`, `ms` late each way: a line with a ping of 2 x `ms`. */
async function slow(port, ms) {
  const [at] = await freePorts(1), open = new Set(), late = (from, to) => { from.on("data", (d) => setTimeout(() => { if (!to.destroyed) to.write(d); }, ms)); from.on("end", () => setTimeout(() => to.end(), ms)); from.on("error", () => to.destroy()); };
  await new Promise((ok) => createServer((a) => { const b = connect(port, "127.0.0.1"); for (const x of [a, b]) open.add(x), x.on("close", () => open.delete(x)); late(a, b); late(b, a); }).listen(at, "127.0.0.1", ok));
  return { at, cut: () => { for (const x of open) x.destroy(); } };
}
/** `ping`: ms the game's own line takes there and back. `also`: names of other arcade games to offer. `prefs(P)`: Chrome settings. */
export async function stack({ out, teams, tag, opt, errors, W = 1280, H = 720, onEvent, rehearse = null, ping = 0, also = [], prefs = () => null }) {
  const [mmPort, arcadePort, launcherPort, gamePort] = await freePorts(4), P = { mm: mmPort, arcade: arcadePort, launcher: launcherPort, game: gamePort };
  if (!/^(127\.0\.0\.1|localhost)$/.test(process.env.POSTGRES_HOST ?? "")) { console.log("POSTGRES_HOST must be this machine"); process.exit(1); }
  mkdirSync(out, { recursive: true });
  // the matchmaker only takes games on the live domain; here, and only here, on localhost
  const conf = mkdtempSync(join(tmpdir(), "nebula-mm-"));
  writeFileSync(join(conf, "rehearsal_settings.py"), `from config.settings import *\nNEXIN_FRONTEND_URL_PATTERN = r"^http://localhost:\\d+(/[^\\s?#]*)?$"\nNEXIN_WRITE_ORIGINS = ["http://localhost:${P.launcher}"]\n`);
  const mm = { ...process.env, DJANGO_SETTINGS_MODULE: "rehearsal_settings", PYTHONPATH: `${conf}:${join(root, "matchmaker-backend")}`, PYTHONDONTWRITEBYTECODE: "1", MATCHMAKER_FRONTEND_URL: `http://localhost:${P.launcher}`, NUM_PROXIES: "0" };
  const apps = ["Nexin Nebula", ...also].map((name) => ({ app_id: randomUUID(), secret: randomBytes(32).toString("hex"), name })), py = opt("mm-python", "python3"), mmDir = join(root, "matchmaker-backend");
  for (const [cmd, input] of [[["migrate", "--noinput"], ""], ...apps.map((a) => [["ensure_game_app"], JSON.stringify(a)])]) { const r = spawnSync(py, ["manage.py", ...cmd], { cwd: mmDir, env: mm, input }); if (r.status) { console.log(String(r.stderr).slice(-1500)); process.exit(1); } }
  const book = join(conf, "ledger.json"), ledger = (name) => { try { return JSON.parse(readFileSync(book, "utf8"))[name] ?? null; } catch { return null; } };
  const run = (cmd, a, cwd, env) => { const p = mustStay(spawn(cmd, a, { cwd, env, stdio: ["ignore", "ignore", "pipe"] }), a.find((x) => /vite|daphne/.test(x)) + " in " + cwd); p.stderr.on("data", (d) => { const t = String(d); if (/Traceback|Error/.test(t)) errors.push("SERVER " + t.slice(-1500)); }); return p; };
  run(py, ["-m", "daphne", "-b", "127.0.0.1", "-p", String(P.mm), "config.asgi:application"], mmDir, mm);
  const vite = (dir, port, env) => run(process.execPath, [join(dir, "node_modules/vite/bin/vite.js"), "--port", String(port), "--strictPort", "--host", "localhost"], dir, { ...process.env, ...env });
  const line = ping ? await slow(P.arcade, ping / 2) : null; // `cut()`: every open line to the game breaks (only with a ping)
  vite(join(root, "matchmaker-frontend"), P.launcher, { BACKEND_URL: `http://127.0.0.1:${P.mm}` }); vite(here, P.game, { ARCADE_BACKEND_URL: `http://127.0.0.1:${line?.at ?? P.arcade}` });
  const up = async (u) => { for (let i = 0; i < 120; i++) { try { if ((await fetch(u)).ok) return; } catch { /* not up yet */ } await sleep(250); } throw new Error("not up: " + u); };
  await up(`http://127.0.0.1:${P.mm}/api/v1/health/`);
  run(opt("python", "python3"), ["-m", "daphne", "-b", "127.0.0.1", "-p", String(P.arcade), rehearse ? "arcade.tools.nebula_rehearsal:application" : "config.asgi:application"], join(root, "arcade-backend"), { ...process.env, PYTHONPATH: join(root, "sdk/python"), PYTHONDONTWRITEBYTECODE: "1", ...(rehearse ? { NEBULA_REHEARSAL: "1", NEBULA_LEDGER: book, ...rehearse } : {}),
    ...Object.fromEntries(apps.flatMap((a) => ["APP_ID", "SECRET"].map((k) => [`${ENV[a.name] ?? a.name.toUpperCase().replaceAll(" ", "_")}_${k}`, a[k.toLowerCase()]]))), BACKEND_URL: `http://127.0.0.1:${P.mm}`, ARCADE_FRONTEND_URL: `http://localhost:${P.game}`, CONTROL_URL: `http://127.0.0.1:${P.arcade}/internal` });
  await up(`http://127.0.0.1:${P.arcade}/api/health/`); await up(`http://localhost:${P.launcher}/`); await up(`http://localhost:${P.game}/`);
  const { open, send } = browser({ out, W, H, errors, onEvent, prefs: prefs(P) }), home = `http://localhost:${P.launcher}`, SEE = see(teams);
  const until = async (p, e, what, s = 30) => { for (let i = 0; i < s * 5; i++) { const v = await p.ev(e).catch(() => null); if (v) return v; await sleep(200); } await p.shot(`${tag}-stuck.png`); throw new Error(`${what}: ${await p.ev("location.pathname + ' ' + document.body.innerText.slice(0, 500)").catch(() => "")}`); };
  const button = (t) => `(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === ${JSON.stringify(t)} && !x.disabled); if (!b) return false; b.click(); return true; })()`;
  const fill = (find, v) => `(() => { const e = ${find}; if (!e) return false; Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), "value").set.call(e, ${JSON.stringify(v)}); e.dispatchEvent(new Event(e.tagName === "SELECT" ? "change" : "input", { bubbles: true })); return true; })()`;
  const field = (t) => `[...document.querySelectorAll("form[aria-label='Create game'] label")].find((l) => l.textContent.startsWith(${JSON.stringify(t)}))?.querySelector("input,select")`;
  const signIn = async (p, name) => { await until(p, fill(`document.querySelector("input[aria-label=Name]")`, name), "name box"); await until(p, button("Play as this name"), "name button"); await until(p, `document.body.innerText.includes("Playing as")`, "signed in"); };
  const inGame = (p) => until(p, `location.port === "${P.game}" && !!window.__nebula?.ready && document.querySelector(".overlay").classList.contains("hidden")`, "in the match", 60);
  const board = `[...document.querySelectorAll(".neb-grid .sk-bn")].map((e) => e.textContent)`, status = `document.querySelector(".top .status").textContent`;
  return { P, open, send, home, SEE, until, button, fill, field, signIn, inGame, board, status, ledger, cut: () => line?.cut() };
}
