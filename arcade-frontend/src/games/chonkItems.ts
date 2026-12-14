// Chonk Sticks' totem and mines drawn (inventory plan step 7, docs/art/chonk-sticks.md "Inventory plan step 7" A, B):
// baked from 3D builds (tools/items-bake) into sprites for a bank and the river. The totem is driven in from above with a
// small shudder; at its end it topples over and fades; killed by a hook, mine or Arm landing it snaps at the base and
// falls the way it was hit. A mine is dropped and settles into the ground; when it goes off: one fireball-and-dirt
// burst and a short dark smoke puff (on water a white water column), the pot gone. On a hook the pot hangs from the
// hook point by a rim spike and swings behind it, a few dirt crumbs falling once; a disarmed pot drops at the thrower's
// feet. Nothing else: no timer, heal radius, armed tell, outline, ring, glow, flash, scorch, number or team colour.
// Numbers in chonkItemsLogic.ts.
import { intoWater } from "./chonkWadeLogic";
import {
  BOOM_FRAME, BOOM_FRAMES, CRUMBS, DIRS, DROP_LIE, FADE, LOOSE_FRAME, PLANT_FRAMES, POT_FRAME, SETTLE_FRAMES, SMOKE_FRAMES, SNAP_FRAMES,
  SPLASH_FRAMES, TOPPLE_FRAMES, TOTEM_FRAME, boomAt, boomSprite, carriedBy, crumbAt, dirOf, fallAt, newSwing, plantAt, potLooseSprite,
  potSettleSprite, potSprite, settleAt, shudderAt, smokeSprite, splashAt, splashSprite, swingStep, totemAge, totemPlantSprite,
  totemSnapSprite, totemSprite, totemToppleSprite, type Dir, type Swing,
} from "./chonkItemsLogic";

type Totem = { tm: number; x: number; y: number; water: boolean; t0: number; seen: boolean; gone: number; snap: boolean; dir: Dir; shook: number; left: number; missing: number };
type Pot = { tm: number; x: number; y: number; water: boolean; t0: number; seen: boolean };
type Carried = Swing & { o: string; snag: number; seen: boolean };
type Blast = { x: number; y: number; water: boolean; t0: number };
type Drop = { x: number; y: number; water: boolean; t0: number };
type Hook = { x: number; y: number; o: any };

/** A row last seen with at most this many tenths left ran out of time; any other vanishing waits KILL_WAIT s for totem_down. */
const TIMEOUT_TENTHS = 2, KILL_WAIT = 0.4;
const imgs = new Map<string, HTMLImageElement>();
function sprite(name: string): HTMLImageElement | null {
  let im = imgs.get(name);
  if (!im) {
    if (typeof Image === "undefined") return null;
    im = new Image(); im.src = `/sprites/chonk-sticks/${name}`; imgs.set(name, im);
  }
  return im.complete && im.naturalWidth > 0 ? im : null;
}
/** Every frame up front (no blank frame the first time one is needed). */
export function preloadItems() {
  for (const w of [false, true]) {
    sprite(totemSprite(w)); sprite(potSprite(w));
    for (let k = 1; k <= PLANT_FRAMES; k++) sprite(totemPlantSprite(k, w));
    for (let k = 1; k <= SETTLE_FRAMES; k++) sprite(potSettleSprite(k, w));
  }
  for (let k = 1; k <= TOPPLE_FRAMES; k++) sprite(totemToppleSprite(k));
  for (const d of DIRS) for (let k = 1; k <= SNAP_FRAMES; k++) sprite(totemSnapSprite(d, k));
  sprite(potLooseSprite);
  for (let k = 1; k <= BOOM_FRAMES; k++) sprite(boomSprite(k));
  for (let k = 1; k <= SMOKE_FRAMES; k++) sprite(smokeSprite(k));
  for (let k = 1; k <= SPLASH_FRAMES; k++) sprite(splashSprite(k));
}

function put(g2: CanvasRenderingContext2D, name: string, x: number, y: number, box: { x0: number; y0: number; w: number; h: number }, al = 1) {
  const im = sprite(name);
  if (!im || al <= 0.01) return;
  if (al < 1) { const a0 = g2.globalAlpha; g2.globalAlpha = a0 * al; g2.drawImage(im, x + box.x0, y + box.y0, box.w, box.h); g2.globalAlpha = a0; }
  else g2.drawImage(im, x + box.x0, y + box.y0, box.w, box.h);
}

/** The totems, mines, hooked pots and blasts the client is showing (rows carry no id: matched by team and spot). */
export class ItemFx {
  private totems: Totem[] = [];
  private pots: Pot[] = [];
  private carried = new Map<string, Carried>();
  private blasts: Blast[] = [];
  private drops: Drop[] = [];
  private hooks: { x: number; y: number; ox: number; oy: number }[] = [];
  private lastNow = 0;
  /** Last frame's cost (ms), for the CTO budget. */
  static lastMs = 0;

  constructor() { preloadItems(); }

