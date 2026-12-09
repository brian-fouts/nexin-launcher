// Bling My Grunt (owner's spec, 2026-12-07; arcade-backend bling.py): a 3 x 3 grid of walled base plots (the middle one
// is the Bouncer's), fog of war, eight upgrade tracks of 20 levels shown on every grunt you own, barricades and towers.
// Grunts are the Menagerie's Warrok, dressed by your levels (blingGrunts.ts); the Bouncer is a giant troll.
import { Hud } from "./hud";
import { Shop } from "./shop";
import { SHOPS, type ShopItem } from "./shopLogic";
import { follow } from "./escapeCamera";
import { followPoint, onGarage, selectedPaths } from "./blingInput";
import { drawQueue } from "./queuePath";
import { play } from "../audio";
import { color, COLORS, Snapshots, toWorld, type Fit } from "../util";
import { bar, drawFx, label, sizeCanvas, type Fx, type GameCtx, type GameClient } from "./types";
import type { BlingGrunts } from "./blingGrunts";
import type { CastleBuildings } from "./castleBuildings";
import { imageUnits } from "./castleBuildingsLogic";
import { cobbleTile } from "./castleGround";
import { dirtFill, drawRock, grassFill, groundReady } from "./chonkArt";
import type { ModelLayer } from "./modelLayer";

// the eight upgrade tracks live in the shop popover (plan 2026-12-08 step 2): U or a click on your Garage opens it,
// right-click buys, 1-8 still buy straight away
const SHOP = SHOPS["bling-my-grunt"];
const TRACKS = SHOP.items.map((i) => i.key);
const SHOP_KEY = SHOP.key;
const BUILD_KEYS: Record<string, string> = { t: "tower", b: "barricade" };
const RALLY_KEY = "y"; // owner: "spawned units automatically rally to a point": Y (or the button), then click
const PAN = 1100;

