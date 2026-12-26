// Of Fire and Fang's sounds (art brief docs/art/of-fire-and-fang.md step 11 task 3; CTO A1/A2, K1/K2): the game's own
// recorded ff_* set, loaded only by a Fang match (never the global FILES every game fetches at unlock).
// - Localized (K1): a sound plays only for an event this client was sent (fx) or a change in a unit row it was sent
//   (the server sends only what this player sees), and only when the spot is on the canvas. A hidden unit is never in
//   the rows, so it never makes a sound. Nothing plays in the first 2 s after load but the ambience.
// - Level: the brief's heard dB per event (own / others'), -6 dB per doubling of the distance from your own hero or
//   vampire past 8 m, silent past 45 m; pan by screen x up to +-0.6. vol = 10^((heard + 20) / 20) (arcade-sounds.md).
// - Loops (burn, nest fire, torches, night ambience): made once, only their gain and pan move a frame. By day a loon
//   calls now and then (one-shot, LOON_GAP), the day's only ambience.
// - Rate limits per event (and per unit where the brief says so), on top of audio.ts A2 (60 ms per clip, 8 voices).
// - A1: no allocation on the frame path (module scratch, fixed arrays); events allocate only Web Audio's own nodes.
import { audioCtx, loadClips, loopVoice, play, type LoopVoice } from "../audio";
import { HUMANS, KIND, ROW, STATE, WORKING, isBody, kindOf } from "./fangLogic";

/** Every clip of the brief (public/sfx/ff_*.mp3, credited in CREDITS.txt). */
export const FF_CLIPS = ["ff_bell", "ff_bow_loose", "ff_arrow_wood", "ff_arrow_body", "ff_arrow_ground", "ff_swing", "ff_hit_body",
  "ff_claw", "ff_hiss", "ff_feed", "ff_hurt", "ff_fall", "ff_burn", "ff_fire_catch", "ff_fire_loop", "ff_chop", "ff_stone",
  "ff_water", "ff_build", "ff_batter", "ff_wall_break", "ff_bear", "ff_boar", "ff_wolf", "ff_deer", "ff_amb_day",
  "ff_amb_night", "ff_dawn", "ff_dusk", "ff_torch", "ff_loon",
  "ff_repair", "ff_repair_stone", "ff_bar_break", "ff_brazier_fall", "ff_anvil"] as const;
export type FfClip = typeof FF_CLIPS[number];

/** One sound event: its clip, heard dB for your own / others' (brief "Heard levels", never above -22), the least time
 *  between two plays (s; `per` = per unit, else for the event as a whole) and whether it plays at its own pitch
 *  (creature voices are never pitched up; the bell is the one tonal clip). */