  /** The standing totems' spots (for previews and tests). */
  standing(): [number, number][] { return this.totems.filter((t) => t.gone < 0).map((t) => [t.x, t.y]); }

  /** A totem was killed (`totem_down`): it snaps and falls away from what hit it (a blast near it, else the hook whose
   *  owner threw at it, else away from the camera). */
  down(x: number, y: number, now: number) {
    const t = this.totems.find((e) => (e.gone < 0 || e.gone >= now - 1) && !e.snap && Math.abs(e.x - x) < 1.5 && Math.abs(e.y - y) < 1.5);
    if (!t) return;
    let from: [number, number] | null = null;
    for (const b of this.blasts) if (Math.abs(b.t0 - now) < 250 && Math.hypot(b.x - x, b.y - y) < 110) from = [b.x, b.y];
    if (!from) {
      let best = 1e9;
      for (const h of this.hooks) { const d = Math.hypot(h.x - x, h.y - y); if (d < best && d < 120) { best = d; from = [h.ox, h.oy]; } }
    }
    t.dir = from ? dirOf(x - from[0], y - from[1]) : "n";
    t.gone = now; t.snap = true; t.missing = -1;
  }
  /** A mine went off at (x, y) (`mine`): a burst on land, a water column in the river. */
  blast(x: number, y: number, now: number, river: [number, number]) {
    this.blasts.push({ x, y, water: intoWater(x, y, river) > 0, t0: now });
    for (let i = this.pots.length - 1; i >= 0; i--) if (Math.hypot(this.pots[i].x - x, this.pots[i].y - y) < 4) this.pots.splice(i, 1);
  }
  /** An enemy's pot was disarmed at its thrower's feet (`disarm`): it drops there, lies a moment and fades. */
  disarm(x: number, y: number, now: number, river: [number, number]) {
    this.drops.push({ x, y: y + 6, water: intoWater(x, y, river) > 0, t0: now });
  }
  /** Any hit on a standing totem (an Arm landing next to it, a hook glancing it): a small shudder. */
  struck(x: number, y: number, now: number) {
    for (const t of this.totems) if (t.gone < 0 && Math.hypot(t.x - x, t.y - y) < 30) t.shook = now;
  }

  /** Per frame, under the chains and orcs: follow the server's rows (fx_on), then draw the totems, the planted pots and
   *  the dropped ones, far ones first. `hooks`: the state's hook rows (where a hooked pot rides), `pos`: chonks drawn. */
  draw(g2: CanvasRenderingContext2D, rows: readonly any[] | null | undefined, now: number, river: [number, number],
    hooks: readonly Hook[] | null | undefined, pos?: Map<string, { x: number; y: number }>) {
    const t0 = performance.now();
    this.hooks.length = 0;
    if (hooks && pos) for (const h of hooks) { const o = pos.get(h.o); if (o) this.hooks.push({ x: h.x, y: h.y, ox: o.x, oy: o.y }); }
    for (const t of this.totems) t.seen = false;
    for (const p of this.pots) p.seen = false;
    for (const c of this.carried.values()) c.seen = false;
    if (rows) for (const r of rows) {
      if (r[0] === "totem") {
        // a killed one whose row is still in a lagging snapshot stays the falling one (never a second post)
        if (this.totems.some((e) => e.snap && e.gone >= 0 && e.tm === r[1] && e.x === r[2] && e.y === r[3])) continue;
        let t = this.totems.find((e) => e.gone < 0 && e.tm === r[1] && e.x === r[2] && e.y === r[3]);
        if (!t) this.totems.push(t = { tm: r[1], x: r[2], y: r[3], water: intoWater(r[2], r[3], river) > 0, t0: now - 1000 * totemAge(r[5]),
          seen: true, gone: -1, snap: false, dir: "e", shook: -1e9, left: r[5], missing: -1 });
        t.seen = true; t.left = r[5]; t.missing = -1;
      } else if (r[0] === "mine") {
        const hi = hooks ? carriedBy(r[2], r[3], hooks) : -1;
        if (hi >= 0) { // riding a hook home
          const h = hooks![hi], key = String(h.o);
          let c = this.carried.get(key);
          if (!c) { c = { ...newSwing(), o: key, snag: now, seen: true }; this.carried.set(key, c); }
          c.seen = true;
          continue;
        }
        let p = this.pots.find((e) => e.tm === r[1] && Math.abs(e.x - r[2]) < 0.6 && Math.abs(e.y - r[3]) < 0.6);
        // a new pot that's still arming was just dropped (or replanted at its owner's feet): it settles in; one that is
        // armed was there all along and only came into sight: it shows as it lies
        if (!p) this.pots.push(p = { tm: r[1], x: r[2], y: r[3], water: intoWater(r[2], r[3], river) > 0, t0: r[4] ? -1e9 : now, seen: true });
        p.seen = true;
      }
    }
    for (let i = this.totems.length - 1; i >= 0; i--) {
      const t = this.totems[i];
      // gone from the rows: its 20 s up -> it topples now; else it was killed: wait a moment for the server's totem_down
      // (it snaps and falls the way it was hit), toppling if none comes (replaced, or out of sight)
      if (t.gone < 0 && !t.seen) {
        if (t.missing < 0) t.missing = now;
        if (t.left <= TIMEOUT_TENTHS || now - t.missing > KILL_WAIT * 1000) { t.gone = t.left <= TIMEOUT_TENTHS ? t.missing : now; t.snap = false; t.dir = "e"; }
      }
      if (t.gone >= 0 && fallAt((now - t.gone) / 1000, t.snap).done) this.totems.splice(i, 1);
    }
    for (let i = this.pots.length - 1; i >= 0; i--) if (!this.pots[i].seen) this.pots.splice(i, 1);
    for (const [k, c] of this.carried) if (!c.seen) this.carried.delete(k);
    for (let i = this.drops.length - 1; i >= 0; i--) if ((now - this.drops[i].t0) / 1000 > DROP_LIE + FADE) this.drops.splice(i, 1);

    const list: { y: number; f: () => void }[] = [];
    for (const t of this.totems) list.push({ y: t.y, f: () => this.drawTotem(g2, t, now) });
    for (const p of this.pots) list.push({ y: p.y, f: () => {
      const k = settleAt((now - p.t0) / 1000);
      put(g2, k ? potSettleSprite(k, p.water) : potSprite(p.water), p.x, p.y, POT_FRAME);
    } });
    for (const d of this.drops) list.push({ y: d.y, f: () => {
      const el = (now - d.t0) / 1000;
      put(g2, potSettleSprite(1, d.water), d.x, d.y, POT_FRAME, 1 - Math.max(0, Math.min(1, (el - DROP_LIE) / FADE)));
    } });
    list.sort((a, b) => a.y - b.y);
    for (const e of list) e.f();
    ItemFx.lastMs = performance.now() - t0;
  }

