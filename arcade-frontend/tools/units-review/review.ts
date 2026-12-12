// Review images of Castle Squabble's unit levels (docs/art/castle-levels.md "Units", plan 2026-12-12 step 5): every
// kind at L1/L4/L7/L10 side by side mid-stride, at the game's scale (1.4 px a unit) and 3x; with ?mask=1 the armour
// mask in pure red (plate) / green (trim) and its share of each unit's pixels at the game camera (>= 15%: stats).
// Also a clump of 8 L10 Grunts. Runs in a browser (dev server), never in the game.
//
// Run: start the arcade-frontend dev server, then
//   node tools/buildings-review/save.mjs "http://127.0.0.1:<port>/tools/units-review/index.html[?mask=1]" <out dir>
import { CastleUnits } from "../../src/games/castleUnits";
import { CASTLE_ROSTER, PAD } from "../../src/games/castleUnitsLogic";
import type { UnitDraw } from "../../src/games/castleUnitLists";
import { TIER_DEBUG } from "../../src/games/castleUnitTier";
import { grassTile } from "../../src/games/castleGround";
import { CastleSprites } from "../../src/games/castleSprite";
import { spriteSize } from "../../src/games/castleLook";
import { DUST, DustPool, settleScale } from "../../src/games/castleDust";

const q = new URLSearchParams(location.search);
const MASK = q.get("mask") === "1";
TIER_DEBUG.mask = MASK;
const KINDS = Object.keys(CASTLE_ROSTER);
const LEVELS = MASK ? [4] : [1, 4, 7, 10];
const COL = 170, ROW = 215, LEFT = 150, TOP = 190;
const KEEP = q.get("keep") === "1";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const out: Record<string, unknown> = {};
(window as any).__reviewProgress = out;

async function sheet(units: CastleUnits, rows: string[], levels: number[], scale: number, label: (k: string) => string, clump = false, col = "#4dabf7") {
  const W = LEFT + COL * (clump ? 4 : levels.length) + 40, H = TOP + ROW * (clump ? 2 : rows.length - 1) + 60;
  const list: UnitDraw[] = [];
  let id = 1;
  const place = (t: number) => {
    list.length = 0; id = 1;
    rows.forEach((k, r) => levels.forEach((lvl, c) => {
      if (clump) {
        for (let i = 0; i < 8; i++) list.push({ id: id++, kind: k, tm: 1, x: LEFT + (i % 4) * 70 + (i >> 2) * 35 + t * 40, y: TOP + 40 + (i >> 2) * 70, fight: false, lvl, col });
      } else list.push({ id: id++, kind: k, tm: 1, x: LEFT + c * COL + t * 40, y: TOP + r * ROW, fight: false, lvl, col });
    }));
  };
  // march them along a little (mid-stride, gait at their level's rate), then take the frame
  let cv: HTMLCanvasElement | null = null;
  for (let f = 0; f < 40; f++) { place(f / 30); cv = units.render(list, [W, H], (W + 2 * PAD) * scale, (H + 2 * PAD) * scale, 1 / 30) ?? cv; await wait(5); }
  const c = document.createElement("canvas"); c.width = Math.round(W * scale); c.height = Math.round(H * scale);
  const g = c.getContext("2d")!;
  g.fillStyle = MASK ? "#222" : g.createPattern(grassTile(), "repeat")!; g.fillRect(0, 0, c.width, c.height);
  // the units canvas is the field plus PAD all round (as castle.ts places it)
  g.drawImage(cv!, -PAD * scale, -PAD * scale, (W + 2 * PAD) * scale, (H + 2 * PAD) * scale);
  g.font = `600 ${Math.max(12, 13 * scale / 1.4)}px sans-serif`; g.fillStyle = "#fff"; g.strokeStyle = "#000"; g.lineWidth = 3;
  rows.forEach((k, r) => { const s = label(k); const y = (TOP + (clump ? 80 : r * ROW) - 20) * scale; g.strokeText(s, 6, y); g.fillText(s, 6, y); });
  if (!clump) levels.forEach((l, cI) => { const x = (LEFT + cI * COL - 20) * scale; g.strokeText(`L${l}`, x, 18 * scale / 1.4 + 6); g.fillText(`L${l}`, x, 18 * scale / 1.4 + 6); });
  return { c };
}

