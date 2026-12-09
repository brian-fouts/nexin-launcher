// Bling My Grunt's DOM-free input and camera helpers (bling.ts), kept here so vitest can check them.

/** A click this close to your Garage opens the shop. Generous on purpose (plan 2026-12-08 step 3 follow-up: "a click
 *  that just misses your Garage moves the rally point"): an ellipse a bit wider than the fortress (radius 50) and
 *  taller upward, where the model's towers stand on screen. */
export const GARAGE_HIT = { rx: 95, ry: 110, lift: 25 };

export function onGarage(px: number, py: number, gx: number, gy: number): boolean {
  const dx = (px - gx) / GARAGE_HIT.rx, dy = (py - (gy - GARAGE_HIT.lift)) / GARAGE_HIT.ry;
  return dx * dx + dy * dy <= 1;
}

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