export interface SfxDef { clip: FfClip; own: number; other: number; gap: number; per?: boolean; exact?: boolean }
export const SFX = {
  bell: { clip: "ff_bell", own: -24, other: -24, gap: 2, exact: true },
  loose: { clip: "ff_bow_loose", own: -32, other: -38, gap: 0.08 },
  arrowWood: { clip: "ff_arrow_wood", own: -32, other: -38, gap: 0.08 },
  arrowBody: { clip: "ff_arrow_body", own: -32, other: -38, gap: 0.08 },
  arrowGround: { clip: "ff_arrow_ground", own: -32, other: -38, gap: 0.08 },
  swing: { clip: "ff_swing", own: -32, other: -38, gap: 0.12 },
  hit: { clip: "ff_hit_body", own: -32, other: -38, gap: 0.12 },
  claw: { clip: "ff_claw", own: -32, other: -38, gap: 0.12 },
  hiss: { clip: "ff_hiss", own: -32, other: -38, gap: 4, per: true }, // at most once per 4 s per vampire (brief)
  feed: { clip: "ff_feed", own: -36, other: -38, gap: 2, per: true }, // "quiet"
  hurt: { clip: "ff_hurt", own: -32, other: -38, gap: 1.5, per: true },
  fall: { clip: "ff_fall", own: -32, other: -38, gap: 0.2 },
  fireCatch: { clip: "ff_fire_catch", own: -30, other: -30, gap: 1 },
  chop: { clip: "ff_chop", own: -36, other: -36, gap: 1.1, per: true },
  stone: { clip: "ff_stone", own: -36, other: -36, gap: 1.3, per: true },
  water: { clip: "ff_water", own: -36, other: -36, gap: 3, per: true },
  build: { clip: "ff_build", own: -36, other: -36, gap: 1, per: true },
  batter: { clip: "ff_batter", own: -32, other: -32, gap: 0.5 },
  repair: { clip: "ff_repair", own: -36, other: -36, gap: 0.3, per: true }, // RP: each mallet blow, on its contact frame (scene)
  repairStone: { clip: "ff_repair_stone", own: -36, other: -36, gap: 0.3, per: true },
  anvil: { clip: "ff_anvil", own: -36, other: -36, gap: 0.3, per: true }, // VS: the smith's blow, on its contact frame
  barBreak: { clip: "ff_bar_break", own: -30, other: -30, gap: 0.5 }, // from the first frame of the fall
  brazierFall: { clip: "ff_brazier_fall", own: -30, other: -30, gap: 0.5 },
  wallBreak: { clip: "ff_wall_break", own: -30, other: -30, gap: 0.5 },
  bear: { clip: "ff_bear", own: -30, other: -30, gap: 3, per: true, exact: true },
  boar: { clip: "ff_boar", own: -30, other: -30, gap: 3, per: true, exact: true },
  wolf: { clip: "ff_wolf", own: -30, other: -30, gap: 3, per: true, exact: true },
  deer: { clip: "ff_deer", own: -30, other: -30, gap: 6, exact: true }, // once for a herd's alarm
  dawn: { clip: "ff_dawn", own: -30, other: -30, gap: 10, exact: true },
  dusk: { clip: "ff_dusk", own: -30, other: -30, gap: 10, exact: true },
} as const satisfies Record<string, SfxDef>;
export type SfxKey = keyof typeof SFX;
/** The loops' heard dB (brief): burn and fire -30, ambience -40, torch -42. */
export const LOOP_DB = { burn: -30, fire: -30, amb: -40, torch: -42 } as const;
/** The bell is heard by whoever the game tells (no new information), never below -30 at any distance (brief). */
export const BELL_FLOOR = -30;
/** Full level within 8 m, -6 dB per doubling past it, silent past 45 m; pan by screen x up to +-0.6. */
export const NEAR_M = 8, FAR_M = 45, PAN = 0.6;
/** A melee blow reaches this far (m: the longest reach, the pike's 3 m, plus a step); audit #12's vampire hit test. */
export const BLOW_M = 4;
/** Only the ambience in the first 2 s after load (brief Done means 2). */
export const QUIET_S = 2;
/** s after an arrow lands on a vampire before its body-hit sound plays: the server's dodge verdict (fx arrowmiss) comes
 *  about 0.07 s after the drawn landing (ruling R3: the sound is chosen at landing, not at the loose). */
export const VERDICT_S = 0.2;
/** The loon (owner 2026-12-20: "random, now and then"): one call by day every LOON_GAP s (uniform), at LOON_DB minus
 *  0..3 dB and a random pan up to +-LOON_PAN; not while this view shows a fight; none once `night` reaches LOON_NIGHT
 *  (it starts a fresh wait at dawn). Not positional: the woods around you, like dawn's rooster. */
export const LOON_GAP = [30, 90] as const, LOON_DB = -36, LOON_PAN = 0.4, LOON_NIGHT = 0.5;
/** The wait before the next loon call for a random r in [0, 1). */
export const loonGap = (r: number) => LOON_GAP[0] + (LOON_GAP[1] - LOON_GAP[0]) * r;

