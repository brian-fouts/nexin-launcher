// Skimmer Skirmish power-ups: the art review page (run.mjs bundles it, renders each sheet and saves it to .out/). Real
// arenas from the server's maps, the game's own camera, zoom and drawing order.
import * as A from "../../src/games/skimmerArt/atlas";
import * as P from "../../src/games/skimmerArt/powerDraw";
import { POWER_IDS, empReach, type PowerId } from "../../src/games/skimmerArt/power";
import { TileGrid, gameZoom, viewRect } from "../../src/games/skimmerLogic";
import { hpFromHullLevel } from "../../src/games/skimmerArt/atlas";
import { drawGalaxy } from "../../src/games/skimmerSpace";
import maps from "./.out/tmp/maps.json";

type G = CanvasRenderingContext2D;
const M = maps as unknown as Record<string, { grid: string[]; tile: number; w: number; h: number; stands: number[][]; capture_r: number; pw: { spots: number[][] } }>;
const ALL = [0, 1, 2, 3], DPR = 2, HUD = 72;
const ships = A.buildShipAtlas(ALL), fx = A.buildFxAtlas(ALL), plat = A.buildPlatformArt(), b0 = performance.now(), pw = P.buildPowerArt(ALL);
const buildMs = performance.now() - b0;
const canvas = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
const grids = Object.fromEntries(Object.entries(M).map(([k, m]) => [k, new TileGrid(m.grid, m.tile)]));
const hit = { t: 1, nx: 0, ny: 0 } as never;
const sight = (m: string) => (a: number, b: number, c: number, d: number) => (grids[m].trace(a, b, c, d, hit, false) ? (hit as { t: number }).t : 1);
let galaxy: ReturnType<typeof A.buildGalaxyLayers> | null = null;

