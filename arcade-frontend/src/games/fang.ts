// Of Fire and Fang (docs/arcade/of-fire-and-fang.md, plan v1 steps 4b + 5): humans build by day, vampires hunt by
// night, in Fang Vale. WASD moves your hero or vampire (map north = up the screen, WASD is movement only); the
// day/night clock runs at the lobby's speed and shows in the top bar. Server-authoritative: this sends intent and draws
// only what your side may see (a vampire in shadow never reaches a human's screen, K2).
// Step 5, the humans' village: the Build popover (B; buy only there) picks a building, a click on the ground near your
// hero places it (R turns walls and gates, Esc drops the pick); the command bar gives orders to the villagers near you
// (F follow, G gather, E build sites, H hold, Q ring the bell); food, water, wood and stone sit in the top bar; the
// first match's hints in the bottom panel's hint slot. Nothing is drawn over the 3D view but the popover.
import { stored } from "../storage";
import { NightLosses, PLAQUE_MEANING, PlaqueFades, bellLine, drawPlaque, freshKnown, noticeLine, placePlaques, plaqueWants, reportKey, reportLine, SightNames, takenLine, type InfoLine, type KnowRow } from "./fangKnow";
import { HintSlot, type HintTier } from "./fangHintSlot";
import { keepList, mapDiffers, mergeStatic } from "./fangWire";
import type { HintLook } from "./hud";
import { ORDER_ICON, VAMPIRE_ICON } from "./fangIcons";
import { Snapshots } from "../util";
import { Hud } from "./hud";
import { Shop, loadGroupAtlas } from "./shop";
import { FangHud, PARRIED_HINT, SHORT_WORDS, WING_REACH, WING_TILES, actIcon, dragHint, isRepairLine, dragKey, parryLine, planIcon, vampireInfo, wingInfo, wingTiles, type FangMe } from "./fangHud";
import { ACT_KEYS, ClientClock, FANG_MAP_HASH, HUMANS, KIND, REACH, STATE, blendUnits, canClaw, fangViewer, isBody, lookAt, moveIntent, strikeMsg, unitRows, vampireTiles, type UnitRow } from "./fangLogic";
import { DAY_S, NIGHT_S, clockAt, factor } from "./fangSun";
import { FangScene, MAP, ground } from "./fangScene";
import { OLD_PAGE, OLD_PAGE_KEY, PhoneNotes, barForm, type BarForm, uprightTip } from "./fangTopBar";
import { CMD_KEYS, CMD_TARGET, DRAG_PX, FangSelection, buildingAt, gatherWord, orderLine, readyCells, siteAt, SITE_WAITS, FANG_GRID, type Cmd } from "./fangSelect";
import { Channel, OnceTips, REPAIR_FIRST, SABOTAGE_R, SABOTAGE_S, SABOTAGE_TIP_R, TIP, WAY_IN, barDuskLine, hurtAt, mendingLine, rectDist, repairTile, sabDesc, sabotageTarget, sabotageTile, standBy, workBuilding } from "./fangRepair";
import { SelectMarks } from "./fangSelectMarks";
import { EDIT_READ_MS, TargetLines, Targets, VILLAGE_KEY, VILLAGE_TIP, WAIT_READ_MS, ROWS as TARGET_ROWS, editLine, tipDue, waitLine } from "./fangTargets";
import { TargetPanel, VillageButtons } from "./fangTargetPanel";
import { Crew, FORGE_SHOP, FirstMeetings, choiceLine, crewPanel, firstTitle, forgeAt, forgeItems, forges, freeLine, freeTile, lampWood, smithLine, smithTrouble, type FirstTitle } from "./fangSkills";
import { CHANGE_TILE, NextStep, WallAsk, inLinesWay, PLAN_KEY, PLAN_TILE, PLAN_WHO, StandsLine, VoteState, PROPOSE_R, byStorehouse, offerRows, emptyLine, planLine, planOf, planRow, planState, planTip, rowId, type Plan, type PlanState } from "./fangPlan";
import { PlanPanel, changeView, voteView } from "./fangVote";
import { PlanGhosts } from "../art/fangGhosts";
import { TitleLabels } from "./fangTitleLabels";
import { EdgeArrows, drawArrow } from "./fangArrows";
import { FangSound } from "./fangSound";
import { controlLine, ritualOddsLine, dayTwoHint, dirWord, enchantLine, evidenceLine, evidenceRows, keepControl, moveMsg, nestBurnLine, nextControl, raidLine, ritualReady, vampireHint } from "./fangCreatures";
/** The map's nest spots (the Nest tile dims away from them). */
const NEST_SPOTS: { x: number; y: number }[] = (MAP.nest_areas ?? []).flatMap((a: any) => a.spots);
/** The map's dens (public map data: the Enchant tile's reason names the nearest). */
const DENS: { x: number; y: number }[] = MAP.dens ?? [];
import {
  BUILD_SHOP, KINDS, LABEL, ORDERS, PICKED_ORDERS, armLine, armOf, ORDER_KEYS, FOLLOW_WHO, LOCK_KEY, lockLine, lockShown, lockTile, PICK_KEYS, STOCK_ATLAS, briefly, buildItems, tightShop, buildingRows, firstHint, followAct, footprint, nearest, villageOf, villagerAt,
  type BuildingRow, type Kind, type Village,
} from "./fangVillage";
import { canvasSize, sizeCanvas, type GameClient, type GameCtx } from "./types";
import { BuildMode, NO_GROUND, TURN_HINT, ownSiteAt, tileAction, tileRefusal } from "./fangBuildMode";
import { COVER_TIP, NIGHT1_TIP, NIGHT1_TIP_S, SHADE_TIP, SHADOW_TIP, SeenWatch, ShadowNews, VampireGoals, duskLine, litRadius, shotLine, tileReasons, toNightfall, torchLine, type VampireTile } from "./fangTeach";

/** The first match's hints show until the player has lived through a whole first day and night (storage.ts). */
const HINTS_DONE = "fang-hints-done";
const ACTS = [
  { key: "strike", hot: "X", label: "Strike", desc: "strike the nearest foe you see in reach, or claw the building you stand at" },
  { key: "feed", hot: "F", label: "Feed", desc: "feed on a fresh body at your feet (night): a human +60 blood and XP, an animal +30" },
  { key: "hide", hot: "H", label: "Hide", desc: "night: take a body at your feet, drag it with WASD, H again covers it (3 m+ from where it fell, 3 s): no evidence left. V drops it" },
  { key: "nest", hot: "N", label: "Nest", desc: "make the shaded nest spot here your nest (you sleep there by day)" },
  { key: "ritual", hot: "E", label: "Enchant", desc: "night: enchant the bear, boar (25 blood) or wolf (20, level 2+) by you; stand still 3 s, moving or a hit spoils the odds" },
  { key: "beasts", hot: "C", label: "Creatures", desc: "day: steer your enchanted creatures in turn (C again: the next, then back to you); at night they follow you" },
  { key: "sabotage", hot: "B", label: "Break bar", desc: sabDesc(SABOTAGE_S) }, // RP: one tile, its name and icon follow what you stand by
] as const;

/** TP: what an open plan panel keeps off the message column; danger, reports, answers and a waiting command keep its top. */
const VOTE_HIDES: ReadonlySet<HintTier> = new Set(["news", "tip", "knowledge"]);

