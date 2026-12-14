// The Chonk wall preview (/chonk-sticks?preview=wall; the Menagerie's "Chonk wall"): the real Chonk Sticks client fed a
// made-up scene, no server, so the owner can review the Wall (inventory plan step 6, docs/art/chonk-sticks.md
// "Inventory plan step 6: the Wall"): two Walls planted, one on the grass and one in the river; a grapple bites the bank
// one, enemy hooks hit it to destruction, the river one times out; a chonk 0 and a chonk 6 stand beside them for scale.
// Game camera, viewed as team 0. Options: &zoom=1 a 2x close-up (&follow=river or 1: the river Wall; else the bank one);
// &t=<s> holds the scene; &slow=<k> runs everything k times slower (the review tool's frame strips).
import chonk from "./chonk";
import { BANK_SWITCH } from "./chonkBankLogic";
import { WallFx } from "./chonkWall";
import { GRAPPLE, WALL_PERIOD, WALL_SPOTS, grappleAt, wallEvents, wallRows } from "./chonkWallScene";
import { chonkFit } from "./chonkFitLogic";

const W = 1628, H = 612, RIVER: [number, number] = [540, 1088];
const SHOPS: [number, number, number, number][] = [[0, H / 2 - 30, 52, 60], [W - 52, H / 2 - 30, 52, 60]];

export function wallPreviewPage(app: HTMLElement) {
  const q = new URLSearchParams(location.search);
  const zoom = q.get("zoom") === "1", follow = q.get("follow") === "river" || q.get("follow") === "1" ? WALL_SPOTS.river : WALL_SPOTS.bank;
  let hold: number | null = q.has("t") ? Number(q.get("t")) : null;
  BANK_SWITCH.rockless = true;
  const slow = Math.max(1, Number(q.get("slow")) || 1);
  if (slow > 1) { const real = performance.now.bind(performance); performance.now = () => real() / slow; } // the whole page's clock
  document.title = "Chonk wall preview";
  const canvas = document.createElement("canvas");
  const hud = document.createElement("div"); hud.className = "hud";
  const stage = document.createElement("div"); stage.className = "stage";
  stage.append(canvas, hud);
  app.append(stage);
  if (zoom) { document.documentElement.style.overflow = "hidden"; Object.assign(app.style, { width: "200vw", height: "200vh" }); }
  const g2 = canvas.getContext("2d")!;
  const client = chonk({ canvas, g2, hud, send: () => {}, meId: "me", role: "player", toast: () => {} });
  const roster = [["me", "You", 0, 1], ["a1", "Ally", 0, 2], ["big", "Chonk", 0, 3], ["foe", "Foe", 1, 4]];
  const row = (id: string, tm: number, x: number, y: number, a = 0, lv = 0) => ({ id, tm, x, y, a, r: 22 + 3 * lv, hp: 100, mhp: 100, ...(lv ? { lv } : {}) });
  const t0 = performance.now();
  const scene = (t: number) => {
    const gr = grappleAt(t);
    const chonks = [row("me", 0, WALL_SPOTS.bank.x - 70, WALL_SPOTS.bank.y + 80, 0), row(GRAPPLE.pid, 0, gr.px, gr.py, Math.PI),
      row("big", 0, WALL_SPOTS.river.x - 80, WALL_SPOTS.river.y + 40, 0, 6)];
    return {
      w: W, h: H, river: RIVER, rocks: [], limit: 10, roster, rows: roster.map(([id]) => [id, 0, 0, 0, 0]),
      score: [0, 0], chonks, hooks: [], snack: null, fx_on: wallRows(t), ...(gr.rows.length ? { grapples: gr.rows } : {}),
      me: { id: "me", tm: 0, x: chonks[0].x, y: chonks[0].y, alive: true, respawn: 0, cd: 0, range: 818, gold: 0, up: {}, shop: false, inv: [] },
    };
  };
  const stat = { shops: SHOPS, price: 100, max: 20, stats: {}, slots: 6, items_v: 0 };
  let first = true, lastT = -1;
  const sceneT = () => hold ?? (performance.now() - t0) / 1000;
  const push = () => {
    const t = sceneT(), ev = hold === null && lastT >= 0 ? wallEvents(lastT, t) : [];
    lastT = t;
    client.state(scene(t), ev, first ? stat : undefined, performance.now()); first = false;
  };
  push();
  setInterval(push, 1000 / 30);
  const fit = () => chonkFit(canvas.clientWidth, canvas.clientHeight, W, H);
  const frame = () => {
    client.frame(performance.now());
    if (zoom) {
      const f = fit(), r = canvas.getBoundingClientRect();
      window.scrollTo(r.left + window.scrollX + f.ox + follow.x * f.s - innerWidth / 2, r.top + window.scrollY + f.oy + (follow.y - 20) * f.s - innerHeight / 2);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  // for the review tool (tools/wall-review): the scene clock, the world-to-page mapping, the costs
  (window as any).__wallPreview = { fit, canvas, setT: (t: number | null) => { hold = t; }, W, H, RIVER, spots: WALL_SPOTS, period: WALL_PERIOD,
    sceneT, cost: () => ({ wall: WallFx.lastMs }) };
}
