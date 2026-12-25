import { beforeAll, describe, expect, it } from "vitest";
import { ARM_ANGLES, DOCK, DockModel, STATION, StationModel, VIEW_AREA, viewSize } from "./nebulaModels";
import { NEBULA_TEAMS, SCOUT_PIECES } from "./nebulaMaterial";
import FITTINGS from "./nebulaFittings.json";
import { HULLS, tubeAt } from "./nebulaHulls";
import { HULL_ART } from "./nebulaModels";
import { HULL_OUTLINES } from "./nebulaOutlines";
import { layerShift, NEBULA_MAP, SPACE_LAYERS, starField } from "./nebulaSpace";

let fs: any;
beforeAll(async () => {
  // @ts-ignore: no @types/node here; vitest runs in node
  fs = await import("node:fs");
});
const pub = new URL("../../public/", import.meta.url);
/** The meshes in a .glb: name -> triangles. */
function glb(file: string): Record<string, number> {
  const b: Uint8Array = fs.readFileSync(new URL(file, pub)), v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const j = JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + v.getUint32(12, true))));
  return Object.fromEntries(j.nodes.map((n: any) => [n.name, n.mesh === undefined ? 0 : j.accessors[j.meshes[n.mesh].primitives[0].indices].count / 3]));
}

describe("the background has no join on the wrapping map", () => {
  it("every layer moves a whole number of its tiles when the camera wraps", () => {
    for (const l of Object.values(SPACE_LAYERS)) { const n = (NEBULA_MAP * l.f) / l.tile; expect(Math.abs(n - Math.round(n))).toBeLessThan(1e-9); expect(Math.round(n)).toBeGreaterThan(0); }
  });
  it("a layer sits at the same place on both sides of the wrap line, corners included", () => {
    for (const l of Object.values(SPACE_LAYERS)) for (const c of [-3000, -1, 0, 777.7, 2999.5]) {
      const d = Math.abs(layerShift(c, l.f, l.tile) - layerShift(c + NEBULA_MAP, l.f, l.tile)); expect(Math.min(d, l.tile - d)).toBeLessThan(1e-6);
    }
  });
  it("far stars: many and none standing out (they repeat at the edge of the widest view); near stars: about 200", () => {
    const far = starField("far"); expect(far.length).toBeGreaterThan(3000); expect(Math.max(...far.map((s) => s.bright))).toBeLessThan(0.8); expect(far.some((s) => s.flare > 0)).toBe(false);
    const near = starField("near"); expect(near.length).toBeGreaterThan(150); expect(near.length).toBeLessThan(260);
  });
});

