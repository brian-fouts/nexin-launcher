// Review images of the castle-style buildings (docs/art/castle-buildings.md, "Review images"): every building on
// grass and on paving at the game scale and at 3x, West vs East (Castle Squabble) and three players (Bling), and the
// main castle with every building round it. Runs in a browser (dev server), never in the game.
//
// Run: start the arcade-frontend dev server, open /tools/buildings-review/index.html, wait for window.__review
// ({ name: PNG data URL, ..., stats }) and save it, e.g. with tools/buildings-review/save.py (Playwright).
import { CastleBuildings } from "../../src/games/castleBuildings";
import { CastleSprites } from "../../src/games/castleSprite";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { PIGMENTS, RECIPES, TILE_UNITS, VIEW, alphaFaults, bounds, imageUnits } from "../../src/games/castleBuildingsLogic";
import { CASTLE_ROSTER } from "../../src/games/castleUnitsLogic";
import { grassTile, pavingFill, pavingReady, pavingTone } from "../../src/games/castleGround";
import { spriteSize } from "../../src/games/castleLook";
import { COLORS } from "../../src/util";

const SQUABBLE = ["barracks", "range", "kennel", "stable", "mage", "workshop", "roost", "aerie", "tower", "shrine", "bank"];
const BLING = ["fortress", "fort", "barricade"];
const BLING_PLAYERS = [0, 2, 4];
const U = imageUnits();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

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

