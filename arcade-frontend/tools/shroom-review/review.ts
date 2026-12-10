// Review shots of Shroom World's ground damage (docs/art/shroom-world.md step 10) at the game camera: a recording of
// the real server game (record.py: ~62 s of a level, a reviewer standing beside an archer or dragon spot) replayed
// through the real client (escape.ts), every frame, so the marks build up exactly as in play.
//
// Run: python3 record.py 2 archer .out/L2.json; python3 record.py 5 dragon .out/L5.json; copy the private Shroom World
// models (art package game LOD: swordsman knight pirate ganfaul mutant nightshade troll archer fire-dragon) to
// .out/art/ (gitignored); start the arcade-frontend dev server; open /tools/shroom-review/index.html?rec=L2 (or L5);
// when done, window.__review and <pre id="out"> hold { name: PNG data URL } (save.py saves them).
import * as THREE from "three";
import escape from "../../src/games/escape";

THREE.DefaultLoadingManager.setURLModifier((u) => u.replace(/^\/art\/characters\/game\//, "/tools/shroom-review/.out/art/"));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function run() {
  const rec = new URLSearchParams(location.search).get("rec") ?? "L2";
  const data = await (await fetch(`/tools/shroom-review/.out/${rec}.json`)).json();
  const canvas = document.getElementById("game") as HTMLCanvasElement;
  const g2 = canvas.getContext("2d")!;
  const client = escape({ canvas, g2, hud: document.getElementById("hud")!, send: () => {}, meId: "p1", role: "watcher", toast: () => {} });
  const T0 = 100_000, at = (t: number) => T0 + t * 1000;
  const out: Record<string, string> = {};
  const snaps: any[] = data.snaps;
  // warm-up: the first state and frames load the models (real time), before the replay runs
  client.state(snaps[0].g, [], data.static, at(snaps[0].t));
  for (let k = 0; k < 40; k++) { client.frame(at(snaps[0].t) + 1); await wait(250); }
  const caps: { name: string; t: number }[] = data.captures;
  let ci = 0;
  for (let i = 0; i < snaps.length; i++) {
    const s = snaps[i], next = snaps[i + 1]?.t ?? s.t + 1 / 15;
    client.state(s.g, s.fx, undefined, at(s.t));
    for (let ft = s.t; ft < next - 1e-6; ft += 1 / 60) { // the client's frames at 60 Hz between states
      client.frame(at(ft));
      while (ci < caps.length && ft + 1 / 60 > caps[ci].t) {
        await wait(30);
        client.frame(at(ft));
        out[caps[ci].name] = canvas.toDataURL("image/png");
        ci++;
      }
    }
    if (i % 60 === 0) await wait(0);
  }
  client.destroy();
  (window as any).__review = out;
  const pre = document.createElement("pre"); pre.id = "out"; pre.textContent = JSON.stringify(out); document.body.append(pre);
}
run().catch((e) => { (window as any).__review = { error: String(e) }; const pre = document.createElement("pre"); pre.id = "out"; pre.textContent = JSON.stringify({ error: String(e) }); document.body.append(pre); });
