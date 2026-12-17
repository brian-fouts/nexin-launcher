// Ice Shenanigans board review (feedback 2026-12-17 step 8, AD7): a recording of the real server game (record.py)
// replayed through the real client (escape.ts) at the game camera, then window.__review = "done" for save.mjs to
// screenshot the page (board + HUD). Open /tools/ice-review/index.html?rec=<name> on the arcade-frontend dev server.
import escape from "../../src/games/escape";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function run() {
  const q = new URLSearchParams(location.search), rec = q.get("rec") ?? "L2m", until = Number(q.get("until") ?? Infinity); // until: stop the replay at that recording time (s)
  (window as any).__prog = "fetch";
  const data = await (await fetch(`/tools/ice-review/.out/${rec}.json`)).json();
  const canvas = document.getElementById("game") as HTMLCanvasElement;
  const g2 = canvas.getContext("2d")!;
  const client = escape({ canvas, g2, hud: document.getElementById("hud")!, send: () => {}, meId: "p1", role: "player", toast: () => {} } as any);
  (window as any).__prog = "client";
  const T0 = 100_000, at = (t: number) => T0 + t * 1000;
  const snaps: any[] = data.snaps;
  client.state(snaps[0].g, [], data.static, at(snaps[0].t));
  (window as any).__prog = "state0";
  for (let k = 0; k < 40; k++) { client.frame(at(snaps[0].t) + 1); await wait(250); (window as any).__prog = `warm ${k}`; } // models and textures load
  for (let i = 0; i < snaps.length && snaps[i].t <= until; i++) {
    const s = snaps[i], next = snaps[i + 1]?.t ?? s.t + 1 / 15;
    client.state(s.g, s.fx, undefined, at(s.t));
    (window as any).__prog = `snap ${i}`;
    for (let ft = s.t; ft < next - 1e-6; ft += 1 / 60) { client.frame(at(ft)); await wait(5); }
  }
  (window as any).__review = "done";
}
run().catch((e) => { (window as any).__review = { error: String(e?.stack ?? e) }; });
