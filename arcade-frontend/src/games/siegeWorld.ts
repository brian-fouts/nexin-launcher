// Nexin Siege: what the page knows of a match between two updates, without a picture of it (tested alone; siege.ts draws it).
// Everything runs on the page's own clock: your soldier moves at once (Me), and since a shot you fire now meets the others where the
// server will have them by then, they and every shot are shown that far ahead too (`lead`).
import { GRENADE_N, JOBS, Pack, TURRET_ROCKET, WEAPONS, weaponOf, type Weapon } from "./siegeGear";
import { SCOPE_M } from "../art/siegeArtScope";
import { CLOAK, DT, LOW_OVER, SCOPE, aims, draw, drive, fly, loadFactor, lob, shot, type Driven, type Lob, type Shot } from "./siegeMoveLogic";
import { LOW, WALL, type SiegeMap } from "./siegeMapLogic";

const KEPT = 60; // inputs the server hasn't used yet
const FAR = 3; // m: a correction larger than this is a jump, not a mistake
export const AHEAD = 7; // steps others are carried on along their way, at most (docs/tech/nexin-siege.md P2)
const LATE = 4; // and this many more while the next update is late
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** What a match still running on the first release's server tells of you: no weapon, weight or money. Everybody has the rifle there. */
const OLD_ROW = 18;

/** Your own soldier, ahead of the server. */
export class Me {
  on = false; alive = false; n = -1; health = 0; back = 0; pad = -1; num = 0; kitting = 0;
  readonly pack = new Pack();
  readonly s: Driven = { x: 0, y: 0, vx: 0, vy: 0, energy: 100, rest: 0, tired: false, up: 0, cool: 0, away: 0, reload: 0, ammo: WEAPONS.rifle.magazine, cap: 0,
    top: JOBS.rifleman.top, r: JOBS.rifleman.r, load: 1, w: WEAPONS.rifle, spare: 0, guns: [], hold: 0, grenades: 0, thrown: 0, firing: 0, heal: 0, cloak: false, scope: 0, veil: 0, shown: 0, aim: 0 };
  /** the last correction, which fades, so that the picture never jumps */
  private ex = 0; private ey = 0; private px = 0; private py = 0;
  private sent: { n: number; k: number; a: number }[] = [];
  /** how large the last corrections were (m), for the measurements */
  readonly off: number[] = [];

  /** One step with these keys: what the hands did (FIRED, THREW or 0). */
  step(m: SiegeMap, k: number, a: number): number {
    this.n++; this.px = this.s.x; this.py = this.s.y;
    this.sent.push({ n: this.n, k, a });
    if (this.sent.length > KEPT) this.sent.shift();
    const f = Math.exp(-DT * 12); this.ex *= f; this.ey *= f;
    return this.alive ? drive(m, this.s, k, a) : 0;
  }
  /** Steps the page is ahead of the server. */
  get lead(): number { return this.sent.length; }

  private gap = NaN;
  /** How far the page is ahead of step `s` of the server, in steps. Messages come in fits and starts; this doesn't, or everybody would twitch. */
  ahead(s: number, ack: number): number {
    const gap = s - ack;
    this.gap = Math.abs(gap - this.gap) < 15 ? this.gap + (gap - this.gap) * 0.05 : gap;
    return Math.max(0, this.n - (s - this.gap));
  }