export default function fang(c: GameCtx): GameClient {
  const snaps = new Snapshots<any>(110);
  const clock = new ClientClock();
  const scene = new FangScene();
  // step 11 task 3: the ff_* sounds, loaded by this match only; a sound only for what this view shows, on screen (K1)
  const sound = new FangSound({ onScreen: (x, y, w, h, out) => scene.onScreen(x, y, w, h, out) });
  if (Array.isArray((window as any).__fangSfx)) sound.log = (window as any).__fangSfx; // the bench's harness log
  const bldAt = (bid: number): [number, number] | null => { const r = rows.find((b) => b.bid === bid); return r ? [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2] : null; };
  const inWall = (x: number, y: number) => rows.some((r) => (r.kind === "wall" || r.kind === "gate") && x >= r.x0 - 0.3 && x <= r.x1 + 0.3 && y >= r.y0 - 0.3 && y <= r.y1 + 0.3);
  let bar: BarForm = "wide"; // the top bar's form at this width; below 1100 px its messages go to the message column
  const notes = new PhoneNotes();
  const shell = new Hud(c, { game: "of-fire-and-fang", grid: FANG_GRID, news: true, sink: () => (bar === "wide" ? null : notes) }); // art 2026-12-20: hints in the message column // step 9: a fixed 6 x 2 grid leaves the board room for the Ready tiles
  const ui = new FangHud(shell);
  c.hud.classList.add("fang-hud"); // this game's top bar on phones (hud.css)
  const formBar = () => { // on a change of width only (a phone turned round); no message is lost on the way
    const now = barForm(shell.bar.width);
    ui.short = shell.bar.width < SHORT_WORDS;
    if (now === bar) return;
    const was = bar;
    bar = now;
    for (const f of ["sideways", "upright"]) c.hud.classList.toggle(`fang-${f}`, f === bar);
    ui.upright = bar === "upright";
    if (was === "wide") for (const m of shell.takeMessages()) notes.post(m.text, m.kind, m.key);
    else if (bar === "wide") for (const m of notes.takeAll()) shell.message(m.text, m.kind, m.key);
  };
  formBar();
  void loadGroupAtlas("of-fire-and-fang-build", STOCK_ATLAS).then((a) => { // the top bar's stock icons, the vampire's tiles
    ui.atlas = a;
    if (tiles && me) { tiles = ""; dimmed = ""; setTiles(); } // swap the SVG fallbacks for the frames
    targetPanel?.setAtlas(a); villageBtn?.setAtlas(a);
  });
  const isPlayer = c.role === "player";
  scene.onBlow = (uid, x, y, stone) => sound.blow(uid, x, y, stone, performance.now() / 1000); // RP: the hammer, on its contact frame
  scene.onAnvil = (uid, x, y) => sound.anvil(uid, x, y, performance.now() / 1000); // VS: the smith's
  const keys = new Set<string>();
  let st: any = null;
  let me: FangMe & { u?: number } | null = null;
  let speed = "normal";
  let last = performance.now();
  let sent = "";
  let lastSend = 0;
  let mismatch = false;
  let village: Village | null = null;
  let rows: BuildingRow[] = [];
  let lights: number[][] = [];
  let bushKey = "";
  const bm = new BuildMode(); // step 6b: the pick and its facing f 0-3 (sticky until Esc / a right-click off your sites)
  let mouse: { x: number; y: number } | null = null;
  let hero: { x: number; y: number } | null = null;
  let tiles = "";
  let wingSaid = false; // N15: the L7 wings line is said once
  let seen: UnitRow[] = [];
  const tileHp = new Map<number, number>(); // UD1: your followers' health as last seen (the Ready tiles)
  let sun: number[] | undefined; // the latest view's burning vampires [uid, s x 10, ...] (art 6.2)
  let dimmed = "";
  let why: Partial<Record<VampireTile, string | null>> = {}; // item 1: each greyed vampire tile's reason
  const goals = new VampireGoals(); // first 10 minutes item 1: the vampire's day-1 goal chain (own knowledge only)
  const preyNames = new Map<number, { n: string; at: string }>(); // review V4: names the server told this vampire
  const seenWatch = new SeenWatch(); // item 2: "Hidden again" once per exposure
  let coverSaid = false; // item 1: the first cover says a covered body can't be fed on
  let torch0: number | null = null; // H5: the torches the village started with
  let levelSeen: number | undefined;
  // audit #4 + the first-10-minutes brief: the hint slot by priority (command > answer > danger > report > news >
  // dusk > tip > knowledge), one line at a time, in the bottom panel only. `say`: a reply to what you just did (the answer tier).
  const slot = new HintSlot();
  const say = (t: string, tier: HintTier = "answer", look: HintLook | null = null, hold?: number, key?: string) =>
    slot.post(tier, t, performance.now(), look, hold, key);
  const sayLine = (l: InfoLine, tier: HintTier, key?: string) => say(l.text, tier, l.look, undefined, key);
  const sights = new SightNames(); // one name a sighting
  const losses = new NightLosses(); // audit #1: the night's losses you learned of, for the dawn line
  let dawnText: string | null = null; // step 11: the dawn losses line, joined by the night summary that follows it
  let dawnFull = "", dawnShort = ""; // the same line, and what the open plan panel has room for
  // step 13 (RP): the once-a-match lines, who has the Repair order (sent on change and once a second: the last stays),
  // and the own vampire's channel and tile
  const tips = new OnceTips(), shadowNews = new ShadowNews();
  let menders: number[] = [];
  const channel = new Channel();
  let sab = sabotageTile([], null, false);
  let chanEnd = false; // the own channel ended with this view
  let plaqueSaid = false; // audit #6: the plaque's meaning, once a match
  let known: KnowRow[] = []; // step 7: this player's last-known entries (the view's "k")
  let ctl: number | null = null; // step 8: the creature you steer by day (null: your vampire / hero)
  let en = new Set<number>(); // step 8: enchanted creatures this view may show as such (K2)
  let ev: number[][] = []; // the evidence you found, as last sent
  let found: string[] = []; // step 8: the directions of the evidence you found (the day 2 hint)
  const fades = new PlaqueFades();
  const arrows = new EdgeArrows(); // step 14: home + ally edge arrows (human players)
  let allies: number[][] = []; // step 14 (FE2): the view's "al", other human heroes [uid, x*10, y*10]
  const onScreen = (x: number, y: number, w: number, h: number, out: Float64Array) => scene.onScreen(x, y, w, h, out);
  let hintsOn = !stored.getItem(HINTS_DONE);
  const human = () => isPlayer && me?.side === HUMANS && !!me?.alive;
  // ---------------------------------------------------------------- step 9: select villagers and command them (Bling)
  const sel = new FangSelection();
  const marks = new SelectMarks(); // FC6: 2 draw calls, added beside the scene's own groups (fangScene untouched)
  scene.scene.add(marks.group);
  const drawnOf = (uid: number) => scene.drawnOffset(uid); // made once (no closure a frame)
  const pickOf = (uid: number) => { const u = seen.find((r) => r.uid === uid); return u ? scene.pickOffset(u) : null; }; // an archer on a tower: where the cursor meets him
  const floor = (x: number, y: number) => scene.floorAt(x, y);
  let locked = false; // the gates, by the last view
  let drag: { x: number; y: number; shift: boolean } | null = null;
  let readyKey = "";
  const boxEl = document.createElement("div"); // the selection box while dragging (an input outline, not a message)
  boxEl.className = "fang-select-box";
  boxEl.style.cssText = "position:absolute;display:none;pointer-events:none;border:1px solid rgba(216,203,168,.9);background:rgba(216,203,168,.08)";
  c.canvas.parentElement?.append(boxEl);
  // step 20 (VS): skills, titles, jobs given by hand and the forge, kept from the human view; nothing for anybody else
  const crew = new Crew();
  const meet = new FirstMeetings();
  let title1: FirstTitle | null = null; // fx "title": the village's first
  const labels = new TitleLabels();
  scene.scene.add(labels.mesh);
  // step 28 (TP): the town plan, for a person among the humans alone. `plan`: what is in force, `town`: that against what this
  // side remembers standing (both from the same static), the open vote, who has "Build the plan"
  let plan: Plan | null = null, town: PlanState | null = null, builders: number[] = [], changing = false;
  let shaded = false; // the vampire's tip about torch shadows has been given
  let voting = false; // a vote was open the last frame
  const vote = new VoteState(), standsLine = new StandsLine(), next = new NextStep();
  const ghosts = isPlayer ? new PlanGhosts((x, z) => ground(x, -z)) : null;
  if (ghosts) {
    scene.scene.add(ghosts.mesh);
  }
  const person = () => isPlayer && me?.side === HUMANS;
  const nameOf = (uid: number): string => String((st?.players ?? []).find((p: any) => p[0] === uid)?.[1] ?? "");
  const canChange = () => human() && !!plan && phaseNow === "day" && !vote.at(clock.t(last)) && byStorehouse(rows, hero);
  const panel = isPlayer ? new PlanPanel(shell.bar.news!, (p, no) => {
    if (!human() || no) { if (no) say(no, "answer", null, 2500); return; }
    const v = vote.at(clock.t(performance.now()));
    if (v) c.send({ t: "plan", a: "vote", p, r: v.no });
    else if (changing) { c.send({ t: "plan", a: "propose", p }); changing = false; }
  }) : null;
  const toggleChange = () => { if (canChange()) { drop(); build?.close(); smithy?.close(); targetPanel?.close(); changing = !changing; } else changing = false; };
  /** How many of the picked ones a worker's job is for; only soldiers picked: their number, the server says why not. */
  const takers = () => sel.workers(seen, me?.fl) || sel.ids.size;
  /** P: the picked villagers build the plan; nobody picked: the rows to change it, by a storehouse. */
  const buildPlan = () => {
    const m = sel.plan();
    if (m) {
      if (!plan && !vote.at(clock.t(performance.now()))) return; // no plan and no vote: an older server
      c.send(m); say(orderLine("plan", takers()));
    } else if (changing || canChange()) toggleChange();
    else if (plan) say(PLAN_WHO);
  };
  let hintNow: string | null = null; // what the hint slot shows
  /** A selection command: F / H on the selected, or G / T / E / Y waiting for its target click (the hint slot asks). */
  const selCmd = (k: "follow" | "unfollow" | "repair" | "free" | "plan" | Cmd) => {
    if (k === "plan") { buildPlan(); return; }
    if (k === "repair") { repair(null); return; }
    if (k === "free") { free(); return; }
    if (k === "forge") { const f = forges(rows); if (f.length < 2) { workForge(f[0]?.bid ?? null); return; } } // several: which one is a click
    if (k === "follow" || k === "unfollow") { const m = sel.act(k); if (m) { c.send(m); say(orderLine(k, m.v.length)); } return; }
    slot.clear("answer"); // the waiting command's prompt shows at once
    sel.pending = k;
    sel.version++;
  };

  /** RP-R5: the selected villagers mend what is damaged, building `bid` first when one is named (V over it). */
  const repair = (bid: number | null) => {
    const m = sel.repair(bid);
    if (!m) { say(REPAIR_FIRST); return; }
    c.send(m);
    if (village?.rep) { tips.skip("hurt", TIP.hurt); if (rows.some((r) => r.kind === "gate" && r.sab)) tips.skip("bar", TIP.bar); } // they know how, and it is under way
    say(bid === null && !(village?.rep ?? 0) ? standBy(takers()) : orderLine("repair", takers()));
  };
  /** VS: the picked villagers' order to work forge `bid`; nobody picked: what the forge makes. */
  const workForge = (bid: number | null) => {
    if (bid === null) { say("There is no finished forge"); return; }
    if (!sel.ids.size) { toggleForge(); return; }
    const m = sel.forge(bid);
    if (m) { c.send(m); say(orderLine("forge", 1)); }
  };
  /** VS: the picked villagers go back to the village's own work. */
  const free = () => {
    const m = sel.free();
    if (!m) { say("Select villagers first: click one or drag a box round them"); return; }
    c.send(m);
    say(freeLine(freeTile(m.v, crew.frees).n));
  };
  /** The damaged building under the cursor, or null. */
  const hurtHere = () => {
    if (!mouse) return null;
    const [w, h] = canvasSize(c.canvas), p = scene.pick(mouse.x, mouse.y, w, h);
    return p ? hurtAt(rows, p[0], p[1]) : null;
  };

  const send = (now: number) => {
    if (!isPlayer || !me?.alive) return;
    const m = moveIntent(keys);
    const key = `${ctl ?? "me"}:${m.dx.toFixed(2)},${m.dy.toFixed(2)}`;
    if (key === sent && now - lastSend < 500) return; // on change, plus a 2/s keepalive
    sent = key; lastSend = now;
    c.send(moveMsg(ctl, +m.dx.toFixed(3), +m.dy.toFixed(3))); // step 8: to the creature you steer (S2 on the server)
  };

  // ------------------------------------------------------------------------------------------ the Build popover
  const build = isPlayer ? new Shop(c.hud, BUILD_SHOP, "of-fire-and-fang-build", (k) => buy(k)) : null;
  /** VS: what the forge makes next, in a popover of its own (C, or a click on the forge, with nobody picked). */
  const smithy = isPlayer ? new Shop(c.hud, FORGE_SHOP, "of-fire-and-fang-build", (k) => {
    const w = armOf(k);
    if (!human() || !w) return;
    c.send({ t: "forge", w });
    say(choiceLine(w, crew.forge?.begun));
  }) : null;
  // step 33 (ST): the Village popover, for a person of the village once the server sent its targets; a fallen one too
  const targets = new Targets(), targetNews = new TargetLines();
  let targetNow: string | null = null, handActs = 0, villageMet = false; // the line of those shown last; the tip's two reasons
  const towers = () => rows.filter((r) => r.kind === "tower" && r.stage >= 3).length;
  const villageKnown = () => ({ vc: targets.vc, v: village, towers: towers() });
  const hasTargets = () => person() && targets.tg !== null;
  const targetPanel = isPlayer ? new TargetPanel(c.hud, (k, dir) => { targets.press(k, dir, villageKnown(), performance.now()); paintTargets(); }, () => {
    targets.flush(); // what waits goes now
    targets.step(performance.now(), c.send);
    paintTargets();
  }) : null;
  const toggleVillage = () => {
    if (!targetPanel) return;
    if (targetPanel.isOpen) { targetPanel.close(); return; }
    if (!hasTargets()) return;
    drop(); build?.close(); smithy?.close(); changing = false; // (an open vote hides under it, frame)
    villageMet = true; tips.skip("village", VILLAGE_TIP);
    targetPanel.open(); paintTargets();
  };
  const villageBtn = isPlayer ? new VillageButtons(shell.bar.el.querySelector(".cmdbar-status-box")!, build!.el.querySelector(".shop-head"), c.hud, toggleVillage) : null;
  function paintTargets() {
    if (!targetPanel) return;
    const has = hasTargets();
    if (!has) targetPanel.close();
    villageBtn!.show(has, bar === "upright", targetPanel.isOpen);
    ui.button = has && bar !== "upright";
    const tight = has && bar === "sideways" && shell.bar.width < 800;
    if (tight !== ui.tight) { ui.tight = tight; c.hud.classList.toggle("fang-tight", tight); }
    if (tiles) shell.bar.update("village", { on: targetPanel.isOpen });
    if (!targetPanel.isOpen) return;
    const o = villageKnown();
    targetPanel.show(TARGET_ROWS.map((_, k) => targets.row(k, o)), targets.vc?.[0] ?? null, targets.none);
  }
  const toggleForge = () => {
    if (!smithy || !human()) return;
    if (!crew.forge || !forges(rows).length) { say("There is no finished forge"); return; }
    drop(); build?.close(); targetPanel?.close(); smithy.toggle(); paintForge();
  };
  const paintForge = () => { if (smithy?.isOpen) smithy.update(forgeItems(crew.forge, village, lampWood(rows, phaseNow)), 0); };
  /** A click in the popover: a building is picked to place (the popover shuts so the ground is clear); a settler or
   *  a stone upgrade is bought at once; a greyed tile (the stock can't pay) does nothing and the popover stays (6b). */
  function buy(k: string) {
    if (!human()) return;
    const w = armOf(k);
    // N17: the server arms your newest follower (no unit id is sent). A greyed Arm tile still asks: the server is the
    // judge, and its "Not enough ..." (or the order) lands in the hint slot, so a click is never silently dropped.
    if (w) { c.send({ t: "arm", w }); handActs++; return; }
    const items = buildItems(st, village);
    const what = tileAction(k, items, KINDS);
    if (what === "none") { const t = tileRefusal(k, items, st?.quarry); if (t) say(t); return; } // step 7: a greyed tile says why
    if (k === "settler") { c.send({ t: "settler" }); handActs++; return; }
    if (k === "upgrade") {
      const b = hero && nearest(rows.filter((r) => r.stage >= 3 && !r.stone), hero.x, hero.y, ["wall", "gate"], st?.command_r ?? 25);
      if (b) c.send({ t: "upgrade", b: b.bid });
      else say("No wooden wall or gate near your hero to turn to stone");
      return;
    }
    if (what === "pick") { bm.pick(k as Kind); syncWheel(); build?.close(); }
  }
  /** RO3: the wheel turns the picked piece; its listener lives only while a piece is picked (no page scroll, no zoom). */
  let wheelOn = false;
  const wheel = (e: WheelEvent) => { e.preventDefault(); e.stopPropagation(); bm.wheel(e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY); };
  function syncWheel() {
    const want = isPlayer && bm.wheelLive;
    if (want === wheelOn) return;
    wheelOn = want;
    if (want) c.canvas.addEventListener("wheel", wheel, { passive: false });
    else c.canvas.removeEventListener("wheel", wheel);
  }
  const drop = () => { bm.drop(); syncWheel(); };
  /** B or the Build tile: opens/shuts the Build popover (key and click handlers only, never state/frame: tech C5). */
  const toggleShop = () => { if (!build || !human()) return; drop(); smithy?.close(); targetPanel?.close(); build.toggle(); paintBuild(); };
  /** N17: your newest follower's pending arm order, from the fx "arm" lines (to you only): its price comes back on a
   *  second click, so the Arm row counts it (armShortfall). Forgotten when your follower count changes (a newer one). */
  let armPend: { n: string; w: string; fol: number | undefined } | null = null; // (VS: one off the rack had no price)
  const pendingArm = () => (armPend && armPend.fol === me?.fol ? armPend.w : null);
  const paintBuild = () => { if (build?.isOpen && st) { const items = buildItems(st, village, pendingArm(), crew.forge?.rack); build.update(shell.bar.narrow || tightShop(build.width) ? briefly(items) : items, 0); } };
  const order = (o: string, shift = false) => {
    if (!human()) return;
    if (o === "repair") { repair(null); return; }
    if (o === "free") { free(); return; }
    if (o === "forge") { if (sel.ids.size) selCmd("forge"); else toggleForge(); return; }
    const sk = o === "hold" ? "unfollow" : o;
    if (sel.ids.size && (sk === "follow" || sk === "unfollow" || sk === "gather" || sk === "hunt" || sk === "build" || sk === "guard" || sk === "teardown")) {
      selCmd(sk as "follow" | "unfollow" | Cmd); // step 9: the tile or key acts on the selected villagers
      return;
    }
    if (o === "guard" || o === "teardown") { say("Select villagers first: click one or drag a box round them"); return; }
    if (o === "ring") c.send({ t: "ring" });
    else if (o === "burn") c.send({ t: "burn" }); // step 9 (N9): the server checks day, reach, wood
    else if (o === "follow") { // 6c (FO1): the villager under the cursor, never one nobody chose; Shift+F: all near you
      let v: number | null = null;
      if (!shift && mouse) {
        const [w, h] = canvasSize(c.canvas);
        const p = scene.pick(mouse.x, mouse.y, w, h);
        if (p) v = villagerAt(seen, p[0], p[1], 1.5, pickOf); // F4: where it is drawn
      }
      const m = followAct(shift, v);
      if (m) c.send(m); else say(FOLLOW_WHO);
    } else {
      c.send({ t: "order", o, ...(hero ? { x: +hero.x.toFixed(1), y: +hero.y.toFixed(1) } : {}) });
      const l = ORDERS.find((x) => x.key === o)?.label; // audit #4: an order given gets one line (a refusal replaces it)
      if (l) say(`Order given: ${l}`, "answer", null, 2500);
    }
  };
  /** A step 6 act: the server checks reach, night and side (S2); the tile only dims. */
  const act = (k: string) => {
    if (!isPlayer || !me?.alive || k === "guard") return; // the wing guard is passive: its tile does nothing
    const r = me.side !== HUMANS && ctl === null ? why[k as VampireTile] : null;
    if (r && me.act !== "drag" && me.act !== "cover") say(r, "answer", null, 2500); // item 1: a greyed tile says why (still sent: the server decides)
    if (k === "sabotage") { // RP: the building it stands by; the server checks night, reach and what is known
      const d = dragKey(me, k);
      if (d.hint || sab.why) say(d.hint ?? sab.why!, "answer", null, 2500);
      if (d.send && sab.bid !== null) c.send({ t: "sabotage", b: sab.bid });
    }
    else if (k === "strike") c.send(strikeMsg(ctl));
    else if (k === "beasts") steer();
    else if (me.side !== HUMANS) {
      const d = dragKey(me, k); // N16: E / N do nothing while dragging; H under 3 m says so (the hint slot)
      if (d.hint) say(d.hint, "answer", null, 2500);
      if (d.send) c.send({ t: k });
    }
  };
  /** C: the next of your creatures to steer (day), then back to your vampire; the one let go stops (step 8). */
  const steer = () => {
    if (!me || me.side === HUMANS) return;
    const next = nextControl(ctl, me.cr ?? [], st0Night());
    if (next === ctl) return;
    c.send(ctl === null ? { t: "stop" } : { t: "stop", u: ctl });
    ctl = next;
    sent = "";
    send(performance.now());
  };
  const st0Night = () => phaseNow === "night";
  let phaseNow = "day";
  function setTiles() {
    if (!isPlayer || !me) return;
    const picked = me.side === HUMANS && sel.ids.size > 0, smiths = picked && forges(rows).length > 0; // VS: two places change hands
    const building = picked && !!plan && phaseNow === "day", change = !picked && canChange(), lock = !smiths && lockShown(phaseNow, rows); // TP: two more places change hands
    const fallen = !me.alive && bar === "upright" && hasTargets(); // ST: the Build tile's place opens the Village popover
    const key = `${fallen ? 1 : 0}:${me.side}:${st?.wings ? 1 : 0}:${picked ? 1 : 0}:${smiths ? 1 : 0}:${building ? 1 : 0}:${change ? 1 : 0}:${lock ? (locked ? 2 : 1) : 0}`; // N15: a match with the wings on adds their tiles
    if (tiles === key) return;
    tiles = key;
    const strike = { key: "strike", hot: "X", label: "Strike", icon: VAMPIRE_ICON.strike, desc: "strike the nearest foe you see in reach", onClick: () => act("strike") };
    if (me.side !== HUMANS) {
      const acts = [...ACTS, ...(st?.wings ? WING_TILES : [])];
      shell.setTiles(acts.map((a) => ({ key: a.key, hot: a.hot, label: a.label, icon: actIcon(a.key, ui.atlas), desc: a.desc, onClick: () => act(a.key) })));
      dimmed = "";
      return;
    }
    const planTile = (t: typeof PLAN_TILE | typeof CHANGE_TILE) => ({ ...t, icon: planIcon(t.key, ui.atlas), onClick: buildPlan });
    shell.setTiles([
      fallen ? { key: "village", hot: VILLAGE_KEY.toUpperCase(), label: "Village", icon: planIcon("village", ui.atlas), desc: "set what the village should keep", onClick: toggleVillage }
      : { key: "build", hot: BUILD_SHOP.key.toUpperCase(), label: "Build", icon: ORDER_ICON.build, desc: "the Build menu: pick a building, then click the ground near your hero", onClick: toggleShop },
      ...ORDERS.map((o) => (picked && o.key === "ring" ? PICKED_ORDERS[0] : smiths && o.key === "burn" ? PICKED_ORDERS[1] : o)).map((o) => (change && o.key === "burn" ? planTile(CHANGE_TILE) : lock && o.key === "burn" ? { ...lockTile(locked), icon: ORDER_ICON.lock, onClick: () => order("lock") } : { key: o.key, hot: o.hot, label: o.label, icon: ORDER_ICON[o.key], desc: o.desc, onClick: () => order(o.key) })),
      building ? planTile(PLAN_TILE) : strike,
    ]);
  }
  /** The vampire tiles dim with nothing to do (art 6.4: never hidden); written on change only. */
  function dimTiles(night: boolean) {
    if (!tiles || !me || me.side === HUMANS) return;
    const beast = ctl === null ? undefined : seen.find((u) => u.uid === ctl);
    const on: Record<string, boolean> = { ...vampireTiles(me, seen.filter((u) => !en.has(u.uid)), night, NEST_SPOTS, rows),
      ...(beast ? { strike: canClaw(rows, beast) || seen.some((u) => u.kind !== KIND.vampire && !en.has(u.uid) && !isBody(u.state) && Math.hypot(u.x - beast.x, u.y - beast.y) <= REACH.strike) } : {}), // X is the steered creature's
      ritual: ritualReady(seen.find((u) => u.uid === me?.u), seen, en, phaseNow === "night"), // the server's night (S2)
      beasts: phaseNow !== "night" && (me.cr?.length ?? 0) > 0 };
    why = tileReasons(me, on as Record<VampireTile, boolean>, seen, night, NEST_SPOTS, DENS); // item 1: never grey without a reason
    const key = JSON.stringify(why);
    if (key === dimmed) return;
    dimmed = key;
    for (const a of ACTS) if (a.key !== "sabotage") shell.bar.update(a.key, { dim: !on[a.key], desc: why[a.key] ?? a.desc });
  }
  /** N15 W4: the wing tiles' looks (Level 7 tooltip, cooling, guard up), per server view (not per frame). */
  function dimWings() {
    if (!tiles || !me || me.side === HUMANS || !st?.wings) return;
    const self = seen.find((u) => u.uid === me?.u);
    const foe = !!self && seen.some((u) => u.kind !== KIND.vampire && !isBody(u.state) && !en.has(u.uid) && Math.hypot(u.x - self.x, u.y - self.y) <= WING_REACH);
    const w = wingTiles(me, foe, factor(speed));
    for (const t of WING_TILES) shell.bar.update(t.key, w[t.key]);
  }

  /** RP: the Repair tile (its count, brass while a bar is broken), or the vampire's sabotage tile (its name and icon by
   *  what it stands at, why it can't act, the channel along its bottom edge); per server view, written on change. */
  function repairTiles(now: number) {
    if (!tiles || !me) return;
    if (me.side === HUMANS) {
      const r = repairTile(village?.rep ?? 0, rows);
      shell.bar.update("repair", { cost: r.cost, dim: r.dim, on: r.alert });
      if (sel.ids.size) { const f = freeTile(sel.ids, crew.frees); shell.bar.update("free", { cost: f.cost, dim: f.dim }); } // VS
      shell.bar.update("plan", { cost: builders.length ? `${builders.length}` : "", on: sel.ids.size > 0 && [...sel.ids].every((id) => builders.includes(id)) });
      shell.bar.update("propose", { on: changing });
      return;
    }
    const self = seen.find((u) => u.uid === me?.u) ?? null, len = SABOTAGE_S * factor(speed);
    sab = sabotageTile(rows, self, phaseNow === "night");
    chanEnd = channel.set(!!me.alive && me.act === "sabotage", self ? sabotageTarget(rows, self.x, self.y, SABOTAGE_R + 0.6)?.kind : undefined, now / 1000, me.hp);
    const f = channel.frac(now / 1000, len);
    shell.bar.relabel("sabotage", { icon: actIcon(sab.icon === "spill" ? "spill" : "sabotage", ui.atlas), label: sab.label, desc: sab.why ?? sabDesc(len), svg: true });
    shell.bar.update("sabotage", { dim: f === null && !!sab.why, ...(f === null ? {} : { fill: f }) });
  }
  /** What goes on under your hand, for the status box: the picked villagers' repair, or your own channel. */
  const workLine = (now: number): string | null => {
    if (!me?.alive) return null;
    if (me.side !== HUMANS) return channel.line(now / 1000, SABOTAGE_S * factor(speed));
    if (!sel.ids.size) return null;
    for (const u of seen) if (u.state === STATE.repairing && sel.ids.has(u.uid)) return mendingLine(workBuilding(rows, u.x, u.y, u.a, false), MAP.village);
    return null;
  };

  /** Where the picked building would stand (the server's own snap), or null. */
  const site = () => {
    if (!bm.picked || !mouse) return null;
    const [w, h] = canvasSize(c.canvas);
    const p = scene.pick(mouse.x, mouse.y, w, h);
    return p ? { p, f: footprint(bm.picked, p[0], p[1], bm.f % 2 === 0, MAP) } : null;
  };

  /** Why no smith could work there (VS-R15), as far as this side's own map shows; null: nothing to say. */
  const trouble = (s: ReturnType<typeof site>) => (s && bm.picked ? smithTrouble(bm.picked, s.f, bm.f, rows, MAP) : null);
  /** TP 13 b: what the plan's wall does round it, when it would stand in the line's place. */
  const wallAsk = new WallAsk();
  const wallLine = (s: ReturnType<typeof site>, now: number) => {
    if (!s || !bm.picked) wallAsk.clear();
    return s && bm.picked && inLinesWay(plan, rows, bm.picked, s.f) ? wallAsk.line(bm.picked, s.f, bm.f, now, (m) => c.send(m)) : null;
  };

  // ------------------------------------------------------------------------------------------ input
  const key = (e: KeyboardEvent) => e.key.toLowerCase();
  const kd = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === "INPUT" || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = key(e);
    if (k.startsWith("arrow")) e.preventDefault();
    if (!e.repeat && k === VILLAGE_KEY && hasTargets()) { toggleVillage(); return; } // a fallen player too
    if (!e.repeat && k === "escape") targetPanel?.close();
    if (!e.repeat && human()) {
      if (k === BUILD_SHOP.key) { toggleShop(); return; }
      if (k === "escape") { drop(); build?.close(); smithy?.close(); changing = false; sel.clear(); return; }
      if (k === "r" && bm.turn()) return;
      if (k === "delete" || k === "backspace") { e.preventDefault(); cancelSite(); return; } // as a right-click on a site
      if (build?.isOpen && PICK_KEYS[k]) { buy(PICK_KEYS[k]); return; }
      if (CMD_KEYS[k] === "repair") { repair(hurtHere()); return; } // RP: V over a damaged building: that one first
      if (sel.ids.size && CMD_KEYS[k]) { selCmd(CMD_KEYS[k]); return; } // step 9: keys act on the selection
      if (CMD_KEYS[k] === "forge") { toggleForge(); return; } // VS: nobody picked
      if (k === PLAN_KEY) { buildPlan(); return; } // TP: nobody picked
      if (k === LOCK_KEY) { order("lock"); return; }
      if (ORDER_KEYS[k]) { order(ORDER_KEYS[k], e.shiftKey); return; }
    }
    if (!e.repeat && isPlayer && me?.alive && ACT_KEYS[k] && (me.side !== HUMANS || ACT_KEYS[k] === "strike")) { act(ACT_KEYS[k]); return; }
    if (isPlayer && me?.alive && me.side !== HUMANS && ACT_KEYS[k]) return; // a held act key never moves
    keys.add(k);
    send(performance.now());
  };
  const ku = (e: KeyboardEvent) => { keys.delete(key(e)); send(performance.now()); };
  const blur = () => { keys.clear(); send(performance.now()); };
  const local = (e: PointerEvent) => { const r = c.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const mm = (e: PointerEvent) => {
    mouse = local(e);
    if (drag && (Math.abs(mouse.x - drag.x) > DRAG_PX || Math.abs(mouse.y - drag.y) > DRAG_PX)) {
      const r = c.canvas.getBoundingClientRect(), pr = c.canvas.parentElement?.getBoundingClientRect() ?? r;
      boxEl.style.left = `${r.left - pr.left + Math.min(drag.x, mouse.x)}px`; boxEl.style.top = `${r.top - pr.top + Math.min(drag.y, mouse.y)}px`;
      boxEl.style.width = `${Math.abs(mouse.x - drag.x)}px`; boxEl.style.height = `${Math.abs(mouse.y - drag.y)}px`;
      boxEl.style.display = "block";
    }
  };
  /** Step 9: a release ends a press: a click selects the villager under it (or clears), a box selects those inside. */
  const mu = (e: PointerEvent) => {
    if (!drag || e.button !== 0) return;
    const d = drag;
    drag = null;
    boxEl.style.display = "none";
    if (!human()) return;
    const p = local(e);
    const [w, h] = canvasSize(c.canvas);
    if (Math.abs(p.x - d.x) <= DRAG_PX && Math.abs(p.y - d.y) <= DRAG_PX) {
      const at = scene.pick(p.x, p.y, w, h);
      const v = at ? villagerAt(seen, at[0], at[1], 1.5, pickOf) : null, forge = at && !d.shift ? forgeAt(rows, at[0], at[1]) : null;
      if (forge !== null && (v === null || (sel.ids.size && !sel.ids.has(v)))) { workForge(forge); return; } // VS: "then click the forge to work it"; nobody picked: what it makes
      sel.click(v, d.shift);
    } else sel.box(seen, (x, y) => scene.screenOf(x, y, w, h, scene.liftAt(x, y)), d.x, d.y, p.x, p.y, d.shift); // FC6: projected once
  };
  /** TP-R17: sites that aren't yours but may be cancelled: the plan's, and any of another hero's, as that may be a bot. */
  const mayUndo = (r: BuildingRow) => !!r.owner || !!town?.ids.has(rowId(r));
  /** The unbuilt site under the cursor that you may take back, or null. */
  const siteUnder = () => {
    if (!mouse) return null;
    const [w, h] = canvasSize(c.canvas);
    const p = scene.pick(mouse.x, mouse.y, w, h);
    return p ? ownSiteAt(rows, p[0], p[1], me?.u, mayUndo) : null;
  };
  /** Delete: the same without the right button (browser mouse gestures take that one). */
  const cancelSite = () => { const s = siteUnder(); if (s) c.send({ t: "cancel", b: s.bid }); };
  const md = (e: PointerEvent) => {
    if (build?.covers(e.clientX, e.clientY) || smithy?.covers(e.clientX, e.clientY) || targetPanel?.covers(e.clientX, e.clientY)) return; // the popover's click (tech F2)
    if (!human()) return;
    mouse = local(e);
    if (e.button === 2 && sel.pending) { sel.pending = null; sel.version++; return; } // step 9: the waiting command ends
    if (e.button === 0 && sel.pending && !bm.picked) { // step 9: the waiting command's target
      const [w, h] = canvasSize(c.canvas);
      const p = scene.pick(mouse.x, mouse.y, w, h);
      if (!p) { say(NO_GROUND); return; }
      const m = sel.target(p, (x, y) => siteAt(rows, x, y), (x, y) => buildingAt(rows, x, y), (x, y) => forgeAt(rows, x, y));
      if (m) { c.send(m); say(orderLine(m.c, m.c === "guard" ? m.v.length : takers(), m.c === "gather" ? gatherWord(MAP, p[0], p[1]) : null)); } // audit #4
      else say(sel.pending === "teardown" ? "Click a building of yours, a bot's or the plan's to tear down" : sel.pending === "forge" ? "Click a finished forge" : "Click a building site (place one with B first)");
      return;
    }
    if (e.button === 2) { // a right-click on your own queued site cancels it (pick or no pick); elsewhere drops the pick
      const bid = bm.rightClick(siteUnder());
      if (bid !== null) c.send({ t: "cancel", b: bid });
      syncWheel();
      return;
    }
    if (!bm.picked) { if (e.button === 0) drag = { x: mouse.x, y: mouse.y, shift: e.shiftKey }; return; } // step 9
    const s = site();
    if (!s) { say(NO_GROUND); return; } // step 7: a click off the ground says why
    const cx = (s.f.x0 + s.f.x1) / 2, cy = (s.f.y0 + s.f.y1) / 2;
    if (hero && Math.hypot(cx - hero.x, cy - hero.y) > (st?.command_r ?? 25)) { say(`Too far from your hero: build within ${Math.round(st?.command_r ?? 25)} m`); return; }
    const m = bm.place(cx, cy);
    if (m) {
      c.send(m); // the pick and facing stay on the cursor (sticky placement, one paid site per click)
      if (!me?.fw) say(SITE_WAITS); // step 8/9 (planner call 3): no worker follows you, so the site waits for a builder
    }
  };
  const cm = (e: Event) => { if (bm.picked || (human() && rows.some((r) => r.stage < 3 && (r.owner === me?.u || mayUndo(r))))) e.preventDefault(); };
  if (isPlayer) {
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    window.addEventListener("blur", blur);
    c.canvas.addEventListener("pointermove", mm);
    c.canvas.addEventListener("pointerdown", md);
    window.addEventListener("pointerup", mu);
    c.canvas.addEventListener("contextmenu", cm);
  }
  const timer = setInterval(() => send(performance.now()), 100);
  // Harness hooks, set once (CA7: never a new closure a frame); __fangScreen maps with the last frame's canvas size.
  let viewW = 1, viewH = 1;
  (window as any).__fangShadowProbe = (n?: number, mode?: "pairs" | "seq") => scene.shadowProbe(n, mode); // B1/SH9: the shadow pass alone
  let benchKind: Kind | null = null, benchGhost: ReturnType<typeof footprint> | null = null;
  (window as any).__fangGhost = (kind: Kind | null, x: number, y: number) => { benchGhost = kind && footprint(kind, x, y, true, MAP); benchKind = kind; }; // the first-sight check: a placement ghost without a mouse
  (window as any).__fangDrag = () => scene.drag.probe(); // F6: the drags in hand (review harness)
  (window as any).__fangModels = () => scene.modelStates(); // WC3: the models' load states (bench harness)
  (window as any).__fangTex = () => scene.texState(); // art 20: { asked, pending } texture files (bench waits for 0)
  (window as any).__fangLogAnim = (uid: number) => { (window as any).__fangAnimLog = scene.logAnim(uid); }; // AS6: one unit's FSM a frame
  (window as any).__fangScreen = (x: number, y: number, up = 0) => { // pool bench: map -> page px (the screenshot's)
    const [sx, sy] = scene.screenOf(x, y, viewW, viewH, up), b = c.g2.canvas.getBoundingClientRect();
    return [b.left + (sx * b.width) / viewW, b.top + (sy * b.height) / viewH];
  };

  return {
    state(g, fx, stat, now) {
      if (stat) {
        stat = st = mergeStatic(st, stat); // N1d: a partial one lies over the last
        if (stat.wings) scene.loadModels(true); // cto WC1: the S3 vampire only in a match with the wings on (once)
        speed = stat.speed ?? speed;
        lights = stat.lights ?? [];
        rows = buildingRows(stat.buildings);
        sound.buildings(rows, now / 1000); // a wall seen falling to rubble breaks
        scene.setLights(lights);
        scene.setBuildings(stat.buildings ?? [], !!stat.torch_shadows);
        scene.setNodes(stat.nodes ?? []);
        scene.setPlayers(stat.players ?? []);
        paintBuild();
        plan = person() || (isPlayer && g.me?.side === HUMANS) ? planOf(st) : null; // never for a vampire or a watcher, whatever the static holds
        town = planState(plan, rows);
        ghosts?.set(town?.ghosts ?? null);
        const up = standsLine.step(town, plan?.ver ?? 0);
        if (up) say(up, "news");
      }
      if (!mismatch && mapDiffers(st, g, FANG_MAP_HASH)) { // N2: this build's map is not the server's
        mismatch = true;
        shell.message(OLD_PAGE, "warn", OLD_PAGE_KEY);
      }
      clock.sync(g.clock ?? 0, now);
      speed = g.speed ?? speed; // an older server says it in every view
      me = g.me ?? null;
      known = g.k ?? [];
      phaseNow = g.phase ?? phaseNow;
      en = new Set(g.en ?? []);
      scene.enchanted = en; // art step 8 hook: the shared enchanted material swap (no glow, no ring)
      const was = ctl;
      ctl = keepControl(ctl, me?.cr, phaseNow === "night"); // nightfall or its death hands control back
      if (was !== ctl) { sent = ""; }
      if (person()) { vote.take(g.pv); if (Array.isArray(g.pb)) next.take(builders = g.pb, !!g.bb); }
      if (!person() && plan) { plan = town = null; ghosts?.set(null); }
      ev = isPlayer && me?.side === HUMANS ? keepList(ev, g.ev) : []; // N1c: on a change and every 2 s
      found = evidenceRows(ev).map((r) => dirWord(r.dir));
      village = villageOf(g.r);
      crew.take(g, isPlayer && me?.side === HUMANS); // VS: never for a vampire or a watcher, whatever the view holds
      paintForge();
      targets.take(g, person());
      if (Array.isArray(g.mend)) menders = g.mend;
      if (village) { village.rep = g.rep ?? 0; village.mend = menders.length; }
      if ((g.rep ?? 0) > 0) tips.add("hurt", TIP.hurt); // RP item 7: the first building listed
      scene.nightWork = phaseNow === "night";
      if (isPlayer && me?.side === HUMANS && locked !== !!g.lock) {
        scene.village.locked = locked = !!g.lock;
        say(lockLine(locked), "news");
      }
      if (g.bush) { const k = g.bush.join(","); if (k !== bushKey) { bushKey = k; scene.village.setBerries(g.bush); } }
      const ur = unitRows(g.u);
      snaps.push({ u: ur, me: g.me, dr: Array.isArray(g.dr) ? g.dr : [] }, now); // F6 dr: with the rows it names
      allies = Array.isArray(g.al) ? g.al : [];
      sel.prune(ur, me?.fl); // step 9: fallen or out of view, per server view (never per frame)
      if (human()) { // step 9 (FC7): the Ready tiles, rewritten only when the followers, the selection or a health step change
        const cells = readyCells(me?.fl, ur, sel.ids, ui.atlas, tileHp);
        const k = `${sel.version}|${JSON.stringify(me?.fl ?? [])}|${cells.map((x) => Math.round(x.hp * 10)).join(",")}|${ui.atlas ? 1 : 0}`;
        if (k !== readyKey) { readyKey = k; shell.units(cells.length ? cells : null, (id) => sel.only(id)); }
      } else if (readyKey) { readyKey = ""; shell.units(null); }
      sun = g.sun;
      setTiles();
      dimWings();
      repairTiles(now);
      paintBuild();
      paintTargets();
      const side = me?.side ?? HUMANS;
      const prevLevel = levelSeen;
      levelSeen = me?.level ?? levelSeen;
      sound.rows(g.u, now / 1000); // hits, swings, falls, work: from the rows this player sees (K2)
      for (const e of fx ?? []) {
        sound.fx(e, now / 1000, bldAt, inWall); // arrow, bell, wall blow, phase cues
        if (e.k === "nestburn" || (e.k === "raid" && e.burn)) sound.nestFire(NEST_SPOTS, now / 1000);
        const info = side !== HUMANS ? vampireInfo(e, me, prevLevel, hero?.x, hero?.y) : null;
        if (info) { say(info); continue; } // the hint slot's answer tier (bottom panel), held 4 s
        if (e.k === "enchant") { sayLine(enchantLine(e), "answer"); continue; } // step 8: the vampire's own lines
        if (e.k === "raid") { sayLine(raidLine(!!e.burn), "danger"); continue; }
        if (e.k === "nestburn") { sayLine(nestBurnLine(me?.side === HUMANS), "danger"); continue; } // step 9 (N9)
        if (e.k === "evidence") { sayLine(evidenceLine(e), "knowledge"); continue; } // step 8 (K2: only the finder gets it)
        if ((e.k === "taken" || e.k === "missing") && !(isPlayer && side === HUMANS)) delete e.c; // VS-R8: no title for a vampire or a watcher
        if (e.k === "title") { if (isPlayer && side === HUMANS) title1 ??= firstTitle(e); continue; } // VS item 9: with the name; the hint slot says it when it is free
        if (e.k === "tgset" || e.k === "tgwait") { // ST: who changed a target (all of the village); why one waits (to who set it)
          if (!person()) continue;
          if (e.k === "tgset") targetNews.add(`${e.n}|${e.i}`, editLine(e), EDIT_READ_MS); else targetNews.add(`wait|${e.i}`, waitLine(e, (k) => targets.wanted(k) > 0), WAIT_READ_MS);
          continue;
        }
        if (e.k === "smith") { const t = smithLine(e); if (t && side === HUMANS) say(t, "news"); continue; } // VS: to the player who ordered it
        if (e.k === "word") { if (person() && typeof e.line === "string") say(e.line, "news", null, 10000); continue; } // TP 13: to one player, about their building at the wall's line
        if (e.k === "wallask") { if (person()) wallAsk.take(e); continue; } // TP 13 b
        if (e.k === "empty") { const t = emptyLine(e); if (t && side === HUMANS) say(t, "news", null, 10000); continue; } // UD1: a death emptied the forge or the plan
        if (e.k === "plan") { // TP: the round is over; the plan is named
          if (!person()) continue;
          vote.close(); changing = false; next.chosen();
          const t = planLine(e, builders.length > 0);
          if (t) say(t, "news", null, 10000);
          continue;
        }
        if (e.k === "taken") { losses.add(e.n, e.at); sayLine(takenLine(e), "danger"); continue; } // audit #1 (to you only)
        if (e.k === "phase") {
          ui.phase(e.p, side);
          if (e.p === "dawn") notes.clear("burn"); // "2 lights dark tonight" still waiting: the night is over
          if (e.p === "night") losses.clear(); // audit #1: the night's tally starts
          else if (side === HUMANS) { const l = losses.dawnLine(); dawnText = l?.text ?? null; dawnFull = dawnText ?? ""; dawnShort = losses.dawnLine(true)?.text ?? ""; if (l) say(l.text, "danger", l.look, 10000); losses.clear(); }
        }
        else if (e.k === "nightsum") { // step 11 item 7: the night's lines, own side, joined to the dawn line (hint slot)
          const t = ui.nightSummary(e, dawnText);
          if (Array.isArray(e.lines) && e.lines.some((l: any) => typeof l === "string" && isRepairLine(l))) tips.skip("hurt", TIP.hurt); // this line says it
          if (t && dawnText) slot.clear("danger"); // the losses alone, just posted: this line holds them too
          dawnText = null;
          if (t) say(t, "news", { tone: "danger" }, 12000); // under a sighting (step 13)
        }
        else if (e.k === "inshadow") { if (person()) shadowNews.take(e); } // LS-R15: which building's shadow somebody was killed in
        else if (e.k === "arrow") { scene.drawBow(e.a); scene.village.shoot(e, now); } // the arrow flies `lo` s later (SOLDIER_LOOSE)
        else if (e.k === "arrowmiss") scene.village.miss(e); // fix 1b: a dodged arrow sticks in the ground, not the body
        else if (e.k === "bell") { scene.village.ring(e.b, now); if (side === HUMANS) sayLine(bellLine(e), "danger"); } // K4: a direction only
        else if (e.k === "sab") scene.sabotaged(e.b, now); // RP: the bar breaks, the brazier falls (only to who sees it)
        else if (e.k === "sabseen" && e.line) { // RP item 7: each one a line; the first bar its tip instead
          if (e.c !== "bar" || !tips.add("bar", TIP.bar, true)) say(e.line, "news", { tone: "danger" });
        }
        else if (e.k === "bhit") scene.village.shake(e.b, now); // step 8: a beast's blow shakes the wall (no debris, no text)
        else if (e.k === "report") sayLine(reportLine(sights.keep(e, now)), "report", reportKey(e)); // step 13: over any tip at once; audit #4: once per creature, refreshed in place, then it ages
        else if (e.k === "missing" || e.k === "back") {
          const l = noticeLine(e);
          if (e.k === "missing") losses.add(e.n, e.at); // audit #1: counted at dawn
          if (l) sayLine(l, e.k === "missing" ? "danger" : "knowledge");
        }
        // step 7 (FC5): why a build, an order or an Arm click did nothing (the hint slot, to you only)
        else if (e.k === "refused" || e.k === "noorder" || e.k === "armno") { const t = ui.answer(e); if (t) slot.reply(t, performance.now(), !!e.c?.startsWith("some_")); }
        else if ((e.k === "wingno" || e.k === "feedno" || e.k === "sabno") && e.why) say(e.why); // N15: why a Q / G press did nothing (hint slot, to you only)
        else if (e.k === "torchwarn" && e.n) say(torchLine(e.n), "danger", null, 5000); // item 2: the telegraph (hint slot, to you only)
        else if (e.k === "shot") say(shotLine(e.d ?? 0, e.dir ?? ""), "danger", null, 3000); // item 2: the arrow read
        else if (e.k === "named" && e.n) preyNames.set(e.uid, { n: e.n, at: e.at ?? "" }); // review V4 (no line of its own)
        else if (e.k === "coach" && e.line) say(e.line, "knowledge", null, 15000); // item 3: why you fell (hint slot, while you watch)
        else if (e.k === "parry") say(parryLine(e.n)); // N15: your wing turned a blow (info slot)
        else if (e.k === "parried") say(PARRIED_HINT); // N15: your blow was turned by its wing (hint slot)
        else if (e.k === "arm") { // N17: the info lines (to you only); s 0 a pending order, s 1 done
          const t = armLine(e, st?.arms);
          if (t) say(t);
          if (!e.s && e.r) armPend = null; // off the rack: no price to come back
          else if (!e.s && e.n && e.w) armPend = { n: e.n, w: e.w, fol: me?.fol };
          else if (e.s && armPend?.n === e.n) armPend = null;
        }
        else if (e.k === "dark") { const t = ui.dark(e); if (t) say(t, "dusk"); } // 6c: the HUD hint slot, never over the view
        else if (e.k === "burn" && e.dark) ui.note(`${e.dark} light${e.dark === 1 ? "" : "s"} dark tonight: ${bar === "wide" ? "not enough" : "little"} wood`, "warn", "burn");
        else if (e.k === "dawn") {
          const bad = e.starved ? `${e.starved} starved` : e.hungry ? `${e.hungry} hungry` : "";
          ui.note(bad ? `Dawn: ${e.fed} fed, ${bad}` : `Dawn: all ${e.fed} fed${e.came ? `, ${e.came} settler${e.came === 1 ? "" : "s"} arrived` : ""}`, bad ? "warn" : "good", "dawn");
        }
      }
      if (chanEnd) { // your own sabotage ended: the building gave way (fx "sab" of the same view), else a step or a blow
        chanEnd = false;
        const gave = (fx ?? []).find((e: any) => e.k === "sab");
        if (gave?.kd === "gate") say(WAY_IN);
        else if (!gave && me?.alive && phaseNow === "night") say(channel.stopped);
      }
      if (side !== HUMANS && me?.alive) {
        const again = seenWatch.step(me.seen_by, me.hidden); // item 2: out of the light and hidden
        if (again) say(again, "answer", null, 2500);
        if (me.act === "cover" && !coverSaid) { coverSaid = true; say(COVER_TIP, "tip"); } // item 1, once
      }
      const wl = side !== HUMANS ? wingInfo(me?.level, !!st?.wings, wingSaid) : null;
      if (wl) { wingSaid = true; say(wl, "answer", null, 8000); } // N15: the wings open (info slot), after the news above
    },

    frame(now) {
      shell.hold(scene.status === "loading");
      shell.fit();
      formBar();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const [w, h] = sizeCanvas(c.canvas, c.g2);
      if (build?.isOpen) { const [cw, ch] = canvasSize(c.canvas); build.fit(cw, ch, shell.bottomH); }
      if (smithy?.isOpen) { const [cw, ch] = canvasSize(c.canvas); if (human()) smithy.fit(cw, ch, shell.bottomH); else smithy.close(); }
      smithy?.frame();
      if (targetPanel) {
        if (targetPanel.isOpen) { const [cw, ch] = canvasSize(c.canvas); targetPanel.frame(now, cw, ch, shell.bottomH); } else targetPanel.frame(now, 0, 0, 0);
        if (targets.busy) { targets.step(now, c.send); paintTargets(); }
        const l = targetNews.waiting ? targetNews.next(now, (slot.line("news", now)?.text ?? targetNow) !== targetNow) : null;
        if (l) { targetNow = l; say(l, "news"); }
      }
      build?.frame();
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      const g2 = c.g2;
      const t = clock.t(now);
      const teams: string[] = st?.teams ?? ["Humans", "Vampires"];
      ui.top(t, speed, me, teams, village);
      if (bm.picked && !human()) drop(); // the hero died: nothing to place
      ui.status(scene.status, scene.heroModel(), me, teams, village, bm.picked ? LABEL[bm.picked] : null, sel.line(seen, me?.fl), workLine(now), human() ? crewPanel(sel.ids, crew) : null, human() ? crew.forge : null, person() ? planRow(town) : null,
        human() ? next.line(town, phaseNow === "day", !sel.ids.size ? null : sel.workers(seen, me?.fl) ? "worker" : "other") : null);
      const [phase, left, day] = clockAt(t, speed);
      const votes = person() ? vote.at(t) : null;
      if (votes && !voting) targetPanel?.close(); // a new vote comes first; opened during one, the popover hides it
      voting = !!votes;
      const open = targetPanel?.isOpen ? null : votes;
      if (open || changing && !(human() && plan && phaseNow === "day" && byStorehouse(rows, hero, PROPOSE_R + 2))) changing = false; // walked off, nightfall, or a vote began
      panel?.show(open ? voteView(open, t, nameOf) : changing ? changeView(offerRows(st?.offer, plan!.p)) : null);
      const inPanel = (l: ReturnType<HintSlot["pick"]>) => (!panel?.isOpen || !l ? l : VOTE_HIDES.has(l.tier) ? null : l.text === dawnFull ? { ...l, text: dawnShort } : l.tier === "dusk" ? { ...l, text: uprightTip(l.text) } : l); // the column's top is for what can't wait
      const noted = (l: ReturnType<HintSlot["pick"]>) => (bar === "wide" ? l : notes.pick(now, l, !!panel?.isOpen, scene.status === "loading"));
      if (hintsOn && day >= 3 && phase === "day") { hintsOn = false; stored.setItem(HINTS_DONE, "1"); }
      if (human() && village) {
        const built: Record<string, number> = {};
        for (const r of rows) if (r.stage >= 3) built[r.kind] = (built[r.kind] ?? 0) + 1;
        const lit = lights.filter((l) => l[3] !== 0).length;
        if (torch0 === null && rows.length) torch0 = built.torch ?? 0; // H5: the start's torches
        const dusk = duskLine(t, speed, HUMANS, null, (n) => barDuskLine(n, rows, MAP.village)); // item 4: every night, not only the first match
        const first = hintsOn ? firstHint({ day, phase, v: village, built, litTorches: lit, torch0: torch0 ?? 0, ringN: st?.ring_n, dusk60: !!dusk, ...(town ? { plan: planTip(town, !!dusk) } : {}) })
          ?? dayTwoHint("humans", day, phase, found) : null;
        // brief step 9: command prompt > danger > dusk > goal tip > knowledge (fangHintSlot); a waiting G/E/T prompt is never hidden
        const spot = bm.picked ? site() : null, stand = trouble(spot) ?? wallLine(spot, now); // VS: no room for a smith, TP 13 b: the wall's place; before the click
        const f = factor(speed), dayT = t - (day - 1) * (DAY_S + NIGHT_S) * f; // VS item 9: one new thing at a time, after RP's own lines
        if (!villageMet && targets.tg && targets.none && tipDue({ acts: handActs, day, phase, sinceDawn: dayT, f })) { villageMet = true; tips.add("village", VILLAGE_TIP); } // ST
        const met = meet.tick({ title: title1, day, phase, sinceDawn: dayT, f, forges: built.forge ?? 0,
          sites: rows.filter((r) => r.kind === "forge" && r.stage < 3).length, smith: !!crew.forge?.smith, wood: village.stock.wood, stone: village.stock.stone }, hintNow, tips.line ? 0 : dt * 1000);
        if (phaseNow !== "dawn" && phaseNow !== "day") { shadowNews.drop(); tips.drop("shadow", SHADOW_TIP); } // the next such morning
        const fell = slot.line("danger", now) || slot.line("news", now) ? null : shadowNews.line; // after the night's summary
        const line = noted(inPanel(slot.pick(now, { command: sel.pending ? CMD_TARGET[sel.pending] : bm.picked ? stand ?? TURN_HINT : null, news: fell && { text: fell, look: { tone: "bone" } }, dusk, tip: tips.line ?? met ?? first })));
        if (shadowNews.step(line?.text ?? null, dt * 1000)) tips.add("shadow", SHADOW_TIP);
        hintNow = line?.text ?? null;
        ui.hint(line?.text ?? null, line?.look ?? null);
        panel?.line(line && (shell.tipShowing ? `tip|${line.text}` : line.text));
        tips.step(line?.text ?? null, dt * 1000);
      } else if (isPlayer && me && me.side !== HUMANS) { // the vampire's info slot: news, then the creature you steer, then hints
        const steered = ctl === null ? undefined : seen.find((u) => u.uid === ctl)?.kind;
        const nightIn = toNightfall(t, speed);
        const goal = hintsOn ? goals.update(t, { day, phase, nightIn: nightIn ?? Infinity, me: { shade: me.shade, hp: me.hp, max: me.max, u: me.u }, units: seen,
          towers: rows.filter((b) => b.kind === "tower").map((b) => ({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 })), dens: DENS,
          village: MAP.village, litR: litRadius(lights, MAP.village), names: preyNames }) : null;
        const night1 = hintsOn && day === 1 && phase === "night" && NIGHT_S * factor(speed) - left < NIGHT1_TIP_S * factor(speed) ? NIGHT1_TIP : null;
        const dusk = duskLine(t, speed, me.side, me);
        const tip = hintsOn ? goal ?? night1 ?? dayTwoHint("vampires", day, phase, []) ?? vampireHint(day, phase, me.cr?.length ?? 0) : null;
        const odds = ritualOddsLine(seen.find((u) => u.uid === me?.u), me.level, me.act, seen, en, phaseNow === "night", me.hp, me.max); // N7 odds + the failed fight
        if (day >= 2 && phase === "night" && hero && rows.some((r) => r.kind === "gate" && r.stage >= 3 && r.hp > 0 && !r.sab && rectDist(r, hero!.x, hero!.y) <= SABOTAGE_TIP_R)) tips.add("sabotage", TIP.sabotage(SABOTAGE_S * factor(speed)));
        if (!shaded && phaseNow === "night" && me.alive && me.hidden && hero && scene.shadowAt(hero.x, hero.y)) { shaded = true; tips.add("shade", SHADE_TIP); }
        const line = noted(slot.pick(now, { command: dragHint(me) ?? odds ?? controlLine(steered), dusk, tip: tips.line ?? tip }));
        ui.hint(line?.text ?? null, line?.look ?? null);
        tips.step(line?.text ?? null, dt * 1000);
      } else { // fallen, or watching: what the top bar would say on a wider window, and the targets' own lines
        const news = person() && targetNow ? slot.line("news", now) : null;
        const line = noted(news && news.text === targetNow ? inPanel(news) : null);
        ui.hint(line?.text ?? null, line?.look ?? null);
        panel?.line(line && (shell.tipShowing ? `tip|${line.text}` : line.text));
      }
      const pair = snaps.pair(now);
      if (!pair || !st) { g2.fillStyle = "#14171a"; g2.fillRect(0, 0, w, h); return; }
      const [a, b, k] = pair;
      const units = blendUnits(a.u, b.u, k);
      scene.drags = b.dr ?? []; // F6: [vampire uid, body uid, speed x 10], the same view as the rows' states
      seen = b.u;
      dimTiles(phase !== "day");
      const mine = units.find((u) => u.uid === me?.u);
      hero = mine ? { x: mine.x, y: mine.y } : null;
      const steered = ctl === null ? undefined : units.find((u) => u.uid === ctl);
      if (steered) scene.follow(steered.x, steered.y); // step 8: the camera keeps the creature you steer centred
      else if (mine) scene.follow(mine.x, mine.y);
      else if (!me) scene.follow(MAP.village.x, MAP.village.y);
      const look = lookAt(t, speed, me?.side ?? HUMANS);
      scene.resize(w, h, dpr);
      const s = bm.picked ? site() : null;
      const poor = !!trouble(s) || !!s && !!buildItems(st, village).find((i) => i.key === bm.picked)?.poor;
      scene.village.setGhost(benchKind ?? (s ? bm.picked : null), benchGhost ?? s?.f ?? null, bm.f, poor);
      ghosts?.setNight(look.night);
      marks.update(units, sel.ids, now / 1000, floor, drawnOf); // step 9: before the draw, where they are drawn
      labels.update(units, human() || me?.side === HUMANS && isPlayer ? crew.titles : null, sel.ids, hero, { camera: scene.camera, ground: floor, drawn: drawnOf, w, h, night: look.night, dt, now });
      scene.draw(now, dt, units, look, { ...fangViewer(me, factor(speed), sun, HUMANS), follows: !steered });
      g2.drawImage(scene.renderer.domElement, 0, 0, w, h);
      const focus = steered ?? mine ?? null; // what the camera follows: the arrows' direction is taken from it
      arrows.update(isPlayer && me?.side === HUMANS, MAP.village, allies, st?.players, onScreen, w, h, focus); // step 14
      if (isPlayer && me && hero) { // step 7 edge plaques: canvas edge only, from this player's own view (K1)
        const live: [number, number, number, number][] = [];
        for (const u of units) if (u.kind === KIND.vampire && !isBody(u.state)) live.push([u.uid, u.kind, u.x, u.y]);
        const scr = (x: number, y: number) => scene.screenOf(x, y, w, h);
        // audit #6: a last-known vampire goes at dawn, when stale, or once its spot has been on screen a while
        const kn = me.side === HUMANS ? freshKnown(known, phase === "dawn" || phase === "day", (x, y) => {
          const [sx, sy] = scr(x, y); return sx >= 0 && sx <= w && sy >= 0 && sy <= h;
        }) : known;
        const wants = plaqueWants(me.side, me.side === HUMANS ? live : [], kn, hero.x, hero.y);
        let avoid: [number, number][] = [];
        if (wants.length) { // audit #6: never on a torch or an edge arrow
          for (const l of lights) { avoid.push(scene.screenOf(l[0], l[1], w, h, 2.2)); avoid.push(scene.screenOf(l[0], l[1], w, h)); }
          for (const a of arrows.arrows) if (a.on) avoid.push([a.x, a.y]);
          if (me.side === HUMANS && !plaqueSaid) { plaqueSaid = true; say(PLAQUE_MEANING, "knowledge"); }
        }
        fades.update(placePlaques(wants, scr, w, h, avoid), now / 1000, dt);
        avoid = [];
        for (const it of fades.items(now / 1000)) drawPlaque(g2, it);
      }
      for (let i = 0; i < arrows.arrows.length; i++) drawArrow(g2, arrows.arrows[i], i === 0);
      sound.ensureLoaded(); // the first frame after a click unlocked audio
      const ear = mine ?? steered ?? null; // your own hero / vampire (else the creature you steer, else the camera's point)
      sound.listen(me?.u, me?.side ?? HUMANS, ear ? ear.x : NaN, ear ? ear.y : NaN, w, h);
      sound.frame(now / 1000, look.night, sun, lights, look.torches);
      (window as any).__fangInfo = scene.info(); // B1: renderer.info of the real frame (harness reads it)
      viewW = w; viewH = h; // the harness hooks below (set once at mount) read the last frame's size
    },

    busy: () => scene.status === "loading",
    notice: shell.notice,

    destroy() {
      clearInterval(timer);
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("blur", blur);
      c.canvas.removeEventListener("pointermove", mm);
      c.canvas.removeEventListener("pointerdown", md);
      window.removeEventListener("pointerup", mu);
      boxEl.remove();
      marks.dispose();
      c.canvas.removeEventListener("contextmenu", cm);
      c.canvas.removeEventListener("wheel", wheel);
      build?.destroy();
      smithy?.destroy();
      targetPanel?.destroy();
      labels.dispose();
      panel?.destroy();
      ghosts?.dispose();
      shell.destroy();
      sound.destroy();
      scene.destroy();
    },
  };
}

