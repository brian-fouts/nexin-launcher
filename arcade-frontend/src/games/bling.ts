// Bling My Grunt (owner's spec, 2026-12-07; arcade-backend bling.py): walled base plots far apart on open ground, one
// layout per player count (owner 2026-12-11: "garages need to be much further apart. only 1 should be on the map at the
// same time"; plan step 5), fog of war, eight upgrade tracks of 20 levels shown on every grunt you own, barricades and towers.
// Grunts are the Menagerie's Warrok, dressed by your levels (blingGrunts.ts).
import { Hud } from "./hud";
import { Shop } from "./shop";
import { ScoreBoard } from "./scoreboard";
import { SHOPS, type ShopItem } from "./shopLogic";
import { follow } from "./escapeCamera";
import { buildFoot, followPoint, onGarage, SEL_HINT, selectedPaths } from "./blingInput";
import { drawQueue } from "./queuePath";
import { play } from "../audio";
import { color, COLORS, Snapshots, toWorld, type Fit } from "../util";
import { bar, drawFx, label, sizeCanvas, type Fx, type GameCtx, type GameClient } from "./types";
import type { BlingGrunts } from "./blingGrunts";
import type { CastleBuildings } from "./castleBuildings";
import { imageUnits } from "./castleBuildingsLogic";
import { dirtFill, drawRock, groundReady } from "./chonkArt";
import { buildMask, DRESS_MIN_LOD, forkAprons, stampsIn, type DressMask } from "./blingDressing";
import { bandImage, blingGroundReady, dressingAtlas, grassFillBling, paintMacro, paintStamps } from "./blingGround";
import { clampZoom, fellText, MINIMAP_PX, overviewPx, pickLod, polyArea, roadPolys, roadStride, traceRoads, type RoadPoly, TILE_PX, TileCache, tileRect, tilesIn, touches, viewBox, clampCam } from "./blingMap";

// the eight upgrade tracks live in the shop popover (plan 2026-12-08 step 2): U or a click on your Garage opens it,
// a left or right click buys, 1-8 still buy straight away
const SHOP = SHOPS["bling-my-grunt"];
const TRACKS = SHOP.items.map((i) => i.key);
const SHOP_KEY = SHOP.key;
const BUILD_KEYS: Record<string, string> = { t: "tower", b: "barricade" };
const RALLY_KEY = "y"; // owner: "spawned units automatically rally to a point": Y (or the button), then click
const PAN = 1100;
const MINIMAP_VIEW = "#e4dac4"; // the minimap's view rectangle: bone (art brief step 6), never pure white

