// Shroom World heroes' idle review (plan docs/feedback-2026-12-13.md step 3, SW5): a recording of the real server game
// (record.py: the four heroes side by side doing stop, stand, start and stop-start) replayed through the real client
// (escape.ts) at 60 Hz. save.mjs drives it over the DevTools protocol: window.__step() plays 2 frames (30 fps out) and
// save.mjs screenshots the page (the game's stacked layers composited by the browser, as players see them).
//
// Run: python3 record.py .out/idle.json; copy the private hero models (art package game LOD: swordsman knight pirate
// ganfaul) to .out/art/ (gitignored); start the arcade-frontend dev server; node save.mjs <base url> <out dir>.
import * as THREE from "three";
import escape from "../../src/games/escape";

THREE.DefaultLoadingManager.setURLModifier((u) => u.replace(/^\/art\/characters\/game\//, "/tools/idle-review/.out/art/"));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function run() {
  const data = await (await fetch("/tools/idle-review/.out/idle.json")).json();
  const canvas = document.getElementById("game") as HTMLCanvasElement;
  const label = document.getElementById("label")!;
  const g2 = canvas.getContext("2d")!;
  const client = escape({ canvas, g2, hud: document.getElementById("hud")!, send: () => {}, meId: "p1", role: "watcher", toast: () => {} });
  const T0 = 100_000, at = (t: number) => T0 + t * 1000;
  const snaps: any[] = data.snaps, marks: { t: number; what: string }[] = data.marks;
  client.state(snaps[0].g, [], data.static, at(snaps[0].t));
  for (let k = 0; k < 40; k++) { client.frame(at(snaps[0].t) + 1); await wait(250); } // models load (real time)
  const end = snaps[snaps.length - 1].t;
  let si = 0, ft = snaps[0].t;
  (window as any).__step = () => {
    if (ft > end) { client.destroy(); return false; }
    for (let k = 0; k < 2; k++, ft += 1 / 60) {
      while (si < snaps.length && snaps[si].t <= ft + 1e-6) { client.state(snaps[si].g, snaps[si].fx, undefined, at(snaps[si].t)); si++; }
      client.frame(at(ft));
    }
    const m = [...marks].reverse().find((x) => x.t <= ft + 1e-6);
    label.textContent = `${ft.toFixed(2)} s (server)  ${m?.what ?? ""}   left to right: Paladin, Knight, Gunslinger, Wizard`;
    return true;
  };
  (window as any).__ready = true;
}
run().catch((e) => { (window as any).__error = String(e); });
