// Bling My Grunt's DOM-free input and camera helpers (bling.ts), kept here so vitest can check them.

import { imageUnits } from "./castleBuildingsLogic";

/** Your Garage's click area: the fortress model as drawn (bling.ts draws its baked sprite U * 1.9 wide, from
 *  y - 1.05 U), measured on screen by the verifier at 1280 x 720 (plan 2026-12-08 step 3: "a click that just misses
 *  your Garage moves the rally point"; a 95 x 110 ellipse was much smaller than the drawn model). In units of U
 *  (imageUnits()): half-width, how far up (the towers) and down (the front wall) from the Garage's centre, with a
 *  small margin. */
export const GARAGE_HIT = { half: 0.64, up: 1.0, down: 0.46 }; // up reaches the keep roof (verifier: model top ~y 228)

export function onGarage(px: number, py: number, gx: number, gy: number, U = imageUnits()): boolean {
  return Math.abs(px - gx) <= GARAGE_HIT.half * U && py >= gy - GARAGE_HIT.up * U && py <= gy + GARAGE_HIT.down * U;
}

/** A building's footprint [w, h] as the server checks it (bling.py footprint(): the spec it sends in `static`), for
 *  the placement ghost and the stand-in drawings; the 2026-12-09 sizes (1.25x) until the spec has arrived. */
export function buildFoot(spec: { r?: number; w?: number; h?: number } | undefined, kind: string, rot = false): [number, number] {
  if (kind === "tower") { const d = 2 * (spec?.r ?? 28); return [d, d]; }
  const w = spec?.w ?? 112, h = spec?.h ?? 28;
  return rot ? [h, w] : [w, h];
}

/** The bottom panel's hint with grunts selected (fits the 260 px status box at 11 px; G is in the top line). */
export const SEL_HINT = "right-click: go · shift: queue · S: stop";

/** Where the Follow camera eases to: the selected grunts' middle, else all of mine, else nothing (n = 0). One pass,
 *  no arrays (tech 1.5: no per-frame allocation in the render loop). Units are snapshot rows [id, owner, x, y, ...]. */
export function followPoint(units: any[], me: string | undefined, selected: Set<number>, out = { x: 0, y: 0, n: 0 }) {
  let sx = 0, sy = 0, sn = 0, ax = 0, ay = 0, an = 0;
  for (const u of units) {
    if (u[1] !== me) continue;
    ax += u[2]; ay += u[3]; an++;
    if (selected.has(u[0])) { sx += u[2]; sy += u[3]; sn++; }
  }
  if (sn) { out.x = sx / sn; out.y = sy / sn; out.n = sn; }
  else if (an) { out.x = ax / an; out.y = ay / an; out.n = an; }
  else out.n = 0;
  return out;
}

/** The queued paths to draw (the server's me.paths: [[ids], [[x, y], ...]]): only those of selected grunts, each from
 *  the middle of its selected grunts (as drawn this frame) through the waypoints. */
export function selectedPaths(paths: [number[], number[][]][] | undefined, units: any[], selected: Set<number>):
  { x: number; y: number; q: number[][] }[] {
  const out: { x: number; y: number; q: number[][] }[] = [];
  if (!paths?.length || !selected.size) return out;
  const at = new Map<number, any>();
  for (const u of units) if (selected.has(u[0])) at.set(u[0], u);
  for (const [ids, q] of paths) {
    let x = 0, y = 0, n = 0;
    for (const id of ids) { const u = at.get(id); if (u) { x += u[2]; y += u[3]; n++; } }
    if (n && q.length) out.push({ x: x / n, y: y / n, q });
  }
  return out;
}
