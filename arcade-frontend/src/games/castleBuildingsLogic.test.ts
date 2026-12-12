import { describe, expect, it } from "vitest";
import { CELL_UNITS, KIT_PIECES, PIECE_BOX, RECIPES, SPRITE_CAP, SPRITE_PX, SPRITE_PX_SMALL, TILE_UNITS, alphaFaults, bakePx, bounds, grainScale, imageUnits, isPaintUV, sideColors, type Recipe } from "./castleBuildingsLogic";
import * as logic from "./castleBuildingsLogic";
import { CASTLE_VIEW, spriteSize } from "./castleLook";
import { PAINT_ROUGHNESS } from "./stoneShader";
import { CASTLE_ROSTER } from "./castleUnitsLogic";
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
// @ts-ignore: as above
import { fileURLToPath } from "node:url";
import bakeOnly from "./castleBuildings.ts?raw";
import kitSrc from "./castleKitGeometry.ts?raw";
import castleSrc from "./castle.ts?raw";
import blingSrc from "./bling.ts?raw";
import shaderSrc from "./stoneShader.ts?raw";
import spriteSrc from "./castleSprite.ts?raw";
import * as THREE from "three";
import { WAGON_HEIGHT } from "./catapultWagonLogic";
import { ARCHERY, BANK, CODE_PIECES, COIN, DOLLAR_SHADE, GOLD_PAINT, GOLD_SRGB, PIECE_POSE, TARGET, UNPAINTED, WORKSHOP, codeMesh, targetMesh } from "./castleBuildingsLogic";

/** The bake: castleBuildings.ts (the game's sprite cache) on castleKitGeometry.ts (geometry and rig, shared with the
 *  Menagerie). */
const bakeSrc = bakeOnly + "\n" + kitSrc;

const SPAWNERS = ["barracks", "range", "archery", "kennel", "stable", "quarry", "mage", "workshop", "roost", "aerie"];
const SQUABBLE = [...SPAWNERS, "tower", "shrine", "bank"];
/** Every spawner its own silhouette (the Siege Workshop has its own since 2026-12-10). */
const UNIQUE = SPAWNERS;

