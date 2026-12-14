// The Chonk bank preview (/chonk-sticks?preview=bank; the Menagerie's Terrain page shows it in a frame): the real
// Chonk Sticks client fed a made-up scene, no server, so the owner can review the rockless bank and the whole-bank
// fog (inventory plan step 3, docs/art/chonk-sticks.md) before step 4 makes them live. Viewed as team 0 (left bank).
// Options (all default on, 0 turns one off): &fog, &ally (one ally standing on the enemy bank, one walking a slow
// loop), &hook (a hook flying across the river and back), &flare (a Flare burning 10 s on the enemy bank, its fog cutout); &units=0 (no orcs: the dressing measurements);
// &old=1 shows today's live look (rocks, rock-shadow fog) for before/after; &t=<s> holds the scene at that time.
import chonk from "./chonk";
import { BankFog, drawDressing } from "./chonkBank";
import { grassFill } from "./chonkArt";
import { BANK_SWITCH, FOG_ALLY_R, mapDressing } from "./chonkBankLogic";
import { FLARE, hookAt, walkerAt } from "./chonkBankScene";
import { chonkFit } from "./chonkFitLogic";

const W = 1628, H = 612, RIVER: [number, number] = [540, 1088];
const SHOPS: [number, number, number, number][] = [[0, H / 2 - 30, 52, 60], [W - 52, H / 2 - 30, 52, 60]];
/** arcade-backend chonk.py ROCKS (the live map), for the before/after view. */
const LEFT: [number, number, number, number][] = [[400, 0, 46, 119], [400, 493, 46, 119], [178, 95, 59, 162], [178, 355, 59, 162]];
const ROCKS = [...LEFT, ...LEFT.map(([x, y, w, h]) => [W - x - w, H - y - h, w, h])];
export function bankPreviewPage(app: HTMLElement) {
  const q = new URLSearchParams(location.search);
  const on = (k: string) => q.get(k) !== "0";
  const old = q.get("old") === "1";
  let hold: number | null = q.has("t") ? Number(q.get("t")) : null;
  BANK_SWITCH.rockless = !old;
  document.title = "Chonk bank preview";
  const canvas = document.createElement("canvas");
  const hud = document.createElement("div"); hud.className = "hud";
  const stage = document.createElement("div"); stage.className = "stage";
  stage.append(canvas, hud);
  app.append(stage);
  const g2 = canvas.getContext("2d")!;
  const client = chonk({ canvas, g2, hud, send: () => {}, meId: "me", role: "player", toast: () => {} });
  // me (chonk 0) and a chonk-6 teammate standing on dressing on our bank (review: team colours on dressed ground)
  const dress = mapDressing({ w: W, h: H, river: RIVER, shops: SHOPS }).filter((d) => d.x < RIVER[0]);
  const spot = (kind: string, i = 0) => dress.filter((d) => d.kind === kind)[i] ?? { x: 300, y: 200 };
  const s0 = spot("scuff", 1), s6 = spot("drag");
  const roster = [["me", "You", 0, 1], ["big", "Big Grok", 0, 4], ["a1", "Ally", 0, 2], ["a2", "Walker", 0, 3], ["e1", "Foe", 1, 5], ["e2", "Foe 2", 1, 6]];
  const row = (id: string, tm: number, x: number, y: number, r: number, a = 0, lv = 0) => ({ id, tm, x, y, a, r, hp: 100, mhp: 100, ...(lv ? { lv } : {}) });
  const t0 = performance.now();
  const scene = (t: number) => {
    const chonks: any[] = [row("me", 0, s0.x, s0.y, 22, 0), row("big", 0, s6.x, s6.y, 40, 0.4, 6)];
    if (!old && on("ally")) {
      chonks.push(row("a1", 0, 1300, 450, 22, Math.PI));
      const [wx, wy, wa] = walkerAt(t);
      chonks.push(row("a2", 0, wx, wy, 28, wa, 2));
      const [ex, ey] = [1390, 505]; // an enemy the standing ally sees (inside its circle)
      if (Math.hypot(ex - 1300, ey - 450) < FOG_ALLY_R) chonks.push(row("e1", 1, ex, ey, 25, Math.PI, 1));
    }
    if (old) chonks.push(row("e2", 1, 1200, 560, 22, Math.PI)); // the live fog: someone in the open
    const hk = on("hook") ? hookAt(t) : null;
    const fl = !old && on("flare") ? Math.max(0, FLARE.secs - (t % (FLARE.secs + 2))) : 0; // lit 10 s, then 2 s dark
    return {
      w: W, h: H, river: RIVER, rocks: ROCKS, limit: 10, roster, rows: roster.map(([id]) => [id, 0, 0, 0, 0]),
      score: [0, 0], chonks: on("units") ? chonks : [], hooks: hk ? [{ o: "me", x: hk[0], y: hk[1], r: 13 }] : [], snack: null,
      fx_on: fl > 0 ? [["flare", 0, FLARE.x, FLARE.y, FLARE.r, Math.ceil(fl * 10)]] : undefined,
      me: on("fog") ? { id: "me", tm: 0, alive: true, respawn: 0, cd: 0, range: 818, x: s0.x, y: s0.y, gold: 0, up: {}, shop: false, inv: [] } : undefined,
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
  const frame = (now: number) => { client.frame(now); (window as any).__bankFogMs = BankFog.lastMs; requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
  // for the review tool (tools/chonk-bank-review): the dressing and the world-to-canvas mapping
  (window as any).__bankPreview = { dress: mapDressing({ w: W, h: H, river: RIVER, shops: SHOPS }), W, H, RIVER, SHOPS,
    /** A close-up sheet of the three bone kinds and the skull, the same drawing code at `k` px/unit (art review: the
     *  terrain bakes them at ~1 px/unit, too small to judge the shapes). */
    boneSheet: (k = 12) => {
      const d = mapDressing({ w: W, h: H, river: RIVER, shops: SHOPS });
      const pick = [0, 1, 2].map((n) => d.find((x) => x.kind === "bone" && x.n === n)!).concat(d.filter((x) => x.kind === "skull")[0]).filter(Boolean);
      const cell = 24, c = document.createElement("canvas"); c.width = pick.length * cell * k; c.height = cell * k;
      const t = c.getContext("2d")!; t.scale(k, k); t.fillStyle = grassFill(t); t.fillRect(0, 0, pick.length * cell, cell);
      drawDressing(t, { w: 0, h: 0, river: [0, 0] }, pick.map((b, i) => ({ ...b, x: cell * i + cell / 2, y: cell / 2 })), k);
      return c.toDataURL("image/png").split(",")[1];
    },
    fit: () => chonkFit(canvas.clientWidth, canvas.clientHeight, W, H), setT: (t: number | null) => { hold = t; }, canvas };
}
