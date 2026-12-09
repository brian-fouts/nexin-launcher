// Review images of the castle-style buildings (docs/art/castle-buildings.md, "Review images"): every building in all 10
// player colours on grass and on paving at 3x, the game-scale sheets, Bling, both main castles in their side colours
// with buildings round them, an Orc Grunt at the doors. Runs in a browser (dev server), never in the game.
//
// Run: start the arcade-frontend dev server, open /tools/buildings-review/index.html, wait for window.__review
// ({ name: PNG data URL, ..., stats }) and save it, e.g. with tools/buildings-review/save.py (Playwright).
import { CastleBuildings } from "../../src/games/castleBuildings";
import { CastleSprites } from "../../src/games/castleSprite";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RECIPES, TILE_UNITS, VIEW, alphaFaults, bounds, imageUnits } from "../../src/games/castleBuildingsLogic";
import { CASTLE_ROSTER } from "../../src/games/castleUnitsLogic";
import { grassTile, pavingFill, pavingReady, pavingTone } from "../../src/games/castleGround";
import { spriteSize } from "../../src/games/castleLook";
import { COLORS } from "../../src/util";

const SQUABBLE = ["barracks", "range", "kennel", "stable", "mage", "workshop", "roost", "aerie", "tower", "shrine", "bank"];
const BLING = ["fortress", "fort", "barricade"];
const NAMES = ["Red", "Blue", "Green", "Yellow", "Orange", "Purple", "Cyan", "Magenta", "Ivory", "Lime"];
const ALL = COLORS.map((_, i) => i);
const CELL = 75; // castle.py CELL
const U = imageUnits();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The baked image (baked lazily, a few a frame: wait for it). */
async function img(b: CastleBuildings, kind: string, pc: number): Promise<HTMLCanvasElement> {
  for (;;) { const i = b.get(kind, pc); if (i) return i; await wait(20); }
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d")!;
  g.fillStyle = "#222"; g.fillRect(0, 0, w, h);
  return [c, g] as const;
}
/** Ground in game units under the current transform: grass, or the paving with its tone. */
function ground(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, paving: boolean, pxPerUnit: number) {
  g.save();
  g.beginPath(); g.rect(x, y, w, h);
  g.fillStyle = paving ? pavingFill(g, pxPerUnit) : g.createPattern(grassTile(), "repeat")!;
  g.fill();
  if (paving) pavingTone(g);
  g.restore();
}
function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, px = 13) {
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.font = `${px}px sans-serif`; g.fillStyle = "#fff";
  g.strokeStyle = "#000"; g.lineWidth = 3; g.strokeText(s, x, y); g.fillText(s, x, y); g.restore();
}
/** How a game draws a kind's baked image round its centre: [x offset, y offset, size] in game units. */
function drawn(kind: string): [number, number, number] {
  if (kind === "fortress") return [-U * 0.95, -U * 1.05, U * 1.9];
  if (kind === "fort") return [-U * 0.6, -U * 0.75, U * 1.2];
  if (kind === "barricade") return [-U * 0.55, -U * 0.62, U * 1.1];
  return [-U / 2, -U / 2, U];
}

/** One sheet: rows = kinds, columns = (player, ground) pairs, each cell `cell` game units at `scale` px/unit. */
async function sheet(b: CastleBuildings, kinds: string[], cols: { pc: number; pav: boolean }[], cell: number, scale: number, title: string) {
  const cw = cell * scale, head = 24;
  const [c, g] = canvas(Math.round(cw * cols.length), Math.round(head + cw * kinds.length));
  for (const [row, kind] of kinds.entries()) for (const [ci, { pc, pav }] of cols.entries()) {
    const ox = ci * cw, oy = head + row * cw;
    const im = await img(b, kind, pc), [dx, dy, s] = drawn(kind);
    g.save(); g.translate(ox, oy); g.scale(scale, scale);
    ground(g, 0, 0, cell, cell, pav, scale);
    g.beginPath(); g.rect(0, 0, cell, cell); g.clip();
    g.drawImage(im, cell / 2 + dx, cell * 0.76 + dy, s, s);
    g.restore();
    text(g, `${kind} ${NAMES[pc]} ${pav ? "paving" : "grass"}`, ox + 4, oy + 14, 11);
  }
  text(g, title, 6, 17, 14);
  return c;
}

/** The Orc Grunt (private art, copied to .out/art/warrok.glb, gitignored) baked like a building: same camera, light
 *  and image span, standing at the origin, CASTLE_ROSTER's height in game units, its first clip at 0.4 s. */
