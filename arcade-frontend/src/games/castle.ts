import { Hud } from "./hud";
import { play } from "../audio";
import { GRID_STYLE, gridKey, gridLines, placeAt, type Zone } from "./castlePlace";
import { byKindLevel, layerBounds, layerBytes, layerNeedsRedraw, layerScale, layerSig, type LayerState } from "./castleLayer";
import { RowBlender, color, fmtTime, Snapshots, toWorld, type Fit } from "../util";
import { cameraAt, CastleAlert, edgeArrow, fitView, followTarget, JUMP_SPOTS, jumpForKey, jumpX, newJump, onScreen, panBoundX, panDir, panStep, pressedJump, startJump, stepJump, viewRect, visible, type JumpSpot, type View } from "./castleCamera";
import { follow } from "./escapeCamera";
import { drawMarker, FrontTracker, frontX, newPlace, placeMarker, type FrontState } from "./castleFront";
import { JUMP_ICON, JUMP_TITLE } from "./castleJumpIcons";
import { worldBiggerThanScreen } from "./hudLogic";
import { bar, canvasSize, drawFx, label, sizeCanvas, type Fx, type GameCtx, type GameClient } from "./types";

/** Each side's colour: the colour of its first seated player (docs/art/castle-buildings.md: the main castle's roofs and
 *  banners, its HP bar and its units' rings all match the roofs of that player's buildings). */
const teamOf = (g: any): string[] => sideColors(g?.board).map(color);
const TEAM_NAME = ["West", "East"];
// the 13 buildings of the roster, bought in the Build popover (never on the HUD), and their keys (castleBar.ts)
import { BUILD_SHOP, HOTKEYS, ICON, ORDER, PICK_KEYS, buildItems, kindForKey } from "./castleBar";
/** How far above its ground spot the Fire Dragon's mouth shows (altitude plus most of its height, foreshortened by the
 *  tilt; drawn smaller 2026-12-09: was 78). The only breather: the Harpy that replaced the Frost Dragon claws. */
const MOUTH = 66;
const SHOT: Record<string, string> = { pierce: "#f1e3a0", magic: "#c77dff", siege: "#b08968", normal: "#fff" };

import type { CastleSprites } from "./castleSprite";
import type { CastleUnits } from "./castleUnits";
import { Pool, kindScale, unitLabel, unitUnder, type UnitDraw } from "./castleUnitLists";
import { DustPool, settleScale } from "./castleDust";
import type { CastleBuildings } from "./castleBuildings";
import type { CastleLandmarks } from "./castleLandmarks";
import { imageUnits, sideColors } from "./castleBuildingsLogic";
import { buildingInfo, buildingText, castleGunText, gunShotFx, priceOf, type InfoCtx } from "./castleInfo";
import { grassFill, grassRect, PAVE_SHADOW, pavingFill, pavingRect, pavingTone } from "./castleGround";
import { spriteSize } from "./castleLook";
import { STEPS, bakeStep } from "./castleSpriteLogic";
import { Aims, CASTLE_ROSTER, PAD as MONSTER_PAD, PaceLimiter, SWEEP_LIFE, setGait, sweepArc, sweepStyle, unitSpeed } from "./castleUnitsLogic";
import { perfAdd, perfFrame, pnow } from "./castlePerf";
import { BuildingList, decodeUnits } from "./castleSnap";
import { CUE_COLOR, HARPY_HEAD, SHRIEK_SCREAM_MS, ShriekClips, ShriekRipples, drawSlowedCue, slowedRows } from "./castleShriek";
import { SHRIEK_VOICE, SHRIEK_VOICE_VOL, ShriekVoice } from "./castleShriekVoice";
import { ARROW_WEAPONS, drawArrows, newArrow, type Arrow } from "./arrowFx";
import { goldPops } from "./castleGold";
import { UPGRADE_SHOP, hintWithNotice, otherInfo, rowLevel, rowSell, upgradeAllIds, upgradeInfo, upgradeItems } from "./castleLevel";
import { Shop } from "./shop";

/** The bench scene's options (castleBench.ts, ?bench=1): `fitAll` shows the whole map (the heaviest frame); `hooks`
 *  puts window.__castleCam on the page (camera jumps, a forced front marker / castle alert for review screenshots). */
export type CastleOpts = { fitAll?: boolean; hooks?: boolean; landmarks?: boolean };

/** Castle Squabble's under-attack line (HUD message line, rust; owner 2026-12-13: never over the field). */
export const ATTACK_TEXT = "Your castle is under attack! (click the arrow or C)";

