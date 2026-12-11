// Flintlock Flags' DOM-free parts (tested in flintlockLogic.test.ts): the arena's heights from the server's grid,
// where the cursor's ray meets the ground, the kill feed's lines, the HUD's numbers and tiles, the scorch-mark ring.

import type { ShopItem } from "./shopLogic";

export const TEAM = ["#e0473a", "#3fbf6a"]; // Red, Green: the flag circles, rings and name plates
export const TEAM_NAMES = ["Red", "Green"];

export interface Static {
  arena: string; blurb: string; tile: number; lh: number; wall_h: number; grid: string[]; w: number; h: number;
  bases: [number, number][]; base_r: number; capture_r: number; view: number; teams: string[];
  guns: Record<string, { name: string; desc: string; kind: string; reload: number; range: number }>;
  gadgets: Record<string, { name: string; desc: string; cost: number }>;
  swap_lock: number;
  roll_cd?: number;
}

/** A tile's level: 0/1/2, ramps half-way, walls null (as the server's tile_height). */
export function tileLevel(ch: string): number | null {
  if (ch === "#") return null;
  if (ch === "a") return 0.5;
  if (ch === "b") return 1.5;
  const n = Number(ch);
  return Number.isFinite(n) ? n : 0;
}

export class Heights {
  readonly cols: number;
  readonly rows: number;
  private lv: (number | null)[][];
  constructor(readonly grid: string[], readonly tile: number, readonly lh: number, readonly wallH: number) {
    this.rows = grid.length;
    this.cols = grid[0]?.length ?? 0;
    this.lv = grid.map((r) => [...r].map(tileLevel));
  }
  levelAt(cx: number, cy: number): number | null {
    if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return null;
    return this.lv[cy][cx];
  }
  level(x: number, y: number): number | null {
    return this.levelAt(Math.floor(x / this.tile), Math.floor(y / this.tile));
  }
  /** Ground height under a world point (walls: their full height, as the server). */
  ground(x: number, y: number): number {
    const l = this.level(x, y);
    return l === null ? this.wallH : l * this.lh;
  }
  /** Is this edge of tile (cx, cy) a cliff (a drop of a whole level or more, not a ramp)? Railings go there. */
  cliff(cx: number, cy: number, dx: number, dy: number): boolean {
    const a = this.levelAt(cx, cy), b = this.levelAt(cx + dx, cy + dy);
    return a !== null && b !== null && a - b >= 0.99;
  }
}

/** A tile's box: its top is exactly the ground height (level 0 too: a thin slab sunk below 0, so nothing at ground
 *  level is buried in the floor); walls are drawn `wallDraw` tall. */
export function tileBox(lv: number | null, lh: number, wallDraw: number): { top: number; h: number } {
  const top = lv === null ? wallDraw : lv * lh;
  return { top, h: top + 4 };
}

export type V3 = { x: number; y: number; z: number };

/** Where a ray (three.js axes: y up; world x = x, world y = z) first meets the ground, walls drawn `wallDraw` tall.
 *  Marches down from the top of the tallest thing; returns world {x, y} or null if it misses the arena. */
export function rayGround(o: V3, d: V3, hs: Heights, wallDraw: number, step = 6): { x: number; y: number } | null {
  if (d.y >= 0) return null;
  const top = Math.max(wallDraw, 2 * hs.lh) + 1;
  let t = o.y > top ? (o.y - top) / -d.y : 0;
  const end = (o.y + 1) / -d.y; // past y = -1
  for (; t <= end; t += step) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
    const l = hs.level(x, z);
    const g = l === null ? wallDraw : l * hs.lh;
    if (y <= g) return { x, y: z };
  }
  const t0 = o.y / -d.y;
  return { x: o.x + d.x * t0, y: o.z + d.z * t0 };
}

/** A kill feed line, as the genre's: the killer with their streak in brackets, the victim, the bounty paid. */
export interface FeedLine { html: string; t0: number }
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const who = (name: string, team: number) => `<b style="color:${TEAM[team] ?? "#ddd"}">${esc(name)}</b>`;

export function killLine(e: { by: string | null; kt: number; v: string; vt: number; b: number; pay: number; gun: string },
  gunName: (g: string) => string): string {
  if (!e.by) return `${who(e.v, e.vt)} was blown up`;
  const bounty = e.b > 0 ? ` <span class="ff-bounty">[${e.b}] +${e.pay}</span>` : ` <span class="ff-pay">+${e.pay}</span>`;
  return `${who(e.by, e.kt)} <span class="ff-gun">${esc(gunName(e.gun))}</span> ${who(e.v, e.vt)}${bounty}`;
}

export function flagLine(e: { e: string; tm: number; who: string | null; by?: number }): string {
  const flag = `<b style="color:${TEAM[e.tm]}">${TEAM_NAMES[e.tm]}</b> flag`;
  switch (e.e) {
    case "taken": return `${who(e.who ?? "?", 1 - e.tm)} took the ${flag}!`;
    case "dropped": return `The ${flag} is down (it goes home in 10 s)`;
    case "returned": return e.who ? `${who(e.who, e.tm)} returned the ${flag}` : `The ${flag} went home`;
    case "captured": return `${who(e.who ?? "?", e.by ?? 1 - e.tm)} CAPTURED the ${flag}!`;
    case "new": return `A new ${flag} is in its room`;
    default: return "";
  }
}

