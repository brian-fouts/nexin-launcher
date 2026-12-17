// The Chonk items preview (/chonk-sticks?preview=items; the Menagerie's "Chonk totem" and "Chonk mines"): the real Chonk
// Sticks client fed a made-up scene (chonkItemsScene.ts), no server, so the owner can review the totem and mines
// (inventory plan step 7, docs/art/chonk-sticks.md "Inventory plan step 7"): a totem planted and timed out, one hooked;
// a mine hooked and dragged, one set off on land, one in the river; a chonk 0 and a chonk 6 beside them for scale.
// Game camera, viewed as team 0. Options: &zoom=1 a 2x close-up (&follow=totem | mines | river); &t=<s> holds the
// scene; &slow=<k> runs everything k times slower (the review tool's frame strips). &set=moves: pass 2's scene
// (chonkMovesScene.ts: Giant's Arm, grapples, Backhook; &follow=arm | grapple | fountain | backhook with &zoom=1).
import chonk from "./chonk";
import { BANK_SWITCH } from "./chonkBankLogic";
import { ItemFx } from "./chonkItems";
import { ITEMS_PERIOD, ITEMS_SPOTS, hookAt, itemEvents, itemRows } from "./chonkItemsScene";
import { chonkFit } from "./chonkFitLogic";
import { spriteJsonUrl } from "../spriteVersion";
import { MOVES_PERIOD, MOVES_SPOTS, moveChonks, moveEvents, moveGrapples, moveHooks, moveRows } from "./chonkMovesScene";

const W = 1628, H = 612, RIVER: [number, number] = [540, 1088];
const SHOPS: [number, number, number, number][] = [[0, H / 2 - 30, 52, 60], [W - 52, H / 2 - 30, 52, 60]];