describe("buildings in the castle style (plan 2026-12-08 step 9)", () => {
  it("every building is built from Castle Kit pieces only, all of them in the repo", () => {
    expect(Object.keys(RECIPES).sort()).toEqual(["aerie", "archery", "bank", "barracks", "barricade", "fort", "fortress", "kennel", "mage", "quarry", "range", "roost", "shrine", "stable", "tower", "workshop"]);
    const files = Object.keys(import.meta.glob("../../public/models/castle/*.glb")).map((f) => f.split("/").pop()!.replace(".glb", ""));
    for (const p of KIT_PIECES) expect(files, p).toContain(p);
    for (const p of Object.keys(PIECE_BOX)) expect([...KIT_PIECES, ...CODE_PIECES]).toContain(p);
    for (const [k, r] of Object.entries(RECIPES)) {
      expect(r.parts.length + (r.castle ? 1 : 0), k).toBeGreaterThan(0);
      for (const q of r.parts) expect([...KIT_PIECES, ...CODE_PIECES], k).toContain(q.piece);
    }
    expect(RECIPES.fortress.castle).toBeTruthy(); // Bling's Garage = the main castle, smaller
  });

  it("no realistic models left: MODELS gone, no /art/buildings load, only the kit's .glb files", () => {
    expect((logic as Record<string, unknown>).MODELS).toBeUndefined();
    expect(JSON.stringify(RECIPES)).not.toMatch(/"model"|"size"/);
    for (const src of [bakeSrc, castleSrc, blingSrc]) expect(src).not.toMatch(/art\/buildings/);
    expect(bakeSrc).toMatch(/models\/castle\/\$\{n\}\.glb/);
  });

  it("one geometry and one shared stone material per building (tech D3), sprites at most 512 px, 64 live at 512", () => {
    expect(bakeSrc).toMatch(/mergeGeometries/);
    expect((bakeSrc.match(/\bstone\(/g) ?? []).length).toBe(1); // the one shared material
    expect(SPRITE_PX).toBeLessThanOrEqual(512);
    expect([SPRITE_CAP, SPRITE_PX_SMALL]).toEqual([64, 384]);
    expect(bakePx(0, "barracks")).toBe(512);
    expect(bakePx(63, "aerie")).toBe(512);
    expect(bakePx(64, "aerie")).toBe(384); // past the cap, spawners bake smaller
    expect(bakePx(64, "tower")).toBe(512);
    expect(bakeSrc).toMatch(/bakePx\(this\.imgs\.size, kind\)/);
  });

  it("no team tint, gold, trim box, plinth or tinted clone; one flag per building; the Garage keeps its banners", () => {
    const json = JSON.stringify(RECIPES);
    expect(json).not.toMatch(/"team"|"gold"|tint/);
    for (const [k, r] of Object.entries(RECIPES)) if (!r.castle) expect(r.parts.filter((q) => q.piece === "flag").length, k).toBe(1);
    expect(bakeSrc).not.toMatch(/flag: none/);
    expect(bakeSrc).not.toMatch(/\btrim\b[^)]*Mesh|\bslab\b[^)]|BoxGeometry|TINTS|tinted|art\.castle\.flag/);
    expect(bakeSrc).not.toMatch(/MODEL_LIFT|DEFAULT_LIFT|#5d6470|emissive/);
    expect(bakeSrc).toMatch(/setPlayer\(css\)/); // one (kind, player) sprite, baked lazily in the player's colour
    expect(bakeSrc).toMatch(/ShadowMaterial/); // the shadow is baked, in the building's shape
  });

  it("no owner dot, no 2D shadow disc and no build-area fill under buildings (both games)", () => {
    expect(castleSrc).not.toMatch(/fillStyle = color\(col\);[^\n]*arc\(/);
    expect(castleSrc).not.toMatch(/\/\/ owner\s*$/m);
    expect(castleSrc).not.toMatch(/g2\.ellipse\(x \+ 4, y \+ 6/);
    expect(castleSrc).not.toMatch(/rgba\(255,255,255,\.10\)|rgba\(0,0,0,\.12\)/);
    expect(blingSrc).not.toMatch(/ellipse\(bs\.x \+ 6, bs\.y \+ 12/);
  });

  it("no map emoji on a baked building (each spawner has its own silhouette)", () => {
    const at = castleSrc.indexOf("const sp = towers?.sprite");
    expect(at).toBeGreaterThan(0);
    expect(castleSrc.slice(at, castleSrc.indexOf("continue;", at))).not.toMatch(/ICON|fillText/);
  });

  it("the image is a few cells across, so tall towers fit", () => {
    expect(imageUnits()).toBeGreaterThan(3 * 60);
  });

  it("every spawner has its own look and its own overall shape (owner: completely unique from the others)", () => {
    const look = (k: string) => JSON.stringify(RECIPES[k].parts.map((q) => [q.piece, Math.round(q.x * 10), Math.round(q.z * 10)]));
    expect(new Set(UNIQUE.map(look)).size).toBe(UNIQUE.length);
    const shape = (k: string) => { const b = bounds(RECIPES[k]); return `${Math.round(b.half * 10)}:${Math.round(b.height * 5)}:${[...new Set(RECIPES[k].parts.map((q) => q.piece))].sort()}`; };
    expect(new Set(UNIQUE.map(shape)).size).toBe(UNIQUE.length);
  });

  it("the Troll Quarry keeps the rock heap; the Siege Workshop has none (brief 2026-12-10: not mistaken for the Quarry)", () => {
    expect(RECIPES.quarry.parts).not.toBe(RECIPES.workshop.parts);
    expect(RECIPES.quarry.parts.filter((q) => q.piece === "rocks-large").length).toBeGreaterThanOrEqual(5);
    expect(RECIPES.workshop.parts.filter((q) => q.piece === "rocks-large")).toHaveLength(0);
    expect(logic.SPAWNERS).toEqual(SPAWNERS);
  });

  it("Troll Quarry is the widest building; Goblin Den a wide mound with a door (art-director, step 9 review)", () => {
    const noFlag = (r: Recipe) => bounds({ ...r, parts: r.parts.filter((p) => p.piece !== "flag") }); // a thin pole
    const q = noFlag(RECIPES.quarry), d = noFlag(RECIPES.kennel);
    for (const k of SQUABBLE) expect(q.half, k).toBeGreaterThanOrEqual(bounds(RECIPES[k]).half - 1e-9);
    expect(RECIPES.quarry.parts.filter((p) => p.piece === "rocks-large").length).toBeGreaterThanOrEqual(5);
    const gate = RECIPES.quarry.parts.find((p) => p.piece === "wall-narrow-gate")!;
    expect(gate.sx).toBeLessThan(Math.max(...RECIPES.quarry.parts.filter((p) => p.piece === "rocks-large").map((p) => p.sx)));
    expect(d.half).toBeGreaterThan(0.45);
    expect(RECIPES.kennel.parts.map((p) => p.piece)).toEqual(expect.arrayContaining(["wall-doorway", "gate"]));
  });

  it("rocks in the walls' stone tone and a dark door, through the one material's vertex shade", () => {
    expect(bakeSrc).toMatch(/vertexColors = true/);
    expect(bakeSrc).toMatch(/ROCK_SHADE = \[/);
    expect(bakeSrc).toMatch(/DOOR_SHADE = 0\.\d/);
  });

  it("the small buildings stand up to an Orc Grunt: a grunt beside one reaches about its eaves, none taller than the keep (art-director round 1)", () => {
    const noFlag = (r: Recipe) => bounds({ ...r, parts: r.parts.filter((p) => p.piece !== "flag") });
    const cu = spriteSize(60) / (2 * CASTLE_VIEW), keep = 21.4 * cu, grunt = CASTLE_ROSTER.footman.height;
    for (const k of ["kennel", "quarry", "stable", "shrine"]) {
      const h = noFlag(RECIPES[k]).height * TILE_UNITS;
      expect(h, k).toBeGreaterThanOrEqual(0.7 * grunt);
      expect(h, k).toBeLessThan(keep);
    }
    for (const k of SQUABBLE) expect(bounds(RECIPES[k]).height * TILE_UNITS, k).toBeLessThan(keep * 1.6); // flags included
  });

  it("the Orc War Camp and Bling's barricade show the owner's colour: a high roof and a front door; banners on the wall", () => {
    const bk = RECIPES.barracks.parts.map((q) => q.piece);
    expect(bk).toEqual(expect.arrayContaining(["tower-square-top-roof-high", "gate"]));
    const door = RECIPES.barracks.parts.find((q) => q.piece === "gate")!;
    expect(door.z).toBeGreaterThan(Math.max(...RECIPES.barracks.parts.filter((q) => q.piece.startsWith("tower-square")).map((q) => q.z))); // camera side
    expect(RECIPES.barricade.parts.filter((q) => q.piece === "flag-banner-long").length).toBe(2);
    for (const k of ["barracks", "barricade"]) expect(RECIPES[k].parts.find((q) => q.piece === "flag")!.sx, k).toBeGreaterThanOrEqual(0.7);
  });

  it("procedural castle parts (plinth, boxes) never take paint: only colour-mapped kit pieces do", () => {
    expect(shaderSrc).toMatch(/paintAttr\(m\.geometry, mats\.some\(\(x\) => !!\(x as THREE\.MeshStandardMaterial\)\.map\)\)/);
    expect(shaderSrc).toMatch(/if \(uv && kit\)/);
  });

  it("scale: buildings 1.25x (a kit tile 52 -> 65 units), none wider than its 75-unit cell; the Arrow Tower about a corner tower's height, below the keep", () => {
    expect(TILE_UNITS).toBe(52 * 1.25);
    expect(CELL_UNITS).toBe(60 * 1.25);
    for (const k of SQUABBLE) expect(bounds(RECIPES[k]).half * 2 * TILE_UNITS, k).toBeLessThanOrEqual(CELL_UNITS);
    // the castle in game units: a castle unit = spriteSize(60) / (2 CASTLE_VIEW); corner towers ~14.5 castle units tall, keep ~21.4
    const cu = spriteSize(60) / (2 * CASTLE_VIEW), towerH = bounds(RECIPES.tower).height * TILE_UNITS;
    expect(towerH).toBeGreaterThan(14.5 * cu * 0.75);
    expect(towerH).toBeLessThan(21.4 * cu);
  });

  it("the stone grain repeats as on the main castle (castleSprite stoneAll 0.08 per castle unit)", () => {
    expect(spriteSrc).toMatch(/stoneAll\(next\.group, rock, 0\.08\)/);
    const castleRepeat = (1 / 0.08) * spriteSize(60) / (2 * CASTLE_VIEW);
    expect(TILE_UNITS / grainScale()).toBeCloseTo(castleRepeat, 0);
    expect(grainScale(1.9)).toBeCloseTo(1.9 * grainScale());
  });

  it("Bling draws each kind at its recipe's draw scale (so the grain matches)", () => {
    for (const k of ["fortress", "fort", "barricade"]) {
      const d = String(RECIPES[k].draw);
      expect(blingSrc.includes(`U * ${d}, U * ${d}`), k).toBe(true);
    }
  });

  it("the same light as the main castle: sun colour and strength, a neutral (not warm) sun", () => {
    const sun = (src: string) => /new THREE\.DirectionalLight\("(#[0-9a-f]+)", ([0-9.]+)\)/.exec(src)!.slice(1);
    expect(sun(bakeSrc)).toEqual(sun(spriteSrc));
    const [r, , b] = [1, 3, 5].map((i) => parseInt(sun(bakeSrc)[0].slice(i, i + 2), 16));
    expect(r - b).toBeLessThanOrEqual(20);
    expect(spriteSrc).toMatch(/shadow\.bias = -0\.0005/); // no shadow acne darkening the castle's walls
  });
});

/** Area per class (paint / not) of a Castle Kit piece's triangles, read from its .glb (uv of each triangle's first
 *  vertex: the kit maps every face to one flat colour-map cell). */
function paintShare(piece: string): number {
  const b = readFileSync(fileURLToPath(new URL(`../../public/models/castle/${piece}.glb`, import.meta.url)));
  const jl = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + jl).toString()), bin = b.subarray(20 + jl + 8);
  const acc = (i: number) => {
    const a = j.accessors[i], bv = j.bufferViews[a.bufferView], n = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type as string]!;
    const size = { 5126: 4, 5123: 2, 5125: 4, 5121: 1 }[a.componentType as number]!, st = bv.byteStride ?? size * n;
    const off = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const rd = (o: number) => a.componentType === 5126 ? bin.readFloatLE(o) : a.componentType === 5123 ? bin.readUInt16LE(o) : a.componentType === 5125 ? bin.readUInt32LE(o) : bin.readUInt8(o);
    return Array.from({ length: a.count }, (_, k) => Array.from({ length: n }, (_, c) => rd(off + k * st + c * size)));
  };
  let paint = 0, all = 0;
  for (const m of j.meshes) for (const pr of m.primitives) {
    const P = acc(pr.attributes.POSITION), U = acc(pr.attributes.TEXCOORD_0), I = acc(pr.indices).map((x) => x[0]);
    for (let t = 0; t < I.length; t += 3) {
      const [a, b2, c] = [P[I[t]], P[I[t + 1]], P[I[t + 2]]];
      const u = [0, 1, 2].map((i) => b2[i] - a[i]), v = [0, 1, 2].map((i) => c[i] - a[i]);
      const area = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
      all += area;
      if (isPaintUV(U[I[t]][0], U[I[t]][1])) paint += area;
    }
  }
  return paint / all;
}

describe("ownership = the player's colour on roofs, flags, doors and trim; stone never tinted (owner 2026-12-09)", () => {
  it("the paint cells are the kit colour map's roof-blue and timber columns only", () => {
    expect(isPaintUV(0.6, 0.6)).toBe(true); // roof blue
    expect(isPaintUV(0.6, 0.9)).toBe(true); // timber
    for (const [u, v] of [[0.85, 0.9], [0.95, 0.9], [0.2, 0.9], [0.4, 0.9], [0.05, 0.9], [0.6, 0.2], [0.1, 0.6]]) expect(isPaintUV(u, v), `${u},${v}`).toBe(false);
  });
  it("tint only on aPaint parts: roofs, flags and gates carry paint; walls, towers, battlements, pillars, stairs and rocks none", () => {
    for (const k of ["tower-hexagon-roof", "tower-square-top-roof-high", "tower-square-top-roof-high-windows", "flag", "flag-banner-long", "gate", "siege-ballista"])
      expect(paintShare(k), k).toBeGreaterThan(0.15);
    for (const k of ["wall", "wall-half", "wall-narrow", "wall-pillar", "wall-doorway", "tower-square-base", "tower-square-top", "tower-hexagon-base", "tower-hexagon-top", "stairs-stone", "rocks-large", "rocks-small"])
      expect(paintShare(k), k).toBe(0);
    for (const k of ["tower-square-mid-windows", "tower-square-mid-door", "metal-gate"]) expect(paintShare(k), k).toBeLessThan(0.05);
  });
  it("the shader: one shared uPlayer uniform mixed in only where aPaint = 1; stone stays neutral grey; painted parts matte", () => {
    // shared PLAYER by default (buildings, castles); a live scene with both sides (Catapult Wagons) passes one per side
    expect(shaderSrc).toMatch(/player: \{ value: THREE\.Color \} = PLAYER\)/);
    expect(shaderSrc).toMatch(/uPlayer = player;/);
    expect(shaderSrc).not.toMatch(/uPigment|PIGMENT_K|pigmentMul/);
    expect(shaderSrc).toMatch(/diffuseColor\.rgb = mix\(stoneC, paintC, paint\);/);
    expect(/vec3 stoneC = [^;]*;/.exec(shaderSrc)![0]).not.toMatch(/uPlayer/); // stone never tinted
    expect(Number(/mix\(vec3\(g0\), diffuseColor\.rgb, ([0-9.]+)\)/.exec(shaderSrc)![1])).toBeLessThanOrEqual(0.05); // neutral (art-director: walls read beige)
    expect(PAINT_ROUGHNESS).toBe(0.75);
    expect(bakeSrc).toMatch(/if \(paint\.getX\(i\) > 0\.5\) col\.fill\(1, [^;]*;\s*else col\.fill\(shade, /); // rock/door/tier shades never touch a painted part
  });
  it("each Castle Squabble side's colour is its first seated player's (seat order, bots included)", () => {
    expect(sideColors([{ tm: 0, c: 0 }, { tm: 1, c: 1 }, { tm: 0, c: 2 }])).toEqual([0, 1]);
    expect(sideColors([{ tm: 1, c: 0 }, { tm: 0, c: 1 }, { tm: 1, c: 2 }])).toEqual([1, 0]);
    expect(sideColors([{ tm: 0, c: 4 }, { tm: 0, c: 3 }, { tm: 1, c: 7 }])).toEqual([3, 7]);
    expect(sideColors(undefined)).toEqual([0, 1]);
    expect(castleSrc).toMatch(/sprites\.render\([^;]*TEAM\)/); // the castles are rendered in their side's colour
    expect(spriteSrc).toMatch(/setPlayer\(colors\[tm\]/);
    expect(castleSrc).toMatch(/towers\?\.sprite\(kind, col, step, lvl\)/); // each building in its owner's colour
  });
});

describe("removed: the old pigment shift", () => {
  it("no pigment shift left anywhere", () => {
    for (const src of [shaderSrc, bakeSrc, spriteSrc, castleSrc, blingSrc]) expect(src).not.toMatch(/setPigment|PIGMENTS/);
  });
});

describe("baked sprite alpha (no halo, no sticker edge)", () => {
  /** A 40x40 sprite: a solid building square with a 1 px anti-aliased edge, a black shadow at 35% beside it. */
  function sprite(halo: boolean): Uint8ClampedArray {
    const W = 40, d = new Uint8ClampedArray(W * W * 4);
    const set = (x: number, y: number, r: number, g: number, b: number, a: number) => { const i = (y * W + x) * 4; d.set([r, g, b, a], i); };
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      if (x >= 10 && x < 20 && y >= 10 && y < 20) set(x, y, 128, 128, 124, 255);
      else if ((x === 9 || x === 20) && y >= 10 && y < 20) set(x, y, 128, 128, 124, 120); // AA edge
      else if (x >= 21 && x < 30 && y >= 12 && y < 20) set(x, y, 0, 0, 0, 89); // baked shadow
      else if (halo && x >= 4 && x < 36 && y >= 4 && y < 36) set(x, y, 154, 148, 138, 60); // a pale plinth/halo
    }
    return d;
  }
  it("a clean bake passes; a pale halo or plinth round it fails", () => {
    expect(alphaFaults(sprite(false), 40, 40)).toBe(0);
    expect(alphaFaults(sprite(true), 40, 40)).toBeGreaterThan(100);
  });
});

/** A kit .glb's JSON chunk. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function glb(piece: string): { j: any } {
  const b = readFileSync(fileURLToPath(new URL(`../../public/models/castle/${piece}.glb`, import.meta.url)));
  const jl = b.readUInt32LE(12);
  return { j: JSON.parse(b.subarray(20, 20 + jl).toString()) };
}
/** Triangles in a kit piece's .glb (every mesh node; posePiece drops the trebuchet's loose duplicates, counted here
 *  too: an upper bound). */
function glbTris(piece: string): number {
  const { j } = glb(piece);
  let n = 0;
  const walk = (i: number) => { const nd = j.nodes[i]; if (nd.mesh != null) for (const pr of j.meshes[nd.mesh].primitives) n += j.accessors[pr.indices].count / 3; for (const c of nd.children ?? []) walk(c); };
  for (const r of j.scenes[0].nodes) walk(r);
  return n;
}
/** A piece's box [minX, maxX, height, minZ, maxZ] from its .glb nodes (accessor min/max corners through each node's
 *  transform), with PIECE_POSE applied as posePiece does it. */
function glbBox(piece: string): number[] {
  const { j } = glb(piece), pose = PIECE_POSE[piece as keyof typeof PIECE_POSE];
  const box = new THREE.Box3();
  const walk = (i: number, parent: THREE.Matrix4, parentName: string, top: boolean) => {
    const nd = j.nodes[i], name = nd.name ?? "";
    if (pose && !top && pose.drop.includes(name) && parentName !== pose.node) return;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...(nd.translation ?? [0, 0, 0])),
      new THREE.Quaternion(...(nd.rotation ?? [0, 0, 0, 1])), new THREE.Vector3(...(nd.scale ?? [1, 1, 1])));
    if (pose && name === pose.node) m.multiply(new THREE.Matrix4().makeRotationZ(pose.rz));
    if (pose && parentName === pose.node && pose.hang.includes(name)) m.multiply(new THREE.Matrix4().makeRotationZ(-pose.rz));
    const w = parent.clone().multiply(m);
    if (nd.mesh != null) for (const pr of j.meshes[nd.mesh].primitives) {
      const a = j.accessors[pr.attributes.POSITION];
      for (const x of [a.min[0], a.max[0]]) for (const y of [a.min[1], a.max[1]]) for (const z of [a.min[2], a.max[2]]) box.expandByPoint(new THREE.Vector3(x, y, z).applyMatrix4(w));
    }
    for (const c of nd.children ?? []) walk(c, w, name, false);
  };
  for (const r of j.scenes[0].nodes) walk(r, new THREE.Matrix4(), "", true);
  return [box.min.x, box.max.x, box.max.y, box.min.z, box.max.z];
}