interface Item { up?: [PowerId, number, number][]; ships?: Partial<A.ShipPose>[]; gas?: number[][]; well?: number[][]; mine?: number; at?: number; over?: (g: G, cam: A.Cam, t: number) => void }
/** One game frame: `cx, cy` the camera, `w x h` CSS px of the whole window (the HUD bar under the play view left out). */
function frame(map: string, cx: number, cy: number, w: number, h: number, it: Item, dpr = DPR, zoomBy = 1): HTMLCanvasElement {
  h -= HUD;
  const m = M[map], z = gameZoom(w, h) * zoomBy, v = viewRect(cx, cy, w, h, z), k = z * dpr, cv = canvas(w * dpr, h * dpr), g = cv.getContext("2d")!;
  galaxy ??= A.buildGalaxyLayers(g);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawGalaxy(g, galaxy, cx, cy, z, w, h);
  g.setTransform(k, 0, 0, k, -v.x * k, -v.y * k);
  const am = { grid: m.grid, tile: m.tile, stands: m.stands, neutral: null, capture_r: m.capture_r, pads: m.pw.spots };
  A.bakeArena(g, { x: v.x, y: v.y, w: w / z, h: h / z }, am, plat);
  const cam = { k, ox: -v.x * k, oy: -v.y * k }, t = it.at ?? 3;
  g.setTransform(k, 0, 0, k, cam.ox, cam.oy);
  A.drawArenaLive(g, plat, A.indexArena(am), m.tile, t, v.x, v.y, v.x + w / z, v.y + h / z, cam, []);
  zones(g, map, it, t, cam);
  for (const [id, x, y] of it.up ?? []) P.drawPowerUp(g, pw, fx, id, x, y, t, cam);
  for (const s of it.ships ?? []) A.drawShip(g, ships, { ...A.newPose(), t, ...s }, cam, fx, plat, pw.atlas);
  it.over?.(g, cam, t);
  return cv;
}
/** gas rows [x, y, team, age s], well rows [x, y, team, age s from the landing]. Fed at 30 views a second as the game does. */
function zones(g: G, map: string, it: Item, t: number, cam: A.Cam) {
  pw.zones.clear();
  const mine = (s: number) => s === (it.mine ?? -1);
  const from = Math.min(0, ...[...(it.gas ?? []), ...(it.well ?? [])].map((r) => -r[3]));
  for (let u = from; u <= 1e-6; u += 1 / 30) {
    const now = t + u;
    pw.zones.clouds((it.gas ?? []).map((r, i) => [i + 1, r[0], r[1], r[2], Math.round(150 - (r[3] + u) * 30)]).filter((r) => r[4] > 0 && r[4] <= 150), mine, sight(map), now);
    pw.zones.wells((it.well ?? []).map((r, i) => { const a = Math.round((r[3] + u) * 30); return [i + 1, r[0], r[1], r[2], Math.max(0, 8 - a), Math.min(90, 98 - a)]; }).filter((r) => r[5] > 0 && r[4] <= 8), mine, now);
  }
  pw.zones.drawClouds(g, t, cam);
  pw.zones.drawWells(g, t, cam);
}
const crop = (c: HTMLCanvasElement, w: number, h: number, sc = 1) => { const o = canvas(w * sc, h * sc), g = o.getContext("2d")!; g.imageSmoothingEnabled = sc !== 1; g.drawImage(c, (c.width - w) / 2, (c.height - h) / 2, w, h, 0, 0, w * sc, h * sc); return o; };
function sheet(cols: number, cells: [string, HTMLCanvasElement][]) {
  const cw = Math.max(...cells.map((c) => c[1].width)) + 8, ch = Math.max(...cells.map((c) => c[1].height)) + 30, o = canvas(cw * cols, ch * Math.ceil(cells.length / cols)), g = o.getContext("2d")!;
  g.fillStyle = "#15171b"; g.fillRect(0, 0, o.width, o.height); g.font = "16px system-ui"; g.fillStyle = "#e8e8e8";
  cells.forEach(([l, c], i) => { const x = i % cols * cw, y = Math.floor(i / cols) * ch; g.drawImage(c, x + 4, y + 26); g.fillText(l, x + 6, y + 19); });
  return o;
}
const grey = (c: HTMLCanvasElement) => { const o = canvas(c.width, c.height), g = o.getContext("2d")!; g.filter = "grayscale(1)"; g.drawImage(c, 0, 0); return o; };
const S = "Spoke Station", O = "Orbital Yards", R = "Relay Station";
const lvl = (n: number) => hpFromHullLevel(n);
const near = (map: string, x: number, y: number, it: Item, w = 300, h = 300, sc = 1, W = 1280, H = 720) => crop(frame(map, x, y, W, H, it), w, h, sc);

const [OX, OY] = M[O].pw.spots[0];
const pickups = (z: number) => sheet(6, [...POWER_IDS.map((id): [string, HTMLCanvasElement] => [id, crop(frame(O, OX, OY, 1280, 720, { up: [[id, OX, OY]] }, DPR, z), 330, 330)])]);
const shipRow = (team: number, dark = false) => {
  const s = (o: Partial<A.ShipPose>) => near(O, 900, 560, { ships: [{ x: 900, y: 560, team, move: 0, ...o }] }, 150, 150, 2);
  void dark;
  return [["plain", s({})], ["armor", s({ armor: true })], ["shield", s({ shield: 2 })], ["armor + shield", s({ armor: true, shield: 2 })], ["disabled", s({ disabled: true })],
    ["disabled, still, critical", s({ disabled: true, hp: lvl(0), move: NaN })], ["critical", s({ hp: lvl(0) })], ["armor + flag", s({ armor: true, carry: team ? 0 : 1 })]] as [string, HTMLCanvasElement][];
};
/** The ship looks as an ordinary 1280 x 720 screen shows them: hulls of 42 device px. */
const ships1x = () => sheet(8, ALL.flatMap((team) => ([["plain", {}], ["armor", { armor: true }], ["shield", { shield: 2 }], ["armor+shield", { armor: true, shield: 2 }], ["disabled", { disabled: true }], ["dis.+critical", { disabled: true, hp: lvl(0) }], ["critical", { hp: lvl(0) }], ["pen", { pen: true }]] as [string, Partial<A.ShipPose>][])
  .map(([l, o]): [string, HTMLCanvasElement] => [l, crop(frame(O, 900, 560, 1280, 720, { ships: [{ x: 900, y: 560, team, move: 0, ...o }] }, 1), 110, 80)])));
