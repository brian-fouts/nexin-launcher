// Capture the Flag, formerly Flintlock Flags (docs/arcade/flintlock-flags.md): team capture-the-flag with black-powder guns on arenas with real
// heights. WASD move, the mouse aims at the ground under it (heights count), hold the left button to fire, Space jumps
// (off a ledge, across a gap), Q E R F G each always use the same gadget (GADGET_KEY). The bottom panel (da285863,
// 3e65ed4f; docs/art/arcade-hud.md "Capture the Flag bottom panel"): actions 2x2 | gadgets 3x2 | the log (kills, flags) |
// the team board; a new player's first instructions walk through the hint row (flintlockHowTo.ts). At your base or while dead, B opens Supplies (gadgets) and C the
// Armory (guns); a click buys. Neither popover ever opens by itself.
// Server-authoritative: this only sends intent and draws what the server lets you see.
import { stored } from "../storage";
import { wrapLog, type LogKind } from "./hudLogic";
import "./flintlock.css";
import { loadClips, play } from "../audio";
import { Snapshots, lerp, moveVector } from "../util";
import { moveInput } from "./flintlockAnim";
import { Hud } from "./hud";
import { Shop } from "./shop";
import { SHOPS, ShopAvailability } from "./shopLogic";
import type { Atlas } from "./shopLogic";
import type { Tile } from "./commandBar";
import {
  GADGET_KEY, MoveLatch, CliffToast, PLATE_LIFT, blendJz, overFeet, flintArmoryItems, flintSupplyItems, gunVerb, jumpVerb, rangeWord,
  FF_ACTIONS, FF_INVENTORY, teamBoard, TILE_NAME, longName, type BoardEntry, FLAG_GONE, flagGone, lockLeft, type FlagView, POWER_LOOK, TEAM, TEAM_NAMES, flagLine, fmtClock, gunState, gadgetKey, keyName,
  killLine, feedKind, flagGood, blendGunners, bodyLook, moveRel, moveStep, type Static,
} from "./flintlockLogic";
import { FlintScene, type PlayerDraw } from "./flintlockScene";
import { HowTo } from "./flintlockHowTo";
import { iconHtml, loadIcons } from "./flintlockIcons";
import { MARK_SLOTS, ProtectedMarks, protectedText } from "./flintlockGrace";
import { arenaStatusLine, flintPixelRatio } from "./flintlockArena";
import { baseHint } from "./flintlockRooms";
import { InputPacer, type Action } from "./flintlockNet";
import { canvasSize, sizeCanvas, type GameClient, type GameCtx } from "./types";

const GUN_SOUND: Record<string, [string, number]> = {
  musket: ["boom2", 0.3], blunderbuss: ["boom3", 0.35], volley: ["turret", 0.25], mortar: ["lowboom1", 0.4],
};

/** The recorded clips Capture the Flag loads beyond the shared set (audio.ts FILES): a ball hits a body, boots land. */
export const FLINTLOCK_CLIPS = ["ff_arrow_body", "ff_arrow_ground"] as const;

const LOCK_LIFT = 110; // the locked flag's countdown, over the flag's top
const JUMP_CD = 0.25, START_GUN = "volley"; // what an older server doesn't send