describe("Archery Range and Siege Workshop (art brief 2026-12-10)", () => {
  const noFlag = (r: Recipe) => bounds({ ...r, parts: r.parts.filter((q) => q.piece !== "flag") });
  const tris = (r: Recipe) => r.parts.reduce((n, q) => n + ((CODE_PIECES as readonly string[]).includes(q.piece) ? codeMesh(q.piece as (typeof CODE_PIECES)[number]).pos.length / 9 : glbTris(q.piece)), 0);

  it("the new kit pieces' boxes match their .glb files (the trebuchet as posed: arm raised, sling and weight hanging)", () => {
    for (const k of ["tower-slant-roof", "siege-trebuchet"] as const) {
      const want = glbBox(k);
      PIECE_BOX[k].forEach((v, i) => expect(v, `${k} ${i}`).toBeCloseTo(want[i], 1));
    }
    expect(PIECE_POSE["siege-trebuchet"]!.rz).toBeLessThan(-0.4); // a clearly diagonal arm (> 23°)
    expect(glbBox("siege-trebuchet")[2]).toBeGreaterThan(1.96); // raised above its rest pose
  });

  it("limits (tech D3): ≤ 20 parts and ≤ 15k triangles per recipe, every building fits its 75-unit cell", () => {
    for (const [k, r] of Object.entries(RECIPES)) {
      if (r.castle) continue;
      expect(r.parts.length, k).toBeLessThanOrEqual(20);
      expect(tris(r), k).toBeLessThanOrEqual(15000);
    }
    for (const k of ["archery", "workshop"]) expect(bounds(RECIPES[k]).half * 2 * TILE_UNITS, k).toBeLessThanOrEqual(CELL_UNITS);
  });

  it("target disc: 12 sides, ≤ 40 triangles, a bullseye on both faces (ring = paint cell, centre = white trim)", () => {
    const t = targetMesh(), n = t.pos.length / 9;
    expect(TARGET.sides).toBe(12);
    expect(n).toBeLessThanOrEqual(40);
    let paint = 0, white = 0;
    for (let i = 0; i < n; i++) {
      const p = isPaintUV(t.uv[i * 6], t.uv[i * 6 + 1]);
      if (p) paint++; else white++;
      const v = [0, 1, 2].map((k) => t.pos.slice(i * 9 + k * 3, i * 9 + k * 3 + 3));
      const cz = (v[1][0] - v[0][0]) * (v[2][1] - v[0][1]) - (v[1][1] - v[0][1]) * (v[2][0] - v[0][0]);
      expect(Math.sign(cz), `winding ${i}`).toBe(Math.sign(t.normal[i * 9 + 2])); // front faces face their normal
    }
    expect(white).toBeGreaterThan(0);
    expect(paint).toBeGreaterThan(white);
    expect(t.normal.filter((z, i) => i % 3 === 2 && z > 0).length).toBe(t.normal.filter((z, i) => i % 3 === 2 && z < 0).length);
    for (let i = 0; i < t.pos.length; i += 3) { // a disc 1 across standing on its rim
      expect(Math.hypot(t.pos[i], t.pos[i + 1] - 0.5)).toBeLessThanOrEqual(0.5 + 1e-9);
      expect(t.pos[i + 1]).toBeGreaterThanOrEqual(0);
    }
  });

  it("Archery Range: a low open shed (half wall at the back, a low roof in the owner's colour on two posts), three targets in front, open ground between", () => {
    const r = RECIPES.archery.parts, by = (piece: string) => r.filter((q) => q.piece === piece);
    const targets = by("target"), roof = by("tower-slant-roof"), back = by("wall-half");
    expect(targets).toHaveLength(3);
    expect(roof).toHaveLength(1);
    expect(back).toHaveLength(1);
    expect(paintShare("tower-slant-roof")).toBeGreaterThan(0.15); // the roof takes the owner's colour
    const shedFront = Math.max(...r.filter((q) => !["target", "wall-pillar"].includes(q.piece) || q.z < 0).map((q) => q.z));
    for (const t of targets) expect(t.z).toBeGreaterThan(shedFront + 0.4); // a lane of map ground between
    expect(back[0].z).toBeLessThan(-0.35); // along the back edge
    expect(r.some((q) => q.piece.startsWith("tower-square") || q.piece === "tower-square-top-roof-high")).toBe(false); // not War Camp pieces
    // pitch ≤ 30°: the roof's rise over half its depth
    expect(ARCHERY.roof / (PIECE_BOX["tower-slant-roof"][4] * roof[0].sz)).toBeLessThanOrEqual(Math.tan(Math.PI / 6));
    // low: a grunt reaches above its eaves; the lowest spawner (the Goblin Den included)
    expect(ARCHERY.eaves * TILE_UNITS).toBeLessThan(CASTLE_ROSTER.footman.height * 0.8);
    for (const k of SPAWNERS.filter((x) => x !== "archery")) expect(noFlag(RECIPES.archery).height, k).toBeLessThan(noFlag(RECIPES[k]).height);
  });

  it("Siege Workshop: a small roofed workshop with a painted door, the trebuchet in its yard, unpainted; between the wagon and the Arrow Tower in height", () => {
    const r = RECIPES.workshop.parts, by = (piece: string) => r.filter((q) => q.piece === piece);
    const tre = by("siege-trebuchet");
    expect(tre).toHaveLength(1);
    expect(UNPAINTED).toContain("siege-trebuchet");
    expect(paintShare("siege-trebuchet")).toBeGreaterThan(0); // the kit would paint its timber: UNPAINTED keeps it grey
    expect(kitSrc).toMatch(/paintAttr\(g, false\); \/\/ all 0: grey wood and iron/);
    expect(by("gate")).toHaveLength(1);
    expect(by("tower-slant-roof")).toHaveLength(1);
    const house = by("tower-square-base")[0];
    expect(house.x).toBeLessThan(0); expect(house.z).toBeLessThan(0); // back corner
    expect(tre[0].z).toBeGreaterThan(house.z); // the yard in front
    const treTop = (PIECE_BOX["siege-trebuchet"][2] * WORKSHOP.trebuchet.s) * TILE_UNITS;
    expect(tre[0].sx).toBe(WORKSHOP.trebuchet.s);
    expect(treTop).toBeGreaterThan(WAGON_HEIGHT * 1.5); // the parked wagon clearly smaller
    expect(treTop).toBeLessThanOrEqual(bounds(RECIPES.tower).height * TILE_UNITS);
    const cu = spriteSize(60) / (2 * CASTLE_VIEW);
    expect(treTop).toBeLessThan(21.4 * cu); // below the keep
  });

  it("the bake: posed pieces, unpainted siege engines in grey wood, code-built targets in the one shared material", () => {
    expect(kitSrc).toMatch(/flatten\(posePiece\(n, g\.scene\)\)/);
    expect(kitSrc).toMatch(/WOOD_SHADE = \d/);
    expect(kitSrc).toMatch(/material: kit\.wall\.parts\[0\]\.material, name: piece/);
    expect((kitSrc.match(/\bstone\(/g) ?? []).length).toBe(1);
  });
});

describe("the Bank reads as a bank (owner 2026-12-11: \"at least put like a dollar sign on it\")", () => {
  const r = RECIPES.bank.parts, by = (piece: string) => r.filter((q) => q.piece === piece);
  const tri = (m: { pos: number[] }) => m.pos.length / 9;

  it("a big gold coin with a \"$\" on the tower's front, a door under it, gold heaps by the door, the strongroom", () => {
    expect(by("coin")).toHaveLength(1);
    expect(by("dollar")).toHaveLength(1);
    expect(by("gold-heap").length).toBeGreaterThanOrEqual(2);
    expect(by("gate")).toHaveLength(1);
    expect(by("wall-half")).toHaveLength(1);
    const coin = by("coin")[0], dollar = by("dollar")[0], keep = by("tower-square-mid-windows")[0];
    expect([dollar.x, dollar.y, dollar.z, dollar.sx]).toEqual([coin.x, coin.y, coin.z, coin.sx]); // the "$" on the coin
    // on the windowed storey's front face (camera side), not inside it, and big: about the storey's width
    expect(coin.z + PIECE_BOX.coin[3] * coin.sz).toBeGreaterThanOrEqual(keep.z + PIECE_BOX["tower-square-mid-windows"][4] * keep.sz - 1e-9);
    expect(coin.sx).toBeGreaterThanOrEqual(0.4);
    expect(coin.y).toBeGreaterThanOrEqual(keep.y);
    expect(coin.y + coin.sy).toBeLessThanOrEqual(keep.y + PIECE_BOX["tower-square-mid-windows"][2] * keep.sy + 0.05);
    for (const h of by("gold-heap")) expect(h.z, "heaps in front").toBeGreaterThan(coin.z);
    expect(BANK.coin.s).toBe(coin.sx);
  });

  it("code-built pieces: each ≤ 40 triangles, facing outward, inside their boxes; the gold GOLD_PAINT, the \"$\" stone shaded dark", () => {
    for (const k of CODE_PIECES) expect(tri(codeMesh(k)), k).toBeLessThanOrEqual(40);
    expect(codeMesh("coin").paint).toBe(GOLD_PAINT);
    expect(codeMesh("gold-heap").paint).toBe(GOLD_PAINT);
    expect(codeMesh("dollar").paint).toBe(0);
    expect(codeMesh("target").paint).toBeNull(); // from its uvs, as before
    expect(DOLLAR_SHADE).toBeLessThan(0.35);
    expect(COIN.sides).toBeGreaterThanOrEqual(10);
    // the "$" faces the camera (+z), within the coin's face, just in front of it; winding agrees with the normal
    const d = codeMesh("dollar");
    for (let i = 0; i < d.pos.length; i += 3) {
      expect(d.normal[i + 2]).toBeCloseTo(1);
      expect(Math.hypot(d.pos[i], d.pos[i + 1] - 0.5)).toBeLessThan(0.5);
      expect(d.pos[i + 2]).toBeGreaterThan(COIN.depth / 2);
    }
    for (let t = 0; t < tri(d); t++) {
      const v = [0, 1, 2].map((k) => d.pos.slice(t * 9 + k * 3, t * 9 + k * 3 + 3));
      expect((v[1][0] - v[0][0]) * (v[2][1] - v[0][1]) - (v[1][1] - v[0][1]) * (v[2][0] - v[0][0])).toBeGreaterThan(0);
    }
    for (const k of ["coin", "dollar", "gold-heap"] as const) {
      const m = codeMesh(k), [x0, x1, h, z0, z1] = PIECE_BOX[k];
      for (let i = 0; i < m.pos.length; i += 3) {
        expect(m.pos[i], k).toBeGreaterThanOrEqual(x0 - 1e-9); expect(m.pos[i], k).toBeLessThanOrEqual(x1 + 1e-9);
        expect(m.pos[i + 1], k).toBeGreaterThanOrEqual(-1e-9); expect(m.pos[i + 1], k).toBeLessThanOrEqual(h + 1e-9);
        expect(m.pos[i + 2], k).toBeGreaterThanOrEqual(z0 - 1e-9); expect(m.pos[i + 2], k).toBeLessThanOrEqual(z1 + 1e-9);
      }
      for (let t = 0; t < tri(m); t++) { // outward: away from the piece's middle
        const c = [0, 1, 2].map((a) => (m.pos[t * 9 + a] + m.pos[t * 9 + 3 + a] + m.pos[t * 9 + 6 + a]) / 3);
        const n = m.normal.slice(t * 9, t * 9 + 3);
        if (k === "gold-heap") expect(n[0] * c[0] + n[1] * Math.max(c[1], 0.01) + n[2] * c[2], `${k} ${t}`).toBeGreaterThan(0);
        if (k === "coin") expect(n[2] > 0.99 || n[0] * c[0] + n[1] * (c[1] - 0.5) > 0, `${k} ${t}`).toBe(true);
      }
    }
  });

  it("gold in the one shared material: aPaint 2 draws the gold, never the player's colour; a warm gold, not stone grey", () => {
    expect(shaderSrc).toMatch(/float gold = step\(1\.5, vPaint\) - step\(2\.5, vPaint\);/);
    expect(shaderSrc).toMatch(/float paint = step\(0\.5, vPaint\) - step\(1\.5, vPaint\);/);
    expect(shaderSrc).toMatch(/diffuseColor\.rgb = mix\(diffuseColor\.rgb, uGold [^;]*, gold\);/);
    expect(kitSrc).toMatch(/q\.piece === "dollar"\) piece\.userData\.shade = DOLLAR_SHADE/);
    expect((kitSrc.match(/\bstone\(/g) ?? []).length).toBe(1);
    const [rr, gg, bb] = [1, 3, 5].map((i) => parseInt(GOLD_SRGB.slice(i, i + 2), 16));
    expect(rr).toBeGreaterThan(bb + 120); expect(gg).toBeGreaterThan(bb + 80); expect(rr).toBeGreaterThan(gg);
    expect(JSON.stringify(RECIPES)).not.toMatch(/"gold"/); // no gold tint on the building itself (brief H)
  });

  it("still its own shape: no other building has a coin, and it stays in its cell", () => {
    for (const [k, rr] of Object.entries(RECIPES)) if (k !== "bank") expect(rr.parts.some((q) => ["coin", "dollar", "gold-heap"].includes(q.piece)), k).toBe(false);
    expect(bounds(RECIPES.bank).half * 2 * TILE_UNITS).toBeLessThanOrEqual(CELL_UNITS);
    const shape = (k: string) => `${Math.round(bounds(RECIPES[k]).half * 10)}:${Math.round(bounds(RECIPES[k]).height * 5)}:${[...new Set(RECIPES[k].parts.map((q) => q.piece))].sort()}`;
    for (const k of SQUABBLE.filter((x) => x !== "bank")) expect(shape(k), k).not.toBe(shape("bank"));
  });
});
