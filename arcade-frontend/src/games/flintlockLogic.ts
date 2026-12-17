// Flintlock Flags' DOM-free parts (tested in flintlockLogic.test.ts): the arena's heights from the server's grid,
// where the cursor's ray meets the ground, the kill feed's lines, the HUD's numbers and tiles, the scorch-mark ring.

import type { ShopItem } from "./shopLogic";
import { blendById } from "../util";
import { killedLine } from "./killFeed";
import type { TileGrid } from "./commandBarLogic";
import type { TeamCol } from "./hudLogic";

export const TEAM = ["#e0473a", "#3fbf6a"]; // Red, Green: the flag circles, rings and name plates
export const TEAM_NAMES = ["Red", "Green"];

export interface Static {
  arena: string; blurb: string; tile: number; lh: number; wall_h: number; grid: string[]; w: number; h: number;
  bases: [number, number][]; base_r: number; capture_r: number; view: number; teams: string[];
  guns: Record<string, { name: string; desc: string; kind: string; reload: number; range: number }>;
  gadgets: Record<string, { name: string; desc: string; cost: number }>;
  swap_lock: number;
  jump_cd?: number;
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

/** The weapon words for the log's kill line (lower case; docs/art/arcade-hud.md "Kill line text"): guns by name,
 *  blasts by what blew (the server sends bomb, keg or barrel; "gadgets" from an older server). */
export const KILL_WORD: Record<string, string> = { musket: "musket", blunderbuss: "blunderbuss", volley: "volley gun", mortar: "mortar",
  bomb: "powder bomb", keg: "powder keg", barrel: "powder barrel", gadgets: "a blast" };

/** The log's kill line: "Ann killed Bo with musket" (names cut to 12 characters, " (bot)" dropped, plain text: the
 *  HUD writes it with textContent); no killer (a barrel, your own blast): "Bo was blown up". */
export function killLine(e: { by: string | null; v: string; gun: string }, gunName: (g: string) => string): string {
  return killedLine(e.by, e.v, KILL_WORD[e.gun] ?? String(gunName(e.gun) ?? "a blast").toLowerCase(), "was blown up");
}

export function flagLine(e: { e: string; tm: number; who: string | null; by?: number }): string {
  const flag = `${TEAM_NAMES[e.tm]} flag`;
  switch (e.e) {
    case "taken": return `${e.who ?? "?"} took the ${flag}!`;
    case "dropped": return `The ${flag} is down (it goes home in 10 s)`;
    case "returned": return e.who ? `${e.who} returned the ${flag}` : `The ${flag} went home`;
    case "captured": return `${e.who ?? "?"} CAPTURED the ${flag}!`;
    case "new": return `A new ${flag} is in its room`;
    default: return "";
  }
}

/** The message kind of a feed line for you: good news for your team in brass, bad in rust, the rest bone. */
export function feedKind(good: boolean | null): "normal" | "warn" | "good" {
  return good == null ? "normal" : good ? "good" : "warn";
}

/** Whether a flag event is good for team `tm` (null: spectating, or no side). */
export function flagGood(e: { e: string; tm: number; by?: number }, tm: number | null): boolean | null {
  if (tm == null) return null;
  switch (e.e) {
    case "taken": case "dropped": return e.tm !== tm; // their flag moving is good for you
    case "returned": return e.tm === tm;
    case "captured": return (e.by ?? 1 - e.tm) === tm;
    default: return null;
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

/** The gadget bar (feedback d0cc4645, da285863): 6 fixed slots on the keys around WASD, by physical position (`e.code`,
 *  so AZERTY works; owner 2026-12-11 "next to wasd - not 1234"), a 3 x 2 grid: Q E R over F G V (V: C is the Armory;
 *  CTO F2). Each slot holds one gadget you own (copies stack); you arrange them by dragging, and each gadget's slot is
 *  remembered (FS2). Slots are client-only (FS4): the server only ever sees `use <gadget kind>` and checks you hold it.
 *  1-0 and every other key use nothing. */
export const SLOT_CODES = ["KeyQ", "KeyE", "KeyR", "KeyF", "KeyG", "KeyV"];
export const SLOT_HOT = SLOT_CODES.map((c) => c.slice(3)); // Q E R F G V, the tiles' key labels
export const SLOT_COUNT = SLOT_CODES.length;
export type Slots = (string | null)[];
/** gadget id -> its saved slot (0-5) */
export type Prefs = Record<string, number>;
/** v2: 6 slots (F2). A v1 layout (5 slots, the same keys for 0-4) is read once if there is no v2 yet. */
export const PREFS_KEY = "flintlock.slots.v2";
export const PREFS_V1 = "flintlock.slots.v1";
export const PREFS_MAX = 1024; // FS2: at most 1 KB stored

export function emptySlots(): Slots { return Array(SLOT_COUNT).fill(null); }

/** The bar after an inventory update: gadgets at 0 leave their slot; a newly held gadget goes to its saved slot if that
 *  is empty, else to the first empty one (a full bar: it waits, the server refuses a 7th kind anyway). A gadget with no
 *  saved slot keeps the first slot it lands in as its preference [GD5]; `changed` says the prefs need saving. */
export function reconcile(slots: Slots, inv: Record<string, number>, prefs: Prefs): { slots: Slots; prefs: Prefs; changed: boolean } {
  const out: Slots = slots.map((g) => (g && (inv[g] ?? 0) > 0 ? g : null));
  while (out.length < SLOT_COUNT) out.push(null);
  let p = prefs, changed = false;
  for (const [g, n] of Object.entries(inv)) {
    if (!(n > 0) || out.includes(g)) continue;
    const want = p[g];
    const at = want !== undefined && out[want] === null ? want : out.indexOf(null);
    if (at < 0) continue;
    out[at] = g;
    if (want === undefined) { p = { ...p, [g]: at }; changed = true; }
  }
  return { slots: out.slice(0, SLOT_COUNT), prefs: p, changed };
}

/** Slots i and j swapped (a drag from i onto j); the moved gadgets' saved slots follow. */
export function swap(slots: Slots, prefs: Prefs, i: number, j: number): { slots: Slots; prefs: Prefs } {
  if (i === j || i < 0 || j < 0 || i >= SLOT_COUNT || j >= SLOT_COUNT) return { slots, prefs };
  const out = slots.slice();
  [out[i], out[j]] = [out[j], out[i]];
  const p = { ...prefs };
  if (out[i]) p[out[i]!] = i;
  if (out[j]) p[out[j]!] = j;
  return { slots: out, prefs: p };
}

type Store = { getItem(k: string): string | null; setItem(k: string, v: string): void };

/** The saved layout (FS2, F2): one versioned key, at most 1 KB, parsed in try/catch; only known gadget ids with a slot
 *  0-5 survive, one gadget per slot (the first wins). Anything else is ignored: the layout starts empty. With no v2
 *  layout, a v1 one (5 slots: Q E R F G kept on the same keys) is migrated; the next save writes v2. */
export function loadPrefs(store: Store | null | undefined, known: string[]): Prefs {
  try {
    const v2 = store?.getItem(PREFS_KEY);
    const raw = v2 ?? store?.getItem(PREFS_V1);
    const max = v2 != null ? SLOT_COUNT : 5;
    if (!raw || raw.length > PREFS_MAX) return {};
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return {};
    const out: Prefs = {}, used = new Set<number>();
    for (const g of known) {
      const v = Object.prototype.hasOwnProperty.call(obj, g) ? obj[g] : undefined;
      if (Number.isInteger(v) && v >= 0 && v < max && !used.has(v)) { out[g] = v; used.add(v); }
    }
    return out;
  } catch {
    return {};
  }
}

export function savePrefs(store: Store | null | undefined, prefs: Prefs): void {
  try {
    const raw = JSON.stringify(prefs);
    if (raw.length <= PREFS_MAX) store?.setItem(PREFS_KEY, raw);
  } catch { /* private mode / quota: the layout just isn't remembered */ }
}

export const GADGET_ICON: Record<string, string> = { bomb: "💣", tar: "🟤", keg: "🛢️", mantlet: "🛡️", tonic: "🧪" };
export const GUN_ICON: Record<string, string> = { musket: "🎯", blunderbuss: "💥", volley: "⚙️", mortar: "🎆" };
export const POWER_LOOK: Record<string, { color: string; label: string }> = {
  ward: { color: "#69a7ff", label: "Ward (+50 health)" }, fury: { color: "#ff5a4a", label: "Fury (double damage)" },
  haste: { color: "#ffd34a", label: "Haste (faster)" },
};

export type KeyLike = { key: string; code?: string; repeat?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean };

/** The key's name for movement and the popovers: letter keys by physical position (`e.code` KeyW -> "w", so WASD,
 *  B and C sit in the same place on AZERTY), everything else (Space, Escape, arrows) by `e.key`, lower case. */
export function keyName(e: KeyLike): string {
  return e.code && /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : e.key.toLowerCase();
}

/** Which gadget this press uses (null = none): the item in that key's slot (Q E R F G V by `e.code`). A held key uses
 *  one (auto-repeat ignored); modifier combos are ignored. Buying and guns are clicks in the Supplies (B) and Armory
 *  (C) popovers (owner 2026-12-11; C must open the Armory, never swap a gun). */
export function keyAction(e: KeyLike, slots: Slots): { act: "use"; item: string } | null {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || !e.code) return null;
  const i = SLOT_CODES.indexOf(e.code);
  const g = i >= 0 ? slots[i] : null;
  return g ? { act: "use", item: g } : null;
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

/** The jump: recharges JUMP_CD s from landing (the server sends the full cooldown while you're in the air). */
export function jumpVerb(me: { jump?: number; alive: boolean }, jumpCd: number): VerbLook {
  if (!me.alive) return { ready: false, cool: 1, left: "" };
  return verb(me.jump ?? 0, jumpCd);
}

/** G4: the toast for a jump stopped by a higher cliff, at most once per life (the server's "cliff" event). */
export const TOO_HIGH = "Too high to jump up: take a ramp";
export class CliffToast {
  private shown = false;
  /** Call on each of my views (alive or not) and on my "cliff" event; returns the text to toast, or null. */
  alive(alive: boolean) { if (!alive) this.shown = false; }
  cliff(): string | null {
    if (this.shown) return null;
    this.shown = true;
    return TOO_HIGH;
  }
}

/** A Gunner's height above the ground under it, blended between two views like x/y (J9; a missing jz is 0, J8). */
export function blendJz(a: number | undefined, b: number | undefined, t: number): number {
  const x = a ?? 0, y = b ?? 0;
  return x + (y - x) * t;
}

/** Where the scene puts a Gunner's feet: the ground under it plus its jump height. */
export function gunnerFeet(ground: number, jz: number | undefined): number {
  return ground + (jz ?? 0);
}

/** Overlays that ride a Gunner (name plate, carried flag, grace ring) sit at this lift above its drawn feet. */
export const PLATE_LIFT = 92, FLAG_LIFT = 30;
/** The lift above the ground under the body for an overlay `above` its feet: the same ground + jz the model is drawn
 *  at (gunnerFeet), so the gap to the head stays constant through a jump and over a drop (art-director round 2). */
export function overFeet(jz: number | undefined, above: number): number {
  return gunnerFeet(above, jz);
}

/** The Supplies popover's items (shopLogic SHOPS["capture-the-flag"]): gadgets with how many you carry. With all 5
 *  slots full, a gadget you don't hold is greyed out (`full`: the server would refuse it). The tooltip names the key
 *  it is on, or where a buy will go. */
export function flintSupplyItems(st: Static, me: { inv: Record<string, number> }, slots: Slots = emptySlots(), prefs: Prefs = {}): ShopItem[] {
  const full = slots.every((g) => g);
  return Object.entries(st.gadgets).map(([k, g]) => {
    const at = slots.indexOf(k), want = prefs[k];
    const where = at >= 0 ? `Use with ${SLOT_HOT[at]}.`
      : full ? "" : want !== undefined && !slots[want] ? `Goes in slot ${SLOT_HOT[want]}.` : "Goes in the next free slot.";
    return { key: k, label: g.name, level: 0, max: 99, cost: g.cost, unit: " coins", badge: `x${me.inv[k] ?? 0}`,
      full: full && at < 0, about: where ? `${g.desc} ${where}` : g.desc };
  });
}

/** The Armory popover's items (shopLogic SHOPS["capture-the-flag-armory"]): the guns, free; the one in hand is "held". A gun
 *  swapped in is ready at once (owner 2026-12-14: no swap cooldown). */
export function flintArmoryItems(st: Static, me: { gun: string }): ShopItem[] {
  return Object.entries(st.guns).map(([k, g]) => ({
    key: k, label: g.name, level: 0, max: 1, cost: 0, held: me.gun === k, badge: "",
    about: st.swap_lock > 0 ? `${g.desc} Swapping at your base takes ${st.swap_lock} s to unpack; picked while dead, none.` : `${g.desc} Ready to fire as soon as you swap.`,
  }));
}

/** A promise that rejects after `ms` (the Gunner art's load gate: a stuck download ends in an error, never a hang). */
export function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what}: timed out after ${ms / 1000} s`)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/** Gunners between two views (feedback d09785f7, CTO FD4): positions and aim blend by id, but an entry that changed
 *  between alive and dead (a respawn moves the body to the spawn) snaps to the newer view: no glide across the map. */
export function blendGunners<P extends { id: string; x: number; y: number; a: number; dead?: number }>(a: P[], b: P[], t: number): P[] {
  const prev = new Map(a.map((p) => [p.id, p]));
  const out = blendById(a, b, t, (p) => p.id, (p) => p.a, (p, v) => { p.a = v; });
  for (let i = 0; i < out.length; i++) {
    const q = prev.get(b[i].id);
    if (q && !!q.dead !== !!b[i].dead) out[i] = b[i];
  }
  return out;
}

/** World units a Gunner moved between two views, for the run latch: 0 across a death or a respawn (FD4: no run clip
 *  from the jump to the spawn) and for a body. */
export function moveStep(q?: { x: number; y: number; dead?: number }, nb?: { x: number; y: number; dead?: number }): number {
  if (!q || !nb || q.dead || nb.dead) return 0;
  return Math.hypot(nb.x - q.x, nb.y - q.y);
}

/** The legs' move-vs-aim angle (rad, +PI/2 = the Gunner's right; flintlockAnim dirWeights) from the motion between two
 *  views and the aim `a`, or undefined when it hardly moved (keep the last one). */
export function moveRel(q: { x: number; y: number; dead?: number } | undefined, nb: { x: number; y: number; dead?: number } | undefined,
  a: number): number | undefined {
  if (!q || !nb || q.dead || nb.dead || Math.hypot(nb.x - q.x, nb.y - q.y) <= MoveLatch.MIN_STEP) return undefined;
  const r = Math.atan2(nb.y - q.y, nb.x - q.x) - a;
  return Math.atan2(Math.sin(r), Math.cos(r));
}

/** What a `p` entry shows over and on the Gunner: a body (`dead: 1`, d09785f7) has no name plate or health bar, no
 *  flag on its back, no shield ring and no firing (FD2 sends none of it). */
export function bodyLook(p: { dead?: number; fl?: number }): { plate: boolean; carry: number } {
  return p.dead ? { plate: false, carry: -1 } : { plate: true, carry: p.fl ?? -1 };
}

/** The bottom panel's tile grids (docs/art/arcade-hud.md "Capture the Flag bottom panel"): 70 px tiles, the actions
 *  2x2 at the left edge (Fire, Jump / Supplies, Armory), the inventory 3x2 at the right edge (Q E R / F G V). */
export const FF_ACTIONS: TileGrid = { cols: 2, rows: 2, tile: 70 };
export const FF_INVENTORY: TileGrid = { cols: 3, rows: 2, tile: 70 };

/** A board entry from the server (a: alive, f: carrying a flag; older servers send neither). */
export type BoardEntry = { id: string; n: string; tm: number; k: number; d: number; st?: number; c?: number; a?: number; f?: number };

/** The team board (D9): one column per team, its captures in the head, players sorted by kills then deaths. */
export function teamBoard(board: readonly BoardEntry[], score: readonly number[], me: string | undefined): TeamCol[] {
  return TEAM_NAMES.map((name, tm) => ({
    name, color: TEAM[tm], score: score?.[tm] ?? 0,
    rows: board.filter((p) => p.tm === tm).sort((a, b) => b.k - a.k || a.d - b.d)
      .map((p) => ({ name: p.n, color: TEAM[tm], score: `${p.k}/${p.d}`, me: p.id === me, flag: !!p.f, dead: p.a === 0 })),
  }));
}

/** A name too wide for a 70 px tile (nameFits, NAME_W 58) gets a shorter tile label; the full name stays in the
 *  description and the shops (docs/art/arcade-hud.md "Inventory"). */
const TILE_LABELS: Record<string, string> = { Blunderbuss: "Blunder- buss" };
export const tileLabel = (name: string) => TILE_LABELS[name] ?? name;