/** Share of a unit's pixels that are mask red/green, per kind (the mask sheet's own pixels, per row band). */
function coverage(c: HTMLCanvasElement, rows: string[], scale: number) {
  const g = c.getContext("2d")!, res: Record<string, number> = {};
  rows.forEach((k, r) => {
    const y0 = Math.max(0, Math.round((TOP + r * ROW - 120) * scale)), y1 = Math.round((TOP + r * ROW + 30) * scale);
    const x0 = Math.round((LEFT - 70) * scale), x1 = Math.round((LEFT + 80) * scale);
    const d = g.getImageData(x0, y0, x1 - x0, y1 - y0).data;
    let body = 0, masked = 0;
    for (let i = 0; i < d.length; i += 4) {
      const R = d[i], G = d[i + 1], B = d[i + 2];
      if (Math.abs(R - 0x22) + Math.abs(G - 0x22) + Math.abs(B - 0x22) < 12) continue; // the dark ground
      body++;
      if ((R > 1.6 * G && R > 1.6 * B && R > 60) || (G > 1.6 * R && G > 1.6 * B && G > 60)) masked++;
    }
    res[k] = body ? Math.round((1000 * masked) / body) / 10 : 0;
  });
  return res;
}

async function main() {
  const units = new CastleUnits();
  const t0 = performance.now();
  while (KINDS.some((k) => !units.has(k))) { if (performance.now() - t0 > 120000) break; await wait(100); }
  out.missing = KINDS.filter((k) => !units.has(k));
  const name = (k: string) => CASTLE_ROSTER[k].name ?? k;
  const shots: Record<string, string> = {};
  const add = (key: string, c: HTMLCanvasElement) => { document.body.appendChild(c); shots[key] = c.toDataURL("image/png"); };
  if (MASK) {
    const a = await sheet(units, KINDS, LEVELS, 1.4, name); add("mask_game", a.c);
    out.coverage = coverage(a.c, KINDS, 1.4);
    const b = await sheet(units, KINDS, LEVELS, 4, name); add("mask_4x", b.c);
    out.coverage4x = coverage(b.c, KINDS, 4);
  } else {
    const half = Math.ceil(KINDS.length / 2);
    add("units_game", (await sheet(units, KINDS, LEVELS, 1.4, name)).c);
    add("units_3x_a", (await sheet(units, KINDS.slice(0, half), LEVELS, 3, name)).c);
    add("units_3x_b", (await sheet(units, KINDS.slice(half), LEVELS, 3, name)).c);
    add("clump_L10_grunts_game", (await sheet(units, ["footman"], [10], 1.4, () => "8 L10 Orc Grunts", true)).c);
    add("clump_L10_grunts_3x", (await sheet(units, ["footman"], [10], 3, () => "8 L10 Orc Grunts", true)).c);
  }
  (window as any).__review = { ...shots, ...out };
}

/** The castle (the game's sprite, 240 units across) on its paving with an L10 Troll and Minotaur beside the keep and
 *  on the lane in front, an L1 Grunt for scale: the check is the keep's roof peak and the lane (brief "Size"). */