  /** The server's word: where you are after input `ack` ([number, alive, x, y, vx, vy, facing, health, ammo, reload, back, energy, rest, tired,
   *  cool, up, cap, pad, weapon, spare, grenades, medkits, medkit at work, weight, money, heal, thrown, firing, wait of the guns put away, scope, veil, shown, aimed]), and what you have (`w`), when it
   *  changed. The inputs after it are walked again from there. */
  told(m: SiegeMap, ack: number, r: readonly number[], w?: readonly any[]): void {
    if (r.length < OLD_ROW + 1) { w ??= [1, 0, 0, [[1, r[8], -1]], []]; r = [...r.slice(0, OLD_ROW), 1, -1, 0, 0, 0, 1600, 0, 0, 0, 0]; }
    const s = this.s, was = { x: s.x, y: s.y }, lived = this.alive, first = !this.on;
    this.on = true; this.num = r[0]; this.alive = r[1] > 0; this.health = r[7]; this.back = r[10]; this.pad = r[17];
    s.x = r[2] / 1000; s.y = r[3] / 1000; s.vx = r[4] / 1000; s.vy = r[5] / 1000; s.ammo = r[8]; s.reload = r[9];
    s.energy = r[11] / 100; s.rest = r[12]; s.tired = r[13] > 0; s.cool = r[14] / 1000; s.up = r[15]; s.cap = r[16] / 100;
    const p = this.pack; if (w) p.told(w);
    s.guns = p.guns.map((g) => [...g]); if (s.guns.length) draw(s, p.hold);
    s.w = weaponOf(r[18]); s.ammo = r[8]; s.spare = r[19]; if (p.guns[p.hold]) { p.guns[p.hold][1] = s.ammo; p.guns[p.hold][2] = s.spare; }
    s.grenades = p.grenades = r[20]; p.kits = r[21]; this.kitting = r[22]; p.kg = r[23] / 100; p.money = r[24]; s.heal = r[25]; s.thrown = r[26]; s.firing = r[27]; s.away = (r[28] ?? 0) / 1000;
    s.cloak = p.j.cloak > 0; s.scope = r[29] ?? 0; s.veil = r[30] ?? 0; s.shown = r[31] ?? 0; s.aim = r[32] ?? 0; // the release before this one has no infiltrators
    s.top = p.j.top; s.r = p.j.r; s.load = loadFactor(p.kg, p.j.limit);
    while (this.sent.length && this.sent[0].n <= ack) this.sent.shift();
    if (this.alive) for (const i of this.sent) drive(m, s, i.k, i.a);
    const dx = was.x - s.x, dy = was.y - s.y, d = Math.hypot(dx, dy);
    if (first || !lived || !this.alive || d > FAR) { this.ex = this.ey = 0; this.px = s.x; this.py = s.y; return; }
    this.off.push(d); if (this.off.length > 900) this.off.shift();
    this.ex += dx; this.ey += dy; this.px -= dx; this.py -= dy;
  }
  /** Where you are shown, `part` of the way (0..1) from the step before to the last one. */
  at(part: number): { x: number; y: number } {
    return { x: this.px + (this.s.x - this.px) * part + this.ex, y: this.py + (this.s.y - this.py) * part + this.ey };
  }
}

/** Somebody else, as last told. */
export interface Man {
  n: number; mate: boolean; x: number; y: number; vx: number; vy: number; a: number; firing: boolean; hp: number;
  /** class, weapon and armour as one number (siegeGear.ts looks); 1 he heals, 2 he uses a medkit, 4 he builds, 8 he is or turns invisible, 16 he looks through a scope */
  look: number; heals: number;
  /** the server's step that is from, and the page's steps since */
  s: number; age: number;
  /** out of sight: this is where he was seen last */
  ghost: boolean;
  /** what is left of the last correction */
  ex: number; ey: number; ta: number;
}

export class Others {
  readonly men = new Map<number, Man>();
  /** how far the last corrections moved somebody (m), for the measurements */
  readonly off: number[] = [];
  constructor(private m: SiegeMap) {}

  /** An update: your team (always all of it) and the enemies you see now. `seen(x, y)`: is this place on your screen and in plain sight? Who
   *  isn't told of any more stays where he was last seen until that place is seen to be empty. */
  told(s: number, t: readonly number[][] | undefined, e: readonly number[][] | undefined, lead: number, seen: (x: number, y: number) => boolean): void {
    const now = new Set<number>();
    for (const [rows, mate] of [[t, true], [e, false]] as const) for (const r of rows ?? []) {
      now.add(r[0]);
      const x = r[1] / 100, y = r[2] / 100, was = this.men.get(r[0]), d = was ? s - was.s : 0;
      const close = !!was && !was.ghost && Math.hypot(x - was.x, y - was.y) < FAR, k = close && d > 0 && d <= 6 ? 1 / (d * DT) : 0;
      const q: Man = { n: r[0], mate, x, y, vx: k ? (x - was!.x) * k : 0, vy: k ? (y - was!.y) * k : 0, a: was && close ? was.a : r[3] / 100, ta: r[3] / 100, firing: (r[5] & 1) > 0, look: r[4], heals: r[5] >> 1,
        hp: r[6] ?? 0, s, age: lead, ghost: false, ex: 0, ey: 0 };
      if (close && d === 0) { q.vx = was!.vx; q.vy = was!.vy; }
      if (close) { const a = this.at(was!), b = this.at(q); q.ex = a.x - b.x; q.ey = a.y - b.y; this.off.push(Math.hypot(q.ex - was!.ex, q.ey - was!.ey)); if (this.off.length > 900) this.off.shift(); }
      this.men.set(q.n, q);
    }
    for (const q of this.men.values()) if (!now.has(q.n)) {
      if (q.mate) this.men.delete(q.n); // dead or gone
      else if (!q.ghost) { const p = this.at(q); q.x = p.x; q.y = p.y; q.vx = q.vy = q.ex = q.ey = 0; q.ghost = true; q.firing = false; q.heals = 0; }
      if (q.ghost && seen(q.x, q.y)) this.men.delete(q.n);
    }
  }
  /** He died, or left the match: everybody hears of that. */
  gone(n: number): void { this.men.delete(n); }

