import { catchTexts } from "./chonkCatchLogic";
import { denyTipLine, hookTipLine, riverSnacks, teamKillLine } from "./chonkRiverLogic";
import { play } from "../audio";
import { CHONK_SFX } from "./chonkSounds";
import { Blood, drawMeatHooks, drawRiverFlow } from "./chonkArt";
import { ChainBatch, aimEnd, chainFade, type Rect } from "./chonkChain";
import { HookMotion } from "./chonkHookMotion";
import { FogLayer, TerrainLayer, viewWorld } from "./chonkTerrain";
import { chonkFit } from "./chonkFitLogic";
import { blendById, color, Snapshots, toWorld, type Fit } from "../util";
import { arenaInput } from "./input";
import { Hud } from "./hud";
import { CHONK_STOP_KEY } from "./chonkShopLogic";
import { drawQueue } from "./queuePath";
import { FOG, enemyBank } from "./chonkFog";
import { BankFog } from "./chonkBank";
import { BANK_SWITCH, revealSet, revealSources, seenDepth } from "./chonkBankLogic";
import { FountainFx, drawFountain } from "./chonkFountain";
import { FOUNTAIN_R, fountainAt } from "./chonkFountainLogic";
import { ChonkOrcs } from "./chonkOrcs";
import { ArmFlights } from "./chonkArm";
import { GrapplePulls, drawFlyingGrapples, grapnelEye, preloadGrapnel, ropeTo } from "./chonkGrapple";
import { WadeFx } from "./chonkWade";
import { Bodies, headTop } from "./chonkBodyLogic";
import { FlareFx } from "./chonkFlare";
import { WallFx } from "./chonkWall";
import { ItemFx } from "./chonkItems";
import { surfaceLift, waterDepth } from "./chonkWadeLogic";
import { PAD, headAbove } from "./chonkOrcsLogic";
import { Shop, loadGroupAtlas } from "./shop";
import { CHONK_GRID, CHONK_STOP_AT, HOLD_CAST, PASSIVE, SLOT_HOT, SlotLooks, armGrab, armLanding, flareText, slotKey, slotKeyUp, type Body } from "./chonkInventoryLogic";
import { keepX, labelStack, stallFrame, stallPlace, type Box, type Tag } from "./chonkStallLogic";
import { CatalogAsk, ITEM_KEYS, SHOP, chonkItemShopItems, chonkShopItems, goldPopups, hotkeySlot, onStall, reachTick, type ChonkStatic,
  type InvRow, type ItemCatalog } from "./chonkShopLogic";
import { ShopAvailability, shopCue, spriteCss, type Atlas } from "./shopLogic";
import { SHIELD_COLOR, Wards } from "./chonkShieldLogic";
import { keepBlocks, rulesNotice } from "./chonkStateLogic";
import { SAVE_COLOR, chonkBoard, chonkHook, chonkStatus, wallSaveText } from "./chonkHudLogic";
import type { ScoreRow } from "./hudLogic";
import { HEADSHOT_COLOR, HEADSHOT_PX, HEADSHOT_TEXT, HEADSHOT_TIP_ID, HeadshotTip, SERIF, headshotToast, headshotTextY,
  teammateDragsEnemy, killToast } from "./chonkHeadshotLogic";
import { bar, canvasSize, drawFx, label, sizeCanvas, type Fx, type GameCtx, type GameClient } from "./types";

const TEAM = ["#ff7b54", "#4cc9f0"];
const BLANK_TILE = (key: string) => ({ key, hot: "", label: "", icon: "", desc: "", onClick: () => {}, blank: true });
const CUE = shopCue(SHOP); // "U: shop"
const SNACK: Record<string, [string, string]> = { speed: ["⚡", "#ffe066"], double: ["✖2", "#ff6b6b"], big: ["◎", "#b197fc"], heal: ["✚", "#69db7c"] };

/** The last drawn frame's cost (ms, the whole frame() call): read by the C44 bench (chonkBenchPreview.ts). */
export const chonkFrameCost = { ms: 0 };