  private drawTotem(g2: CanvasRenderingContext2D, t: Totem, now: number) {
    if (t.gone >= 0) {
      const f = fallAt((now - t.gone) / 1000, t.snap);
      const name = f.frame === 0 ? totemSprite(t.water) : t.snap ? totemSnapSprite(t.dir, f.frame) : totemToppleSprite(f.frame);
      put(g2, name, t.x, t.y, TOTEM_FRAME, f.alpha);
      return;
    }
    if (t.missing >= 0 && !t.seen) { put(g2, totemSprite(t.water), t.x, t.y, TOTEM_FRAME); return; } // awaiting the server's word
    const p = plantAt((now - t.t0) / 1000);
    put(g2, p.frame ? totemPlantSprite(p.frame, t.water) : totemSprite(t.water), t.x + p.dx + shudderAt((now - t.shook) / 1000), t.y, TOTEM_FRAME, p.alpha);
  }

  /** Per frame, right after the meat hooks: each hooked pot hanging from its hook's point and swinging behind it, and
   *  its crumbs. `hooks`: the smoothed hooks being drawn (by owner). */
  drawCarried(g2: CanvasRenderingContext2D, hooks: readonly Hook[], now: number) {
    const dt = Math.min(0.1, Math.max(0, (now - this.lastNow) / 1000));
    this.lastNow = now;
    if (!this.carried.size) return;
    const im = sprite(potLooseSprite);
    for (const c of this.carried.values()) {
      const h = hooks.find((e) => String(e.o) === c.o);
      if (!h) continue;
      swingStep(c, h.x, dt);
      if (im) {
        g2.save(); g2.translate(h.x, h.y + 2); g2.rotate(-c.a);
        g2.drawImage(im, LOOSE_FRAME.x0, LOOSE_FRAME.y0, LOOSE_FRAME.w, LOOSE_FRAME.h);
        g2.restore();
      }
      const el = (now - c.snag) / 1000;
      g2.fillStyle = "#3b2c1f";
      for (let i = 0; i < CRUMBS; i++) {
        const o = crumbAt(i, el - i * 0.02);
        if (o) { const s = 1 + (i % 3) * 0.5; g2.fillRect(h.x + o[0] - s / 2, h.y + 14 + o[1] - s / 2, s, s); }
      }
    }
  }

  /** Per frame, over the hooks: the bursts and smoke, the water columns. */
  drawBlasts(g2: CanvasRenderingContext2D, now: number) {
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const b = this.blasts[i], t = (now - b.t0) / 1000;
      if (b.water) {
        const s = splashAt(t);
        if (s.done) { this.blasts.splice(i, 1); continue; }
        if (s.frame) put(g2, splashSprite(s.frame), b.x, b.y, BOOM_FRAME, s.alpha);
      } else {
        const s = boomAt(t);
        if (s.done) { this.blasts.splice(i, 1); continue; }
        if (s.smoke) put(g2, smokeSprite(s.smoke), b.x, b.y, BOOM_FRAME, s.smokeAlpha);
        if (s.boom) put(g2, boomSprite(s.boom), b.x, b.y, BOOM_FRAME);
      }
    }
  }
}