export function fmtClock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** The HUD's gun line: ready, reloading (seconds left) or locked after a swap. */
export function gunState(me: { cd: number; lock: number; burst: number; gun: string }, gunName: string): string {
  if (me.lock > 0) return `${gunName}: unpacking (${me.lock.toFixed(1)} s)`;
  if (me.burst > 0) return `${gunName}: cranking (${me.burst})`;
  if (me.cd > 0) return `${gunName}: reloading (${me.cd.toFixed(1)} s)`;
  return `${gunName}: ready`;
}

export const GADGET_KEYS = ["1", "2", "3", "4", "5"]; // use
export const BUY_KEYS = ["6", "7", "8", "9", "0"]; // buy (at your base)
export const GUN_KEYS = ["z", "x", "c", "v"]; // swap (at your base)
export const GADGET_ICON: Record<string, string> = { bomb: "💣", tar: "🟤", keg: "🛢️", mantlet: "🛡️", tonic: "🧪" };
export const GUN_ICON: Record<string, string> = { musket: "🎯", blunderbuss: "💥", volley: "⚙️", mortar: "🎆" };
export const POWER_LOOK: Record<string, { color: string; label: string }> = {
  ward: { color: "#69a7ff", label: "Ward (+50 health)" }, fury: { color: "#ff5a4a", label: "Fury (double damage)" },
  haste: { color: "#ffd34a", label: "Haste (faster)" },
};

/** Which key does what this press (null = not ours). In base the buy and gun keys work too. */
export function keyAction(k: string, order: { gadgets: string[]; guns: string[] }):
  { act: "use" | "buy"; item: string } | { act: "gun"; gun: string } | null {
  const u = GADGET_KEYS.indexOf(k);
  if (u >= 0 && order.gadgets[u]) return { act: "use", item: order.gadgets[u] };
  const b = BUY_KEYS.indexOf(k);
  if (b >= 0 && order.gadgets[b]) return { act: "buy", item: order.gadgets[b] };
  const g = GUN_KEYS.indexOf(k);
  if (g >= 0 && order.guns[g]) return { act: "gun", gun: order.guns[g] };
  return null;
}

/** Scorch marks stay on the floor (the genre's look); the oldest go first past the cap. */
export class Ring<T> {
  readonly items: T[] = [];
  constructor(readonly cap: number) {}
  push(v: T): T | undefined {
    this.items.push(v);
    return this.items.length > this.cap ? this.items.shift() : undefined;
  }
}

/** Run or stand, per Gunner, steady from frame to frame (owner 2026-12-11: "my character chitters, it looks like it's
 *  vibrating"): moving is judged from the step between the two snapshots being drawn (not the blended point, which
 *  starts each snapshot interval on top of the older one), and holds HOLD_MS after the last step so the run clip is
 *  never restarted between two views. */
export class MoveLatch {
  static HOLD_MS = 200;
  static MIN_STEP = 1; // world units between two views (15 Hz) that count as moving
  private until = new Map<string | number, number>();
  moving(id: string | number, step: number, now: number): boolean {
    if (step > MoveLatch.MIN_STEP) this.until.set(id, now + MoveLatch.HOLD_MS);
    return (this.until.get(id) ?? -Infinity) > now;
  }
}

/** A main verb's big button (owner 2026-12-11: "your main verbs need big buttons": green when ready, grey while it
 *  recharges). cool: the part still to recharge, 1 = just used .. 0 = ready; left: seconds to go ("" when ready). */
export type VerbLook = { ready: boolean; cool: number; left: string };

function verb(left: number, total: number): VerbLook {
  if (left <= 0) return { ready: true, cool: 0, left: "" };
  return { ready: false, cool: Math.max(0, Math.min(1, left / (total || left))), left: `${left.toFixed(1)}s` };
}

/** The main gun: unpacking after a swap, cranking a burst, or reloading; else ready. Dead: not ready. */
export function gunVerb(me: { cd: number; lock: number; burst: number; rl: number; alive: boolean }, swapLock: number): VerbLook {
  if (!me.alive) return { ready: false, cool: 1, left: "" };
  if (me.lock > 0) return verb(me.lock, swapLock);
  if (me.burst > 0) return { ready: true, cool: 0, left: "" }; // firing a burst: still going
  return verb(me.cd, me.rl);
}

export function rollVerb(me: { roll: number; alive: boolean }, rollCd: number): VerbLook {
  if (!me.alive) return { ready: false, cool: 1, left: "" };
  return verb(me.roll, rollCd);
}

/** The base shop popover's items (shopLogic SHOPS["capture-the-flag"]): gadgets with how many you carry, and the
 *  armory's guns (free; the one in hand is "held"). */
export function flintShopItems(st: Static, me: { inv: Record<string, number>; gun: string }): ShopItem[] {
  const gadgets = Object.entries(st.gadgets).map(([k, g], i) => ({
    key: k, label: g.name, hot: BUY_KEYS[i], level: 0, max: 99, cost: g.cost, unit: " coins",
    badge: `x${me.inv[k] ?? 0}`, about: g.desc,
  }));
  const guns = Object.entries(st.guns).map(([k, g], i) => ({
    key: k, label: g.name, hot: GUN_KEYS[i]?.toUpperCase(), level: 0, max: 1, cost: 0, held: me.gun === k, badge: "",
    about: `${g.desc} Swapping takes ${st.swap_lock} s to unpack.`,
  }));
  return [...gadgets, ...guns];
}

/** A promise that rejects after `ms` (the Gunner art's load gate: a stuck download ends in an error, never a hang). */
export function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what}: timed out after ${ms / 1000} s`)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}