export default function bling(c: GameCtx): GameClient {
  const snaps = new Snapshots<any>(130);
  let f: Fit | null = null;
  let box = { s: 1, x: 0, y: 0, w: 0, h: 0 }; // the screen rect the world is drawn in (viewBox)
  let stat: any = null;
  const foot = (kind: string, rot = false) => buildFoot(stat?.buildings?.[kind], kind, rot);
  const fx: Fx[] = [];
  let destroyed = false;
  // the camera: starts on your base; Manual: arrows pan, wheel zooms, Space goes home, the minimap jumps; Follow (C or
  // the HUD toggle): eases after the selected grunts (all yours when none is picked). WASD no longer pans: S is Stop
  const cam = { x: 0, y: 0, zoom: 1, set: false };
  const keys = new Set<string>();
  let placing: string | null = null, rot = false;
  const mouse = { x: -1, y: -1 };
  // owner: "i need to be able to select some units and move them without moving others": drag a box (or click a grunt)
  // to select, right-click sends just those; F selects all, G puts them back on the rally point, Esc deselects.
  // Plan 2026-12-08 step 3: shift+right-click queues a waypoint, a plain right-click replaces the queue
  const selected = new Set<number>();
  let drag: { x: number; y: number } | null = null;
  let card: { x: number; y: number; per: number; ids: number[] } | null = null; // the selection card on screen
  let lastT = 0;
  const followAt = { x: 0, y: 0, n: 0 };
  let grunts: BlingGrunts | null = null;
  import("./blingGrunts").then(({ BlingGrunts }) => { if (!destroyed) grunts = new BlingGrunts(); }).catch(() => { /* markers stay */ });
  let houses: CastleBuildings | null = null;
  import("./castleBuildings").then(({ CastleBuildings }) => { if (!destroyed) houses = new CastleBuildings(COLORS, ["fortress", "fort", "barricade"]); }).catch(() => { /* */ });

  // upgrades, buildings and the rally point as tiles on the command bar along the bottom (owner: "no game menu should
  // require scrolling ... pimp my peon also has a scrolling menu ... the bottom of the hud has a place for upgrade and
  // status")
  const hud = new Hud(c, { game: "bling-my-grunt", camera: "manual", onStop: () => stop() });
  const cmd = c.role === "player" ? hud.bar : null;
  // hold Tab or click Scores: every player's stats, the game-over table's columns (plan 2026-12-11 step 3)
  const board = new ScoreBoard(c.hud, hud.top, c.meId);
  const shop = c.role === "player" ? new Shop(c.hud, SHOP, "bling-my-grunt", (slot) => c.send({ act: "buy", slot })) : null;
  const manual = () => hud.setCamera("manual"); // panning by hand leaves Follow
  const stop = () => { // owner: "the S key should clear the command queue and make the selected units stop moving"
    const g = snaps.latest();
    const ids = [...selected].filter((id) => g?.units.some((u: any) => u[0] === id));
    if (ids.length) c.send({ act: "stop", ids });
  };
  let built = false;
  let fellLine = "", attackedAt = -Infinity;
  const pings: { x: number; y: number; c: number; t0: number }[] = [];

  function buildPanel() {
    if (!stat || built || !cmd) return;
    built = true;
    hud.setTiles([
      { key: "shop", hot: SHOP_KEY.toUpperCase(), label: "Upgrades", icon: "⚒", desc: "your grunts' eight upgrades (or click your Garage); click an item to buy",
        onClick: () => shop?.toggle() },
      ...Object.entries(BUILD_KEYS).map(([key, kind]) => ({ key: kind, hot: key.toUpperCase(), label: stat.buildings[kind].label,
        icon: kind === "tower" ? "🗼" : "🧱", desc: kind === "tower" ? "shoots enemy grunts in your base" : "keeps grunts out (R turns it)",
        onClick: () => { placing = placing === kind ? null : kind; } })),
      { key: "rally", hot: RALLY_KEY.toUpperCase(), label: "Rally point", icon: "🚩", desc: "new grunts walk here (click the map)",
        onClick: () => { placing = placing === "rally" ? null : "rally"; } },
    ]);
  }
  function refresh(g: any) {
    if (!stat || !g.me || !cmd) return;
    hud.resources([{ key: "coins", icon: "💰", value: g.me.gold, rate: `+${g.me.income}/s` }, { key: "grunts", icon: "👥", value: `${g.me.have}/${g.me.count}`, title: "grunts alive / grunts you field" }]);
    const sel = (g.units ?? []).filter((u: any) => selected.has(u[0]));
    hud.select(sel.length ? { title: `${sel.length} grunt${sel.length > 1 ? "s" : ""} selected`, rows: [
      ["Health", `${Math.round(100 * sel.reduce((t: number, u: any) => t + u[4], 0) / sel.length)}%`],
      ["Fighting", String(sel.filter((u: any) => u[5]).length)], ["Own orders", String(sel.filter((u: any) => u[6]).length)]],
      hint: SEL_HINT }
      : { title: "Your Garage", rows: [["Grunts", `${g.me.have}/${g.me.count}`], ["Income", `+${g.me.income}/s`]], hint: "drag or click to select grunts (F: all)" });
    hud.afford(g.me.gold, [...TRACKS.map((k) => ({ label: stat.tracks[k].label, cost: g.me.costs[k], how: `press ${SHOP_KEY.toUpperCase()} (or click your Garage) and click it` })),
      ...Object.entries(BUILD_KEYS).map(([key, kind]) => ({ label: stat.buildings[kind].label, cost: stat.buildings[kind].cost, how: `press ${key.toUpperCase()}, then click inside your base` }))]);
    shop?.update(shopItems(g), g.me.gold, g.me.out);
    cmd.update("shop", { cost: "", disabled: g.me.out, on: !!shop?.isOpen });
    for (const kind of Object.values(BUILD_KEYS)) {
      const b = stat.buildings[kind];
      cmd.update(kind, { cost: `${b.cost}g`, disabled: g.me.gold < b.cost || g.me.out, on: placing === kind });
      const img = houses?.ready ? houses.get(kind === "tower" ? "fort" : "barricade", (g.bases?.find((bs: any) => bs.id === c.meId)?.c ?? 0)) : null;
      if (img) cmd.picture(kind, img);
    }
    cmd.update("rally", { cost: "", disabled: g.me.out, on: placing === "rally" });
  }

  const shopItems = (g: any): ShopItem[] => SHOP.items.map(({ key, hot }) => {
    const t = stat.tracks[key], lv = g.me.lv[key];
    return { key, hot, label: t.label, level: lv, max: stat.max, cost: g.me.costs[key], does: t.does, now: t.levels?.[lv], next: t.levels?.[lv + 1] };
  });
  const toggleShop = () => { shop?.toggle(); const g = snaps.latest(); if (g) refresh(g); };

  const plotRect = (seat: number): number[] => stat.plots[seat];
  const minimap = (w: number, h: number) => { const s = 170; return { x: w - s - 12, y: h - s - 12, s }; };

  const kd = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) { keys.add(k); e.preventDefault(); manual(); return; }
    if (c.role !== "player") return;
    const n = parseInt(e.key, 10);
    if (n >= 1 && n <= TRACKS.length) c.send({ act: "buy", slot: TRACKS[n - 1] });
    else if (BUILD_KEYS[k]) placing = placing === BUILD_KEYS[k] ? null : BUILD_KEYS[k];
    else if (k === SHOP_KEY) toggleShop();
    else if (k === RALLY_KEY) placing = placing === "rally" ? null : "rally";
    else if (k === "r") rot = !rot;
    else if (k === "escape") { if (shop?.isOpen) { toggleShop(); return; } placing = null; selected.clear(); }
    else if (k === "f") { const g = snaps.latest(); selected.clear(); for (const u of g?.units ?? []) if (u[1] === g.me?.id) selected.add(u[0]); }
    else if (k === "g" && selected.size) { c.send({ act: "release", ids: [...selected] }); }
    else if (k === " ") { const g = snaps.latest(); const me = g?.bases.find((b: any) => b.id === g.me?.id); if (me) { manual(); cam.x = me.x; cam.y = me.y; } e.preventDefault(); }
  };
  const ku = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
  const mm = (e: PointerEvent) => { const r = c.canvas.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; };
  const md = (e: PointerEvent) => {
    mm(e);
    const g = snaps.latest();
    if (!f || !g || !stat) return;
    if (e.button === 2) { if (placing) placing = null; else order(e); return; }
    const [w, h] = [c.canvas.clientWidth, c.canvas.clientHeight], mmap = minimap(w, h);
    if (card && e.button === 0) {
      const i = Math.floor((mouse.x - card.x) / card.per) + 16 * Math.floor((mouse.y - card.y) / card.per);
      if (mouse.x >= card.x && mouse.y >= card.y && mouse.x < card.x + 16 * card.per && i >= 0 && i < card.ids.length) {
        const id = card.ids[i]; selected.clear(); selected.add(id); return;
      }
    }
    if (mouse.x >= mmap.x && mouse.y >= mmap.y) { manual(); cam.x = (mouse.x - mmap.x) / mmap.s * stat.size; cam.y = (mouse.y - mmap.y) / mmap.s * stat.size; return; }
    if (c.role !== "player") return;
    if (mouse.x < box.x || mouse.x > box.x + box.w || mouse.y < box.y || mouse.y > box.y + box.h) return; // the bands
    const p = toWorld(f, mouse.x, mouse.y);
    if (placing === "rally") { c.send({ act: "rally", x: Math.round(p.x), y: Math.round(p.y) }); placing = null; fx.push({ kind: "ring", x: p.x, y: p.y, r: 34, t0: performance.now(), life: 600, color: "#ffd166" }); return; }
    const mine = g.bases.find((b: any) => b.id === g.me?.id);
    const onGrunt = (g.units ?? []).some((u: any) => u[1] === g.me?.id && Math.hypot(u[2] - p.x, u[3] - p.y) < 22);
    if (!placing && !onGrunt && mine && !mine.out && onGarage(p.x, p.y, mine.x, mine.y)) { toggleShop(); return; } // your Garage is the shop
    if (placing) { c.send({ act: "build", kind: placing, x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, rot }); if (!e.shiftKey) placing = null; return; }
    drag = { x: mouse.x, y: mouse.y }; // the selection is decided on release (a click or a box)
  };
  const mu = (e: PointerEvent) => {
    if (!drag || !f || e.button !== 0) { drag = null; return; }
    const g = snaps.latest();
    const a = toWorld(f, drag.x, drag.y), b = toWorld(f, mouse.x, mouse.y);
    const box = Math.abs(mouse.x - drag.x) > 6 || Math.abs(mouse.y - drag.y) > 6;
    drag = null;
    const mine = (g?.units ?? []).filter((u: any) => u[1] === g.me?.id);
    if (!e.shiftKey) selected.clear();
    if (box) {
      const [x0, x1] = [Math.min(a.x, b.x), Math.max(a.x, b.x)], [y0, y1] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
      for (const u of mine) if (u[2] >= x0 && u[2] <= x1 && u[3] >= y0 && u[3] <= y1) selected.add(u[0]);
      return;
    }
    const hit = mine.find((u: any) => Math.hypot(u[2] - b.x, u[3] - b.y) < 22);
    if (hit) { selected.add(hit[0]); return; }
    if (!e.shiftKey) { // a click on open ground with nothing picked: the rally point (as before)
      c.send({ act: "rally", x: Math.round(b.x), y: Math.round(b.y) });
      fx.push({ kind: "ring", x: b.x, y: b.y, r: 30, t0: performance.now(), life: 500, color: "#fff" });
    }
  };
  const order = (e: PointerEvent) => { // right-click: the selected grunts go there; nothing selected: the rally point
    if (!f || c.role !== "player") return;
    if (mouse.x < box.x || mouse.x > box.x + box.w || mouse.y < box.y || mouse.y > box.y + box.h) return; // the bands
    const p = toWorld(f, mouse.x, mouse.y);
    const g = snaps.latest();
    const ids = [...selected].filter((id) => g?.units.some((u: any) => u[0] === id));
    if (ids.length) c.send({ act: "order", ids, x: Math.round(p.x), y: Math.round(p.y), queue: e.shiftKey }); // shift queues
    else c.send({ act: "rally", x: Math.round(p.x), y: Math.round(p.y) });
    fx.push({ kind: "ring", x: p.x, y: p.y, r: 30, t0: performance.now(), life: 500, color: ids.length ? "#69db7c" : "#fff" });
  };
  // zoom limits come only from the server's min_zoom (tech B8): fully out shows your whole yard and no other Garage
  const wheel = (e: WheelEvent) => { cam.zoom = clampZoom(cam.zoom * (e.deltaY > 0 ? 0.9 : 1.1), stat?.min_zoom ?? 1); e.preventDefault(); };
  const cm = (e: Event) => e.preventDefault();
  window.addEventListener("keydown", kd);
  window.addEventListener("keyup", ku);
  c.canvas.addEventListener("pointerdown", md);
  c.canvas.addEventListener("pointermove", mm);
  c.canvas.addEventListener("pointerup", mu);
  c.canvas.addEventListener("wheel", wheel, { passive: false });
  c.canvas.addEventListener("contextmenu", cm);

  // the ground (owner: "pimp my peon needs better terrain art. no dev graphics. nothing can be untextured"): textured
  // grass, worn dirt paths along the nav routes between the bases (static.roads), trampled-earth plots with ragged edges
  // and dark rims, stone walls. Plan 2026-12-11 step 5 / tech B11: baked lazily in 1024 px tiles (blingMap.ts), at most
  // one a frame, over a small overview image; patterns anchored in world space, so tiles meet without seams
  const mkCanvas = (px: number) => { const cv = document.createElement("canvas"); cv.width = cv.height = px; return cv; };
  // Step 6 (art brief docs/art/bling-my-grunt.md): Bling's own olive-sage grass with drier and lusher macro patches,
  // stone-free yard earth, fork aprons where routes split at a gate, then the dressing stamps (blingDressing.ts)
  const WALL_SHADOW: [number, number] = [7, -9];
  const YARD_SHADE = "rgb(170,166,160)"; // multiply: yard earth ~.37 -> ~.24 grey // the building bake sun: shadows fall up and to the right
  function paintGround(g: CanvasRenderingContext2D, box: [number, number, number, number], lod: number) {
    g.fillStyle = grassFillBling(g); g.fillRect(box[0], box[1], box[2] - box[0], box[3] - box[1]);
    paintMacro(g, stat.size);
    // worn paths (blingMap.roadPolys): every polygon of every route that touches this box goes into ONE path, filled
    // once with the yard's dirt, a shade darker (packed earth), then one faint rut down the middle: no stacking
    const roads = roadMesh(), stride = roadStride(lod);
    const poly = (list: RoadPoly[]) => { g.beginPath(); traceRoads(g, list, box, stride); };
    poly(roads.dirt);
    g.fillStyle = packedDirt(g); g.fill();
    poly(roads.rut);
    g.fillStyle = "rgba(38,22,8,.2)"; g.fill();
    stat.plots.forEach(([x, y, w, h]: number[], k: number) => {
      if (!touches([x, y, w, h], box, 30)) return;
      g.save(); // a ragged edge, a little past the walls, where the earth frays into the grass
      g.beginPath();
      const rag = (n: number) => 6 + 8 * Math.abs(Math.sin(n * 1.7 + k * 3));
      for (let n = 0; n <= 60; n++) g.lineTo(x + (w * n) / 60, y - rag(n));
      for (let n = 0; n <= 60; n++) g.lineTo(x + w + rag(n + 70), y + (h * n) / 60);
      for (let n = 60; n >= 0; n--) g.lineTo(x + (w * n) / 60, y + h + rag(n + 140));
      for (let n = 60; n >= 0; n--) g.lineTo(x - rag(n + 210), y + (h * n) / 60);
      g.closePath();
      g.fillStyle = yardDirt(g);
      g.fill();
      g.restore();
      g.drawImage(rimImage(), x, y, w, h); // darker toward the walls (one small image: no clip, no gradient per tile)
    });
    const d = lod >= DRESS_MIN_LOD ? dressingAtlas() : null; // the overview and minimap: no dressing
    if (d) paintStamps(g, stampsIn(dressMask(), d.a, box, lod), d.a, d.im);
    for (const [x, y, w, h] of stat.walls) if (touches([x, y, w, h], box, 12)) drawRock(g, x, y, w, h, WALL_SHADOW);
  }
  let dmask: { roads: unknown; m: DressMask } | null = null;
  function dressMask(): DressMask { // built once per static, like the road mesh
    if (dmask?.roads !== stat.roads) dmask = { roads: stat.roads, m: buildMask(stat) };
    return dmask!.m;
  }
  let mesh: { roads: unknown; dirt: RoadPoly[]; rut: RoadPoly[] } | null = null;
  function roadMesh() { // built once per static (a few ms on the biggest map), shared by every tile bake
    if (mesh?.roads !== stat.roads) {
      const m = { roads: stat.roads, dirt: [] as RoadPoly[], rut: [] as RoadPoly[] };
      for (const r of stat.roads ?? []) { const p = roadPolys(r); m.dirt.push(...p.dirt); m.rut.push(...p.rut); }
      if (m.dirt.length) m.dirt.push(...forkAprons(stat.roads, polyArea(m.dirt[0].pts))); // no grass wedge in a fork
      mesh = m;
    }
    return mesh!;
  }
  // team colours (util.COLORS, grey .36-.91 on a grunt) must stay >= 0.10 grey-level from every ground (brief check d):
  // the ground moves, never the team colour, so Bling's earth is the stone-free dirt tile darkened to ~.24 grey
  let yard: HTMLCanvasElement | null = null;
  function yardDirt(g: CanvasRenderingContext2D): CanvasPattern | string {
    if (!yard && groundReady()) {
      yard = mkCanvas(256);
      const yg = yard.getContext("2d")!;
      yg.fillStyle = dirtFill(yg, false); yg.fillRect(0, 0, 256, 256);
      yg.globalCompositeOperation = "multiply"; yg.fillStyle = YARD_SHADE; yg.fillRect(0, 0, 256, 256);
    }
    return (yard && g.createPattern(yard, "repeat")) || "#5a4028";
  }
  let packed: HTMLCanvasElement | null = null;
  function packedDirt(g: CanvasRenderingContext2D): CanvasPattern | string { // the yard's 256-unit dirt tile, darker
    if (!packed && groundReady()) {
      packed = mkCanvas(256);
      const pg = packed.getContext("2d")!;
      pg.fillStyle = yardDirt(pg); pg.fillRect(0, 0, 256, 256);
      pg.fillStyle = "rgba(52,32,14,.2)"; pg.fillRect(0, 0, 256, 256);
    }
    return (packed && g.createPattern(packed, "repeat")) || "#6f4e30";
  }
  let rim: HTMLCanvasElement | null = null;
  function rimImage(): HTMLCanvasElement {
    if (rim) return rim;
    rim = mkCanvas(128);
    const g = rim.getContext("2d")!, gr = g.createRadialGradient(64, 64, 32, 64, 64, 96);
    gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(30,18,8,.35)");
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return rim;
  }
  const tiles = new TileCache<HTMLCanvasElement>(() => mkCanvas(TILE_PX), (cv, lod, tx, ty) => {
    const [x, y, side] = tileRect(lod, tx, ty), g = cv.getContext("2d")!;
    g.setTransform(lod, 0, 0, lod, -x * lod, -y * lod);
    paintGround(g, [x, y, x + side, y + side], lod);
  });
  const PERF = /[?&]perf=1/.test(location.search);
  if (PERF) (window as any).__blingTiles = tiles; // bake times for the perf record
  let overview: HTMLCanvasElement | null = null, mini: HTMLCanvasElement | null = null;
  function bakeOverview(): boolean { // the whole map, small: under the tiles while they bake, and the minimap's source
    if (overview) return true;
    if (!groundReady() || !blingGroundReady()) return false;
    const px = overviewPx(stat.size), k = px / stat.size;
    overview = mkCanvas(px);
    const g = overview.getContext("2d")!;
    g.setTransform(k, 0, 0, k, 0, 0);
    paintGround(g, [0, 0, stat.size, stat.size], k);
    // the minimap's own image (<= 256 px): the overview scaled down, walls drawn readable (no dressing noise)
    const m = MINIMAP_PX, km = m / stat.size;
    mini = mkCanvas(m);
    const mg = mini.getContext("2d")!;
    mg.drawImage(overview, 0, 0, m, m);
    mg.fillStyle = "#cfc6b4";
    for (const [x, y, w, h] of stat.walls) mg.fillRect(x * km, y * km, Math.max(1.2, w * km), Math.max(1.2, h * km));
    return false; // tiles start next frame (one bake a frame)
  }
  function drawTerrain(g2: CanvasRenderingContext2D, view: [number, number, number, number], s: number) {
    tiles.frame();
    let slot = bakeOverview();
    if (slot && dmask?.roads !== stat.roads) { // the dressing mask (~10 ms) gets a frame of its own, before any tile
      dressMask();
      const d = dressingAtlas(); // and decode the atlas now, not in the first tile's bake
      if (d) mkCanvas(1).getContext("2d")!.drawImage(d.im, 0, 0, 1, 1);
      slot = false;
    }
    if (!overview) { g2.fillStyle = "#2f5a24"; g2.fillRect(0, 0, stat.size, stat.size); return; } // while the textures load
    const lod = pickLod(view, s, stat.size);
    const got = slot ? tilesIn(view, lod, stat.size).map(([tx, ty]) => [tiles.get(lod, tx, ty), tx, ty] as const) : [];
    if (!slot || got.some(([cv]) => !cv)) { // a tile is still baking: the overview stands in, under the tiles we have
      const k = overview.width / stat.size, x0 = Math.max(0, view[0]), y0 = Math.max(0, view[1]);
      const x1 = Math.min(stat.size, view[2]), y1 = Math.min(stat.size, view[3]);
      if (x1 > x0 && y1 > y0) g2.drawImage(overview, x0 * k, y0 * k, (x1 - x0) * k, (y1 - y0) * k, x0, y0, x1 - x0, y1 - y0);
    }
    for (const [cv, tx, ty] of got) {
      if (!cv) continue;
      const [x, y, side] = tileRect(lod, tx, ty);
      g2.drawImage(cv, x, y, side, side);
    }
  }
  function newMap() { // begin() picked the layout for the final player count: new ground, camera back home
    tiles.clear(); overview = null; mini = null; fogCv = null; cam.set = false;
  }

  // fog of war: a small offscreen canvas (8 world units a pixel), dark, with soft holes erased where you can see;
  // overlapping sight just merges (owner: "you will need to implement fog of war")
  let fogCv: HTMLCanvasElement | null = null;
  /** The pillarbox / letterbox bands round a capped view: baked stone + iron images (blingGround.bandImage), the iron
   *  edge on the side that faces the play view. */
  function drawBands(g2: CanvasRenderingContext2D, w: number, h: number) {
    const put = (x: number, y: number, bw: number, bh: number, edge: "l" | "r" | "t" | "b") => {
      if (bw < 0.5 || bh < 0.5) return;
      const im = bandImage(Math.ceil(bw), Math.ceil(bh), edge);
      if (im) g2.drawImage(im, x, y); else { g2.fillStyle = "#1a1918"; g2.fillRect(x, y, bw, bh); }
    };
    if (box.x > 0) { put(0, 0, box.x, h, "r"); put(box.x + box.w, 0, w - box.x - box.w, h, "l"); }
    if (box.y > 0) { put(0, 0, w, box.y, "b"); put(0, box.y + box.h, w, h - box.y - box.h, "t"); }
  }

  function drawFog(g2: CanvasRenderingContext2D, g: any) {
    if (!g.fog || !g.me) return;
    const K = Math.max(8, Math.ceil(stat.size / 512)), n = Math.ceil(stat.size / K); // <= 512 px, redrawn each frame
    if (!fogCv) { fogCv = document.createElement("canvas"); fogCv.width = fogCv.height = n; }
    const fg = fogCv.getContext("2d")!;
    fg.globalCompositeOperation = "source-over";
    fg.clearRect(0, 0, n, n);
    fg.fillStyle = "rgba(8,10,14,.66)"; fg.fillRect(0, 0, n, n);
    fg.globalCompositeOperation = "destination-out";
    const hole = (x: number, y: number, r: number) => {
      const gr = fg.createRadialGradient(x / K, y / K, (r / K) * 0.75, x / K, y / K, r / K);
      gr.addColorStop(0, "rgba(0,0,0,1)"); gr.addColorStop(1, "rgba(0,0,0,0)");
      fg.fillStyle = gr; fg.beginPath(); fg.arc(x / K, y / K, r / K, 0, Math.PI * 2); fg.fill();
    };
    const sight = g.me.sight;
    const me = g.bases.find((b: any) => b.id === g.me.id);
    if (me) hole(me.x, me.y, sight.garage);
    for (const u of g.units) if (u[1] === g.me.id) hole(u[2], u[3], sight.grunt);
    for (const b of g.builds) if (b[2] === g.me.id) hole(b[3], b[4], sight[b[1]]);
    g2.drawImage(fogCv, 0, 0, stat.size, stat.size);
  }

  return {
    state(g, events, s, now) {
      if (s) {
        const moved = stat && (s.layout !== stat.layout || s.size !== stat.size || JSON.stringify(s.plots) !== JSON.stringify(stat.plots));
        stat = s; buildPanel(); board.setCols(s.score_cols);
        if (moved) newMap();
        cam.zoom = clampZoom(cam.zoom, s.min_zoom ?? 1);
      }
      snaps.push(g, now);
      board.update(g.bases, now);
      if (!cam.set && stat) {
        const me = g.bases.find((b: any) => b.id === g.me?.id);
        cam.x = me ? me.x : stat.size / 2; cam.y = me ? me.y : stat.size / 2; cam.set = true;
      }
      refresh(g);
      for (const e of events) {
        if (e.k === "shot") { fx.push({ kind: "line", x: e.x, y: e.y - 30, x2: e.x2, y2: e.y2, t0: now, life: 150, color: "#ffe066" }); play("zap1|zap2", { vol: 0.08, gap: 0.2 }); }
        else if (e.k === "die") { grunts?.died(e.id); play("groan1|groan2", { vol: 0.08, gap: 0.15 }); }
        else if (e.k === "swing") play("ratchet", { vol: 0.03, gap: 0.2 });
        else if (e.k === "splash") fx.push({ kind: "ring", x: e.x, y: e.y, r: e.r * 0.5, t0: now, life: 180, color: "rgba(255,146,43,.45)" });
        else if (e.k === "build") { play("wrench", { vol: 0.4 }); fx.push({ kind: "ring", x: e.x, y: e.y, r: 40, t0: now, life: 400, color: "#ffd166" }); }
        else if (e.k === "rubble") { play("thud1|thud2", { vol: 0.4 }); fx.push({ kind: "burst", x: e.x, y: e.y, t0: now, life: 600, color: "#b08968" }); }
        else if (e.k === "bling") { if (e.pid === g.me?.id) play("chips1|chips2", { vol: 0.5 }); if (e.lv === 20) c.toast(`${e.who} maxed ${stat?.tracks[e.slot]?.label ?? e.slot}!`, "#ffd166"); }
        else if (e.k === "garage_down") {
          play("boom3", { vol: 0.9 }); c.toast(`💥 ${e.who}'s Garage fell to ${e.by}`, "#ff8787");
          if (e.pid === g.me?.id) fellLine = fellText(e.by, e.army);
        } else if (e.k === "under_attack" && e.pid === g.me?.id && now - attackedAt >= 10000) {
          // your base is off-screen while you attack (one Garage per screen): a toast and a minimap ping in the attacker's colour
          attackedAt = now;
          c.toast("Your Garage is under attack!", color(e.c));
          pings.push({ x: e.x, y: e.y, c: e.c, t0: now });
        }
      }
    },
    frame(now) {
      hud.fit();
      shop?.fit(c.canvas.clientWidth, c.canvas.clientHeight, hud.bottomH);
      if (hud.tipShowing) hud.tipLift(shop?.isOpen ? shop.height + 8 : 0); // the tip goes above the open shop, not over it
      const [w, h] = sizeCanvas(c.canvas, c.g2);
      const g2 = c.g2;
      g2.fillStyle = "#101418"; g2.fillRect(0, 0, w, h);
      const pair = snaps.pair(now);
      if (!pair || !stat) return;
      const [a, b, t] = pair;
      const g = b;
      const dt = lastT ? Math.min(0.1, (now - lastT) / 1000) : 0;
      lastT = now;
      // camera
      let mx = 0, my = 0;
      if (keys.has("arrowleft")) mx -= 1;
      if (keys.has("arrowright")) mx += 1;
      if (keys.has("arrowup")) my -= 1;
      if (keys.has("arrowdown")) my += 1;
      if (hud.cameraMode === "follow") { // after the selected grunts, else all of mine, else my Garage (one pass, no arrays)
        const fp = followPoint(g.units, g.me?.id, selected, followAt);
        const home = fp.n ? null : g.bases.find((bs: any) => bs.id === g.me?.id);
        const tx = fp.n ? fp.x : home?.x ?? cam.x, ty = fp.n ? fp.y : home?.y ?? cam.y;
        cam.x = follow(cam.x, tx, dt); cam.y = follow(cam.y, ty, dt);
      }
      // the world rect: pillarboxed / letterboxed past 2.37 x view_short by view_short (canvas and HUD never resize)
      box = viewBox(w, h, cam.zoom, stat.view_short ?? 1100);
      const s = box.s;
      cam.x = clampCam(cam.x + mx * PAN * dt / cam.zoom, box.w / s, stat.size); // never pans off the map
      cam.y = clampCam(cam.y + my * PAN * dt / cam.zoom, box.h / s, stat.size);
      f = { s, ox: box.x + box.w / 2 - cam.x * s, oy: box.y + box.h / 2 - cam.y * s };
      const view: [number, number, number, number] = [(box.x - f.ox) / s, (box.y - f.oy) / s, (box.x + box.w - f.ox) / s, (box.y + box.h - f.oy) / s];
      g2.save();
      g2.beginPath(); g2.rect(box.x, box.y, box.w, box.h); g2.clip();
      g2.translate(f.ox, f.oy); g2.scale(s, s);
      drawTerrain(g2, view, s);
      if (PERF) (window as any).__view = view; // the review harness reads the view box
      // garages and buildings (Castle Kit, baked in each player's colour)
      const owners = new Map<string, any>(g.bases.map((bs: any) => [bs.id, bs]));
      const U = imageUnits();
      for (const bs of g.bases) {
        if (bs.out) { label(g2, `☠ ${bs.n}`, bs.x, bs.y, 30, "#888"); continue; }
        const img = houses?.get("fortress", bs.c);
        // its shadow is baked into the image, shaped like the keep (no 2D disc under it)
        if (img) g2.drawImage(img, bs.x - U * 0.95, bs.y - U * 1.05, U * 1.9, U * 1.9);
        else { g2.fillStyle = color(bs.c); g2.fillRect(bs.x - 56, bs.y - 56, 112, 112); }
        bar(g2, bs.x, bs.y + 62, 130, 9, bs.hp, color(bs.c));
        label(g2, `${bs.n}  ${bs.k}⚔`, bs.x, bs.y - 110, 22, color(bs.c));
      }
      for (const [, kind, owner, x, y, r, hp] of g.builds) {
        const col = color(owners.get(owner)?.c ?? 0);
        if (kind === "tower") {
          const img = houses?.get("fort", (owners.get(owner)?.c ?? 0));
          if (img) g2.drawImage(img, x - U * 0.6, y - U * 0.75, U * 1.2, U * 1.2);
          else { g2.fillStyle = col; g2.beginPath(); g2.arc(x, y, foot("tower")[0] / 2, 0, Math.PI * 2); g2.fill(); }
        } else if (houses?.get("barricade", (owners.get(owner)?.c ?? 0))) { // the battlement wall (owner: "battlement walls are good")
          const img = houses.get("barricade", (owners.get(owner)?.c ?? 0))!;
          g2.save(); g2.translate(x, y); if (r) g2.rotate(Math.PI / 2);
          g2.drawImage(img, -U * 0.55, -U * 0.62, U * 1.1, U * 1.1);
          g2.restore();
        } else { // a wooden palisade until the art loads: sharpened stakes, banded in the owner's colour
          const [bw, bh] = foot("barricade", !!r);
          const n = Math.round(Math.max(bw, bh) / 11);
          g2.fillStyle = "rgba(0,0,0,.3)"; g2.fillRect(x - bw / 2 + 4, y - bh / 2 + 6, bw, bh);
          for (let k = 0; k < n; k++) {
            const sx = r ? x : x - bw / 2 + (k + 0.5) * bw / n, sy = r ? y - bh / 2 + (k + 0.5) * bh / n : y;
            g2.fillStyle = k % 2 ? "#7a5230" : "#8b5e34"; g2.beginPath(); g2.arc(sx, sy, 6.5, 0, Math.PI * 2); g2.fill();
            g2.strokeStyle = "#3d2914"; g2.lineWidth = 1.5; g2.stroke();
          }
          g2.strokeStyle = col; g2.lineWidth = 3; g2.strokeRect(x - bw / 2, y - bh / 2, bw, bh);
        }
        if (hp < 1) bar(g2, x, y + 30, 50, 5, hp, "#51cf66");
      }
      // grunts: rings in their owner's colour, then the dressed Warroks over them
      const units = a ? blendUnits(a.units, b.units, t) : b.units;
      for (const u of units) {
        const col = color(owners.get(u[1])?.c ?? 0);
        if (grunts?.has(u[1])) { g2.strokeStyle = col; g2.lineWidth = 2.5; g2.beginPath(); g2.ellipse(u[2], u[3] + 3, 15, 9, 0, 0, Math.PI * 2); g2.stroke(); }
        else { g2.fillStyle = col; g2.beginPath(); g2.arc(u[2], u[3], 11, 0, Math.PI * 2); g2.fill(); }
      }
      const levels = new Map<string, any>(g.bases.map((bs: any) => [bs.id, bs.lv]));
      const PADW = 160, rect: [number, number, number, number] = [view[0] - PADW, view[1] - PADW, view[2] + PADW, view[3] + PADW];
      const img = grunts?.render(units.filter((u: any) => u[2] > rect[0] && u[2] < rect[2] && u[3] > rect[1] && u[3] < rect[3])
        .map((u: any) => ({ id: u[0], owner: u[1], x: u[2], y: u[3], fight: !!u[5] })), levels, rect, (rect[2] - rect[0]) * s, (rect[3] - rect[1]) * s, dt);
      if (img) g2.drawImage(img, rect[0], rect[1], rect[2] - rect[0], rect[3] - rect[1]);
      for (const u of units) if (u[4] < 1) bar(g2, u[2], u[3] - 52, 26, 4, u[4], "#51cf66");
      // owner: "there needs to be a way to see what grunts i have selected": a bright pulsing ring at their feet and a
      // marker over their heads, over the models; plus the selection card at the bottom of the screen
      const pulse = 0.75 + 0.25 * Math.sin(now / 160);
      for (const u of units) {
        if (!selected.has(u[0])) continue;
        g2.strokeStyle = `rgba(105,219,124,${pulse})`; g2.lineWidth = 3.5;
        g2.beginPath(); g2.ellipse(u[2], u[3] + 3, 22, 13, 0, 0, Math.PI * 2); g2.stroke();
        g2.fillStyle = "#69db7c"; g2.strokeStyle = "#0b3d17"; g2.lineWidth = 1.5;
        const hy = u[3] - 66 - 3 * Math.sin(now / 200);
        g2.beginPath(); g2.moveTo(u[2] - 7, hy - 8); g2.lineTo(u[2] + 7, hy - 8); g2.lineTo(u[2], hy); g2.closePath(); g2.fill(); g2.stroke();
      }
      drawFog(g2, g);
      // the selected grunts' queued paths on the ground (the server sends only mine)
      for (const pth of selectedPaths(g.me?.paths, units, selected)) drawQueue(g2, pth.x, pth.y, pth.q, now);
      // my rally point and the building ghost
      if (g.me && !g.me.out) {
        const [rx, ry] = g.me.rally;
        const home = g.bases.find((bs: any) => bs.id === g.me.id), col = color(home?.c ?? 0);
        if (home) { g2.strokeStyle = "rgba(255,255,255,.35)"; g2.lineWidth = 2; g2.setLineDash([8, 10]); g2.beginPath(); g2.moveTo(home.x, home.y); g2.lineTo(rx, ry); g2.stroke(); g2.setLineDash([]); }
        g2.strokeStyle = "rgba(255,255,255,.7)"; g2.lineWidth = 2; g2.beginPath(); g2.ellipse(rx, ry, 16, 9, 0, 0, Math.PI * 2); g2.stroke();
        g2.strokeStyle = "#3d2914"; g2.lineWidth = 3; g2.beginPath(); g2.moveTo(rx, ry); g2.lineTo(rx, ry - 46); g2.stroke(); // the pole
        const wave = Math.sin(now / 250) * 3;
        g2.fillStyle = col; g2.strokeStyle = "rgba(0,0,0,.5)"; g2.lineWidth = 1.5;
        g2.beginPath(); g2.moveTo(rx, ry - 46); g2.quadraticCurveTo(rx + 14, ry - 44 + wave, rx + 26, ry - 38); g2.quadraticCurveTo(rx + 14, ry - 33 + wave, rx, ry - 30); g2.closePath(); g2.fill(); g2.stroke();
        if (placing && placing !== "rally" && mouse.x >= 0) {
          const p = toWorld(f, mouse.x, mouse.y);
          const [px, py, pw, ph] = plotRect(g.me.home);
          const [bw, bh] = foot(placing, rot);
          const inside = p.x - bw / 2 >= px + 26 && p.x + bw / 2 <= px + pw - 26 && p.y - bh / 2 >= py + 26 && p.y + bh / 2 <= py + ph - 26;
          const free = !g.builds.some((bd: any) => { const [ow, oh] = foot(bd[1], !!bd[5]); return Math.abs(bd[3] - p.x) < (bw + ow) / 2 && Math.abs(bd[4] - p.y) < (bh + oh) / 2; });
          g2.fillStyle = inside && free ? "rgba(81,207,102,.45)" : "rgba(255,107,107,.45)";
          g2.fillRect(p.x - bw / 2, p.y - bh / 2, bw, bh);
        }
      }
      drawFx(g2, fx, now, s);
      g2.restore();
      if (box.w < w || box.h < h) drawBands(g2, w, h); // dark stone in a forged iron frame, <= 4 drawImage
      for (const id of [...selected]) if (!g.units.some((u: any) => u[0] === id)) selected.delete(id); // fallen
      if (drag) { // the selection box
        g2.strokeStyle = "#69db7c"; g2.lineWidth = 1.5; g2.fillStyle = "rgba(105,219,124,.12)";
        g2.fillRect(drag.x, drag.y, mouse.x - drag.x, mouse.y - drag.y); g2.strokeRect(drag.x, drag.y, mouse.x - drag.x, mouse.y - drag.y);
      }
      card = null;
      const sel = units.filter((u: any) => selected.has(u[0]));
      if (sel.length) {
        const per = 34, cols = Math.min(sel.length, 16), rows = Math.ceil(Math.min(sel.length, 32) / 16);
        const cw = cols * per + 16, ch = rows * per + 30, cx0 = (w - cw) / 2, cy0 = h - ch - 12;
        card = { x: cx0 + 8, y: cy0 + 22, per, ids: sel.slice(0, 32).map((u: any) => u[0]) };
        g2.fillStyle = "rgba(14,18,24,.88)"; g2.strokeStyle = "#69db7c"; g2.lineWidth = 1.5;
        g2.beginPath(); g2.roundRect(cx0, cy0, cw, ch, 8); g2.fill(); g2.stroke();
        label(g2, `${sel.length} grunt${sel.length > 1 ? "s" : ""} selected · right-click sends them · click one to pick it`, w / 2, cy0 + 15, 12, "#b2f2bb");
        sel.slice(0, 32).forEach((u: any, i: number) => {
          const x = card!.x + (i % 16) * per, y = card!.y + Math.floor(i / 16) * per;
          g2.fillStyle = "#1f2d22"; g2.fillRect(x + 2, y + 2, per - 4, per - 4);
          g2.strokeStyle = u[6] ? "#ffd43b" : "#69db7c"; g2.lineWidth = 1.5; g2.strokeRect(x + 2, y + 2, per - 4, per - 4); // gold: has its own orders
          g2.font = "16px system-ui"; g2.textAlign = "center"; g2.fillText(u[5] ? "⚔️" : "🪓", x + per / 2, y + per / 2 + 4);
          g2.fillStyle = "#300"; g2.fillRect(x + 4, y + per - 8, per - 8, 3);
          g2.fillStyle = u[4] > 0.5 ? "#51cf66" : u[4] > 0.25 ? "#fcc419" : "#ff6b6b"; g2.fillRect(x + 4, y + per - 8, (per - 8) * u[4], 3);
        });
        if (sel.length > 32) label(g2, `+${sel.length - 32}`, cx0 + cw - 18, cy0 + 15, 12, "#b2f2bb");
      }
      // minimap: its own <= 256 px image (ground, walls), every Garage in its owner's colour (yours ringed in white),
      // grunts, pings where your Garage is hit
      const mmap = minimap(w, h), k = mmap.s / stat.size;
      g2.fillStyle = "rgba(10,14,18,.85)"; g2.fillRect(mmap.x - 3, mmap.y - 3, mmap.s + 6, mmap.s + 6);
      if (mini) g2.drawImage(mini, mmap.x, mmap.y, mmap.s, mmap.s);
      else { g2.fillStyle = "#3d6b2a"; g2.fillRect(mmap.x, mmap.y, mmap.s, mmap.s); }
      for (const u of g.units) { g2.fillStyle = color(owners.get(u[1])?.c ?? 0); g2.fillRect(mmap.x + u[2] * k - 1, mmap.y + u[3] * k - 1, 2.5, 2.5); }
      for (const bs of g.bases) {
        const x = mmap.x + bs.x * k, y = mmap.y + bs.y * k, mine = bs.id === g.me?.id;
        if (bs.out) { g2.fillStyle = "#555"; g2.fillRect(x - 3, y - 3, 6, 6); continue; }
        const r = mine ? 7 : 5;
        g2.fillStyle = color(bs.c); g2.fillRect(x - r, y - r, 2 * r, 2 * r);
        g2.strokeStyle = mine ? "#fff" : "rgba(0,0,0,.8)"; g2.lineWidth = mine ? 2 : 1; g2.strokeRect(x - r, y - r, 2 * r, 2 * r);
      }
      for (let i = pings.length - 1; i >= 0; i--) {
        const p = pings[i], age = (now - p.t0) / 1600;
        if (age >= 1) { pings.splice(i, 1); continue; }
        g2.strokeStyle = color(p.c); g2.globalAlpha = 1 - age; g2.lineWidth = 2.5;
        g2.beginPath(); g2.arc(mmap.x + p.x * k, mmap.y + p.y * k, 6 + 22 * age, 0, Math.PI * 2); g2.stroke(); g2.globalAlpha = 1;
      }
      { // the view rectangle: bone over a dark hairline (readable over grass, dirt and the fog)
        const vx = mmap.x + view[0] * k, vy = mmap.y + view[1] * k, vw = (view[2] - view[0]) * k, vh = (view[3] - view[1]) * k;
        g2.strokeStyle = "rgba(12,12,12,.7)"; g2.lineWidth = 3; g2.strokeRect(vx, vy, vw, vh);
        g2.strokeStyle = MINIMAP_VIEW; g2.lineWidth = 1.5; g2.strokeRect(vx, vy, vw, vh);
      }
      // top line
      const mins = Math.max(0, Math.floor((g.tl - g.t) / 60)), secs = Math.max(0, Math.floor(g.tl - g.t) % 60);
      label(g2, `${mins}:${String(secs).padStart(2, "0")} · ${hud.cameraMode === "follow" ? "camera follows (C: manual)" : "arrows pan · C: follow"} · wheel zoom · Space home${placing === "rally" ? " · click where new grunts should rally" : placing ? " · placing: click (R turns, Esc cancels)" : selected.size ? ` · ${selected.size} selected: right-click sends them (shift queues) · S stop · G back to rally · Esc deselect` : " · drag/click to select grunts (F all) · click ground: rally"}`, w / 2, 24, 14);
      if (g.me?.out) label(g2, `${fellLine || "Your Garage fell"}: watching`, w / 2, h / 2, 28, "#ff8787");
    },
    destroy() {
      destroyed = true;
      houses?.dispose();
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      c.canvas.removeEventListener("pointerup", mu);
      grunts?.dispose(); board.destroy(); hud.destroy(); shop?.destroy();
    },
  };
}

/** Units (rows [id, owner, x, y, hp, fight]) moved smoothly between two snapshots. */
function blendUnits(a: any[], b: any[], t: number): any[] {
  const prev = new Map(a.map((u) => [u[0], u]));
  return b.map((u) => { const p = prev.get(u[0]); return p ? [u[0], u[1], p[2] + (u[2] - p[2]) * t, p[3] + (u[3] - p[3]) * t, u[4], u[5], u[6]] : u; });
}
