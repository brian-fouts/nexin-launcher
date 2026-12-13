import { play } from "../audio";
import { Blood, drawChain, drawMeatHook, drawRiverFlow } from "./chonkArt";
import { hookEye } from "./chonkArtLogic";
import { FogLayer, TerrainLayer, viewWorld } from "./chonkTerrain";
import { chonkFit } from "./chonkFitLogic";
import { blendById, color, Snapshots, toWorld, type Fit } from "../util";
import { arenaInput } from "./input";
import { Hud, TOP_H } from "./hud";
import { CHONK_STOP_KEY } from "./chonkShopLogic";
import { drawQueue } from "./queuePath";
import { FOG, enemyBank } from "./chonkFog";
import { BankFog } from "./chonkBank";
import { BANK_SWITCH, revealSet, revealSources } from "./chonkBankLogic";
import { FountainFx, drawFountain } from "./chonkFountain";
import { fountainAt } from "./chonkFountainLogic";
import { ChonkOrcs } from "./chonkOrcs";
import { WadeFx } from "./chonkWade";
import { surfaceLift, waterDepth } from "./chonkWadeLogic";
import { PAD, headAbove } from "./chonkOrcsLogic";
import { Shop } from "./shop";
import { CUE_PX, keepX, labelStack, stallFrame, stallPlace, toWorldBox, type Box, type Tag } from "./chonkStallLogic";
import { SHOP, chonkShopItems, goldPopups, hotkeySlot, onStall, reachTick, respawnY, type ChonkStatic } from "./chonkShopLogic";
import { ShopAvailability, shopCue } from "./shopLogic";
import { SHIELD_COLOR, Wards } from "./chonkShieldLogic";
import { keepBlocks } from "./chonkStateLogic";
import { HEADER, headerBox, toastTop } from "./chonkHudLogic";
import { BULLSEYE_TEXT, HEADSHOT_COLOR, HEADSHOT_PX, HEADSHOT_TEXT, HEADSHOT_TIP_ID, HeadshotTip, SERIF, bullseyeToast, headshotToast, headshotTextY,
  teammateDragsEnemy, killToast } from "./chonkHeadshotLogic";
import { bar, drawFx, label, sizeCanvas, type Fx, type GameCtx, type GameClient } from "./types";

const TEAM = ["#ff7b54", "#4cc9f0"];
const CUE = shopCue(SHOP); // "U: shop"
const SNACK: Record<string, [string, string]> = { speed: ["⚡", "#ffe066"], double: ["✖2", "#ff6b6b"], big: ["◎", "#b197fc"], heal: ["✚", "#69db7c"] };

