// Chonk Sticks' Wall drawn (inventory plan step 6, docs/art/chonk-sticks.md "Inventory plan step 6: the Wall"): an
// orc war-camp wall of rough barked stakes, lashed and banded, baked from a 3D build (tools/wall-bake) into one sprite
// per damage stage, the stakes rising out of the ground and toppling into a heap, for a bank (moss at the foot) and the
// river (a wet dark band at the waterline). Planting plays the rising frames over 0.25 s (a shudder on impact); a
// 0.15 s shudder on each enemy hit, bounce off it or grapple bite; in its last 3 s it leans (each drawn row moved by the
// height of the stake there, chonkWallLogic rowHeight) and sways; then the toppling frames play over 0.4 s, one after
// another (no crossfade), the heap lies a moment and fades (sinking a little in the river) (art-director round 1). A grapple pulling on a Wall stays lodged in the wood until the pull
// ends. Nothing else is drawn: no HP bar, pips, numbers, countdown, outline, glow, ring, disc, team tint, dust,
// splinters or particles (owner 2026-12-14). Numbers in chonkWallLogic.ts.
import { drawMeatHook } from "./chonkArt";
import { TAN } from "./chonkFountainLogic";
import { intoWater } from "./chonkWadeLogic";
import {
  FALL_FRAMES, PLANT, RISE_FRAMES, WALL_FRAME, WALL_H, WALL_STAGES, collapseAt, fallSprite, leanAt, plantFrame, plantedFor,
  riseSprite, rowHeight, shudderAt, stageOf, touches, wallSprite,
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
    for (let k = 1; k <= RISE_FRAMES; k++) sprite(riseSprite(k, water));
    for (let k = 1; k <= FALL_FRAMES; k++) sprite(fallSprite(k, water));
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

/** Each 1-unit row of the sprite and the stake height drawn there (the lean moves a row by height x sin(lean)). */
let rows: number[] | null = null;
const rowHeights = () => rows ??= Array.from({ length: Math.ceil(WALL_FRAME.h) }, (_, j) => rowHeight(WALL_FRAME.y0 + j + 0.5));

function drawWall(g2: CanvasRenderingContext2D, w: Standing, now: number) {
  const el = (now - w.t0) / 1000, left = w.left - (now - w.leftAt) / 1000;
  const { x0, y0, w: fw, h: fh } = WALL_FRAME;
  const dx = shudderAt((now - w.shook) / 1000) + shudderAt(el - PLANT); // a hit, a bounce, a bite; the planting impact
  let name: string, lean = 0, al = 1, dy = 0;
  if (w.gone >= 0) {
    const c = collapseAt((now - w.gone) / 1000);
    if (c.frame === 0) { name = wallSprite(w.stage, w.water); lean = leanAt(0, now / 1000); }
    else { name = fallSprite(c.frame, w.water); al = c.alpha; dy = w.water ? c.sink : 0; }
  } else {
    const k = plantFrame(el);
    name = k > 0 ? riseSprite(k, w.water) : wallSprite(w.stage, w.water);
    lean = leanAt(left, now / 1000);
  }
  const im = sprite(name);
  if (!im || al <= 0) return;
  const a0 = g2.globalAlpha;
  g2.globalAlpha = a0 * al;
  const x = w.x + x0 + dx, y = w.y + y0 + dy;
  if (Math.abs(lean) < 0.004) g2.drawImage(im, x, y, fw, fh);
  else { // the tops swing toward +x, the feet stay put: row by row
    const hs = rowHeights(), sl = Math.sin(lean), k = im.naturalHeight / fh;
    for (let j = 0; j < hs.length; j++) g2.drawImage(im, 0, j * k, im.naturalWidth, Math.min(k * 1.05, im.naturalHeight - j * k), x + sl * hs[j], y + j, fw, 1.05);
  }
  g2.globalAlpha = a0;
}
