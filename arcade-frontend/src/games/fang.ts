// Of Fire and Fang (docs/arcade/of-fire-and-fang.md, plan v1 steps 4b + 5): humans build by day, vampires hunt by
// night, in Fang Vale. WASD moves your hero or vampire (map north = up the screen, WASD is movement only); the
// day/night clock runs at the lobby's speed and shows in the top bar. Server-authoritative: this sends intent and draws
// only what your side may see (a vampire in shadow never reaches a human's screen, K2).
// Step 5, the humans' village: the Build popover (B; buy only there) picks a building, a click on the ground near your
// hero places it (R turns walls and gates, Esc drops the pick); the command bar gives orders to the villagers near you
// (F follow, G gather, E build sites, H hold, Q ring the bell); food, water, wood and stone sit in the top bar; the
// first match's hints in the bottom panel's hint slot. Nothing is drawn over the 3D view but the popover.
import { INFO_HOLD_MS, PlaqueFades, bellLine, calm, drawPlaque, noticeLine, placePlaques, plaqueWants, reportLine, type InfoLine, type KnowRow } from "./fangKnow";
import { ORDER_ICON, VAMPIRE_ICON } from "./fangIcons";
import { Snapshots } from "../util";
import { Hud } from "./hud";
import { Shop, loadGroupAtlas } from "./shop";
import { FangHud, actIcon, vampireInfo, type FangMe } from "./fangHud";
import { ClientClock, FANG_MAP_HASH, HUMANS, KIND, blendUnits, fangViewer, isBody, lookAt, moveIntent, unitRows, vampireTiles, type UnitRow } from "./fangLogic";
import { clockAt, factor } from "./fangSun";
import { FangScene, MAP } from "./fangScene";
/** The map's nest spots (the Nest tile dims away from them). */
const NEST_SPOTS: { x: number; y: number }[] = (MAP.nest_areas ?? []).flatMap((a: any) => a.spots);
import {
  BUILD_SHOP, KINDS, LABEL, ORDERS, ORDER_KEYS, PICK_KEYS, STOCK_ATLAS, buildItems, buildingRows, firstHint, followAct, footprint, nearest, villageOf, villagerAt,
  type BuildingRow, type Kind, type Village,
} from "./fangVillage";
import { canvasSize, sizeCanvas, type GameClient, type GameCtx } from "./types";
import { BuildMode, buildHint, ownSiteAt, tileAction } from "./fangBuildMode";

/** The first match's hints show until the player has lived through a whole first day and night (localStorage). */
const HINTS_DONE = "fang-hints-done";
/** Step 6 acts (art 6.4; never on WASD): X strikes (both sides), F feeds, H hides the kill, N picks the nest here. */
const ACT_KEYS: Record<string, "strike" | "feed" | "hide" | "nest"> = { x: "strike", f: "feed", h: "hide", n: "nest" };
const ACTS = [
  { key: "strike", hot: "X", label: "Strike", desc: "strike the nearest foe you see in reach" },
  { key: "feed", hot: "F", label: "Feed", desc: "feed on a fresh body at your feet (night): a human +60 blood and XP, an animal +30" },
  { key: "hide", hot: "H", label: "Hide", desc: "drag the body off and cover it (night, 6 s): no evidence left" },
  { key: "nest", hot: "N", label: "Nest", desc: "make the shaded nest spot here your nest (you sleep there by day)" },
] as const;