export default function chonk(c: GameCtx): GameClient {
  const snaps = new Snapshots<any>(100);
  let f: Fit | null = null;
  const fx: Fx[] = [];
  const orcs = new ChonkOrcs(); // owner: real monsters (the orc); the old blobs only until the art has loaded
  let lastFrame = performance.now();
  const input = c.role === "player" ? arenaInput(c.canvas, () => f, c.send, { " ": "hook" }, "hook") : null;
  // the shared HUD (hud.ts): your counters on top, you in the bottom panel, Stop (X: clears your move orders). Owner
  // 2026-12-12: "s is bound to wasd down", so Chonk's Stop is X (free: WASD/arrows walk, Space hooks, U shop, 1-7 buy)
  const shell = new Hud(c, { game: "chonk-sticks", log: true, grid: CHONK_GRID, stopAt: CHONK_STOP_AT, onStop: () => input?.act("stop"), stopKey: CHONK_STOP_KEY });
  const blood = new Blood();
  const terrain = new TerrainLayer(), fogLayer = new FogLayer();
  const bankFog = new BankFog(), reveals = revealSet(); // the rockless bank's fog (BANK_SWITCH on: plan step 3/4)
  const fountainFx = new FountainFx(); // the river fountain's hits (BANK_SWITCH on: plan step 3b/4)
  const itemFx = new ItemFx(); // totems and mines: baked posts and pots, plant/settle, topple/snap, blasts, hooked pots (step 7)
  const arms = new ArmFlights(); // Giant's Arm flights (step 7 D)
  const lodgedRopes: [number, number, number, number][] = []; // (reused each frame)
  const pulls = new GrapplePulls(); // grapple pulls: the caster's rope pose, the landing, the reel-in (step 7 F)
  const grapPose = pulls.pose;
  preloadGrapnel();
  const wallFx = new WallFx(); // placed Walls: baked stakes, shudder, lean, collapse, lodged grapples (step 6)
  const wallSpots: [number, number][] = [], wallBites: [string, number, number][] = [];
  const flareFx = new FlareFx(); // thrown Flares: the burning stick and its smoke (step 5; the fog's cutout is bankFog's)
  const drawnBodies = new Bodies(); // where each chonk is drawn this frame (held, thrown, pulled)
  const wade = new WadeFx(); // chonks wading the ford: rings, wakes, splashes (BANK_SWITCH on: plan step 3c/4)
  let river: [number, number] = [0, 0];
  const depthAt = (x: number, y: number) => waterDepth(x, y, river);
  const lineOf = (id: string) => orcs.lineOf(id);
  const live: any = { chonks: [], hooks: [], me: null, fx_on: null, grapples: null };
  const fpos: [number, number] = [0, 0];
  const fountainPos = (fr: number[]): [number, number] => { fpos[0] = fr[0]; fpos[1] = fr[1]; return fpos; };
  const chains = new ChainBatch(), seenRect: Rect = [0, 0, 0, 0], aim = new Float64Array(3); // reused every frame (HL5/HL6)
  const DASH = [3, 6], NO_DASH: number[] = [];
  let hookOut = false; // my hook is in flight (the Hook tile shows it out; one hook at a time)
  const motion = new HookMotion(); // step 3e: each hook's tip along its chain, its head's angle, its catch (HC9, AD-A2/A4)
  const hookAngle = motion.angles; // the way each hook's head points (along its chain)
  // 3f round 2: whose hooks are an enemy's (they may leave my view into the fog): the roster's banks, rebuilt on change
  let viewTeam = -1, rosterRef: any = null;
  const teamOf = new Map<any, number>();
  const isEnemy = (o: any) => { const tm = teamOf.get(o); return viewTeam >= 0 && tm !== undefined && tm !== viewTeam; };
  let lastMotion = performance.now();
  // the shop (plan 2026-12-08 step 5): a stall at your bank's outer middle. Owner 2026-12-11: it never pops up by
  // itself; U, the HUD's Shop tile or a click on your stall opens it while you're in reach (the tile lights and the status
  // box says "U or click the stall" then; feedback 3b0742a7: no cue drawn over the map); it closes on its own when you walk off. It's also open to you while you're down (server
  // `me.shop` = can_shop: dead, or alive at your stall). The client only sends intent ({act: "buy", slot});
  // range, price, cap and slot are the server's checks.
  let stat: ChonkStatic | null = null;
  let near = false; // I can shop now (server me.shop)
  let atStall = false; // ... and I'm standing at my stall (alive): the lantern burns
  let myTm = -1;
  // gold floats ("+100g team", Comeback, Bounty) ride in the label stack over my chonk (labelStack), not as free fx
  const floats: { text: string; color: string; t0: number; life: number; px: number }[] = [];
  const widths = new Map<string, number>(); // text width per font size + text (measured once each)
  const tw = (g2: CanvasRenderingContext2D, text: string, px: number) => {
    const k = `${px}|${text}`;
    let v = widths.get(k);
    if (v === undefined) {
      if (widths.size > 400) widths.clear();
      g2.font = `600 ${px}px system-ui, sans-serif`;
      widths.set(k, v = g2.measureText(text).width);
    }
    return v;
  };
  let hsStore: Storage | null = null;
  try { hsStore = window.localStorage; } catch { /* no storage: once per page */ }
  const hsTip = new HeadshotTip(hsStore); // step 7: "Hook the dragged enemy for a HEADSHOT", once per game
  const wards = new Wards(); // step 8: the spawn-shield ward bubbles (pre-baked, one drawImage per shielded orc)
  const radiusOf = new Map<string, number>(); // display name -> last seen radius (<= 10 chonks)
  let lastG: any = null; // the last full state: the server sends board and map only when they change (tech C3)
  const avail = new ShopAvailability();
  // inventory (plan step 8): six slots Q E R F G C. The catalog (names, prices, text) comes from the server once per
  // version (C36, cached in localStorage); `me.inv` is my slots. The client sends intent only (buy, use at the cursor,
  // sell): range, side, cooldown, charges and the free slot are the server's checks (tech X2, C33).
  let catalog: ItemCatalog | null = null, catalogV: unknown = null;
  const catalogAsk = new CatalogAsk(); // asks again until the catalog arrives (a dropped ask left the shop "Loading")
  const askCatalog = (now: number, force = false) => {
    if (c.role === "player" && stat?.items_v !== undefined && catalogAsk.due(catalogV !== stat.items_v, now, force)) c.send({ act: "items" });
  };
  let inv: InvRow[] = [0, 0, 0, 0, 0, 0];
  const slotLooks = new SlotLooks(), slotMemo: string[] = [];
  let itemAtlas: Atlas | null = null;
  if (c.role === "player" && SHOP.groups?.[0]) loadGroupAtlas("chonk-sticks", SHOP.groups[0]).then((a) => { itemAtlas = a; slotMemo.length = 0; }).catch(() => { /* letters only */ });
  const shop = c.role === "player" ? new Shop(c.hud, SHOP, "chonk-sticks",
    (key) => c.send(ITEM_KEYS.includes(key) ? { act: "buy", item: key } : { act: "buy", slot: key }),
    (key) => { const i = inv.findIndex((r) => r !== 0 && r[0] === key); if (i >= 0) c.send({ act: "sell", slot: i }); }) : null;
  const cursor = (): [number, number] | null => (f && input ? [(input.mouse.x - f.ox) / f.s, (input.mouse.y - f.oy) / f.s] : null);
  let armAim: { slot: number; grab: string } | null = null; // Giant's Arm held: its grab target, then the landing target
  const bodies = (): Body[] => ((lastG?.chonks ?? []) as any[]).map((ch) => ({ id: ch.id, x: ch.x, y: ch.y, r: ch.r, tm: ch.tm, sh: ch.sh }));
  const useSlot = (i: number, held = false) => {
    const r = inv[i], me = lastG?.me;
    if (!r) { shell.message(`Slot ${SLOT_HOT[i]} is empty: buy items in the shop (U at your stall)`, "#ffd43b", "slot"); return; }
    const name = catalog?.[r[0]]?.name ?? r[0];
    if (PASSIVE.has(r[0])) { shell.message(`${name} is always on`, "#ffd43b", "slot"); return; }
    const p = cursor();
    if (!p || !me) return;
    if (HOLD_CAST.has(r[0]) && held) { // Giant's Arm from its key: grab now, throw on release
      const mine = bodies().find((b) => b.id === me.id);
      const g = mine && armGrab(mine, bodies(), p[0], p[1]);
      if (!g) { shell.message(`${name}: no chonk close enough to grab`, "#ffd43b", "slot"); return; }
      armAim = { slot: i, grab: g.id };
      return;
    }
    c.send({ act: "use", slot: i, tx: Math.round(p[0]), ty: Math.round(p[1]) });
  };
  const releaseArm = () => {
    const aim0 = armAim, me = lastG?.me, p = cursor();
    armAim = null;
    if (!aim0 || !me || !p) return;
    const all = bodies(), mine = all.find((b) => b.id === me.id), g = all.find((b) => b.id === aim0.grab);
    if (!mine || !g) return;
    const land = armLanding(mine, g.id, all, p[0], p[1]);
    c.send({ act: "use", slot: aim0.slot, px: Math.round(g.x), py: Math.round(g.y), tx: Math.round(land?.x ?? p[0]), ty: Math.round(land?.y ?? p[1]) });
  };
  const toggleShop = () => { // key and click handlers only (the per-frame path can only close it: shopLogic C5)
    if (!shop) return;
    if (shop.isOpen) shop.close();
    else if (near) { shop.open(); askCatalog(performance.now(), true); }
    else shell.message("Walk up to your shop (the stall at your bank's outer edge) to buy, or shop while you're down", "#ffd43b", "shop");
  };
  const slotTiles = SLOT_HOT.map((hot, i) => ({ key: `slot-${i}`, hot, label: "Empty", icon: hot, desc: `Empty slot (${hot}): buy items in the shop`,
    onClick: () => useSlot(i) }));
  // the Hook is a tile with its cooldown (owner 2026-12-13: nothing over the play area; it was a box over the river)
  if (c.role === "player") shell.setTiles([{ key: "hook", hot: "Space", label: "Hook", icon: "🪝",
    desc: "throw your hook at the mouse (Space or left click)", onClick: () => input?.act("hook") },
  // the six slots (a click uses the slot at the mouse; never buys: buying is the shop popover's alone), as a 5 x 2 grid
  // (art ruling 2026-12-17): Hook Q E R Shop / Stop F G C blank; the Hud puts Stop at CHONK_STOP_AT
  ...slotTiles.slice(0, 3),
  shop ? { key: "shop", hot: SHOP.key.toUpperCase(), label: "Shop", icon: "⚒",
    desc: "the seven upgrades and the items: lit while you stand at your stall (or click the stall); click one to buy", onClick: toggleShop }
    : BLANK_TILE("no-shop"),
  ...slotTiles.slice(3), BLANK_TILE("blank")]);
  let hookMax = 0; // the longest cooldown seen since the hook was last ready (upgrades shorten it)
  let boardOf: unknown = null, boardRows: ScoreRow[] = [];
  const kd = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === "INPUT" || e.repeat || e.ctrlKey || e.metaKey || e.altKey || c.role !== "player") return;
    const k = e.key.toLowerCase();
    const si = slotKey(e);
    if (si !== null) { useSlot(si, true); return; }
    if (k === SHOP.key) toggleShop();
    else if (k === "escape" && armAim) armAim = null;
    else if (k === "escape" && shop?.isOpen) shop.close();
    else { const slot = hotkeySlot(k, near); if (slot) c.send({ act: "buy", slot }); }
  };
  const ku = (e: KeyboardEvent) => { if (armAim && slotKeyUp(e) === armAim.slot) releaseArm(); };
  window.addEventListener("keydown", kd);
  window.addEventListener("keyup", ku);
  /** The slot tiles: relabel + icon + classes only when a slot's item changes, the rest through bar.update (C42). */
  const paintSlots = (now: number) => {
    const looks = slotLooks.looks(inv, catalog);
    looks.forEach((l, i) => {
      const key = `slot-${i}`;
      const memo = `${l.item}|${l.label}|${itemAtlas ? 1 : 0}`;
      if (slotMemo[i] !== memo) {
        slotMemo[i] = memo;
        shell.bar.relabel(key, { icon: l.item ? "" : SLOT_HOT[i], label: l.label, desc: l.desc });
        const tile = shell.bar.tileEl(key), ic = tile?.querySelector(".ic") as HTMLElement | null;
        tile?.classList.toggle("empty", l.empty);
        tile?.classList.toggle("passive", l.passive);
        const fr = l.item && itemAtlas?.frames[l.item];
        if (ic && fr && itemAtlas) {
          const sp = spriteCss(itemAtlas, fr, 50), pic = document.createElement("span");
          pic.className = "slot-pic";
          Object.assign(pic.style, { width: `${sp.w}px`, height: `${sp.h}px`, backgroundImage: `url("${itemAtlas.image}")`,
            backgroundSize: sp.size, backgroundPosition: sp.pos });
          ic.replaceChildren(pic);
        }
      }
      shell.bar.update(key, { cost: l.cost, cool: l.cool, fill: l.fill, dim: l.dim }, now);
    });
  };
  // a left click on your own stall opens the shop instead of throwing (capture: runs before arenaInput's hook throw)
  const stallClick = (e: PointerEvent) => {
    const r = stat?.shops[myTm];
    if (e.button !== 0 || !shop || !f || !r) return;
    const b = c.canvas.getBoundingClientRect(), p = toWorld(f, e.clientX - b.left, e.clientY - b.top);
    if (!onStall(p.x, p.y, r)) return;
    e.stopImmediatePropagation();
    toggleShop();
  };
  if (shop) c.canvas.addEventListener("pointerdown", stallClick, { capture: true });
  /** Blood erupts out of whoever the hook hit, sprayed away from the thrower. */
  const gore = (g: any, e: any, now: number, n: number) => {
    const hk = (g.hooks as any[]).reduce((best: any, h: any) => !best || Math.hypot(h.x - e.x, h.y - e.y) < Math.hypot(best.x - e.x, best.y - e.y) ? h : best, null);
    const o = hk && (g.chonks as any[]).find((ch: any) => ch.id === hk.o);
    const dir = o ? Math.atan2(e.y - o.y, e.x - o.x) : hk ? hookAngle.get(hk.o) ?? 0 : Math.random() * Math.PI * 2;
    blood.erupt(e.x, e.y, dir, now, n);
  };

  /** My name, then the gold floats: one stack in that order, kept in the view (labelStack). The "U: shop" cue is the
   *  HUD's (lit Shop tile, status "U or click the stall"), never drawn over the map (feedback 3b0742a7). */
  const drawMyLabels = (g2: CanvasRenderingContext2D, ch: any, nameY: number, feetY: number, seen: Box, avoid: Box[], now: number) => {
    const texts: { text: string; px: number; color: string; a: number }[] = [{ text: nameText(ch), px: 12, color: TEAM[ch.tm], a: 1 }];
    for (let i = floats.length - 1; i >= 0; i--) if (now - floats[i].t0 >= floats[i].life) floats.splice(i, 1);
    for (const fl of floats) if (now >= fl.t0) texts.push({ text: fl.text, px: fl.px, color: fl.color, a: 1 - (now - fl.t0) / fl.life });
    const tags: Tag[] = texts.map((x) => ({ w: tw(g2, x.text, x.px), px: x.px }));
    const st = labelStack(ch.x, nameY, feetY, tags, seen, avoid);
    texts.forEach((x, i) => {
      g2.globalAlpha = Math.max(0, x.a);
      label(g2, x.text, st.at[i].x, st.at[i].y, x.px, x.color);
    });
    g2.globalAlpha = 1;
  };

  return {
    state(g, events, st, now) {
      if (st) stat = st;
      if (g.items) { // the catalog I asked for (C36): kept for this version, cached for the next visit
        catalog = g.items; catalogV = g.items_v; slotMemo.length = 0;
        try { window.localStorage.setItem("chonk-items", JSON.stringify({ v: g.items_v, items: g.items })); } catch { /* no storage */ }
      }
      if (stat?.items_v !== undefined && catalogV !== stat.items_v && c.role === "player") {
        let cached: any = null;
        try { cached = JSON.parse(window.localStorage.getItem("chonk-items") ?? "null"); } catch { /* none */ }
        if (cached?.v === stat.items_v) { catalog = cached.items; catalogV = cached.v; slotMemo.length = 0; }
      }
      askCatalog(now);
      if (g.me?.inv) inv = g.me.inv;
      const rules = rulesNotice(g.rules_v); // step 3a (HC12): only in the static block, so once per change
      if (rules) shell.message(rules, "warn", "rules");
      g = lastG = keepBlocks(g, lastG);
      snaps.push(g, now);
      const myId = g.me?.id;
      near = !!g.me?.shop;
      atStall = near && !!g.me?.alive;
      myTm = g.me?.tm ?? -1;
      if (shop && stat && g.me) {
        if (avail.update(near, shop.isOpen) === "close") shop.close();
        if (avail.changed) shell.bar.update("shop", { ready: near }); // the lit tile: class toggled on change only (C2)
        if (near || shop.isOpen) shell.hideTip("afford"); // that tip said "walk up to the stall": done (only that tip, not the headshot tip)
        const items = chonkShopItems(stat, g.me.up ?? {});
        shop.update([...items, ...chonkItemShopItems(catalog, inv)], g.me.gold ?? 0, !near);
        shell.afford(g.me.gold ?? 0, items.filter((i) => i.level < i.max).map((i) => ({ label: i.label, cost: i.cost,
          how: "walk up to the stall at your bank's outer edge (or while you're down), press U and click it" })));
      }
      if (g.me && !hsTip.shown) {
        const tm = new Map((g.board as any[]).map((r: any) => [r.id, r.tm]));
        const text = hsTip.check(!!g.me.alive && g.me.cd <= 0, teammateDragsEnemy(g.chonks, g.hooks, g.me.id, g.me.tm, (id) => tm.get(id)));
        if (text) shell.showTip(text, HEADSHOT_TIP_ID, () => hsTip.seen(), () => hsTip.cut());
      }
      for (const ch of g.chonks as any[]) radiusOf.set(ch.n, ch.r); // the victim's size for HEADSHOT's place (gone once dead)
      wards.update(g.chonks, now); // a shield gone with time left pops (an early break)
      for (const e of events) {
        if (e.k === "throw") {
          play(CHONK_SFX.throw, { vol: 0.5 });
          const by = (g.chonks as any[]).reduce((best: any, ch: any) =>
            !best || Math.hypot(ch.x - e.x, ch.y - e.y) < Math.hypot(best.x - e.x, best.y - e.y) ? ch : best, null);
          if (by) orcs.thrown(by.id);
        }
        else if (e.k === "arm") { // Giant's Arm (step 7 D): the thrower heaves, the thrown one flails up (its lob: arms)
          const idOf = (name: string) => (g.roster ?? []).find((r: any) => r[1] === name)?.[0];
          const by = idOf(e.by), v = idOf(e.v);
          if (by && v) { orcs.heaved(by, v); arms.grabbed(v, by); } // its hand holds it first (the hoist)
        }
        else if (e.k === "hit") { play(CHONK_SFX.hooked, { vol: 0.7 }); gore(g, e, now, 30); }
        else if (e.k === "chomp") { // step 12: at the catch, with the catch's total (one number); the drop is silent
          play("slime1", { vol: 0.8 }); gore(g, e, now, 18);
          for (const c of catchTexts(e)) fx.push({ kind: "text", text: c.text, x: e.x, y: e.y + c.dy, t0: now, life: c.life, color: c.color });
        }
        // C47: a kill feed line (headshot, kill, save) whose spot is in my fog comes without x, y: the HUD
        // message only, nothing drawn on the map
        else if (e.k === "headshot") { // step 7: two hooks in one chonk, the second an enemy's: instant kill
          play("headshot", { vol: 0.8 });
          if (hasSpot(e)) gore(g, e, now, 60);
          if (hasSpot(e)) fx.push({ kind: "text", text: HEADSHOT_TEXT, x: e.x, y: headshotTextY(e.y, radiusOf.get(e.v)), t0: now, life: 1600, color: HEADSHOT_COLOR, size: HEADSHOT_PX, font: SERIF });
          shell.log(headshotToast(e));
        } else if (e.k === "kill") {
          orcs.died(e.vid);
          play(CHONK_SFX.death, { vol: 0.6, exact: true });
          if (hasSpot(e)) fx.push({ kind: "burst", x: e.x, y: e.y, t0: now, life: 700, color: "#fff3bf" });
          const tk = teamKillLine(e); // D3: a team-kill: one feed line for everyone, never the killer's level-up
          const kt = tk ? null : killToast(e, myId);
          if (tk) shell.log(tk, e.vid === myId ? "warn" : "normal");
          const deny = denyTipLine(e, myId); // step 13: the denied player's death tip, in the HUD log
          if (deny) shell.log(deny, "warn");
          if (kt) shell.log(kt.text, e.vid === myId ? "warn" : "good"); // yours: brass; your death: rust (the log rate-caps bursts)
          const mine: any = g.me && (g.chonks as any[]).find((ch: any) => ch.id === myId);
          goldPopups(e, myId, g.me?.tm).forEach((p, i) => {
            if (mine) floats.push({ text: p.text, color: p.color, t0: now + 120 * i, life: p.big ? 1600 : 1100, px: p.big ? 16 : 14 });
            else if (hasSpot(e)) fx.push({ kind: "text", text: p.text, x: e.x, y: e.y - 16 * i, t0: now + 120 * i, life: p.big ? 1600 : 1100, color: p.color });
          });
        } else if (e.k === "spark") { // a hook bounced off the fountain (step 4 server: {x, y, dx, dy}): sparks, chips, the clang
          fountainFx.spark(e.x, e.y, e.dx, e.dy, now + snaps.delay); play("anvil", { vol: 0.55, gap: 0.1 }); // (drawn 100 ms behind)
        } else if (e.k === "bite") { // a grapple bit the fountain's rim (step 4 server: {x, y, r, s, o}): dust, chips, lodged for s
          fountainFx.bite(e.x, e.y, e.r ?? 13, e.s ?? 0.4, e.o ?? "", now + snaps.delay); play("thud2", { vol: 0.3, gap: 0.1 });
        } else if (e.k === "clang") { play("anvil", { vol: 0.7 }); fx.push({ kind: "text", text: "CLANG", x: e.x, y: e.y, t0: now, life: 700, color: "#dee2e6" }); }
        else if (e.k === "boing") { play(CHONK_SFX.bounce, { vol: 0.45, gap: 0.2 }); wallFx.struck(e.x, e.y, now + snaps.delay); }
        else if (e.k === "spawn") play(CHONK_SFX.revive, { vol: 0.5 }); // a chonk respawned (fogged ones never reach me)
        else if (e.k === "grapple") wallFx.struck(e.x, e.y, now + snaps.delay); // bit a Wall: it shudders (lodged: from g.grapples)
        else if (e.k === "wall_down") wallFx.down(e.x, e.y, now + snaps.delay);
        else if (e.k === "nouse") { if (typeof e.why === "string") shell.message(e.why.slice(0, 120), "#ffd43b", "slot"); } // step 16: why no mine (sent to me only), HUD line
        else if (e.k === "flare") { if (e.tm === myTm && typeof e.n === "number") shell.message(flareText(e.n), "#ffd8a8", "flare"); } // G6: HUD line only
        else if (e.k === "mine") itemFx.blast(e.x, e.y, now + snaps.delay, river); // step 7: a burst (a water column in the river)
        else if (e.k === "totem_down") itemFx.down(e.x, e.y, now + snaps.delay); // snaps and falls the way it was hit
        else if (e.k === "disarm") itemFx.disarm(e.x, e.y, now + snaps.delay, river); // the hooked pot drops at the thrower's feet
        else if (e.k === "save") {
          // step 3d/3e: a Wall cut the chain and dropped its catch: SAVED in the HUD message line only, never on the map
          if (e.cut) shell.message(wallSaveText(e), SAVE_COLOR, "save");
          else if (hasSpot(e)) fx.push({ kind: "text", text: "SAVED", x: e.x, y: e.y, t0: now, life: 800, color: SAVE_COLOR });
        }
        else if (e.k === "hooktip") { const tip = hookTipLine(e, myId); if (tip) shell.log(tip, "teach"); } // D2: in the HUD log
        else if (e.k === "snack") { play("chips2", { vol: 0.6 }); shell.log(`${e.who} grabbed ${e.kind}`); }
        else if (e.k === "snag") play("ratchet", { vol: 0.4 });
        else if (e.k === "thunk") play("thud2", { vol: 0.2, gap: 0.15 });
        else if (e.k === "buy") { if (e.pid === myId) play("chips1|chips2", { vol: 0.5 }); if (e.lv === 20) shell.message(`${e.who} maxed ${stat?.stats[e.slot]?.label ?? e.slot}!`, "#ffd166", "maxed"); }
        else if (e.k === "block") { // a hook bounced off a spawn shield: say so loudly (owner 2026-12-11)
          play("anvil", { vol: 0.4, gap: 0.2 });
          fx.push({ kind: "text", text: "BLOCKED", x: e.x, y: e.y, t0: now, life: 900, color: SHIELD_COLOR });
          fx.push({ kind: "burst", x: e.x, y: e.y, t0: now, life: 400, color: SHIELD_COLOR });
        }
      }
    },
    frame(now) {
      const tf = performance.now(); // the whole frame's cost (chonkFrameCost: the C44 bench reads it)
      shell.fit();
      const cv = canvasSize(c.canvas);
      shop?.fit(cv[0], cv[1], shell.bottomH);
      const [w, h] = sizeCanvas(c.canvas, c.g2);
      const g2 = c.g2;
      g2.fillStyle = "#10151c";
      g2.fillRect(0, 0, w, h);
      const pair = snaps.pair(now);
      if (!pair) return;
      const [a, b, t] = pair;
      const g = b;
      // owner 2026-12-12: "use the whole screen - not just a sliver": the map as large as fits; the few % left over is
      // scenery (grass past the back edges, river and banks past top and bottom) beyond a rock lip (review 1)
      f = chonkFit(w, h, g.w, g.h);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const view = { cw: w, ch: h, s: f.s, ox: f.ox, oy: f.oy, dpr };
      // banks, river bed, rocks, scenery: real textures (owner: "all of the terrain is dev graphics"), cached (tech C25)
      const bare = BANK_SWITCH.rockless; // on since plan step 4 (off: the old rocks and rock-shadow fog, previews only)
      terrain.draw(g2, g, view, bare);
      const vw = viewWorld(view); // once per frame (CTO step-3 nit): the river, the fog and the labels' room
      const vy0 = vw[1], vy1 = vw[3];
      g2.save();
      g2.translate(f.ox, f.oy);
      g2.scale(f.s, f.s);
      drawRiverFlow(g2, vy0, vy1, g.river, now, bare); // (switch on: the ford's flow lines too)
      // the river fountain (plan step 3b): where the server says (map block `fountain` [x, y, r], step 4), else the middle
      const fountain = !bare ? null : g.fountain ? fountainPos(g.fountain) : fountainAt(g.river, g.h);
      if (fountain) {
        const fr = g.fountain?.[2] ?? FOUNTAIN_R; // step 3a (HC11): drawn at the server's r, the circle hooks reflect off
        fountainFx.at(fountain[0], fountain[1], fr);
        drawFountain(g2, fountain[0], fountain[1], now, fr);
      }
      orcs.occlude(fountain);
      g2.save(); g2.beginPath(); g2.rect(0, -g.h, g.w, 3 * g.h); g2.clip(); // the stalls' shadows stop at the map's outer edges
      stat?.shops.forEach((r, tm) => drawStall(g2, r, tm, g.me?.tm === tm && atStall)); // the lantern burns while I'm at it
      g2.restore();
      blood.draw(g2, now);
      const chonks = blendById(a.chonks, b.chonks, t, (e: any) => e.id, (e: any) => e.a, (e: any, v) => (e.a = v));
      // step 3e (HC9): each tip runs along its chain between snapshots, a dragged chonk rides it (one pass a frame: the
      // fog's reveal holes, the chains and the heads below share them)
      const mdt = Math.min(0.1, (now - lastMotion) / 1000);
      lastMotion = now;
      if (g.roster !== rosterRef) { rosterRef = g.roster; teamOf.clear(); for (const r of g.roster ?? []) teamOf.set(r[0], r[2]); }
      viewTeam = g.me ? g.me.tm : -1;
      motion.update(a, b, t, mdt, isEnemy);
      motion.drags(a, b, t, mdt, chonks, now);
      const hooks = motion.list;
      const pos = new Map(chonks.map((ch: any) => [ch.id, ch]));
      // the visible world rect (the canvas ends at the bottom panel)
      seenRect[0] = vw[0]; seenRect[1] = vw[1]; seenRect[2] = vw[2]; seenRect[3] = (h - f.oy) / f.s;
      // meat hooks on chains (owner: "this needs to be a meat hook on a chain"). The chain is the server's path
      // (step 3d: thrower -> paid-out chain -> throw point -> bounces -> tip), rounded at the bends, every chain in one
      // clipped batch (HL5). AD-A5: drawn under the fog, faded out where it enters the fog (the server cuts it there).
      itemFx.draw(g2, g.fx_on, now, g.river, g.hooks, pos as any); // totems and planted mines (under the chains and the orcs)
      wallFx.draw(g2, g.fx_on, now, g.river, g.grapples, pos as any); // the Walls (under the chains and the orcs)
      orcs.occludeWalls(wallFx.standing(wallSpots));
      chains.reset();
      hookOut = false;
      for (const hk of hooks) if (hk.o === g.me?.id) hookOut = true;
      motion.emit(chains, pos);
      for (const l of fountainFx.holds(now)) { // a grapple lodged on the fountain's rim: its chain back to the puller (straight)
        const o: any = pos.get(l.o);
        if (o) { const [ex, ey] = grapnelEye(l.x, l.y, l.a); lodgedRopes.push([o.x, o.y, ex, ey]); }
      }
      for (const [o, ex, ey] of wallFx.lodged(g.grapples, wallBites)) { // a grapple lodged in a Wall: its rope to the puller
        const p: any = pos.get(o);
        if (p) { const [rx, ry] = grapnelEye(ex, ey, Math.atan2(ey - p.y, ex - p.x)); lodgedRopes.push([p.x, p.y, rx, ry]); }
      }
      chains.draw(g2, seenRect);
      for (const [px, py, ex, ey] of lodgedRopes) ropeTo(g2, px, py, ex, ey, 0, "p"); // taut hemp ropes (step 7 F)
      lodgedRopes.length = 0;
      drawFlyingGrapples(g2, g.grapples, pos as any); // grapnels flying out or dragged back, their ropes sagging
      pulls.update(g.grapples, pos as any, now);
      for (const id of pulls.arrived) { fountainFx.release(id); orcs.landed(id); } // the pull ended: on its feet, reel in
      pulls.draw(g2, pos as any, now);
      for (const hk of hooks) hk.al = hk.fa;
      if (g.me && bare) { // the whole enemy bank, revealed round allies there, my team's hook tips and Flares (plan Q2)
        const ex = enemyBank(g.me.tm, g.river, g.w);
        live.chonks = chonks; live.me = g.me; live.fx_on = g.fx_on; live.grapples = g.grapples; // (one reused object)
        live.hooks = hooks; // the tips ride smoothly
        bankFog.draw(g2, g.me.tm, g.river, g.w, g.h, vw, f.s, dpr, revealSources(live, g.me.tm, ex, reveals));
        // 3f round 2: an enemy's hook head fades out at the fog's edge (the server's cut) and while it lingers
        for (const hk of hooks) hk.al = isEnemy(hk.o) ? hk.fa * chainFade(seenDepth(hk.x, hk.y, g.me.tm, g.river, reveals)) : hk.fa;
      } else if (g.me) { // fog of war (owner: a very slight fuzzy shadow): only the enemy's bank; my own is always in full view
        const [x0, x1] = enemyBank(g.me.tm, g.river, g.w);
        g2.save(); g2.beginPath(); g2.rect(x0, 0, x1 - x0, g.h); g2.clip();
        const meNow: any = g.me.alive ? chonks.find((e: any) => e.id === g.me.id) : null;
        if (meNow) fogLayer.draw(g2, [meNow.x, meNow.y], g.rocks, [x0, x1], g.h, f.s, dpr); // cached, blur baked in
        else { g2.fillStyle = FOG; g2.fillRect(x0, 0, x1 - x0, g.h); } // dead: no sight of their bank at all
        g2.restore();
      }
      flareFx.draw(g2, g.fx_on, now, g.river); // over the fog: both teams see the same flare
      for (const sn of riverSnacks(a, b, t)) { // D8: every snack on the river (up to 2), drifting downstream
        const [ic, col] = SNACK[sn.k] || ["?", "#fff"];
        g2.fillStyle = col;
        g2.beginPath(); g2.arc(sn.x, sn.y, 16 + Math.sin(now / 150) * 2, 0, Math.PI * 2); g2.fill();
        label(g2, ic, sn.x, sn.y + 6, 16, "#222");
      }
      // the labels' room: the visible field above the bottom panel, minus the score header and the team lists (screen
      // HUD drawn after the field): labels never run off the view or under them (labelStack)
      const wx0 = vw[0], wy0 = vw[1], wx1 = vw[2];
      const seen: Box = { x0: Math.max(0, wx0), y0: wy0, x1: Math.min(g.w, wx1), y1: (h - f.oy) / f.s }; // (the canvas ends at the bottom panel)
      const fit = f;
      const avoid: Box[] = []; // the score header and team lists are in the HUD now: nothing on the field to dodge
      drawMeatHooks(g2, hooks, hookAngle, seenRect); // step 8: the curve is the hitbox; off-screen hooks skipped (HL5)
      itemFx.drawCarried(g2, hooks, now); // a hooked pot hanging from the hook point, swinging behind it
      fountainFx.draw(g2, now); // sparks, chips, dust and the lodged hooks
      itemFx.drawBlasts(g2, now); // mine bursts and smoke, water columns
      const me = g.me;
      const dt = Math.min(0.1, (now - lastFrame) / 1000);
      lastFrame = now;
      // the ford (plan step 3c, switch on): orcs in the river are cut at the water line, wading effects round them
      river = g.river;
      orcs.water = bare ? depthAt : null;
      const lift = (id: string) => (bare ? surfaceLift(orcs.lineOf(id)) : 0); // the water surface on screen over the feet
      if (orcs.ready) {
        arms.update(chonks as any[], now); // Giant's Arm lobs: height and tumble from the rows' `th`
        for (const id of arms.landed) orcs.landed(id);
        // the drawn bodies (a lob held then thrown; a grapple's pull): the orcs, the ford and the name/HP bar all use them
        const drawn = drawnBodies.update(chonks as any[], (id) => arms.at(id, now), (id) => grapPose.get(id));
        const img = orcs.render(drawn.map((b) => ({ id: b.id, x: b.x, y: b.y, a: b.a, r: b.r, dragged: !!b.dr, z: b.z,
          spin: b.spin, pulled: b.pulled, air: b.air })),
          [g.w, g.h], (g.w + 2 * PAD) * f.s, (g.h + 2 * PAD) * f.s, dt);
        if (bare) wade.update(drawn, now, dt, g.river, depthAt); // (in the air: no wake, no bow wave)
        if (bare) wade.drawUnder(g2, now, g.river, lineOf);
        // NO circle, ring or disc at or under any chonk: no team ring, no own-player ring, no shadow disc; nothing replaces
        // them (owner 2026-12-13; chonkNoFootCircles.test.ts)
        if (img) g2.drawImage(img, -PAD, -PAD, g.w + 2 * PAD, g.h + 2 * PAD);
        if (bare) wade.drawOver(g2, now, g.river);
      }
      for (const ch of chonks as any[]) {
        const mine = ch.id === me?.id;
        const r = ch.r;
        if (orcs.ready) { // the orc is drawn; the shield, health and name go over it, following the drawn body (held,
          // thrown or pulled: AD step 7 pass 2 round 2), not the server row
          const b = drawnBodies.get(ch.id), ht = b ? headTop(b) : { x: ch.x, y: ch.y - headAbove(r) };
          const bx = ht.x, by = ht.y + headAbove(r); // the drawn body's feet on screen (lifted when it's in the air)
          wards.draw(g2, ch.id, bx, ht.y - 4, by - lift(ch.id) + r * 0.35, r * 1.3, fit.s * dpr, now); // the spawn-shield ward round the body (wading: on the surface)
          const top = ht.y; // over the orc's head
          bar(g2, bx, top - 12, 40, 5, ch.hp / (ch.mhp || 100), ch.hp > 40 ? "#51cf66" : "#ff6b6b");
          if (mine) drawMyLabels(g2, b?.air ? { ...ch, x: bx } : ch, top - 17, by + r + 22, seen, avoid, now);
          else label(g2, nameText(ch), keepX(bx, tw(g2, nameText(ch), 12), seen), top - 17, 12, TEAM[ch.tm]);
          if (ch.bf?.length) label(g2, ch.bf.map((k: string) => SNACK[k]?.[0] || k).join(" "), bx, by + r + 16, 12, "#ffe066");
          continue;
        }
        g2.save(); // the 2D loading fallback: the body only (no shadow disc, no ring: owner 2026-12-13)
        g2.translate(ch.x, ch.y);
        g2.fillStyle = TEAM[ch.tm];
        g2.beginPath(); g2.arc(0, 0, r, 0, Math.PI * 2); g2.fill();
        g2.fillStyle = "rgba(255,255,255,.25)"; // belly
        g2.beginPath(); g2.arc(0, r * 0.25, r * 0.6, 0, Math.PI * 2); g2.fill();
        g2.strokeStyle = color(ch.c); g2.lineWidth = 3;
        g2.beginPath(); g2.arc(0, 0, r, 0, Math.PI * 2); g2.stroke();
        g2.rotate(ch.a);
        g2.fillStyle = "#fff"; // eyes
        g2.beginPath(); g2.arc(r * 0.45, -r * 0.3, r * 0.2, 0, Math.PI * 2); g2.arc(r * 0.45, r * 0.3, r * 0.2, 0, Math.PI * 2); g2.fill();
        g2.fillStyle = "#111";
        g2.beginPath(); g2.arc(r * 0.55, -r * 0.3, r * 0.1, 0, Math.PI * 2); g2.arc(r * 0.55, r * 0.3, r * 0.1, 0, Math.PI * 2); g2.fill();
        g2.strokeStyle = "#8d5524"; g2.lineWidth = 4; // the stick
        g2.beginPath(); g2.moveTo(r * 0.2, r * 0.8); g2.lineTo(r + 14, r * 0.8); g2.stroke();
        g2.restore();
        wards.draw(g2, ch.id, ch.x, ch.y - r - 5, ch.y + r + 5, r * 1.3, fit.s * dpr, now);
        bar(g2, ch.x, ch.y - r - 12, 40, 5, ch.hp / (ch.mhp || 100), ch.hp > 40 ? "#51cf66" : "#ff6b6b");
        if (mine) drawMyLabels(g2, ch, ch.y - r - 17, ch.y + r + 22, seen, avoid, now);
        else label(g2, nameText(ch), keepX(ch.x, tw(g2, nameText(ch), 12), seen), ch.y - r - 17, 12);
        if (ch.bf?.length) label(g2, ch.bf.map((k: string) => SNACK[k]?.[0] || k).join(" "), ch.x, ch.y + r + 16, 12, "#ffe066");
      }
      // aim line
      if (me?.alive && input) {
        const m: any = pos.get(me.id);
        if (m) {
          const ax = (input.mouse.x - f.ox) / f.s, ay = (input.mouse.y - f.oy) / f.s;
          const d = Math.hypot(ax - m.x, ay - m.y) || 1;
          g2.strokeStyle = me.cd > 0 || hookOut ? "rgba(255,255,255,.12)" : "rgba(255,255,255,.35)";
          g2.lineWidth = 1.5; g2.setLineDash(DASH);
          aimEnd(m.x, m.y, ax, ay, me.range, seenRect, aim); // HL6: clamped to the screen (a 23000 u reach)
          const ex = aim[0], ey = aim[1];
          g2.beginPath(); g2.moveTo(m.x, m.y); g2.lineTo(ex, ey); g2.stroke();
          g2.setLineDash(NO_DASH);
          if (aim[2]) { // the hook's reach: a tick across the line's end (map rescale brief: "out of reach" cue);
            // step 6: it sits at your bought range and grows with every hook length level (reachTick)
            const t = reachTick(me.up?.hook_length ?? 0);
            const nx = -(ay - m.y) / d * t, ny = (ax - m.x) / d * t;
            g2.lineWidth = 2; g2.beginPath(); g2.moveTo(ex - nx, ey - ny); g2.lineTo(ex + nx, ey + ny); g2.stroke();
          }
        }
      }
      if (armAim && me?.alive && input) { // Giant's Arm held: the aim line to the grabbed chonk, on to where it lands (no rings)
        const m: any = pos.get(me.id), gb: any = pos.get(armAim.grab), p = cursor();
        if (m && gb && p) {
          const land: any = armLanding(m, gb.id, chonks as any[], p[0], p[1]);
          g2.strokeStyle = "rgba(255,255,255,.5)"; g2.lineWidth = 2; g2.setLineDash(DASH);
          g2.beginPath(); g2.moveTo(m.x, m.y); g2.lineTo(gb.x, gb.y);
          if (land) g2.lineTo(land.x, land.y);
          g2.stroke(); g2.setLineDash(NO_DASH);
        }
      }
      const mineNow: any = me && pos.get(me.id);
      if (mineNow?.q?.length) drawQueue(g2, mineNow.x, mineNow.y, mineNow.q, now);
      drawFx(g2, fx, now, f.s);
      g2.restore();
      // HUD (owner 2026-12-13: nothing over the play area): the score header in the goal plaque, the team lists on the
      // bottom panel's board, respawn + "U: shop" in the status box, the Hook as a tile
      shell.goal(`${g.score[0]} : ${g.score[1]}`, `First to ${g.limit}`);
      if (g.board !== boardOf) { boardOf = g.board; boardRows = chonkBoard(g.board, me?.id, TEAM); } // once a snapshot
      shell.board(boardRows);
      const row = g.board.find((r: any) => r.id === me?.id);
      shell.resources(row ? [{ key: "coins", icon: "💰", value: me.gold ?? 0, rate: "+1/s", title: "gold: kills pay your whole bank, plus a bounty for the killer" },
        { key: "score", icon: "🏆", value: `${g.score[row.tm]}/${g.limit}`, title: "your bank's score / to win" },
        { key: "kills", icon: "⚔", value: `${row.k}/${row.d}`, title: "kills / deaths" }, { key: "level", icon: "★", value: row.lv ?? 0, title: "chonk level" },
        { key: "bought", icon: "⚒", value: row.b ?? 0, title: "upgrade levels bought" }] : []);
      // the status box (bottom panel, never under the shop popover): you, the respawn countdown and "U: shop" while down
      shell.select(chonkStatus(row, me, near, !!shop, mineNow?.sh ?? 0, CUE,
        `right-click: walk · shift queues · ${CHONK_STOP_KEY.toUpperCase()} stops · U shop at your stall`));
      if (me && c.role === "player") {
        hookMax = me.cd > 0 ? Math.max(hookMax, me.cd) : 0;
        shell.bar.update("hook", chonkHook(me, hookMax, hookOut), now);
        paintSlots(now);
      }
      chonkFrameCost.ms = performance.now() - tf;
    },
    notice: shell.notice, // every toast and arcade notice goes to the HUD message line, never over the river
    destroy() { window.removeEventListener("keydown", kd); window.removeEventListener("keyup", ku); c.canvas.removeEventListener("pointerdown", stallClick, { capture: true }); input?.destroy(); orcs.dispose(); shop?.destroy(); shell.destroy(); },
  };
}

