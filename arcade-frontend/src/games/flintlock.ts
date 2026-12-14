// Capture the Flag, formerly Flintlock Flags (docs/arcade/flintlock-flags.md): team capture-the-flag with black-powder guns on arenas with real
// heights. WASD move, the mouse aims at the ground under it (heights count), hold the left button to fire, Space jumps
// (off a ledge, across a gap), Q E R F G use the gadgets in your 5 slots (by key position, AZERTY too; drag a slot tile
// onto another to swap, the layout is remembered). At your base or while dead, B opens Supplies (gadgets) and C the
// Armory (guns); a click buys. Neither popover ever opens by itself.
// Server-authoritative: this only sends intent and draws what the server lets you see.
import "./flintlock.css";
import { play } from "../audio";
import { Snapshots, lerp, moveVector } from "../util";
import { moveInput } from "./flintlockAnim";
import { Hud } from "./hud";
import { Shop } from "./shop";
import { SHOPS, ShopAvailability, shopCue } from "./shopLogic";
import type { Tile } from "./commandBar";
import {
  GADGET_ICON, MoveLatch, CliffToast, PLATE_LIFT, blendJz, overFeet, flintArmoryItems, flintSupplyItems, gunVerb, jumpVerb, GUN_ICON,
  SLOT_COUNT, SLOT_HOT, emptySlots, loadPrefs, reconcile, savePrefs, swap, type Prefs, type Slots, POWER_LOOK, TEAM, TEAM_NAMES, flagLine, fmtClock, gunState, keyAction, keyName,
  killLine, feedKind, flagGood, blendGunners, bodyLook, moveRel, moveStep, type Static,
} from "./flintlockLogic";
import { FlintScene, type PlayerDraw } from "./flintlockScene";
import { SlotDrag } from "./flintlockSlots";
import { MARK_SLOTS, ProtectedMarks, protectedText } from "./flintlockGrace";
import { arenaStatusLine, flintPixelRatio } from "./flintlockArena";
import { baseHint } from "./flintlockRooms";
import { InputPacer, type Action } from "./flintlockNet";
import { canvasSize, sizeCanvas, type GameClient, type GameCtx } from "./types";

const CUE = shopCue(SHOPS["capture-the-flag"]); // "B: shop"
const GUN_SOUND: Record<string, [string, number]> = {
  musket: ["boom2", 0.3], blunderbuss: ["boom3", 0.35], volley: ["thud2", 0.22], mortar: ["lowboom1", 0.4],
};

