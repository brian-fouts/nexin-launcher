// Flintlock Flags (docs/arcade/flintlock-flags.md): team capture-the-flag with black-powder guns on arenas with real
// heights. WASD move, the mouse aims at the ground under it (heights count), hold the left button to fire, Space rolls
// (and drops you down a ledge), 1-5 use gadgets; at your base 6-0 buy them and Z X C V swap guns.
// Server-authoritative: this only sends intent and draws what the server lets you see.
import "./flintlock.css";
import { play } from "../audio";
import { Snapshots, blendById, lerp, moveVector } from "../util";
import { Hud } from "./hud";
import { Shop } from "./shop";
import { SHOPS, ShopAvailability, shopCue } from "./shopLogic";
import type { Tile } from "./commandBar";
import {
  GADGET_ICON, MoveLatch, flintShopItems, gunVerb, rollVerb, GADGET_KEYS, GUN_ICON, POWER_LOOK, TEAM, TEAM_NAMES, flagLine, fmtClock, gunState, keyAction,
  killLine, type FeedLine, type Static,
} from "./flintlockLogic";
import { FlintScene, type PlayerDraw } from "./flintlockScene";
import { arenaStatusLine, flintPixelRatio } from "./flintlockArena";
import { sizeCanvas, type GameClient, type GameCtx } from "./types";

const CUE = shopCue(SHOPS["flintlock-flags"]); // "B: shop"
const GUN_SOUND: Record<string, [string, number]> = {
  musket: ["boom2", 0.3], blunderbuss: ["boom3", 0.35], volley: ["thud2", 0.22], mortar: ["lowboom1", 0.4],
};