async function keepScene(units: CastleUnits, sprites: CastleSprites, scale: number) {
  const W = 760, H = 520, cx = 240, cy = 260, S = spriteSize(60);
  const list: UnitDraw[] = [
    { id: 1, kind: "troll", tm: 0, x: cx + 150, y: cy - 10, fight: false, lvl: 10, col: "#d62828" },
    { id: 2, kind: "knight", tm: 0, x: cx + 260, y: cy + 40, fight: false, lvl: 10, col: "#d62828" },
    { id: 3, kind: "footman", tm: 0, x: cx + 360, y: cy + 10, fight: false, lvl: 1, col: "#d62828" },
    { id: 4, kind: "troll", tm: 0, x: cx + 20, y: cy - 150, fight: false, lvl: 10, col: "#d62828" },
    { id: 5, kind: "knight", tm: 0, x: cx + 470, y: cy - 30, fight: false, lvl: 10, col: "#d62828" },
    { id: 6, kind: "footman", tm: 0, x: cx + 560, y: cy + 60, fight: false, lvl: 10, col: "#d62828" },
  ];
  let cv: HTMLCanvasElement | null = null, art: HTMLCanvasElement[] | null = null;
  for (let f = 0; f < 60; f++) {
    for (const u of list) u.x += 0.7;
    cv = units.render(list, [W, H], (W + 2 * PAD) * scale, (H + 2 * PAD) * scale, 1 / 30) ?? cv;
    art = sprites.render([1, 1], S * scale, performance.now(), ["#d62828", "#2f6fdf"]);
    await wait(10);
  }
  const c = document.createElement("canvas"); c.width = W * scale; c.height = H * scale;
  const g = c.getContext("2d")!;
  g.scale(scale, scale);
  g.fillStyle = g.createPattern(grassTile(), "repeat")!; g.fillRect(0, 0, W, H);
  g.fillStyle = "#8f8f8f"; g.fillRect(cx, cy - 150, W, 300); // the lane's paving
  g.drawImage(art![0], cx - S / 2, cy - S / 2, S, S);
  g.drawImage(cv!, -PAD, -PAD, W + 2 * PAD, H + 2 * PAD);
  g.font = "600 12px sans-serif"; g.fillStyle = "#fff"; g.strokeStyle = "#000"; g.lineWidth = 3;
  const t = "L10 Troll + Minotaur by the keep and on the lane; L1 Grunt, L10 Minotaur, L10 Grunt beyond";
  g.strokeText(t, 8, 16); g.fillText(t, 8, 16);
  return c;
}

/** The level-up puff and settle, 15 frames a second over 1 s, on a stand-in building (the castle sprite at a build
 *  cell's size), as castle.ts draws them: a filmstrip. */
function puffStrip(sprites: CastleSprites, scale: number) {
  const cell = 75, n = 16, fw = 150, fh = 150;
  const c = document.createElement("canvas"); c.width = fw * n * scale / 2; c.height = fh * 2 * scale;
  const g = c.getContext("2d")!; g.scale(scale, scale);
  const art = sprites.render([1, 1], cell * scale, performance.now(), ["#d62828", "#2f6fdf"])[0];
  const pool = new DustPool(DUST.cap);
  for (let i = 0; i < n; i++) {
    const t = i / 15, ox = (i % (n / 2)) * fw, oy = Math.floor(i / (n / 2)) * fh;
    if (i === 0) pool.puff(fw / 2, fh - 30 + cell * 0.36, cell * 0.85, cell);
    else pool.update(1 / 15);
    g.save(); g.beginPath(); g.rect(ox, oy, fw, fh); g.clip();
    g.fillStyle = g.createPattern(grassTile(), "repeat")!; g.fillRect(ox, oy, fw, fh);
    const k = settleScale(t), base = oy + fh - 30 + cell * 0.36;
    g.drawImage(art, ox + fw / 2 - cell / 2, base - (cell / 2 + cell * 0.36) * k, cell, cell * k);
    g.translate(ox, oy); pool.draw(g); g.translate(-ox, -oy);
    g.fillStyle = "#000"; g.fillRect(ox, oy, 52, 14); g.fillStyle = "#fff"; g.font = "10px sans-serif"; g.fillText(`t=${t.toFixed(2)}s`, ox + 3, oy + 11);
    g.restore();
  }
  return c;
}

async function keepMain() {
  const units = new CastleUnits(), sprites = new CastleSprites();
  const t0 = performance.now();
  while (["troll", "knight", "footman"].some((k) => !units.has(k))) { if (performance.now() - t0 > 120000) break; await wait(100); }
  await wait(1500);
  const shots: Record<string, string> = {};
  const add = (key: string, c: HTMLCanvasElement) => { document.body.appendChild(c); shots[key] = c.toDataURL("image/png"); };
  add("keep_L10_game", await keepScene(units, sprites, 1.4));
  add("keep_L10_3x", await keepScene(units, sprites, 3));
  add("puff_settle_3x", puffStrip(sprites, 3));
  add("grunt_colours_L1_L10_3x", (await sheet(units, ["footman"], [1, 10], 3, () => "Orc Grunt, red", false, "#d62828")).c);
  add("grunt_colours_L1_L10_3x_blue", (await sheet(units, ["footman"], [1, 10], 3, () => "Orc Grunt, blue", false, "#2f6fdf")).c);
  (window as any).__review = shots;
}
(KEEP ? keepMain() : main()).catch((e) => { (window as any).__review = { error: String(e?.stack ?? e) }; });
