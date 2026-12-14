// The arena preview's tour (flintlockArenaPreview.ts): where the camera stops and where the two Gunners walk. Pure.
import type { ArenaStatic, Layout } from "./flintlockArena";

type XY = [number, number];
/** A tour stop: the camera's target, a caption, and each Gunner's walk (from, to; they go there and back). `close`: a low
 *  close-up camera in front of the target (the flag rooms, step 6: the flag sway and the braziers' fire up close). */
export type TourStop = { name: string; x: number; y: number; walk: [XY, XY][]; close?: boolean };

/** A tile whose 3x3 block is all on `lv`, nearest (nx, ny) in world units, as its centre; null if none. */
export function flatSpot(grid: string[], tile: number, lv: string, nx: number, ny: number): XY | null {
  let best: XY | null = null, bd = Infinity;
  for (let cy = 1; cy < grid.length - 1; cy++) for (let cx = 1; cx < grid[0].length - 1; cx++) {
    let ok = true;
    for (let dy = -1; dy <= 1 && ok; dy++) for (let dx = -1; dx <= 1 && ok; dx++) ok = grid[cy + dy][cx + dx] === lv;
    if (!ok) continue;
    const x = (cx + 0.5) * tile, y = (cy + 0.5) * tile, d = Math.hypot(x - nx, y - ny);
    if (d < bd) { bd = d; best = [x, y]; }
  }
  return best;
}

/** Red and Green side by side (44 apart), walking `len` along y and back on a flat spot. */
const pace = (x: number, y: number, len: number): [XY, XY][] => [[[x - 22, y - len], [x - 22, y + len]], [[x + 22, y - len], [x + 22, y + len]]];

export function tourStops(L: Layout, fx: ArenaStatic): TourStop[] {
  const T = fx.tile, W = fx.grid[0].length * T, H = fx.grid.length * T, hs = L.heights, out: TourStop[] = [];
  const levels = [...new Set(fx.grid.join("").replace(/[^0-9]/g, ""))].sort();
  for (const lv of levels) {
    const p = flatSpot(fx.grid, T, lv, W * 0.3, H / 2);
    if (p) out.push({ name: `level ${lv} ground`, x: p[0], y: p[1], walk: pace(p[0], p[1], 0.8 * T) });
  }
  // one stop per flight of steps (a run of side-by-side stair tiles climbing the same way counts once): the Gunners
  // walk from the foot tile up onto the top tile and back down
  const isStair = (cx: number, cy: number, dx: number, dy: number) => L.stairs.some((s) => s.cx === cx && s.cy === cy && s.dx === dx && s.dy === dy);
  for (const s of L.stairs) {
    if (isStair(s.cx - Math.abs(s.dy), s.cy - Math.abs(s.dx), s.dx, s.dy)) continue; // not the first of its run
    const c: XY = [(s.cx + 0.5) * T, (s.cy + 0.5) * T];
    const footOk = hs.levelAt(s.cx - s.dx, s.cy - s.dy) === s.foot, topOk = hs.levelAt(s.cx + s.dx, s.cy + s.dy) === s.top;
    const from: XY = [c[0] - s.dx * T * (footOk ? 0.9 : 0.45), c[1] - s.dy * T * (footOk ? 0.9 : 0.45)];
    const to: XY = [c[0] + s.dx * T * (topOk ? 0.9 : 0.45), c[1] + s.dy * T * (topOk ? 0.9 : 0.45)];
    const side: XY = [-s.dy * 18, s.dx * 18]; // across the flight: one Gunner each side of its middle
    out.push({ name: `steps up to level ${s.top}`, x: c[0], y: c[1], walk: [
      [[from[0] - side[0], from[1] - side[1]], [to[0] - side[0], to[1] - side[1]]],
      [[from[0] + side[0], from[1] + side[1]], [to[0] + side[0], to[1] + side[1]]],
    ] });
  }
  const mid = levels.map((lv) => flatSpot(fx.grid, T, lv, W / 2, H / 2)).filter((p): p is XY => !!p)
    .sort((a, b) => Math.hypot(a[0] - W / 2, a[1] - H / 2) - Math.hypot(b[0] - W / 2, b[1] - H / 2))[0];
  if (mid) out.push({ name: "mid-map", x: mid[0], y: mid[1], walk: pace(mid[0], mid[1], 0.8 * T) });
  // step 7: the west edge at mid-height, where a player spawns: the ground beyond the wall (and the Quarry's shelf face)
  const row = Math.floor(fx.grid.length / 2), col = [...fx.grid[row]].findIndex((c) => c !== "#");
  if (col >= 0) {
    const ex = (col + 0.5) * T, ey = (row + 0.5) * T;
    out.push({ name: "arena edge (the ground beyond)", x: ex, y: ey, walk: [[[ex - 22, ey - 0.8 * T], [ex - 22, ey + 0.8 * T]], [[ex + 22, ey - 0.8 * T], [ex + 22, ey + 0.8 * T]]] });
  }
  fx.bases.forEach(([bx, by], t) => {
    const lv = String(hs.levelAt(Math.floor(bx / T), Math.floor(by / T)) ?? "");
    const p = flatSpot(fx.grid.map((r) => r.replace(/b/g, lv)), T, lv, bx, by) ?? [bx, by];
    out.push({ name: `${t ? "Green" : "Red"} flag room`, x: bx, y: by, walk: pace(p[0], p[1], 0.6 * T) });
  });
  // then each flag room up close: a Red and a Green Gunner pace either side of it, clear of the braziers
  fx.bases.forEach(([bx, by], t) => {
    const d = 1.4 * fx.capture_r;
    out.push({ name: `${t ? "Green" : "Red"} flag room (close)`, x: bx, y: by, close: true,
      walk: [[[bx - d, by - 20], [bx - d, by + 60]], [[bx + d, by - 20], [bx + d, by + 60]]] });
  });
  return out;
}