export default function castle(c: GameCtx, opts: CastleOpts = {}): GameClient {
  // the castles are Tower Defense's (owner), rendered in 3D offscreen (loaded on demand; plain squares until then)
  let sprites: CastleSprites | null = null;
  let destroyed = false;
  import("./castleSprite").then(({ CastleSprites }) => { if (!destroyed) sprites = new CastleSprites(); }).catch(() => { /* squares stay */ });
  // the armies are monsters from the art package (owner: "real monsters"), 3D too; 2D markers until they've loaded
  let monsters: CastleUnits | null = null;
  import("./castleUnits").then(({ CastleUnits, useBattleLods }) => { if (!destroyed) monsters = new CastleUnits(useBattleLods(location.search)); /* battle LODs (OW13) */ }).catch(() => { /* markers stay */ });
  let lastFrame = 0;
  // the buildings are Castle Kit towers (owner: "real towers"), baked once per kind and team
  let towers: CastleBuildings | null = null;
  import("./castleBuildings").then(({ CastleBuildings }) => { if (!destroyed) towers = new CastleBuildings(); }).catch(() => { /* squares stay */ });
  // landmarks beside the lane (art step 6): one baked sprite atlas on the ground layer, culled
  let landmarks: CastleLandmarks | null = null;
  import("./castleLandmarks").then(({ CastleLandmarks }) => { if (!destroyed) landmarks = new CastleLandmarks(); }).catch(() => { /* bare grass */ });
  const snaps = new Snapshots<any>(130);
  let sortedFor: any[] | null = null, sorted: any[] = []; // the buildings back to front, sorted once a snapshot
  let mapStep: number = STEPS[STEPS.length - 1]; // the buildings' composite size on the map now (P4)
  // U7: each team's buildings drawn into one cached canvas (redrawn on a list / damage / level / zoom step change)
  type Layer = { cv: HTMLCanvasElement | null; st: LayerState | null; x: number; y: number; w: number; h: number };
  const blayers: Layer[] = [0, 1].map(() => ({ cv: null, st: null, x: 0, y: 0, w: 0, h: 0 }));
  const sigs = ["", ""];
  // U10: the slot grid, one cached path for the area (drawn only while a building is picked)
  let gridPath: Path2D | null = null, gridAt = "";
  // P8: the units' WebGL canvas is a DOM layer (clipped to the view) between the 2D ground/buildings (c.canvas) and a
  // 2D overlay (bars, strikes, breath, effects, HUD text): no per-frame copy of the GL image into the 2D canvas
  const layers = document.createElement("div");
  layers.style.cssText = "position:absolute;left:0;right:0;top:0;height:100%;pointer-events:none;overflow:hidden";
  const unitClip = document.createElement("div");
  unitClip.style.cssText = "position:absolute;overflow:hidden;pointer-events:none;display:none";
  const over = document.createElement("canvas");
  over.style.pointerEvents = "none";
  layers.append(unitClip, over);
  c.canvas.after(layers);
  const o2 = over.getContext("2d")!;
  let clipAt = "", unitAt = "";
  const drawPool = new Pool<UnitDraw>(() => ({ id: 0, kind: "", tm: 0, x: 0, y: 0, fight: false })); // reused (P8)
  const aims = new Aims(); // whom each fighting unit faces (forward only, plan "Feedback 2026-12-12" step 1)
  const rowBlend = new RowBlender(); // the units blended between snapshots, rows reused (heap)
  const paceLimit = new PaceLimiter(); // CQ2: never drawn faster than 1.05 x walking speed
  let teamFor: any = null, TEAM: string[] = [], boardFor: any = null, board: { name: string; color: string; me: boolean }[] = [];
  const health = [1, 1]; // the castles' health 0..1 this frame (reused)
  let f: Fit | null = null;
  let stat: any = null;
  const blist = new BuildingList(); // the building list this socket holds (castleSnap.ts)
  let sel: string | null = null;
  let striking = false;
  // owner 2026-12-11 "all placed buildings should be upgradable": click one of yours (or U over it) to pick it: its level
  // in the panel and the upgrade popover open on it (memory "shop is a popover")
  let picked: number | null = null;
  let viewing: number | null = null; // someone else's building, clicked: its level in the panel (owner 2026-12-12)
  const fx: Fx[] = [];
  // the level-up moment (castleDust.ts): a pooled dust puff and the building settling as its new look swaps in
  const dust = new DustPool();
  const settles: { x: number; y: number; t0: number }[] = [];
  const arrows: Arrow[] = []; // archers' and arrow towers' shots in flight (arrowFx.ts), never a beam
  // the Harpy's shriek (plan step 3a; castleShriek.ts): pooled pale ripples, its attack clip while it shrieks, and the
  // ringing cue over every unit the snapshot marks slowed
  const ripples = new ShriekRipples(), shrieking = new ShriekClips();
  const voice = new ShriekVoice(); // its screech (art step 11): on-screen Harpies only, ≤ 1 per 0.5 s, ≤ 2 at once
  const slowedNow: any[][] = [];
  // dragon breath: a cone of fire from the Fire Dragon's mouth (it flies, so the mouth is above its ground spot)
  const breaths: { id: number; x: number; y: number; x2: number; y2: number; t0: number }[] = [];
  let breathId = 0;
  const BREATH_LIFE = 650;
  /** With the monsters' 3D layer up, breaths are Tower Defense's flame jets and ground fire (breathFx.ts); the
   *  painted cone below is only the fallback until it loads. */
  function breaths3d(now: number) {
    for (let i = breaths.length - 1; i >= 0; i--) if (now - breaths[i].t0 >= BREATH_LIFE * 1.6) breaths.splice(i, 1);
    // the jet starts where the mouth shows on the ground plane (the overlay maps world x/y to the 3D ground)
    return breaths.map((b) => ({ id: b.id, x: b.x, z: b.y, x2: b.x2, z2: b.y2, frost: false, p: (now - b.t0) / (BREATH_LIFE * 1.6), r: 40 }));
  }
  function drawBreaths(g2: CanvasRenderingContext2D, now: number) {
    if (monsters?.ready) return; // drawn in 3D
    for (let i = breaths.length - 1; i >= 0; i--) {
      const b = breaths[i], p = (now - b.t0) / BREATH_LIFE;
      if (p >= 1) { breaths.splice(i, 1); continue; }
      const a = Math.atan2(b.y2 - b.y, b.x2 - b.x), len = Math.hypot(b.x2 - b.x, b.y2 - b.y);
      const reach = len * Math.min(1, p * 3), spread = 0.32, fade = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
      const tip = (k: number) => [b.x + Math.cos(a + k * spread) * reach, b.y + Math.sin(a + k * spread) * reach];
      const grad = g2.createLinearGradient(b.x, b.y, b.x + Math.cos(a) * reach, b.y + Math.sin(a) * reach);
      grad.addColorStop(0, `rgba(255,250,210,${fade})`); grad.addColorStop(0.35, `rgba(255,170,40,${0.95 * fade})`); grad.addColorStop(1, `rgba(200,40,10,${0.7 * fade})`);
      g2.fillStyle = grad;
      g2.beginPath(); g2.moveTo(b.x, b.y);
      for (let k = -1; k <= 1.001; k += 0.25) { const [x, y] = tip(k); const j = Math.sin(now / 40 + k * 9) * 4; g2.lineTo(x + j, y - j); }
      g2.closePath(); g2.fill();
      for (let k = 0; k < 14; k++) { // embers along the cone
        const t = ((k * 0.137 + now / 500) % 1) * reach / Math.max(1, len), off = Math.sin(k * 7.3) * spread * t * len;
        const x = b.x + Math.cos(a) * t * len - Math.sin(a) * off, y = b.y + Math.sin(a) * t * len + Math.cos(a) * off;
        g2.fillStyle = `rgba(255,${120 + (k % 5) * 25},20,${fade})`;
        g2.beginPath(); g2.arc(x, y, 3, 0, Math.PI * 2); g2.fill();
      }
      if (p > 0.3) { // where it lands
        const r = 46, glow = g2.createRadialGradient(b.x2, b.y2, 2, b.x2, b.y2, r);
        glow.addColorStop(0, `rgba(255,140,30,${0.7 * fade})`); glow.addColorStop(1, "rgba(0,0,0,0)");
        g2.fillStyle = glow; g2.beginPath(); g2.arc(b.x2, b.y2, r, 0, Math.PI * 2); g2.fill();
      }
    }
  }
  // the Troll's club sweeps (no new art: the smash clip plus an arc of dust swept through everyone it hits)
  const sweeps: { x: number; y: number; x2: number; y2: number; r: number; t0: number }[] = [];
  function drawSweeps(g2: CanvasRenderingContext2D, now: number) {
    for (let i = sweeps.length - 1; i >= 0; i--) {
      const w = sweeps[i], p = (now - w.t0) / SWEEP_LIFE;
      if (p >= 1) { sweeps.splice(i, 1); continue; }
      const a = sweepArc(w.x, w.y, w.x2, w.y2, w.r, p), st = sweepStyle(p);
      g2.save();
      g2.lineCap = "round";
      g2.strokeStyle = st.color; g2.lineWidth = st.width; // one stroke per sweep: dark dust that reads on the road
      g2.beginPath(); g2.arc(a.cx, a.cy, a.r, a.a0, a.a1); g2.stroke();
      g2.restore();
    }
  }
  const mouse = { x: -1, y: -1, shift: false };
  // the HUD's bar holds actions only (owner 2026-12-12: "the shop never lives in the hud on any game. ever ... you may
  // never, ever sell anything out of the hud"): Build (B) opens the Build popover, every building visible at once (owner:
  // "a pallette with every single option visible"), and the Rescue Strike. There is no shop building: always open-able.
  // the big map scrolls (brief "Big map"): Follow (default) keeps your castle centred; Manual pans by arrows, the
  // screen edge or a drag; panning by hand switches to Manual; C (or the HUD button) toggles
  // H / M / E (and the three buttons right of the toggle) jump to your castle, the middle, the enemy castle (plan
  // "Feedback 2026-12-12: a map five screens long" step 4): H is Follow, M / E switch to Manual centred there
  const jumpTo = (spot: JumpSpot) => {
    const g = snaps.latest();
    if (!g || !view || !f) return;
    const home = spot === "home" && !!g.me; // a spectator's "home" is the left castle, in Manual
    hud.setCamera(home ? "follow" : "manual");
    pan.vel = 0;
    startJump(jump, spot, cam.x, jumpX(spot, g)); // centred on the spot (never clamped: the border shows past the ends)
  };
  const hud = new Hud(c, { game: "castle-squabble", camera: "follow", // the shared HUD
    jumps: JUMP_SPOTS.map((k) => ({ key: k, hot: k[0].toUpperCase(), title: JUMP_TITLE[k], svg: JUMP_ICON[k], onClick: () => jumpTo(k) })) }); // (hud.ts): coins on top, the selection below
  const cmd = c.role === "player" ? hud.bar : null;
  // the upgrade popover (castleLevel.ts UPGRADE_SHOP): "one" = the picked building, "all" = every one of yours of its kind
  const shop = c.role === "player" ? new Shop(c.hud, UPGRADE_SHOP, "castle-squabble", (key) => {
    const g = snaps.latest(), pk = picked != null ? g?.b?.find((r: any) => r[0] === picked && r[7]) : null;
    if (!pk || !g?.me) return;
    const ids = key === "all" ? upgradeAllIds(g.b, pk[1], g.me.gold, stat?.upgrade) : [pk[0]];
    for (const id of ids) c.send({ act: "upgrade", id });
  }, (key) => { // the building's "Sell <n>g" chip (feedback 2026-12-19 step 4; never on Banks): sold once, popover shut
    const g = snaps.latest(), pk = picked != null ? g?.b?.find((r: any) => r[0] === picked && r[7]) : null;
    if (key !== "one" || !pk || rowSell(pk) === undefined) return;
    c.send({ act: "sell", id: pk[0] });
    picked = null; shop?.close(); refresh();
  }) : null;
  let notice: { text: string; t: number } | null = null; // a refused sell's reason, shown in the HUD hint row
  // the Build popover: a click on a building picks it to place (the popover shuts so the grid is clear)
  const build = c.role === "player" ? new Shop(c.hud, BUILD_SHOP, "castle-squabble-build", (k) => {
    sel = k; striking = false; build?.close(); refresh();
  }) : null;
  /** "build": opens/shuts the Build popover. A building id: opens the upgrade popover on it; the same one again, or
   *  null, shuts it. Only one popover is open at a time. */
  const toggleShop = (id: number | "build" | null) => {
    if (!shop || !build) return;
    if (id === "build") {
      if (build.isOpen) build.close();
      else { shop.close(); picked = null; build.open(); }
    } else if (id == null || (shop.isOpen && id === picked)) { shop.close(); build.close(); picked = null; }
    else { build.close(); picked = id; shop.open(); }
    refresh();
  };
  const cam = { x: 0, y: 0, set: false };
  const jump = newJump(), pan = { vel: 0 }; // M9: reused every frame
  let front: FrontTracker | null = null; // your front's edge marker (G5), made once your team is known
  const place = newPlace();
  const flies = (k: string) => !!stat?.units?.[k]?.fly;
  let forcedFront = null as { state: FrontState; x: number } | null; // review screenshots only (opts.hooks)
  let view: View | null = null;
  const keys = new Set<string>();
  let drag: { x: number; y: number; cx: number; cy: number; moved: boolean; button: number } | null = null;
  const alert = new CastleAlert();
  let attackShown = false;
  let arrowAt: { x: number; y: number } | null = null;
  const manual = () => hud.setCamera("manual");
  /** Is my castle on screen right now? */
  const homeVisible = (g: any) => !!(g?.me && f && view && onScreen(f, view, g.cx[g.me.tm], g.cyy, g.cr));
  let built = false;

  function buildPanel() {
    if (!stat || built || !cmd) return;
    built = true;
    cmd.setTiles([{ key: "build", hot: BUILD_SHOP.key.toUpperCase(), label: "Build", icon: "🔨",
      desc: `the Build menu: pick a building (${PICK_KEYS}), then click your build grid`, onClick: () => toggleShop("build") },
    { key: "strike", hot: "R", label: "Rescue Strike", icon: "☄", desc: "once per game · near your castle", onClick: () => { striking = !striking; sel = null; refresh(); } }]);
  }

  /** The server's tower and damage table for the info text (castle.py static). */
  const info = (): InfoCtx => ({ tower: stat?.tower, matrix: stat?.matrix });
  /** What a building costs me now (the Arrow Tower's price rises with each one I own: me.prices). */
  const price = (k: string, g: any) => priceOf(k, stat.buildings[k], g?.me?.prices);

  function refresh() {
    if (!cmd || !stat) return;
    const g = snaps.latest();
    const gold = g?.me?.gold ?? 0;
    const mine = g?.me ? g.board?.find((r: any) => r.id === g.me.id)?.c ?? g.me.tm : 0; // your colour
    const owned: Record<string, number> = {};
    for (const r of g?.b ?? []) if (r[7]) owned[r[1]] = (owned[r[1]] ?? 0) + 1;
    const kinds: Record<string, { label: string; cost: number; desc: string; owned: number }> = {};
    for (const k of ORDER) {
      const b = stat.buildings[k];
      kinds[k] = { label: b.label, cost: price(k, g), desc: buildingText(k, b, b.unit ? stat.units[b.unit] : null, info()), owned: owned[k] ?? 0 };
      const img = towers?.ready && g?.me ? towers.sprite(k, mine, mapStep)?.img ?? null : null; // (at the map's size: one composite each; the popover crops)
      if (img) build?.picture(k, img);
    }
    build?.update(buildItems(kinds), gold);
    cmd.update("build", { on: !!build?.isOpen || !!sel, ready: true });
    cmd.update("strike", { cost: g?.me?.strike ? "" : "used", disabled: !g?.me?.strike, on: striking });
    if (!g?.me) return;
    hud.resources([{ key: "coins", icon: "💰", value: g.me.gold, rate: `+${g.me.inc} / 10s`, title: `next income in ${Math.ceil(g.income_in)}s` }]);
    const b = sel ? stat.buildings[sel] : null;
    const pk = picked != null ? g.b?.find((r: any) => r[0] === picked && r[7]) : null;
    if (picked != null && !pk && g.b) { picked = null; shop?.close(); } // sold or razed
    if (pk) shop?.update(upgradeItems(stat.buildings[pk[1]], pk[1], rowLevel(pk),
      g.b.filter((r: any) => r[7] && r[1] === pk[1]).map(rowLevel), stat.upgrade, rowSell(pk)), gold);
    if (pk && !sel && !striking) { hud.select(upgradeInfo(stat.buildings[pk[1]], pk[1], rowLevel(pk), gold, stat.upgrade)); return; }
    const vw = viewing != null ? g.b?.find((r: any) => r[0] === viewing && !r[7]) : null;
    if (viewing != null && !vw && g.b) viewing = null; // razed or sold
    if (vw && !sel && !striking) { hud.select(otherInfo(stat.buildings[vw[1]], vw[1], rowLevel(vw), vw[2] === g.me.tm, stat.upgrade)); return; }
    hud.select(b && sel ? buildingInfo(sel, b, b.unit ? stat.units[b.unit] : null, price(sel, g), info())
      : striking ? { title: "Rescue Strike", hint: "click near your castle" }
      : { title: `${TEAM_NAME[g.me.tm]} castle`, text: castleGunText(stat?.gun, stat?.gun_bounty, stat?.bounty_scale), rows: [["Next income", `${Math.ceil(g.income_in)}s`], ["Rescue Strike", g.me.strike ? "ready" : "used"]] });
    hud.afford(g.me.gold, ORDER.map((k) => ({ label: stat.buildings[k].label, cost: price(k, g), how: `press ${HOTKEYS[k]}, or B (Build) and click it, then your build grid` })));
  }

  const kd = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === "INPUT") return;
    if (e.key.startsWith("Arrow")) { keys.add(e.key); jump.active = false; manual(); e.preventDefault(); return; }
    const spot = !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey ? jumpForKey(e.key) : null;
    if (spot) { jumpTo(spot); return; }
    if (c.role !== "player") return;
    const pick = kindForKey(e.key);
    if (pick) { sel = sel === pick ? null : pick; striking = false; refresh(); }
    if (e.key.toLowerCase() === "r") { striking = !striking; sel = null; refresh(); }
    if (e.key.toLowerCase() === BUILD_SHOP.key) toggleShop("build");
    if (e.key === "Escape") { if (shop?.isOpen || build?.isOpen) { toggleShop(null); return; } sel = null; striking = false; picked = null; viewing = null; refresh(); }
    if (e.key.toLowerCase() === "u") { // the upgrade popover on your building under the pointer (else the picked one)
      const g = snaps.latest();
      toggleShop((g?.me && f ? mineAt(g, toWorld(f, mouse.x, mouse.y))?.[0] : null) ?? picked);
    }
  };
  const ku = (e: KeyboardEvent) => { keys.delete(e.key); };
  const mm = (e: PointerEvent) => {
    const r = c.canvas.getBoundingClientRect();
    mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; mouse.shift = e.shiftKey;
    if (drag && f) { // drag pans (left button with nothing picked, or the middle button)
      const dx = mouse.x - drag.x, dy = mouse.y - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) > 6) { drag.moved = true; jump.active = false; manual(); }
      if (drag.moved) cam.x = drag.cx - dx / f.s; // sideways only: the whole height is always on screen
    }
  };
  /** Your building whose slot holds world point p, if any. */
  const mineAt = (g: any, p: { x: number; y: number }) =>
    g.b?.find((b: any) => b[7] && Math.abs(b[4] - p.x) < g.cell / 2 && Math.abs(b[5] - p.y) < g.cell / 2) ?? null;
  /** Anyone's building whose slot holds world point p, if any. */
  const anyAt = (g: any, p: { x: number; y: number }) =>
    g.b?.find((b: any) => Math.abs(b[4] - p.x) < g.cell / 2 && Math.abs(b[5] - p.y) < g.cell / 2) ?? null;
  const mu = () => {
    // a left click (no drag) with nothing picked on the bar: the upgrade popover on your building there (elsewhere: shut)
    const click = drag && !drag.moved && drag.button === 0;
    drag = null;
    const g = snaps.latest();
    if (!click || !g?.me || !f || sel || striking) return;
    const p = toWorld(f, mouse.x, mouse.y), b = mineAt(g, p), o = b ? null : anyAt(g, p);
    viewing = o ? (viewing === o[0] ? null : o[0]) : null; // someone else's: its level in the panel, no popover
    if (b || shop?.isOpen || build?.isOpen) toggleShop(b ? b[0] : null);
    else refresh();
  };
  const ml = () => { mouse.x = mouse.y = -1; };
  const zoneOf = (g: any): Zone => ({ x0: g.zx[g.me.tm], y0: g.zy, w: g.cols * g.cell, h: g.rows * g.cell, cell: g.cell,
    castle: { x: g.cx[g.me.tm], y: g.cyy, r: g.cr } });
  const spotAt = (g: any, wx: number, wy: number) => placeAt(zoneOf(g),
    g.b.filter((b: any) => b[2] === g.me.tm).map((b: any) => [b[4], b[5]] as [number, number]), wx, wy);
  /** My colour index (the board's), for the ghost. */
  const myColor = (g: any) => g.board?.find((r: any) => r.id === g.me.id)?.c ?? g.me.tm;

  /** Draw team `tm`'s buildings into its layer canvas at `scale` px per world unit (U7). Sprites not made yet draw as
   *  squares and leave the layer incomplete: it is drawn again next frame. */
  function drawLayer(L: Layer, tm: number, scale: number, step: number, bakedAt: number, now: number) {
    let complete = !!towers?.ready;
    const rows = sorted.filter((r: any) => r[2] === tm);
    // asked for grouped by (kind, level) first, so a bake serves all its colours before it is dropped (BASE_CAP)
    const got = new Map<any, ReturnType<NonNullable<typeof towers>["sprite"]>>();
    for (const r of [...rows].sort(byKindLevel)) {
      const [, kind, , col] = r, lvl = rowLevel(r);
      const sp = towers?.sprite(kind, col, step, lvl) ?? null;
      got.set(r, sp);
    }
    const items = rows.map((r: any) => {
      const [, , , , x, y] = r;
      const lvl = rowLevel(r);
      const sp = got.get(r) ?? null;
      if (!sp || (sp as any).step !== step || (sp.lvl ?? 1) !== lvl) complete = false; // (a stand-in: drawn again)
      const q = g0 - 8;
      const box: [number, number, number, number] = sp
        ? [x - bakedAt / 2 + sp.x0 * bakedAt, y - bakedAt / 2 + sp.y0 * bakedAt, sp.w * bakedAt, sp.h * bakedAt]
        : [x - q / 2, y - q / 2, q + 5, q + 5];
      return { r, sp, box };
    });
    const bb = layerBounds(items, (it) => it.box);
    L.st = { sig: sigs[tm], scale, complete, t: now };
    if (!bb) { L.w = 0; return; }
    const cv = L.cv ??= document.createElement("canvas");
    const cw = Math.max(1, Math.ceil(bb[2] * scale) + 2), ch = Math.max(1, Math.ceil(bb[3] * scale) + 2);
    const lg = cv.getContext("2d")!;
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; } // (a resize clears it)
    else { lg.setTransform(1, 0, 0, 1, 0, 0); lg.clearRect(0, 0, cw, ch); }
    lg.setTransform(scale, 0, 0, scale, -bb[0] * scale, -bb[1] * scale);
    lg.imageSmoothingQuality = "high";
    for (const { r, sp, box } of items) {
      if (sp) lg.drawImage(sp.img, box[0], box[1], box[2], box[3]);
      else squareBuilding(lg, r[1], TEAM[tm], r[3], r[4], r[5], g0 - 8);
    }
    L.x = bb[0]; L.y = bb[1]; L.w = cv.width / scale; L.h = cv.height / scale;
  }
  let g0 = 75; // the snapshot's cell (the fallback squares' size)
  if (opts.hooks) (window as any).__castleCam = { // review screenshots (bench page): jumps, a forced marker / alert
    jump: jumpTo,
    front: (state: FrontState | null, x = 0) => { forcedFront = state ? { state, x } : null; },
    alert: () => alert.hit(performance.now() / 1000, false),
    cam: () => ({ x: cam.x, mode: hud.cameraMode, jumping: jump.active, w: view && f ? view.w / f.s : 0 }),
    landmarks: () => landmarks?.drawn ?? -1, // landmarks drawn last frame (review shots, bench)
    // review shots: the camera to world x (Manual), and where the world is on the page (css px = ox + x s, oy + y s)
    goto: (x: number) => { hud.setCamera("manual"); jump.active = false; pan.vel = 0; cam.x = x; },
    world: () => f && { ox: f.ox, oy: f.oy, s: f.s, left: c.canvas.getBoundingClientRect().left, top: c.canvas.getBoundingClientRect().top },
    marker: () => ({ x: place.x, y: place.y, side: place.side, alpha: front?.alpha ?? 0, state: front?.state }),
  };
  const md = (e: PointerEvent) => {
    mm(e);
    if (arrowAt && Math.hypot(mouse.x - arrowAt.x, mouse.y - arrowAt.y) < 40) { jumpTo("home"); return; } // jump home
    if (e.button === 1 || (e.button === 0 && !sel && !striking && !e.shiftKey)) {
      drag = { x: mouse.x, y: mouse.y, cx: cam.x, cy: cam.y, moved: false, button: e.button };
      if (e.button === 1) { e.preventDefault(); return; }
    }
    const g = snaps.latest();
    if (!g?.me || !f) return;
    if (e.button === 2) { sel = null; striking = false; picked = null; viewing = null; shop?.close(); build?.close(); refresh(); return; }
    if (view && (mouse.x < view.left || mouse.x > view.left + view.w)) return; // a click on the dark side bars
    const p = toWorld(f, mouse.x, mouse.y);
    if (striking) {
      c.send({ act: "strike", x: Math.round(p.x), y: Math.round(p.y) });
      striking = false; refresh(); return;
    }
    if (e.shiftKey) {
      const b = g.b.find((b: any) => b[7] && Math.abs(b[4] - p.x) < g.cell / 2 && Math.abs(b[5] - p.y) < g.cell / 2);
      // a Bank too: the server refuses it and says why (the `nosell` event, into the hint row)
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

  /** The units' canvas in its clip box (the view) at (x, y) in the box (CSS px); styles only change when they do. */
  const placeUnits = (img: HTMLCanvasElement, v: View, x: number, y: number) => {
    if (img.parentElement !== unitClip) {
      Object.assign(img.style, { position: "absolute", left: "0", top: "0", right: "auto", bottom: "auto", pointerEvents: "none" });
      unitClip.append(img);
    }
    const ca = `${v.left},${v.top},${v.w},${v.h}`;
    if (ca !== clipAt) {
      clipAt = ca;
      Object.assign(unitClip.style, { left: `${v.left}px`, top: `${v.top}px`, width: `${v.w}px`, height: `${v.h}px` });
    }
    const ua = `translate(${x.toFixed(2)}px,${y.toFixed(2)}px)`;
    if (ua !== unitAt) { unitAt = ua; img.style.transform = ua; }
  };

  return {
    notice: hud.notice, // every toast and arcade notice goes to the HUD message line, never over the field
    state(g, events, s, now) {
      const t0 = pnow();
      if (s) { stat = s; setGait(s); buildPanel(); } // the units' walking speeds (castle.py static)
      g.b = blist.merge(g); // U5: the list comes only when it changed, hp as `bh`
      g.u = decodeUnits(g.u, stat?.ukinds); // U5: units as a flat int list
      aims.update(g.u, events);
      snaps.push(g, now);
      refresh();
      for (const e of events) {
        if (e.k === "shot" && e.a === "fire") { // the Fire Dragon breathes on its target (owner: "neither ... are breathing anything")
          breaths.push({ id: ++breathId, x: e.x, y: e.y - MOUTH, x2: e.x2, y2: e.y2, t0: now });
          play("whoosh1|whoosh2|whoosh3", { vol: 0.3, gap: 0.15 });
        } else if (e.k === "shot" && e.a === "siege" && monsters?.fired(e.x, e.y, e.x2, e.y2)) {
          play("thud1|thud2", { vol: 0.25, gap: 0.2 }); // a Catapult Wagon's boulder (drawn in 3D: no line)
        } else if (e.k === "shot" && ARROW_WEAPONS.has(e.a)) {
          arrows.push(newArrow(e.x, e.y, e.x2, e.y2, now));
        } else if (e.k === "nosell") { // a refused sell (a Bank): the reason goes to the HUD hint row, not the field
          if (typeof e.why === "string") notice = { text: e.why, t: now };
        } else if (e.k === "shot" && e.gun) { // the castle gun's shell (its splash ring only if static `gun` splashes)
          fx.push(...gunShotFx(e, now, stat?.gun));
          play("thud1|thud2", { vol: 0.2, gap: 0.2 });
        } else if (e.k === "shot") {
          fx.push({ kind: "line", x: e.x, y: e.y, x2: e.x2, y2: e.y2, t0: now, life: 160, color: SHOT[e.a] || "#fff" });
          if (e.a === "siege") play("thud1|thud2", { vol: 0.25, gap: 0.2 });
          else if (e.a === "magic") play("magic", { vol: 0.12, gap: 0.15 });
        } else if (e.k === "swing") {
          play("ratchet", { vol: 0.05, gap: 0.25 });
          // the Troll's club sweeps through the crowd round its target (castle.py sends the splash r): a dust arc
          if (e.r && e.x2 != null) sweeps.push({ x: e.x, y: e.y, x2: e.x2, y2: e.y2, r: e.r, t0: now });
        }
        else if (e.k === "shriek") {
          ripples.add(e.x, e.y, e.r, now + SHRIEK_SCREAM_MS); if (e.id != null) shrieking.start(e.id, now);
          if (voice.allow(now, !!(f && view && onScreen(f, view, e.x, e.y - HARPY_HEAD))))
            play(SHRIEK_VOICE, { vol: SHRIEK_VOICE_VOL, gap: 0, delay: SHRIEK_SCREAM_MS / 1000, exact: true }); // on the scream frame
        }
        else if (e.k === "die") { if (e.id != null) monsters?.died(e.id, e.kind); fx.push({ kind: "burst", x: e.x, y: e.y, t0: now, life: 400, color: "#ddd" }); play("groan1|groan2", { vol: 0.12, gap: 0.3 }); }
        // the level-up moment (castleDust.ts): a dust puff from the building's base and the building settling;
        // castleBench.ts fires 2 a second so the bench measures it
        else if (e.k === "upgrade") {
          play("wrench", { vol: 0.35 });
          const cell = g0 + 8;
          dust.puff(e.x, e.y + cell * 0.36, cell * 0.85, cell);
          if (settles.length < 16) settles.push({ x: e.x, y: e.y, t0: now });
        }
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
      // kill gold (owner 2026-12-11): "+6" floats up from each kill that paid you, a coin clink, the coin counter glows
      const pops = goldPops(events, g.me?.id, g.me?.tm);
      for (const p of pops) fx.push({ kind: "text", x: p.x, y: p.y, t0: now, life: p.big ? 1400 : 1000, color: "#f0cd72", text: p.text, size: p.big ? 22 : 15 });
      if (pops.length) { play("chips1|chips2", { vol: 0.18, gap: 0.25 }); hud.pulse("coins"); }
      perfAdd("logic", t0);
    },
    frame(now) {
      const tFrame = pnow();
      let t0 = tFrame;
      hud.fit();
      const cv = canvasSize(c.canvas); // cached by main.ts's ResizeObserver: no layout read per frame (CTO D7)
      shop?.fit(cv[0], cv[1], hud.bottomH);
      build?.fit(cv[0], cv[1], hud.bottomH);
      perfAdd("ui", t0);
      t0 = pnow();
      const [w, h] = sizeCanvas(c.canvas, c.g2);
      let g2 = c.g2; // the ground and buildings; the overlay (o2) after the units' layer
      g2.fillStyle = "#11161b"; g2.fillRect(0, 0, w, h);
      const cs = c.canvas.style; // the HUD moves the canvas below its top bar and above the command bar: match it
      const lt = cs.top || "0px", lh = cs.height || "100%";
      if (layers.style.top !== lt || layers.style.height !== lh) { layers.style.top = lt; layers.style.height = lh; }
      sizeCanvas(over, o2);
      o2.clearRect(0, 0, w, h);
      perfAdd("canvas2d", t0);
      t0 = pnow();
      const pair = snaps.pair(now);
      if (!pair) return;
      const [a, b, t] = pair;
      const g = b;
      if (teamFor !== g) { teamFor = g; TEAM = teamOf(g); } // once a snapshot
      health[0] = g.castle[0] / g.cmax; health[1] = g.castle[1] / g.cmax;
      // the camera: the map's full height across the whole canvas width (owner 2026-12-11: no unused space); it
      // scrolls sideways only (owner 2026-12-09: "the map should not be vertically scrollable")
      const fit = opts.fitAll ? fitAll(viewRect(w, h, g.me ? g.me.tm : null), g.w, g.h)
        : fitView(viewRect(w, h, g.me ? g.me.tm : null), g.w, g.h);
      const v = view = fit.v;
      const s = fit.s;
      const camDt = lastFrame ? Math.min(0.1, (now - lastFrame) / 1000) : 0;
      hud.cameraAvailable(worldBiggerThanScreen(g.w, g.h, s, v.w, v.h));
      const [hx] = followTarget(g);
      if (!cam.set) { cam.x = hx; cam.set = true; }
      // C pressed mid-jump (a player's Home jump is Follow, the others Manual): the jump gives way
      if (jump.active && g.me && (jump.spot === "home") !== (hud.cameraMode === "follow")) jump.active = false;
      if (jump.active) cam.x = stepJump(jump, camDt); // H / M / E: eased, <= 0.6 s, no cut
      else if (hud.cameraMode === "follow") cam.x = follow(cam.x, hx, camDt);
      else cam.x += panStep(pan, panDir(keys, mouse, v, !!drag), v, s, camDt); // arrows and edge: 1 screen/s (Manual only)
      // Follow never clamps (owner: your castle stays centred, the landscape border fills past the map's ends); Manual
      // (arrows, edge, drag) stops only where the map would leave the screen
      if (!jump.active && hud.cameraMode === "manual") cam.x = panBoundX(cam.x, v, s, g);
      const at = cameraAt(cam.x, cam.y, v, s, g.w, g.h);
      cam.x = at.cx; cam.y = at.cy;
      f = at.f;
      hud.pressJump(pressedJump(g.me ? hud.cameraMode : "manual", cam.x, v, s, g, !g.me));
      perfAdd("logic", t0);
      t0 = pnow();
      g2.save();
      g2.beginPath(); g2.rect(v.left, v.top, v.w, v.h); g2.clip();
      g2.translate(f.ox, f.oy); g2.scale(f.s, f.s);
      // grass all round, a cobblestone battlefield between the castles (as in the owner's reference shots). M6: only
      // the visible part (the map is 5 screens long), patterns made once, the paving's edge shadow baked into two rings
      const gv = visible(f, v);
      const gr = grassRect(gv.x0, gv.x1, g.h); // the view, border included
      g2.fillStyle = grassFill(g2); g2.fillRect(gr.x, gr.y, gr.w, gr.h);
      const pr = pavingRect(g.cx[0], g.cx[1], g.cyy, gv.x0, gv.x1);
      if (pr) {
        g2.save();
        for (const sh of PAVE_SHADOW) {
          g2.fillStyle = `rgba(0,0,0,${sh.alpha})`;
          g2.beginPath(); g2.roundRect(pr.x - sh.grow, pr.y - sh.grow, pr.w + 2 * sh.grow, pr.h + 2 * sh.grow, pr.r.map((r) => r && r + sh.grow)); g2.fill();
        }
        g2.fillStyle = pavingFill(g2, f.s * Math.min(2, window.devicePixelRatio || 1)); // grey photo paving, mip level by zoom
        g2.beginPath(); g2.roundRect(pr.x, pr.y, pr.w, pr.h, pr.r); g2.fill();
        pavingTone(g2); // low-frequency light/dark patches: the texture's repeat doesn't show
        g2.restore();
      }
      // build zones: no fill (owner: the ground under buildings must match the ground round them), only your own edge;
      // the slot grid only while a building is picked (owner 2026-12-11: "snap all towers to a grid"; art brief step 1)
      if (g.me) {
        const tm = g.me.tm;
        g2.strokeStyle = "rgba(255,255,255,.25)"; g2.lineWidth = 2;
        g2.strokeRect(g.zx[tm], g.zy, g.cols * g.cell, g.rows * g.cell);
        if (sel) {
          const z = zoneOf(g), key = gridKey(z);
          if (key !== gridAt || !gridPath) {
            gridAt = key; gridPath = new Path2D();
            for (const [x1, y1, x2, y2] of gridLines(z)) { gridPath.moveTo(x1, y1); gridPath.lineTo(x2, y2); }
          }
          g2.strokeStyle = GRID_STYLE.line; g2.lineWidth = 1 / f.s; // 1 css px
          g2.stroke(gridPath);
        }
      }
      // landmarks beside the lane: on the ground, under the castles, buildings and units
      if (landmarks) landmarks.enabled = opts.landmarks !== false; // (the bench's landmarks-off rows: &landmarks=0)
      landmarks?.draw(g2, gv.x0, gv.x1, gv.y0, gv.y1, f.s * (window.devicePixelRatio || 1));
      perfAdd("canvas2d", t0);
      t0 = pnow();
      // castles
      const art = sprites ? sprites.render(health, spriteSize(g.cr) * f.s, now, TEAM) : null;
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
      perfAdd("castles", t0);
      t0 = pnow();
      if (g.me && striking) {
        g2.strokeStyle = "rgba(255,146,43,.7)"; g2.setLineDash([10, 8]); g2.lineWidth = 3;
        g2.beginPath(); g2.arc(g.cx[g.me.tm], g.cyy, g.me.reach, 0, Math.PI * 2); g2.stroke(); g2.setLineDash([]);
      }
      const bakedAt = imageUnits();
      const step = mapStep = bakeStep(bakedAt * f.s * Math.min(2, window.devicePixelRatio || 1)); // P4: composites sized to the screen
      if (sortedFor !== g.b) { // once a snapshot (P4): back to front, tall towers overlap the row behind
        sortedFor = g.b;
        sorted = [...g.b].sort((p: any, q: any) => p[5] - q[5]);
        towers?.inUse(g.b.map((r: any) => [r[1], r[3], rowLevel(r)] as [string, number, number]));
        sigs[0] = layerSig(g.b, 0); sigs[1] = layerSig(g.b, 1);
      }
      // U7: two cached layers, <= 2 drawImage a frame for every building (each in its owner's colour, shadow baked in)
      g0 = g.cell;
      const lscale = layerScale(f.s, window.devicePixelRatio);
      let layerMB = 0;
      for (const tm of [0, 1]) {
        const L = blayers[tm];
        if (layerNeedsRedraw(L.st, { sig: sigs[tm], scale: lscale }, now)) drawLayer(L, tm, lscale, step, bakedAt, now);
        if (L.cv && L.w > 0) {
          g2.drawImage(L.cv, L.x, L.y, L.w, L.h);
          layerMB += layerBytes(L.cv.width, L.cv.height) / 1048576;
        }
      }
      // a building that just levelled up settles: its sprite over the layer, 1.04x tall -> 1 over 0.25 s (from its base)
      for (let i = settles.length - 1; i >= 0; i--) {
        const st = settles[i], k = settleScale((now - st.t0) / 1000);
        if (k === 1 && now - st.t0 > 0) { settles.splice(i, 1); continue; }
        const r = sorted.find((q: any) => q[4] === st.x && q[5] === st.y);
        const sp = r ? towers?.sprite(r[1], r[3], step, rowLevel(r)) : null;
        if (!sp) continue;
        const x = st.x - bakedAt / 2 + sp.x0 * bakedAt, bottom = st.y - bakedAt / 2 + (sp.y0 + sp.h) * bakedAt, h = sp.h * bakedAt;
        g2.drawImage(sp.img, x, bottom - h * k, sp.w * bakedAt, h * k);
      }
      perfAdd("canvas2d", t0);
      t0 = pnow();
      const units = rowBlend.blend(a.u, b.u, t, 3, 4); // (reused rows: no per-frame garbage)
      const dt = lastFrame ? Math.min(0.1, (now - lastFrame) / 1000) : 0;
      lastFrame = now;
      // one pace on screen too (owner 2026-12-19, aafd4caa; CTO CQ2): a unit is drawn at most 1.05 x its walking speed
      // from where it was drawn last frame; a late snapshot makes it wait, a stall snaps it (never a sprint)
      paceLimit.begin();
      for (const r of units) {
        const p = paceLimit.step(r[0], r[3], r[4], unitSpeed(r[1]), dt);
        r[3] = p.x; r[4] = p.y;
      }
      paceLimit.sweep();
      drawPool.reset();
      for (const [id, kind, tm, x, y, hp, fight, lvl] of units) {
        if (!monsters?.has(kind)) continue;
        const d = drawPool.next();
        d.id = id; d.kind = kind; d.tm = tm; d.x = x; d.y = y; d.fight = !!fight; d.shriek = shrieking.active(id, now); d.hp = hp; d.col = TEAM[tm]; d.lvl = lvl;
        const aim = fight ? aims.get(id) : undefined;
        d.ax = aim ? aim.x : NaN; d.ay = aim ? aim.y : NaN;
      }
      perfAdd("logic", t0);
      t0 = pnow();
      for (const [, kind, tm, x, y, hp, , lvl] of units) {
        const k = kindScale(kind, lvl); // an upgraded building's monsters may be bigger (castleUnitTier.ts, capped per kind)
        // nothing under a monster (owner 11b9d402: "i did not ask for circles"; CQ8: the ring is deleted, not hidden)
        if (!monsters?.has(kind)) drawUnit(g2, kind, TEAM[tm], x, y, hp, k);
      }
      perfAdd("canvas2d", t0);
      t0 = pnow();
      if (monsters?.ready) { // (also with none alive: the fallen still lie there)
        const P = MONSTER_PAD;
        monsters.breaths = breaths3d(now);
        // only the part of the field on screen is rendered (the full 4000-wide map would be a huge offscreen canvas)
        const vis = visible(f, v), rx = Math.floor(vis.x0), ry = Math.floor(vis.y0);
        const rw = Math.ceil(v.w / f.s) + 1, rh = Math.ceil(v.h / f.s) + 1; // steady size: no canvas resize while panning
        const img = monsters.render(drawPool.items, [rw, rh], (rw + 2 * P) * f.s, (rh + 2 * P) * f.s, dt, [rx, ry]);
        if (img) placeUnits(img, v, f.ox + (rx - P) * f.s - v.left, f.oy + (ry - P) * f.s - v.top);
        unitClip.style.display = img ? "" : "none";
        t0 = pnow();
      }
      g2.restore(); // the rest goes over the units: the overlay, same view and camera
      g2 = o2;
      g2.save();
      g2.beginPath(); g2.rect(v.left, v.top, v.w, v.h); g2.clip();
      g2.translate(f.ox, f.oy); g2.scale(f.s, f.s);
      if (monsters?.ready) for (const d of drawPool.items) if (d.hp! < 1) bar(g2, d.x, d.y - 80 * kindScale(d.kind, d.lvl), 30, 5, d.hp!, "#51cf66");
      if (mouse.x >= 0 && !sel && !striking && !drag?.moved) { // hovering a unit shows its name and level
        const p = toWorld(f, mouse.x, mouse.y), u = unitUnder(drawPool.items, p.x, p.y);
        if (u) label(g2, unitLabel(u.kind, u.lvl), u.x, u.y - (CASTLE_ROSTER[u.kind]?.height ?? 80) * kindScale(u.kind, u.lvl) * 0.68 - 14 - (CASTLE_ROSTER[u.kind]?.altitude ?? 0) * 0.68, 13 / f.s, u.col ?? "#fff");
      }
      { // the buildings' bars (damaged ones only) and, shift held, the outline of the ones you can sell
        const q = g.cell - 8;
        for (const bd of sorted) {
          if (bd[6] < 1) bar(g2, bd[4], bd[5] + q / 2 + 4, q - 8, 4, bd[6], "#51cf66");
          if (rowSell(bd) !== undefined && mouse.shift) { g2.strokeStyle = "#ff6b6b"; g2.lineWidth = 2; g2.strokeRect(bd[4] - q / 2, bd[5] - q / 2, q, q); }
          else if (bd[0] === picked || bd[0] === viewing) { g2.strokeStyle = "#ffd166"; g2.lineWidth = 2; g2.strokeRect(bd[4] - q / 2, bd[5] - q / 2, q, q); }
        }
      }
      for (const [x, y, left] of g.strikes) {
        g2.strokeStyle = "#ff922b"; g2.lineWidth = 4;
        g2.beginPath(); g2.arc(x, y, 170 * (1 - left / 0.8), 0, Math.PI * 2); g2.stroke();
      }
      // ghost (art brief step 1): the real building in your colour, snapped to the slot, translucent; an invalid spot
      // (taken, outside your area, too dear) desaturated and fainter, its slot outlined muted brick red
      if (g.me && sel && stat && mouse.x >= 0) {
        const p = toWorld(f, mouse.x, mouse.y);
        const spot = spotAt(g, p.x, p.y);
        const ok = spot.ok && g.me.gold >= price(sel, g);
        const sp = towers?.ready ? towers.sprite(sel, myColor(g), step) : null;
        g2.save();
        g2.globalAlpha = ok ? GRID_STYLE.ghost : GRID_STYLE.ghostBad;
        if (!ok) g2.filter = "grayscale(1)";
        if (sp) g2.drawImage(sp.img, spot.x - bakedAt / 2 + sp.x0 * bakedAt, spot.y - bakedAt / 2 + sp.y0 * bakedAt, sp.w * bakedAt, sp.h * bakedAt);
        else { g2.fillStyle = "#ddd3c4"; g2.fillRect(spot.x - g.cell / 2 + 4, spot.y - g.cell / 2 + 4, g.cell - 8, g.cell - 8); }
        g2.restore();
        if (spot.slot) {
          g2.strokeStyle = ok ? GRID_STYLE.hover : GRID_STYLE.bad; g2.lineWidth = 1 / f.s;
          g2.strokeRect(spot.x - g.cell / 2, spot.y - g.cell / 2, g.cell, g.cell);
        }
      }
      perfAdd("canvas2d", t0);
      t0 = pnow();
      drawBreaths(g2, now);
      drawSweeps(g2, now);
      drawArrows(g2, arrows, now);
      ripples.draw(g2, now, f.s);
      if (slowedRows(units, slowedNow).length) { // the slowed cue over each rattled unit's head (one style set)
        g2.save(); g2.strokeStyle = CUE_COLOR; g2.lineWidth = 1.5 / f.s;
        for (const r of slowedNow) drawSlowedCue(g2, r[3], r[4], now, f.s, kindScale(r[1], r[7]));
        g2.restore();
      }
      dust.update(dt);
      dust.draw(g2);
      drawFx(g2, fx, now, f.s);
      g2.restore();
      perfAdd("fx", t0);
      t0 = pnow();
      // your castle is under attack while you look elsewhere: a banner and an arrow at the edge (click it or C: home)
      alert.update(now / 1000, homeVisible(g));
      arrowAt = null;
      // the words go on the HUD message line (rust), once per alert; the edge arrow stays at the view's edge
      const attacked = alert.active && !!g.me;
      if (attacked !== attackShown) {
        attackShown = attacked;
        if (attacked) hud.message(ATTACK_TEXT, "warn", "attack");
        else hud.clearMessage("attack");
      }
      if (alert.active && g.me) {
        const ar = edgeArrow(f, v, g.cx[g.me.tm], g.cyy);
        arrowAt = { x: ar.x, y: ar.y };
        g2.save(); g2.translate(ar.x, ar.y); g2.rotate(ar.angle);
        g2.fillStyle = "#ff6b6b"; g2.strokeStyle = "#111"; g2.lineWidth = 2;
        g2.beginPath(); g2.moveTo(26, 0); g2.lineTo(-14, -18); g2.lineTo(-6, 0); g2.lineTo(-14, 18); g2.closePath(); g2.fill(); g2.stroke();
        g2.restore();
      }
      // your front's edge marker (G5): your team's frontmost ground unit, while it is off screen; tinted advancing /
      // holding / falling back. Own units only, not a minimap
      if (g.me) {
        const fwd = g.me.tm === 0 ? 1 : -1;
        front ??= new FrontTracker(fwd);
        const fx = forcedFront ? forcedFront.x : frontX(units, g.me.tm, flies);
        const sx = fx * f.s + f.ox;
        front.update(now / 1000, fx, sx < v.left || sx > v.left + v.w, dt);
        if (forcedFront) front.force(forcedFront.state);
        if (front.alpha > 0) {
          placeMarker(place, front.x, g.cyy, f, v, h, arrowAt);
          drawMarker(g2, place, front, now / 1000, fwd);
        }
      }
      // HUD (owner 2026-12-13: nothing over the play area): castle HP + clock in the goal plaque, the build hint in the
      // bottom panel's hint row (both written only on change)
      hud.goal(`${g.castle[0]} : ${g.castle[1]} · ${fmtTime(g.tl - g.t)}`, "Castles");
      hud.hint(hintWithNotice(g.me && !sel && !striking ? `B: Build menu (or ${PICK_KEYS}), then click your build grid · H / M / E: home / middle / enemy · ${hud.cameraMode === "follow" ? "C: manual camera" : "arrows, edge or drag pan"}` : "", notice, now));
      if (boardFor !== g) { // once a snapshot (heap: no per-frame copies)
        boardFor = g;
        board = [...g.board].sort((a: any, b: any) => a.tm - b.tm).map((r: any) => ({ name: r.n, color: color(r.c), me: r.id === g.me?.id }));
      }
      hud.board(board);
      perfAdd("ui", t0);
      perfAdd("total", tFrame);
      perfFrame({ spritesLive: towers?.live ?? 0, spriteMB: Math.round(((towers?.megabytes ?? 0) + layerMB) * 10) / 10, layerMB: Math.round(layerMB * 10) / 10, spritesInUse: towers?.inUseCount ?? 0, spriteBaseMB: towers?.baseMegabytes ?? 0, spriteStep: towers?.step ?? 0, bakes: towers?.bakes.total ?? 0, rebakes: towers?.bakes.rebakes ?? 0, levelsInUse: towers?.levels.size ?? 0, bakes10s: towers?.bakes.recent(performance.now()) ?? 0 });
    },
    destroy() {
      destroyed = true;
      layers.remove();
      towers?.dispose();
      sprites?.dispose();
      monsters?.dispose();
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("pointerup", mu);
      c.canvas.removeEventListener("pointerleave", ml);
      c.canvas.removeEventListener("pointerdown", md);
      c.canvas.removeEventListener("pointermove", mm);
      c.canvas.removeEventListener("contextmenu", cm);
      shop?.destroy();
      build?.destroy();
      hud.destroy();
    },
  };
}

/** The whole W x H map in the view, centred (the bench's camera: every unit and building on screen). */
function fitAll(base: View, W: number, H: number): { v: View; s: number } {
  const s = Math.min(base.w / W, base.h / H);
  return { v: { left: base.left + (base.w - W * s) / 2, top: base.top + (base.h - H * s) / 2, w: W * s, h: H * s }, s };
}

/** A building before its sprite is made: a stone square with its side's edge, its owner's corner and its icon. */
function squareBuilding(g2: CanvasRenderingContext2D, kind: string, team: string, col: number, x: number, y: number, s: number) {
  g2.fillStyle = "rgba(0,0,0,.3)"; g2.fillRect(x - s / 2 + 4, y - s / 2 + 5, s, s);
  g2.fillStyle = "#ddd3c4"; g2.fillRect(x - s / 2, y - s / 2, s, s);
  g2.strokeStyle = team; g2.lineWidth = 4; g2.strokeRect(x - s / 2 + 2, y - s / 2 + 2, s - 4, s - 4);
  g2.fillStyle = color(col); g2.fillRect(x - s / 2 + 2, y - s / 2 + 2, 10, 10);
  g2.font = "26px system-ui"; g2.textAlign = "center"; g2.fillStyle = "#222";
  g2.fillText(ICON[kind] || "?", x, y + 9);
}

function drawUnit(g2: CanvasRenderingContext2D, kind: string, col: string, x: number, y: number, hp: number, k = 1) {
  g2.save();
  g2.translate(x, y); g2.scale(1.6 * k, 1.6 * k); g2.translate(-x, -y);
  g2.fillStyle = "rgba(0,0,0,.25)";
  g2.beginPath(); g2.ellipse(x + 2, y + 7, 9, 4, 0, 0, Math.PI * 2); g2.fill();
  g2.fillStyle = col; g2.strokeStyle = "#111"; g2.lineWidth = 1.5;
  g2.beginPath();
  switch (kind) {
    case "footman": g2.rect(x - 7, y - 7, 14, 14); break;
    case "archer": g2.moveTo(x, y - 9); g2.lineTo(x + 8, y + 7); g2.lineTo(x - 8, y + 7); g2.closePath(); break;
    case "bowman": g2.moveTo(x, y - 9); g2.lineTo(x + 6, y); g2.lineTo(x, y + 9); g2.lineTo(x - 6, y); g2.closePath(); break;
    case "knight": g2.arc(x, y, 11, 0, Math.PI * 2); break;
    case "wizard": for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 4 : 10; g2.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g2.closePath(); break;
    case "catapult": g2.rect(x - 12, y - 7, 24, 14); break;
    case "troll": g2.arc(x, y, 13, 0, Math.PI * 2); break;
    case "drake": case "wyrm": g2.moveTo(x - 14, y); g2.lineTo(x, y - 8); g2.lineTo(x + 14, y); g2.lineTo(x, y + 6); g2.closePath(); break;
    default: g2.arc(x, y, 6, 0, Math.PI * 2);
  }
  g2.fill(); g2.stroke();
  if (kind === "knight") { g2.fillStyle = "#ddd"; g2.fillRect(x - 3, y - 13, 6, 6); }
  if (kind === "catapult") { g2.strokeStyle = "#5c4033"; g2.lineWidth = 3; g2.beginPath(); g2.moveTo(x - 8, y); g2.lineTo(x + 6, y - 14); g2.stroke(); }
  g2.restore();
  if (hp < 1) bar(g2, x, y - 24, 26, 4, hp, "#51cf66");
}
