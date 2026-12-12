// Review images of Castle Squabble's building levels (docs/art/castle-levels.md, plan 2026-12-12 step 4): every kind
// at L1-L10 (3x), L1/L4/L7/L10 at the game scale on grass and paving, the L10s next to the main castle, and the
// numbers (triangles per kind and level, bake ms). Runs in a browser (dev server), never in the game.
//
// Run: start the arcade-frontend dev server, then
//   node tools/buildings-review/save.mjs http://127.0.0.1:<port>/tools/buildings-review/levels.html <out dir>
import * as THREE from "three";
import { CastleBuildings, type Sprite } from "../../src/games/castleBuildings";
import { CastleSprites } from "../../src/games/castleSprite";
import { RECIPES, bounds, imageUnits, levelRecipe } from "../../src/games/castleBuildingsLogic";
import { BakeRig, loadKit, recipeGeometry } from "../../src/games/castleKitGeometry";
import { flatten } from "../../src/td/render/art";
import { loadRock } from "../../src/games/stoneShader";
import { grassTile, pavingFill, pavingReady, pavingTone } from "../../src/games/castleGround";
import { spriteSize } from "../../src/games/castleLook";
import { COLORS } from "../../src/util";

const KINDS = ["barracks", "range", "archery", "kennel", "stable", "quarry", "mage", "workshop", "roost", "aerie", "tower", "shrine", "bank"];
const NAMES = ["Red", "Blue", "Green", "Yellow", "Orange", "Purple", "Cyan", "Magenta", "Ivory", "Lime"];
const U = imageUnits();
const q = new URLSearchParams(location.search);
const PC = Number(q.get("pc") ?? 1); // the owner colour (Blue)
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The game's composite of `kind` at `lvl` (step 512), waited for (bakes and composites are a few a frame). */
async function sprite(b: CastleBuildings, kind: string, pc: number, lvl: number): Promise<Sprite> {
  for (;;) { const s = b.sprite(kind, pc, 512, lvl); if (s && s.lvl === lvl && (s as { step?: number }).step === 512) return s; await wait(16); }
}
function canvas(w: number, h: number) {
  const c = document.createElement("canvas"); c.width = Math.round(w); c.height = Math.round(h);
  const g = c.getContext("2d")!;
  g.fillStyle = "#222"; g.fillRect(0, 0, c.width, c.height);
  return [c, g] as const;
}
function ground(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, paving: boolean, px: number) {
  g.save(); g.beginPath(); g.rect(x, y, w, h);
  g.fillStyle = paving ? pavingFill(g, px) : g.createPattern(grassTile(), "repeat")!;
  g.fill(); if (paving) pavingTone(g); g.restore();
}
function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, px = 13) {
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.font = `${px}px sans-serif`; g.fillStyle = "#fff";
  g.strokeStyle = "#000"; g.lineWidth = 3; g.strokeText(s, x, y); g.fillText(s, x, y); g.restore();
}
/** Draws a sprite as the game does (castle.ts drawLayer): the bake frame (U units) centred on (x, y). */
function put(g: CanvasRenderingContext2D, s: Sprite, x: number, y: number) {
  g.drawImage(s.img, x - U / 2 + s.x0 * U, y - U / 2 + s.y0 * U, s.w * U, s.h * U);
}

/** Rows = kinds, columns = levels; each cell `cell` units wide and 1.4x as tall at `scale` px/unit; the 75-unit
 *  square outlined. */
async function sheet(b: CastleBuildings, kinds: string[], cols: { lvl: number; pav: boolean }[], cell: number, scale: number, title: string) {
  const cw = cell * scale, chh = cell * 1.7, ch = chh * scale, head = 24;
  const [c, g] = canvas(cw * cols.length, head + ch * kinds.length);
  for (const [row, kind] of kinds.entries()) for (const [ci, { lvl, pav }] of cols.entries()) {
    const ox = ci * cw, oy = head + row * ch, s = await sprite(b, kind, PC, lvl);
    g.save(); g.translate(ox, oy); g.scale(scale, scale);
    ground(g, 0, 0, cell, chh, pav, scale);
    g.beginPath(); g.rect(0, 0, cell, chh); g.clip();
    g.strokeStyle = "rgba(255,255,255,.25)"; g.lineWidth = 1 / scale;
    g.strokeRect(cell / 2 - 37.5, chh - 45 - 37.5, 75, 75); // its square (castle.py CELL)
    put(g, s, cell / 2, chh - 45);
    g.restore();
    text(g, `${kind} L${lvl}${pav ? " paving" : ""}`, ox + 4, oy + 14, 11);
  }
  text(g, title, 6, 17, 14);
  return c;
}