const stallImgs = new Map<string, HTMLImageElement>();
/** The shop stall (docs/art/shop-stall.md, baked by tools/stall-bake): the shared merchant's bazaar stall, its ground
 *  footprint on the solid rect, the pavilion rising above it; the lanterns are lit while you're in reach. */
function drawStall(g2: CanvasRenderingContext2D, r: [number, number, number, number], tm: number, lit: boolean) {
  const name = stallFrame(tm, lit);
  let im = stallImgs.get(name);
  if (!im) { im = new Image(); im.src = `/sprites/chonk-sticks/${name}`; stallImgs.set(name, im); }
  if (!lit && !stallImgs.has(stallFrame(tm, true))) { const on = new Image(); on.src = `/sprites/chonk-sticks/${stallFrame(tm, true)}`; stallImgs.set(stallFrame(tm, true), on); } // no blank frame when it lights
  if (im.complete && im.naturalWidth) { const [x, y, w, h] = stallPlace(r, tm); g2.drawImage(im, x, y, w, h); }
}

/** Has the event a spot on the map (C47: a kill feed line in my fog comes without x, y)? */
const hasSpot = (e: any) => typeof e.x === "number" && typeof e.y === "number";

const nameText = (ch: any) => `${ch.n}${ch.lv ? " ·" + "★".repeat(ch.lv) : ""}`;
