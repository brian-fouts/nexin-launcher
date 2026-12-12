// The Chonk fountain preview (/chonk-sticks?preview=fountain; the Menagerie's Terrain page shows it in a frame): the
// real Chonk Sticks client fed a made-up scene, no server, so the owner can review the river fountain (inventory plan
// step 3b, docs/art/chonk-sticks.md) before step 4 makes it live. The game camera (the whole map), viewed as team 0.
// Options (default on, 0 turns one off): &hook (a hook bouncing off it: the spark), &grapple (a grapple biting it),
// &wade (a chonk-0 and a chonk-6 orc walking round it in the water); &zoom=1 a 2x close-up round the fountain (the same
// drawing at twice the size, not an upscale); &debug=1 the r 45 collision circle as a 1 px outline; &t=<s> holds the
// scene at that time; &slow=<k> runs everything k times slower (the review tool's frame strips: 1/15 s and finer).
import chonk from "./chonk";
import { BANK_SWITCH } from "./chonkBankLogic";
import { fountainCost } from "./chonkFountain";
import { FOUNTAIN_R } from "./chonkFountainLogic";
import { FX, FY, HOOK, WADERS, eventsBetween, grappleAt, grapplePlan, hookAt, hookPlan, waderAt } from "./chonkFountainScene";
import { chonkFit } from "./chonkFitLogic";

const W = 1628, H = 612, RIVER: [number, number] = [540, 1088];
const SHOPS: [number, number, number, number][] = [[0, H / 2 - 30, 52, 60], [W - 52, H / 2 - 30, 52, 60]];

export function fountainPreviewPage(app: HTMLElement) {
  const q = new URLSearchParams(location.search);
  const on = (k: string) => q.get(k) !== "0";
  const zoom = q.get("zoom") === "1", debug = q.get("debug") === "1";
  let hold: number | null = q.has("t") ? Number(q.get("t")) : null;
  BANK_SWITCH.rockless = true;
  const slow = Math.max(1, Number(q.get("slow")) || 1);
  if (slow > 1) { const real = performance.now.bind(performance); performance.now = () => real() / slow; } // the whole page's clock
  document.title = "Chonk fountain preview";
  const canvas = document.createElement("canvas");
  const hud = document.createElement("div"); hud.className = "hud";
  const stage = document.createElement("div"); stage.className = "stage";
  stage.append(canvas, hud);
  app.append(stage);
  if (zoom) { // the page twice the window's size, scrolled to the fountain: the game's own drawing at 2x
    document.documentElement.style.overflow = "hidden";
    Object.assign(app.style, { width: "200vw", height: "200vh" });
  }
  const g2 = canvas.getContext("2d")!;
  const client = chonk({ canvas, g2, hud, send: () => {}, meId: "me", role: "player", toast: () => {} });
  const roster = [["me", "You", 0, 1], ["grap", "Grappler", 0, 2], ["c0", "Wader", 0, 3], ["c6", "Big Wader", 1, 4]];
  const row = (id: string, tm: number, x: number, y: number, r: number, a = 0, lv = 0) => ({ id, tm, x, y, a, r, hp: 100, mhp: 100, ...(lv ? { lv } : {}) });
  const t0 = performance.now();
  let last = -1;
  const scene = (t: number) => {
    const [hx0, hy0] = HOOK.from, chonks: any[] = [row("me", 0, hx0, hy0, 22, Math.atan2(FY - hy0, FX - hx0))];
    const hooks: any[] = [];
    const hk = on("hook") ? hookAt(t) : null;
    if (hk) hooks.push({ o: "me", x: hk[0], y: hk[1], r: 13 });
    if (on("grapple")) {
      const g = grappleAt(t);
      chonks.push(row("grap", 0, g.me[0], g.me[1], 22, Math.atan2(FY - g.me[1], FX - g.me[0])));
      if (g.hook) hooks.push({ o: "grap", x: g.hook[0], y: g.hook[1], r: 13 });
    }
    if (on("wade")) for (const w of WADERS) { const [x, y, a] = waderAt(w, t); chonks.push(row(w.id, w.id === "c6" ? 1 : 0, x, y, w.r, a, w.id === "c6" ? 6 : 0)); }
    return {
      w: W, h: H, river: RIVER, rocks: [], limit: 10, roster, rows: roster.map(([id]) => [id, 0, 0, 0, 0]),
      score: [0, 0], chonks, hooks, snack: null,
      me: { id: "me", tm: 0, alive: true, respawn: 0, cd: 0, range: 818, x: hx0, y: hy0, gold: 0, up: {}, shop: false, inv: [] },
    };
  };
  const stat = { shops: SHOPS, price: 100, max: 20, stats: {}, slots: 6, items_v: 0 };
  let first = true;
  const push = () => {
    const t = hold ?? (performance.now() - t0) / 1000;
    const ev = last >= 0 && t > last ? eventsBetween(last, t).filter((e) => (e.k === "spark" ? on("hook") : on("grapple"))) : [];
    last = t;
    client.state(scene(t), ev, first ? stat : undefined, performance.now());
    first = false;
  };
  push();
  setInterval(push, 1000 / 30);
  const fit = () => chonkFit(canvas.clientWidth, canvas.clientHeight, W, H);
  const frame = () => {
    client.frame(performance.now());
    if (debug) { // the collision circle, 1 px, over the game's drawing (the brief's ±6 check)
      const f = fit(), dpr = Math.min(2, window.devicePixelRatio || 1);
      g2.save(); g2.setTransform(dpr, 0, 0, dpr, 0, 0);
      g2.strokeStyle = "#ff00ff"; g2.lineWidth = 1;
      g2.beginPath(); g2.arc(f.ox + FX * f.s, f.oy + FY * f.s, FOUNTAIN_R * f.s, 0, Math.PI * 2); g2.stroke();
      g2.restore();
    }
    if (zoom) { const f = fit(), r = canvas.getBoundingClientRect(); window.scrollTo(r.left + window.scrollX + f.ox + FX * f.s - innerWidth / 2, r.top + window.scrollY + f.oy + FY * f.s - innerHeight / 2); }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  // for the review tool (tools/fountain-review): hold the scene, the world-to-page mapping
  (window as any).__fountainPreview = { fit, canvas, setT: (t: number | null) => { hold = t; }, FX, FY, W, H, RIVER, WADERS,
    cost: () => fountainCost.ms, parts: () => ({ ...fountainCost }), sceneT: () => hold ?? (performance.now() - t0) / 1000, plans: { hook: hookPlan(), grapple: grapplePlan() } };
}
