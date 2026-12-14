// Chonk Sticks' Wall drawn (inventory plan step 6, docs/art/chonk-sticks.md "Inventory plan step 6: the Wall"): an
// orc war-camp wall of rough barked stakes, lashed and banded, baked from a 3D build (tools/wall-bake) into one sprite
// per damage stage and the fallen pose, for a bank (dirt and moss at the foot) and the river (cut at the waterline, wet
// below it). Motion is all here: the stakes drive down from above when planted (0.25 s, a shudder on impact), a 0.15 s
// shudder on each enemy hit, bounce off it or grapple bite, a creak-lean and sway in its last 3 s, then a 0.4 s collapse
// into the fallen pose that lies a moment and fades. A grapple pulling on a Wall stays lodged in the wood until the pull
// ends. Nothing else is drawn: no HP bar, pips, numbers, countdown, outline, glow, ring, disc, team tint, dust,
// splinters or particles (owner 2026-12-14). Numbers in chonkWallLogic.ts.
import { drawMeatHook } from "./chonkArt";
import { TAN } from "./chonkFountainLogic";
import { intoWater } from "./chonkWadeLogic";
import {
  COLLAPSE, PLANT, WALL_FRAME, WALL_H, WALL_STAGES, collapseAt, leanAt, plantAt, plantedFor, shudderAt, stageOf, touches, wallSprite,
} from "./chonkWallLogic";

type Standing = {
  tm: number; x: number; y: number; water: boolean; t0: number; hits: number; left: number; leftAt: number;
  shook: number; seen: boolean; gone: number; stage: number;
};

const GRAPPLE_R = 13; // the server's HOOK_R (a grapple's bite)
const imgs = new Map<string, HTMLImageElement>();
function sprite(name: string): HTMLImageElement | null {
  let im = imgs.get(name);
  if (!im) {
    if (typeof Image === "undefined") return null;
    im = new Image(); im.src = `/sprites/chonk-sticks/${name}`; imgs.set(name, im);
  }
  return im.complete && im.naturalWidth > 0 ? im : null;
}
/** Load every frame up front (no blank frame the first time a stage changes). */
export function preloadWall() {
  for (const water of [false, true]) {
    for (let s = 0; s < WALL_STAGES; s++) sprite(wallSprite(s, water));
    sprite(wallSprite("fallen", water));
  }
}

/** The Walls the client is showing, by (team, x, y) (rows carry no id), on its own smooth clock. */
export class WallFx {
  private walls: Standing[] = [];
  /** Last frame's cost (ms), for the CTO budget. */
  static lastMs = 0;

  constructor() { preloadWall(); }

  /** The standing Walls' centres (the orcs' depth boxes: an orc behind one is hidden by it). */
  standing(out: [number, number][] = []): [number, number][] {
    out.length = 0;
    for (const w of this.walls) if (w.gone < 0) out.push([w.x, w.y]);
    return out;
  }

  /** A hook bounced (`boing`) or a grapple bit (`grapple`) at (x, y): the Wall it touched shudders. */
  struck(x: number, y: number, now: number) {
    for (const w of this.walls) if (w.gone < 0 && touches(x, y, w.x, w.y)) w.shook = now;
  }

  /** The server said a Wall broke (`wall_down`): it collapses now, even if its row lingers a tick. */
  down(x: number, y: number, now: number) {
    for (const w of this.walls) if (w.gone < 0 && Math.abs(w.x - x) < 1 && Math.abs(w.y - y) < 1) w.gone = now;
  }