/** The 4 pooled torch lights (POOLED_LIGHTS) carry the torch loop. */
export const TORCH_LOOPS = 4;

/** dB from the distance (0 within 8 m), -Infinity past 45 m. */
export function distDb(d: number): number {
  if (d > FAR_M) return -Infinity;
  return d <= NEAR_M ? 0 : -6 * Math.log2(d / NEAR_M);
}
/** The code's volume for a heard level in dB (arcade-sounds.md: vol = 10^((heard + 20) / 20)). */
export const volOf = (db: number) => (db === -Infinity ? 0 : Math.pow(10, (db + 20) / 20));
/** The pan for a canvas x of a w-wide canvas. */
export const panOf = (sx: number, w: number) => Math.max(-PAN, Math.min(PAN, ((sx / Math.max(1, w)) * 2 - 1) * PAN));

/** The unit-row change that makes a sound, or null (pure: the mapping the tests check). `prev` null = first seen (never
 *  a sound: a unit coming into view mid-swing is not an event). */
export function rowSound(kind: number, prev: { s: number; hp: number } | null, s: number, hp: number): SfxKey | null {
  if (!prev) return null;
  const was = prev.s;
  if (isBody(s)) return isBody(was) ? null : kind === KIND.stag || kind === KIND.hind ? "deer" : "fall";
  if (s === STATE.attacking && was !== STATE.attacking) {
    if (kind === KIND.vampire) return "claw";
    if (kind === KIND.bear) return "bear";
    if (kind === KIND.boar) return "boar";
    if (kind === KIND.wolf) return "wolf";
    if (kind === KIND.hero || kind === KIND.villager || kind === KIND.soldier) return "swing";
    return null;
  }
  // before the HP check: a vampire that starts to feed and loses blood in the same view still sounds (step 13)
  if (s === STATE.feeding && was !== STATE.feeding) return "feed";
  if (hp < prev.hp) return kind === KIND.stag || kind === KIND.hind ? "deer" : "hit";
  return null;
}
/** A worker at node k (state WORKING + k) or building: its work sound (repeats at the event's gap while it works). */
export function workSound(s: number): SfxKey | null {
  if (s === STATE.building) return "build";
  if (s === WORKING) return "chop";
  if (s === WORKING + 1) return "stone";
  if (s === WORKING + 2) return "water";
  return null;
}
const HUMAN_KINDS = new Set<number>([KIND.hero, KIND.villager, KIND.soldier]);

/** Per-event rate limits (the event as a whole, or per unit): `ok` says whether it may play now and takes the slot. */
export class RateGate {
  private last = new Map<string, number>();
  private per = new Map<number, Float64Array>();
  private static readonly KEYS = Object.keys(SFX) as SfxKey[];
  ok(key: SfxKey, now: number, uid = -1): boolean {
    const d: SfxDef = SFX[key];
    if (d.per && uid >= 0) {
      let row = this.per.get(uid);
      if (!row) { row = new Float64Array(RateGate.KEYS.length).fill(-Infinity); this.per.set(uid, row); }
      const i = RateGate.KEYS.indexOf(key);
      if (now - row[i] < d.gap) return false;
      row[i] = now;
      return true;
    }
    if (now - (this.last.get(key) ?? -Infinity) < d.gap) return false;
    this.last.set(key, now);
    return true;
  }
  forget(uid: number) { this.per.delete(uid); }
}

/** One harness log line (window.__fangSfx when the bench asks for it): what played, at what vol, or why not. */
export interface SfxLogLine { t: number; key: string; vol: number; pan: number; x: number; y: number; played: boolean; why: string; delay?: number }

