// Shroom World click check (plan docs/feedback-2026-12-13.md step 4, CTO SW6, feedback 4ed033c6): a recording (record.py)
// replayed through the real client (escape.ts) as the player, trip forced to ?trip=, the clock frozen at ?t= s.
// window.__spot(wx, wy) gives the screen point (CSS px) where the paths picture shows world point (wx, wy), read from
// the DOM as the browser composites it (the tile layer's CSS transform and the world origin of its 1:1 window copy).
// click.mjs clicks there with real mouse input; window.__sent holds what the client sent.
import escape from "../../src/games/escape";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const q = new URLSearchParams(location.search);
const W = window as any;
W.__sent = [];

// the tile window copy: drawImage(map, x0, y0, w, h, 0, 0, w, h) into the tile canvas (escapeLayers.tiles)
let tileEl: HTMLCanvasElement | null = null, x0 = 0, y0 = 0;
const di = CanvasRenderingContext2D.prototype.drawImage as any;
CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...a: any[]) {
  if (a.length === 9 && a[5] === 0 && a[6] === 0 && this.canvas.style.transformOrigin === "0px 0px") { tileEl = this.canvas; x0 = a[1]; y0 = a[2]; }
  return di.apply(this, a);
} as any;

async function run() {
  const rec = q.get("rec") ?? "L1", trip = Number(q.get("trip") ?? 2), t = Number(q.get("t") ?? 6);
  const data = await (await fetch(`/tools/shroom-perf/.out/${rec}.json`)).json();
  const snaps: any[] = data.snaps;
  for (const s of snaps) for (const p of s.g.pl) if (p.id === "p1") p.su = trip;
  const canvas = document.getElementById("game") as HTMLCanvasElement;
  const client = escape({ canvas, g2: canvas.getContext("2d")!, hud: document.getElementById("hud")!, send: (m: any) => W.__sent.push(m),
    meId: "p1", role: "player", toast: () => {} } as any);
  const T0 = 100_000;
  let si = 0;
  const feed = (el: number) => {
    while (si < snaps.length && snaps[si].t - snaps[0].t <= el) { client.state(structuredClone(snaps[si].g), snaps[si].fx, si === 0 ? data.static : undefined, T0 + (snaps[si].t - snaps[0].t) * 1000); si++; }
    return T0 + el * 1000;
  };
  feed(0);
  for (let k = 0; k < 40; k++) { client.frame(feed(0) + 1); await wait(25); }
  for (let el = 0; el < t; el += 1 / 60) client.frame(feed(el));
  W.__frame = () => client.frame(feed(t)); // the same frame again (frozen clock): the picture stays put for the click
  W.__frame();
  W.__spot = (wx: number, wy: number) => {
    const m = new DOMMatrix(getComputedStyle(tileEl!).transform), box = tileEl!.parentElement!.getBoundingClientRect();
    const p = m.transformPoint(new DOMPoint(wx - x0, wy - y0));
    return { x: box.left + p.x, y: box.top + p.y };
  };
  W.__me = snaps[Math.min(si, snaps.length) - 1].g.pl.find((p: any) => p.id === "p1");
  W.__map = data.static;
  W.__ready = true;
}
run().catch((e) => { W.__error = String(e?.stack ?? e); });
