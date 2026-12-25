// Nexin Nebula as people reach it, all on this machine: a throwaway matchmaker (its own empty Postgres database), the arcade
// backend, both frontends and headless Chrome, with what a script needs to walk through them. Used by nebula-lobby.mjs and
// nebula-leave.mjs. No live host is reachable from the browser.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { browser, freePorts, mustStay, see, sleep } from "./nebula-browser.mjs";
const here = fileURLToPath(new URL("..", import.meta.url)), root = join(here, "..");
/** Runs the calling script under scripts/harness.sh, which cleans up after it. */
export function underHarness(max) { if (!process.env.NEXIN_HARNESS) process.exit(spawnSync(join(root, "scripts/harness.sh"), ["--max", max, "--", process.execPath, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1); }
export async function stack({ out, teams, tag, opt, errors, W = 1280, H = 720, onEvent }) {
  const [mmPort, arcadePort, launcherPort, gamePort] = await freePorts(4), P = { mm: mmPort, arcade: arcadePort, launcher: launcherPort, game: gamePort };
  if (!/^(127\.0\.0\.1|localhost)$/.test(process.env.POSTGRES_HOST ?? "")) { console.log("POSTGRES_HOST must be this machine"); process.exit(1); }
  mkdirSync(out, { recursive: true });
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
  const { open, send } = browser({ out, W, H, errors, onEvent }), home = `http://localhost:${P.launcher}`, SEE = see(teams);
  const until = async (p, e, what, s = 30) => { for (let i = 0; i < s * 5; i++) { const v = await p.ev(e).catch(() => null); if (v) return v; await sleep(200); } await p.shot(`${tag}-stuck.png`); throw new Error(`${what}: ${await p.ev("location.pathname + ' ' + document.body.innerText.slice(0, 500)").catch(() => "")}`); };
  const button = (t) => `(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === ${JSON.stringify(t)} && !x.disabled); if (!b) return false; b.click(); return true; })()`;
  const fill = (find, v) => `(() => { const e = ${find}; if (!e) return false; Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), "value").set.call(e, ${JSON.stringify(v)}); e.dispatchEvent(new Event(e.tagName === "SELECT" ? "change" : "input", { bubbles: true })); return true; })()`;
  const field = (t) => `[...document.querySelectorAll("form[aria-label='Create game'] label")].find((l) => l.textContent.startsWith(${JSON.stringify(t)}))?.querySelector("input,select")`;
  const signIn = async (p, name) => { await until(p, fill(`document.querySelector("input[aria-label=Name]")`, name), "name box"); await until(p, button("Play as this name"), "name button"); await until(p, `document.body.innerText.includes("Playing as")`, "signed in"); };
  const inGame = (p) => until(p, `location.port === "${P.game}" && !!window.__nebula?.ready && document.querySelector(".overlay").classList.contains("hidden")`, "in the match", 60);
  const board = `[...document.querySelectorAll(".neb-grid .sk-bn")].map((e) => e.textContent)`, status = `document.querySelector(".top .status").textContent`;
  return { P, open, send, home, SEE, until, button, fill, field, signIn, inGame, board, status };
}
