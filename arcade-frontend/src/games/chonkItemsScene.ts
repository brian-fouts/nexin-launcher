// The Chonk items preview's made-up match (chonkItemsPreview.ts), pure so it can be tested (inventory plan step 7,
// docs/art/chonk-sticks.md "Inventory plan step 7" H): two left-team totems planted, one left to time out (its 20 s run
// short so the loop stays short) and one hooked by an enemy (it snaps and falls away from the hook); three left-team
// mines dropped: one on the grass hooked and dragged across to the enemy (disarmed at his feet), one set off on the
// grass, one set off in the river. Then a short gap, looping.
import { TOTEM_R, TOTEM_SECS } from "./chonkItemsLogic";

export const ITEMS_SPOTS = {
  totemA: { x: 300, y: 210 }, totemB: { x: 430, y: 390 },
  mineDrag: { x: 300, y: 500 }, mineLand: { x: 420, y: 110 }, mineRiver: { x: 720, y: 330 },
  foe: { x: 660, y: 470 },
};
/** One loop (s). */
export const ITEMS_PERIOD = 12.5;
/** Plant times, the expiry, the hook on totem B, the drag, the two blasts. */
export const T = {
  plantA: 0.4, plantB: 0.9, mineDrag: 1.3, mineLand: 1.6, mineRiver: 1.9, endA: 5.2,
  hookB0: 5.8, hookB1: 6.15, hookB2: 6.6, drag0: 7.0, drag1: 7.45, drag2: 8.4, boomLand: 9.2, boomRiver: 10.0,
};
const ARM = 1.5; // a mine arms 1.5 s after it lands (chonk.py ITEMS mines arm)
const loopT = (t: number) => ((t % ITEMS_PERIOD) + ITEMS_PERIOD) % ITEMS_PERIOD;
const lerp = (a: { x: number; y: number }, b: { x: number; y: number }, u: number) => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });

/** The enemy's hook (a state hook row) at scene time e, or null: out to totem B and back, then out to the pot and back
 *  with the pot riding on it. */
export function hookAt(t: number): { o: string; x: number; y: number; r: number } | null {
  const e = loopT(t), F = ITEMS_SPOTS.foe;
  const out = (a: number, b: number, c: number, to: { x: number; y: number }) =>
    e < a || e >= c ? null : e < b ? lerp(F, to, (e - a) / (b - a)) : lerp(to, F, (e - b) / (c - b));
  const p = out(T.hookB0, T.hookB1, T.hookB2, { x: ITEMS_SPOTS.totemB.x + TOTEM_R, y: ITEMS_SPOTS.totemB.y }) ?? out(T.drag0, T.drag1, T.drag2, ITEMS_SPOTS.mineDrag);
  return p ? { o: "foe", x: Math.round(p.x), y: Math.round(p.y), r: 13 } : null;
}

/** The server's fx_on rows at scene time t: [kind, team, x, y, n, tenths left]. */
export function itemRows(t: number): any[][] {
  const e = loopT(t), out: any[][] = [], S = ITEMS_SPOTS;
  const totem = (p: { x: number; y: number }, plant: number, end: number) => {
    if (e < plant || e >= end) return;
    // a fresh 20 s at the plant (it's driven in), then its clock run short: it runs out at `end` (totem A) or is
    // killed with time left (totem B)
    const tenths = e - plant < 0.3 ? Math.ceil(10 * (TOTEM_SECS - (e - plant))) : end === T.endA ? Math.ceil(10 * (end - e)) : 120;
    out.push(["totem", 0, p.x, p.y, TOTEM_R, tenths]);
  };
  totem(S.totemA, T.plantA, T.endA);
  totem(S.totemB, T.plantB, T.hookB1);
  const mine = (p: { x: number; y: number }, plant: number, end: number) => { if (e >= plant && e < end) out.push(["mine", 0, p.x, p.y, e - plant >= ARM ? 1 : 0, 0]); };
  mine(S.mineDrag, T.mineDrag, T.drag1);
  if (e >= T.drag1 && e < T.drag2) { const h = hookAt(t)!; out.push(["mine", 0, h.x, h.y, 1, 0]); } // riding the hook
  mine(S.mineLand, T.mineLand, T.boomLand);
  mine(S.mineRiver, T.mineRiver, T.boomRiver);
  return out;
}

/** The events (totem_down, disarm, mine) the server sends in the scene time (t0, t1]. */
export function itemEvents(t0: number, t1: number): any[] {
  const out: any[] = [];
  if (t1 <= t0) return out;
  const base = Math.floor(t0 / ITEMS_PERIOD) * ITEMS_PERIOD;
  const at = (e: number, ev: any) => { for (const k of [base, base + ITEMS_PERIOD]) if (k + e > t0 && k + e <= t1) out.push(ev); };
  at(T.hookB1, { k: "totem_down", x: ITEMS_SPOTS.totemB.x, y: ITEMS_SPOTS.totemB.y });
  at(T.drag1, { k: "snag", x: ITEMS_SPOTS.mineDrag.x, y: ITEMS_SPOTS.mineDrag.y });
  at(T.drag2, { k: "disarm", x: ITEMS_SPOTS.foe.x, y: ITEMS_SPOTS.foe.y });
  at(T.boomLand, { k: "mine", x: ITEMS_SPOTS.mineLand.x, y: ITEMS_SPOTS.mineLand.y });
  at(T.boomRiver, { k: "mine", x: ITEMS_SPOTS.mineRiver.x, y: ITEMS_SPOTS.mineRiver.y });
  return out;
}