interface Seen { s: number; hp: number; kind: number; x: number; y: number; gen: number; next: number }
interface Deps {
  /** canvas px of a map point into out (false: off the canvas or behind the camera) */
  onScreen(x: number, y: number, w: number, h: number, out: Float64Array): boolean;
  /** the clip player (audio.ts play) and loop maker (tests swap them) */
  play?: typeof play;
  loop?: (clip: FfClip) => LoopVoice | null;
  load?: (names: readonly string[]) => Promise<void>;
  ready?: () => boolean;
  /** random in [0, 1) (the loon's wait, level and pan; tests pin it) */
  rand?: () => number;
}

export class FangSound {
  private readonly at = new Float64Array(2);
  private readonly gate = new RateGate();
  private readonly seen = new Map<number, Seen>();
  private gen = 0;
  private t0 = -1;
  private loadState: "no" | "loading" | "in" = "no";
  private me = -1;
  private side = HUMANS;
  private lx = NaN; private ly = NaN; // the listener: your own hero / vampire (else the camera's point)
  private w = 1; private h = 1;
  private readonly arrowTg = new Float64Array(16 * 2); // [target uid, land time] ring: an arrow's hit is its own sound
  private arrowI = 0;
  /** hits on a vampire waiting for the landing verdict (ruling R3): sounded VERDICT_S after landing unless dodged */
  private readonly landing: { tg: number; x: number; y: number; at: number; own: boolean }[] = [];
  private loops: { day: LoopVoice | null; night: LoopVoice | null; burn: LoopVoice | null; fire: LoopVoice | null; torch: (LoopVoice | null)[] } =
    { day: null, night: null, burn: null, fire: null, torch: [null, null, null, null] };
  private readonly torchPick = new Int32Array(TORCH_LOOPS);
  private readonly torchD = new Float64Array(TORCH_LOOPS);
  private fireAt: [number, number] | null = null;
  /** the harness log (only when a bench page sets window.__fangSfx to an array) */
  log: SfxLogLine[] | null = null;
  private readonly play: typeof play;
  private readonly mkLoop: (clip: FfClip) => LoopVoice | null;
  private readonly load: (names: readonly string[]) => Promise<void>;
  private readonly ready: () => boolean;
  private readonly rand: () => number;
  /** when the next loon calls (s; -1: no wait running, e.g. at night) */
  private loonAt = -1;

  constructor(private readonly deps: Deps) {
    this.play = deps.play ?? play;
    this.mkLoop = deps.loop ?? loopVoice;
    this.load = deps.load ?? loadClips;
    this.ready = deps.ready ?? (() => audioCtx() !== null);
    this.rand = deps.rand ?? Math.random;
  }

  /** The lazy loader: the ff_* set is fetched once, the first frame after audio unlocked (a click), by this match only. */
  ensureLoaded() {
    if (this.loadState !== "no" || !this.ready()) return;
    this.loadState = "loading";
    void this.load(FF_CLIPS).then(() => { this.loadState = "in"; });
  }
  get loaded() { return this.loadState === "in"; }

  /** Who listens (your unit and side) and where (map x, y), with the canvas size; once a frame. */
  listen(me: number | undefined, side: number, x: number, y: number, w: number, h: number) {
    this.me = me ?? -1; this.side = side; this.lx = x; this.ly = y; this.w = w; this.h = h;
  }

  /** The level and pan of a sound at (x, y), or null when it must not play (off screen / too far). Pure but for scratch. */
  private place(x: number, y: number): number | null {
    if (!this.deps.onScreen(x, y, this.w, this.h, this.at)) return null;
    const d = Number.isFinite(this.lx) ? Math.hypot(x - this.lx, y - this.ly) : 0;
    const db = distDb(d);
    return db === -Infinity ? null : db;
  }

