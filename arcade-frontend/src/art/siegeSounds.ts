// Nexin Siege's sounds (docs/art/nexin-siege.md "Sounds"): its own recorded clips, fetched when a match opens and by no
// other game. Only what happens on screen is heard, louder when near; with many guns going, yours first, then the
// loudest (audio.ts holds MAX_VOICES at once, and would otherwise drop the oldest). Places are map metres.
import { audioCtx, loadClips, loopVoice, play, stopGroup, type LoopVoice } from "../audio";
import { isEnergy, type GunName } from "./siegeArtGuns";
import { hear, type Rect } from "../games/escapeSound";

/** name: how many takes there are of it */
export const TAKES = { shot: 3, plate: 3, hit: 2, die: 3, steel: 4, dirt: 4,
  battle: 2, smg: 2, shotgun: 2, hmg: 2, pistol: 2, launch: 2, boom: 2, throw: 1, bounce: 2, heal: 1,
  weld: 2, lock: 3, turn: 2, turret: 2, wreck: 2, crash: 1,
  plasma: 2, burst: 2, burner: 3, torch: 3, sizzle: 3, empty: 2, blade: 2, veil: 1, unveil: 1,
  work: 3, carstart: 1, cargun: 2, skid: 1, hatch: 1, carwreck: 1,
  pulse: 2, smoke: 2, cough: 4, fuse: 1, dirtfall: 2, metalfall: 2, boomfar: 2, ballsteel: 2, ballearth: 2, cansteel: 2, flung: 2, takeammo: 1, takefrag: 1, takesmoke: 1, takepulse: 1,
  charge: 1, cannon: 2, splash: 2, cut: 2, stab: 2, knock: 2 } as const;
export type SiegeSound = keyof typeof TAKES;
const takes = (k: SiegeSound) => Array.from({ length: TAKES[k] }, (_, i) => `ns_${k}${i + 1}`);
/** Never in audio.ts FILES: loaded by SiegeSounds.load. */
export const SIEGE_CLIPS: readonly string[] = [...(Object.keys(TAKES) as SiegeSound[]).flatMap(takes), "ns_reload", "ns_reload_short", "ns_reload_long", "ns_recharge", "ns_recharge_long", "ns_recharge_full", "ns_buy", "ns_count", "ns_caridle", "ns_cardrive", "ns_ballair"];
const ANY = Object.fromEntries((Object.keys(TAKES) as SiegeSound[]).map((k) => [k, takes(k).join("|")])) as Record<SiegeSound, string>;
/** loudness of each beside the shot */
export const VOL: Record<SiegeSound, number> = { shot: 0.5, plate: 0.3, hit: 0.5, die: 0.55, steel: 0.2, dirt: 0.2,
  battle: 0.55, smg: 0.36, shotgun: 0.6, hmg: 0.48, pistol: 0.4, launch: 0.6, boom: 0.85, throw: 0.25, bounce: 0.3, heal: 0.35,
  weld: 0.3, lock: 0.4, turn: 0.3, turret: 0.42, wreck: 0.8, crash: 0.5,
  plasma: 0.6, burst: 0.45, burner: 0.46, torch: 0.36, sizzle: 0.3, empty: 0.4, blade: 0.45, veil: 0.35, unveil: 0.35,
  work: 0.6, carstart: 0.5, cargun: 0.6, skid: 0.4, hatch: 0.4, carwreck: 1,
  pulse: 0.7, smoke: 0.55, cough: 0.4, fuse: 0.25, dirtfall: 0.4, metalfall: 0.4, boomfar: 0.6, ballsteel: 0.34, ballearth: 0.3, cansteel: 0.34, flung: 0.4, takeammo: 0.35, takefrag: 0.35, takesmoke: 0.35, takepulse: 0.35,
  charge: 0.45, cannon: 0.8, splash: 0.7, cut: 0.4, stab: 0.55, knock: 0.45 };
