// Review images for the Archery Range and Siege Workshop (docs/art/castle-buildings.md, "Archery Range and Siege
// Workshop (2026-12-10)", Done means 23-29): the squint sheet of every Castle Squabble building at the full-map
// camera, each new building at 1x and 3x, their 10-colour sheets, an Orc Grunt beside them and the Catapult Wagon
// parked by the Workshop, drawn as the game draws them. Runs in a browser (dev server), never in the game.
//
// Run: copy the private Orc Grunt (art package game LOD) to tools/buildings-review/.out/art/warrok.glb (gitignored),
// start the arcade-frontend dev server, open /tools/buildings-review/new.html, wait for window.__review and save it
// (save.py <base> <out> new).
import * as THREE from "three";
import { CastleBuildings } from "../../src/games/castleBuildings";
import { CastleUnits } from "../../src/games/castleUnits";
import { RECIPES, TILE_UNITS, alphaFaults, bounds, imageUnits } from "../../src/games/castleBuildingsLogic";
import { CASTLE_ROSTER, PAD } from "../../src/games/castleUnitsLogic";
import { grassTile, pavingFill, pavingReady, pavingTone } from "../../src/games/castleGround";
import { COLORS } from "../../src/util";

THREE.DefaultLoadingManager.setURLModifier((u) => u.replace(/^\/art\/characters\/game\//, "/tools/buildings-review/.out/art/"));

const SQUABBLE = ["barracks", "kennel", "stable", "range", "archery", "mage", "workshop", "roost", "aerie", "quarry", "tower", "shrine", "bank"];
// ?new=bank (comma list) picks the buildings under review; the Archery Range and Siege Workshop by default
const NEW = (new URLSearchParams(location.search).get("new") ?? "archery,workshop").split(",");
const NEW_NAME = NEW.join(" + ");
const NAMES = ["Red", "Blue", "Green", "Yellow", "Orange", "Purple", "Cyan", "Magenta", "Ivory", "Lime"];
const U = imageUnits();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function img(b: CastleBuildings, kind: string, pc: number): Promise<HTMLCanvasElement> {
  for (;;) { const i = b.get(kind, pc); if (i) return i; await wait(20); }
}
function canvas(w: number, h: number) {
  const c = document.createElement("canvas"); c.width = Math.round(w); c.height = Math.round(h);
  const g = c.getContext("2d")!;
  g.fillStyle = "#222"; g.fillRect(0, 0, c.width, c.height);
  return [c, g] as const;
}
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

/** Rows of kinds x columns of (player, ground), each cell `cell` game units at `scale` px/unit (castle.ts draws a
 *  building's image centred on its cell: U x U). */
async function sheet(b: CastleBuildings, kinds: string[], cols: { pc: number; pav: boolean }[], cell: number, scale: number, title: string, labels = true, perRow = cols.length) {
  const cw = cell * scale, head = 24, rows = Math.ceil(kinds.length * cols.length / perRow);
  const [c, g] = canvas(cw * perRow, head + cw * rows);
  let i = 0;
  for (const kind of kinds) for (const { pc, pav } of cols) {
    const ox = (i % perRow) * cw, oy = head + Math.floor(i / perRow) * cw; i++;
    const im = await img(b, kind, pc);
    g.save(); g.translate(ox, oy); g.scale(scale, scale);
    ground(g, 0, 0, cell, cell, pav, scale);
    g.beginPath(); g.rect(0, 0, cell, cell); g.clip();
    g.drawImage(im, cell / 2 - U / 2, cell * 0.62 - U / 2, U, U);
    g.restore();
    if (labels) text(g, `${kind} ${NAMES[pc]}${pav ? " paving" : ""}`, ox + 4, oy + 14, 11);
  }
  text(g, title, 6, 17, 14);
  return c;
}

async function gruntSprite(): Promise<HTMLCanvasElement | null> {
  const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
  const gltf = await new GLTFLoader().loadAsync("/tools/buildings-review/.out/art/warrok.glb").catch(() => null);
  if (!gltf) return null;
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
  const V = U / TILE_UNITS / 2;
  const cam = new THREE.OrthographicCamera(-V, V, V, -V, 0.1, 200);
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
  const piece = new URLSearchParams(location.search).get("piece"); // a kit piece alone at scale `s` (layout work)
  if (piece) RECIPES.piece = { parts: [{ piece: piece as never, x: 0, y: 0, z: 0, ry: Number(new URLSearchParams(location.search).get("ry") ?? 0), sx: 1, sy: 1, sz: 1 }] };
  const sq = new CastleBuildings();
  if (piece) {
    while (!sq.ready) await wait(100);
    out.piece = (await sheet(sq, ["piece"], [{ pc: 0, pav: false }], 300, 3, piece)).toDataURL();
    (window as unknown as { __review: unknown }).__review = out;
    return;
  }
  while (!sq.ready || !pavingReady()) await wait(100);
  const only = new URLSearchParams(location.search).get("only");
  // each new building at 3x, two players, grass and paving (the sticker/halo check), and at the game scale
  out.new_3x = (await sheet(sq, NEW, [{ pc: 0, pav: false }, { pc: 1, pav: true }, { pc: 2, pav: false }], 120, 3,
    NEW_NAME + ", 3x (Red grass, Blue paving, Green grass); cell 75 units")).toDataURL();
  if (only !== "3x") {
    out.new_1x = (await sheet(sq, NEW, [0, 1, 2, 3].flatMap((pc) => [{ pc, pav: false }, { pc, pav: true }]), 2 * 75, 1.4,
      NEW_NAME + " at the game scale (1.4 px/unit = full map on Retina), four players, grass and paving")).toDataURL();
    // Done 25: the squint sheet, every Castle Squabble building, one player colour, full-map camera
    out.squint_1x = (await sheet(sq, SQUABBLE, [{ pc: 2, pav: false }], 2 * 75, 1.4,
      "Squint test: every Castle Squabble building (Green), full-map camera 1.4 px/unit: " + SQUABBLE.join(", "), false, SQUABBLE.length)).toDataURL();
    out.squint_3x = (await sheet(sq, SQUABBLE, [{ pc: 2, pav: false }], 100, 1.4 * 1.8,
      "Every Castle Squabble building (Green), 2.5 px/unit", true, 7)).toDataURL();
    // Done 29: all 10 colours for each new building
    out.new_colors = (await sheet(sq, NEW, COLORS.map((_, pc) => ({ pc, pav: false })), 110, 2.4,
      "All 10 player colours, " + NEW_NAME + ", 2.4 px/unit, grass", true, 10)).toDataURL();
    out.new_colors_paving = (await sheet(sq, NEW, COLORS.map((_, pc) => ({ pc, pav: true })), 110, 2.4,
      "All 10 player colours on paving", true, 10)).toDataURL();
    // Done 27: an Orc Grunt beside each (game sizes) and the Catapult Wagon parked by the Workshop (Done 26)
    const grunt = await gruntSprite();
    const units = new CastleUnits();
    for (let i = 0; i < 400 && !(units.has("catapult") && units.has("footman")); i++) await wait(50);
    const S = 3, W = 300, H = 140;
    const [c, g] = canvas(W * S, H * S + 24);
    g.save(); g.translate(0, 24); g.scale(S, S);
    ground(g, 0, 0, W, H, true, S);
    const ws = await img(sq, "workshop", 1), ar = await img(sq, "archery", 1), tw = await img(sq, "tower", 1);
    g.drawImage(ar, 50 - U / 2, 70 - U / 2, U, U);
    g.drawImage(ws, 140 - U / 2, 70 - U / 2, U, U);
    g.drawImage(tw, 240 - U / 2, 70 - U / 2, U, U);
    const frame = units.render([
      { id: 1, kind: "catapult", tm: 1, x: 190, y: 105, fight: false, hp: 1, col: COLORS[1] },
      ...(grunt ? [] : [{ id: 2, kind: "footman", tm: 1, x: 82, y: 95, fight: false, col: COLORS[1] }]),
    ], [W, H], (W + 2 * PAD) * S, (H + 2 * PAD) * S, 1 / 30, [0, 0]);
    if (grunt) g.drawImage(grunt, 82 - U / 2, 98 - U / 2, U, U);
    g.drawImage(frame, -PAD, -PAD, W + 2 * PAD, H + 2 * PAD);
    g.restore();
    text(g, "Archery Range + Orc Grunt | Siege Workshop + Catapult Wagon (Blue) | Arrow Tower, 3 px/unit on paving", 6, 17, 14);
    out.wagon_grunt = c.toDataURL();
    units.dispose();
  }
  const stats: Record<string, unknown> = {};
  for (const k of SQUABBLE) {
    const im = await img(sq, k, 0);
    const d = im.getContext("2d")!.getImageData(0, 0, im.width, im.height).data;
    const b = bounds(RECIPES[k]);
    stats[k] = { parts: RECIPES[k].parts.length, tris: sq.tris.get(k), heightUnits: Math.round(b.height * TILE_UNITS), widthUnits: Math.round(b.half * 2 * TILE_UNITS), alphaFaults: alphaFaults(d, im.width, im.height) };
  }
  out.stats = stats;
  (window as unknown as { __review: unknown }).__review = out;
}
main().catch((e) => { (window as unknown as { __review: unknown }).__review = { error: String(e?.stack ?? e) }; });