  /** Plays event `key` at map (x, y) (own: your unit's), `delay` s later; logs it. Returns whether it played. `gated`
   *  false: the caller keeps the event's gap itself (work sounds, per working unit). */
  emit(key: SfxKey, x: number, y: number, now: number, own: boolean, uid = -1, delay = 0, gated = true): boolean {
    const d: SfxDef = SFX[key];
    if (this.t0 < 0) this.t0 = now;
    let why = "";
    let db = this.place(x, y);
    let pan = db === null ? 0 : panOf(this.at[0], this.w);
    if (key === "bell") { // told to the whole side: heard wherever it is, never below the floor
      const dd = Number.isFinite(this.lx) ? distDb(Math.hypot(x - this.lx, y - this.ly)) : 0;
      db = Math.max(BELL_FLOOR - d.own, dd);
    }
    if (now - this.t0 < QUIET_S) why = "first 2 s";
    else if (db === null) why = "off screen";
    else if (!this.loaded) why = "not loaded";
    else if (gated && !this.gate.ok(key, now, d.per ? uid : -1)) why = "rate";
    const heard = (own ? d.own : d.other) + (db ?? 0);
    const vol = why ? 0 : volOf(Math.min(-22, heard));
    if (!why) this.play(d.clip, { vol, pan, delay, exact: d.exact, gap: 0 });
    if (this.log) {
      if (this.log.length >= 2000) this.log.shift();
      this.log.push({ t: Math.round((now - this.t0) * 100) / 100, key, vol: Math.round(vol * 1000) / 1000, pan: Math.round(pan * 100) / 100,
        x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, played: !why, why, delay: Math.round(delay * 100) / 100 });
    }
    return !why;
  }

  /** Logs an event that never reaches emit: its source is not in this view (K1). */
  private hidden(key: SfxKey, x: number, y: number, now: number) {
    if (this.t0 < 0) this.t0 = now;
    this.log?.push({ t: Math.round((now - this.t0) * 100) / 100, key, vol: 0, pan: 0, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, played: false, why: "not in view (K1)" });
  }

  /** A view's unit rows (flat, ROW per unit; only what this player sees, K2): state and HP changes make the sounds. */
  rows(flat: readonly number[] | undefined, now: number) {
    const g = ++this.gen;
    for (let i = 0; flat && i + ROW <= flat.length; i += ROW) {
      const uid = flat[i], kind = kindOf(flat[i + 1]); // N17 soldiers, N15 the S3 vampire
      const x = flat[i + 2] / 10, y = flat[i + 3] / 10, s = flat[i + 5], hp = flat[i + 6];
      let p = this.seen.get(uid);
      let key = rowSound(kind, p && p.gen === g - 1 ? p : null, s, hp);
      const own = uid === this.me;
      // audit 2026-12-20 #12: a vampire's blood drains (awake, asleep, in the sun) without a blow: its HP step is
      // blood loss, never a "hit", unless a foe in this view swings at it within reach (an arrow has its own sound)
      if (key === "hit" && kind === KIND.vampire && !this.blowNear(uid, x, y)) key = null;
      if (key) {
        const viaArrow = key === "hit" && this.arrowLands(uid, now); // the arrow's land sound is the hit
        if (!viaArrow) this.emit(key, x, y, now, own, uid);
        if (key === "claw") this.emit("hiss", x, y, now, own, uid);
        if (key === "hit" && HUMAN_KINDS.has(kind)) this.emit("hurt", x, y, now, own, uid); // a short human grunt
      }
      const work = workSound(s);
      if (work && p && p.gen === g - 1 && now >= p.next) { this.emit(work, x, y, now, own, uid, 0, false); p.next = now + SFX[work].gap - 0.01; } // its own per-unit gap
      if (!p) { p = { s, hp, kind, x, y, gen: g, next: 0 }; this.seen.set(uid, p); }
      p.s = s; p.hp = hp; p.kind = kind; p.x = x; p.y = y; p.gen = g;
    }
    for (const [uid, p] of this.seen) if (p.gen !== g) { this.seen.delete(uid); this.gate.forget(uid); } // out of view
  }

