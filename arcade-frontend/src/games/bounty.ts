import { loadClips, play } from "../audio";
import { blendById, color, lerp, Snapshots, type Fit } from "../util";
import { drawFloor, drawPotion, drawSurround, drawWall } from "./bountyArt";
import { bountyView } from "./bountyView";
import { drawFog } from "./chonkFog";
import { slashSegments, StabWedge, stabWouldHit } from "./bountyStab";
import type { ModelLayer } from "./modelLayer";
import { BOUNTY_ROSTER, bountyCast } from "./modelLayerLogic";
import { arenaInput } from "./input";
import { OwnPredictor } from "./bountyPredict";
import { Hud } from "./hud";
import type { ScoreRow } from "./hudLogic";
import { BOUNTY_VERBS, bountyBoard, bountyStatus, bountyTimer, bountyVerb } from "./bountyHud";
import { drawQueue } from "./queuePath";
import { bar, drawFx, label, sizeCanvas, type Fx, type GameCtx, type GameClient } from "./types";

/** Bounty's Stop hotkey: S walks down (WASD), so Stop is X (owner 2026-12-12). */
export const BOUNTY_STOP_KEY = "x";

/** The recorded clip Bounty Hunters loads beyond the shared set (audio.ts FILES): a stab that lands. */
export const BOUNTY_CLIPS = ["ff_claw"] as const;