describe("the models", () => {
  it("the Scout has every state, a hull that breaks up and every mounting point, within the triangle limit", () => {
    const g = glb("art-textures/nebula/scout.glb");
    for (const n of ["hull", "hull_hurt", "wreck"]) expect(g[n], n).toBeGreaterThan(50);
    for (const n of ["muzzle_l", "muzzle_r", "jet_main", "jet_left", "jet_right", "mount_engine", "mount_shield_1", "mount_shield_2", "mount_shield_3", "mount_bot", "mount_gun_l", "mount_gun_r"]) expect(g, n).toHaveProperty(n);
    expect(Math.max(g.hull, g.hull_hurt)).toBeLessThanOrEqual(2600);
    expect(SCOUT_PIECES.length * g.wreck).toBeLessThanOrEqual(4000); // one mesh, drawn once for each piece
  });
  it("everything a Scout can carry: three steps of each part, both guns, their muzzles and plumes; twelve full ships fit the frame", () => {
    const g = glb("art-textures/nebula/loadout.glb"), hull = glb("art-textures/nebula/scout.glb");
    for (const n of ["guns", "needles", "cradle", ...["engine", "shield", "bot"].flatMap((p) => [1, 2, 3].map((i) => `${p}_${i}`))]) expect(g[n], n).toBeGreaterThan(40);
    for (const n of ["muzzle_n0", "muzzle_n1", "muzzle_n2", "muzzle_n3", "plume_1", "plume_2", "plume_3"]) expect(g, n).toHaveProperty(n);
    for (const p of ["engine", "shield", "bot"]) { expect(g[`${p}_2`]).toBeGreaterThan(g[`${p}_1`]); expect(g[`${p}_3`]).toBeGreaterThan(g[`${p}_2`]); }
    expect(12 * (Math.max(hull.hull, hull.hull_hurt) + g.engine_3 + g.shield_3 + g.bot_3 + g.cradle + g.needles)).toBeLessThanOrEqual(90_000);
  });
  it("the Dreadnought: both guns, their muzzles and beds, four plumes, three holes, within its triangles bare, full and in pieces", () => {
    const g = glb("art-textures/nebula/dreadnought.glb"), kit = glb("art-textures/nebula/loadout.glb"), f = FITTINGS.dreadnought;
    for (const n of ["hull", "wreck", "siege", "shock", "siege_bed", "shock_bed", "ribs_0", "ribs_1", "ribs_2"]) expect(g[n], n).toBeGreaterThan(30);
    for (const n of ["muzzle", "muzzle_big", "jet_main_0", "jet_main_1", "jet_main_2", "jet_main_3", "tear_0", "tear_1", "tear_2"]) expect(g, n).toHaveProperty(n);
    const hull = g.hull + g.ribs_0 + g.ribs_1 + g.ribs_2 + Math.max(g.siege + g.siege_bed, g.shock + g.shock_bed), parts = 4 * kit.engine_3 + f.studs.length * 2 * Math.ceil(kit.shield_1 / 2) + kit.bot_3 + kit.cradle;
    expect(hull).toBeLessThanOrEqual(2900); expect(parts).toBeLessThanOrEqual(3100); expect(HULLS.dreadnought.pieces.length * g.wreck).toBeLessThanOrEqual(4000);
  });
  it("the Interceptor, the Fighter and the Gunship: two guns each in their own beds, muzzles, plumes and holes, within their triangles bare, full and in pieces", () => {
    const kit = glb("art-textures/nebula/loadout.glb");
    for (const [id, most, parts, guns] of [["interceptor", 2500, 3400, ["laser", "focus"]], ["fighter", 2500, 3400, ["cannon", "rail"]], ["gunship", 2900, 3400, ["plasma", "charged"]]] as const) {
      const g = glb(`art-textures/nebula/${id}.glb`), f = FITTINGS[id], jets = HULLS[id].jets, mesh = [...guns, ...guns.map((n) => n + "_bed"), "hull", "wreck", "ribs_0", "ribs_1", "ribs_2"];
      for (const n of mesh) expect(g[n], `${id} ${n}`).toBeGreaterThan(15); for (const n of ["muzzle", "muzzle_big", ...jets, "tear_0", "tear_1", "tear_2"]) expect(g, `${id} ${n}`).toHaveProperty(n);
      expect(jets).toHaveLength(id === "gunship" ? 3 : 2); expect(HULLS[id].pieces).toHaveLength({ interceptor: 5, fighter: 6, gunship: 7 }[id]);
      const hull = g.hull + g.ribs_0 + g.ribs_1 + g.ribs_2 + Math.max(...guns.map((n) => g[n] + g[n + "_bed"])); expect(hull, id).toBeLessThanOrEqual(most);
      expect(f.engines.length * kit.engine_3 + f.studs.length * 2 * Math.ceil(kit.shield_1 / 2) + kit.bot_3 + kit.cradle, id).toBeLessThanOrEqual(parts); expect(HULLS[id].pieces.length * g.wreck, id).toBeLessThanOrEqual(4000);
    }
  });
  it("the Missile frigate: a row of tubes on both beams, a missile in each of six, a mast with the better ones; both slots stay open", () => {
    const kit = glb("art-textures/nebula/loadout.glb"), g = glb("art-textures/nebula/frigate.glb"), f = FITTINGS.frigate, H = HULLS.frigate, t = H.tubes!;
    for (const n of ["hull", "wreck", "missile", "remote", "missile_bed", "remote_bed", "mast", "ribs_0", "ribs_1", "ribs_2"]) expect(g[n], n).toBeGreaterThan(8); for (const n of ["muzzle", "muzzle_big", ...H.jets, "tear_0", "tear_1", "tear_2"]) expect(g, n).toHaveProperty(n);
    expect(g.hull + g.ribs_0 + g.ribs_1 + g.ribs_2 + Math.max(2 * g.missile_bed + 6 * g.missile, 2 * g.remote_bed + 6 * g.remote + g.mast)).toBeLessThanOrEqual(2900); expect(H.pieces.length * g.wreck).toBeLessThanOrEqual(4000);
    expect(2 * kit.engine_3 + f.studs.length * 2 * Math.ceil(kit.shield_1 / 2) + kit.bot_3 + kit.cradle).toBeLessThanOrEqual(3400);
    for (const up of [0, 1]) { const at = [0, 1, 2, 3, 4, 5].map((n) => tubeAt(H, up, n)); expect(new Set(at.map(String)).size).toBe(6); expect(at.reduce((s, p) => s + p[1], 0)).toBeCloseTo(0); for (const p of at) expect(Math.abs(p[1]) - t.pitch[up] / 2).toBeGreaterThan(8); } // clear of the slots (5.3 half)
  });
  it("each hull whose art is done is as large as the rules say, and stands on the outline the models are built from", () => {
    const rules = JSON.parse(fs.readFileSync(new URL("../src/games/nebulaFullRules.json", pub), "utf8")), py: string = fs.readFileSync(new URL("../tools/nebula/outlines.py", pub), "utf8");
    for (const [id, h] of Object.entries(HULL_OUTLINES)) {
      expect(h.r, id).toBe(rules.classes[id].r); expect(HULL_ART.has(id), id).toBe(true);
      const body = py.slice(py.indexOf(`"${id}": dict(`)), half = body.slice(body.indexOf("half=["), body.search(/\],\s*holes/)); expect([...half.matchAll(/\((-?[\d.]+), (-?[\d.]+)\)/g)].map((m) => [+m[1], +m[2]]), id).toEqual(h.half);
    }
    for (const [id, h] of Object.entries(HULLS)) { expect(h.r, id).toBe(rules.classes[id].r); expect([...h.guns], id).toEqual(rules.classes[id].guns); }
  });
  it("turned half round, the hulls whose ends looked alike overlap themselves by 65% at most: the outline shows which way they face", () => {
    for (const id of ["gunship", "dreadnought"]) { // (the frigate's slots count too; tools/nebula/outlines.py)
      const P = HULL_OUTLINES[id].half, wide = (x: number) => { let w = 0; for (let i = 1; i < P.length; i++) { const [a, b] = [P[i - 1], P[i]], lo = Math.min(a[0], b[0]), hi = Math.max(a[0], b[0]); if (x >= lo && x <= hi && hi > lo) w = Math.max(w, a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])); } return w; };
      let both = 0, any = 0; for (let x = -45; x < 45; x += 0.1) { const a = wide(x), b = wide(-x); both += Math.min(a, b); any += Math.max(a, b); } expect(both / any, id).toBeLessThanOrEqual(0.66);
    }
  });
  it("nothing a Scout carries reaches further past its hit circle (15) than 35%: shots never seem to pass through it", () => {
    const b: Uint8Array = fs.readFileSync(new URL("art-textures/nebula/loadout.glb", pub)), v = new DataView(b.buffer, b.byteOffset, b.byteLength), n = v.getUint32(12, true);
    const j = JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + n)));
    for (const node of j.nodes) {
      if (node.mesh === undefined || node.name.startsWith("bot")) continue; // bots walk on the hull
      const a = j.accessors[j.meshes[node.mesh].primitives[0].attributes.POSITION], s = (a.normalized ? 1 / 32767 : 1) * (node.scale?.[0] ?? 1), o = node.translation ?? [0, 0, 0];
      const far = Math.max(...[a.min, a.max].flatMap((p: number[]) => [Math.abs(p[0] * s + o[0]), Math.abs(p[2] * s + o[2])]));
      expect(far, node.name).toBeGreaterThan(4); expect(far, node.name).toBeLessThanOrEqual(15 * 1.35 + 0.05);
    }
  });
  it("the station has every part, within the triangle limit in its heaviest state", () => {
    const g = glb("art-textures/nebula/station.glb");
    for (const n of ["deck", "arm", "arm_hurt", "arm_off", "stump", "gun", "gun_hurt", "petal", "petal_in"]) expect(g[n], n).toBeGreaterThan(50);
    expect(g.deck + 4 * (Math.max(g.arm, g.arm_hurt) + Math.max(g.gun, g.gun_hurt) + Math.max(g.petal, g.petal_in))).toBeLessThanOrEqual(38_000);
  });
  it("the home dock with its eight pylons is one mesh of at most 4,000 triangles, open towards the station", () => {
    expect(glb("art-textures/nebula/dock.glb").dock).toBeGreaterThan(2000); expect(glb("art-textures/nebula/dock.glb").dock).toBeLessThanOrEqual(4000);
    const at = (r: number, off: number, a = 2) => DockModel.covers(Math.cos(a + off) * r, Math.sin(a + off) * r, a);
    expect(at(70, Math.PI)).toBe(true); expect(at(70, 0)).toBe(false); expect(at(20, 0)).toBe(true); expect(at(DOCK.r + 1, Math.PI)).toBe(false);
  });
  it("a ship is over the station exactly inside its hit shapes (deck 160, arms 46 wide with a round tip at 240)", () => {
    const all = ["whole", "whole", "whole", "whole"] as const, a = ARM_ANGLES[0], at = (r: number, arms: any = all) => StationModel.covers(Math.cos(a) * r, Math.sin(a) * r, arms);
    expect(StationModel.covers(159, 0, all)).toBe(true); expect(StationModel.covers(161, 0, all)).toBe(false);
    expect(at(STATION.armTip - 1)).toBe(true); expect(at(STATION.armTip + 1)).toBe(false); expect(at(200, ["gone", "whole", "whole", "whole"])).toBe(false);
  });
  it("the view shows 800,000 px2 of world on every normal screen", () => {
    for (const [w, h] of [[1280, 430], [1920, 790], [1000, 900]]) { const v = viewSize(w, h); expect(v.w * v.h).toBeCloseTo(VIEW_AREA, 3); expect(v.w / v.h).toBeCloseTo(w / h, 3); }
  });
  it("four teams, each with its own colour and emblem shape", () => {
    expect(new Set(NEBULA_TEAMS.map((t) => t.color)).size).toBe(4); expect(new Set(NEBULA_TEAMS.map((t) => t.emblem)).size).toBe(4);
  });
});

