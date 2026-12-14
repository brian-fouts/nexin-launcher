// Shroom World archer volley in motion (plan docs/feedback-2026-12-13.md step 8, brief docs/art/shroom-world.md "Step 8:
// real arrows", review in motion): the shroom-review recording of the real server game (its record.py: ~62 s of a level,
// a reviewer standing beside an archer spot) replayed through the real client (escape.ts) at 60 Hz. save.mjs drives it
// over the DevTools protocol and screenshots the page (the game's stacked layers composited, as players see them)
// every 1/15 s from before the focus archer's last draw to after her arrow sticks.
//
// Run: in ../shroom-review: python3 record.py 2 archer .out/L2.json and copy the private Shroom World models to
// .out/art/ (see its review.ts); start the arcade-frontend dev server; node save.mjs <base url> <out dir> [L2].
import * as THREE from "three";
import escape from "../../src/games/escape";

THREE.DefaultLoadingManager.setURLModifier((u) => u.replace(/^\/art\/characters\/game\//, "/tools/shroom-review/.out/art/"));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function run() {
  const rec = new URLSearchParams(location.search).get("rec") ?? "L2";
  const data = await (await fetch(`/tools/shroom-review/.out/${rec}.json`)).json();
  const canvas = document.getElementById("game") as HTMLCanvasElement;
  const label = document.getElementById("label")!;
  const g2 = canvas.getContext("2d")!;
  const client = escape({ canvas, g2, hud: document.getElementById("hud")!, send: () => {}, meId: "p1", role: "watcher", toast: () => {} });
  const T0 = 100_000, at = (t: number) => T0 + t * 1000;
  const snaps: any[] = data.snaps;
  client.state(snaps[0].g, [], data.static, at(snaps[0].t));
  for (let k = 0; k < 40; k++) { client.frame(at(snaps[0].t) + 1); await wait(250); } // models load (real time)
  // the focus archer's last blast with a second of recording after it
  let tb = -1;
  for (let i = 1; i < snaps.length; i++) if (snaps[i].g.en[data.focus]?.bl && !snaps[i - 1].g.en[data.focus]?.bl && snaps[i].t < snaps[snaps.length - 1].t - 1) tb = snaps[i].t;
  let si = 0, ft = snaps[0].t;
  const step = (n: number) => {
    for (let k = 0; k < n; k++, ft += 1 / 60) {
      while (si < snaps.length && snaps[si].t <= ft + 1e-6) { client.state(snaps[si].g, snaps[si].fx, undefined, at(snaps[si].t)); si++; }
      client.frame(at(ft));
    }
    label.textContent = `${rec} ${ft.toFixed(3)} s (server), ${Math.round((ft - tb) * 1000)} ms from the blast`;
  };
  (window as any).__info = () => ({ tb, end: snaps[snaps.length - 1].t });
  (window as any).__seek = async (t: number) => { while (ft < t - 1e-6) { step(Math.min(60, Math.ceil((t - ft) * 60))); await wait(0); } return ft; };
  (window as any).__step = (n: number) => { step(n); return ft; };
  (window as any).__ready = true;
}
run().catch((e) => { (window as any).__error = String(e); });