  /** A unit this view holds (not `uid`) attacking within BLOW_M of (x, y): a melee blow can land there. */
  private blowNear(uid: number, x: number, y: number): boolean {
    for (const [i, u] of this.seen) {
      if (i !== uid && u.s === STATE.attacking && Math.hypot(u.x - x, u.y - y) <= BLOW_M) return true;
    }
    return false;
  }

  private arrowLands(uid: number, now: number): boolean {
    for (let i = 0; i < this.arrowTg.length; i += 2) if (this.arrowTg[i] === uid && Math.abs(this.arrowTg[i + 1] - now) < 0.6) return true;
    return false;
  }

  /** One fx event (server-filtered, K2). `bld(bid)` gives a building's centre, `wood(x, y)` whether a spot is in one
   *  (an arrow that misses into a wall thunks into wood). */
  fx(e: any, now: number, bld: (bid: number) => [number, number] | null, wood: (x: number, y: number) => boolean) {
    switch (e.k) {
      case "arrow": {
        const lo = (e.lo ?? 0) / 1000, land = lo + (e.fl ?? 0);
        const archer = this.seen.get(e.a);
        if (archer) this.emit("loose", e.x0, e.y0, now, e.a === this.me, e.a, lo); // the archer only when you see him (K1)
        else this.hidden("loose", e.x0, e.y0, now);
        const k = e.h ? "arrowBody" : wood(e.x1, e.y1) ? "arrowWood" : "arrowGround";
        if (e.h && e.tg !== undefined) { this.arrowTg[this.arrowI] = e.tg; this.arrowTg[this.arrowI + 1] = now + land; this.arrowI = (this.arrowI + 2) % this.arrowTg.length; }
        const own = e.a === this.me || e.tg === this.me;
        const tgt = e.tg !== undefined ? this.seen.get(e.tg) : undefined;
        if (e.h && e.tg !== undefined && (!tgt || tgt.kind === KIND.vampire)) { // ruling R3: a vampire may dodge it
          if (this.landing.length >= 32) this.landing.shift(); // the verdict comes at landing (fx arrowmiss or none)
          this.landing.push({ tg: e.tg, x: e.x1, y: e.y1, at: now + land, own });
          return;
        }
        this.emit(k, e.x1, e.y1, now, own, -1, land);
        return;
      }
      case "arrowmiss": { // ruling R3: a dodged arrow sounds like the miss it is (into the ground or a wall), no body hit
        let best = -1, bd = 1.5;
        for (let i = 0; i < this.landing.length; i++) {
          const l = this.landing[i];
          const d = Math.hypot(l.x - e.x, l.y - e.y);
          if (l.tg === e.tg && d <= bd) { best = i; bd = d; }
        }
        if (best < 0) return;
        const l = this.landing.splice(best, 1)[0];
        this.emit(wood(e.x, e.y) ? "arrowWood" : "arrowGround", e.x, e.y, now, l.own, -1, Math.max(0, l.at - now));
        return;
      }
      case "bell": { const p = bld(e.b); if (p) this.emit("bell", p[0], p[1], now, true); return; }
      case "bhit": { const p = bld(e.b); if (p) this.emit("batter", p[0], p[1], now, false); return; }
      case "sab": { const p = bld(e.b); if (p) this.emit(e.kd === "brazier" ? "brazierFall" : "barBreak", p[0], p[1], now, false); return; } // only to who sees it
      case "phase": // not positional: nightfall's far howl, dawn's rooster
        if (e.p === "night") this.phaseCue("dusk", now);
        else if (e.p === "dawn") this.phaseCue("dawn", now);
        return;
      default:
    }
  }

  /** VS: the smith's hammer on the anvil, on its contact frame (FangScene.onAnvil). */
  anvil(uid: number, x: number, y: number, now: number) { this.emit("anvil", x, y, now, uid === this.me, uid); }
  /** A mallet blow at (x, y) by unit `uid`, the frame its clip meets the work (FangScene.onBlow); `stone`: a stone wall
   *  or gate, or a brazier. */
  blow(uid: number, x: number, y: number, stone: boolean, now: number) { this.emit(stone ? "repairStone" : "repair", x, y, now, uid === this.me, uid); }