/** what each gun fires with */
export const SHOT: Record<GunName, SiegeSound> = { rifle: "shot", battle: "battle", smg: "smg", shotgun: "shotgun", hmg: "hmg", pistol: "pistol", launcher: "launch", plasma: "plasma", "plasma-rifle": "burner", "plasma-carbine": "torch", "plasma-cannon": "cannon" };
/** what plasma of each gun sounds like where it lands */
export const LANDS: Partial<Record<GunName, SiegeSound>> = { plasma: "burst", "plasma-rifle": "sizzle", "plasma-carbine": "sizzle", "plasma-cannon": "splash" };
/** seconds others' longer sounds hold one of the voices */
const HOLD: Partial<Record<SiegeSound, number>> = { die: 1.6, boom: 1.5, launch: 1.1, shotgun: 0.8, wreck: 1.6, crash: 1.4, plasma: 1, work: 0.9, carstart: 1.6, skid: 1, carwreck: 2, smoke: 2, cough: 0.9, boomfar: 1.5, dirtfall: 1, metalfall: 1, cannon: 1, splash: 1.2 };
/** s between two coughs of one man; coughs at once; m: who coughs again this near is the same man; m: farther than this a blast is only its weight */
export const COUGH_EVERY = 2, COUGHS = 3, FAR_BOOM = 16;
const SAME = 2;
/** s: between two sounds of a workshop where a car is being built, however many work there */
export const WORK_S = 1.15;
/** m past the edge of the view that a workshop and an engine are still heard: they give themselves away */
export const GIVES_AWAY = 14;
/** engines running at once, the loudest first, and how loud they get standing and driving */
export const ENGINES = 2, IDLE_VOL = 0.34, DRIVE_VOL = 0.5;
/** m/s: a car at full speed; slower than this it stands */
const FAST = 11, STANDS = 0.6;
/** the cannon's balls heard flying at once, and how loud */
const BALLS = 2, BALL_VOL = 0.5;
/** s: between two tears of the same tyres */
const SKID_S = 1.1;
/** s: between two sounds of one engineer's tool */
export const WELD_S = 0.72;
/** units per "tile" of escapeSound: full within 6 m, silent past 36 m */
const T = 1.5;
/** others' sounds started in one frame, and sounding at once: the rest of the voices are for you and the flags */
export const A_FRAME = 2, AT_ONCE = 5;
type Ask = { k: SiegeSound; gain: number; pan: number; mine: boolean };
type Engine = { gain: number; pan: number; u: number; seen: number; idle: LoopVoice | null; drive: LoopVoice | null; on: number; skid: number };
type Play = (name: string, o: { vol: number; pan?: number; gap?: number; group?: string; exact?: boolean }) => void;
/** your own reload: only one sounds, and it can be cut short */
const HANDS = "ns_hands";
/** s: how fast a reload that was cut short dies away. The switch that closes at its end means "ready": then it is never heard */
export const CUT_S = 0.15;

