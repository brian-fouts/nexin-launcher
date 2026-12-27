#!/usr/bin/env node
// Of Fire and Fang's torch shadows on the real scene (step 36b; src/games/fangLightBench.ts, which no build holds): the drawn
// ground against the server's fixture, GPU times with and without, and pictures of made-up villages in both views.
// Needs a dev server (vite) of this folder. Headless Chrome, muted, under scripts/harness.sh.
// Usage: node scripts/fang-light-bench.mjs [--port 5300] [--out dir] [--size 1280x800] [--check] [--steps] [--luma] [--time] [--only braziers] [--shots] [--walls] [--clips a,b] [--scene file.json]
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
const call = async (e) => { const r = await p.ev(`(async()=>{const L=window.__fangLight;try{return ${e}}catch(x){return {broken:String(x.stack)}}})()`); if (r?.broken) throw new Error(r.broken); return r; };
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
  // where a torch and four braziers are as bright as each other: no line of colour may show round the torch
  "torch-among-braziers": village([[0, 0, 10], [-16, 16, 18], [14, 16, 18], [14, -14, 18], [-16, -14, 18]], [["tower", -13, 6], ["tower", 13, 6]], [[-2, -2.5, 2, 90], [1, -2.5, 2, 90]]),
  "lone-torch": village([[0, 0, 10]], []),
  "dark-houses": village([[-9, 5.5, 10], [0, 5.5, 10], [9, 5.5, 10]], [["tower", -9, 0], ["storehouse", 0, 0], ["forge", 9, 0]]),
  "village-centre": village([[-10, 6, 10], [9, 7, 10], [-9, -8, 10], [10, -7, 10], [0, 3, 18]], [["storehouse", 0, -4], ["forge", -7, -1], ["tower", 7, 1], ["tower", -3, 9]], [[-2, 0, 2, 270], [3, 0, 2, 200], [1.5, -7.5, 2, 90]], [0, 0]),
  // 32 lights as a big town has them, 8 m apart, four of them braziers; `heavy`: a brazier every 5 m, more than anybody builds
  "full-town": village(Array.from({ length: 32 }, (_, i) => [-28 + (i % 8) * 8, -12 + Math.floor(i / 8) * 8, [10, 13, 18, 21].includes(i) ? 18 : 10]), Array.from({ length: 15 }, (_, i) => [["tower", "forge", "storehouse"][i % 3], -20 + (i % 5) * 10, -8 + Math.floor(i / 5) * 8])),
  // a town whose lights are nearly all braziers, 3 to 4 m apart: 27 in a 1v1 town, 24 in a 6v6 one
  "braziers-1v1": village(Array.from({ length: 27 }, (_, i) => [-14 + (i % 9) * 3.5, [-6.5, 2, 6.5][Math.floor(i / 9)], 18]), [["storehouse", 0, -2.5], ["forge", -7, -2.5], ["tower", 7, -2.5], ["tower", -12, -2.5], ["tower", 12, -2.5]]),
  "braziers-6v6": village(Array.from({ length: 24 }, (_, i) => [-14 + (i % 8) * 4, [-9, 0, 9][Math.floor(i / 8)], 18]), Array.from({ length: 10 }, (_, i) => [["tower", "forge", "storehouse", "tower", "tower"][i % 5], -14 + (i % 5) * 7, i < 5 ? -4.5 : 4.5])),
  heavy: village(Array.from({ length: 32 }, (_, i) => [-17.5 + (i % 8) * 5, -9 + Math.floor(i / 8) * 6, i % 5 < 3 ? 18 : 10]), Array.from({ length: 15 }, (_, i) => [["tower", "forge", "storehouse"][i % 3], -16 + (i % 5) * 8, -6 + Math.floor(i / 5) * 6])),
};
let bad = 0;
if (flag("check")) for (const ground of [false, true]) {
  const r = await call(`L.check((await (await fetch("/src/games/fangLight.fixture.json")).json()).squares, ${ground})`);
  console.log(`check${ground ? ", the ground outside every box" : ""}: ${r.spots} spots in ${r.squares} squares, ${r.bad} drawn otherwise than the server says (largest ${r.off.toFixed(3)}); ${r.atEdge} within 0.25 m of an edge`); if (r.bad) { bad = 1; console.log(JSON.stringify(r.wrong)); }
}
if (flag("steps")) { // no edge on the ground is a step: `arc`, where a clear brazier passes 0.67 beside a stronger light's shadow that a torch closes, then towns by the dice
  const arc = { l: [[-8, 3, 18, 1], [0, -6.5, 10, 1], [0, 13.3, 18, 1]], b: [[-5.5, 1.5, -2.5, 4.5]], at: [0, 0] };
  let seed = 7; const dice = () => (seed = (seed * 16807) % 2147483647) / 2147483647, towns = Array.from({ length: Number(arg("towns", "300")) }, () => { // nothing within 3 m of a light: near its post an edge is a ray wide, less than two spots
    const l = Array.from({ length: 6 }, () => { const a = 2 * Math.PI * dice(), R = dice() < 0.5 ? 18 : 10, d = 4 + dice() * (R - 5); return [d * Math.cos(a), d * Math.sin(a), R, 1]; });
    const b = Array.from({ length: 40 }, () => { const a = 2 * Math.PI * dice(), d = 3.5 + 9 * dice(); return [d * Math.cos(a), d * Math.sin(a)]; }).filter(([x, y]) => l.every(([p, q]) => Math.max(Math.abs(p - x), Math.abs(q - y)) > 1.6)).slice(0, 5).map(([x, y]) => [x - 1.5, y - 1.5, x + 1.5, y + 1.5]);
    return { l, b, at: [0, 0] }; });
  for (const side of [0, 1]) {
    const [a] = await call(`L.steps(${JSON.stringify([arc])},${side},1,true)`), all = await call(`L.steps(${JSON.stringify(towns)},${side},0.5)`), worst = all.map((r, i) => [r.step, i, r.x, r.y]).sort((x, y) => y[0] - x[0]);
    console.log(`steps side ${side}: across the arc the largest change in 8 mm is ${a.step.toFixed(3)}, along it ${a.line.filter((_, i) => i % 16 === 0).map((v) => v.toFixed(2)).join(" ")}; ${towns.length} towns, in 4 mm: ${worst.slice(0, 6).map((w) => `${w[0].toFixed(3)} (${w[1]})`).join(", ")}, ${worst.filter((w) => w[0] > 0.1).length} over 0.1`);
    if (a.step > 0.15 || worst[0][0] > 0.2) bad = 1; // a soft edge of a ray's width near a light is 0.16 at most here; where two edges cross, one town in 300 or fewer has a step a few cm long
    if (arg("dump")) writeFileSync(arg("dump") + side, JSON.stringify(worst.slice(0, 40).map((w) => ({ ...towns[w[1]], step: w[0], at: [w[2], w[3]] }))));
  }
}
if (flag("luma")) for (const side of [0, 1]) { // LS-R12: the ground in the gap is as bright as the same ground with no light at all; beside it the pool stands
  const at = [[3.5, 0], [4.5, 0.5], [4.5, -0.5]].map(([x, y]) => [vx + x, vy + y]), lit = [[vx - 4, vy - 3], [vx - 4, vy + 3]], sc = { ...SCENES["one-torch-behind-a-tower"], units: [], side, shadows: true };
  const mean = (a) => a.reduce((n, v) => n + v, 0) / a.length, [gap, pool] = (await call(`(L.set(${JSON.stringify(sc)}),[L.luma(${JSON.stringify(at)}),L.luma(${JSON.stringify(lit)})])`)).map(mean), none = mean(await call(`(L.light(0,false),L.luma(${JSON.stringify(at)}))`));
  console.log(`luma side ${side}: in the gap ${gap.toFixed(3)}, the same ground unlit ${none.toFixed(3)}, in the pool ${pool.toFixed(3)}`); if (gap < none - 0.01 || gap > none + 0.02 || pool < gap + 0.1) bad = 1;
}
if (flag("time")) for (const [name, sc] of arg("scene") ? Object.entries(JSON.parse(readFileSync(arg("scene"), "utf8"))) : Object.entries(SCENES).filter(([n]) => new RegExp(arg("only", "heavy|full|village|braziers")).test(n))) for (const side of [0, 1]) {
  const info = await call(`(L.set(${JSON.stringify({ ...sc, side, shadows: true })}),L.info())`), off = await call(`(L.shadows(false),L.info())`);
  // short calls, so that a busy machine doesn't cut one off; each round's own two times are compared, the middle of all rounds counts
  const runs = []; for (let k = 0; k < 10; k++) runs.push(...await call("L.time()"));
  const mid = (a, q = 0.5) => a.sort((x, y) => x - y)[Math.floor(a.length * q)], more = (q) => ((mid(runs.map(([a, b]) => b / a), q) - 1) * 100).toFixed(1);
  const most = /^(full-town|village-centre)$/.test(name) ? 0 : /^(heavy|braziers)/.test(name) ? (H < 500 ? 16 : 12) : Infinity; // LS-R10
  if (Number(more(0.5)) > most) { bad = 1; console.log(`FAIL over LS-R10's ${most}% at ${W}x${H}:`); }
  console.log(`${W}x${H} ${name} side ${side}: ${info.slots} lights in the picture, frame ms without ${mid(runs.map((r) => r[0])).toFixed(2)} / with ${mid(runs.map((r) => r[1])).toFixed(2)}, ${more(0.5)}% longer (${more(0.25)} to ${more(0.75)}); calls ${off.calls} / ${info.calls}, triangles ${off.triangles} / ${info.triangles}`);
}
if (flag("shots")) for (const [name, sc] of arg("scene") ? Object.entries(JSON.parse(readFileSync(arg("scene"), "utf8"))) : Object.entries(SCENES).filter(([n]) => arg("only") ? new RegExp(arg("only")).test(n) : flag("all") || (n !== "heavy" && n !== "full-town"))) for (const side of [0, 1]) for (const on of [false, true]) {
  // a person is never told of a vampire in the dark: only the vampire's own view has it
  const units = []; for (let i = 0; i < (sc.units ?? []).length; i += 7) if (side === 1 || sc.units[i + 1] !== 1) units.push(...sc.units.slice(i, i + 7));
  const url = await call(`(L.set(${JSON.stringify({ ...sc, units, side, shadows: on })}),L.shot())`); // the models load on their first frame
  await sleep(1200); const again = await call("L.shot(3)");
  writeFileSync(join(out, `${name}-${W}-${side ? "vampire" : "person"}-${on ? "shadows" : "today"}.png`), Buffer.from((again || url).split(",")[1], "base64"));
}
if (flag("walls")) { // the luma of the buildings' own parts, as the camera sees them
  const PARTS = { 6: { wall: [[-2.7, 0.4, 1.88], [-0.8, 2.6, 1.88]], door: [[-0.5, 0.2, 1.8], [0.4, 1.8, 1.8]], eave: [[-3, 3.25, 1.7], [3, 3.25, 2.2]], roof: [[-2.8, 3.5, 0.5], [2.8, 3.5, 1.3]], "far roof": [[-2.8, 3.7, -0.9], [2.8, 3.7, -0.3]] },
    2: { leg: [[1.2, 0.5, 1.49], [1.44, 5.2, 1.49]], ladder: [[-0.28, 0.5, 1.09], [0.28, 5.2, 1.09]], hatch: [[-0.2, 5.95, 1.47], [0.2, 6.8, 1.47]], planks: [[0.4, 5.95, 1.5], [1.3, 6.8, 1.5]], roof: [[-1.2, 8.1, 0.6], [1.2, 8.1, 1.4]], fascia: [[-1.6, 7.88, 1.75], [1.6, 8, 1.75]] },
    7: { "side wall": [[-1.7, 0.3, 1.61], [-1.5, 1.2, 1.61]], yard: [[-0.4, 0.1, 0.75], [0.4, 0.4, 0.75]], roof: [[-1.6, 2.35, -1], [1.6, 2.35, -0.5]] } };
  for (const [name, sc] of arg("scene") ? Object.entries(JSON.parse(readFileSync(arg("scene"), "utf8"))) : ["dark-houses", "village-centre"].map((n) => [n, SCENES[n]])) for (const side of [0, 1]) {
    await call(`(L.set(${JSON.stringify({ ...sc, units: [], side, shadows: true })}),1)`); await sleep(1200);
    for (const b of sc.buildings) if (PARTS[b[1]]) {
      const got = []; for (const [part, [f, t]] of Object.entries(PARTS[b[1]])) { const [v, n] = await call(`L.wall(${b[0]},${JSON.stringify(f)},${JSON.stringify(t)})`); if (n > 10) got.push(`${part} ${v.toFixed(3)}`); }
      if (got.length) console.log(`${W}x${H} ${name} ${side ? "vampire" : "person"} ${Object.keys(KIND).find((k) => KIND[k] === b[1])} ${b[0]} at ${(b[2] + b[4]) / 2 - sc.at[0]},${(b[3] + b[5]) / 2 - sc.at[1]}: ${got.join(", ")}`);
    }
  }
}
if (arg("clips")) { // 6 s at 30 frames a second, each frame drawn, then played into a recorder
  const FPS = 30, ALL = 180, lerp = (P, s) => { let k = 0; while (k < P.length - 2 && s > P[k + 1][0]) k++; const [a, b] = [P[k], P[k + 1]], q = Math.min(1, Math.max(0, (s - a[0]) / (b[0] - a[0]))); return { x: a[1] + (b[1] - a[1]) * q, y: a[2] + (b[2] - a[2]) * q, a: Math.round((Math.atan2(b[2] - a[2], b[1] - a[1]) * 180) / Math.PI) }; };
  const one = (u, kind) => [901, kind, Math.round((vx + u.x) * 10), Math.round((vy + u.y) * 10), u.a, 1, 100], C = SCENES["village-centre"], A = SCENES["one-torch-behind-a-tower"], mid = [vx, vy];
  const HOUSE = village([[-2, 5, 10], [-11, -3, 10]], [["storehouse", 0, 0]], [[1, -6, 2, 90]], [0, -1]);
  const CLIPS = { a: { sc: C, at: () => C.at, units: () => C.units },
    // south past the tower, then west along the storehouse's front, over the shadows' edges both ways
    b: { sc: { ...C, buildings: [...C.buildings] }, path: [[0, 4.3, 8], [2.4, 4.3, -2], [3.4, 3.5, -7.5], [6, -8, -7.5]], hero: true },
    c: { sc: A, at: () => mid, path: [[0, 0.5, -6], [2.9, 5.5, 0], [3.1, 5.5, 0], [6, 0.5, -6]] },
    d: { sc: HOUSE, at: () => HOUSE.at, units: () => HOUSE.units, dark: (s) => (s >= 2 && s < 4 ? [0] : []) } };
  for (const name of arg("clips").split(",")) for (const side of [0, 1]) {
    const c = CLIPS[name]; await call(`(L.set(${JSON.stringify({ ...c.sc, side, shadows: true, units: [] })}),1)`); await sleep(1500); await p.ev("window.__film=[]");
    for (let k = -8; k < ALL; k++) { const s = Math.max(0, k / FPS), u = c.path && lerp(c.path, s), at = c.hero ? [vx + u.x, vy + u.y] : c.at(s), units = u ? one(u, c.hero ? 0 : 2) : c.units(s), dark = c.dark ? c.dark(s) : [];
      await p.ev(`(()=>{const f=window.__fangLight.film(${(s * 1000).toFixed(1)},${JSON.stringify(at)},${JSON.stringify(units)},${JSON.stringify(dark)});if(${k}>=0)window.__film.push(f);return 1})()`); }
    const save = async (e, file) => { const n = await p.ev(`(async()=>{window.__out=await ${e};return window.__out.length})()`); let s = ""; for (let i = 0; i < n; i += 4e6) s += await p.ev(`window.__out.slice(${i},${i + 4e6})`); writeFileSync(join(out, file), Buffer.from(s, "base64")); };
    const load = `const I=await Promise.all(window.__film.map(async(u)=>{const i=new Image();i.src=u;await i.decode();return i}));const w=I[0].width,h=I[0].height,c=document.createElement("canvas"),g=c.getContext("2d");`;
    const base = `clip-${name}-${W}-${side ? "vampire" : "person"}`, kind = await p.ev(`MediaRecorder.isTypeSupported("video/mp4;codecs=avc1.640028")?"mp4":"webm"`);
    await save(`(async()=>{${load}c.width=w*3;c.height=h*4;for(let k=0;k<12;k++)g.drawImage(I[Math.round(k*${(ALL - 1) / 11})],(k%3)*w,Math.floor(k/3)*h);return c.toDataURL("image/jpeg",0.85).split(",")[1]})()`, `${base}.jpg`);
    await save(`(async()=>{${load}c.width=w&~1;c.height=h&~1;g.drawImage(I[0],0,0);const r=new MediaRecorder(c.captureStream(${FPS}),{mimeType:${JSON.stringify(kind)}==="mp4"?"video/mp4;codecs=avc1.640028":"video/webm;codecs=vp9",videoBitsPerSecond:16e6}),q=[];r.ondataavailable=(e)=>q.push(e.data);const end=new Promise((ok)=>r.onstop=ok);r.start();const t0=performance.now();await new Promise((ok)=>{const f=()=>{const k=Math.floor((performance.now()-t0)*${FPS}/1000);g.drawImage(I[Math.min(k,I.length-1)],0,0);k<I.length?requestAnimationFrame(f):ok()};f()});r.stop();await end;const b=new Uint8Array(await new Blob(q).arrayBuffer());let s="";for(let i=0;i<b.length;i+=32768)s+=String.fromCharCode(...b.subarray(i,i+32768));return btoa(s)})()`, `${base}.${kind}`);
    console.log(`${base}.${kind}: ${ALL} frames`);
  }
}
const real = errors.filter((e) => !/removed|renamed/.test(e)); console.log(`page errors: ${real.length}`, real.slice(0, 3).join(" | ").slice(0, 600));
process.exit(bad || real.length ? 1 : 0);