  /** Dawn's rooster / nightfall's far howl: not positional, not tied to any real wolf (brief). */
  private phaseCue(key: "dawn" | "dusk", now: number) {
    const d = SFX[key];
    if (this.t0 < 0) this.t0 = now;
    const why = now - this.t0 < QUIET_S ? "first 2 s" : !this.loaded ? "not loaded" : !this.gate.ok(key, now) ? "rate" : "";
    const vol = why ? 0 : volOf(d.own);
    if (!why) this.play(d.clip, { vol, exact: true, gap: 0 });
    this.log?.push({ t: Math.round((now - this.t0) * 100) / 100, key, vol: Math.round(vol * 1000) / 1000, pan: 0, x: NaN, y: NaN, played: !why, why });
  }

  /** A nest burn your side was told of (humans' "nestburn", the vampire's "raid" with burn; neither carries a place,
   *  K2): the fire catches at the nest spot within 6 m of you, else (humans) of a hero or villager this view shows,
   *  and crackles there until night. No spot near: no sound (the fx says nothing more). */
  nestFire(spots: readonly { x: number; y: number }[], now: number) {
    const near = (x: number, y: number) => spots.find((s) => Math.hypot(s.x - x, s.y - y) <= 6) ?? null;
    let best = Number.isFinite(this.lx) ? near(this.lx, this.ly) : null;
    if (!best && this.side === HUMANS) for (const u of this.seen.values()) if (!best && HUMAN_KINDS.has(u.kind) && !isBody(u.s)) best = near(u.x, u.y);
    if (!best) return;
    this.fireAt = [best.x, best.y];
    this.emit("fireCatch", best.x, best.y, now, false);
  }