export function itemsPreviewPage(app: HTMLElement) {
  const q = new URLSearchParams(location.search);
  const zoom = q.get("zoom") === "1", fq = q.get("follow");
  const moves = q.get("set") === "moves";
  const follow = moves ? (fq === "grapple" ? { x: 360, y: 500 } : fq === "fountain" ? { x: 680, y: 330 } : fq === "backhook" ? { x: 400, y: 370 } : { x: 460, y: 190 })
    : fq === "river" || q.get("river") === "1" ? ITEMS_SPOTS.mineRiver : fq === "mines" || fq === "1" ? { x: 360, y: 300 } : { x: 370, y: 300 };
  let hold: number | null = q.has("t") ? Number(q.get("t")) : null;
  BANK_SWITCH.rockless = true;
  const slow = Math.max(1, Number(q.get("slow")) || 1);
  if (slow > 1) { const real = performance.now.bind(performance); performance.now = () => real() / slow; } // the whole page's clock
  document.title = "Chonk items preview";
  const canvas = document.createElement("canvas");
  const hud = document.createElement("div"); hud.className = "hud";
  const stage = document.createElement("div"); stage.className = "stage";
  stage.append(canvas, hud);
  app.append(stage);
  if (zoom) { document.documentElement.style.overflow = "hidden"; Object.assign(app.style, { width: "200vw", height: "200vh" }); }
  const g2 = canvas.getContext("2d")!;
  const client = chonk({ canvas, g2, hud, send: () => {}, meId: "me", role: "player", toast: () => {} });
  const roster = moves
    ? [["me", "You", 0, 1], ["a1", "Ally", 0, 2], ["big", "Chonk", 0, 3], ["foe", "Foe", 1, 4], ["f2", "Brute", 1, 5], ["g1", "Gus", 0, 6],
      ["g2", "Gil", 0, 7], ["g3", "Gob", 0, 8], ["bk", "Barb", 0, 9]]
    : [["me", "You", 0, 1], ["a1", "Ally", 0, 2], ["big", "Chonk", 0, 3], ["foe", "Foe", 1, 4]];
  const row = (id: string, tm: number, x: number, y: number, a = 0, lv = 0) => ({ id, tm, x, y, a, r: 22 + 3 * lv, hp: 100, mhp: 100, ...(lv ? { lv } : {}) });
  const t0 = performance.now();
  const movesScene = (t: number) => {
    const chonks = moveChonks(t).map((c) => ({ ...row(c.id, c.tm, c.x, c.y, c.a, c.id === "big" ? 6 : 0), ...(c.th !== undefined ? { th: c.th } : {}) }));
    const me = chonks[0];
    return {
      w: W, h: H, river: RIVER, rocks: [], limit: 10, roster, rows: roster.map(([id]) => [id, 0, 0, 0, 0]),
      score: [0, 0], chonks, hooks: moveHooks(t), grapples: moveGrapples(t), snack: null, fx_on: moveRows(t),
      me: { id: "me", tm: 0, x: me.x, y: me.y, alive: true, respawn: 0, cd: 0, range: 818, gold: 0, up: {}, shop: false, inv: [] },
    };
  };
  const scene = (t: number) => {
    if (moves) return movesScene(t);
    const hk = hookAt(t), F = ITEMS_SPOTS.foe;
    const chonks = [row("me", 0, 200, 300, 0), row("big", 0, 560, 200, 0, 6),
      row("foe", 1, F.x, F.y, hk ? Math.atan2(hk.y - F.y, hk.x - F.x) : Math.PI)];
    return {
      w: W, h: H, river: RIVER, rocks: [], limit: 10, roster, rows: roster.map(([id]) => [id, 0, 0, 0, 0]),
      score: [0, 0], chonks, hooks: hk ? [hk] : [], snack: null, fx_on: itemRows(t),
      me: { id: "me", tm: 0, x: chonks[0].x, y: chonks[0].y, alive: true, respawn: 0, cd: 0, range: 818, gold: 0, up: {}, shop: false, inv: [] },
    };
  };
  const stat = { shops: SHOPS, price: 100, max: 20, stats: {}, slots: 6, items_v: 0 };
  let first = true, lastT = -1;
  const sceneT = () => hold ?? (performance.now() - t0) / 1000;
  const push = () => {
    const t = sceneT(), ev = hold === null && lastT >= 0 ? (moves ? moveEvents : itemEvents)(lastT, t) : [];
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
  // for the review tool (tools/items-review): the scene clock, the world-to-page mapping, the costs
  (window as any).__itemsPreview = { fit, canvas, setT: (t: number | null) => { hold = t; }, W, H, RIVER, spots: moves ? MOVES_SPOTS : ITEMS_SPOTS, period: moves ? MOVES_PERIOD : ITEMS_PERIOD,
    sceneT, cost: () => ({ items: ItemFx.lastMs }) };
}

/** The item icons (/chonk-sticks?preview=itemicons; the Menagerie's "Chonk item icons"): items.json's frames at the 84 px
 *  bar tile and at 160 px, on the HUD's dark stone (docs/art/chonk-sticks.md step 7 G). */
export async function itemIconsPage(app: HTMLElement) {
  document.title = "Chonk item icons";
  const a = await (await fetch(spriteJsonUrl("/sprites/chonk-sticks/items.json"))).json();
  const wrap = document.createElement("div");
  Object.assign(wrap.style, { background: "#2b2622", minHeight: "100vh", padding: "24px", display: "flex", flexDirection: "column", gap: "24px" });
  for (const px of [84, 160]) {
    const row = document.createElement("div");
    Object.assign(row.style, { display: "flex", gap: "12px", flexWrap: "wrap" });
    for (const k of ["flare", "wall", "totem", "backhook", "bouncy", "grapple", "arm", "mines", "bloodletter"]) {
      const f = a.frames[k];
      if (!f) continue;
      const tile = document.createElement("div"), s = px / f.w;
      Object.assign(tile.style, { width: `${px}px`, height: `${px}px`, background: `url(/sprites/chonk-sticks/${a.image}) ${-f.x * s}px ${-f.y * s}px / ${a.width * s}px ${a.height * s}px no-repeat, #3a332d`,
        border: "2px solid #5a4f44", borderRadius: "6px" });
      tile.dataset.key = k;
      row.append(tile);
    }
    wrap.append(row);
  }
  app.append(wrap);
}