async function gruntSprite(): Promise<HTMLCanvasElement> {
  const gltf = await new GLTFLoader().loadAsync("/tools/buildings-review/.out/art/warrok.glb");
  const m = gltf.scene;
  if (gltf.animations.length) {
    const mixer = new THREE.AnimationMixer(m);
    mixer.clipAction(gltf.animations.find((a) => /idle/i.test(a.name)) ?? gltf.animations[0]).play();
    mixer.update(0.4);
  }
  m.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(m);
  const k = CASTLE_ROSTER.footman.height / TILE_UNITS / (box.max.y - box.min.y);
  m.scale.setScalar(k);
  m.position.set(-(box.min.x + box.max.x) / 2 * k, -box.min.y * k, -(box.min.z + box.max.z) / 2 * k);
  m.rotation.y = 0.5;
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setClearColor(0, 0); r.toneMapping = THREE.ACESFilmicToneMapping; r.setSize(512, 512, false);
  const cam = new THREE.OrthographicCamera(-VIEW, VIEW, VIEW, -VIEW, 0.1, 200);
  cam.position.set(0, 10, 9.2); cam.lookAt(0, 0, 0);
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight("#fff7ee", 2.6); sun.position.set(-4, 8, 5);
  scene.add(sun, new THREE.HemisphereLight("#dfeaf7", "#5d6b3c", 1.2), m);
  r.render(scene, cam);
  const out = document.createElement("canvas"); out.width = out.height = 512;
  out.getContext("2d")!.drawImage(r.domElement, 0, 0);
  r.dispose();
  return out;
}