export default function flintlock(c: GameCtx): GameClient {
  const snaps = new Snapshots<any>(110);
  const latch = new MoveLatch();
  const tooHigh = new CliffToast();
  const scene = new FlintScene();
  const shell = new Hud(c, { game: "capture-the-flag" });
  let st: Static | null = null;
  // the gadget bar: 5 slots of owned gadgets (feedback d0cc4645); client-only (FS4), saved per gadget (FS2)
  let slots: Slots = emptySlots();
  let prefs: Prefs = {};
  let slotKey = ""; // the bar's slot tiles repaint only when this changes (FS3)
  let tilesBuilt = false, fireGun = "";
  const store = () => { try { return window.localStorage; } catch { return null; } };
  let last = performance.now();
  let lastG: any = null;
  let statusShown = false; // the HUD status line shows the arena loading / error (C3)
  const keys = new Set<string>();
  const mouse = { x: 0, y: 0, down: false, right: false };
  let walkTo: { x: number; y: number; t0: number } | null = null; // right-click walk target, drawn as a marker
  const aim = { x: 0, y: 0 };
  const floats: { x: number; y: number; text: string; color: string; t0: number }[] = [];
  const marks = new ProtectedMarks(); // "Protected" where a shot passed through someone in their spawn grace
  const isPlayer = c.role === "player";
  // Supplies (B: gadgets) and the Armory (C: guns), two popovers, one open at a time (owner 2026-12-11: "selecting
  // your class/gun should be a seperate shop from the one that sells consumables").
  const shop = isPlayer ? new Shop(c.hud, SHOPS["capture-the-flag"], "capture-the-flag", (k) => send({ act: "buy", item: k })) : null;
  const armory = isPlayer ? new Shop(c.hud, SHOPS["capture-the-flag-armory"], "capture-the-flag-armory", (k) => {
    send({ act: "gun", gun: k });
    armory?.close(); // owner 2026-12-13: picking a gun closes the Armory at once (left open, it felt like it didn't work)
  }) : null;
  // owner 2026-12-11: a shop never pops up by itself. B / C, the HUD's Supplies / Armory tiles or a click on the
  // "B: shop" sign over your base open them while the server says you can shop (me.shop: in your base or dead); they
  // close on their own when that stops. (A click on the base circle itself would eat shots fired at intruders on
  // your flag, so the sign is the click target.)
  const avail = new ShopAvailability();
  const armoryAvail = new ShopAvailability();
  const cue = { x: 0, y: 0, w: 0, h: 0, on: false }; // the sign's screen rect, for the click
  const canShop = (me: any) => !!(me?.shop ?? (me?.base && me?.alive)); // older servers sent only `base`
  /** Fill a popover with the latest view (only ever the open one, or the one being opened: closed ones get no DOM writes). */
  const paint = (which: "supplies" | "armory") => {
    const me = lastG?.me;
    if (!st || !me) return;
    const off = !canShop(me);
    if (which === "supplies") shop?.update(flintSupplyItems(st, me, slots, prefs), me.coins, off);
    else armory?.update(flintArmoryItems(st, me), me.coins, off);
  };
  const fitShops = () => {
    const [w, h] = canvasSize(c.canvas), b = shell.bottomH; // cached: no layout read per frame (CTO D7)
    if (shop?.isOpen) shop.fit(w, h, b);
    if (armory?.isOpen) armory.fit(w, h, b);
  };
  const toggleShop = (which: "supplies" | "armory" = "supplies") => { // key and click handlers only (shopLogic C5)
    const it = which === "armory" ? armory : shop, other = which === "armory" ? shop : armory;
    if (!it) return;
    if (it.isOpen) { it.close(); return; }
    if (!canShop(lastG?.me)) { c.toast(`The ${which === "armory" ? "Armory" : "Supplies"} are at your base (between your banners and braziers), or while you wait to respawn`, "#ffd43b"); return; }
    other?.close();
    paint(which);
    if (which === "armory") armory!.open();
    else shop!.open();
    fitShops();
  };

  // the feed is the HUD's message line (owner 2026-12-13: nothing over the arena); plain text, queued one at a time
  const say = (text: string, kind: "normal" | "warn" | "good" = "normal") => shell.message(text, kind);
  const gunName = (g: string) => st?.guns[g]?.name ?? (g === "gadgets" ? "blast" : g);
  // input goes out through the pacer (CTO 2026-12-13): state on change ≤ 16.7/s, 10/s keepalive, actions never dropped
  let goNow: [number, number] | undefined; // right button held: the walk target under the cursor
  const pacer = new InputPacer(() => {
    const [mx, my] = moveVector(keys);
    return { mx, my, ax: Math.round(aim.x), ay: Math.round(aim.y), fire: mouse.down ? 1 : 0, ...(mouse.right && goNow ? { go: goNow } : {}) };
  }, (m) => c.send(m));
  const send = (a?: Action) => {
    if (!isPlayer) return;
    if (a) pacer.action(a, performance.now());
    else pacer.tick(performance.now());
  };
  const act = (a: ReturnType<typeof keyAction>) => { if (a) send({ act: a.act, item: a.item }); };

  const kd = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === "INPUT" || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = keyName(e);
    if (k === " " || k.startsWith("arrow")) e.preventDefault();
    if (!e.repeat) {
      if (k === SHOPS["capture-the-flag"].key && shop) { toggleShop("supplies"); return; }
      if (k === SHOPS["capture-the-flag-armory"].key && armory) { toggleShop("armory"); return; }
      if (k === "escape" && (shop?.isOpen || armory?.isOpen)) { shop?.close(); armory?.close(); return; }
      if (k === " ") send({ act: "jump" });
      else act(keyAction(e, slots));
    }
    keys.add(k);
    if ("wasd".includes(k) && k.length === 1) walkTo = null;
  };
  const ku = (e: KeyboardEvent) => keys.delete(keyName(e));
  const pm = (e: PointerEvent) => {
    const r = c.canvas.getBoundingClientRect();
    mouse.x = e.clientX - r.left;
    mouse.y = e.clientY - r.top;
  };
  // right click (held: drag) walks to the ground point under the cursor, the genre's way; WASD takes over again
  const walk = () => {
    const [w, h] = [c.canvas.clientWidth, c.canvas.clientHeight];
    const hit = scene.pick(mouse.x, mouse.y, w, h);
    if (!hit) return;
    walkTo = { x: hit.x, y: hit.y, t0: performance.now() };
    goNow = [Math.round(hit.x), Math.round(hit.y)];
    if (isPlayer) pacer.walk(goNow, performance.now());
  };
  const pd = (e: PointerEvent) => {
    pm(e);
    // a click meant for a popover (open there, or closed there a moment ago: respawned, left the base) never fires or walks
    if (shop?.covers(e.clientX, e.clientY) || armory?.covers(e.clientX, e.clientY)) return;
    if (e.button === 0 && cue.on && mouse.x >= cue.x && mouse.x <= cue.x + cue.w && mouse.y >= cue.y && mouse.y <= cue.y + cue.h) { toggleShop("supplies"); return; }
    if (e.button === 0) { mouse.down = true; if (isPlayer) pacer.firePressed(performance.now()); }
    if (e.button === 2) { mouse.right = true; walk(); }
  };
  const pu = (e: PointerEvent) => {
    if (e.button === 0) { mouse.down = false; send(); }
    if (e.button === 2) mouse.right = false;
  };
  const blur = () => { keys.clear(); mouse.down = false; mouse.right = false; };
  const cm = (e: Event) => e.preventDefault();
  if (isPlayer) {
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    window.addEventListener("pointerup", pu);
    window.addEventListener("blur", blur);
    c.canvas.addEventListener("pointermove", pm);
    c.canvas.addEventListener("pointerdown", pd);
    c.canvas.addEventListener("contextmenu", cm);
  }
  const timer = setInterval(() => { if (mouse.right) walk(); else send(); }, 30); // the pacer decides what goes out

  const drag = new SlotDrag((i) => shell.bar.tileEl(`slot-${i}`), (i) => !!slots[i], (i, j) => {
    ({ slots, prefs } = swap(slots, prefs, i, j));
    savePrefs(store(), prefs);
    paintSlots();
    if (shop?.isOpen) paint("supplies");
  });
  const useSlot = (i: number) => {
    if (drag.takeClick()) return; // the click after a drag's release
    if (slots[i]) send({ act: "use", item: slots[i] });
  };
  /** Bottom bar tiles, built once per arena (FS3; the bar never resizes): Fire, Jump, the 5 gadget slots Q E R F G,
   *  then the Supplies and Armory openers. */
  const tiles = () => {
    if (!st || tilesBuilt) return;
    tilesBuilt = true;
    fireGun = "";
    const list: Tile[] = [
      { key: "fire", hot: "LMB", label: "Fire", icon: "🔫", desc: "",
        onClick: () => { if (isPlayer) pacer.firePressed(performance.now()); } },
      { key: "jump", hot: "Space", label: "Jump", icon: "🦘",
        desc: `Leap off a ledge or across a gap (never up a cliff). Recharges ${st.jump_cd ?? 2} s after you land.`,
        onClick: () => send({ act: "jump" }) },
    ];
    for (let i = 0; i < SLOT_COUNT; i++) list.push({ key: `slot-${i}`, hot: SLOT_HOT[i], label: "", icon: "", desc: "", onClick: () => useSlot(i) });
    // buying and guns are the popovers' (owner: never in the bar where you use things); these tiles only open them,
    // lit while you can shop (in your base, or dead)
    if (shop) list.push({ key: "shop", hot: SHOPS["capture-the-flag"].key.toUpperCase(), label: "Supplies", icon: "🛒",
      desc: "Gadgets for coins: lit at your base or while you wait to respawn; click an item to buy", onClick: () => toggleShop("supplies") });
    if (armory) list.push({ key: "armory", hot: SHOPS["capture-the-flag-armory"].key.toUpperCase(), label: "Armory", icon: "🔫",
      desc: "Pick your gun (free): lit at your base or while you wait to respawn; picked while dead, no unpack wait", onClick: () => toggleShop("armory") });
    shell.setTiles(list);
    for (let i = 0; i < SLOT_COUNT; i++) drag.attach(i);
    slotKey = "";
    avail.repaint(); // new tiles: light the tiles again on the next update
    armoryAvail.repaint();
  };
  /** The Fire tile shows the gun in hand (relabelled in place, never a rebuild). */
  const paintFire = (gun: string) => {
    if (!st || gun === fireGun) return;
    fireGun = gun;
    shell.bar.relabel("fire", { icon: GUN_ICON[gun] ?? "🔫", label: st.guns[gun]?.name ?? "Fire",
      desc: `${st.guns[gun]?.desc ?? ""} Hold the left mouse button to fire at the cursor; right click walks there.` });
  };
  /** The slot tiles: each owned gadget with its count; empty slots blank. DOM written only when something changed. */
  const paintSlots = () => {
    const me = lastG?.me;
    if (!st || !me) return;
    const key = JSON.stringify([slots, slots.map((gd) => (gd ? me.inv[gd] ?? 0 : 0)), !!me.alive]);
    if (key === slotKey) return;
    slotKey = key;
    for (let i = 0; i < SLOT_COUNT; i++) {
      const gd = slots[i], info = gd ? st.gadgets[gd] : null;
      shell.bar.relabel(`slot-${i}`, info
        ? { icon: GADGET_ICON[gd!] ?? "•", label: info.name, desc: `${info.desc} Drag onto another slot to move it.` }
        : { icon: "", label: "", desc: "An empty slot: gadgets you buy in Supplies (B) land here." });
      const have = !!gd && me.alive && (me.inv[gd] ?? 0) > 0;
      shell.bar.update(`slot-${i}`, { cost: gd ? `x${me.inv[gd] ?? 0}` : "", disabled: !have, ready: have });
    }
  };

  return {
    state(g, events, s, now) {
      if (s) {
        st = s as Static;
        prefs = loadPrefs(store(), Object.keys(st.gadgets));
        slots = emptySlots();
        scene.arena(st);
        tilesBuilt = false;
        say(`${st.arena}: ${st.blurb}`);
      }
      snaps.push(g, now);
      lastG = g;
      const me = g.me;
      const myId = me?.id;
      if (me) tooHigh.alive(!!me.alive);
      for (const e of events) {
        if (e.k === "shot") {
          const [snd, vol] = GUN_SOUND[e.gun] ?? ["thud1", 0.2];
          play(snd, { vol: e.pid === myId ? vol : vol * 0.6, gap: 0.04 });
          scene.shot(e.pid, now, e.x, e.y);
        } else if (e.k === "boom") { play("boom1|lowboom2", { vol: 0.55, gap: 0.05 }); scene.boom(e.x, e.y, e.r, now); }
        else if (e.k === "hit") { play("thud1", { vol: 0.35, gap: 0.05 }); scene.hit(e.pid, now); }
        else if (e.k === "puff") scene.puff(e.x, e.y);
        else if (e.k === "tar") { play("slime1", { vol: 0.5 }); scene.splat(e.x, e.y, e.r, now); }
        else if (e.k === "spawn") scene.spawned(e.pid); // FD4: the body snaps to the living Gunner at the spawn
        else if (e.k === "kill") { // the body falls when the view shows it dead (d09785f7), in step with its position
          play("groan1|groan2", { vol: 0.5 });
          if (e.vid !== myId) say(killLine(e, gunName), feedKind(e.kid === myId ? true : null)); // yours: the toast says it
          if (e.kid === myId) floats.push({ x: e.x, y: e.y, text: `+${e.pay}`, color: "#ffd34a", t0: now });
          if (e.vid === myId) c.toast(e.by ? `${e.by} got you${e.b ? `: your streak of ${e.b} paid them ${e.pay}` : ""}` : "Blown up", "#ff8787");
        } else if (e.k === "flag") {
          say(flagLine(e), feedKind(flagGood(e, me ? me.tm ?? null : null)));
          if (e.e === "taken") play("gong", { vol: 0.5 });
          else if (e.e === "captured") play("e_cheer", { vol: 0.6 });
          else if (e.e === "returned") play("level", { vol: 0.4 });
        } else if (e.k === "power") { play("zap1", { vol: 0.4 }); if (e.pid === myId) c.toast(POWER_LOOK[e.kind]?.label ?? e.kind, POWER_LOOK[e.kind]?.color); }
        else if (e.k === "buy" && e.pid === myId) play("chips1|chips2", { vol: 0.5 });
        else if (e.k === "full") c.toast("All 5 gadget slots are full: use one up first", "#ffd43b"); // only ever sent to you (FS1)
        else if (e.k === "swap" && e.pid === myId) play("ratchet", { vol: 0.5 });
        else if (e.k === "jump") play("whoosh1|whoosh2", { vol: 0.3, gap: 0.1 });
        else if (e.k === "land") play("thud2", { vol: e.pid === myId ? 0.3 : 0.15, gap: 0.08 });
        else if (e.k === "cliff" && e.pid === myId) { const t = tooHigh.cliff(); if (t) c.toast(t, "#ffd43b"); }
        else if (e.k === "splinter") play("wrench", { vol: 0.4 });
        else if (e.k === "block") play("anvil", { vol: 0.15, gap: 0.15 });
        else if (e.k === "blocked") { scene.blocked(e.x, e.y); marks.add(e.x, e.y, now); play("anvil", { vol: 0.2, gap: 0.15 }); }
        else if (e.k === "sudden") say("Sudden death! Next capture wins", "warn");
      }
      // the HUD: coins first, then the score, clock and your record
      const red = `${g.score[0]}`, green = `${g.score[1]}`;
      shell.resources([
        ...(me ? [{ key: "coins", icon: "🪙", value: me.coins, title: "Coins: +1 every 2.5 s; a kill pays (their streak + 1) x 5" }] : []),
        { key: "score", icon: "🚩", value: `${red} : ${green}`, title: `${TEAM_NAMES[0]} : ${TEAM_NAMES[1]} captures (3 ahead wins)` },
        { key: "time", icon: "⏱", value: g.sd ? "sudden death" : fmtClock(g.t), title: "Time left" },
        ...(me ? [{ key: "kd", icon: "⚔️", value: `${me.k}/${me.d}`, title: "Kills / deaths" }, { key: "streak", icon: "🔥", value: me.st, title: "Streak: your bounty" }] : []),
      ]);
      shell.board((g.board as any[]).slice().sort((a, b) => a.tm - b.tm || b.k - a.k).map((p) => ({
        name: p.n, color: TEAM[p.tm], score: `${p.k}/${p.d}${p.c ? ` 🚩${p.c}` : ""}${p.st >= 2 ? ` [${p.st}]` : ""}`, me: p.id === myId })));
      if (me && st) {
        tiles();
        const r = reconcile(slots, me.inv ?? {}, prefs);
        slots = r.slots; prefs = r.prefs;
        if (r.changed) savePrefs(store(), prefs); // GD5: a gadget's first slot is its key from now on
        paintFire(me.gun ?? "musket");
        paintSlots();
        if (shop && armory) {
          const ok = canShop(me); // the server's rule (can_shop); this gating is only cosmetic (F10)
          if (avail.update(ok, shop.isOpen) === "close") shop.close();
          if (armoryAvail.update(ok, armory.isOpen) === "close") armory.close();
          if (avail.changed) shell.bar.update("shop", { ready: ok }); // class toggled on change only (C2)
          if (armoryAvail.changed) shell.bar.update("armory", { ready: ok });
          if (shop.isOpen) paint("supplies"); // only the open popover repaints (F4)
          if (armory.isOpen) paint("armory");
        }
        const gv = gunVerb(me, st.swap_lock), jv = jumpVerb(me, st.jump_cd ?? 2);
        shell.bar.update("fire", { cost: gv.left, ready: gv.ready, cool: gv.cool, on: mouse.down && gv.ready });
        shell.bar.update("jump", { cost: jv.left, ready: jv.ready, cool: jv.cool });
        const buffs = Object.entries(me.bf ?? {}).map(([k, v]) => `${k} ${v}s`).join(", ");
        // the state line (carrying the flag, spawn protection) and the respawn countdown sit in the status box
        const sh = (g.p as any[]).find((p) => p.id === me.id)?.sh;
        const carrying = me.fl !== null && me.fl !== undefined;
        if (!statusShown) shell.select({
          title: me.alive ? `You: ${gunName(me.gun)}` : "Down",
          respawn: me.alive ? undefined : `${Math.ceil(me.rs)} s`,
          banner: !me.alive ? undefined : carrying ? "You have the flag: bring it home!" : protectedText(sh) || undefined,
          rows: [
            ["Health", `${me.hp}${me.wd ? ` + ${me.wd} ward` : ""}${me.heal ? " (healing)" : ""}`],
            ["Gun", gunState(me, gunName(me.gun))],
            ["Jump", me.jump > 0 ? `${me.jump} s` : "ready (Space)"],
            ...(buffs ? [["Power", buffs] as [string, string]] : []),
          ],
        });
        // the base hint lives in the hint row: one line across the bar, ellipsized, never a new row (H1, step 6)
        shell.hint(baseHint(canShop(me)));
        shell.afford(me.coins, Object.keys(st.gadgets).map((gd) => ({ label: st!.gadgets[gd].name, cost: st!.gadgets[gd].cost, how: "go back to your base and press B" })));
      }
    },

    frame(now) {
      shell.hold(scene.arenaStatus === "loading");
      shell.fit();
      shop?.frame(); armory?.frame(); // the just-closed guard counts drawn frames
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const [w, h] = sizeCanvas(c.canvas, c.g2);
      const dpr = flintPixelRatio(window.devicePixelRatio || 1); // the 3D view only (L7); the canvas CSS size is unchanged
      const g2 = c.g2;
      const pair = snaps.pair(now);
      const line = st ? arenaStatusLine(scene.arenaStatus) : null;
      if (line) { shell.select(line); statusShown = true; }
      else if (statusShown) { shell.select(null); statusShown = false; }
      if (!pair || !st || line) {
        g2.fillStyle = "#14171a";
        g2.fillRect(0, 0, w, h);
        return;
      }
      const [a, b, t] = pair;
      const ps: any[] = blendGunners(a.p, b.p, t); // FD4: a respawn snaps, never glides from the body
      const prev = new Map((a.p as any[]).map((p) => [p.id, p]));
      const nextOf = new Map((b.p as any[]).map((p) => [p.id, p]));
      const me = lastG?.me;
      const mine = ps.find((p: any) => p.id === me?.id);
      if (mine) scene.follow(mine.x, mine.y);
      else if (!me) scene.follow(st.w / 2, st.h / 2, true);
      const pr = blendShots(a.pr ?? [], b.pr ?? [], t);
      const draw: PlayerDraw[] = ps.map((p: any) => {
        const q = prev.get(p.id);
        const nb = nextOf.get(p.id);
        const moving = latch.moving(p.id, moveStep(q, nb), now); // 0 across a death or a respawn (FD4)
        if (p.dead) return { id: p.id, tm: p.tm, x: p.x, y: p.y, a: p.a, moving: false, jz: 0, firing: false, carry: -1, shield: 0, buffs: [], dead: true };
        return { id: p.id, tm: p.tm, x: p.x, y: p.y, a: p.a, moving, rel: moveRel(q, nb, p.a), cranking: p.gun === "volley" && !!p.f,
          input: moveInput(p.id === me?.id, keys, walkTo !== null, q, nb), jz: blendJz(q?.jz, nb?.jz, t), firing: p.f, carry: bodyLook(p).carry, shield: p.sh, buffs: p.bf, tar: p.tar };
      });
      fitShops(); // the open popover only
      scene.resize(w, h, dpr);
      scene.draw(now, dt, draw, { ...b, pr });
      g2.drawImage(scene.renderer.domElement, 0, 0, w, h);
      // aim: the ground point under the cursor (heights count)
      if (isPlayer) {
        const hit = scene.pick(mouse.x, mouse.y, w, h);
        if (hit) { aim.x = hit.x; aim.y = hit.y; }
        if (mine) {
          const p = scene.toScreen(aim.x, aim.y, 2, w, h);
          g2.strokeStyle = "rgba(255,255,255,.8)";
          g2.lineWidth = 1.5;
          g2.beginPath();
          g2.arc(p.x, p.y, 9, 0, Math.PI * 2);
          g2.moveTo(p.x - 14, p.y); g2.lineTo(p.x - 5, p.y); g2.moveTo(p.x + 5, p.y); g2.lineTo(p.x + 14, p.y);
          g2.stroke();
        }
      }
      // right-click walk target: a ring that shrinks in (gone once you are there)
      if (walkTo && mine) {
        if (Math.hypot(mine.x - walkTo.x, mine.y - walkTo.y) < 20) walkTo = null;
        else {
          const p = scene.toScreen(walkTo.x, walkTo.y, 2, w, h);
          const k = Math.min(1, (now - walkTo.t0) / 250);
          g2.strokeStyle = "rgba(105,219,124,.9)";
          g2.lineWidth = 2;
          g2.beginPath();
          g2.ellipse(p.x, p.y, 16 - 8 * k, (16 - 8 * k) * 0.6, 0, 0, Math.PI * 2);
          g2.stroke();
        }
      }
      // name plates: name [streak], health bar, in the team's colour (the genre's floating bounty)
      g2.font = "600 12px system-ui, sans-serif";
      g2.textAlign = "center";
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i] as any;
        if (!bodyLook(p).plate) continue; // a body: no name plate or health bar (d09785f7)
        const s = scene.toScreen(p.x, p.y, overFeet(draw[i].jz, PLATE_LIFT), w, h, scene.drawnGround(p.id)); // rides the jump and the model's eased ground
        if (!s.on) continue;
        const label = p.st > 0 ? `${p.n} [${p.st}]` : p.n;
        g2.lineWidth = 3;
        g2.strokeStyle = "rgba(0,0,0,.75)";
        g2.strokeText(label, s.x, s.y - 6);
        g2.fillStyle = TEAM[p.tm];
        g2.fillText(label, s.x, s.y - 6);
        g2.fillStyle = "rgba(0,0,0,.6)";
        g2.fillRect(s.x - 18, s.y - 2, 36, 5);
        g2.fillStyle = p.hp > 50 ? "#69db7c" : p.hp > 25 ? "#ffd43b" : "#ff6b6b";
        g2.fillRect(s.x - 18, s.y - 2, 36 * Math.max(0, Math.min(1, p.hp / 100)), 5);
        if (p.wd > 0) { g2.fillStyle = "#69a7ff"; g2.fillRect(s.x - 18, s.y + 4, 36 * Math.min(1, p.wd / 50), 3); }
      }
      // the availability cue: "B: shop" over my base while I'm in it and the shop is closed (it never opens itself)
      cue.on = false;
      const myBase = me && me.alive && avail.available && shop && !shop.isOpen && !armory?.isOpen ? st.bases[me.tm] : null;
      if (myBase) {
        const s = scene.toScreen(myBase[0], myBase[1], 150, w, h);
        if (s.on) {
          g2.font = "700 15px system-ui, sans-serif";
          const tw = g2.measureText(CUE).width;
          cue.x = s.x - tw / 2 - 6; cue.y = s.y - 18; cue.w = tw + 12; cue.h = 24; cue.on = true;
          g2.fillStyle = "rgba(0,0,0,.55)";
          g2.fillRect(cue.x, cue.y, cue.w, cue.h);
          g2.fillStyle = "#ffd43b";
          g2.fillText(CUE, s.x, s.y);
        }
      }
      // floating coin pops
      for (let i = floats.length - 1; i >= 0; i--) {
        const f = floats[i], k = (now - f.t0) / 1200;
        if (k >= 1) { floats.splice(i, 1); continue; }
        const s = scene.toScreen(f.x, f.y, 70 + 50 * k, w, h);
        g2.globalAlpha = 1 - k;
        g2.font = "700 16px system-ui, sans-serif";
        g2.fillStyle = f.color;
        g2.fillText(f.text, s.x, s.y);
        g2.globalAlpha = 1;
      }
      // "Protected": a shot passed through someone in their spawn grace (fixed pool, nothing made per frame)
      for (let i = 0; i < MARK_SLOTS; i++) {
        const k = marks.age(i, now);
        if (k < 0) continue;
        const s = scene.toScreen(marks.x[i], marks.y[i], 80 + 40 * k, w, h);
        g2.globalAlpha = 1 - k;
        g2.font = "700 14px system-ui, sans-serif";
        g2.fillStyle = "#fff3b0";
        g2.fillText("Protected", s.x, s.y);
        g2.globalAlpha = 1;
      }
    },

    busy: () => scene.arenaStatus === "loading", // toasts wait while the arena art loads
    notice: shell.notice, // every toast and arcade notice goes to the HUD message line, never over the arena

    destroy() {
      clearInterval(timer);
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("pointerup", pu);
      window.removeEventListener("blur", blur);
      c.canvas.removeEventListener("pointermove", pm);
      c.canvas.removeEventListener("pointerdown", pd);
      c.canvas.removeEventListener("contextmenu", cm);
      shop?.destroy();
      armory?.destroy();
      shell.destroy();
      scene.destroy();
    },
  };
}

/** Shots between two snapshots: the same id is blended; a new one flies on from where it appeared. */
function blendShots(a: any[], b: any[], t: number): any[] {
  const prev = new Map(a.map((s) => [s[0], s]));
  return b.map((s) => {
    const p = prev.get(s[0]);
    if (!p) return s;
    return [s[0], lerp(p[1], s[1], t), lerp(p[2], s[2], t), lerp(p[3], s[3], t), s[4], s[5], s[6], s[7], s[8]];
  });
}
