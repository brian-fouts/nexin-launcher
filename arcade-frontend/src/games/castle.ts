import { Hud } from "./hud";
import { play } from "../audio";
import { placeAt } from "./castlePlace";
import { blendRows, color, fmtTime, Snapshots, toWorld, type Fit } from "../util";
import { cameraAt, CastleAlert, EDGE, edgeArrow, followTarget, onScreen, viewRect, viewScale, visible, type View } from "./castleCamera";
import { follow, PAN_SPEED } from "./escapeCamera";
import { worldBiggerThanScreen } from "./hudLogic";
import { bar, drawFx, label, sizeCanvas, type Fx, type GameCtx, type GameClient } from "./types";

const TEAM = ["#e63946", "#3a86ff"];
const TEAM_NAME = ["West", "East"];
const ORDER = ["barracks", "range", "kennel", "stable", "mage", "workshop", "roost", "aerie", "tower", "shrine", "bank"];
const ICON: Record<string, string> = { barracks: "🪓", range: "🐎", roost: "🐉", aerie: "❄️", kennel: "🗡", stable: "🐂", mage: "✨", workshop: "🪨",
  tower: "🗼", shrine: "✚", bank: "💰" };
/** How far above its ground spot a dragon's mouth shows (altitude plus most of its height, foreshortened by the tilt). */
const MOUTH: Record<string, number> = { fire: 78, frost: 86 };
const SHOT: Record<string, string> = { pierce: "#f1e3a0", magic: "#c77dff", siege: "#b08968", normal: "#fff", fire: "#ff8c42", frost: "#a5d8ff" };
const STRONG: Record<string, string> = { normal: "medium armor (minotaurs, trolls)", pierce: "light armor (centaurs, goblins)",
  magic: "heavy armor (orc grunts)", siege: "buildings and castles" };

import type { CastleSprites } from "./castleSprite";
import type { CastleUnits } from "./castleUnits";
import type { CastleBuildings } from "./castleBuildings";
import { imageUnits } from "./castleBuildingsLogic";
import { cobbleTile, grassTile } from "./castleGround";
import { spriteSize } from "./castleLook";
import { PAD as MONSTER_PAD } from "./castleUnitsLogic";

