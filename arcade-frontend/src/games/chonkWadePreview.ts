// The Chonk wading preview (/chonk-sticks?preview=wade; the Menagerie's Terrain page shows it in a frame): the real
// Chonk Sticks client fed a made-up scene, no server, so the owner can review the wadeable ford and chonks wading it
// (inventory plan step 3c, docs/art/chonk-sticks.md "River: a wadeable ford") before step 4 makes it live. The game
// camera, viewed as team 0. Options (default on, 0 turns one off): &wade (a chonk-0 and a chonk-6 orc crossing, turning,
// idling and walking out), &drag (a chonk hooked off its bank and dragged into the water), &throw (a chonk thrown into
// the water); &zoom=1 a 2x close-up following one of them (&follow=c0|c6|drag|throw, default c0: the game's own drawing
// at twice the size, not an upscale); &old=1 today's live river (switch off: the deep channel) for before/after;
// &t=<s> holds the scene at that time; &slow=<k> runs everything k times slower (the review tool's frame strips).
import chonk from "./chonk";
import { riverCost } from "./chonkArt";
import { BANK_SWITCH } from "./chonkBankLogic";
import { fountainCost } from "./chonkFountain";
import { chonkFit } from "./chonkFitLogic";
import { wadeCost } from "./chonkWade";
import { DRAG, THROW, WADERS, dragAt, dragPlan, pathAt, pathTime, throwAt, throwPlan } from "./chonkWadeScene";

const W = 1628, H = 612, RIVER: [number, number] = [540, 1088];
const SHOPS: [number, number, number, number][] = [[0, H / 2 - 30, 52, 60], [W - 52, H / 2 - 30, 52, 60]];

export function wadePreviewPage(app: HTMLElement) {
  const q = new URLSearchParams(location.search);
  const on = (k: string) => q.get(k) !== "0";
  const zoom = q.get("zoom") === "1", follow = q.get("follow") || "c0";
  let hold: number | null = q.has("t") ? Number(q.get("t")) : null;
  BANK_SWITCH.rockless = q.get("old") !== "1";
  const slow = Math.max(1, Number(q.get("slow")) || 1);
  if (slow > 1) { const real = performance.now.bind(performance); performance.now = () => real() / slow; } // the whole page's clock
  document.title = "Chonk wading preview";
  const canvas = document.createElement("canvas");
  const hud = document.createElement("div"); hud.className = "hud";
  const stage = document.createElement("div"); stage.className = "stage";
  stage.append(canvas, hud);
  app.append(stage);
  if (zoom) { document.documentElement.style.overflow = "hidden"; Object.assign(app.style, { width: "200vw", height: "200vh" }); }
  const g2 = canvas.getContext("2d")!;
  const client = chonk({ canvas, g2, hud, send: () => {}, meId: "me", role: "player", toast: () => {} });
  const roster = [["me", "You", 0, 1], ["c0", "Wader", 0, 2], ["c6", "Big Wader", 1, 3], ["hk", "Hooker", 1, 4], ["drag", "Dragged", 0, 5], ["throw", "Flung", 1, 6]];
  const row = (id: string, tm: number, x: number, y: number, r: number, a = 0, lv = 0, extra: object = {}) => ({ id, tm, x, y, a, r, hp: 100, mhp: 100, ...(lv ? { lv } : {}), ...extra });
  const t0 = performance.now();
  const where = new Map<string, [number, number]>();
  const scene = (t: number) => {
    const chonks: any[] = [row("me", 0, 120, 560, 22, 0)], hooks: any[] = [];
    if (on("wade")) for (const w of WADERS) { const [x, y, a] = pathAt(w.path, t); chonks.push(row(w.id, w.tm, x, y, w.r, a, w.lv)); }
    if (on("drag")) {
      const d = dragAt(t), [tx, ty] = DRAG.thrower;
      chonks.push(row("hk", 1, tx, ty, 22, Math.atan2(DRAG.victim[1] - ty, DRAG.victim[0] - tx)));
      chonks.push(row("drag", 0, d.me[0], d.me[1], DRAG.r, d.me[2], 2, d.me[3] ? { dr: true } : {}));
      if (d.hook) hooks.push({ o: "hk", x: d.hook[0], y: d.hook[1], r: 13 });
    }
    if (on("throw")) { const th = throwAt(t); chonks.push(row("throw", 1, th.x, th.y, THROW.r, th.a, 3, th.air ? { z: th.z, dr: true } : {})); }
    for (const c of chonks) where.set(c.id, [c.x, c.y]);
    return {
      w: W, h: H, river: RIVER, rocks: [], limit: 10, roster, rows: roster.map(([id]) => [id, 0, 0, 0, 0]),
      score: [0, 0], chonks, hooks, snack: null,
      me: { id: "me", tm: 0, alive: true, respawn: 0, cd: 0, range: 818, x: 120, y: 560, gold: 0, up: {}, shop: false, inv: [] },
    };
  };
  const stat = { shops: SHOPS, price: 100, max: 20, stats: {}, slots: 6, items_v: 0 };
  let first = true;
  const push = () => {
    const t = hold ?? (performance.now() - t0) / 1000;
    client.state(scene(t), [], first ? stat : undefined, performance.now());
    first = false;
  };
  push();
  setInterval(push, 1000 / 30);
  const fit = () => chonkFit(canvas.clientWidth, canvas.clientHeight, W, H);
  const frame = () => {
    client.frame(performance.now());
    if (zoom) {
      const f = fit(), r = canvas.getBoundingClientRect(), [x, y] = where.get(follow) ?? [W / 2, H / 2];
      window.scrollTo(r.left + window.scrollX + f.ox + x * f.s - innerWidth / 2, r.top + window.scrollY + f.oy + (y - 40) * f.s - innerHeight / 2);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  // for the review tool (tools/wade-review): hold the scene, the world-to-page mapping, where everyone is, the costs
  (window as any).__wadePreview = { fit, canvas, setT: (t: number | null) => { hold = t; }, W, H, RIVER, where: () => Object.fromEntries(where),
    cost: () => ({ wade: wadeCost.ms, flow: riverCost.flow, fountain: fountainCost.ms, ...wadeCost }),
    sceneT: () => hold ?? (performance.now() - t0) / 1000, plans: { drag: dragPlan(), throw: throwPlan(), c0: pathTime(WADERS[0].path), c6: pathTime(WADERS[1].path) } };
}