async function main() {
  const out: Record<string, unknown> = {};
  const b = new CastleBuildings();
  const castles = new CastleSprites();
  while (!b.ready || !pavingReady()) await wait(100);
  await wait(1500);
  const L10 = Array.from({ length: 10 }, (_, i) => ({ lvl: i + 1, pav: false }));
  const tiers = [1, 4, 7, 10].flatMap((lvl) => [{ lvl, pav: false }, { lvl, pav: true }]);
  // ?detail=barracks,mage: only a close-up of those kinds at L1-L10 (5 px/unit), for working on them
  const detail = q.get("detail")?.split(",");
  if (detail) {
    out.detail = (await sheet(b, detail, L10, 90, 5, `${detail.join(", ")} L1-L10, 5 px/unit`)).toDataURL();
    (window as unknown as { __review: unknown }).__review = out;
    return;
  }
  out.levels_3x_a = (await sheet(b, KINDS.slice(0, 7), L10, 100, 2.4, `Levels 1-10, ${NAMES[PC]}, 2.4 px/unit (1/2); outline = the 75-unit square`)).toDataURL();
  out.levels_3x_b = (await sheet(b, KINDS.slice(7), L10, 100, 2.4, `Levels 1-10, ${NAMES[PC]}, 2.4 px/unit (2/2)`)).toDataURL();
  out.levels_game = (await sheet(b, KINDS, tiers, 110, 1.4, `L1 / L4 / L7 / L10 at the game scale (1.4 px/unit, full map on Retina), ${NAMES[PC]}, grass and paving`)).toDataURL();
  // the L10s round the West castle at the game zoom's scale (~2 px/unit on Retina)
  {
    const S = 2, W = 760, H = 420, cy = 210, r = 60, cx = 470;
    const [c, g] = canvas(W * S, H * S);
    g.scale(S, S);
    ground(g, 0, 0, W, H, false, S);
    const art = castles.render([1, 1], spriteSize(r) * S, performance.now(), [COLORS[PC], COLORS[0]])[0];
    const placed = KINDS.map((k, i) => ({ k, x: 60 + (i % 4) * 80, y: 60 + Math.floor(i / 4) * 85 })).sort((a, b2) => a.y - b2.y);
    const sz = spriteSize(r);
    for (const p of placed) put(g, await sprite(b, p.k, PC, 10), p.x, p.y);
    g.drawImage(art, cx + 60 - sz / 2, cy - sz / 2, sz, sz);
    text(g, `Every kind at L10 by the West castle (${NAMES[PC]}), 2 px/unit`, 8, 18, 14);
    out.levels_castle = c.toDataURL();
  }
  // numbers: triangles per kind at L1 and L10 (added = the tier pieces), footprint, one bake's ms (both linear bakes)
  const [kit, rock] = await Promise.all([loadKit(flatten), loadRock().catch(() => null)]);
  const rig = new BakeRig(kit, rock);
  const stats: Record<string, unknown> = {};
  for (const k of KINDS) {
    const g1 = recipeGeometry(kit, RECIPES[k])!, g10 = recipeGeometry(kit, levelRecipe(RECIPES[k], 10))!;
    rig.bakeLinear(g10, "#000", 512, undefined, 3); // (warm: the program compiles once)
    const t0 = performance.now();
    for (const css of ["#000000", "#ffffff"]) rig.bakeLinear(g10, css, 512, undefined, 3).getContext("2d")!.getImageData(0, 0, 512, 512);
    const ms = performance.now() - t0;
    stats[k] = { trisL1: g1.attributes.position.count / 3, trisL10: g10.attributes.position.count / 3,
      added: (g10.attributes.position.count - g1.attributes.position.count) / 3,
      half: +bounds(RECIPES[k]).half.toFixed(3), halfL10: +bounds(levelRecipe(RECIPES[k], 10)).half.toFixed(3), bakeMsL10: +ms.toFixed(1) };
  }
  rig.dispose();
  out.stats = stats;
  (window as unknown as { __review: unknown }).__review = out;
  for (const [k, v] of Object.entries(out)) if (typeof v === "string" && v.startsWith("data:")) {
    const im = new Image(); im.src = v; im.title = k; document.body.appendChild(im);
  }
  void THREE;
}
main().catch((e) => { (window as unknown as { __review: unknown }).__review = { error: String(e?.stack ?? e) }; });