export default function castle(c: GameCtx): GameClient {
  // the castles are Tower Defense's (owner), rendered in 3D offscreen (loaded on demand; plain squares until then)
  let sprites: CastleSprites | null = null;
  let destroyed = false;
  import("./castleSprite").then(({ CastleSprites }) => { if (!destroyed) sprites = new CastleSprites(); }).catch(() => { /* squares stay */ });
  // the armies are monsters from the art package (owner: "real monsters"), 3D too; 2D markers until they've loaded
  let monsters: CastleUnits | null = null;
  import("./castleUnits").then(({ CastleUnits }) => { if (!destroyed) monsters = new CastleUnits(); }).catch(() => { /* markers stay */ });
  let lastFrame = 0;
  // the buildings are Castle Kit towers (owner: "real towers"), baked once per kind and team
  let towers: CastleBuildings | null = null;
  import("./castleBuildings").then(({ CastleBuildings }) => { if (!destroyed) towers = new CastleBuildings(); }).catch(() => { /* squares stay */ });
  const snaps = new Snapshots<any>(130);
  let f: Fit | null = null;
  let stat: any = null;
  let sel: string | null = null;
  let striking = false;
  const fx: Fx[] = [];
  // dragon breath: a cone of fire or frost from the dragon's mouth (it flies, so the mouth is above its ground spot)
  const breaths: { id: number; x: number; y: number; x2: number; y2: number; t0: number; fire: boolean }[] = [];
  let breathId = 0;
  const BREATH_LIFE = 650;
  /** With the monsters' 3D layer up, breaths are Tower Defense's flame jets and ground fire (breathFx.ts); the
   *  painted cone below is only the fallback until it loads. */
  function breaths3d(now: number) {
    for (let i = breaths.length - 1; i >= 0; i--) if (now - breaths[i].t0 >= BREATH_LIFE * 1.6) breaths.splice(i, 1);
    // the jet starts where the mouth shows on the ground plane (the overlay maps world x/y to the 3D ground)
    return breaths.map((b) => ({ id: b.id, x: b.x, z: b.y, x2: b.x2, z2: b.y2, frost: !b.fire, p: (now - b.t0) / (BREATH_LIFE * 1.6), r: b.fire ? 40 : 30 }));
  }
  function drawBreaths(g2: CanvasRenderingContext2D, now: number) {
    if (monsters?.ready) return; // drawn in 3D
    for (let i = breaths.length - 1; i >= 0; i--) {
      const b = breaths[i], p = (now - b.t0) / BREATH_LIFE;
      if (p >= 1) { breaths.splice(i, 1); continue; }
      const a = Math.atan2(b.y2 - b.y, b.x2 - b.x), len = Math.hypot(b.x2 - b.x, b.y2 - b.y);
      const reach = len * Math.min(1, p * 3), spread = b.fire ? 0.32 : 0.2, fade = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
      const tip = (k: number) => [b.x + Math.cos(a + k * spread) * reach, b.y + Math.sin(a + k * spread) * reach];
      const grad = g2.createLinearGradient(b.x, b.y, b.x + Math.cos(a) * reach, b.y + Math.sin(a) * reach);
      if (b.fire) { grad.addColorStop(0, `rgba(255,250,210,${fade})`); grad.addColorStop(0.35, `rgba(255,170,40,${0.95 * fade})`); grad.addColorStop(1, `rgba(200,40,10,${0.7 * fade})`); }
      else { grad.addColorStop(0, `rgba(240,250,255,${fade})`); grad.addColorStop(0.4, `rgba(150,210,255,${0.9 * fade})`); grad.addColorStop(1, `rgba(70,140,230,${0.6 * fade})`); }
      g2.fillStyle = grad;
      g2.beginPath(); g2.moveTo(b.x, b.y);
      for (let k = -1; k <= 1.001; k += 0.25) { const [x, y] = tip(k); const j = Math.sin(now / 40 + k * 9) * 4; g2.lineTo(x + j, y - j); }
      g2.closePath(); g2.fill();
      for (let k = 0; k < 14; k++) { // embers / ice shards along the cone
        const t = ((k * 0.137 + now / 500) % 1) * reach / Math.max(1, len), off = Math.sin(k * 7.3) * spread * t * len;
        const x = b.x + Math.cos(a) * t * len - Math.sin(a) * off, y = b.y + Math.sin(a) * t * len + Math.cos(a) * off;
        g2.fillStyle = b.fire ? `rgba(255,${120 + (k % 5) * 25},20,${fade})` : `rgba(225,245,255,${fade})`;
        g2.beginPath(); g2.arc(x, y, b.fire ? 3 : 2.5, 0, Math.PI * 2); g2.fill();
      }
      if (p > 0.3) { // where it lands
        const r = b.fire ? 46 : 34, glow = g2.createRadialGradient(b.x2, b.y2, 2, b.x2, b.y2, r);
        glow.addColorStop(0, b.fire ? `rgba(255,140,30,${0.7 * fade})` : `rgba(170,225,255,${0.7 * fade})`); glow.addColorStop(1, "rgba(0,0,0,0)");
        g2.fillStyle = glow; g2.beginPath(); g2.arc(b.x2, b.y2, r, 0, Math.PI * 2); g2.fill();
      }
    }
  }
  const mouse = { x: -1, y: -1, shift: false };
  // every building, and the Rescue Strike, as a tile on the command bar along the bottom (owner: "the towers on castle
  // fight shouldn't be a scrollable list. it should be a pallette with every single option visible at all times")
  const HOT = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-"];
  // the big map scrolls (brief "Big map"): Follow (default) keeps your castle centred; Manual pans by arrows, the
  // screen edge or a drag; panning by hand switches to Manual; C (or the HUD button) toggles
  const hud = new Hud(c, { game: "castle-squabble", camera: "follow" }); // the shared HUD (hud.ts): coins on top, the selection below
  const cmd = c.role === "player" ? hud.bar : null;
  const cam = { x: 0, y: 0, set: false };
  let view: View | null = null;
  const keys = new Set<string>();
  let drag: { x: number; y: number; cx: number; cy: number; moved: boolean } | null = null;
  const alert = new CastleAlert();
  let arrowAt: { x: number; y: number } | null = null;
  const manual = () => hud.setCamera("manual");
  /** Is my castle on screen right now? */
  const homeVisible = (g: any) => !!(g?.me && f && view && onScreen(f, view, g.cx[g.me.tm], g.cyy, g.cr));
  let built = false;

  function buildPanel() {
    if (!stat || built || !cmd) return;
    built = true;
    cmd.setTiles([...ORDER.map((k, i) => {
      const b = stat.buildings[k];
      const u = b.unit ? stat.units[b.unit] : null;
      const desc = u ? `${u.name ?? b.unit} every ${b.every}s · ${u.fly ? (u.vs_air > 1 ? "flies · hunts fliers" : "flies · burns ground armies") : u.range > 60 ? `ranged (hits fliers) · strong vs ${STRONG[u.atk]}` : `melee · strong vs ${STRONG[u.atk]}`}`
        : k === "tower" ? "shoots nearby enemies" : k === "shrine" ? "heals nearby friends" : `+${b.income} income`;
      return { key: k, hot: HOT[i], label: b.label, icon: ICON[k], desc: `${desc} · ${b.cost} gold`, onClick: () => { sel = sel === k ? null : k; striking = false; refresh(); } };
    }), { key: "strike", hot: "R", label: "Rescue Strike", icon: "☄", desc: "once per game · near your castle", onClick: () => { striking = !striking; sel = null; refresh(); } }]);
  }

  function refresh() {
    if (!cmd || !stat) return;
    const g = snaps.latest();
    const gold = g?.me?.gold ?? 0;
    for (const k of ORDER) {
      cmd.update(k, { cost: `${stat.buildings[k].cost}g`, disabled: gold < stat.buildings[k].cost, on: sel === k });
      const img = towers?.ready && g?.me ? towers.get(k, g.me.tm) : null;
      if (img) cmd.picture(k, img);
    }
    cmd.update("strike", { cost: g?.me?.strike ? "" : "used", disabled: !g?.me?.strike, on: striking });
    if (!g?.me) return;
    hud.resources([{ key: "coins", icon: "💰", value: g.me.gold, rate: `+${g.me.inc} / 10s`, title: `next income in ${Math.ceil(g.income_in)}s` }]);
    const b = sel ? stat.buildings[sel] : null;
    hud.select(b ? { title: b.label, rows: [["Cost", `${b.cost} gold`], ...(b.every ? [["Spawns every", `${b.every}s`] as [string, string]] : [])], hint: "click your build grid (Esc cancels)" }
      : striking ? { title: "Rescue Strike", hint: "click near your castle" }
      : { title: `${TEAM_NAME[g.me.tm]} castle`, rows: [["Next income", `${Math.ceil(g.income_in)}s`], ["Rescue Strike", g.me.strike ? "ready" : "used"]] });
    hud.afford(g.me.gold, ORDER.map((k, i) => ({ label: stat.buildings[k].label, cost: stat.buildings[k].cost, how: `press ${HOT[i]} or click its tile below, then your build grid` })));
  }

  const kd = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === "INPUT") return;
    if (e.key.startsWith("Arrow")) { keys.add(e.key); manual(); e.preventDefault(); return; }
    if (c.role !== "player") return;
    const n = HOT.indexOf(e.key);
    if (n >= 0 && n < ORDER.length) { sel = sel === ORDER[n] ? null : ORDER[n]; striking = false; refresh(); }
    if (e.key.toLowerCase() === "r") { striking = !striking; sel = null; refresh(); }
    if (e.key === "Escape") { sel = null; striking = false; refresh(); }
  };
  const ku = (e: KeyboardEvent) => { keys.delete(e.key); };
  const mm = (e: PointerEvent) => {
    const r = c.canvas.getBoundingClientRect();
    mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; mouse.shift = e.shiftKey;
    if (drag && f) { // drag pans (left button with nothing picked, or the middle button)
      const dx = mouse.x - drag.x, dy = mouse.y - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) > 6) { drag.moved = true; manual(); }
      if (drag.moved) { cam.x = drag.cx - dx / f.s; cam.y = drag.cy - dy / f.s; }
    }
  };
  const mu = () => { drag = null; };
  const ml = () => { mouse.x = mouse.y = -1; };
  const spotAt = (g: any, wx: number, wy: number) => placeAt(
    { x0: g.zx[g.me.tm], y0: g.zy, w: g.cols * g.cell, h: g.rows * g.cell, cell: g.cell },
    g.b.filter((b: any) => b[2] === g.me.tm).map((b: any) => [b[4], b[5]] as [number, number]), wx, wy);
  const md = (e: PointerEvent) => {
    mm(e);
    if (arrowAt && Math.hypot(mouse.x - arrowAt.x, mouse.y - arrowAt.y) < 40) { hud.setCamera("follow"); return; } // jump home
    if (e.button === 1 || (e.button === 0 && !sel && !striking && !e.shiftKey)) {
      drag = { x: mouse.x, y: mouse.y, cx: cam.x, cy: cam.y, moved: false };
      if (e.button === 1) { e.preventDefault(); return; }
    }
    const g = snaps.latest();
    if (!g?.me || !f) return;
    if (e.button === 2) { sel = null; striking = false; refresh(); return; }
    const p = toWorld(f, mouse.x, mouse.y);
    if (striking) {
      c.send({ act: "strike", x: Math.round(p.x), y: Math.round(p.y) });
      striking = false; refresh(); return;
    }
    if (e.shiftKey) {
      const b = g.b.find((b: any) => b[7] && Math.abs(b[4] - p.x) < g.cell / 2 && Math.abs(b[5] - p.y) < g.cell / 2);
      if (b) c.send({ act: "sell", id: b[0] });
      return;
    }
    const spot = spotAt(g, p.x, p.y);
    if (sel && spot.ok) c.send({ act: "build", kind: sel, x: spot.x, y: spot.y });
  };
  const cm = (e: Event) => e.preventDefault();
  window.addEventListener("keydown", kd);
  window.addEventListener("keyup", ku);
  c.canvas.addEventListener("pointerdown", md);
  window.addEventListener("pointerup", mu);
  c.canvas.addEventListener("pointerleave", ml);
  c.canvas.addEventListener("pointermove", mm);
  c.canvas.addEventListener("contextmenu", cm);

  return {
    state(g, events, s, now) {
      if (s) { stat = s; buildPanel(); }
      snaps.push(g, now);
      refresh();
      for (const e of events) {
        if (e.k === "shot" && (e.a === "fire" || e.a === "frost")) { // a dragon breathes on its target (owner: "neither ... are breathing anything")
          breaths.push({ id: ++breathId, x: e.x, y: e.y - MOUTH[e.a], x2: e.x2, y2: e.y2, t0: now, fire: e.a === "fire" });
          play(e.a === "fire" ? "whoosh1|whoosh2|whoosh3" : "glass", { vol: 0.3, gap: 0.15 });
        } else if (e.k === "shot") {
          fx.push({ kind: "line", x: e.x, y: e.y, x2: e.x2, y2: e.y2, t0: now, life: 160, color: SHOT[e.a] || "#fff" });
          if (e.a === "siege") play("thud1|thud2", { vol: 0.25, gap: 0.2 });
          else if (e.a === "magic") play("zap1|zap2", { vol: 0.12, gap: 0.15 });
        } else if (e.k === "swing") play("ratchet", { vol: 0.05, gap: 0.25 });
        else if (e.k === "die") { if (e.id != null) monsters?.died(e.id, e.kind); fx.push({ kind: "burst", x: e.x, y: e.y, t0: now, life: 400, color: "#ddd" }); play("groan1|groan2", { vol: 0.12, gap: 0.3 }); }
        else if (e.k === "build") { play("wrench", { vol: 0.4 }); fx.push({ kind: "ring", x: e.x, y: e.y, r: 40, t0: now, life: 400, color: "#ffd166" }); }
        else if (e.k === "strike_call") { play("e_gasp", { vol: 0.4 }); c.toast(`☄ ${e.who} called a Rescue Strike!`, "#ffd166"); }
        else if (e.k === "strike") { play("boom1|boom2", { vol: 0.9 }); fx.push({ kind: "ring", x: e.x, y: e.y, r: e.r * 1.2, t0: now, life: 700, color: "#ff922b" }); }
        else if (e.k === "rubble") { play("boom3", { vol: 0.5 }); fx.push({ kind: "burst", x: e.x, y: e.y, t0: now, life: 700, color: "#adb5bd" }); }
        else if (e.k === "castle_hit") {
          play("lowboom1|lowboom2", { vol: 0.12, gap: 0.6 });
          if (g.me && e.team === g.me.tm) alert.hit(now / 1000, homeVisible(g));
        }
        else if (e.k === "castle_fall") play("boom3", { vol: 1 });
      }
    },
    frame(now) {
      hud.fit();
      const [w, h] = sizeCanvas(c.canvas, c.g2);
      const g2 = c.g2;
      g2.fillStyle = "#11161b"; g2.fillRect(0, 0, w, h);
      const pair = snaps.pair(now);
      if (!pair) return;
      const [a, b, t] = pair;
      const g = b;
      // the camera: exactly vw world units across the view (an old server without vw: the whole map)
      const v = view = viewRect(w, h, g.me ? g.me.tm : null);
      const s = viewScale(v, g.vw ?? g.w);
      const camDt = lastFrame ? Math.min(0.1, (now - lastFrame) / 1000) : 0;
      hud.cameraAvailable(worldBiggerThanScreen(g.w, g.h, s, v.w, v.h));
      const [hx, hy] = followTarget(g);
      if (!cam.set) { cam.x = hx; cam.y = hy; cam.set = true; }
      if (hud.cameraMode === "follow") { cam.x = follow(cam.x, hx, camDt); cam.y = follow(cam.y, hy, camDt); }
      else {
        let mx = 0, my = 0;
        if (keys.has("ArrowLeft")) mx -= 1;
        if (keys.has("ArrowRight")) mx += 1;
        if (keys.has("ArrowUp")) my -= 1;
        if (keys.has("ArrowDown")) my += 1;
        if (!drag && mouse.x >= v.left && mouse.x <= v.left + v.w && mouse.y >= v.top && mouse.y <= v.top + v.h) { // edge pan (Manual only)
          if (mouse.x < v.left + EDGE) mx -= 1; else if (mouse.x > v.left + v.w - EDGE) mx += 1;
          if (mouse.y < v.top + EDGE) my -= 1; else if (mouse.y > v.top + v.h - EDGE) my += 1;
        }
        cam.x += mx * PAN_SPEED * camDt; cam.y += my * PAN_SPEED * camDt;
      }
      const at = cameraAt(cam.x, cam.y, v, s, g.w, g.h);
      cam.x = at.cx; cam.y = at.cy;
      f = at.f;
      g2.save();
      g2.beginPath(); g2.rect(v.left, v.top, v.w, v.h); g2.clip();
      g2.translate(f.ox, f.oy); g2.scale(f.s, f.s);
      // grass all round, a cobblestone battlefield between the castles (as in the owner's reference shots)
      g2.fillStyle = g2.createPattern(grassTile(), "repeat") ?? "#4f772d"; g2.fillRect(0, 0, g.w, g.h);
      g2.save();
      g2.fillStyle = g2.createPattern(cobbleTile(), "repeat") ?? "#a98467";
      g2.shadowColor = "rgba(0,0,0,.45)"; g2.shadowBlur = 14;
      g2.beginPath(); g2.roundRect(g.cx[0] - 170, g.cyy - 170, g.cx[1] - g.cx[0] + 340, 340, 80); g2.fill();
      g2.restore();
      // build zones
      for (const tm of [0, 1]) {
        const mine = g.me?.tm === tm;
        g2.fillStyle = mine ? "rgba(255,255,255,.10)" : "rgba(0,0,0,.12)";
        g2.fillRect(g.zx[tm], g.zy, g.cols * g.cell, g.rows * g.cell);
        if (mine) { // just the area's edge: buildings go anywhere inside it, there is no grid
          g2.strokeStyle = "rgba(255,255,255,.25)"; g2.lineWidth = 2;
          g2.strokeRect(g.zx[tm], g.zy, g.cols * g.cell, g.rows * g.cell);
        }
      }
      // castles
      const art = sprites ? sprites.render([0, 1].map((tm) => g.castle[tm] / g.cmax), spriteSize(g.cr) * f.s, now) : null;
      for (const tm of [0, 1]) {
        const x = g.cx[tm], y = g.cyy, r = g.cr;
        if (art) {
          const S = spriteSize(r);
          g2.drawImage(art[tm], x - S / 2, y - S / 2, S, S);
          bar(g2, x, y + r + 14, 120, 8, g.castle[tm] / g.cmax, TEAM[tm]);
          continue;
        }
        g2.fillStyle = "rgba(0,0,0,.3)"; g2.fillRect(x - r + 8, y - r + 10, r * 2, r * 2);
        g2.fillStyle = "#8d99ae"; g2.fillRect(x - r, y - r, r * 2, r * 2);
        g2.fillStyle = "#6c7689";
        for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g2.fillRect(x + dx * r - 16, y + dy * r - 16, 32, 32);
        g2.fillStyle = TEAM[tm]; g2.fillRect(x - 6, y - r - 40, 4, 40); g2.fillRect(x - 2, y - r - 40, 26, 16);
        bar(g2, x, y + r + 14, 120, 8, g.castle[tm] / g.cmax, TEAM[tm]);
      }
      if (g.me && striking) {
        g2.strokeStyle = "rgba(255,146,43,.7)"; g2.setLineDash([10, 8]); g2.lineWidth = 3;
        g2.beginPath(); g2.arc(g.cx[g.me.tm], g.cyy, g.me.reach, 0, Math.PI * 2); g2.stroke(); g2.setLineDash([]);
      }
      const bakedAt = imageUnits();
      for (const bd of [...g.b].sort((p: any, q: any) => p[5] - q[5])) { // back to front: tall towers overlap the row behind
        const [, kind, tm, col, x, y, hp, mine] = bd;
        const s = g.cell - 8;
        const img = towers?.get(kind, tm);
        if (img) {
          g2.fillStyle = "rgba(0,0,0,.25)"; g2.beginPath(); g2.ellipse(x + 4, y + 6, s * 0.55, s * 0.4, 0, 0, Math.PI * 2); g2.fill();
          g2.drawImage(img, x - bakedAt / 2, y - bakedAt / 2, bakedAt, bakedAt);
          g2.fillStyle = color(col); g2.beginPath(); g2.arc(x - s / 2 + 6, y + s / 2 - 6, 5, 0, Math.PI * 2); g2.fill(); // owner
          g2.font = "14px system-ui"; g2.textAlign = "center"; g2.fillText(ICON[kind] || "", x + s / 2 - 6, y + s / 2 - 1);
          if (hp < 1) bar(g2, x, y + s / 2 + 4, s - 8, 4, hp, "#51cf66");
          if (mine && mouse.shift) { g2.strokeStyle = "#ff6b6b"; g2.lineWidth = 2; g2.strokeRect(x - s / 2, y - s / 2, s, s); }
          continue;
        }
        g2.fillStyle = "rgba(0,0,0,.3)"; g2.fillRect(x - s / 2 + 4, y - s / 2 + 5, s, s);
        g2.fillStyle = "#ddd3c4"; g2.fillRect(x - s / 2, y - s / 2, s, s);
        g2.strokeStyle = TEAM[tm]; g2.lineWidth = 4; g2.strokeRect(x - s / 2 + 2, y - s / 2 + 2, s - 4, s - 4);
        g2.fillStyle = color(col); g2.fillRect(x - s / 2 + 2, y - s / 2 + 2, 10, 10);
        g2.font = "26px system-ui"; g2.textAlign = "center"; g2.fillStyle = "#222";
        g2.fillText(ICON[kind] || "?", x, y + 9);
        if (hp < 1) bar(g2, x, y + s / 2 - 6, s - 8, 4, hp, "#51cf66");
        if (mine && mouse.shift) { g2.strokeStyle = "#ff6b6b"; g2.lineWidth = 2; g2.strokeRect(x - s / 2, y - s / 2, s, s); }
      }
      const units = blendRows(a.u, b.u, t, 3, 4);
      const dt = lastFrame ? Math.min(0.1, (now - lastFrame) / 1000) : 0;
      lastFrame = now;
      const shown = units.filter((u) => monsters?.has(u[1]));
      for (const [, kind, tm, x, y, hp] of units) {
        if (!monsters?.has(kind)) { drawUnit(g2, kind, tm, x, y, hp); continue; }
        // a team-coloured ring on the ground under each monster (which side it's on)
        g2.strokeStyle = TEAM[tm]; g2.lineWidth = 2.5; g2.globalAlpha = 0.85;
        g2.beginPath(); g2.ellipse(x, y, 24, 15, 0, 0, Math.PI * 2); g2.stroke(); g2.globalAlpha = 1;
      }
      if (monsters?.ready) { // (also with none alive: the fallen still lie there)
        const P = MONSTER_PAD;
        monsters.breaths = breaths3d(now);
        // only the part of the field on screen is rendered (the full 4000-wide map would be a huge offscreen canvas)
        const vis = visible(f, v), rx = Math.floor(vis.x0), ry = Math.floor(vis.y0);
        const rw = Math.ceil(v.w / f.s) + 1, rh = Math.ceil(v.h / f.s) + 1; // steady size: no canvas resize while panning
        const img = monsters.render(shown.map(([id, kind, tm, x, y, , fight]) => ({ id, kind, tm, x, y, fight: !!fight })),
          [rw, rh], (rw + 2 * P) * f.s, (rh + 2 * P) * f.s, dt, [rx, ry]);
        if (img) g2.drawImage(img, rx - P, ry - P, rw + 2 * P, rh + 2 * P);
        for (const [, , , x, y, hp] of shown) if (hp < 1) bar(g2, x, y - 80, 30, 5, hp, "#51cf66");
      }
      for (const [x, y, left] of g.strikes) {
        g2.strokeStyle = "#ff922b"; g2.lineWidth = 4;
        g2.beginPath(); g2.arc(x, y, 170 * (1 - left / 0.8), 0, Math.PI * 2); g2.stroke();
      }
      // ghost
      if (g.me && sel && stat) {
        const p = toWorld(f, mouse.x, mouse.y);
        const spot = spotAt(g, p.x, p.y);
        const ok = spot.ok && g.me.gold >= stat.buildings[sel].cost;
        g2.fillStyle = ok ? "rgba(81,207,102,.45)" : "rgba(255,107,107,.45)";
        g2.fillRect(spot.x - g.cell / 2 + 2, spot.y - g.cell / 2 + 2, g.cell - 4, g.cell - 4);
      }
      drawBreaths(g2, now);
      drawFx(g2, fx, now, f.s);
      g2.restore();
      // your castle is under attack while you look elsewhere: a banner and an arrow at the edge (click it or C: home)
      alert.update(now / 1000, homeVisible(g));
      arrowAt = null;
      if (alert.active && g.me) {
        const ar = edgeArrow(f, v, g.cx[g.me.tm], g.cyy);
        arrowAt = { x: ar.x, y: ar.y };
        g2.save(); g2.translate(ar.x, ar.y); g2.rotate(ar.angle);
        g2.fillStyle = "#ff6b6b"; g2.strokeStyle = "#111"; g2.lineWidth = 2;
        g2.beginPath(); g2.moveTo(26, 0); g2.lineTo(-14, -18); g2.lineTo(-6, 0); g2.lineTo(-14, 18); g2.closePath(); g2.fill(); g2.stroke();
        g2.restore();
        label(g2, "Your castle is under attack! (click the arrow or C)", v.left + v.w / 2, v.top + 26, 18, "#ff6b6b");
      }
      // HUD
      label(g2, `${TEAM_NAME[0]} castle ${g.castle[0]}`, w / 2 - 30, 26, 16, TEAM[0], "right");
      label(g2, fmtTime(g.tl - g.t), w / 2, 26, 14, "#ccc");
      label(g2, `${g.castle[1]} ${TEAM_NAME[1]} castle`, w / 2 + 30, 26, 16, TEAM[1], "left");
      if (g.me) {
        if (!sel && !striking) label(g2, `Pick a building below (1-9, 0, -), then click your build grid · ${hud.cameraMode === "follow" ? "camera on your castle (C: manual)" : "arrows, screen edge or drag pan · C: home"}`, w / 2, h - 12, 13, "#adb5bd");
      }
      g.board.forEach((r: any, i: number) => {
        const x = r.tm === 0 ? (g.me?.tm === 0 ? 270 : 14) : (g.me?.tm === 1 ? w - 270 : w - 14);
        label(g2, `${r.n} · +${r.inc} · ${r.k} kills${r.rs ? " · ☄" : ""}`, x, h - 16 - i * 17, 12, TEAM[r.tm], r.tm === 0 ? "left" : "right");
      });
    },
    destroy() {
      destroyed = true;
      sprites?.dispose();
      monsters?.dispose();
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("pointerup", mu);
      c.canvas.removeEventListener("pointerleave", ml);
      c.canvas.removeEventListener("pointerdown", md);
      c.canvas.removeEventListener("pointermove", mm);
      c.canvas.removeEventListener("contextmenu", cm);
      hud.destroy();
    },
  };
}

