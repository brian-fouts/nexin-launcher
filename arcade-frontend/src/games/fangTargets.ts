// Of Fire and Fang, standing targets on the client (docs/arcade/of-fire-and-fang.md "Numbers (ST)", docs/tech ST-R11 to R16;
// step 33): a person says once how much of a thing the village should keep. Pure, no DOM: the ten rows and what each shows,
// the presses that wait to be sent, the lines in the message column, the popover's shape (fangTargetPanel.ts draws it).
// Humans only, and only once the server sent a `tg` (an older one never does): until then there is no button and no key.
import { edgeWidth, type Village } from "./fangVillage";

export const VILLAGE_KEY = "u";
export const ON_IT = 1, NOBODY = 2;
/** The ten kinds in the act's and the wire's order (fang_targets.LIGHTS ... SIZE), which is also the order they are filled in.
 *  `crop`: the picture's own content inside its frame of the Build atlas [x, y, w, h], so it is whole and as big as 32 px allow. */
export const ROWS = [
  { key: "lights", label: "Lights", frame: "brazier", step: 1, crop: [51, 30, 58, 124] },
  { key: "bow", label: "Bows", frame: "arm-bow", step: 1, crop: [9, 6, 142, 148] },
  { key: "sword", label: "Swords", frame: "arm-sword", step: 1, crop: [10, 6, 140, 148] },
  { key: "axe", label: "Axes", frame: "arm-axe", step: 1, crop: [6, 22, 148, 116] },
  { key: "pike", label: "Pikes", frame: "arm-pike", step: 1, crop: [10, 6, 140, 148] },
  { key: "food", label: "Food", frame: "food", step: 20, crop: [6, 28, 148, 104] },
  { key: "water", label: "Water", frame: "water", step: 20, crop: [32, 6, 96, 148] },
  { key: "wood", label: "Wood", frame: "fang-wood", step: 20, crop: [7, 18, 147, 124] },
  { key: "stone", label: "Stone", frame: "fang-stone", step: 10, crop: [6, 18, 147, 122] },
  { key: "size", label: "Village size", frame: "portrait-worker", step: 1, crop: [0, 0, 128, 128] },
] as const;
/** The button's picture, cut the same way. */
export const BUTTON_FRAME = "ord-village", BUTTON_CROP = [6, 25, 148, 110] as const;
export const isArm = (k: number) => k >= BOW && k <= PIKE;
const LIGHTS = 0, BOW = 1, PIKE = 4, FOOD = 5, WATER = 6, WOOD = 7, STONE = 8, SIZE = 9;
const GOODS = ["food", "water", "wood", "stone"] as const;
/** Why a target isn't met, by the wire's code (0: it is). */
export const REASONS = ["", "on it", "no free villager", "no wood to spare", "no stone to spare", "food and water come first", "waits for dawn", "too few gatherers left",
  "village is full", "no storehouse", "nothing left to gather", "the forge is making them",
  "too little water comes in", "too little food comes in", "the land feeds no more", "the plan is built first"] as const;
/** The reason in words, for kind `k` with `free` free villagers. Nobody to send while there are free ones: they are filling other
 *  targets. Food waits for water, water for food; every other kind for both. */
export const reasonOf = (k: number, code: number, free: number): string =>
  code === NOBODY && free > 0 ? "busy on other targets" : code === 5 && k === FOOD ? "water comes first" : code === 5 && k === WATER ? "food comes first" : REASONS[code] ?? "";
/** All is well, it only takes time; the others say that something is missing. */
const CALM: ReadonlySet<number> = new Set([ON_IT, 6, 11, 15]);

/** What this side knows of the village, for the numbers now: `vc` [free workers, bows, swords, axes, pikes, lights], `r`, and the
 *  finished watchtowers it remembers. */
export interface Known { vc: readonly number[] | null; v: Village | null; towers: number }
export function countOf(k: number, o: Known): number | null {
  if (k <= PIKE) return o.vc?.[k === LIGHTS ? 5 : k] ?? null;
  return !o.v ? null : k === SIZE ? o.v.alive + o.v.settlers : o.v.stock[GOODS[k - FOOD]];
}
/** The most a target may ask for (fang_targets.target_cap). */
export const capOf = (k: number, o: Known): number => (k === LIGHTS ? 1 : k === STONE ? 200 : k >= FOOD && k <= WOOD ? 400 : o.v?.cap ?? 0);
/** What the first press of + asks for: a number that makes sense at once. */
export function firstOf(k: number, o: Known): number {
  const now = countOf(k, o) ?? 0, dawn = Math.max(20, Math.ceil(((o.v?.people ?? 0) * 2) / 20) * 20);
  const n = k === LIGHTS ? 1 : k === BOW ? Math.max(now + 1, o.towers) : k === FOOD || k === WATER ? dawn : k === WOOD ? 60 : k === STONE ? 20 : now + 1;
  return Math.min(n, capOf(k, o));
}
/** The number after one press (dir 1 or -1); under the lowest step the target is off (0). */
export const nextOf = (k: number, was: number, dir: number, o: Known): number =>
  (!was ? dir > 0 ? firstOf(k, o) : 0 : Math.max(0, Math.min(capOf(k, o), was + dir * ROWS[k].step)));