export default function fang(c: GameCtx): GameClient {
  const snaps = new Snapshots<any>(110);
  const clock = new ClientClock();
  const scene = new FangScene();
  const shell = new Hud(c, { game: "of-fire-and-fang" });
  const ui = new FangHud(shell);
  void loadGroupAtlas("of-fire-and-fang-build", STOCK_ATLAS).then((a) => { // the top bar's stock icons, the vampire's tiles
    ui.atlas = a;
    if (tiles && me && me.side !== HUMANS) { tiles = false; dimmed = ""; setTiles(); } // swap the SVG fallbacks for the frames
  });
  const isPlayer = c.role === "player";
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
  let tiles = false;
  let seen: UnitRow[] = [];
  let sun: number[] | undefined; // the latest view's burning vampires [uid, s x 10, ...] (art 6.2)
  let dimmed = "";
  let levelSeen: number | undefined;
  let note: string | null = null;
  let noteAt = 0;
  let noteLook: InfoLine | null = null; // step 7: an info line's tint / glyph (bell, report, missing, back)
  let noteHold = 4000;
  const say = (t: string, line: InfoLine | null = null, hold = 4000) => { note = t; noteAt = performance.now(); noteLook = line; noteHold = hold; };
  const sayLine = (l: InfoLine, hold = INFO_HOLD_MS) => say(l.text, l, hold);
  let known: KnowRow[] = []; // step 7: this player's last-known entries (the view's "k")
  const fades = new PlaqueFades();
  let hintsOn = (() => { try { return !window.localStorage?.getItem(HINTS_DONE); } catch { return true; } })();
  const human = () => isPlayer && me?.side === HUMANS && !!me?.alive;

  const send = (now: number) => {
    if (!isPlayer || !me?.alive) return;
    const m = moveIntent(keys);
    const key = `${m.dx.toFixed(2)},${m.dy.toFixed(2)}`;
    if (key === sent && now - lastSend < 500) return; // on change, plus a 2/s keepalive
    sent = key; lastSend = now;
    c.send({ t: "move", dx: +m.dx.toFixed(3), dy: +m.dy.toFixed(3) });
  };

  // ------------------------------------------------------------------------------------------ the Build popover
  const build = isPlayer ? new Shop(c.hud, BUILD_SHOP, "of-fire-and-fang-build", (k) => buy(k)) : null;
  /** A click in the popover: a building is picked to place (the popover shuts so the ground is clear); a settler or
   *  a stone upgrade is bought at once; a greyed tile (the stock can't pay) does nothing and the popover stays (6b). */
  function buy(k: string) {
    if (!human()) return;
    const what = tileAction(k, buildItems(st, village), KINDS);
    if (what === "none") return;
    if (k === "settler") { c.send({ t: "settler" }); return; }
    if (k === "upgrade") {
      const b = hero && nearest(rows.filter((r) => r.stage >= 3 && !r.stone), hero.x, hero.y, ["wall", "gate"], st?.command_r ?? 30);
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
  const toggleShop = () => { if (!build || !human()) return; drop(); build.toggle(); paintBuild(); };
  const paintBuild = () => { if (build?.isOpen && st) build.update(buildItems(st, village), 0); };
  const order = (o: string, shift = false) => {
    if (!human()) return;
    if (o === "ring") c.send({ t: "ring" });
    else if (o === "follow") { // 6c (FO1): the villager under the cursor, or none (the nearest free one); Shift+F: all near you
      let v: number | null = null;
      if (!shift && mouse) {
        const [w, h] = canvasSize(c.canvas);
        const p = scene.pick(mouse.x, mouse.y, w, h);
        if (p) v = villagerAt(seen, p[0], p[1]);
      }
      c.send(followAct(shift, v));
    } else c.send({ t: "order", o, ...(hero ? { x: +hero.x.toFixed(1), y: +hero.y.toFixed(1) } : {}) });
  };
  /** A step 6 act: the server checks reach, night and side (S2); the tile only dims. */
  const act = (k: string) => {
    if (!isPlayer || !me?.alive) return;
    if (k === "strike") c.send({ t: "attack" });
    else if (me.side !== HUMANS) c.send({ t: k });
  };
  function setTiles() {
    if (tiles || !isPlayer || !me) return;
    tiles = true;
    const strike = { key: "strike", hot: "X", label: "Strike", icon: VAMPIRE_ICON.strike, desc: ACTS[0].desc, onClick: () => act("strike") };
    if (me.side !== HUMANS) {
      shell.setTiles(ACTS.map((a) => ({ key: a.key, hot: a.hot, label: a.label, icon: actIcon(a.key, ui.atlas), desc: a.desc, onClick: () => act(a.key) })));
      return;
    }
    shell.setTiles([
      { key: "build", hot: BUILD_SHOP.key.toUpperCase(), label: "Build", icon: ORDER_ICON.build, desc: "the Build menu: pick a building, then click the ground near your hero", onClick: toggleShop },
      ...ORDERS.map((o) => ({ key: o.key, hot: o.hot, label: o.label, icon: ORDER_ICON[o.key], desc: o.desc, onClick: () => order(o.key) })),
      strike,
    ]);
  }
  /** The vampire tiles dim with nothing to do (art 6.4: never hidden); written on change only. */
  function dimTiles(night: boolean) {
    if (!tiles || !me || me.side === HUMANS) return;
    const on = vampireTiles(me, seen, night, NEST_SPOTS);
    const key = JSON.stringify(on);
    if (key === dimmed) return;
    dimmed = key;
    for (const a of ACTS) shell.bar.update(a.key, { dim: !on[a.key] });
  }

  /** Where the picked building would stand (the server's own snap), or null. */
  const site = () => {
    if (!bm.picked || !mouse) return null;
    const [w, h] = canvasSize(c.canvas);
    const p = scene.pick(mouse.x, mouse.y, w, h);
    return p ? { p, f: footprint(bm.picked, p[0], p[1], bm.f % 2 === 0, MAP) } : null;
  };

  // ------------------------------------------------------------------------------------------ input
  const key = (e: KeyboardEvent) => e.key.toLowerCase();
  const kd = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === "INPUT" || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = key(e);
    if (k.startsWith("arrow")) e.preventDefault();
    if (!e.repeat && human()) {
      if (k === BUILD_SHOP.key) { toggleShop(); return; }
      if (k === "escape") { drop(); build?.close(); return; }
      if (k === "r" && bm.turn()) return;
      if (build?.isOpen && PICK_KEYS[k]) { buy(PICK_KEYS[k]); return; }
      if (ORDER_KEYS[k]) { order(ORDER_KEYS[k], e.shiftKey); return; }
    }
    if (!e.repeat && isPlayer && me?.alive && ACT_KEYS[k] && (me.side !== HUMANS || ACT_KEYS[k] === "strike")) { act(ACT_KEYS[k]); return; }
    keys.add(k);
    send(performance.now());
  };
  const ku = (e: KeyboardEvent) => { keys.delete(key(e)); send(performance.now()); };
  const blur = () => { keys.clear(); send(performance.now()); };
  const local = (e: PointerEvent) => { const r = c.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const mm = (e: PointerEvent) => { mouse = local(e); };
  const md = (e: PointerEvent) => {
    if (build?.covers(e.clientX, e.clientY)) return; // the popover's click (tech F2)
    if (!human()) return;
    mouse = local(e);
    if (e.button === 2) { // a right-click on your own queued site cancels it (pick or no pick); elsewhere drops the pick
      const [w, h] = canvasSize(c.canvas);
      const p = scene.pick(mouse.x, mouse.y, w, h);
      const own = p ? ownSiteAt(rows, p[0], p[1], me?.u) : null;
      const bid = bm.rightClick(own);
      if (bid !== null) c.send({ t: "cancel", b: bid });
      syncWheel();
      return;
    }
    if (!bm.picked) return;
    const s = site();
    if (!s) return;
    const cx = (s.f.x0 + s.f.x1) / 2, cy = (s.f.y0 + s.f.y1) / 2;
    if (hero && Math.hypot(cx - hero.x, cy - hero.y) > (st?.command_r ?? 30)) { say("Too far from your hero: build within 30 m"); return; }
    const m = bm.place(cx, cy);
    if (m) c.send(m); // the pick and facing stay on the cursor (sticky placement, one paid site per click)
  };
  const cm = (e: Event) => { if (bm.picked || (human() && rows.some((r) => r.owner === me?.u && r.stage < 3))) e.preventDefault(); };
  if (isPlayer) {
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    window.addEventListener("blur", blur);
    c.canvas.addEventListener("pointermove", mm);
    c.canvas.addEventListener("pointerdown", md);
    c.canvas.addEventListener("contextmenu", cm);
  }
  const timer = setInterval(() => send(performance.now()), 100);

  return {
    state(g, fx, stat, now) {
      if (stat) {
        st = stat;
        speed = stat.speed ?? speed;
        lights = stat.lights ?? [];
        rows = buildingRows(stat.buildings);
        scene.setLights(lights);
        scene.setBuildings(stat.buildings ?? []);
        scene.setNodes(stat.nodes ?? []);
        scene.setPlayers(stat.players ?? []);
        paintBuild();
      }
      if (g.map_hash && g.map_hash !== FANG_MAP_HASH && !mismatch) { // N2: this build's map is not the server's
        mismatch = true;
        shell.message("This page is out of date: reload to get the current map", "warn", "map");
      }
      speed = g.speed ?? speed;
      clock.sync(g.clock ?? 0, now);
      me = g.me ?? null;
      known = g.k ?? [];
      village = villageOf(g.r);
      if (g.bush) { const k = g.bush.join(","); if (k !== bushKey) { bushKey = k; scene.village.setBerries(g.bush); } }
      snaps.push({ u: unitRows(g.u), me: g.me }, now);
      sun = g.sun;
      setTiles();
      paintBuild();
      const side = me?.side ?? HUMANS;
      const prevLevel = levelSeen;
      levelSeen = me?.level ?? levelSeen;
      for (const e of fx ?? []) {
        const info = side !== HUMANS ? vampireInfo(e, me, prevLevel, hero?.x, hero?.y) : null;
        if (info) { say(info); continue; } // the info slot (bottom panel), held 4 s
        if (e.k === "phase") ui.phase(e.p, side);
        else if (e.k === "arrow") { scene.drawBow(e.a); scene.village.shoot(e, now); } // the arrow flies `lo` s later (SOLDIER_LOOSE)
        else if (e.k === "bell") { scene.village.ring(e.b, now); if (side === HUMANS) sayLine(bellLine(e)); } // K4: a direction only
        else if (e.k === "report") sayLine(reportLine(e));
        else if (e.k === "missing" || e.k === "back") { const l = noticeLine(e); if (l) sayLine(l); }
        else if (e.k === "refused" || e.k === "noorder") { const t = ui.answer(e); if (t) say(t); }
        else if (e.k === "dark") { const t = ui.dark(e); if (t) say(t); } // 6c: the HUD hint slot, never over the view
        else if (e.k === "burn" && e.dark) ui.note(`${e.dark} light${e.dark === 1 ? "" : "s"} dark tonight: not enough wood`, "warn", "burn");
        else if (e.k === "dawn") {
          const bad = e.starved ? `${e.starved} starved` : e.hungry ? `${e.hungry} hungry` : "";
          ui.note(bad ? `Dawn: ${e.fed} fed, ${bad}` : `Dawn: all ${e.fed} fed${e.came ? `, ${e.came} settler${e.came === 1 ? "" : "s"} arrived` : ""}`, bad ? "warn" : "good", "dawn");
        }
      }
    },

    frame(now) {
      shell.hold(scene.status === "loading");
      shell.fit();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const [w, h] = sizeCanvas(c.canvas, c.g2);
      if (build?.isOpen) { const [cw, ch] = canvasSize(c.canvas); build.fit(cw, ch, shell.bottomH); }
      build?.frame();
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      const g2 = c.g2;
      const t = clock.t(now);
      const teams: string[] = st?.teams ?? ["Humans", "Vampires"];
      ui.top(t, speed, me, teams, village);
      if (bm.picked && !human()) drop(); // the hero died: nothing to place
      ui.status(scene.status, scene.heroModel(), me, teams, village, bm.picked ? LABEL[bm.picked] : null);
      const [phase, , day] = clockAt(t, speed);
      if (hintsOn && day >= 2 && phase === "day") { hintsOn = false; try { window.localStorage?.setItem(HINTS_DONE, "1"); } catch { /* private mode */ } }
      if (note && now - noteAt > noteHold) { note = null; noteLook = null; } // a placement note stays 4 s, an info line 8 s
      const infoLook = noteLook && note === noteLook.text ? (noteLook.text.startsWith("Bell:") && now - noteAt > 4000 ? calm(noteLook) : noteLook).look : null;
      if (human() && village) {
        const built: Record<string, number> = {};
        for (const r of rows) if (r.stage >= 3) built[r.kind] = (built[r.kind] ?? 0) + 1;
        const lit = lights.filter((l) => l[3] !== 0).length;
        const text = buildHint(note, bm.picked, hintsOn ? firstHint({ day, phase, v: village, built, litTorches: lit }) : null);
        ui.hint(text, text === note ? infoLook : null);
      } else ui.hint(isPlayer && me && me.side !== HUMANS ? note : null, infoLook); // the vampire's info slot
      const pair = snaps.pair(now);
      if (!pair || !st) { g2.fillStyle = "#14171a"; g2.fillRect(0, 0, w, h); return; }
      const [a, b, k] = pair;
      const units = blendUnits(a.u, b.u, k);
      seen = b.u;
      dimTiles(phase !== "day");
      const mine = units.find((u) => u.uid === me?.u);
      hero = mine ? { x: mine.x, y: mine.y } : null;
      if (mine) scene.follow(mine.x, mine.y);
      else if (!me) scene.follow(MAP.village.x, MAP.village.y);
      const look = lookAt(t, speed, me?.side ?? HUMANS);
      scene.resize(w, h, dpr);
      const s = bm.picked ? site() : null;
      const poor = !!s && !!buildItems(st, village).find((i) => i.key === bm.picked)?.poor;
      scene.village.setGhost(s ? bm.picked : null, s?.f ?? null, bm.f, poor);
      scene.draw(now, dt, units, look, fangViewer(me, factor(speed), sun, HUMANS));
      g2.drawImage(scene.renderer.domElement, 0, 0, w, h);
      if (isPlayer && me && hero) { // step 7 edge plaques: canvas edge only, from this player's own view (K1)
        const live: [number, number, number, number][] = [];
        for (const u of units) if (u.kind === KIND.vampire && !isBody(u.state)) live.push([u.uid, u.kind, u.x, u.y]);
        const wants = plaqueWants(me.side, me.side === HUMANS ? live : [], known, hero.x, hero.y);
        fades.update(placePlaques(wants, (x, y) => scene.screenOf(x, y, w, h), w, h), now / 1000, dt);
        for (const it of fades.items(now / 1000)) drawPlaque(g2, it);
      }
      (window as any).__fangInfo = scene.info(); // B1: renderer.info of the real frame (harness reads it)
      (window as any).__fangShadowProbe = (n?: number) => scene.shadowProbe(n); // B1/SH9: the shadow pass alone
      (window as any).__fangScreen = (x: number, y: number, up = 0) => { // pool bench: map -> page px (the screenshot's)
        const [sx, sy] = scene.screenOf(x, y, w, h, up), b = g2.canvas.getBoundingClientRect();
        return [b.left + (sx * b.width) / w, b.top + (sy * b.height) / h];
      };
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
      c.canvas.removeEventListener("contextmenu", cm);
      c.canvas.removeEventListener("wheel", wheel);
      build?.destroy();
      shell.destroy();
      scene.destroy();
    },
  };
}