function drawUnit(g2: CanvasRenderingContext2D, kind: string, tm: number, x: number, y: number, hp: number) {
  const col = TEAM[tm];
  g2.save();
  g2.translate(x, y); g2.scale(1.6, 1.6); g2.translate(-x, -y);
  g2.fillStyle = "rgba(0,0,0,.25)";
  g2.beginPath(); g2.ellipse(x + 2, y + 7, 9, 4, 0, 0, Math.PI * 2); g2.fill();
  g2.fillStyle = col; g2.strokeStyle = "#111"; g2.lineWidth = 1.5;
  g2.beginPath();
  switch (kind) {
    case "footman": g2.rect(x - 7, y - 7, 14, 14); break;
    case "archer": g2.moveTo(x, y - 9); g2.lineTo(x + 8, y + 7); g2.lineTo(x - 8, y + 7); g2.closePath(); break;
    case "knight": g2.arc(x, y, 11, 0, Math.PI * 2); break;
    case "wizard": for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 4 : 10; g2.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g2.closePath(); break;
    case "catapult": g2.rect(x - 12, y - 7, 24, 14); break;
    case "drake": case "wyrm": g2.moveTo(x - 14, y); g2.lineTo(x, y - 8); g2.lineTo(x + 14, y); g2.lineTo(x, y + 6); g2.closePath(); break;
    default: g2.arc(x, y, 6, 0, Math.PI * 2);
  }
  g2.fill(); g2.stroke();
  if (kind === "knight") { g2.fillStyle = "#ddd"; g2.fillRect(x - 3, y - 13, 6, 6); }
  if (kind === "catapult") { g2.strokeStyle = "#5c4033"; g2.lineWidth = 3; g2.beginPath(); g2.moveTo(x - 8, y); g2.lineTo(x + 6, y - 14); g2.stroke(); }
  g2.restore();
  if (hp < 1) bar(g2, x, y - 24, 26, 4, hp, "#51cf66");
}