export default function flintlock(c: GameCtx): GameClient {
  const snaps = new Snapshots<any>(110);
  const latch = new MoveLatch();
  const tooHigh = new CliffToast();
  const scene = new FlintScene();
  const shell = new Hud(c, { game: "capture-the-flag", log: true, grid: FF_INVENTORY, split: { lead: FF_ACTIONS } });
  // every log line in rows of <= LOG_CHARS (46): the log never cuts a line (live review 8025b456)
  const logRows = (text: string, kind?: LogKind) => { for (const r of wrapLog(text)) shell.log(r, kind); };
  let st: Static | null = null;
  let gadgetLook = ""; // the bar's gadget cells repaint only when this changes (FS3)
  const howTo = new HowTo(stored);
  let carrying: number | null = null; // the flag on your back in the last view
  let icons: Atlas | null = null; // the pictures, one atlas for the bar and both popovers
  const iconsIn = loadIcons();
  void iconsIn.then((a) => { icons = a; if (a) paintPictures(); });
  let tilesBuilt = false, fireGun = "";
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
  const shop = isPlayer ? new Shop(c.hud, SHOPS["capture-the-flag"], "capture-the-flag", (k) => send({ act: "buy", item: k }), undefined, iconsIn) : null;
  const armory = isPlayer ? new Shop(c.hud, SHOPS["capture-the-flag-armory"], "capture-the-flag-armory", (k) => {
    send({ act: "gun", gun: k });
    armory?.close(); // owner 2026-12-13: picking a gun closes the Armory at once (left open, it felt like it didn't work)
  }, undefined, iconsIn) : null;
  // owner 2026-12-11: a shop never pops up by itself. B / C or the HUD's Supplies / Armory tiles open them while the
  // server says you can shop (me.shop: in your base or dead); they close on their own when that stops. No sign over
  // the base (step 6 live FAIL, owner rule: the play area stays clear): the HUD hint row says where to shop.
  const avail = new ShopAvailability();
  const armoryAvail = new ShopAvailability();
  const canShop = (me: any) => !!(me?.shop ?? (me?.base && me?.alive)); // older servers sent only `base`
  /** Fill a popover with the latest view (only ever the open one, or the one being opened: closed ones get no DOM writes). */
  const paint = (which: "supplies" | "armory") => {
    const me = lastG?.me;
    if (!st || !me) return;
    const off = !canShop(me);
    if (which === "supplies") shop?.update(flintSupplyItems(st, me), me.coins, off);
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
    howTo.did(which);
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
  const use = (item: string | null) => { if (item) send({ act: "use", item }); };

  const kd = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === "INPUT" || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = keyName(e);
    if (k === " " || k.startsWith("arrow")) e.preventDefault();
    if (!e.repeat) {
      if (k === SHOPS["capture-the-flag"].key && shop) { toggleShop("supplies"); return; }
      if (k === SHOPS["capture-the-flag-armory"].key && armory) { toggleShop("armory"); return; }
      if (k === "escape" && (shop?.isOpen || armory?.isOpen)) { shop?.close(); armory?.close(); return; }
      if (k === " ") send({ act: "jump" });
      else use(gadgetKey(e));
    }
    keys.add(k);
    if ("wasd".includes(k) && k.length === 1) { walkTo = null; howTo.did("move"); }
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
    howTo.did("move");
  };
  const pd = (e: PointerEvent) => {
    pm(e);
    // a click meant for a popover (open there, or closed there a moment ago: respawned, left the base) never fires or walks
    if (shop?.covers(e.clientX, e.clientY) || armory?.covers(e.clientX, e.clientY)) return;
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

  /** The Jump, Supplies and Armory tiles' pictures (the gun and the gadgets have their own painters). */
  const FIXED: Record<string, { icon: string; label: string; desc: () => string }> = {
    jump: { icon: "jump", label: "Jump", desc: () => `Leap off a ledge or across a gap (never up a cliff). Recharges ${st?.jump_cd ?? JUMP_CD} s after you land.` },
    shop: { icon: "supplies", label: "Supplies", desc: () => "Gadgets for coins: lit at your base or while you wait to respawn; click an item to buy" },
    armory: { icon: "armory", label: "Armory", desc: () => "Pick your gun (free): lit at your base or while you wait to respawn; picked while dead, no unpack wait" },
  };
  /** Bottom bar tiles, built once per arena (FS3; the bar never resizes): the 2x2 actions Fire, Jump / Supplies,
   *  Armory (blank recesses for a spectator), then the gadgets' fixed cells Q E R / F G and a blank one. */
  const tiles = () => {
    if (!st || tilesBuilt) return;
    tilesBuilt = true;
    const fixed = (key: string, hot: string, onClick: () => void): Tile => ({ key, hot, label: FIXED[key].label, icon: iconHtml(icons, FIXED[key].icon), desc: FIXED[key].desc(), onClick });
    const list: Tile[] = [
      { key: "fire", hot: "LMB", label: "Fire", icon: "", desc: "",
        onClick: () => { if (isPlayer) pacer.firePressed(performance.now()); } },
      fixed("jump", "Space", () => send({ act: "jump" })),
    ];
    // buying and guns are the popovers' (owner: never in the bar where you use things); these tiles only open them,
    // lit while you can shop (in your base, or dead)
    const blank = (key: string): Tile => ({ key, hot: "", label: "", icon: "", desc: "", onClick: () => {}, blank: true });
    list.push(shop ? fixed("shop", SHOPS["capture-the-flag"].key.toUpperCase(), () => toggleShop("supplies")) : blank("shop"));
    list.push(armory ? fixed("armory", SHOPS["capture-the-flag-armory"].key.toUpperCase(), () => toggleShop("armory")) : blank("armory"));
    for (const [gd, hot] of Object.entries(GADGET_KEY)) list.push({ key: `gadget-${gd}`, hot, label: "", icon: "", desc: "",
      onClick: () => { if (lastG?.me?.inv?.[gd] > 0) use(gd); } });
    while (list.length < FF_ACTIONS.cols * FF_ACTIONS.rows + FF_INVENTORY.cols * FF_INVENTORY.rows) list.push(blank("blank"));
    shell.setTiles(list);
    fireGun = gadgetLook = "";
    avail.repaint(); // new tiles: light the tiles again on the next update
    armoryAvail.repaint();
  };
  /** The Fire tile shows the gun in hand (relabelled in place, never a rebuild). */
  const paintFire = (gun: string) => {
    if (!st || gun === fireGun) return;
    fireGun = gun;
    const label = TILE_NAME[gun] ?? st.guns[gun]?.name ?? "Fire";
    shell.bar.relabel("fire", { icon: iconHtml(icons, gun), svg: true, label,
      desc: `${st.guns[gun]?.desc ?? ""} Hold the left mouse button to fire at the cursor; right click walks there.` });
    shell.bar.tileEl("fire")?.classList.toggle("long", longName(label));
  };
  /** The gadget cells: each gadget you own in its own cell with its count; one you don't own leaves its cell blank. DOM
   *  written only when something changed. */
  const paintGadgets = () => {
    const me = lastG?.me;
    if (!st || !me) return;
    const look = JSON.stringify([Object.keys(GADGET_KEY).map((gd) => me.inv?.[gd] ?? 0), !!me.alive]);
    if (look === gadgetLook) return;
    gadgetLook = look;
    for (const gd of Object.keys(GADGET_KEY)) {
      const n = me.inv?.[gd] ?? 0, info = st.gadgets[gd], key = `gadget-${gd}`, have = n > 0 && !!me.alive;
      const what = info ? `${info.name}: ${info.desc}` : "";
      shell.bar.relabel(key, n > 0 ? { icon: iconHtml(icons, gd), svg: true, label: TILE_NAME[gd] ?? info?.name ?? gd, desc: what }
        : { icon: "", svg: true, label: "", desc: `${what} You have none: buy it in Supplies (B).` });
      shell.bar.update(key, { cost: n > 0 ? `x${n}` : "", disabled: !have, ready: have });
    }
  };
  /** The atlas arrived after the tiles were built: every picture again. */
  const paintPictures = () => {
    if (!tilesBuilt) return;
    for (const [key, f] of Object.entries(FIXED)) shell.bar.relabel(key, { icon: iconHtml(icons, f.icon), svg: true, label: f.label, desc: f.desc() });
    fireGun = gadgetLook = "";
    if (lastG?.me) { paintFire(lastG.me.gun ?? START_GUN); paintGadgets(); }
  };

  return {
    state(g, events, s, now) {
      if (s) {
        st = s as Static;
        scene.arena(st);
        tilesBuilt = false;
        logRows(`${st.arena}: ${st.blurb}`); // the arena's name and hint at the start: the log (AD9)
      }
      snaps.push(g, now);
      void loadClips(FLINTLOCK_CLIPS); // once the sound is unlocked (loaded clips are skipped)
      lastG = g;
      const me = g.me;
      const myId = me?.id;
      if (me) tooHigh.alive(!!me.alive);
      for (const e of events) {
        if (e.k === "shot") {
          const [snd, vol] = GUN_SOUND[e.gun] ?? GUN_SOUND.musket;
          play(snd, { vol: e.pid === myId ? vol : vol * 0.6, gap: 0.04 });
          scene.shot(e.pid, now, e.x, e.y);
          if (e.pid === myId) howTo.did("fire");
        } else if (e.k === "boom") { play("boom1|lowboom2", { vol: 0.55, gap: 0.05 }); scene.boom(e.x, e.y, e.r, now); }
        else if (e.k === "hit") { play("ff_arrow_body", { vol: 0.35, gap: 0.05 }); scene.hit(e.pid, now); }
        else if (e.k === "puff") scene.puff(e.x, e.y);
        else if (e.k === "tar") { play("slime1", { vol: 0.5 }); scene.splat(e.x, e.y, e.r, now); }
        else if (e.k === "spawn") scene.spawned(e.pid); // FD4: the body snaps to the living Gunner at the spawn
        else if (e.k === "kill") { // the body falls when the view shows it dead (d09785f7), in step with its position
          play("groan1|groan2", { vol: 0.5 });
          // the log (D9): "<killer> killed <victim> with <weapon>"; yours brass, your death rust, never the top line
          logRows(killLine(e, gunName), feedKind(e.kid === myId ? true : e.vid === myId ? false : null));
          if (e.kid === myId) floats.push({ x: e.x, y: e.y, text: `+${e.pay}`, color: "#ffd34a", t0: now });
        } else if (e.k === "flag") {
          if (e.e === "captured" && carrying === e.tm) howTo.did("flag");
          logRows(flagLine(e), feedKind(flagGood(e, me ? me.tm ?? null : null))); // a flag moved: it happened (log)
          if (e.e === "taken") play("flag", { vol: 0.5 });
          else if (e.e === "captured") play("e_cheer", { vol: 0.6 });
          else if (e.e === "returned") play("flag_return", { vol: 0.4 });
        } else if (e.k === "power") { play("powder_flare", { vol: 0.25 }); if (e.pid === myId) c.toast(POWER_LOOK[e.kind]?.label ?? e.kind, POWER_LOOK[e.kind]?.color); }
        else if (e.k === "buy" && e.pid === myId) play("chips1|chips2", { vol: 0.5 });
        else if (e.k === "full") c.toast("You can't carry more gadgets: use one up first", "#ffd43b"); // only ever sent to you (FS1)
        else if (e.k === "swap" && e.pid === myId) play("ratchet", { vol: 0.5 });
        else if (e.k === "jump") { play("whoosh1|whoosh2", { vol: 0.3, gap: 0.1 }); if (e.pid === myId) howTo.did("jump"); }
        else if (e.k === "land") play("ff_arrow_ground", { vol: e.pid === myId ? 0.3 : 0.15, gap: 0.08 });
        else if (e.k === "cliff" && e.pid === myId) { const t = tooHigh.cliff(); if (t) c.toast(t, "#ffd43b"); }
        // splinter: silent (owner 2026-12-20 rejected the wrench sound)
        else if (e.k === "block") play("anvil", { vol: 0.15, gap: 0.15 });
        else if (e.k === "blocked") { scene.blocked(e.x, e.y); marks.add(e.x, e.y, now); play("anvil", { vol: 0.2, gap: 0.15 }); }
        else if (e.k === "sudden") say("Sudden death! Next capture wins", "warn");
      }
      // the HUD: coins first, then the score, clock and your record
      const red = `${g.score[0]}`, green = `${g.score[1]}`;
      shell.resources([
        ...(me ? [{ key: "coins", icon: "🪙", value: me.coins, title: "Coins: +1 every 2.5 s; a kill pays (their streak + 1) x 5" }] : []),
        { key: "score", icon: "🚩", value: `${red} : ${green}`, title: `${TEAM_NAMES[0]} : ${TEAM_NAMES[1]} captures` },
        { key: "time", icon: "⏱", value: g.sd ? "sudden death" : fmtClock(g.t), title: "Time left" },
        ...(me ? [{ key: "kd", icon: "⚔️", value: `${me.k}/${me.d}`, title: "Kills / deaths" }, { key: "streak", icon: "🔥", value: me.st, title: "Streak: your bounty" }] : []),
      ]);
      shell.teams(teamBoard(g.board as BoardEntry[], g.score, myId, g.fl)); // two team columns, players stacked (D9)
      if (me && st) {
        tiles();
        paintFire(me.gun ?? START_GUN);
        paintGadgets();
        if (shop && armory) {
          const ok = canShop(me); // the server's rule (can_shop); this gating is only cosmetic (F10)
          if (avail.update(ok, shop.isOpen) === "close") shop.close();
          if (armoryAvail.update(ok, armory.isOpen) === "close") armory.close();
          if (avail.changed) shell.bar.update("shop", { ready: ok }); // class toggled on change only (C2)
          if (armoryAvail.changed) shell.bar.update("armory", { ready: ok });
          if (shop.isOpen) paint("supplies"); // only the open popover repaints (F4)
          if (armory.isOpen) paint("armory");
        }
        const gv = gunVerb(me, st.swap_lock), jv = jumpVerb(me, st.jump_cd ?? JUMP_CD);
        shell.bar.update("fire", { cost: gv.left || rangeWord(st.guns[me.gun]?.role), ready: gv.ready, cool: gv.cool, on: mouse.down && gv.ready });
        shell.bar.update("jump", { cost: jv.left, ready: jv.ready, cool: jv.cool });
        const buffs = Object.entries(me.bf ?? {}).map(([k, v]) => `${k} ${v}s`).join(", ");
        // the state line (carrying the flag, spawn protection) and the respawn countdown sit in the status box
        const sh = (g.p as any[]).find((p) => p.id === me.id)?.sh;
        carrying = me.fl ?? null;
        if (!statusShown) shell.select({
          title: me.alive ? `You: ${gunName(me.gun)}` : "Down",
          respawn: me.alive ? undefined : `${Math.ceil(me.rs)} s`,
          banner: !me.alive ? undefined : carrying !== null ? (flagGone(g.fl, me.tm) ? FLAG_GONE : "You have the flag: bring it home!") : protectedText(sh) || undefined,
          rows: [
            ["Health", `${me.hp}${me.wd ? ` + ${me.wd} ward` : ""}${me.heal ? " (healing)" : ""}`],
            ["Gun", gunState(me, gunName(me.gun))],
            ["Jump", me.jump > 0 ? `${me.jump} s` : "ready (Space)"],
            ...(buffs ? [["Power", buffs] as [string, string]] : []),
          ],
        });
        // the base hint lives in the hint row: one line across the bar, ellipsized, never a new row (H1, step 6)
        // a new player's first instructions take the same row until they are through; the afford tip waits for them
        howTo.tick(now, !me.alive || scene.arenaStatus !== "ready");
        const how = howTo.line;
        shell.hint(how ?? baseHint(canShop(me)), how ? { tone: "bone" } : null);
        if (!how) shell.afford(me.coins, Object.keys(st.gadgets).map((gd) => ({ label: st!.gadgets[gd].name, cost: st!.gadgets[gd].cost, how: "go back to your base and press B" })));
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
      // a captured flag back on its stand: the seconds until it can be stolen again, over the flag
      for (const f of (b.fl ?? []) as FlagView[]) {
        const left = lockLeft(f);
        if (!left) continue;
        const s = scene.toScreen(f.x, f.y, LOCK_LIFT, w, h);
        if (!s.on) continue;
        g2.font = "700 16px system-ui, sans-serif";
        g2.lineWidth = 3;
        g2.strokeStyle = "rgba(0,0,0,.75)";
        g2.strokeText(String(left), s.x, s.y);
        g2.fillStyle = TEAM[f.tm];
        g2.fillText(String(left), s.x, s.y);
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