describe("files", () => {
  const list = (d: string) => (fs.readdirSync(new URL(d, pub)) as string[]).map((f) => ({ f, bytes: fs.statSync(new URL(d + f, pub)).size as number }));
  it("models and textures stay under 4.4 MB (F7), a big hull's model under 100 KB, the hulls' textures under 700 KB, the big effects under 250 KB, and every file has a credit", () => {
    const files = list("art-textures/nebula/"), credits: string = fs.readFileSync(new URL("art-textures/nebula/CREDITS.txt", pub), "utf8");
    expect(files.reduce((s, x) => s + x.bytes, 0)).toBeLessThan(4_400_000); const kb = (at: RegExp) => list("art-textures/nebula/").filter((x) => at.test(x.f)).reduce((s, x) => s + x.bytes, 0) / 1000;
    for (const id of Object.keys(HULLS)) { const n = kb(new RegExp(`^${id}\\.glb$`)); expect(n, id).toBeGreaterThan(1); expect(n, id).toBeLessThan(100); } expect(kb(/^fleet_/)).toBeLessThan(700); expect(kb(/^fx_big\.webp$/)).toBeLessThan(250);
    for (const { f } of list("art-textures/nebula/")) if (f !== "CREDITS.txt") expect(credits, f).toContain(f.endsWith(".glb") ? f.replace(".glb", ".py") : /^(scout|loadout|fleet|station_deck|station_parts|dock)_/.test(f) ? f.replace(/_[andem]\.webp$/, "") : f);
  });
  it("every model's address carries the art version, so a page never mixes its models with another release's", () => {
    const dir = fs.readdirSync(new URL("../src/art/", pub)) as string[], games = fs.readdirSync(new URL("../src/games/", pub)) as string[];
    const code = [...dir.map((f) => `art/${f}`), ...games.map((f) => `games/${f}`)].filter((f) => /\/nebula\w*\.ts$/.test(f)).map((f) => fs.readFileSync(new URL(`../src/${f}`, pub), "utf8") as string).join("\n");
    const all = code.match(/["'`][^"'`\s]*\.glb["'`]/g) ?? [], safe = code.match(/artUrl\(["'`]\/art-textures\/nebula\/\w+\.glb["'`]\)/g) ?? [];
    expect(all.length).toBe(safe.length); expect(code).not.toContain("/models/nebula");
    const named = safe.map((u) => u.match(/(\w+\.glb)/)![1]).sort(); expect(named).toEqual(list("art-textures/nebula/").map((x) => x.f).filter((f) => f.endsWith(".glb")).sort());
  });
});