async function main() {
  const out: Record<string, unknown> = {};
  const sq = new CastleBuildings();
  const bl = new CastleBuildings(COLORS, BLING);
  const castles = new CastleSprites();
  while (!sq.ready || !bl.ready || !pavingReady()) await wait(100);
  await wait(1500); // the castle's own kit load
  // the colour check first (so its sprites are the first 64, at 512²): every building x all 10 players, 3x
  for (const pav of [false, true]) {
    const cols = ALL.map((pc) => ({ pc, pav }));
    out[`colors_${pav ? "paving" : "grass"}_a`] = (await sheet(sq, SQUABBLE.slice(0, 6), cols, 120, 3, `All 10 player colours, 3x, on ${pav ? "paving" : "grass"} (1/2); cell = ${CELL} units`)).toDataURL();
    out[`colors_${pav ? "paving" : "grass"}_b`] = (await sheet(sq, SQUABBLE.slice(6), cols, 120, 3, `All 10 player colours, 3x, on ${pav ? "paving" : "grass"} (2/2)`)).toDataURL();
  }
  // Castle Squabble at the game scale (full map ~0.71 px/unit at 1280, x2 Retina ≈ 1.4)
  out.squabble_1x = (await sheet(sq, SQUABBLE, [0, 1, 4, 8].flatMap((pc) => [{ pc, pav: false }, { pc, pav: true }]), 2 * CELL, 1.4,
    "Castle Squabble, game scale (1.4 px/unit = full map on Retina); four players, grass and paving")).toDataURL();
  // Bling: every kind in all 10 colours at the game scale, and two players at 2x
  out.bling_colors = (await sheet(bl, BLING, ALL.map((pc) => ({ pc, pav: false })), 600, 0.75, "Bling My Grunt, all 10 player colours, game scale")).toDataURL();
  out.bling_2x = (await sheet(bl, BLING, [{ pc: 0, pav: false }, { pc: 3, pav: false }, { pc: 8, pav: false }], 380, 2, "Bling My Grunt 2x: Red, Yellow, Ivory")).toDataURL();
  // both main castles in their side colours (first seated player's: West Red, East Blue), each with its players'
  // buildings round it on grass and on the paving, 1.6 px/unit
  {
    const S = 1.6, W = 1500, H = 560, cy = 300, r = 60;
    const [c, g] = canvas(W * S, H * S);
    g.scale(S, S);
    ground(g, 0, 0, W, H, false, S);
    const cxs = [470, 1030];
    g.save(); g.beginPath(); g.roundRect(cxs[0] - 170, cy - 170, cxs[1] - cxs[0] + 340, 340, 80);
    g.fillStyle = pavingFill(g, S); g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = 14; g.fill(); pavingTone(g); g.restore();
    const arts = castles.render([1, 1], spriteSize(r) * S, performance.now(), [COLORS[0], COLORS[1]]);
    const ci = (castles as unknown as { renderer: { info: { render: { calls: number; triangles: number } } } }).renderer.info.render;
    out.d3_castle = { note: "one castle sprite render (per castle, per frame)", calls: ci.calls, triangles: ci.triangles };
    const Sz = spriteSize(r);
    type P = { k: string; x: number; y: number; pc: number };
    const west: P[] = SQUABBLE.map((k, i) => ({ k, pc: [0, 2, 4][i % 3], x: i < 5 ? 70 + i * 80 : 70 + (i % 2) * 80, y: i < 5 ? 70 : 150 + Math.floor((i - 5) / 2) * 80 }));
    const east: P[] = SQUABBLE.slice(0, 7).map((k, i) => ({ k, pc: [1, 3, 5][i % 3], x: W - 70 - (i % 2) * 80, y: 70 + Math.floor(i / 2) * 110 }));
    const placed = [...west, ...east, { k: "tower", x: 650, y: cy + 60, pc: 0 }, { k: "bank", x: 730, y: cy + 60, pc: 2 }, { k: "barracks", x: 850, y: cy + 60, pc: 1 }]
      .sort((a, b) => a.y - b.y);
    const ims = await Promise.all(placed.map((p) => img(sq, p.k, p.pc)));
    placed.forEach((p, i) => { if (p.y < cy) g.drawImage(ims[i], p.x - U / 2, p.y - U / 2, U, U); });
    for (const tm of [0, 1]) g.drawImage(arts[tm], cxs[tm] - Sz / 2, cy - Sz / 2, Sz, Sz);
    placed.forEach((p, i) => { if (p.y >= cy) g.drawImage(ims[i], p.x - U / 2, p.y - U / 2, U, U); });
    g.setTransform(1, 0, 0, 1, 0, 0);
    text(g, "West castle (Red: first West seat) and East castle (Blue) with their players' buildings (1.6 px/unit)", 8, 18, 14);
    out.castle_all = c.toDataURL();
  }
  // an Orc Grunt (the game's height, CASTLE_ROSTER) standing at the door of a few buildings, 3x (scale check)
  const grunt = await gruntSprite().catch(() => null);
  if (grunt) {
    const S = 3, cell = 120, kinds = ["barracks", "kennel", "stable", "workshop", "tower", "bank"];
    const [c, g] = canvas(cell * S * kinds.length, cell * S + 24);
    for (const [i, kind] of kinds.entries()) {
      const im = await img(sq, kind, 2);
      g.save(); g.translate(i * cell * S, 24); g.scale(S, S);
      ground(g, 0, 0, cell, cell, false, S);
      g.beginPath(); g.rect(0, 0, cell, cell); g.clip();
      const cx = cell / 2, cy = cell * 0.6;
      g.drawImage(im, cx - U / 2, cy - U / 2, U, U);
      g.drawImage(grunt, cx + 26 - U / 2, cy + 26 - U / 2, U, U); // in front of the building, a little to the right
      g.restore();
      text(g, `${kind} + Orc Grunt (${CASTLE_ROSTER.footman.height} units)`, i * cell * S + 4, 40, 11);
    }
    text(g, "Orc Grunt at the buildings (Green player), game sizes, 3x", 6, 17, 14);
    out.grunt_at_door = c.toDataURL();
  }
  // numbers: triangles per kind, footprints, alpha faults, sprites live
  const stats: Record<string, unknown> = {};
  for (const k of [...SQUABBLE, ...BLING]) {
    const b = SQUABBLE.includes(k) ? sq : bl, im = await img(b, k, 0);
    const d = im.getContext("2d")!.getImageData(0, 0, im.width, im.height).data;
    stats[k] = { tris: b.tris.get(k), ...bounds(RECIPES[k]), widthUnits: Math.round(bounds(RECIPES[k]).half * 2 * TILE_UNITS), alphaFaults: alphaFaults(d, im.width, im.height), px: im.width };
  }
  out.stats = stats;
  const bi = (sq as unknown as { renderer: { info: { render: { calls: number; triangles: number } } } }).renderer.info.render;
  out.d3_bake = { note: "the last building bake (once per kind and player)", calls: bi.calls, triangles: bi.triangles };
  out.live = { squabble: sq.live, bling: bl.live };
  (window as unknown as { __review: unknown }).__review = out;
  for (const [k, v] of Object.entries(out)) if (typeof v === "string" && v.startsWith("data:")) {
    const im = new Image(); im.src = v; im.title = k; document.body.appendChild(im);
  }
}
main().catch((e) => { (window as unknown as { __review: unknown }).__review = { error: String(e?.stack ?? e) }; });