export default function bling(c: GameCtx): GameClient {
  const snaps = new Snapshots<any>(130);
  let f: Fit | null = null;
  let stat: any = null;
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
  let bouncer: ModelLayer | null = null;
  import("./modelLayer").then(({ ModelLayer }) => { if (!destroyed) bouncer = new ModelLayer({ bouncer: { model: "troll", name: "The Bouncer", gait: "walk", height: 120 } }, 4000, 2); }).catch(() => { /* */ });
  let houses: CastleBuildings | null = null;
  import("./castleBuildings").then(({ CastleBuildings }) => { if (!destroyed) houses = new CastleBuildings(COLORS.slice(0, 8), ["fortress", "fort", "barricade"]); }).catch(() => { /* */ });

  // upgrades, buildings and the rally point as tiles on the command bar along the bottom (owner: "no game menu should
  // require scrolling ... pimp my peon also has a scrolling menu ... the bottom of the hud has a place for upgrade and
  // status")
  const hud = new Hud(c, { game: "bling-my-grunt", camera: "manual", onStop: () => stop() });
  const cmd = c.role === "player" ? hud.bar : null;
  const shop = c.role === "player" ? new Shop(c.hud, SHOP, "bling-my-grunt", (slot) => c.send({ act: "buy", slot })) : null;
  const manual = () => hud.setCamera("manual"); // panning by hand leaves Follow
  const stop = () => { // owner: "the S key should clear the command queue and make the selected units stop moving"
    const g = snaps.latest();
    const ids = [...selected].filter((id) => g?.units.some((u: any) => u[0] === id));
    if (ids.length) c.send({ act: "stop", ids });
  };
  let built = false;

  function buildPanel() {
    if (!stat || built || !cmd) return;
    built = true;
    hud.setTiles([
      { key: "shop", hot: SHOP_KEY.toUpperCase(), label: "Upgrades", icon: "⚒", desc: "your grunts' eight upgrades (or click your Garage); right-click an item to buy",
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
      hint: "right-click: move · shift: queue · S: stop · G: rally" }
      : { title: "Your Garage", rows: [["Grunts", `${g.me.have}/${g.me.count}`], ["Income", `+${g.me.income}/s`]], hint: "drag or click to select grunts (F: all)" });
    hud.afford(g.me.gold, [...TRACKS.map((k) => ({ label: stat.tracks[k].label, cost: g.me.costs[k], how: `press ${SHOP_KEY.toUpperCase()} (or click your Garage) and right-click it` })),
      ...Object.entries(BUILD_KEYS).map(([key, kind]) => ({ label: stat.buildings[kind].label, cost: stat.buildings[kind].cost, how: `press ${key.toUpperCase()}, then click inside your base` }))]);
    shop?.update(shopItems(g), g.me.gold, g.me.out);
    cmd.update("shop", { cost: "", disabled: g.me.out, on: !!shop?.isOpen });
    for (const kind of Object.values(BUILD_KEYS)) {
      const b = stat.buildings[kind];
      cmd.update(kind, { cost: `${b.cost}g`, disabled: g.me.gold < b.cost || g.me.out, on: placing === kind });
      const img = houses?.ready ? houses.get(kind === "tower" ? "fort" : "barricade", (g.bases?.find((bs: any) => bs.id === c.meId)?.c ?? 0) % 8) : null;
      if (img) cmd.picture(kind, img);
    }
    cmd.update("rally", { cost: "", disabled: g.me.out, on: placing === "rally" });
  }

  const shopItems = (g: any): ShopItem[] => SHOP.items.map(({ key, hot }) => {
    const t = stat.tracks[key], lv = g.me.lv[key];
    return { key, hot, label: t.label, level: lv, max: stat.max, cost: g.me.costs[key], does: t.does, now: t.levels?.[lv], next: t.levels?.[lv + 1] };
  });
  const toggleShop = () => { shop?.toggle(); const g = snaps.latest(); if (g) refresh(g); };

  const plotRect = (i: number, j: number) => [stat.gap + i * (stat.plot + stat.gap), stat.gap + j * (stat.plot + stat.gap), stat.plot, stat.plot];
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
    const p = toWorld(f, mouse.x, mouse.y);
    const g = snaps.latest();
    const ids = [...selected].filter((id) => g?.units.some((u: any) => u[0] === id));
    if (ids.length) c.send({ act: "order", ids, x: Math.round(p.x), y: Math.round(p.y), queue: e.shiftKey }); // shift queues
    else c.send({ act: "rally", x: Math.round(p.x), y: Math.round(p.y) });
    fx.push({ kind: "ring", x: p.x, y: p.y, r: 30, t0: performance.now(), life: 500, color: ids.length ? "#69db7c" : "#fff" });
  };
  const wheel = (e: WheelEvent) => { cam.zoom = Math.min(1.8, Math.max(0.45, cam.zoom * (e.deltaY > 0 ? 0.9 : 1.1))); e.preventDefault(); };
  const cm = (e: Event) => e.preventDefault();
  window.addEventListener("keydown", kd);
  window.addEventListener("keyup", ku);
  c.canvas.addEventListener("pointerdown", md);
  c.canvas.addEventListener("pointermove", mm);
  c.canvas.addEventListener("pointerup", mu);
  c.canvas.addEventListener("wheel", wheel, { passive: false });
  c.canvas.addEventListener("contextmenu", cm);

  // the ground, baked once (owner: "pimp my peon needs better terrain art. no dev graphics. nothing can be untextured"):
  // textured grass, worn dirt paths down the corridors, trampled-earth bases with ragged edges and dark rims, the
  // Bouncer's cobbled arena, stone walls
  let ground: HTMLCanvasElement | null = null;
  const BAKE = 0.5; // pixels per world unit in the baked image
  function bakeGround(): HTMLCanvasElement | null {
    if (!groundReady()) return null;
    const S = stat.size, cv = document.createElement("canvas");
    cv.width = cv.height = Math.round(S * BAKE);
    const g = cv.getContext("2d")!;
    g.scale(BAKE, BAKE);
    g.fillStyle = grassFill(g); g.fillRect(0, 0, S, S);
    const gap = stat.gap, step = stat.plot + stat.gap;
    g.save(); // worn paths down the middle of every corridor
    g.globalAlpha = 0.55; g.fillStyle = dirtFill(g);
    for (let k = 0; k <= stat.n; k++) {
      const m = gap / 2 + k * step;
      g.beginPath();
      for (let t = 0; t <= S; t += 40) g.lineTo(m - 26 - 10 * Math.sin(t * 0.013 + k), t);
      for (let t = S; t >= 0; t -= 40) g.lineTo(m + 26 + 10 * Math.cos(t * 0.011 + k), t);
      g.fill();
      g.beginPath();
      for (let t = 0; t <= S; t += 40) g.lineTo(t, m - 26 - 10 * Math.sin(t * 0.012 + k));
      for (let t = S; t >= 0; t -= 40) g.lineTo(t, m + 26 + 10 * Math.cos(t * 0.014 + k));
      g.fill();
    }
    g.restore();
    for (let i = 0; i < stat.n; i++) for (let j = 0; j < stat.n; j++) {
      const [x, y, w, h] = plotRect(i, j);
      const mid = i === stat.middle[0] && j === stat.middle[1];
      g.save(); // a ragged edge, a little past the walls, where the earth frays into the grass
      g.beginPath();
      const rag = (k: number) => 6 + 8 * Math.abs(Math.sin(k * 1.7 + i * 3 + j * 5));
      for (let k = 0; k <= 40; k++) g.lineTo(x + (w * k) / 40, y - rag(k));
      for (let k = 0; k <= 40; k++) g.lineTo(x + w + rag(k + 50), y + (h * k) / 40);
      for (let k = 40; k >= 0; k--) g.lineTo(x + (w * k) / 40, y + h + rag(k + 100));
      for (let k = 40; k >= 0; k--) g.lineTo(x - rag(k + 150), y + (h * k) / 40);
      g.closePath();
      g.fillStyle = mid ? (g.createPattern(cobbleTile(), "repeat") ?? "#8a7a66") : dirtFill(g);
      g.fill();
      g.clip();
      const rim = g.createRadialGradient(x + w / 2, y + h / 2, w * 0.25, x + w / 2, y + h / 2, w * 0.75); // darker toward the walls
      rim.addColorStop(0, "rgba(0,0,0,0)"); rim.addColorStop(1, "rgba(30,18,8,.35)");
      g.fillStyle = rim; g.fillRect(x - 20, y - 20, w + 40, h + 40);
      g.restore();
    }
    for (const [x, y, w, h] of stat.walls) drawRock(g, x, y, w, h);
    return cv;
  }
  function drawTerrain(g2: CanvasRenderingContext2D) {
    if (!ground) ground = bakeGround();
    if (ground) { g2.drawImage(ground, 0, 0, stat.size, stat.size); return; }
    g2.fillStyle = "#2f5a24"; g2.fillRect(0, 0, stat.size, stat.size); // a moment while the textures load
  }

  // fog of war: a small offscreen canvas (8 world units a pixel), dark, with soft holes erased where you can see;
  // overlapping sight just merges (owner: "you will need to implement fog of war")
  let fogCv: HTMLCanvasElement | null = null;
  function drawFog(g2: CanvasRenderingContext2D, g: any) {
    if (!g.fog || !g.me) return;
    const K = 8, n = Math.ceil(stat.size / K);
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
      if (s) { stat = s; buildPanel(); }
      snaps.push(g, now);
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
        else if (e.k === "garage_down") { play("boom3", { vol: 0.9 }); c.toast(`💥 ${e.who}'s Garage fell to ${e.by}`, "#ff8787"); }
        else if (e.k === "smash") play("lowboom1|lowboom2", { vol: 0.25, gap: 0.5 });
        else if (e.k === "boss_down") { play("roar", { vol: 0.8 }); c.toast(`🏆 ${e.by} dropped the Bouncer!`, "#ffd43b"); }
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
      const s = Math.min(w, h) / 1100 * cam.zoom;
      cam.x = Math.min(stat.size, Math.max(0, cam.x + mx * PAN * dt / cam.zoom));
      cam.y = Math.min(stat.size, Math.max(0, cam.y + my * PAN * dt / cam.zoom));
      f = { s, ox: w / 2 - cam.x * s, oy: h / 2 - cam.y * s };
      const view: [number, number, number, number] = [-f.ox / s, -f.oy / s, (w - f.ox) / s, (h - f.oy) / s];
      g2.save();
      g2.translate(f.ox, f.oy); g2.scale(s, s);
      drawTerrain(g2);
      // garages and buildings (Castle Kit, baked in each player's colour)
      const owners = new Map<string, any>(g.bases.map((bs: any) => [bs.id, bs]));
      const U = imageUnits();
      for (const bs of g.bases) {
        if (bs.out) { label(g2, `☠ ${bs.n}`, bs.x, bs.y, 30, "#888"); continue; }
        const img = houses?.get("fortress", bs.c % 8);
        g2.fillStyle = "rgba(0,0,0,.3)"; g2.beginPath(); g2.ellipse(bs.x + 6, bs.y + 12, 70, 40, 0, 0, Math.PI * 2); g2.fill();
        if (img) g2.drawImage(img, bs.x - U * 0.95, bs.y - U * 1.05, U * 1.9, U * 1.9);
        else { g2.fillStyle = color(bs.c); g2.fillRect(bs.x - 45, bs.y - 45, 90, 90); }
        bar(g2, bs.x, bs.y + 62, 130, 9, bs.hp, color(bs.c));
        label(g2, `${bs.n}  ${bs.k}⚔`, bs.x, bs.y - 110, 22, color(bs.c));
      }
      for (const [, kind, owner, x, y, r, hp] of g.builds) {
        const col = color(owners.get(owner)?.c ?? 0);
        if (kind === "tower") {
          const img = houses?.get("fort", (owners.get(owner)?.c ?? 0) % 8);
          if (img) g2.drawImage(img, x - U * 0.6, y - U * 0.75, U * 1.2, U * 1.2);
          else { g2.fillStyle = col; g2.beginPath(); g2.arc(x, y, 22, 0, Math.PI * 2); g2.fill(); }
        } else if (houses?.get("barricade", (owners.get(owner)?.c ?? 0) % 8)) { // the battlement wall (owner: "battlement walls are good")
          const img = houses.get("barricade", (owners.get(owner)?.c ?? 0) % 8)!;
          g2.save(); g2.translate(x, y); if (r) g2.rotate(Math.PI / 2);
          g2.drawImage(img, -U * 0.55, -U * 0.62, U * 1.1, U * 1.1);
          g2.restore();
        } else { // a wooden palisade until the art loads: sharpened stakes, banded in the owner's colour
          const [bw, bh] = r ? [22, 90] : [90, 22];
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
      // the Bouncer
      const bo = g.boss;
      const bimg = bouncer?.render(bo.alive ? [{ key: "bouncer", kind: "bouncer", x: bo.x, y: bo.y, heading: Math.PI / 2 + Math.sin(now / 2000) }] : [], rect,
        (rect[2] - rect[0]) * s, (rect[3] - rect[1]) * s, dt);
      if (bimg) g2.drawImage(bimg, rect[0], rect[1], rect[2] - rect[0], rect[3] - rect[1]);
      if (img) g2.drawImage(img, rect[0], rect[1], rect[2] - rect[0], rect[3] - rect[1]);
      if (bo.alive) { bar(g2, bo.x, bo.y - 140, 160, 10, bo.hp, "#b197fc"); label(g2, "THE BOUNCER", bo.x, bo.y - 152, 20, "#d0bfff"); }
      else label(g2, `the Bouncer is back in ${bo.rs}s`, bo.x, bo.y, 20, "#b197fc");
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
          const [i, j] = g.me.home, [px, py, pw, ph] = plotRect(i, j);
          const [bw, bh] = placing === "tower" ? [44, 44] : rot ? [22, 90] : [90, 22];
          const inside = p.x - bw / 2 >= px + 26 && p.x + bw / 2 <= px + pw - 26 && p.y - bh / 2 >= py + 26 && p.y + bh / 2 <= py + ph - 26;
          const free = !g.builds.some((bd: any) => { const [ow, oh] = bd[1] === "tower" ? [44, 44] : bd[5] ? [22, 90] : [90, 22]; return Math.abs(bd[3] - p.x) < (bw + ow) / 2 && Math.abs(bd[4] - p.y) < (bh + oh) / 2; });
          g2.fillStyle = inside && free ? "rgba(81,207,102,.45)" : "rgba(255,107,107,.45)";
          g2.fillRect(p.x - bw / 2, p.y - bh / 2, bw, bh);
        }
      }
      drawFx(g2, fx, now, s);
      g2.restore();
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
      // minimap
      const mmap = minimap(w, h), k = mmap.s / stat.size;
      g2.fillStyle = "rgba(10,14,18,.85)"; g2.fillRect(mmap.x - 3, mmap.y - 3, mmap.s + 6, mmap.s + 6);
      g2.fillStyle = "#3d6b2a"; g2.fillRect(mmap.x, mmap.y, mmap.s, mmap.s);
      for (let i = 0; i < stat.n; i++) for (let j = 0; j < stat.n; j++) { const [x, y, pw, ph] = plotRect(i, j); g2.fillStyle = "#7a5a36"; g2.fillRect(mmap.x + x * k, mmap.y + y * k, pw * k, ph * k); }
      for (const bs of g.bases) if (!bs.out) { g2.fillStyle = color(bs.c); g2.fillRect(mmap.x + bs.x * k - 5, mmap.y + bs.y * k - 5, 10, 10); }
      for (const u of g.units) { g2.fillStyle = color(owners.get(u[1])?.c ?? 0); g2.fillRect(mmap.x + u[2] * k - 1, mmap.y + u[3] * k - 1, 2.5, 2.5); }
      g2.strokeStyle = "#fff"; g2.lineWidth = 1;
      g2.strokeRect(mmap.x + view[0] * k, mmap.y + view[1] * k, (view[2] - view[0]) * k, (view[3] - view[1]) * k);
      // top line
      const mins = Math.max(0, Math.floor((g.tl - g.t) / 60)), secs = Math.max(0, Math.floor(g.tl - g.t) % 60);
      label(g2, `${mins}:${String(secs).padStart(2, "0")} · ${hud.cameraMode === "follow" ? "camera follows (C: manual)" : "arrows pan · C: follow"} · wheel zoom · Space home${placing === "rally" ? " · click where new grunts should rally" : placing ? " · placing: click (R turns, Esc cancels)" : selected.size ? ` · ${selected.size} selected: right-click sends them (shift queues) · S stop · G back to rally · Esc deselect` : " · drag/click to select grunts (F all) · click ground: rally"}`, w / 2, 24, 14);
      if (g.me?.out) label(g2, "Your Garage fell: watching", w / 2, h / 2, 28, "#ff8787");
    },
    destroy() {
      destroyed = true;
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      c.canvas.removeEventListener("pointerup", mu);
      grunts?.dispose(); bouncer?.dispose(); hud.destroy(); shop?.destroy();
    },
  };
}

/** Units (rows [id, owner, x, y, hp, fight]) moved smoothly between two snapshots. */
function blendUnits(a: any[], b: any[], t: number): any[] {
  const prev = new Map(a.map((u) => [u[0], u]));
  return b.map((u) => { const p = prev.get(u[0]); return p ? [u[0], u[1], p[2] + (u[2] - p[2]) * t, p[3] + (u[3] - p[3]) * t, u[4], u[5], u[6]] : u; });
}