/** One run of presses is one act, SEND_MS after the last one (ST-R15). Acts leave GAP_MS apart: the server takes four orders a
 *  second from a player and drops the rest without a word. An answer is waited for ANSWER_MS: `tg` comes once a second at most. */
export const SEND_MS = 400, GAP_MS = 300, ANSWER_MS = 1500;
export interface RowView { on: boolean; now: string; want: string; why: string; calm: boolean; minus: boolean; plus: boolean }
/** The village's targets as the server last told them, and this player's own presses on top until they are answered. */
export class Targets {
  /** k -> [the number, why it isn't met]; null until the server sent one. */
  tg: Map<number, readonly [number, number]> | null = null;
  vc: readonly number[] | null = null;
  private mine = new Map<number, { n: number; at: number; sent: number | null }>();
  /** k -> the number last sent and when, until the server says it back or ANSWER_MS: its last word may be older than that. */
  private asked = new Map<number, { n: number; at: number }>();
  private lastSent = -Infinity;

  /** One view. `human`: this client plays on the humans' side; else nothing is kept, whatever the view holds. */
  take(g: { tg?: unknown; vc?: unknown }, human: boolean) {
    if (!human) { this.tg = this.vc = null; this.mine.clear(); this.asked.clear(); return; }
    if (Array.isArray(g.vc)) this.vc = g.vc;
    if (!Array.isArray(g.tg)) return;
    this.tg = new Map();
    for (let i = 0; i + 2 < g.tg.length; i += 3) if (ROWS[g.tg[i]]) this.tg.set(g.tg[i], [Number(g.tg[i + 1]) || 0, Number(g.tg[i + 2]) || 0]);
    for (const [k, a] of this.asked) if (this.told(k) === a.n) this.asked.delete(k);
    for (const [k, m] of this.mine) if (m.sent !== null && this.told(k) === m.n) this.mine.delete(k);
  }
  private told(k: number) { return this.tg?.get(k)?.[0] ?? 0; }
  wanted(k: number) { return this.mine.get(k)?.n ?? this.told(k); }
  get none() { return ROWS.every((_, k) => !this.wanted(k)); }
  /** Whether a press still waits (the frame looks no further when not). */
  get busy() { return this.mine.size > 0; }

  press(k: number, dir: number, o: Known, now: number) {
    const was = this.wanted(k), n = k === LIGHTS ? (was ? 0 : 1) : nextOf(k, was, dir, o);
    if (n !== was) this.mine.set(k, { n, at: now + SEND_MS, sent: null });
  }
  /** The popover shut: what waits goes now. */
  flush() { for (const m of this.mine.values()) if (m.sent === null) m.at = -Infinity; }
  step(now: number, send: (m: { t: "target"; k: number; n: number }) => void) {
    for (const [k, a] of this.asked) if (now - a.at >= ANSWER_MS) this.asked.delete(k);
    for (const [k, m] of this.mine) {
      if (m.sent !== null) { if (now - m.sent >= ANSWER_MS) this.mine.delete(k); continue; }
      if (now < m.at) continue;
      if (m.n === (this.asked.get(k)?.n ?? this.told(k))) { this.mine.delete(k); continue; } // there and back
      if (now - this.lastSent < GAP_MS) continue;
      this.lastSent = m.sent = now;
      this.asked.set(k, { n: m.n, at: now });
      send({ t: "target", k, n: m.n });
    }
  }

  /** What row k shows. Lights: the server tells how many are lit, not of how many (fallen ones count too). */
  row(k: number, o: Known): RowView {
    const n = this.wanted(k), now = countOf(k, o);
    if (!n) return { on: false, now: "", want: "–", why: k === LIGHTS || now === null ? "" : `${now} now`, calm: true, minus: false, plus: capOf(k, o) > 0 };
    const code = this.tg?.get(k)?.[1] ?? ON_IT, short = k === LIGHTS || now === null || now < n;
    return { on: true, now: now === null || k === LIGHTS ? "" : `${now} of `, want: k !== LIGHTS ? `${n}` : now === null ? "on" : `${now} lit`,
      why: short ? reasonOf(k, code, o.vc?.[0] ?? 0) : "", calm: CALM.has(code), minus: true, plus: k === LIGHTS || n < capOf(k, o) };
  }
}

