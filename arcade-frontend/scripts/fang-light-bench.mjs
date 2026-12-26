#!/usr/bin/env node
// Of Fire and Fang's torch shadows on the real scene (step 36b; src/games/fangLightBench.ts, which no build holds): the drawn
// ground against the server's fixture, GPU times with and without, and pictures of made-up villages in both views.
// Needs a dev server (vite) of this folder. Headless Chrome, muted, under scripts/harness.sh.
// Usage: node scripts/fang-light-bench.mjs [--port 5300] [--out dir] [--size 1280x800] [--check] [--luma] [--time] [--shots] [--scene file.json]
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
if (!process.env.NEXIN_HARNESS) process.exit(spawnSync(join(here, "..", "..", "scripts", "harness.sh"), ["--max", "15m", "--", process.execPath, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
const { browser, sleep } = await import("./nebula-browser.mjs");
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; }, flag = (k) => process.argv.includes(`--${k}`);
const [W, H] = arg("size", "1280x800").split("x").map(Number), out = arg("out", "."), errors = [];
mkdirSync(out, { recursive: true });
const p = await browser({ out, W, H, errors }).open("light", "about:blank");
await p.S("Page.navigate", { url: `http://127.0.0.1:${arg("port", "5300")}/of-fire-and-fang?bench=1&vamps=0&torches=1` });
for (let i = 0; i < 120; i++) { await sleep(500); if (await p.ev("(()=>{const t=window.__fangTex&&window.__fangTex();return !!t&&t.asked>0&&t.pending===0})()").catch(() => 0)) break; }
await sleep(2000);
if (!(await p.ev(`(async()=>{const m=await import("/src/games/fangLightBench.ts");await m.lightBench();return 1})()`))) { console.error("the light bench did not start", errors.slice(0, 5)); process.exit(2); }
const call = (e) => p.ev(`(async()=>{const L=window.__fangLight;return ${e}})()`);
const [vx, vy] = await p.ev(`(async()=>{const {MAP}=await import("/src/games/fangScene.ts");return [Math.round(MAP.village.x/2)*2,Math.round(MAP.village.y/2)*2]})()`);
const KIND = { wall: 0, gate: 1, tower: 2, torch: 3, brazier: 4, storehouse: 6, forge: 7 }, SIZE = { tower: [4, 4], storehouse: [6, 4], forge: [4, 4], wall: [4, 2] };
/** A made-up village: `lights` [dx, dy, R], `houses` [kind, dx, dy], `folk` [dx, dy, kind code, facing], all from its centre. */
const village = (lights, houses, folk = [], at = [0, 0]) => ({ at: [vx + at[0], vy + at[1]], lights: lights.map(([x, y, r]) => [vx + x, vy + y, r, 1]),
  buildings: [...lights.map(([x, y, r], i) => [200 + i, r > 12 ? KIND.brazier : KIND.torch, vx + x - 1, vy + y - 1, vx + x + 1, vy + y + 1, 0, 3, 100, 0, 0, 1, 0]),
    ...houses.map(([k, x, y], i) => { const [w, d] = SIZE[k]; return [300 + i, KIND[k], vx + x - w / 2, vy + y - d / 2, vx + x + w / 2, vy + y + d / 2, 0, 3, 100, 0, 0, 1, 0]; })],
  units: folk.flatMap(([x, y, k, a], i) => [900 + i, k, Math.round((vx + x) * 10), Math.round((vy + y) * 10), a, 0, 100]) });
const SCENES = {
  "one-torch-behind-a-tower": village([[-4, 0, 10]], [["tower", 0, 0]], [[-5.5, -2.5, 2, 90], [4.5, 0, 1, 180]]),
  // the spot in the tower's shadow 4.4 m from the first torch; the second one 6.5 m from it closes the shadow, 7.5 m doesn't
  "closed-at-7m-near": village([[-4, 0, 10], [3.4, -6.5, 10]], [["tower", 0, 0]], [[3.4, 0, 2, 270]], [0, -2]),
  "closed-at-7m-far": village([[-4, 0, 10], [3.4, -7.6, 10]], [["tower", 0, 0]], [[3.4, 0, 2, 270]], [0, -2]),
  // the seams of LS-R10: a brazier's long shadow, and the lines in the open where a weaker torch takes over
  "takeover-line": village([[-6, 0, 18], [9, -6, 10], [10, 5, 10]], [["tower", 0, 0]], [[4, 0, 2, 180]], [4, 0]),
  "village-centre": village([[-10, 6, 10], [9, 7, 10], [-9, -8, 10], [10, -7, 10], [0, 3, 18]], [["storehouse", 0, -4], ["forge", -7, -1], ["tower", 7, 1], ["tower", -3, 9]], [[-2, 0, 2, 270], [3, 0, 2, 200], [1.5, -7.5, 2, 90]], [0, 0]),
  // 32 lights as a big town has them, 8 m apart, four of them braziers; `heavy`: a brazier every 5 m, more than anybody builds
  "full-town": village(Array.from({ length: 32 }, (_, i) => [-28 + (i % 8) * 8, -12 + Math.floor(i / 8) * 8, [10, 13, 18, 21].includes(i) ? 18 : 10]), Array.from({ length: 15 }, (_, i) => [["tower", "forge", "storehouse"][i % 3], -20 + (i % 5) * 10, -8 + Math.floor(i / 5) * 8])),
  heavy: village(Array.from({ length: 32 }, (_, i) => [-17.5 + (i % 8) * 5, -9 + Math.floor(i / 8) * 6, i % 5 < 3 ? 18 : 10]), Array.from({ length: 15 }, (_, i) => [["tower", "forge", "storehouse"][i % 3], -16 + (i % 5) * 8, -6 + Math.floor(i / 5) * 6])),
};
let bad = 0;
if (flag("check")) {
  const r = await call(`L.check((await (await fetch("/src/games/fangLight.fixture.json")).json()).squares)`);
  console.log(`check: ${r.spots} spots in ${r.squares} squares, ${r.bad} drawn otherwise than the server says (largest ${r.off.toFixed(3)}); ${r.atEdge} within 0.25 m of an edge`); if (r.bad) { bad = 1; console.log(JSON.stringify(r.wrong)); }
}
if (flag("luma")) for (const side of [0, 1]) { // LS-R12: the ground in the gap is as bright as the same ground with no light at all; beside it the pool stands
  const at = [[3.5, 0], [4.5, 0.5], [4.5, -0.5]].map(([x, y]) => [vx + x, vy + y]), lit = [[vx - 4, vy - 3], [vx - 4, vy + 3]], sc = { ...SCENES["one-torch-behind-a-tower"], units: [], side, shadows: true };
  const mean = (a) => a.reduce((n, v) => n + v, 0) / a.length, [gap, pool] = (await call(`(L.set(${JSON.stringify(sc)}),[L.luma(${JSON.stringify(at)}),L.luma(${JSON.stringify(lit)})])`)).map(mean), none = mean(await call(`(L.light(0,false),L.luma(${JSON.stringify(at)}))`));
  console.log(`luma side ${side}: in the gap ${gap.toFixed(3)}, the same ground unlit ${none.toFixed(3)}, in the pool ${pool.toFixed(3)}`); if (gap < none - 0.01 || gap > none + 0.02 || pool < gap + 0.1) bad = 1;
}
if (flag("time")) for (const [name, sc] of arg("scene") ? Object.entries(JSON.parse(readFileSync(arg("scene"), "utf8"))) : Object.entries(SCENES).filter(([n]) => /heavy|full|village/.test(n))) for (const side of [0, 1]) {
  const info = await call(`(L.set(${JSON.stringify({ ...sc, side, shadows: true })}),L.info())`), off = await call(`(L.shadows(false),L.info())`);
  // short calls, so that a busy machine doesn't cut one off; each round's own two times are compared, the middle of all rounds counts
  const runs = []; for (let k = 0; k < 10; k++) runs.push(...await call("L.time()"));
  const mid = (a, q = 0.5) => a.sort((x, y) => x - y)[Math.floor(a.length * q)], more = (q) => ((mid(runs.map(([a, b]) => b / a), q) - 1) * 100).toFixed(1);
  console.log(`${W}x${H} ${name} side ${side}: ${info.slots} lights in the picture, frame ms without ${mid(runs.map((r) => r[0])).toFixed(2)} / with ${mid(runs.map((r) => r[1])).toFixed(2)}, ${more(0.5)}% longer (${more(0.25)} to ${more(0.75)}); calls ${off.calls} / ${info.calls}, triangles ${off.triangles} / ${info.triangles}`);
}
if (flag("shots")) for (const [name, sc] of arg("scene") ? Object.entries(JSON.parse(readFileSync(arg("scene"), "utf8"))) : Object.entries(SCENES).filter(([n]) => n !== "heavy" && n !== "full-town")) for (const side of [0, 1]) for (const on of [false, true]) {
  // a person is never told of a vampire in the dark: only the vampire's own view has it
  const units = []; for (let i = 0; i < (sc.units ?? []).length; i += 7) if (side === 1 || sc.units[i + 1] !== 1) units.push(...sc.units.slice(i, i + 7));
  const url = await call(`(L.set(${JSON.stringify({ ...sc, units, side, shadows: on })}),L.shot())`); // the models load on their first frame
  await sleep(1200); const again = await call("L.shot(3)");
  writeFileSync(join(out, `${name}-${W}-${side ? "vampire" : "person"}-${on ? "shadows" : "today"}.png`), Buffer.from((again || url).split(",")[1], "base64"));
}
const real = errors.filter((e) => !/removed|renamed/.test(e)); console.log(`page errors: ${real.length}`, real.slice(0, 3).join(" | ").slice(0, 600));
process.exit(bad || real.length ? 1 : 0);