  step(): void {
    const f = Math.exp(-DT * 10);
    for (const q of this.men.values()) { q.age++; q.ex *= f; q.ey *= f; q.a += wrap(q.ta - q.a) * 0.45; }
  }
  /** Where he is shown: carried on along his way for the time since, but into no wall. */
  at(q: Man, part = 0): { x: number; y: number } {
    if (q.ghost) return { x: q.x, y: q.y };
    const k = Math.min(AHEAD + LATE, q.age + part) * DT, x = q.x + q.vx * k, y = q.y + q.vy * k, c = this.m.at(Math.floor(x), Math.floor(y));
    const stops = c === WALL || c === LOW;
    return { x: (stops ? q.x : x) + q.ex, y: (stops ? q.y : y) + q.ey };
  }
}

export interface Flight {
  /** the server's number for it, 0 while only this page knows of it; the input it was fired on, -1: not yours */
  id: number; n: number; ours: boolean; q: Shot; left: number; w: Weapon;
  /** which of the pellets of one pull of the trigger, and a name of its own for the picture */
  p: number; key: string;
  /** steps it still has to catch up */
  behind: number;
  /** m since the muzzle or the last bounce, and how often it bounced */
  run: number; bounced: number;
  /** steps it is kept out of sight: it touched somebody here, and the server hasn't said yet */
  hidden: number;
}
/** What happened to a shot in a step: it bounced off something, or ended there. */
export type Met = { x: number; y: number; dx: number; dy: number; on: boolean; w: Weapon; vx: number; vy: number };

export class Flights {
  readonly list: Flight[] = [];
  constructor(private m: SiegeMap) {}

  private made = 0;
  /** You fire now. */
  mine(n: number, x: number, y: number, a: number, w: Weapon = WEAPONS.rifle, far = false): void {
    aims(w, a, n).forEach((way, p) => { const s = shot(x, y, way, w, far); this.list.push({ id: 0, n, p, ours: true, q: s, left: s.left, w, key: `m${++this.made}`, behind: 0, run: 0, bounced: 0, hidden: 0 }); });
  }
  /** Rows of an update: [id, x, y, vx, vy, weapon, bounces, over, left, your side's, the input you fired it on, which pellet]. The new ones of others, and
   *  every grenade, are returned. */
  told(rows: readonly number[][] | undefined, ended: readonly number[] | undefined, ack: number, lead: number): Flight[] {
    const fresh: Flight[] = [];
    for (const r of rows ?? []) {
      const own = r.length > 10 && r[5] !== GRENADE_N ? this.list.find((f) => f.n === r[10] && f.p === (r[11] ?? 0) && !f.id) : undefined;
      if (own) { own.id = r[0]; continue; }
      const w = weaponOf(r[5]);
      const f: Flight = { id: r[0], n: r[10] ?? -1, p: r[11] ?? 0, ours: r[9] > 0, q: { x: r[1] / 100, y: r[2] / 100, vx: r[3] / 100, vy: r[4] / 100, bounces: r[6], over: r[7] }, left: r[8], w, key: `s${r[0]}`,
        behind: Math.min(lead, r[8] - 1), run: Math.max(0, Math.ceil((LOW_OVER / w.speed) * 30) - r[7]) * DT * w.speed, bounced: 0, hidden: 0 };
      this.list.push(f); fresh.push(f);
    }
    for (const id of ended ?? []) this.drop((f) => f.id === id);
    this.drop((f) => !f.id && f.n >= 0 && ack >= f.n + 4); // the server never fired that one
    return fresh;
  }
  private drop(out: (f: Flight) => boolean): void { for (let i = this.list.length - 1; i >= 0; i--) if (out(this.list[i])) this.list.splice(i, 1); }