export default function bounty(c: GameCtx): GameClient {
  const snaps = new Snapshots<any>(100);
  let f: Fit | null = null;
  const fx: Fx[] = [];
  // feedback 30c1ef55 step 4: your own hunter answers your keys at once (bountyPredict.ts); everyone else is interpolated.
  // Click-to-move orders are server-drawn: while one walks you (or one is on its way), the prediction is off.
  const pred = c.role === "player" ? new OwnPredictor() : null;
  let drawnTs: number | undefined; // the game time of the last frame drawn (me.ts, blended like the hunters)
  const wedge = new StabWedge(); // your reach mark
  let goSeq = -1; // the last right-click order sent with no move key held (-1: WASD or Stop since)
  const input = c.role === "player" ? arenaInput(c.canvas, () => f, c.send, { " ": "dash", q: "cloak", e: "decoy" }, "fire", {
    seq: true,
    // a stab says which moment was on your screen, so the server can test it against where you saw everyone
    // (owner f4e2a806: "i can be next to someone and i can't hit them")
    extra: (act) => (act === "fire" && drawnTs !== undefined ? { vt: drawnTs } : undefined),
    onSend: (m, t) => {
      pred!.sent(m, t);
      if (m.gx !== undefined && !m.mx && !m.my) goSeq = m.seq;
      else if (m.mx || m.my || m.act === "stop") goSeq = -1;
    },
  }) : null;
  const meDraw: any = {};
  // the shared HUD (hud.ts): your counters on top, you in the bottom panel, Stop (X: clears your move orders). Owner
  // 2026-12-12: WASD only moves ("s is bound to wasd down"), so Bounty's Stop is X (free: WASD walk, Space dash, Q cloak,
  // E decoy, C camera)
  // feedback 30c1ef55: "none of the chat messages should go over the game. the ping should be in the hud": the kill
  // feed and the lag notices go to the top bar's message line, the ping to the top bar (never over the arena)
  const shell = new Hud(c, { game: "bounty-hunters", onStop: () => input?.act("stop"), stopKey: BOUNTY_STOP_KEY });
  // the verbs live in the bottom panel, not drawn over the map (owner: "nothing on top of the map unless the hud is already full")
  if (c.role === "player") shell.setTiles(BOUNTY_VERBS.map((v) => ({ ...v, onClick: () => input?.act(v.key) })));
  // the hunters are Menagerie monsters (owner: "the assasins game needs to use the monsters, just like every other game")
  let cast: ModelLayer | null = null, destroyed = false, lastT = 0;
  import("./modelLayer").then(({ ModelLayer }) => { if (!destroyed) cast = new ModelLayer(BOUNTY_ROSTER, 3000, 2); }).catch(() => { /* 2D stays */ });
  const PAD = 80;
  let boardOf: unknown = null, boardRows: ScoreRow[] = [];

  return {
    state(g, events, _s, now) {
      snaps.push(g, now);
      void loadClips(BOUNTY_CLIPS); // once the sound is unlocked (loaded clips are skipped)
      const myId = g.me?.id;
      if (pred) {
        const mine = g.me ? g.hunters?.find((hu: any) => hu.id === myId) : undefined;
        if (g.me && mine) g.me.a = mine.a;
        const routing = (!!mine?.q?.length && !pred.keysSince()) || (goSeq >= 0 && goSeq > (g.me?.seq ?? -1));
        pred.view(mine ? g.me : undefined, now, routing);
      }
      for (const e of events) {
        if (e.k === "stab") {
          play("whoosh1|whoosh2|whoosh3", { vol: 0.35, gap: 0.05 });
          for (const [x, y, x2, y2] of slashSegments(e.x, e.y, e.a)) fx.push({ kind: "line", x, y, x2, y2, t0: now, life: 180, color: "rgba(235,240,255,.85)" });
        }
        else if (e.k === "hit") {
          play("ff_claw", { vol: 0.6 }); // the blade rips through cloth (owner 9826b80d: never the old thud)
          // notes go to the HUD message line, never over the arena (play area stays clear, owner 2026-12-13)
          if (e.back && (e.by === myId || e.v === myId)) shell.message(e.by === myId ? "Backstab!" : "Backstabbed!", e.by === myId ? "good" : "warn");
          fx.push({ kind: "burst", x: e.x, y: e.y, t0: now, life: 350, color: "#ff6b6b" });
        } else if (e.k === "kill") {
          play("groan1|groan2", { vol: 0.7 });
          fx.push({ kind: "burst", x: e.x, y: e.y, t0: now, life: 700, color: "#ffd166" });
          const msg = e.bounty ? `💰 ${e.by} claimed the BOUNTY on ${e.v}!` : `${e.by} got ${e.v}`;
          if (e.bounty || e.kid === myId || e.vid === myId || e.streak >= 3) shell.message(msg, e.bounty ? "#ffd166" : undefined);
          if (e.bounty) play("chips1", { vol: 0.8 });
        } else if (e.k === "dash") {
          play("whoosh3", { vol: 0.4 });
          fx.push({ kind: "line", x: e.x, y: e.y, x2: e.x2, y2: e.y2, t0: now, life: 250, color: "rgba(255,255,255,.6)" });
        } else if (e.k === "cloak") { play("beam", { vol: 0.25 }); fx.push({ kind: "ring", x: e.x, y: e.y, r: 40, t0: now, life: 400, color: "#9b8cff" }); }
        else if (e.k === "decoy" || e.k === "poof") { play("bubbles", { vol: 0.35 }); fx.push({ kind: "ring", x: e.x, y: e.y, r: 30, t0: now, life: 400, color: "#ccc" }); }
        else if (e.k === "heal") { play("heal", { vol: 0.4 }); fx.push({ kind: "ring", x: e.x, y: e.y, r: 35, t0: now, life: 500, color: "#3ddc84" }); }
        else if (e.k === "block" && (e.by === myId || e.v === myId)) shell.message(e.v === myId ? "Your shield blocked a stab" : "Stab blocked by a shield", e.v === myId ? "good" : "warn");
      }
    },
    frame(now) {
      shell.fit();
      const [w, h] = sizeCanvas(c.canvas, c.g2);
      const g2 = c.g2;
      const pair = snaps.pair(now);
      g2.fillStyle = "#151821";
      g2.fillRect(0, 0, w, h);
      if (!pair) return;
      const [a, b, t] = pair;
      const g = b;
      const fv = bountyView(w, h, g.w, g.h); // fills the play area: the rest is scenery, never blank bars
      f = fv;
      const dt = lastT ? Math.min(0.1, (now - lastT) / 1000) : 0;
      lastT = now;
      const ts0 = a.me?.ts, ts1 = b.me?.ts;
      drawnTs = typeof ts0 === "number" && typeof ts1 === "number" ? Math.round(lerp(ts0, ts1, t) * 1e4) / 1e4 : undefined;
      g2.save();
      g2.translate(f.ox, f.oy);
      g2.scale(f.s, f.s);
      drawSurround(g2, fv.view, g.w, g.h);
      // a flagstone courtyard, stone walls, potions (owner: "nothing can be untextured. every game must feel polished")
      drawFloor(g2, g.w, g.h);
      const own = pred?.active ? pred.display(now) : null; // your predicted hunter (no allocation)
      const hunters = blendById(a.hunters, b.hunters, t, (e: any) => e.id, (e: any) => e.a, (e: any, v) => (e.a = v));
      const me = g.me;
      if (own) { // draw yourself where the prediction says, facing the mouse (or your stab while it roots you)
        const i = hunters.findIndex((hu: any) => hu.id === me?.id);
        if (i >= 0) {
          Object.assign(meDraw, hunters[i]);
          meDraw.x = own.x; meDraw.y = own.y; meDraw.st = own.root > 0;
          meDraw.a = own.root > 0 || !input ? own.a
            : Math.atan2((input.mouse.y - f.oy) / f.s - own.y, (input.mouse.x - f.ox) / f.s - own.x);
          hunters[i] = meDraw;
        }
      }
      drawWedge(g2, fv, hunters, me, own, dt * 1000); // on the ground: under the walls, the fog and everyone
      for (const [x, y, ww, hh] of g.walls) drawWall(g2, x, y, ww, hh);
      for (const [x, y] of g.orbs) drawPotion(g2, x, y, now);
      if (g.me && g.sight) { // fog of war (owner: "assassins needs fog of war"): shadows behind walls, dark past your sight
        const eye: [number, number] = own ? [own.x, own.y] : [g.me.x, g.me.y];
        g2.save();
        g2.filter = `blur(${Math.max(3, 10 * f.s)}px)`;
        drawFog(g2, eye, g.walls.map(([x, y, w2, h2]: number[]) => [x, y, w2, h2]), "rgba(4,6,12,.62)");
        g2.restore();
        const dark = g2.createRadialGradient(eye[0], eye[1], g.sight * 0.85, eye[0], eye[1], g.sight * 1.05);
        dark.addColorStop(0, "rgba(4,6,12,0)"); dark.addColorStop(1, "rgba(4,6,12,.62)");
        g2.fillStyle = dark; g2.fillRect(fv.view.x, fv.view.y, fv.view.w, fv.view.h);
      }
      const modelled = cast?.has("ninja") ? hunters.filter((hu: any) => !hu.cl || hu.id === me?.id) : [];
      for (const hu of hunters) {
        const mine = hu.id === me?.id;
        if (modelled.includes(hu)) { // a ninja assassin model stands here: a ring in the hunter's colour at its feet
          g2.strokeStyle = color(hu.c); g2.lineWidth = 3; g2.globalAlpha = hu.cl ? 0.45 : 1;
          g2.beginPath(); g2.ellipse(hu.x, hu.y + 4, 20, 13, 0, 0, Math.PI * 2); g2.stroke(); g2.globalAlpha = 1;
          if (hu.sh) { g2.strokeStyle = "#8fd3f4"; g2.lineWidth = 2; g2.beginPath(); g2.arc(hu.x, hu.y, 24, 0, Math.PI * 2); g2.stroke(); }
          continue;
        }
        g2.save();
        g2.globalAlpha = hu.cl ? (mine ? 0.45 : 0.25) : 1;
        g2.translate(hu.x, hu.y);
        g2.fillStyle = "rgba(0,0,0,.35)";
        g2.beginPath(); g2.ellipse(4, 6, 17, 12, 0, 0, Math.PI * 2); g2.fill();
        // cloak (body) + hood facing
        g2.rotate(hu.a);
        g2.fillStyle = color(hu.c);
        g2.beginPath(); g2.arc(0, 0, 16, 0, Math.PI * 2); g2.fill();
        g2.fillStyle = "#1b1d26";
        g2.beginPath(); g2.arc(4, 0, 9, -1.2, 1.2); g2.fill();
        g2.fillStyle = "#d8dde8"; // dagger hand
        g2.fillRect(12, 6, 12, 3);
        g2.restore();
        if (hu.sh) { g2.strokeStyle = "#8fd3f4"; g2.lineWidth = 2; g2.beginPath(); g2.arc(hu.x, hu.y, 22, 0, Math.PI * 2); g2.stroke(); }
        if (mine) { g2.strokeStyle = "#fff"; g2.lineWidth = 2; g2.beginPath(); g2.arc(hu.x, hu.y, 20, 0, Math.PI * 2); g2.stroke(); }
        if (!hu.cl || mine) {
          bar(g2, hu.x, hu.y - 30, 34, 4, hu.hp / 100, hu.hp > 40 ? "#3ddc84" : "#ff5a5a");
          label(g2, hu.n, hu.x, hu.y - 36, 12, mine ? "#fff" : "#dde");
          if (hu.b) label(g2, "👑 BOUNTY", hu.x, hu.y - 50, 12, "#ffd166");
        }
      }
      if (cast?.ready) {
        const rect: [number, number, number, number] = [-PAD, -PAD, g.w + PAD, g.h + PAD];
        const img = cast.render(bountyCast(modelled), rect, (g.w + 2 * PAD) * f.s, (g.h + 2 * PAD) * f.s, dt);
        if (img) g2.drawImage(img, -PAD, -PAD, g.w + 2 * PAD, g.h + 2 * PAD);
      }
      for (const hu of modelled) { // names, health and the crown over the models
        const mine = hu.id === me?.id;
        if (!hu.cl || mine) {
          bar(g2, hu.x, hu.y - 52, 34, 4, hu.hp / 100, hu.hp > 50 ? "#3ddc84" : "#ff5a5a");
          label(g2, hu.n, hu.x, hu.y - 58, 12, mine ? "#fff" : "#dde");
          if (hu.b) label(g2, "👑 BOUNTY", hu.x, hu.y - 72, 12, "#ffd166");
        }
      }
      const mineNow: any = hunters.find((hu: any) => hu.id === me?.id);
      if (mineNow?.q?.length) drawQueue(g2, mineNow.x, mineNow.y, mineNow.q, now);
      drawFx(g2, fx, now, f.s);
      g2.restore();
      hud(g);
    },
    notice: shell.notice, // arcade notices (lag, errors) go to the HUD message line
    destroy() { destroyed = true; input?.destroy(); cast?.dispose(); shell.destroy(); },
  };

  /** Your reach mark, for your own living hunter only: it follows the mouse (or your stab while it roots you). */
  function drawWedge(g2: CanvasRenderingContext2D, fv: Fit, hunters: any[], me: any, own: { root: number; fcd: number } | null, dtMs: number) {
    const mine = me && input ? hunters.find((hu: any) => hu.id === me.id) : undefined;
    if (!mine || !input || me.alive === false) { wedge.hide(); return; }
    const rooted = own ? own.root > 0 : !!mine.st;
    const cooling = (own ? own.fcd : me.fcd ?? me.cd?.fire ?? 0) > 0;
    const a = rooted ? mine.a : Math.atan2((input.mouse.y - fv.oy) / fv.s - mine.y, (input.mouse.x - fv.ox) / fv.s - mine.x);
    wedge.draw(g2, mine.x, mine.y, a, rooted || cooling ? "rest" : stabWouldHit(mine, a, hunters) ? "hit" : "ready", dtMs);
  }

  /** Everything around the map goes in the shared HUD; nothing is drawn over the play area. */
  function hud(g: any) {
    const me = g.me;
    const row = g.board.find((r: any) => r.id === me?.id);
    shell.resources([
      ...(row ? [{ key: "score", icon: "🏆", value: `${row.s}/${g.limit}`, title: "your score / to win" }, { key: "kills", icon: "🗡", value: `${row.k}/${row.d}`, title: "kills / deaths" },
        { key: "streak", icon: "🔥", value: row.st, title: "kill streak (3+ carries the bounty)" }] : []),
      bountyTimer(g),
    ]);
    shell.goal(String(g.limit), "First to");
    if (g.board !== boardOf) { boardOf = g.board; boardRows = bountyBoard(g.board, me?.id); } // once a snapshot
    shell.board(boardRows);
    shell.select(bountyStatus(me, row, me ? `right-click: walk · shift queues · ${BOUNTY_STOP_KEY.toUpperCase()} stops` : undefined));
    if (!me) return;
    for (const v of BOUNTY_VERBS) shell.bar.update(v.key, bountyVerb(v.key, me));
  }
}
