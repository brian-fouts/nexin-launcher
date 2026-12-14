// The Chonk Sticks frame bench (/chonk-sticks?preview=bench; tech C44, the step-4 switch-on gate): the real client fed a
// made-up 5v5 with the rockless bank and its fog, 4 Flares lit (2 a team), the fountain, waders in the ford, hooks
// flying and a fountain spark now and then, no server. scripts/chonk-bench.mjs opens it CPU-throttled and reads
// window.__chonkBench.cost() each frame: fog, fountain, wading, river flow and the whole frame (ms).
import chonk, { chonkFrameCost } from "./chonk";
import { riverCost } from "./chonkArt";
import { BankFog } from "./chonkBank";
import { BANK_SWITCH } from "./chonkBankLogic";
import { fountainCost } from "./chonkFountain";
import { wadeCost } from "./chonkWade";
import { WADERS, pathAt } from "./chonkWadeScene";

const W = 1628, H = 612, RIVER: [number, number] = [540, 1088];
const SHOPS: [number, number, number, number][] = [[0, H / 2 - 30, 52, 60], [W - 52, H / 2 - 30, 52, 60]];

/** The 5v5: per bank 4 walkers in their fight strip (a slow loop) plus a wader; me first. */
export function benchScene(t: number) {
  const chonks: any[] = [], hooks: any[] = [];
  const row = (id: string, tm: number, x: number, y: number, a: number) => ({ id, tm, x, y, a, r: 22 + (id.charCodeAt(1) % 3) * 3, hp: 80, mhp: 100 });
  for (const tm of [0, 1]) {
    for (let i = 0; i < 4; i++) {
      const y = 90 + i * 140 + Math.sin(t * 0.7 + i + tm) * 40, x0 = tm === 0 ? RIVER[0] - 120 : RIVER[1] + 120;
      const x = x0 + Math.cos(t * 0.5 + i * 1.7) * 60 * (tm === 0 ? 1 : -1);
      chonks.push(row(i === 0 && tm === 0 ? "me" : `${tm ? "r" : "l"}${i}`, tm, x, y, tm === 0 ? 0 : Math.PI));
    }
  }
  WADERS.forEach((w, i) => { const [x, y, a] = pathAt(w.path, t); chonks.push(row(`w${i}`, i % 2, x, y, a)); });
  // two hooks in flight across the river (one each way), each on a 1.4 s loop
  for (const [o, x0, x1, y] of [["l1", RIVER[0] - 100, RIVER[1] + 200, 150], ["r2", RIVER[1] + 100, RIVER[0] - 200, 470]] as const) {
    const u = (t % 1.4) / 1.4, k = u < 0.6 ? u / 0.6 : 1 - (u - 0.6) / 0.4;
    hooks.push({ o, x: x0 + (x1 - x0) * k, y, r: 13 });
  }
  const fx_on = [["flare", 0, 1300, 160, 200, 90], ["flare", 0, 1400, 460, 200, 70], ["flare", 1, 300, 200, 200, 80], ["flare", 1, 250, 450, 200, 60],
    // step 8 (C44 row): Walls on both banks and in the river, a totem and own mines, with the full item bar below
    ["wall", 0, 420, 300, 10, 500], ["wall", 0, 700, 140, 6, 400], ["wall", 1, 1200, 300, 10, 500], ["wall", 1, 950, 480, 3, 300],
    ["totem", 0, 380, 420, 14, 150], ["mine", 0, 300, 120, 1, 0], ["mine", 0, 340, 500, 1, 0]];
  const cd = Math.ceil(10 * (25 - (t % 25)));
  const roster = chonks.map((c, i) => [c.id, c.id === "me" ? "You" : `Orc ${i}`, c.tm, i % 8]);
  return {
    w: W, h: H, river: RIVER, rocks: [], fountain: [814, 306, 45], limit: 60, roster, rows: roster.map(([id]) => [id, 0, 0, 0, 0]),
    score: [3, 4], chonks, hooks, snack: null, fx_on,
    me: { id: "me", tm: 0, alive: true, respawn: 0, cd: 0, range: 818, x: chonks[0].x, y: chonks[0].y, gold: 0, up: {}, shop: false, sf: 0,
      inv: [["flare", 2, 0], ["wall", 1, cd * 10], ["totem", 1, 0], ["mines", 1, 0, cd * 8 % 200], ["grapple", 1, cd], ["bouncy", 1, 0]] },
  };
}

export function benchPreviewPage(app: HTMLElement) {
  BANK_SWITCH.rockless = true;
  document.title = "Chonk bench";
  const canvas = document.createElement("canvas");
  const hud = document.createElement("div"); hud.className = "hud";
  const stage = document.createElement("div"); stage.className = "stage";
  stage.append(canvas, hud);
  app.append(stage);
  const g2 = canvas.getContext("2d")!;
  const client = chonk({ canvas, g2, hud, send: () => {}, meId: "me", role: "player", toast: () => {} });
  const stat = { shops: SHOPS, price: 100, max: 20, stats: {}, slots: 6, items_v: 0 };
  const t0 = performance.now();
  let first = true, lastSpark = 0;
  setInterval(() => {
    const t = (performance.now() - t0) / 1000;
    const ev = t - lastSpark > 0.8 ? (lastSpark = t, [{ k: "spark", x: 769, y: 300, dx: -1, dy: 0.1 }]) : [];
    client.state(benchScene(t), ev, first ? stat : undefined, performance.now());
    first = false;
  }, 1000 / 30);
  const frame = () => { client.frame(performance.now()); requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
  (window as any).__chonkBench = {
    cost: () => ({ total: chonkFrameCost.ms, fog: BankFog.lastMs, fountain: fountainCost.ms, wade: wadeCost.ms, flow: riverCost.flow }),
  };
}