export default function flintlock(c: GameCtx): GameClient {
  const snaps = new Snapshots<any>(110);
  const latch = new MoveLatch();
  const scene = new FlintScene();
  const shell = new Hud(c, { game: "flintlock-flags" });
  const feed: FeedLine[] = [];
  const feedEl = document.createElement("div");
  feedEl.className = "ff-feed";
  const banner = document.createElement("div");
  banner.className = "ff-banner";
  c.hud.append(feedEl, banner);
  let st: Static | null = null;
  let order = { gadgets: [] as string[], guns: [] as string[] };
  let tileKey = "";
  let last = performance.now();
  let lastG: any = null;
  let statusShown = false; // the HUD status line shows the arena loading / error (C3)
  const keys = new Set<string>();
  const mouse = { x: 0, y: 0, down: false, right: false };
  let walkTo: { x: number; y: number; t0: number } | null = null; // right-click walk target, drawn as a marker
  const aim = { x: 0, y: 0 };
  const floats: { x: number; y: number; text: string; color: string; t0: number }[] = [];
  const isPlayer = c.role === "player";
  const shop = isPlayer ? new Shop(c.hud, SHOPS["flintlock-flags"], "flintlock-flags",
    (k) => send(st?.guns[k] ? { act: "gun", gun: k } : { act: "buy", item: k })) : null;
  // owner 2026-12-11: the shop never pops up by itself. B, the HUD's Shop tile or a click on the "B: shop" sign over
  // your base opens it while you're in your base (the tile lights and the sign shows then); it closes when you leave.
  // (A click on the base circle itself would eat shots fired at intruders on your flag, so the sign is the click target.)
  const avail = new ShopAvailability();
  const cue = { x: 0, y: 0, w: 0, h: 0, on: false }; // the sign's screen rect, for the click
  const toggleShop = () => { // key and click handlers only (the per-frame path can only close it: shopLogic C5)
    if (!shop) return;
    if (shop.isOpen) shop.close();
    else if (lastG?.me?.base && lastG.me.alive) shop.open();
    else c.toast("The shop is at your base (the glowing circle)", "#ffd43b");
  };

  const say = (html: string) => {
    feed.push({ html, t0: performance.now() });
    while (feed.length > 6) feed.shift();
    paintFeed();
  };
  const paintFeed = () => { feedEl.innerHTML = feed.map((l) => `<div>${l.html}</div>`).join(""); };
  const gunName = (g: string) => st?.guns[g]?.name ?? (g === "gadgets" ? "blast" : g);
  const send = (extra: Record<string, unknown> = {}) => {
    if (!isPlayer) return;
    const [mx, my] = moveVector(keys);
    c.send({ mx, my, ax: Math.round(aim.x), ay: Math.round(aim.y), fire: mouse.down ? 1 : 0, ...extra });
  };
  const act = (a: ReturnType<typeof keyAction>) => { if (a) send(a.act === "gun" ? { act: "gun", gun: a.gun } : { act: a.act, item: a.item }); };

  const kd = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === "INPUT" || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === " " || k.startsWith("arrow")) e.preventDefault();
    if (!e.repeat) {
      if (k === SHOPS["flintlock-flags"].key && shop) { toggleShop(); return; }
      if (k === "escape" && shop?.isOpen) { shop.close(); return; }
      if (k === " ") send({ act: "roll" });
      else act(keyAction(k, order));
    }
    keys.add(k);
    if ("wasd".includes(k) && k.length === 1) walkTo = null;
  };
  const ku = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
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
    send({ go: [Math.round(hit.x), Math.round(hit.y)] });
  };
  const pd = (e: PointerEvent) => {
    pm(e);
    if (e.button === 0 && cue.on && mouse.x >= cue.x && mouse.x <= cue.x + cue.w && mouse.y >= cue.y && mouse.y <= cue.y + cue.h) { toggleShop(); return; }
    if (e.button === 0) { mouse.down = true; send(); }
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
  const timer = setInterval(() => { if (mouse.right) walk(); else send(); }, 50);

  /** Bottom bar tiles: the verbs only: Fire, Roll and your gadgets (1-5). */
  const tiles = () => {
    if (!st) return;
    const key = `${lastG?.me?.gun}`; // the Fire tile shows the gun in hand
    if (key === tileKey) return;
    tileKey = key;
    const myGun = lastG?.me?.gun ?? "musket";
    const list: Tile[] = [
      { key: "fire", hot: "LMB", label: st.guns[myGun]?.name ?? "Fire", icon: GUN_ICON[myGun] ?? "🔫",
        desc: `${st.guns[myGun]?.desc ?? ""} Hold the left mouse button to fire at the cursor; right click walks there.`,
        onClick: () => { send({ fire: 1 }); setTimeout(() => send(), 60); } },
      { key: "roll", hot: "Space", label: "Roll", icon: "🌀",
        desc: `Dive out of trouble (and down a ledge). Recharges in ${st.roll_cd ?? 3} s.`,
        onClick: () => send({ act: "roll" }) },
    ];
    list.push(...order.gadgets.map((g, i) => ({
      key: `use-${g}`, hot: GADGET_KEYS[i], label: st!.gadgets[g].name, icon: GADGET_ICON[g] ?? "•", desc: st!.gadgets[g].desc,
      onClick: () => send({ act: "use", item: g }),
    })));
    // buying and the armory are the shop popover's (owner: never in the bar where you use things); the Shop tile only
    // opens it, lit while you're in your base
    if (shop) list.push({ key: "shop", hot: SHOPS["flintlock-flags"].key.toUpperCase(), label: "Shop", icon: "🛒",
      desc: "gadgets and the armory: lit while you're in your base; right-click an item to buy", onClick: toggleShop });
    shell.setTiles(list);
    avail.repaint(); // new tiles: light the Shop tile again on the next update
  };

  return {
    state(g, events, s, now) {
      if (s) {
        st = s as Static;
        order = { gadgets: Object.keys(st.gadgets), guns: Object.keys(st.guns) };
        scene.arena(st);
        tileKey = "";
        say(`<b>${st.arena}</b>: ${st.blurb}`);
      }
      snaps.push(g, now);
      lastG = g;
      const me = g.me;
      const myId = me?.id;
      for (const e of events) {
        if (e.k === "shot") {
          const [snd, vol] = GUN_SOUND[e.gun] ?? ["thud1", 0.2];
          play(snd, { vol: e.pid === myId ? vol : vol * 0.6, gap: 0.04 });
          scene.flash(e.x, e.y, now, e.gun === "blunderbuss" ? 40 : 26);
        } else if (e.k === "boom") { play("boom1|lowboom2", { vol: 0.55, gap: 0.05 }); scene.boom(e.x, e.y, e.r, now); }
        else if (e.k === "hit") { play("thud1", { vol: 0.35, gap: 0.05 }); scene.flash(e.x, e.y, now, 18, "#ff5a4a"); }
        else if (e.k === "puff") scene.flash(e.x, e.y, now, 12, "#b9b2a6");
        else if (e.k === "tar") { play("slime1", { vol: 0.5 }); scene.splat(e.x, e.y, e.r, "rgba(60,38,20,0.85)"); }
        else if (e.k === "kill") {
          scene.died(e.vid);
          play("groan1|groan2", { vol: 0.5 });
          say(killLine(e, gunName));
          if (e.kid === myId) floats.push({ x: e.x, y: e.y, text: `+${e.pay}`, color: "#ffd34a", t0: now });
          if (e.vid === myId) c.toast(e.by ? `${e.by} got you${e.b ? `: your streak of ${e.b} paid them ${e.pay}` : ""}` : "Blown up", "#ff8787");
        } else if (e.k === "flag") {
          say(flagLine(e));
          if (e.e === "taken") play("gong", { vol: 0.5 });
          else if (e.e === "captured") { play("e_cheer", { vol: 0.6 }); c.toast(`${TEAM_NAMES[e.by]} captured!`, TEAM[e.by]); }
          else if (e.e === "returned") play("level", { vol: 0.4 });
        } else if (e.k === "power") { play("zap1", { vol: 0.4 }); if (e.pid === myId) c.toast(POWER_LOOK[e.kind]?.label ?? e.kind, POWER_LOOK[e.kind]?.color); }
        else if (e.k === "buy" && e.pid === myId) play("chips1|chips2", { vol: 0.5 });
        else if (e.k === "swap" && e.pid === myId) play("ratchet", { vol: 0.5 });
        else if (e.k === "roll") play("whoosh1|whoosh2", { vol: 0.3, gap: 0.1 });
        else if (e.k === "splinter") play("wrench", { vol: 0.4 });
        else if (e.k === "block") play("anvil", { vol: 0.15, gap: 0.15 });
        else if (e.k === "sudden") { say("<b>Sudden death</b>: the next capture wins"); c.toast("Sudden death! Next capture wins", "#ffd34a"); }
      }
      // the HUD: coins first, then the score, clock and your record
      const red = `${g.score[0]}`, green = `${g.score[1]}`;
      shell.resources([
        ...(me ? [{ key: "coins", icon: "🪙", value: me.coins, title: "Coins: +1 every 2.5 s; a kill pays (their streak + 1) x 5" }] : []),
        { key: "score", icon: "🚩", value: `${red} : ${green}`, title: `${TEAM_NAMES[0]} : ${TEAM_NAMES[1]} captures (3 ahead wins)` },
        { key: "time", icon: "⏱", value: g.sd ? "sudden death" : fmtClock(g.t), title: "Time left" },
        ...(me ? [{ key: "kd", icon: "⚔️", value: `${me.k}/${me.d}`, title: "Kills / deaths" }, { key: "streak", icon: "🔥", value: me.st, title: "Streak: your bounty" }] : []),
      ]);
      shell.scoreboard((g.board as any[]).slice().sort((a, b) => a.tm - b.tm || b.k - a.k).map((p) => ({
        name: p.n, color: TEAM[p.tm], score: `${p.k}/${p.d}${p.c ? ` 🚩${p.c}` : ""}${p.st >= 2 ? ` [${p.st}]` : ""}`, me: p.id === myId })));
      if (me && st) {
        tiles();
        if (shop) {
          const ok = !!me.base && me.alive;
          if (avail.update(ok, shop.isOpen) === "close") shop.close();
          if (avail.changed) shell.bar.update("shop", { ready: ok }); // class toggled on change only (C2)
          shop.update(flintShopItems(st, me), me.coins, !me.base || !me.alive);
        }
        const gv = gunVerb(me, st.swap_lock), rv = rollVerb(me, st.roll_cd ?? 3);
        shell.bar.update("fire", { cost: gv.left, ready: gv.ready, cool: gv.cool, on: mouse.down && gv.ready });
        shell.bar.update("roll", { cost: rv.left, ready: rv.ready, cool: rv.cool });
        for (const gd of order.gadgets) {
          const have = me.alive && me.inv[gd] > 0;
          shell.bar.update(`use-${gd}`, { cost: `x${me.inv[gd] ?? 0}`, disabled: !have, ready: have });
        }
        const buffs = Object.entries(me.bf ?? {}).map(([k, v]) => `${k} ${v}s`).join(", ");
        if (!statusShown) shell.select({
          title: me.alive ? `You: ${gunName(me.gun)}` : `Back in ${me.rs.toFixed(0)} s`,
          rows: [
            ["Health", `${me.hp}${me.wd ? ` + ${me.wd} ward` : ""}${me.heal ? " (healing)" : ""}`],
            ["Gun", gunState(me, gunName(me.gun))],
            ["Roll", me.roll > 0 ? `${me.roll} s` : "ready (Space)"],
            ...(buffs ? [["Power", buffs] as [string, string]] : []),
            ...(me.fl !== null && me.fl !== undefined ? [["Flag", "you carry it: run home!"] as [string, string]] : []),
          ],
          hint: me.base ? "At your base: the shop (B) sells gadgets and swaps guns" : "Your base (the glowing circle) has the armory and the shop (B)",
        });
        shell.afford(me.coins, order.gadgets.map((gd) => ({ label: st!.gadgets[gd].name, cost: st!.gadgets[gd].cost, how: "go back to your base and press B" })));
        banner.textContent = !me.alive ? `Respawning in ${Math.ceil(me.rs)}` : me.fl !== null && me.fl !== undefined ? "You have the flag: bring it home!" : "";
        banner.classList.toggle("show", !!banner.textContent);
      }
    },

    frame(now) {
      shell.fit();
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
      const ps = blendById(a.p, b.p, t, (p: any) => p.id, (p: any) => p.a, (p: any, v: number) => { p.a = v; });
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
        const step = q && nb ? Math.hypot(nb.x - q.x, nb.y - q.y) : 0;
        return { id: p.id, tm: p.tm, x: p.x, y: p.y, a: p.a, moving: latch.moving(p.id, step, now),
          rolling: p.rl, firing: p.f, carry: p.fl, shield: p.sh, buffs: p.bf };
      });
      shop?.fit(c.canvas.clientWidth, c.canvas.clientHeight, shell.bottomH);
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
      for (const p of ps as any[]) {
        const s = scene.toScreen(p.x, p.y, 92, w, h);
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
      const myBase = me && avail.available && shop && !shop.isOpen ? st.bases[me.tm] : null;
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
      // old feed lines fade
      if (feed.length && now - feed[0].t0 > 9000) { feed.shift(); paintFeed(); }
    },

    busy: () => scene.arenaStatus === "loading", // toasts wait while the arena art loads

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