/** One sheet: rows = kinds, columns = teams x (grass, paving), each cell `cell` game units at `scale` px/unit. */
function sheet(b: CastleBuildings, kinds: string[], teams: number[], names: string[], cell: number, scale: number, title: string) {
  const cw = cell * scale, head = 24;
  const [c, g] = canvas(Math.round(cw * teams.length * 2), Math.round(head + cw * kinds.length));
  kinds.forEach((kind, row) => teams.forEach((tm, ti) => [false, true].forEach((pav, pi) => {
    const col = ti * 2 + pi, ox = col * cw, oy = head + row * cw;
    g.save(); g.translate(ox, oy); g.scale(scale, scale);
    ground(g, 0, 0, cell, cell, pav, scale);
    const img = b.get(kind, tm), [dx, dy, s] = drawn(kind);
    g.beginPath(); g.rect(0, 0, cell, cell); g.clip();
    if (img) g.drawImage(img, cell / 2 + dx, cell * 0.58 + dy, s, s);
    g.restore();
    text(g, `${kind} ${names[ti]} ${pav ? "paving" : "grass"}`, ox + 4, oy + 14, 11);
  })));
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
  const bl = new CastleBuildings(COLORS.slice(0, 8), BLING);
  const castles = new CastleSprites();
  while (!sq.ready || !bl.ready || !pavingReady()) await wait(100);
  await wait(1500); // the castle's own kit load
  // Castle Squabble: 1x game scale (full map ~0.7 px/unit on a 1280 screen, x2 Retina ≈ 1.4), and 3x
  out.squabble_1x = sheet(sq, SQUABBLE, [0, 1], ["West", "East"], 150, 1.4, "Castle Squabble, game scale (1.4 px/unit = full map on Retina); cell = 60 units").toDataURL();
  out.squabble_3x = sheet(sq, SQUABBLE.slice(0, 6), [0, 1], ["West", "East"], 120, 3, "Castle Squabble 3x zoom (1/2)").toDataURL();
  out.squabble_3x_b = sheet(sq, SQUABBLE.slice(6), [0, 1], ["West", "East"], 120, 3, "Castle Squabble 3x zoom (2/2)").toDataURL();
  // squint test: every spawner at the full-map camera (0.7 px/unit), on paving
  out.bling_1x = sheet(bl, BLING, BLING_PLAYERS, BLING_PLAYERS.map((i) => `P${i}`), 520, 0.9, "Bling My Grunt, game scale, three players").toDataURL();
  out.bling_3x = sheet(bl, BLING, [0, 2], ["P0", "P2"], 300, 2, "Bling My Grunt 2-3x zoom").toDataURL();
  // West vs East, same light, side by side, 4x
  {
    const S = 4, cell = 70, kinds = SQUABBLE;
    const [c, g] = canvas(Math.round(cell * S * kinds.length / 2 * 2), Math.round(cell * S * 2 + 24));
    kinds.forEach((kind, i) => [0, 1].forEach((tm) => {
      const ox = ((i % 6) * 2 + tm) * cell * S / 1.0 / 1, oy = 24 + Math.floor(i / 6) * cell * S;
      g.save(); g.translate(ox / 1, oy); g.scale(S, S);
      ground(g, 0, 0, cell, cell, true, S);
      g.beginPath(); g.rect(0, 0, cell, cell); g.clip();
      g.drawImage(sq.get(kind, tm)!, cell / 2 - U / 2, cell * 0.62 - U / 2, U, U);
      g.restore();
      text(g, `${kind} ${tm ? "East" : "West"}`, ox + 4, oy + 14, 11);
    }));
    text(g, "West vs East: pigment only (4x)", 6, 17, 14);
    out.west_vs_east = c.toDataURL();
  }
  // the main castle with every building round it (one stone tone, light and grain), 1.6 px/unit
  {
    const S = 1.6, W = 900, H = 560, cx = 380, cy = 300, r = 60;
    const [c, g] = canvas(W * S, H * S);
    g.scale(S, S);
    ground(g, 0, 0, W, H, false, S);
    g.save(); g.beginPath(); g.roundRect(cx - 170, cy - 170, W, 340, 80);
    g.fillStyle = pavingFill(g, S); g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = 14; g.fill(); pavingTone(g); g.restore();
    const spots: [number, number][] = [[90, 70], [170, 70], [250, 70], [330, 70], [410, 70], [490, 70], [570, 70],
      [90, 150], [90, 300], [90, 450], [200, 500]];
    const placed = SQUABBLE.map((k, i) => ({ k, x: spots[i][0], y: spots[i][1] })).sort((a, b) => a.y - b.y);
    const img = castles.render([1, 1], spriteSize(r) * S, performance.now())[0];
    const Sz = spriteSize(r);
    for (const p of placed.filter((p) => p.y < cy)) g.drawImage(sq.get(p.k, 0)!, p.x - U / 2, p.y - U / 2, U, U);
    g.drawImage(img, cx - Sz / 2, cy - Sz / 2, Sz, Sz);
    for (const p of placed.filter((p) => p.y >= cy)) g.drawImage(sq.get(p.k, 0)!, p.x - U / 2, p.y - U / 2, U, U);
    // two on the paving beside the castle, for the stone-vs-paving check
    for (const [k, x] of [["tower", 560], ["bank", 640], ["barracks", 720]] as const) g.drawImage(sq.get(k, 0)!, x - U / 2, cy + 40 - U / 2, U, U);
    g.setTransform(1, 0, 0, 1, 0, 0);
    text(g, "West castle with every Castle Squabble building (1.6 px/unit)", 8, 18, 14);
    out.castle_all = c.toDataURL();
  }
  // an Orc Grunt (the game's height, CASTLE_ROSTER) standing at the door of a few buildings, 3x (scale check)
  const grunt = await gruntSprite().catch(() => null);
  if (grunt) {
    const S = 3, cell = 110, kinds = ["barracks", "kennel", "stable", "workshop", "tower", "bank"];
    const [c, g] = canvas(cell * S * kinds.length, cell * S + 24);
    kinds.forEach((kind, i) => {
      g.save(); g.translate(i * cell * S, 24); g.scale(S, S);
      ground(g, 0, 0, cell, cell, false, S);
      g.beginPath(); g.rect(0, 0, cell, cell); g.clip();
      const cx = cell / 2, cy = cell * 0.62;
      g.drawImage(sq.get(kind, 0)!, cx - U / 2, cy - U / 2, U, U);
      g.drawImage(grunt, cx + 22 - U / 2, cy + 22 - U / 2, U, U); // in front of the building, a little to the right
      g.restore();
      text(g, `${kind} + Orc Grunt (${CASTLE_ROSTER.footman.height} units)`, i * cell * S + 4, 40, 11);
    });
    text(g, "Orc Grunt at the buildings, game sizes, 3x", 6, 17, 14);
    out.grunt_at_door = c.toDataURL();
  }
  // numbers: triangles per kind, footprints, alpha faults
  const stats: Record<string, unknown> = {};
  for (const k of [...SQUABBLE, ...BLING]) {
    const img = (SQUABBLE.includes(k) ? sq : bl).get(k, 0)!;
    const d = img.getContext("2d")!.getImageData(0, 0, img.width, img.height).data;
    stats[k] = { tris: (SQUABBLE.includes(k) ? sq : bl).tris.get(k), ...bounds(RECIPES[k]), alphaFaults: alphaFaults(d, img.width, img.height), px: img.width };
  }
  out.stats = stats;
  out.pigments = PIGMENTS;
  (window as unknown as { __review: unknown }).__review = out;
  for (const [k, v] of Object.entries(out)) if (typeof v === "string" && v.startsWith("data:")) {
    const im = new Image(); im.src = v; im.title = k; document.body.appendChild(im);
  }
}
main().catch((e) => { (window as unknown as { __review: unknown }).__review = { error: String(e?.stack ?? e) }; });