// ------------------------------------------------------------------------------------------------ the message column
export const VILLAGE_TIP = "Village (U): set a number, the village keeps it.";
/** fx "tgset" {n: who, i: the kind, a: before, b: now}, to the whole team: "Ana set bows 4 → 6". A name is text, whatever is in it. */
export function editLine(e: { n?: unknown; i?: unknown; a?: unknown; b?: unknown }): string | null {
  const r = ROWS[e.i as number], a = Number(e.a) || 0, b = Number(e.b) || 0;
  if (!r) return null;
  const who = typeof e.n === "string" && e.n ? e.n : "Somebody", what = r.label.toLowerCase();
  if (e.i === LIGHTS) return `${who} set lights to ${b ? "on" : "off"}`;
  return !b ? `${who} stopped ${what}` : a ? `${who} set ${what} ${a} → ${b}` : `${who} set ${what} to ${b}`;
}
/** What to do about a reason; "" where nothing helps. `on`: whether a target is on. */
function helpOf(k: number, code: number, free: number, on: (k: number) => boolean): string {
  switch (code) {
    case NOBODY: return free > 0 ? "Set Village size higher." : "Pick one you gave a job, then Free (Z).";
    case 3: return on(WOOD) ? "Set Wood higher." : "Set Wood to get more.";
    case 4: return on(STONE) ? "Set Stone higher." : "Set Stone to get more.";
    case 5: return k === FOOD ? "Send more for water." : k === WATER ? "Send more for food." : "Send more for food or water.";
    case 7: return "Set Village size higher.";
    case 9: return "Build one (B).";
    case 10: return k === FOOD ? "The berries grow back at dawn." : "";
    case 12: return "Send more for water.";
    case 13: return "Send more for food.";
    default: return "";
  }
}
/** fx "tgwait" {i, a: there are, b: wanted, c: why}, to the one who set it: "Bows 3 of 4: no wood to spare. Set Wood to get more."
 *  `free`: the free villagers there are. */
export function waitLine(e: { i?: unknown; a?: unknown; b?: unknown; c?: unknown }, free = 0, on: (k: number) => boolean = () => false): string | null {
  const k = e.i as number, r = ROWS[k], why = reasonOf(k, e.c as number, free);
  if (!r || !why) return null;
  const help = helpOf(k, e.c as number, free, on);
  return `${r.label} ${Number(e.a) || 0} of ${Number(e.b) || 0}: ${why}${help ? `. ${help}` : ""}`;
}
/** Both kinds of line, one after the other: up to two edits a second reach a column that shows one line. Each stands for its
 *  `read` ms while more wait; of one `key` (a player and a kind) only the last is kept. */
export const EDIT_READ_MS = 1800, WAIT_READ_MS = 5000;
export class TargetLines {
  private queue: { key: string; text: string; read: number }[] = [];
  private free = -Infinity;
  add(key: string, text: string | null, read: number) {
    if (!text) return;
    this.queue = this.queue.filter((q) => q.key !== key);
    this.queue.push({ key, text, read });
  }
  get waiting() { return this.queue.length > 0; }
  /** The next line when its turn has come. `taken`: the village's other news stands there. */
  next(now: number, taken: boolean): string | null {
    if (!this.queue.length || taken || now < this.free) return null;
    const q = this.queue.shift()!;
    this.free = now + q.read;
    return q.text;
  }
}
/** When the tip comes: the second time you arm by hand or buy a settler, never before day 2; at the latest on day 3, a minute
 *  after dawn. (Not once a target is on or the popover was opened: fang.ts.) */
export const tipDue = (h: { acts: number; day: number; phase: string; sinceDawn: number; f: number }): boolean =>
  h.day >= 2 && h.acts >= 2 || h.day > 3 || h.day === 3 && h.phase === "day" && h.sinceDawn >= 60 * h.f;

// ------------------------------------------------------------------------------------------------ the popover's shape
/** hud.css .fang-village has the same numbers: a row, the head, the foot line with its gap, the frame round it all. */
export const ROW_PX = 44, HEAD_PX = 30, FOOT_PX = 24, EDGE_PX = 28, LOW_ROOM = 310;
export interface PanelShape { cols: 1 | 2; width: number; low: boolean; bottom: number; list: number | null }
/** In a play view of `w` x `h` px over a bottom panel of `bottomH`. Two columns from 700 px. In a window too low for the normal
 *  place it stands on the window's bottom edge, over the status box and the tiles, and leaves the message column free. `list`:
 *  the list's height where it scrolls, cut in the middle of a row; null: all ten rows show. */
export function panelShape(w: number, h: number, bottomH: number): PanelShape {
  const cols = w >= 700 ? 2 : 1, low = h < LOW_ROOM, all = (10 / cols) * ROW_PX;
  const width = cols === 1 ? Math.min(370, w - 12) : low ? edgeWidth(w) : 640;
  const chrome = low ? ROW_PX + 4 : HEAD_PX + (cols === 1 ? 2 : 0) + FOOT_PX + EDGE_PX; // low: the foot line is in the head, 2 px of rim
  const room = (low ? h + bottomH - 2 : h - 12) - chrome;
  return { cols, width, low, bottom: low ? Math.max(2, Math.min(6, room + 2 - all)) : bottomH + 8,
    list: room >= all ? null : (Math.max(1, Math.floor(room / ROW_PX - 0.5)) + 0.5) * ROW_PX };
}
