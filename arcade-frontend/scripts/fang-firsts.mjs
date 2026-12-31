#!/usr/bin/env node
// Of Fire and Fang (cto R4): no shader program is built once the match has loaded. Opens ?firsts=1 (fangFirstsPage.ts:
// everything a match can show, one thing a step, day and night) in headless Chrome (muted) and lists, per step, the
// programs linked after the load and the ones first asked for then. A program that is linked early but first used late
// still stops a browser that can't say when one is ready (Firefox has no KHR_parallel_shader_compile): --firefox takes
// that extension away, so the page runs the way it does there. Exits 1 when a program is late.
// Usage: node scripts/fang-firsts.mjs [--url http://localhost:5300/of-fire-and-fang?firsts=1] [--side 0|1] [--firefox] [--json out.json]
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
if (!process.env.NEXIN_HARNESS) {
  const h = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "scripts", "harness.sh");
  process.exit(spawnSync(h, ["--max", "5m", "--", process.execPath, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const flag = (k) => process.argv.includes(`--${k}`);
const url = arg("url", "http://localhost:5300/of-fire-and-fang?firsts=1") + `&side=${arg("side", "0")}`;
/** Runs in the page before its own code: every program's link and first question, with the step it fell in. */
const watch = (firefox) => {
  const P = WebGL2RenderingContext.prototype, all = (window.__programs = []), of = new WeakMap(), src = new WeakMap();
  const step = () => window.__fangStep ?? "loading";
  const { linkProgram, attachShader, shaderSource, getProgramInfoLog, getProgramParameter, useProgram, getExtension, getSupportedExtensions } = P;
  P.shaderSource = function (s, t) { src.set(s, t); return shaderSource.call(this, s, t); };
  P.attachShader = function (p, s) { const o = of.get(p) ?? { name: "", size: 0 }; const t = src.get(s) ?? ""; o.name = (/#define SHADER_NAME (\S+)/.exec(t) ?? [])[1] ?? o.name;
    o.src = [...(o.src ?? []), t]; o.size += t.length; o.has = [...new Set([...(o.has ?? []), ...(t.match(/#define (USE_BATCHING_COLOR|USE_BATCHING|USE_INSTANCING|USE_SKINNING|FANG_\w+|DEPTH_PACKING)/g) ?? []).map((x) => x.slice(8))])]; of.set(p, o); return attachShader.call(this, p, s); };
  P.linkProgram = function (p) { const o = of.get(p) ?? {}; Object.assign(o, { linked: step(), at: performance.now(), stack: new Error().stack.split("\n").slice(2, 12).map((l) => l.trim().split(" (")[0].slice(3)).join(" < ") }); all.push(o); return linkProgram.call(this, p); };
  const ask = (f) => function (p, ...a) { const o = of.get(p), t = performance.now(), r = f.call(this, p, ...a); if (o && !o.asked) { o.asked = step(); o.wait = Math.round(performance.now() - t); } return r; };
  P.getProgramInfoLog = ask(getProgramInfoLog); P.useProgram = ask(useProgram);
  P.getProgramParameter = function (p, k) { return k === 0x91B1 ? getProgramParameter.call(this, p, k) : ask(getProgramParameter).call(this, p, k); };
  if (firefox) { P.getExtension = function (n) { return n === "KHR_parallel_shader_compile" ? null : getExtension.call(this, n); }; P.getSupportedExtensions = function () { return getSupportedExtensions.call(this).filter((n) => n !== "KHR_parallel_shader_compile"); }; }
};
const prof = mkdtempSync(join(tmpdir(), "fang-firsts-"));
const chrome = spawn(process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--mute-audio", "--remote-debugging-pipe", "--no-first-run",
  "--no-default-browser-check", `--user-data-dir=${prof}`, "--window-size=1280,800", "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
const waiting = new Map(), errors = []; let nextId = 1, buf = "";
chrome.stdio[4].on("data", (d) => {
  buf += d.toString("utf8");
  for (let i; (i = buf.indexOf("\0")) >= 0;) {
    const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 400));
    if (m.method === "Runtime.exceptionThrown") errors.push(String(m.params.exceptionDetails?.exception?.description).slice(0, 400));
    if (waiting.has(m.id)) { const [ok, ko] = waiting.get(m.id); waiting.delete(m.id); m.error ? ko(new Error(JSON.stringify(m.error))) : ok(m.result); }
  }
});
const send = (method, params = {}, sessionId) => new Promise((ok, ko) => { const id = nextId++; waiting.set(id, [ok, ko]); chrome.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + "\0"); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function main() {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" }), { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => send(m, p, sessionId), js = async (e) => (await s("Runtime.evaluate", { expression: e, returnByValue: true })).result.value;
  await s("Page.enable"); await s("Runtime.enable");
  await s("Page.addScriptToEvaluateOnNewDocument", { source: `(${watch})(${flag("firefox")})` });
  await s("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  const t0 = Date.now();
  await s("Page.navigate", { url });
  let ready = 0, now = "loading";
  while (now !== "done" && !(flag("loadonly") && ready) && Date.now() - t0 < (ready ? 240000 : 30000)) { await sleep(250); now = (await js("window.__fangStep")) ?? "loading"; if (now !== "loading" && !ready) ready = Date.now() - t0; }
  if (!ready) { console.error(`never loaded: ${errors[0] ?? "no page error"}`); return 2; }
  if (flag('loadonly') && !flag('json')) { const t = await js('window.__t'); let last = ''; for (const r of t) { const k = JSON.stringify(r.slice(1)); if (k !== last) console.log(JSON.stringify(r)); last = k; } return 0; }
  const all = await js("window.__programs"), frames = await js("window.__fangFrames"), models = await js("window.__fangModels()");
  const late = all.filter((p) => p.linked !== "loading"), asked = all.filter((p) => p.linked === "loading" && p.asked && p.asked !== "loading"), never = all.filter((p) => !p.asked);
  if (arg("json")) writeFileSync(arg("json"), JSON.stringify({ ready, all: flag("src") ? all : all.map(({ src, ...p }) => p), frames, models, errors }, null, 1));
  const line = (p) => `  ${p.name || "?"} [${(p.has ?? []).join(" ")}] ${p.size} chars, ${p.wait ?? "-"} ms`;
  console.log(`loaded in ${ready} ms, ${all.length} programs, last step: ${now}; models ${JSON.stringify(models)}`);
  console.log(`linked after the load: ${late.length}`); for (const p of late) console.log(`${p.linked}\n${line(p)}\n    ${p.stack}`);
  console.log(`linked in time, first used after the load: ${asked.length}`); for (const p of asked) console.log(`${p.asked}\n${line(p)}`);
  console.log(`linked, never used: ${never.length}`);
  const slow = frames.filter(([ms, st]) => st !== "loading" && ms > 50); console.log(`frames over 50 ms after the load: ${slow.length}`, slow.sort((a, b) => b[0] - a[0]).slice(0, 8).map(([ms, st]) => `${Math.round(ms)} ms (${st})`).join(", "));
  for (const e of errors.slice(0, 5)) console.error(`page error: ${e}`);
  return now === "done" && !late.length && !asked.length && !errors.length ? 0 : 1;
}
const clean = () => { chrome.kill(); try { rmSync(prof, { recursive: true, force: true }); } catch { /* the harness deletes it */ } };
main().then((c) => { clean(); process.exit(c); }, (e) => { console.error(e); clean(); process.exit(2); });