  /** Building rows: a wall or gate seen turning to rubble breaks (remembered rows change only when seen, K1). */
  private rubble = new Map<number, boolean>();
  buildings(rows: readonly { bid: number; kind: string; x0: number; y0: number; x1: number; y1: number; stage: number; hp: number }[], now: number) {
    for (const r of rows) {
      const down = r.stage >= 3 && r.hp <= 0, was = this.rubble.get(r.bid);
      if (down && was === false) this.emit("wallBreak", (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, now, false);
      if (was !== down) this.rubble.set(r.bid, down);
    }
  }

  /** The loops, once a frame (no allocation): day / night ambience by `night` (0..1), the burn of the nearest visible
   *  vampire in the sun (`sun`: the view's flat [uid, t x 10] list, only vampires this player sees), the nest fire till
   *  night, and the 4 torches nearest you when lit (`torches`: map [x, y, ...] per light, `lit`). */
  frame(now: number, night: number, sun: readonly number[] | undefined, torches: readonly (readonly number[])[], lit: boolean) {
    if (this.t0 < 0) this.t0 = now;
    for (let i = this.landing.length - 1; i >= 0; i--) { // no arrowmiss came by now: it was a real hit
      const l = this.landing[i];
      if (l.at + VERDICT_S > now) continue;
      this.landing.splice(i, 1);
      this.emit("arrowBody", l.x, l.y, now, l.own, -1, 0);
    }
    if (!this.loaded) return;
    const L = this.loops;
    L.night ??= this.mkLoop("ff_amb_night"); // no day loop: the owner rejected ff_amb_day (2026-12-20, sounds like a highway)
    const amb = volOf(LOOP_DB.amb);
    L.night?.set(amb * Math.sqrt(night)); // fades in with the night
    const quiet = now - this.t0 < QUIET_S;
    this.loonTick(now, night);
    // burn: the loudest burning vampire this view holds and shows
    let burnDb = -Infinity, burnPan = 0;
    for (let i = 0; !quiet && sun && i + 1 < sun.length; i += 2) {
      const u = this.seen.get(sun[i]);
      if (!u || u.kind !== KIND.vampire) continue;
      const db = this.place(u.x, u.y);
      if (db !== null && db > burnDb) { burnDb = db; burnPan = panOf(this.at[0], this.w); }
    }
    L.burn ??= this.mkLoop("ff_burn");
    L.burn?.set(burnDb === -Infinity ? 0 : volOf(LOOP_DB.burn + burnDb), burnPan);
    // nest fire: crackles where it caught until night
    if (night >= 0.5) this.fireAt = null;
    const fdb = this.fireAt && !quiet ? this.place(this.fireAt[0], this.fireAt[1]) : null;
    if (this.fireAt) L.fire ??= this.mkLoop("ff_fire_loop");
    L.fire?.set(fdb === null ? 0 : volOf(LOOP_DB.fire + fdb), fdb === null ? 0 : panOf(this.at[0], this.w));
    // torches: the 4 lit lights nearest you (the pooled ones), each at its distance and pan
    const n = this.nearestTorches(torches, lit && !quiet);
    for (let k = 0; k < TORCH_LOOPS; k++) {
      if (k < n) L.torch[k] ??= this.mkLoop("ff_torch");
      const v = L.torch[k];
      if (!v) continue;
      if (k >= n) { v.set(0); continue; }
      const t = torches[this.torchPick[k]], db = this.place(t[0], t[1]);
      v.set(db === null ? 0 : volOf(LOOP_DB.torch + db), db === null ? 0 : panOf(this.at[0], this.w));
    }
  }

  /** The loon by day, now and then (LOON_GAP); a call that falls in a fight is skipped and the next wait starts. */
  private loonTick(now: number, night: number) {
    if (night >= LOON_NIGHT) { this.loonAt = -1; return; }
    if (this.loonAt < 0) { this.loonAt = now + loonGap(this.rand()); return; }
    if (now < this.loonAt) return;
    this.loonAt = now + loonGap(this.rand());
    let fight = false;
    for (const u of this.seen.values()) if (u.s === STATE.attacking) fight = true;
    const vol = fight ? 0 : volOf(LOON_DB - 3 * this.rand()), pan = fight ? 0 : (this.rand() * 2 - 1) * LOON_PAN;
    if (!fight) this.play("ff_loon", { vol, pan, exact: true, gap: 0 });
    this.log?.push({ t: Math.round((now - this.t0) * 100) / 100, key: "loon", vol: Math.round(vol * 1000) / 1000, pan: Math.round(pan * 100) / 100,
      x: NaN, y: NaN, played: !fight, why: fight ? "fight in view" : "" });
  }

  private nearestTorches(torches: readonly (readonly number[])[], on: boolean): number {
    if (!on || !Number.isFinite(this.lx)) return 0;
    let n = 0;
    for (let i = 0; i < torches.length; i++) {
      const t = torches[i];
      if (t[3] === 0) continue; // dark tonight
      const d = Math.hypot(t[0] - this.lx, t[1] - this.ly);
      if (d > FAR_M) continue;
      let j = n < TORCH_LOOPS ? n++ : TORCH_LOOPS;
      if (j === TORCH_LOOPS) { if (d >= this.torchD[TORCH_LOOPS - 1]) continue; j = TORCH_LOOPS - 1; }
      while (j > 0 && this.torchD[j - 1] > d) { this.torchD[j] = this.torchD[j - 1]; this.torchPick[j] = this.torchPick[j - 1]; j--; }
      this.torchD[j] = d; this.torchPick[j] = i;
    }
    return n;
  }

  destroy() {
    const L = this.loops;
    for (const v of [L.day, L.night, L.burn, L.fire, ...L.torch]) v?.stop();
    this.loops = { day: null, night: null, burn: null, fire: null, torch: [null, null, null, null] };
    this.seen.clear();
  }
}