  /** Per frame: follow the server's wall rows (fx_on), then draw each Wall and the grapples lodged in them.
   *  `grapples` = the state's [pid, x, y, "f"/"p"/"b"] rows, `pos` = where each chonk is drawn (for the hook's angle). */
  draw(g2: CanvasRenderingContext2D, rows: readonly any[] | null | undefined, now: number, river: [number, number],
    grapples?: readonly any[] | null, pos?: Map<string, { x: number; y: number }>) {
    const t0 = performance.now();
    for (const w of this.walls) w.seen = false;
    if (rows) for (const r of rows) {
      if (r[0] !== "wall") continue;
      let w: Standing | undefined;
      for (const e of this.walls) if (e.gone < 0 && e.tm === r[1] && e.x === r[2] && e.y === r[3]) { w = e; break; }
      if (!w) {
        w = { tm: r[1], x: r[2], y: r[3], water: intoWater(r[2], r[3], river) > 0, t0: now - 1000 * plantedFor(r[5]), hits: r[4],
          left: r[5] / 10, leftAt: now, shook: -1e9, seen: true, gone: -1, stage: stageOf(r[4]) };
        this.walls.push(w);
      }
      if (r[4] < w.hits) w.shook = now; // an enemy hook hit it
      w.hits = r[4]; w.stage = stageOf(r[4]);
      if (Math.abs(r[5] / 10 - (w.left - (now - w.leftAt) / 1000)) > 0.25) { w.left = r[5] / 10; w.leftAt = now; }
      w.seen = true;
    }
    for (let i = this.walls.length - 1; i >= 0; i--) {
      const w = this.walls[i];
      if (w.gone < 0 && !w.seen) w.gone = now; // broken, timed out or replaced: it collapses
      if (w.gone >= 0 && collapseAt((now - w.gone) / 1000).done) this.walls.splice(i, 1);
    }
    this.walls.sort((a, b) => a.y - b.y); // the far one first
    for (const w of this.walls) drawWall(g2, w, now);
    if (grapples && pos) for (const gr of grapples) { // a grapple pulling on a Wall: lodged in the wood till the pull ends
      if (gr[3] !== "p") continue;
      const w = this.walls.find((e) => e.gone < 0 && touches(gr[1], gr[2], e.x, e.y, 6));
      const o = pos.get(gr[0]);
      if (!w || !o) continue;
      const [hx, hy] = lodgedAt(gr[1], gr[2], w);
      drawMeatHook(g2, hx, hy, Math.atan2(hy - o.y, hx - o.x), GRAPPLE_R);
    }
    WallFx.lastMs = performance.now() - t0;
  }

  /** The lodged grapples' bite points (the chains run to them from the pullers). */
  lodged(grapples: readonly any[] | null | undefined, out: [string, number, number][] = []): [string, number, number][] {
    out.length = 0;
    if (grapples) for (const gr of grapples) {
      if (gr[3] !== "p") continue;
      const w = this.walls.find((e) => e.gone < 0 && touches(gr[1], gr[2], e.x, e.y, 6));
      if (w) { const [x, y] = lodgedAt(gr[1], gr[2], w); out.push([gr[0], x, y]); }
    }
    return out;
  }
}

/** Where a grapple that hit a Wall's face at (x, y) bites: at the face, about half way up the stakes. */
function lodgedAt(x: number, y: number, _w: Standing): [number, number] {
  return [x, y - WALL_H * 0.5 * TAN];
}

function drawWall(g2: CanvasRenderingContext2D, w: Standing, now: number) {
  const el = (now - w.t0) / 1000, left = w.left - (now - w.leftAt) / 1000;
  const { x0, y0, w: fw, h: fh } = WALL_FRAME;
  const p = plantAt(el);
  let dx = shudderAt((now - w.shook) / 1000) + shudderAt(el - PLANT); // a hit, a bounce, a bite; the planting impact
  let lean = w.gone < 0 ? leanAt(left, now / 1000) : leanAt(0, now / 1000);
  let stand = p.alpha, fallen = 0;
  if (w.gone >= 0) {
    const c = collapseAt((now - w.gone) / 1000);
    lean += c.fall * 0.35; stand = c.stand; fallen = c.fallen;
    dx += 3 * Math.min(1, (now - w.gone) / 1000 / COLLAPSE);
  }
  const al = g2.globalAlpha;
  if (stand > 0) {
    const im = sprite(wallSprite(w.stage, w.water));
    if (im) {
      // the lean: the tops swing right (+x), the foot stays put (a shear about the foot's row)
      const k = Math.tan(lean) / TAN, fy = w.y + 30;
      g2.save();
      g2.globalAlpha = al * stand;
      g2.transform(1, 0, -k, 1, k * fy, 0);
      g2.drawImage(im, w.x + x0 + dx, w.y + y0 + p.dy, fw, fh);
      g2.restore();
    }
  }
  if (fallen > 0) {
    const im = sprite(wallSprite("fallen", w.water));
    if (im) { g2.save(); g2.globalAlpha = al * fallen; g2.drawImage(im, w.x + x0, w.y + y0, fw, fh); g2.restore(); }
  }
}