export default function chonk(c: GameCtx): GameClient {
  const snaps = new Snapshots<any>(100);
  let f: Fit | null = null;
  const fx: Fx[] = [];
  const orcs = new ChonkOrcs(); // owner: real monsters (the orc); the old blobs only until the art has loaded
  let lastFrame = performance.now();
  const input = c.role === "player" ? arenaInput(c.canvas, () => f, c.send, { " ": "hook" }, "hook") : null;
  // the shared HUD (hud.ts): your counters on top, you in the bottom panel, Stop (X: clears your move orders). Owner
  // 2026-12-12: "s is bound to wasd down", so Chonk's Stop is X (free: WASD/arrows walk, Space hooks, U shop, 1-7 buy)
  const shell = new Hud(c, { game: "chonk-sticks", onStop: () => input?.act("stop"), stopKey: CHONK_STOP_KEY });
  const blood = new Blood();
  const terrain = new TerrainLayer(), fogLayer = new FogLayer();
  const bankFog = new BankFog(), reveals = revealSet(); // the rockless bank's fog (BANK_SWITCH on: plan step 3/4)
  const fountainFx = new FountainFx(); // the river fountain's hits (BANK_SWITCH on: plan step 3b/4)
  const wade = new WadeFx(); // chonks wading the ford: rings, wakes, splashes (BANK_SWITCH on: plan step 3c/4)
  let river: [number, number] = [0, 0];
  const depthAt = (x: number, y: number) => waterDepth(x, y, river);
  const lineOf = (id: string) => orcs.lineOf(id);
  const live: any = { chonks: [], hooks: [], me: null, fx_on: null };
  const hookAngle = new Map<number, number>(); // the way each thrower's hook flies (kept when the thrower is out of sight)
  // the shop (plan 2026-12-08 step 5): a stall at your bank's outer middle. Owner 2026-12-11: it never pops up by
  // itself; U, the HUD's Shop tile or a click on your stall opens it while you're in reach (the tile lights and "U: shop"
  // shows at the stall then); it closes on its own when you walk off. It's also open to you while you're down (server
  // `me.shop` = can_shop: dead, or alive at your stall). The client only sends intent ({act: "buy", slot});
  // range, price, cap and slot are the server's checks.
  let stat: ChonkStatic | null = null;
  let near = false; // I can shop now (server me.shop)
  let atStall = false; // ... and I'm standing at my stall (alive): the lantern + "U: shop" cue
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
  const shop = c.role === "player" ? new Shop(c.hud, SHOP, "chonk-sticks", (slot) => c.send({ act: "buy", slot })) : null;
  const toggleShop = () => { // key and click handlers only (the per-frame path can only close it: shopLogic C5)
    if (!shop) return;
    if (shop.isOpen) shop.close();
    else if (near) shop.open();
    else c.toast("Walk up to your shop (the stall at your bank's outer edge) to buy, or shop while you're down", "#ffd43b");
  };
  if (shop) shell.setTiles([{ key: "shop", hot: SHOP.key.toUpperCase(), label: "Shop", icon: "⚒",
    desc: "the seven upgrades: lit while you stand at your stall (or click the stall); click an item to buy", onClick: toggleShop }]);
  const kd = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === "INPUT" || e.repeat || e.ctrlKey || e.metaKey || e.altKey || c.role !== "player") return;
    const k = e.key.toLowerCase();
    if (k === SHOP.key) toggleShop();
    else if (k === "escape" && shop?.isOpen) shop.close();
    else { const slot = hotkeySlot(k, near); if (slot) c.send({ act: "buy", slot }); }
  };
  window.addEventListener("keydown", kd);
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

  /** My name, then the "U: shop" cue (at my stall, shop closed: it never opens itself), then the gold floats: one
   *  stack in that order, kept in the view and off the HUD text (labelStack). */
  const drawMyLabels = (g2: CanvasRenderingContext2D, ch: any, nameY: number, feetY: number, seen: Box, avoid: Box[], now: number) => {
    const texts: { text: string; px: number; color: string; a: number }[] = [{ text: nameText(ch), px: 12, color: TEAM[ch.tm], a: 1 }];
    if (shop && atStall && !shop.isOpen) texts.push({ text: CUE, px: CUE_PX, color: "#ffd43b", a: 1 });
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
        shop.update(items, g.me.gold ?? 0, !near);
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
          play("whoosh1|whoosh2", { vol: 0.4 });
          const by = (g.chonks as any[]).reduce((best: any, ch: any) =>
            !best || Math.hypot(ch.x - e.x, ch.y - e.y) < Math.hypot(best.x - e.x, best.y - e.y) ? ch : best, null);
          if (by) orcs.thrown(by.id);
        }
        else if (e.k === "hit") { play("thud1|thud2", { vol: 0.7 }); gore(g, e, now, 30); }
        else if (e.k === "chomp") { play("slime1", { vol: 0.8 }); gore(g, e, now, 18); fx.push({ kind: "text", text: "CHOMP", x: e.x, y: e.y, t0: now, life: 800, color: "#ffa94d" }); }
        else if (e.k === "bullseye") {
          gore(g, e, now, 60);
          play("e_cheer", { vol: 0.6 });
          fx.push({ kind: "text", text: BULLSEYE_TEXT, x: e.x, y: e.y, t0: now, life: 1400, color: "#ffd43b" });
          c.toast(bullseyeToast(e), "#ffd43b");
        } else if (e.k === "headshot") { // step 7: two hooks in one chonk, the second an enemy's: instant kill
          gore(g, e, now, 60);
          play("headshot", { vol: 0.8 });
          fx.push({ kind: "text", text: HEADSHOT_TEXT, x: e.x, y: headshotTextY(e.y, radiusOf.get(e.v)), t0: now, life: 1600, color: HEADSHOT_COLOR, size: HEADSHOT_PX, font: SERIF });
          c.toast(headshotToast(e), HEADSHOT_COLOR);
        } else if (e.k === "kill") {
          orcs.died(e.vid);
          play("groan1|groan2", { vol: 0.6 });
          fx.push({ kind: "burst", x: e.x, y: e.y, t0: now, life: 700, color: "#fff3bf" });
          const kt = killToast(e, myId);
          if (kt) c.toast(kt.text, kt.color);
          const mine: any = g.me && (g.chonks as any[]).find((ch: any) => ch.id === myId);
          goldPopups(e, myId, g.me?.tm).forEach((p, i) => {
            if (mine) floats.push({ text: p.text, color: p.color, t0: now + 120 * i, life: p.big ? 1600 : 1100, px: p.big ? 16 : 14 });
            else fx.push({ kind: "text", text: p.text, x: e.x, y: e.y - 16 * i, t0: now + 120 * i, life: p.big ? 1600 : 1100, color: p.color });
          });
        } else if (e.k === "spark") { // a hook bounced off the fountain (step 4 server: {x, y, dx, dy}): sparks, chips, the clang
          fountainFx.spark(e.x, e.y, e.dx, e.dy, now + snaps.delay); play("anvil", { vol: 0.55, gap: 0.1 }); // (drawn 100 ms behind)
        } else if (e.k === "bite") { // a grapple bit the fountain's rim (step 4 server: {x, y, r, s, o}): dust, chips, lodged for s
          fountainFx.bite(e.x, e.y, e.r ?? 13, e.s ?? 0.4, e.o ?? "", now + snaps.delay); play("thud2", { vol: 0.3, gap: 0.1 });
        } else if (e.k === "clang") { play("anvil", { vol: 0.7 }); fx.push({ kind: "text", text: "CLANG", x: e.x, y: e.y, t0: now, life: 700, color: "#dee2e6" }); }
        else if (e.k === "boing") play("e_boing", { vol: 0.35, gap: 0.2 });
        else if (e.k === "save") { play("e_gasp", { vol: 0.4 }); fx.push({ kind: "text", text: "SAVED", x: e.x, y: e.y, t0: now, life: 800, color: "#69db7c" }); }
        else if (e.k === "snack") { play("chips2", { vol: 0.6 }); c.toast(`${e.who} grabbed ${e.kind}`, SNACK[e.kind]?.[1]); }
        else if (e.k === "snag") play("ratchet", { vol: 0.4 });
        else if (e.k === "thunk") play("thud2", { vol: 0.2, gap: 0.15 });
        else if (e.k === "buy") { if (e.pid === myId) play("chips1|chips2", { vol: 0.5 }); if (e.lv === 20) c.toast(`${e.who} maxed ${stat?.stats[e.slot]?.label ?? e.slot}!`, "#ffd166"); }
        else if (e.k === "block") { // a hook bounced off a spawn shield: say so loudly (owner 2026-12-11)
          play("anvil", { vol: 0.4, gap: 0.2 });
          fx.push({ kind: "text", text: "BLOCKED", x: e.x, y: e.y, t0: now, life: 900, color: SHIELD_COLOR });
          fx.push({ kind: "burst", x: e.x, y: e.y, t0: now, life: 400, color: SHIELD_COLOR });
        }
      }
    },
    frame(now) {
      shell.fit();
      shop?.fit(c.canvas.clientWidth, c.canvas.clientHeight, shell.bottomH);
      if (shell.tipShowing) shell.tipLift(shop?.isOpen ? shop.height + 8 : 0);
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
      const bare = BANK_SWITCH.rockless; // off: today's rocks and rock-shadow fog (live until plan step 4)
      terrain.draw(g2, g, view, bare);
      const [, vy0, , vy1] = viewWorld(view);
      g2.save();
      g2.translate(f.ox, f.oy);
      g2.scale(f.s, f.s);
      drawRiverFlow(g2, vy0, vy1, g.river, now, bare); // (switch on: the ford's flow lines too)
      const fountain = bare ? fountainAt(g.river, g.h) : null; // the river fountain (plan step 3b; chonk.py FOUNTAIN)
      if (fountain) {
        fountainFx.at(fountain[0], fountain[1]);
        drawFountain(g2, fountain[0], fountain[1], now);
      }
      orcs.occlude(fountain);
      g2.save(); g2.beginPath(); g2.rect(0, -g.h, g.w, 3 * g.h); g2.clip(); // the stalls' shadows stop at the map's outer edges
      stat?.shops.forEach((r, tm) => drawStall(g2, r, tm, g.me?.tm === tm && atStall)); // the lantern burns while I'm at it
      g2.restore();
      blood.draw(g2, now);
      const chonks = blendById(a.chonks, b.chonks, t, (e: any) => e.id, (e: any) => e.a, (e: any, v) => (e.a = v));
      if (g.me && bare) { // the whole enemy bank, revealed round allies there, my team's hook tips and Flares (plan Q2)
        const ex = enemyBank(g.me.tm, g.river, g.w);
        live.chonks = chonks; live.me = g.me; live.fx_on = g.fx_on; // (one reused object: no allocation per frame)
        live.hooks = g.hooks.length ? blendById(a.hooks ?? [], b.hooks, t, (e: any) => e.o) : g.hooks; // the tips ride smoothly
        bankFog.draw(g2, g.me.tm, g.river, g.w, g.h, viewWorld(view), f.s, dpr, revealSources(live, g.me.tm, ex, reveals));
      } else if (g.me) { // fog of war (owner: a very slight fuzzy shadow): only the enemy's bank; my own is always in full view
        const [x0, x1] = enemyBank(g.me.tm, g.river, g.w);
        g2.save(); g2.beginPath(); g2.rect(x0, 0, x1 - x0, g.h); g2.clip();
        const meNow: any = g.me.alive ? chonks.find((e: any) => e.id === g.me.id) : null;
        if (meNow) fogLayer.draw(g2, [meNow.x, meNow.y], g.rocks, [x0, x1], g.h, f.s, dpr); // cached, blur baked in
        else { g2.fillStyle = FOG; g2.fillRect(x0, 0, x1 - x0, g.h); } // dead: no sight of their bank at all
        g2.restore();
      }
      if (g.snack) {
        const [ic, col] = SNACK[g.snack.k] || ["?", "#fff"];
        g2.fillStyle = col;
        g2.beginPath(); g2.arc(g.snack.x, g.snack.y, 16 + Math.sin(now / 150) * 2, 0, Math.PI * 2); g2.fill();
        label(g2, ic, g.snack.x, g.snack.y + 6, 16, "#222");
      }
      // the labels' room: the visible field above the bottom panel, minus the score header and the team lists (screen
      // HUD drawn after the field): labels never run off the view or under them (labelStack)
      const [wx0, wy0, wx1] = viewWorld(view);
      const seen: Box = { x0: Math.max(0, wx0), y0: wy0, x1: Math.min(g.w, wx1), y1: (h - f.oy) / f.s }; // (the canvas ends at the bottom panel)
      const fit = f;
      const avoid: Box[] = [toWorldBox(headerBox(w, 0), fit.s, fit.ox, fit.oy)];
      [0, 1].forEach((tm) => {
        const rows = (g.board as any[]).filter((r) => r.tm === tm);
        if (!rows.length) return;
        const lw = Math.max(...rows.map((r) => tw(g2, boardText(r), 12))) + 8;
        avoid.push(toWorldBox(tm === 0 ? { x0: 0, y0: 0, x1: 14 + lw, y1: 30 + rows.length * 18 } : { x0: w - 14 - lw, y0: 0, x1: w, y1: 30 + rows.length * 18 }, fit.s, fit.ox, fit.oy));
      });
      const pos = new Map(chonks.map((ch: any) => [ch.id, ch]));
      // meat hooks on chains (owner: "this needs to be a meat hook on a chain")
      for (const hk of g.hooks) {
        const o: any = pos.get(hk.o);
        if (o) { // (an unseen thrower's hook comes out of the fog without its chain)
          if (Math.hypot(hk.x - o.x, hk.y - o.y) > 4) hookAngle.set(hk.o, Math.atan2(hk.y - o.y, hk.x - o.x));
          const [ex, ey] = hookEye(hk.x, hk.y, hookAngle.get(hk.o) ?? 0, hk.r); // the chain runs to the hook's eye
          drawChain(g2, o.x, o.y, ex, ey);
        }
        drawMeatHook(g2, hk.x, hk.y, hookAngle.get(hk.o) ?? 0, hk.r); // step 8: the curve is the hitbox (diameter 2r)
      }
      for (const l of fountainFx.holds(now)) { // a grapple lodged on the fountain's rim: its chain back to the puller
        const o: any = pos.get(l.o);
        if (o) { const [ex, ey] = hookEye(l.x, l.y, l.a, l.r); drawChain(g2, o.x, o.y, ex, ey); }
      }
      fountainFx.draw(g2, now); // sparks, chips, dust and the lodged hooks
      const me = g.me;
      const dt = Math.min(0.1, (now - lastFrame) / 1000);
      lastFrame = now;
      // the ford (plan step 3c, switch on): orcs in the river are cut at the water line, wading effects round them
      river = g.river;
      orcs.water = bare ? depthAt : null;
      const lift = (id: string) => (bare ? surfaceLift(orcs.lineOf(id)) : 0); // the water surface on screen over the feet
      if (orcs.ready) {
        const img = orcs.render((chonks as any[]).map((ch) => ({ id: ch.id, x: ch.x, y: ch.y, a: ch.a, r: ch.r, dragged: ch.dr, z: ch.z })),
          [g.w, g.h], (g.w + 2 * PAD) * f.s, (g.h + 2 * PAD) * f.s, dt);
        if (bare) wade.update(chonks as any[], orcs.steps, now, dt, g.river, depthAt);
        for (const ch of chonks as any[]) { // its shadow (on the bed under the water: soft, blue-dark), then wading effects
          const ln = bare ? orcs.lineOf(ch.id) : 0;
          g2.fillStyle = ln > 1 ? "rgba(8,10,40,.22)" : "rgba(0,0,0,.3)";
          g2.beginPath(); g2.ellipse(ch.x, ch.y, ch.r * (ln > 1 ? 1.05 : 0.9), ch.r * (ln > 1 ? 0.62 : 0.55), 0, 0, Math.PI * 2); g2.fill();
        }
        if (bare) wade.drawUnder(g2, now, g.river, lineOf);
        for (const ch of chonks as any[]) { // the team's colour under each orc: on the ground, or on the water's surface
          const y = ch.y - lift(ch.id);
          g2.strokeStyle = TEAM[ch.tm]; g2.lineWidth = 4;
          g2.beginPath(); g2.ellipse(ch.x, y, ch.r, ch.r * 0.6, 0, 0, Math.PI * 2); g2.stroke();
          g2.strokeStyle = color(ch.c); g2.lineWidth = 2;
          g2.beginPath(); g2.ellipse(ch.x, y, ch.r + 4, ch.r * 0.6 + 3, 0, 0, Math.PI * 2); g2.stroke();
        }
        if (img) g2.drawImage(img, -PAD, -PAD, g.w + 2 * PAD, g.h + 2 * PAD);
        if (bare) wade.drawOver(g2, now, lineOf, g.river);
      }
      for (const ch of chonks as any[]) {
        const mine = ch.id === me?.id;
        const r = ch.r;
        if (orcs.ready) { // the orc is drawn; the shield, my ring, health and name go over it
          const sy = ch.y - lift(ch.id); // (wading: on the water's surface, never under it)
          wards.draw(g2, ch.id, ch.x, ch.y - headAbove(r) - 4, sy + r * 0.35, r * 1.3, fit.s * dpr, now); // the spawn-shield ward round the body
          if (mine) { g2.strokeStyle = "#fff"; g2.lineWidth = 2; g2.setLineDash([4, 4]); g2.beginPath(); g2.ellipse(ch.x, sy, r + 9, r * 0.6 + 7, 0, 0, Math.PI * 2); g2.stroke(); g2.setLineDash([]); }
          const top = ch.y - headAbove(r); // over the orc's head
          bar(g2, ch.x, top - 12, 40, 5, ch.hp / (ch.mhp || 100), ch.hp > 40 ? "#51cf66" : "#ff6b6b");
          if (mine) drawMyLabels(g2, ch, top - 17, ch.y + r + 22, seen, avoid, now);
          else label(g2, nameText(ch), keepX(ch.x, tw(g2, nameText(ch), 12), seen), top - 17, 12, TEAM[ch.tm]);
          if (ch.bf?.length) label(g2, ch.bf.map((k: string) => SNACK[k]?.[0] || k).join(" "), ch.x, ch.y + r + 16, 12, "#ffe066");
          continue;
        }
        g2.fillStyle = "rgba(0,0,0,.3)";
        g2.beginPath(); g2.ellipse(ch.x + 4, ch.y + r * 0.7, r, r * 0.45, 0, 0, Math.PI * 2); g2.fill();
        g2.save();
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
        if (mine) { g2.strokeStyle = "#fff"; g2.lineWidth = 2; g2.setLineDash([4, 4]); g2.beginPath(); g2.arc(ch.x, ch.y, r + 9, 0, Math.PI * 2); g2.stroke(); g2.setLineDash([]); }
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
          const L = Math.min(d, me.range);
          g2.strokeStyle = me.cd > 0 ? "rgba(255,255,255,.12)" : "rgba(255,255,255,.35)";
          g2.lineWidth = 1.5; g2.setLineDash([3, 6]);
          const ex = m.x + (ax - m.x) / d * L, ey = m.y + (ay - m.y) / d * L;
          g2.beginPath(); g2.moveTo(m.x, m.y); g2.lineTo(ex, ey); g2.stroke();
          g2.setLineDash([]);
          if (d >= me.range) { // the hook's reach: a tick across the line's end (map rescale brief: "out of reach" cue);
            // step 6: it sits at your bought range and grows with every hook length level (reachTick)
            const t = reachTick(me.up?.hook_length ?? 0);
            const nx = -(ay - m.y) / d * t, ny = (ax - m.x) / d * t;
            g2.lineWidth = 2; g2.beginPath(); g2.moveTo(ex - nx, ey - ny); g2.lineTo(ex + nx, ey + ny); g2.stroke();
          }
        }
      }
      const mineNow: any = me && pos.get(me.id);
      if (mineNow?.q?.length) drawQueue(g2, mineNow.x, mineNow.y, mineNow.q, now);
      drawFx(g2, fx, now, f.s);
      g2.restore();
      // HUD
      label(g2, `Left bank ${g.score[0]}`, w / 2 - 20, HEADER.scoreY, HEADER.scorePx, TEAM[0], "right");
      label(g2, `${g.score[1]} Right bank`, w / 2 + 20, HEADER.scoreY, HEADER.scorePx, TEAM[1], "left");
      label(g2, `first to ${g.limit}`, w / 2, HEADER.limitY, HEADER.limitPx, "#adb5bd");
      [0, 1].forEach((tm) => {
        g.board.filter((r: any) => r.tm === tm).forEach((r: any, i: number) => {
          label(g2, boardText(r), tm === 0 ? 14 : w - 14, 24 + i * 18, 12,
            r.id === me?.id ? "#fff" : TEAM[tm], tm === 0 ? "left" : "right");
        });
      });
      const row = g.board.find((r: any) => r.id === me?.id);
      shell.resources(row ? [{ key: "coins", icon: "💰", value: me.gold ?? 0, rate: "+1/s", title: "gold: kills pay your whole bank, plus a bounty for the killer" },
        { key: "score", icon: "🏆", value: `${g.score[row.tm]}/${g.limit}`, title: "your bank's score / to win" },
        { key: "kills", icon: "🪝", value: `${row.k}/${row.d}`, title: "kills / deaths" }, { key: "level", icon: "★", value: row.lv ?? 0, title: "chonk level" },
        { key: "bought", icon: "⚒", value: row.b ?? 0, title: "upgrade levels bought" }] : []);
      shell.select(row ? { title: `${row.n}${me.alive ? "" : " (down)"}`, rows: [["Bank", row.tm === 0 ? "Left" : "Right"], ["Kills / deaths", `${row.k}/${row.d}`], ["Hook", me.cd > 0 ? `${me.cd.toFixed(1)}s` : "ready"],
          ["Shop", !near ? "walk to your stall" : me.alive ? "U or click the stall" : "U: shop while you're down"],
          ...(mineNow?.sh > 0 ? [["Shield", `${Math.ceil(mineNow.sh)}s: moving or hooking ends it`] as [string, string]] : [])],
        hint: `right-click: walk · shift queues · ${CHONK_STOP_KEY.toUpperCase()} stops · U shop at your stall` } : { title: "Watching" });
      if (me && !me.alive) { // shop while dead (owner 2026-12-11): the countdown stays above the open popover
        const y = respawnY(h, shell.bottomH, shop?.height ?? 0);
        label(g2, `Respawning in ${me.respawn.toFixed(1)}…`, w / 2, y, 26, "#ffd43b");
        if (shop && near && !shop.isOpen) label(g2, CUE, w / 2, y + 28, CUE_PX, "#ffd43b");
      }
      if (me) {
        g2.fillStyle = me.cd > 0 ? "rgba(40,44,60,.85)" : "rgba(255,212,59,.9)";
        g2.fillRect(w / 2 - 60, h - 46, 120, 34);
        label(g2, me.cd > 0 ? `Hook ${me.cd.toFixed(1)}` : "HOOK READY", w / 2, h - 24, 14, me.cd > 0 ? "#9aa0b8" : "#1a1a1a", "center", false);
      }
    },
    toastTop: toastTop(TOP_H), // the kill feed under the score header, never on it
    destroy() { window.removeEventListener("keydown", kd); c.canvas.removeEventListener("pointerdown", stallClick, { capture: true }); input?.destroy(); orcs.dispose(); shop?.destroy(); shell.destroy(); },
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

const nameText = (ch: any) => `${ch.n}${ch.lv ? " ·" + "★".repeat(ch.lv) : ""}`;
const boardText = (r: any) => `${r.n}  ${r.k}/${r.d}${r.lv ? " ★" + r.lv : ""}${r.b ? " ⚒" + r.b : ""}`;