  /** One step of all of them. `foes`: where enemies stand and how wide they are, and their turrets (`thing`), `me`: where you do (null: dead). */
  step(foes: readonly { x: number; y: number; r: number; thing?: boolean }[], me: { x: number; y: number; r: number } | null, met: (m: Met) => void): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i];
      let over = false;
      if (f.w.n === GRENADE_N) { // it goes off when the server says so: here it only stops being shown
        const q = f.q as Lob; q.left = f.left;
        for (let k = f.behind > 0 ? 2 : 1; k > 0 && !over; k--) { const { bounces } = q; over = !lob(this.m, q); if (q.bounces !== bounces) met({ x: q.x, y: q.y, dx: q.vx, dy: q.vy, on: true, w: f.w, vx: q.vx, vy: q.vy }); }
        f.left = q.left; if (f.behind > 0) f.behind--;
        if (over) this.list.splice(i, 1);
        continue;
      }
      for (let k = f.behind > 0 ? 2 : 1; k > 0 && !over; k--) {
        const { vx, vy, bounces } = f.q, lives = fly(this.m, f.q);
        f.left--; f.run += f.w.speed * DT;
        if (f.hidden > 0) f.hidden--;
        if (f.q.bounces !== bounces) { f.run = 0; f.bounced++; if (!f.hidden) met({ x: f.q.x, y: f.q.y, dx: f.q.vx, dy: f.q.vy, on: true, w: f.w, vx, vy }); }
        if (!lives && !this.m.isHaven(Math.floor(f.q.x + vx * 0.01), Math.floor(f.q.y + vy * 0.01)) && !f.hidden) met({ x: f.q.x, y: f.q.y, dx: 0, dy: 0, on: false, w: f.w, vx, vy });
        over = !lives || f.left <= 0;
      }
      if (f.behind > 0) f.behind--;
      if (over) { this.list.splice(i, 1); continue; }
      const hit = (p: { x: number; y: number; r: number }) => (p.x - f.q.x) ** 2 + (p.y - f.q.y) ** 2 < (p.r + 0.1) ** 2;
      if (!f.hidden && (f.ours ? foes.some((p) => (p.thing || f.w.n !== TURRET_ROCKET.n) && hit(p)) : !!me && f.w.n !== TURRET_ROCKET.n && hit(me))) f.hidden = 12;
    }
  }
}

/** Keys and mouse, as the bits of an input. A tap counts even when it is shorter than a step, and waits
 *  a moment for hands that are busy. */
const TAPS: Record<string, number> = { KeyR: 64, KeyQ: 128, KeyG: 256, KeyF: 1024 };
export class Hands {
  private down = new Set<string>(); private taps = new Map<number, number>();
  mouse = false; private shots = 0;
  press(code: string): void { this.down.add(code); if (TAPS[code]) this.taps.set(TAPS[code], TAPS[code] === 64 ? 2 : 10); }
  release(code: string): void { this.down.delete(code); }
  /** The button went down: a click shorter than a step still fires. */
  click(): void { this.mouse = true; this.shots = 2; }
  clear(): void { this.down.clear(); this.mouse = false; this.shots = 0; this.taps.clear(); }
  take(): number {
    const d = this.down, on = (c: string, bit: number) => (d.has(c) ? bit : 0);
    let k = on("KeyW", 1) | on("KeyS", 2) | on("KeyA", 4) | on("KeyD", 8) | on("ShiftLeft", 32) | on("ShiftRight", 32) | on("KeyE", 512);
    if (this.mouse || this.shots > 0) k |= 16;
    if (this.shots > 0) this.shots--;
    for (const [bit, n] of this.taps) { k |= bit; if (n > 1) this.taps.set(bit, n - 1); else this.taps.delete(bit); }
    return k;
  }
}
/** What an infiltrator wants to be: invisible (E), looking through his scope (T, or the right button). Each stays on until he changes his mind
 *  or it cannot be; after an attack he turns invisible again by himself. */
export class Wishes {
  cloak = false; scope = false;
  press(what: "cloak" | "scope", s: Driven): void {
    if (what === "cloak") { if (s.cloak) { this.cloak = !(this.cloak && !this.scope); this.scope = false; } } else if (s.w.far) this.scope = !this.scope;
  }
  /** The bits of this step's input, once what cannot be any more is forgotten. */
  take(s: Driven, alive: boolean, haven: boolean): number {
    if (!alive || !s.cloak || s.tired || s.cap) this.cloak = false;
    if (!alive || !s.w.far || s.cap || haven) this.scope = false;
    return (this.cloak ? CLOAK : 0) | (this.scope ? SCOPE : 0);
  }
}
/** m: how far out the scope looks for a cursor `c` from the middle of the screen: all the way at 8 m, so the place aimed at stays under it. */
export function scopeOut(cx: number, cy: number): { x: number; y: number } { const d = Math.hypot(cx, cy), k = d ? Math.min(SCOPE_M / d, SCOPE_M / 8) : 0; return { x: cx * k, y: cy * k }; }

/** The keys the game takes, so the page doesn't do something else with them. */
export const GAME_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "KeyR", "KeyQ", "KeyG", "KeyF", "KeyE", "ShiftLeft", "ShiftRight", "Space"]);

const SIN = Math.sin(Math.PI / 3); // the camera looks down at 60 degrees: a metre up the screen is this much of one across
/** Half of what a window of w by h px shows, in metres: as the server cuts it (siege.py view_half), from 19.5 m to 23 m across. */
export function viewOf(w: number, h: number): { half: number; aspect: number; px: number } {
  const aspect = Math.round(((w * SIN) / Math.max(1, h)) * 1000) / 1000, half = Math.min(23, Math.max(19.5, 10 * aspect));
  return { half, aspect, px: w / 2 / half };
}
