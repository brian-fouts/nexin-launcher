// Een's table client (docs/een-design.md Plan v1 step 5; tech docs/tech/een.md F1-F6; art docs/art/een.md). A
// top-down oak card table in three.js (eenTable.ts: one atlas material, instanced cards), laid out by eenLogic.ts only
// when the view changes, rendered only while a card moves or something changed (F5), with every word in the HUD
// (eenHud.ts). Click a raised card to play it; Space draws, E calls Een!, C catches, 1-4 pick a Wild's colour.
import { audioCtx, loadClips, play } from "../audio";
import { EenHud } from "./eenHud";
import { EenTable, loadEenArt } from "./eenTable";
import {
  EEN_CLIPS, RenderGate, Tweens, clickInput, fxSound, fxText, sceneLayout, viewKey,
  type Card, type EenView, type Pose, type Scene,
} from "./eenLogic";
import { canvasSize, sizeCanvas, type GameClient, type GameCtx } from "./types";

export interface EenPerf { renders: number; skipped: number; layouts: number; calls: number; triangles: number; textures: number; ms: number[] }

export default function een(c: GameCtx): GameClient {
  const ui = new EenHud(c, (i) => c.send(i));
  const tweens = new Tweens(), gate = new RenderGate();
  let view: EenView | null = null, viewAt = 0, plays = -1, last = "", flip = false, clips = false;
  let scene: Scene | null = null, key = "", lw = 0, lh = 0, layouts = 0, dead = false;
  let table: EenTable | null = null;
  const origins = new Map<string, Pose>(); // a played card's discard id -> where it left from
  const perf: EenPerf = { renders: 0, skipped: 0, layouts: 0, calls: 0, triangles: 0, textures: 0, ms: [] };
  (window as any).__eenPerf = perf;

  loadEenArt().then((art) => {
    if (dead) return;
    table = new EenTable(art.atlas, art.cards, art.table);
    ui.setAtlas(art.atlas, `/sprites/een/${art.atlas.image}`);
    lw = lh = 0; key = ""; // size the renderer and write the cards on the next frame
    if (view) relayout(performance.now());
    gate.mark();
  }).catch((e) => { console.error("[een] card art failed to load", e); ui.hud.message("The cards failed to load: reload the page", "warn"); });

  const onDown = (e: PointerEvent) => {
    if (c.role !== "player" || !view || !scene || e.button !== 0) return;
    const r = c.canvas.getBoundingClientRect(); // on a click only, never per frame
    const i = clickInput(scene, view, e.clientX - r.left, e.clientY - r.top);
    if (i) c.send(i);
  };
  c.canvas.addEventListener("pointerdown", onDown);

  /** Where a card that just appeared comes from: the hand it was played from, else the pile (a draw, the deal). */
  function origin(card: Card, prev: Scene | null, now: number): Pose | null {
    const o = origins.get(card.id);
    if (o) return o;
    if (card.layer < 2 || !scene) return null; // pile and discard (without a play) appear in place
    const p = (prev ?? scene).pile;
    return { x: p.x, y: p.y, rot: 0, h: p.h, dim: 1 };
    void now;
  }

  function relayout(now: number) {
    if (!view) return;
    const [w, h] = canvasSize(c.canvas);
    const k = viewKey(view, w, h, plays);
    if (k === key) return; // unchanged view: no layout, no buffer writes (F4)
    key = k;
    layouts++; perf.layouts = layouts;
    const prev = scene;
    scene = sceneLayout(view, c.meId, w, h, plays);
    tweens.set(scene.cards, now, (card) => origin(card, prev, now));
    origins.clear();
    if (table) {
      if (w !== lw || h !== lh) { lw = w; lh = h; table.resize(w, h, Math.min(2, window.devicePixelRatio || 1), scene.handH); }
      table.setCards(scene.cards);
      table.setPlacards(scene.placards);
    }
    gate.mark();
  }

  /** A played card flies from where it was: your hand card, or the middle of that player's fan. */
  function notePlay(f: any, now: number) {
    plays++;
    if (!scene) return;
    const id = `d${plays}`;
    if (f.who === scene.bottom && view?.me) {
      const card = scene.hand.find((h) => h.key === f.card);
      const at = card && tweens.pose(card.id, now);
      if (at) { origins.set(id, { ...at, dim: 1 }); return; }
    }
    const s = scene.seatAt[f.who];
    if (s) origins.set(id, { x: s.x, y: s.y, rot: s.rot, h: s.h, dim: 1 });
  }

  return {
    state(g: EenView, fx: any[], _stat: any, now: number) {
      view = g; viewAt = now;
      if (plays < 0) plays = g.hist?.length ?? 0;
      if (!clips && audioCtx()) { clips = true; void loadClips(EEN_CLIPS); }
      for (const f of fx) {
        if (f?.k === "play") notePlay(f, now);
        const t = fxText(f, g, c.meId);
        if (t) last = t;
        const snd = fxSound(f, c.meId, (flip = !flip));
        if (snd) play(snd[0], { vol: snd[1], exact: true });
      }
      ui.update(g, c.meId, last);
      relayout(now);
    },
    frame(now: number) {
      ui.frame(view, now - viewAt);
      const [w, h] = canvasSize(c.canvas);
      if (view && (w !== lw || h !== lh) && table) relayout(now); // the window changed size
      if (!gate.take(tweens.active(now))) { perf.skipped = gate.skipped; return; } // idle: no render (F5)
      perf.renders = gate.renders;
      const t0 = performance.now();
      sizeCanvas(c.canvas, c.g2);
      if (!table) { c.g2.fillStyle = "#120e0b"; c.g2.fillRect(0, 0, w, h); return; }
      table.place(tweens, now);
      table.render();
      c.g2.drawImage(table.renderer.domElement, 0, 0, w, h);
      const i = table.info();
      perf.calls = i.calls; perf.triangles = i.triangles; perf.textures = i.textures;
      if (perf.ms.length >= 600) perf.ms.length = 0;
      perf.ms.push(performance.now() - t0);
    },
    notice: (text, o) => ui.hud.notice(text, o),
    destroy() {
      dead = true;
      c.canvas.removeEventListener("pointerdown", onDown);
      ui.destroy();
      table?.dispose();
    },
  };
}