export class SiegeSounds {
  private x = 0; private y = 0; private view: Rect = [0, 0, 0, 0]; private asks: Ask[] = []; private ends: number[] = [];
  private welds = new Map<string, number>(); private t = 0; private asked = false;
  constructor(private out: Play = play, private load: (n: readonly string[]) => Promise<void> = loadClips, private loop: (n: string) => LoopVoice | null = loopVoice, private hush: (group: string, s: number) => void = stopGroup) {}
  private engines = new Map<string, Engine>();
  /** where you are and half of what you see, each frame (as SiegeScene.look) */
  ear(x: number, y: number, halfW: number, halfH: number): void { this.x = x; this.y = y; this.view = [x - halfW, y - halfH, x + halfW, y + halfH]; }
  /** something heard at (x, y); `mine`: you did it or it happened to you */
  at(k: SiegeSound, x: number, y: number, mine = false): void {
    const h = mine ? { gain: 1, pan: 0 } : hear(x, y, [this.x, this.y], this.view, T);
    if (h) this.asks.push({ k, gain: h.gain * VOL[k], pan: h.pan, mine });
  }
  step(x: number, y: number, steel: boolean, mine = false): void { this.at(steel ? "steel" : "dirt", x, y, mine); }
  /** a gun fired at (x, y): the crack, boom or thump of that gun */
  gun(g: GunName, x: number, y: number, mine = false): void { this.at(SHOT[g], x, y, mine); }
  /** an energy gun's shot lands at (x, y) */
  lands(g: GunName, x: number, y: number, mine = false): void { this.at(LANDS[g] ?? "burst", x, y, mine); }
  /** A cannon at (x, y) begins to charge (`id`: whose): a hum that grows for CHARGE_S. Tell uncharge() when he lets go; when it fires, gun() */
  charge(id: string, x: number, y: number, mine = false): void { const h = mine ? { gain: 1, pan: 0 } : hear(x, y, [this.x, this.y], this.view, T); if (h) this.out(ANY.charge, { vol: h.gain * VOL.charge, pan: h.pan, gap: 0, group: `ns_charge_${id}` }); }
  uncharge(id: string): void { this.hush(`ns_charge_${id}`, 0.12); }
  /** the cannon's ball in the air at (x, y), every frame: a low rush that comes with it. Not told of for a moment, it is over */
  ball(id: string, x: number, y: number): void {
    const h = hear(x, y, [this.x, this.y], this.view, T); let b = this.balls.get(id);
    if (!b) { if (!h || this.balls.size >= BALLS) return; b = { gain: 0, pan: 0, seen: 0, on: 0, v: null }; this.balls.set(id, b); }
    b.gain = h?.gain ?? 0; b.pan = h?.pan ?? 0; b.seen = this.t;
  }
  private balls = new Map<string, { gain: number; pan: number; seen: number; on: number; v: LoopVoice | null }>();
  private rush(dt: number): void { for (const [id, b] of this.balls) { const run = this.t - b.seen < 0.1; b.on = Math.max(0, Math.min(1, b.on + (run ? dt / 0.12 : -dt / 0.1))); if (run) b.v ??= this.loop("ns_ballair"); b.v?.set(b.on * b.gain * BALL_VOL, b.pan); if (!run && !b.on) { b.v?.stop(); this.balls.delete(id); } } }
  /** somebody at (x, y) swings his knife */
  swing(x: number, y: number, mine = false): void { this.at("cut", x, y, mine); }
  /** and it meets a body, or steel or stone, there (nothing more is heard of a miss) */
  knife(on: "body" | "steel" | "stone" | "miss", x: number, y: number, mine = false): void { if (on !== "miss") this.at(on === "body" ? "stab" : "knock", x, y, mine); }
  /** you pull the trigger and there is no charge left */
  empty(): void { this.at("empty", this.x, this.y, true); }
  /** an engineer at work on (x, y): call it every frame while he is, it repeats by itself (`id`: his) */
  weld(id: string, x: number, y: number, mine = false): void { if (this.t - (this.welds.get(id) ?? -9) < WELD_S) return; this.welds.set(id, this.t); this.at("weld", x, y, mine); }
  /** people at work on a car at (x, y): every frame while they are, it repeats by itself (`id`: the car's). Heard farther than other things. */
  work(id: string, x: number, y: number): void { if (this.t - (this.welds.get(id) ?? -9) < WORK_S) return; this.welds.set(id, this.t); this.far("work", x, y); }
  private far(k: SiegeSound, x: number, y: number): void { const h = this.wide(x, y); if (h) this.asks.push({ k, gain: h.gain * VOL[k], pan: h.pan, mine: false }); }
  private wide(x: number, y: number): { gain: number; pan: number } | null { const [a, b, c, d] = this.view, m = GIVES_AWAY; return hear(x, y, [this.x, this.y], [a - m, b - m, c + m, d + m], T); }
  /** A car with somebody in it, every frame: its engine runs, deeper and louder the faster it goes. `skid`: how hard it
   *  slides, 0 to 1 (SiegeCars.going); `mine`: you sit in it. Not told of for a moment, it falls silent. */
  engine(id: string, x: number, y: number, speed: number, skid = 0, mine = false): void {
    const h = mine ? { gain: 1, pan: 0 } : this.wide(x, y); let e = this.engines.get(id);
    if (!e) { if (!h) return; e = { gain: 0, pan: 0, u: 0, seen: 0, idle: null, drive: null, on: 0, skid: -9 }; this.engines.set(id, e); }
    e.gain = h?.gain ?? 0; e.pan = h?.pan ?? 0; e.u = Math.min(1, Math.max(0, Math.abs(speed) - STANDS) / (FAST - STANDS)); e.seen = this.t;
    if (skid > 0.45 && this.t - e.skid > SKID_S) { e.skid = this.t; this.at("skid", x, y, mine); }
  }
  private motors(dt: number): void {
    if (!this.engines.size) return;
    const loud = [...this.engines.values()].sort((a, b) => b.gain - a.gain);
    for (const [id, e] of this.engines) {
      const run = this.t - e.seen < 0.3 && loud.indexOf(e) < ENGINES && e.gain > 0.01; e.on += ((run ? 1 : 0) - e.on) * (1 - Math.exp(-dt * 7));
      if (run) { e.idle ??= this.loop("ns_caridle"); e.drive ??= this.loop("ns_cardrive"); }
      const u = Math.sqrt(e.u); e.idle?.set(e.on * e.gain * IDLE_VOL * (1 - 0.6 * u), e.pan); e.drive?.set(e.on * e.gain * DRIVE_VOL * u, e.pan);
      if (!run && e.on < 0.02) { e.idle?.stop(); e.drive?.stop(); e.idle = e.drive = null; if (this.t - e.seen > 1) this.engines.delete(id); }
    }
  }
  /** the match is over: no engine runs on */
  stop(): void { for (const e of this.engines.values()) { e.idle?.stop(); e.drive?.stop(); } this.engines.clear(); for (const b of this.balls.values()) b.v?.stop(); this.balls.clear(); }
  /** you go invisible, or can be seen again: for your own ears only, nobody else is told */
  veil(on: boolean): void { this.at(on ? "veil" : "unveil", this.x, this.y, true); }
  /** A grenade or a rocket went off: near, the blast and what it threw up coming down on steel or earth; far off, and past
   *  the edge of the view, only its weight. */
  boom(x: number, y: number, steel = false, mine = false): void {
    if (!mine && Math.hypot(x - this.x, y - this.y) > FAR_BOOM) return this.far("boomfar", x, y);
    this.at("boom", x, y, mine); this.at(steel ? "metalfall" : "dirtfall", x, y, mine);
  }
  /** a smoke grenade's cloud begins at (x, y): a dull pop, a low rush, then only a rumble */
  smoke(x: number, y: number): void { this.at("smoke", x, y); }
  /** somebody presses his pulse at (x, y) */
  pulse(x: number, y: number, mine = false): void { this.at("pulse", x, y, mine); }
  /** a grenade leaves a hand at (x, y): its lever goes and the fuse burns */
  fuse(x: number, y: number, mine = false): void { this.at("fuse", x, y, mine); }
  /** somebody at (x, y) suffers in the smoke: every frame while he does, it repeats by itself */
  cough(x: number, y: number): void {
    const c = this.coughs, m = c.find((q) => this.t - q.seen < 1 && Math.hypot(q.x - x, q.y - y) < SAME), on = c.reduce((n, q) => n + (this.t - q.t < 0.9 ? 1 : 0), 0);
    if (m) { m.x = x; m.y = y; m.seen = this.t; if (this.t - m.t < COUGH_EVERY || on >= COUGHS) return; m.t = this.t; return this.at("cough", x, y); }
    for (let i = c.length - 1; i >= 0; i--) if (this.t - c[i].seen >= 1) c.splice(i, 1);
    c.push({ x, y, seen: this.t, t: on < COUGHS ? this.t : -9 }); if (on < COUGHS) this.at("cough", x, y);
  }
  private coughs: { x: number; y: number; seen: number; t: number }[] = [];
  /** a pulse threw something back at (x, y) */
  clank(x: number, y: number, _kind?: string): void { this.at("flung", x, y); }
  /** somebody at (x, y) takes what lies in a building */
  take(kind: "ammo" | "frag" | "smoke" | "pulse", x: number, y: number, mine = false): void { this.at(`take${kind}`, x, y, mine); }
  /** a grenade strikes a wall or the floor at (x, y): a ball or a can, on steel or on earth */
  bounce(x: number, y: number, kind: "frag" | "smoke" = "frag", steel = false): void { this.at(kind === "smoke" ? (steel ? "cansteel" : "bounce") : steel ? "ballsteel" : "ballearth", x, y); }
  /** your own reload, as long as the hands take (`s`, GUN_ART[gun].reload); say which gun, and an energy gun is heard charging */
  reload(s = 2, g?: GunName): void { if (g && isEnergy(g)) return this.out(s > 4.5 ? "ns_recharge_full" : s > 3 ? "ns_recharge_long" : "ns_recharge", { vol: 0.4, group: HANDS, exact: true }); this.out(s < 1.6 ? "ns_reload_short" : s > 3 ? "ns_reload_long" : "ns_reload", { vol: 0.45, group: HANDS }); }
  /** it ended before its time: you ran, took another gun, looked through the scope or died */
  cut(): void { this.hush(HANDS, CUT_S); }
  /** something bought: you alone hear it */
  buy(): void { this.out("ns_buy", { vol: 0.5 }); }
  /** a flag taken or dropped, for everyone in the match: the shaken flag the owner approved */
  flag(): void { this.out("flag", { vol: 0.7 }); }
  /** a team holds every flag: once as the count-down starts, no ticking */
  count(): void { this.out("ns_count", { vol: 0.7 }); }
  /** once a frame, after everything that happened was told */
  update(dt: number): void {
    if (!this.asked && audioCtx()) { this.asked = true; void this.load(SIEGE_CLIPS); }
    this.t += dt; this.motors(dt); this.rush(dt);
    let live = 0;
    for (const e of this.ends) if (e > this.t) this.ends[live++] = e;
    this.ends.length = live;
    if (!this.asks.length) return;
    this.asks.sort((a, b) => Number(b.mine) - Number(a.mine) || b.gain - a.gain);
    let others = 0;
    for (const a of this.asks) {
      if (!a.mine) { if (others >= A_FRAME || this.ends.length >= AT_ONCE) break; others++; this.ends.push(this.t + (HOLD[a.k] ?? 0.4)); }
      this.out(ANY[a.k], { vol: a.gain, pan: a.pan, gap: 0 });
    }
    this.asks.length = 0;
  }
}