const crowd = (x: number, y: number): Partial<A.ShipPose>[] => ALL.map((t) => ({ x: x + [-46, 42, -30, 34][t], y: y + [-28, -34, 40, 30][t], team: t, move: t }));
const strip = (n: number, f: (i: number) => [string, HTMLCanvasElement], cols = n) => sheet(cols, Array.from({ length: n }, (_, i) => f(i)));

const SHEETS: Record<string, () => HTMLCanvasElement> = {
  "pickups-close": () => pickups(3),
  "pickups-game": () => pickups(1),
  "pickups-grey": () => grey(pickups(1)),
  "pads-empty": () => sheet(3, [["Orbital", near(O, OX, OY, {}, 330, 330, 2)], ["Relay", near(R, M[R].pw.spots[0][0], M[R].pw.spots[0][1], {}, 330, 330, 2)], ["Spoke, on the hub's post", near(S, 752, 752, { up: [["gravity", 752, 752]] }, 330, 330, 2)]]),
  "ships": () => sheet(8, ALL.flatMap(shipRow)),
  "ships-grey": () => grey(sheet(8, ALL.flatMap(shipRow))),
  "game-1280-enemy": () => frame(O, 1024, 400, 1280, 720, { up: [["armor", OX, OY]], ships: [{ x: 1024, y: 420, team: 0, move: 0, armor: true }, { x: 1130, y: 380, team: 1, move: 2 }, { x: 900, y: 300, team: 1, move: 1, disabled: true }], gas: [[1150, 400, 1, 1]], well: [[860, 470, 1, 1.4]], mine: 0 }),
  "game-1280-own": () => frame(O, 1024, 400, 1280, 720, { up: [["speed", OX, OY]], ships: [{ x: 1024, y: 420, team: 0, move: 0 }, { x: 1130, y: 380, team: 1, move: 2 }], gas: [[1150, 400, 0, 1]], well: [[860, 470, 0, 1.4]], mine: 0 }),
  "game-1920-spoke": () => frame(S, 752, 752, 1920, 1080, { up: [["gas", 752, 752]], ships: crowd(752, 700).map((p) => ({ ...p, y: p.y! + 20 })), gas: [[840, 640, 2, 1], [600, 850, 3, 1]], well: [[640, 640, 1, 1.2]], mine: 0 }, 1),
  "gas-teams": () => sheet(4, [...ALL.map((t): [string, HTMLCanvasElement] => ["enemy " + "RGBY"[t], near(O, 900, 560, { gas: [[900, 560, t, 1]], ships: crowd(900, 560), mine: -1 }, 640, 640)]), ...ALL.map((t): [string, HTMLCanvasElement] => ["own " + "RGBY"[t], near(O, 900, 560, { gas: [[900, 560, t, 1]], ships: crowd(900, 560), mine: t }, 640, 640)])]),
  "well-teams": () => sheet(4, [...ALL.map((t): [string, HTMLCanvasElement] => ["enemy " + "RGBY"[t], near(O, 900, 560, { well: [[900, 560, t, 1.3]], ships: crowd(900, 560) }, 1160, 1160)]), ...ALL.map((t): [string, HTMLCanvasElement] => ["own " + "RGBY"[t], near(O, 900, 560, { well: [[900, 560, t, 1.3]], ships: crowd(900, 560), mine: t }, 1160, 1160)])]),
  "zones-grey": () => grey(sheet(2, (["gas", "well"] as const).flatMap((z) => [-1, 1].map((mine): [string, HTMLCanvasElement] => [`${mine < 0 ? "enemy" : "own"} ${z}`, near(O, 900, 560, { [z]: [[900, 560, 1, 1.3]], ships: crowd(900, 560), mine }, 1160, 1160)])))),
  "ships-1x": () => ships1x(),
  "ships-1x-grey": () => grey(ships1x()),
  "gas-walls": () => sheet(3, ([[O, 700, 400], [O, 1024, 560], [R, 900, 500], [R, 1024, 700], [S, 700, 640], [O, 612, 420]] as [string, number, number][]).map(([m, x, y]) => [`${m} ${x},${y}`, near(m, x, y, { gas: [[x, y, 1, 1]] }, 640, 640)])),
  "strip-hover": () => strip(6, (i) => [`${(i * 0.4).toFixed(1)} s`, near(O, OX, OY, { up: [["emp", OX, OY]], at: i * 0.4 }, 180, 180, 1.5)]),
  "strip-throws": () => strip(6, (i) => { const u = i / 5; return [`u ${u.toFixed(1)}: grenade, gas, gravity, EMP, missile`, near(O, 900, 560, { over: (g, c, t) => { const x = 820 + 160 * u; A.drawGrenade(g, fx, 820, 495, 980, 495, u, t + u, c); P.drawCanister(g, pw, fx, 0, 0, 820, 535, 980, 535, u, t + u * 1.3, c); P.drawCanister(g, pw, fx, 1, 3, 820, 573, 980, 573, u, t + u * 1.3, c); P.drawEmpShot(g, pw, fx, 1, x, 605, 0, t + u, c); for (let k = 9; k > 1; k--) if (x - k * 10 > 815) A.drawPuff(g, fx, x - k * 10, 633, k * 0.025, A.PUFF.life, k, c); A.drawMissile(g, fx, 1, x, 633, 0, t + u, c); } }, 660, 620)]; }, 3),
  "strip-emp": () => { const [x, y] = [700, 430]; const r = empReach(x, y, sight(O)); return strip(8, (i) => { const u = [0, 0.03, 0.06, 0.1, 0.13, 0.2, 0.28, 0.34][i]; return [`${u} s`, near(O, x, y, { ships: [{ x: x + 30, y: y + 12, team: 1, disabled: true, move: NaN }], over: (g, c) => P.drawEmpBurst(g, pw, fx, 0, x, y, u, r, c) }, 520, 520)]; }, 4); },
  "strip-gas": () => strip(8, (i) => { const u = [0, 0.05, 0.1, 0.2, 2.5, 4.9, 5.04, 5.12][i]; return [`${u} s`, near(O, 900, 560, { gas: [[900, 560, 1, u]] }, 620, 620)]; }, 4),
  "strip-well": () => strip(8, (i) => { const u = [0, 0.2, 0.3, 0.6, 1.2, 3.2, 3.3, 3.38][i]; return [`${u} s`, near(O, 900, 560, { well: [[900, 560, 1, u]] }, 1160, 1160, 0.6)]; }, 4),
  "strip-plates": () => strip(6, (i) => [`${(i * 0.05).toFixed(2)} s`, near(O, 900, 560, { ships: [{ x: 900, y: 560, team: 0, armorOff: i * 0.05, move: NaN }] }, 180, 180, 1.5)]),
  "icons": () => sheet(6, (["emp", "gas", "gravity"] as const).flatMap((k): [string, HTMLCanvasElement][] => { const c = P.powerIconCanvas(pw, k), s = canvas(130, 130), g = s.getContext("2d")!; g.fillStyle = "#22252b"; g.fillRect(0, 0, 130, 130); g.drawImage(c, 1, 1, 128, 128); const q = canvas(130, 130), h = q.getContext("2d")!; h.fillStyle = "#22252b"; h.fillRect(0, 0, 130, 130); h.drawImage(c, 39, 39, 52, 52); return [[k + " 2x", s], [k + " in tile", q]]; })),
  "atlas": () => { const o = canvas(pw.atlas.canvas.width, pw.atlas.canvas.height), g = o.getContext("2d")!; g.fillStyle = "#3a4048"; g.fillRect(0, 0, o.width, o.height); g.drawImage(pw.atlas.canvas, 0, 0); return o; },
};
/** The worst frame of the brief (4 clouds, 2 wells, 2 pick-ups, 4 shots, a burst, 12 ships): ms a frame and drawImage calls of the power-up layers. */
function perf() {
  const cv = canvas(2560, 1296), g = cv.getContext("2d", { willReadFrequently: false })!, cam = { k: 3.4, ox: -600 * 3.4, oy: -300 * 3.4 };
  let n = 0;
  const di = g.drawImage.bind(g) as (...a: unknown[]) => void;
  (g as unknown as { drawImage: unknown }).drawImage = (...a: unknown[]) => { n++; di(...a); };
  const s = sight(O), gas = [[1, 900, 560, 0, 100], [2, 760, 430, 1, 90], [3, 1100, 480, 0, 80], [4, 1000, 640, 1, 70]], well = [[1, 860, 470, 1, 0, 60], [2, 1080, 600, 0, 0, 50]], mine = (t: number) => t === 0;
  const bakes: number[] = [];
  for (let i = 0; i < 400; i++) { pw.zones.clear(); const a = performance.now(); pw.zones.clouds([gas[i % 4]], mine, s, 10); bakes.push(performance.now() - a); }
  pw.zones.clear();
  const reach = empReach(760, 430, s), ms: number[] = [];
  for (let f = 0; f < 120; f++) {
    const t = 10 + f / 60, a = performance.now(); n = 0;
    pw.zones.clouds(gas.map((r) => [...r.slice(0, 4), r[4] - f / 2]), mine, s, t); pw.zones.wells(well.map((r) => [...r.slice(0, 5), r[5] - f / 2]), mine, t);
    pw.zones.drawClouds(g, t, cam); pw.zones.drawWells(g, t, cam);
    P.drawPowerUp(g, pw, fx, "emp", 1024, 336, t, cam); P.drawPowerUp(g, pw, fx, "gas", 1024, 560, t, cam);
    P.drawEmpShot(g, pw, fx, 0, 800, 500, 1, t, cam); P.drawEmpShot(g, pw, fx, 1, 820, 500, 1, t, cam);
    P.drawCanister(g, pw, fx, 0, 0, 800, 400, 900, 500, 0.5, t, cam); P.drawCanister(g, pw, fx, 1, 1, 800, 400, 900, 500, 0.5, t, cam);
    P.drawEmpBurst(g, pw, fx, 0, 760, 430, 0.04, reach, cam);
    ms.push(performance.now() - a);
  }
  ms.sort((a, b) => a - b); bakes.sort((a, b) => a - b);
  const mean = ms.reduce((a, b) => a + b, 0) / ms.length;
  const af = Object.entries(pw.atlas.frames), px = af.filter(([k]) => !/^(off\.|armor|plate)/.test(k)).reduce((a, [, f]) => a + f.w * f.h, 0);
  return { drawImage: n, meanMs: mean, p95Ms: ms[114], bakeMedianMs: bakes[200], bakeP95Ms: bakes[380], bakeP99Ms: bakes[396], bakeMaxMs: bakes[399], atlas: [pw.atlas.canvas.width, pw.atlas.canvas.height], fxMpx: px / 1e6, shipMpx: (af.reduce((a, [, f]) => a + f.w * f.h, 0) - px) / 1e6, buildMs };
}
Object.assign(window, { __names: Object.keys(SHEETS), __sheet: (n: string) => SHEETS[n]().toDataURL("image/png"), __perf: perf });
