// The DOM-free part of the shared arcade HUD (hud.ts; owner 2026-12-08: "There should be a consistent HUD across all of
// the games. This is where the details about selected unit(s) will go"; "a resources indicator at the top of the
// screen. For now it'll just be coins, but in the future there may be more so leave room to expand"; "the S key should
// clear the command queue and make the selected units stop moving"; "if the game world is larger than 1 screen, then I
// should be able to choose my camera mode (follow or manual)").

/** One counter on the top resource bar. `key` fixes its slot (coins first); `rate` is a small "+3/s" after it. */
/** `sprite`: a picture from an atlas instead of the text icon (CSS background numbers, e.g. from shopLogic.spriteCss). */
export interface ResourceSprite { image: string; size: string; pos: string }
// `svg`: a game's own inline SVG icon (a trusted constant, never player text), drawn instead of the text icon
export interface Resource { key: string; icon: string; value: number | string; rate?: string; title?: string; sprite?: ResourceSprite; svg?: string }

/** Slot order on the top bar: coins always first, more resource kinds slot in after it (room to expand). */
export const RESOURCE_ORDER = ["coins", "wood", "stone", "iron", "mana"];
/** Most counters the bar holds (resources first, then a game's own counters). */
export const MAX_RESOURCES = 6;

/** The bar's counters in slot order: known resources by RESOURCE_ORDER, then the rest as given; at most MAX_RESOURCES. */
export function resourceSlots(list: Resource[]): Resource[] {
  const rank = (r: Resource) => { const i = RESOURCE_ORDER.indexOf(r.key); return i < 0 ? RESOURCE_ORDER.length : i; };
  return list.map((r, i) => ({ r, i })).sort((a, b) => rank(a.r) - rank(b.r) || a.i - b.i).map((x) => x.r).slice(0, MAX_RESOURCES);
}

/** A counter's text: 950 -> "950", 12_500 -> "12.5k", 3_000_000 -> "3M". */
export function fmtAmount(v: number | string): string {
  if (typeof v === "string") return v;
  const a = Math.abs(v), s = v < 0 ? "-" : "";
  if (a < 10_000) return s + String(Math.floor(a));
  if (a < 1_000_000) return s + trim(a / 1000) + "k";
  return s + trim(a / 1_000_000) + "M";
}
const trim = (x: number) => (x >= 100 ? String(Math.floor(x)) : String(Math.floor(x * 10) / 10));

/** The bottom panel's details for the selection (or for you, in games where you are the one unit). */
/** A status row: label, value, and an optional value tint (Fang step 7: "moss" Hidden, "rust" Visible). */
export type SelRow = [string, string] | [string, string, "moss" | "rust"];
export interface Selection { title: string; text?: string; rows?: SelRow[]; hint?: string;
  /** A respawn countdown (seconds, shown as given): a rust "Respawn" label and a bone number (art brief: status). */
  respawn?: string;
  /** A row right under the title, whatever else is cut (Fang: "Firelight 12 of 34"). */
  lead?: [string, string];
  /** A fixed plate with a state (Fang's vampire: hidden or not): svg markup of the game's own, a word, its tone. */
  plate?: { svg: string; word: string; tone: "moss" | "rust" };
  /** A state line in brass (Flintlock: "You have the flag: bring it home!", "Protected 3"). */
  banner?: string;
  /** Fang's villager skills: always five rows of a glyph (svg markup of the game's own), a name and a percent; a shorter
   *  list leaves the rest blank, so nothing moves. `marks`: the percents marked on each bar. */
  bars?: { list: { svg: string; label: string; pct: number }[]; rows: number; marks: number[] };
  /** Watching someone: the title shows dim (art brief). */
  watching?: boolean }

/** What the 2-line status strip (log games: hud.css shows the first two lines, the respawn countdown first) clips
 *  of a selection's instructions: `cue` = the banner ("U: shop"), `hint` = the hint line. Empty when shown. */
export function stripOverflow(s: Selection | null): { cue: string; hint: string } {
  if (!s || s.watching) return { cue: "", hint: "" };
  const second = s.respawn ?? s.banner ?? s.text ?? (s.rows?.length ? s.rows[0] : undefined) ?? s.hint;
  return { cue: s.banner && second !== s.banner ? s.banner : "", hint: s.hint && second !== s.hint ? s.hint : "" };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);

/** The selection panel's markup (all text escaped). */
export function selectionHtml(s: Selection | null): string {
  if (!s) return "";
  const rows = (s.rows ?? []).map(([k, v, tone]) => `<div class="hud-sel-row"><span>${esc(k)}</span><b${tone ? ` data-tone="${tone}"` : ""}>${esc(v)}</b></div>`).join("");
  const text = s.text ? `<div class="hud-sel-text">${esc(s.text)}</div>` : "";
  const respawn = s.respawn ? `<div class="hud-sel-respawn"><span>Respawn</span><b>${esc(s.respawn)}</b></div>` : "";
  const banner = s.banner ? `<div class="hud-sel-banner">${esc(s.banner)}</div>` : "";
  const bars = s.bars ? Array.from({ length: s.bars.rows }, (_, i) => s.bars!.list[i]).map((b) => b
    ? `<div class="hud-sel-bar"><i>${b.svg}</i><span>${esc(b.label)}</span><u><s style="width:${b.pct}%"></s>${s.bars!.marks.map((m) => `<em style="left:${m}%"></em>`).join("")}</u><b>${b.pct}</b></div>`
    : `<div class="hud-sel-bar"></div>`).join("") : "";
  const lead = s.lead ? `<div class="hud-sel-row"><span>${esc(s.lead[0])}</span><b>${esc(s.lead[1])}</b></div>` : "";
  const plate = s.plate ? `<div class="hud-sel-plate" data-tone="${s.plate.tone}">${s.plate.svg}<b>${esc(s.plate.word)}</b></div>` : "";
  return `<div class="hud-sel-title${s.watching ? " dim" : ""}">${esc(s.title)}</div>${plate}${lead}${respawn}${banner}${text}${bars}${rows}` +
    `${s.hint ? `<div class="hud-sel-hint">${esc(s.hint)}</div>` : ""}`;
}

// ------------------------------------------------------------------------------------------------ camera mode
export type CameraMode = "follow" | "manual";
/** The camera mode hotkey (every game with a world bigger than one screen). */
export const CAMERA_KEY = "c";
/** The stop hotkey (clears the command queue; units still answer aggro). */
export const STOP_KEY = "s";
/** The Stop hotkey a game uses: its own (Chonk: X, its S walks down) or the default S. */
export const stopKeyOf = (own?: string) => (own ?? STOP_KEY).toLowerCase();
/** The camera toggle's key: CAMERA_KEY (C) unless the game needs C for something else (Skimmer Skirmish: V). */
export const cameraKeyOf = (own?: string) => (own ?? CAMERA_KEY).toLowerCase();

export const nextCameraMode = (m: CameraMode): CameraMode => (m === "follow" ? "manual" : "follow");
export const cameraLabel = (m: CameraMode) => (m === "follow" ? "Camera: Follow" : "Camera: Manual");

/** True when a `W` x `H` world drawn at `s` px a unit doesn't fit a `vw` x `vh` view: then the camera toggle shows. */
export function worldBiggerThanScreen(W: number, H: number, s: number, vw: number, vh: number): boolean {
  return W * s > vw + 0.5 || H * s > vh + 0.5;
}

// ------------------------------------------------------------------------------------------------ first-afford tip
export interface Storage { getItem(k: string): string | null; setItem(k: string, v: string): void }
export interface Buyable { label: string; cost: number; how: string }

/**
 * The one-time HUD tip (owner's plan step 1): the first time a player can afford something in a shop, say so and how
 * to buy it. Once per game ever (remembered in `store`), and never again in the same page.
 */
/** Who owns the HUD's one tip element (live-verify fix, Chonk step 7): a game hides only its own tip, and a tip that
 *  must be seen once learns whether it ran its full time (or was clicked away: seen) or was cut short (by hideTip(id)
 *  or another tip replacing it: show it again later). */
export class TipSlot {
  owner: string | null = null;
  private onFull: (() => void) | null = null;
  private onCut: (() => void) | null = null;

  /** `id` takes the slot; a different tip still showing is cut. */
  show(id: string, onFull?: () => void, onCut?: () => void) {
    if (this.owner !== null && this.owner !== id) this.cut();
    this.owner = id;
    this.onFull = onFull ?? null;
    this.onCut = onCut ?? null;
  }

  /** The tip ran its full time or the player clicked it away. */
  expire() {
    const f = this.onFull;
    this.clear();
    f?.();
  }

  /** Hides the tip if `id` owns it (no id: whatever shows). True when something was hidden. */
  hide(id?: string): boolean {
    if (this.owner === null || (id !== undefined && this.owner !== id)) return false;
    this.cut();
    return true;
  }

  private cut() {
    const f = this.onCut;
    this.clear();
    f?.();
  }

  private clear() { this.owner = null; this.onFull = this.onCut = null; }
}

export class AffordTip {
  private done: boolean;
  constructor(private readonly game: string, private readonly store: Storage | null) {
    this.done = !!store?.getItem(this.storeKey);
  }
  get storeKey() { return `nexin.hud.afford.${this.game}`; }
  get shown() { return this.done; }

  /** The tip text if it's time for it (and marks it shown), else null. The cheapest affordable item is named. */
  check(coins: number, items: Buyable[]): string | null {
    if (this.done) return null;
    const ok = items.filter((i) => i.cost > 0 && i.cost <= coins).sort((a, b) => a.cost - b.cost);
    if (!ok.length) return null;
    this.done = true;
    try { this.store?.setItem(this.storeKey, "1"); } catch { /* private mode: once per page is fine */ }
    return `You can afford ${ok[0].label} (${ok[0].cost} coins): ${ok[0].how}`;
  }
}

// ------------------------------------------------------------------------------------------------ colours (S2)
/** The HUD palette names a message or board row may use instead of a hex colour. */
export type MsgKind = "normal" | "warn" | "good";
const HEX = /^#[0-9a-fA-F]{3,8}$/;

/** A colour that is safe to put into `style` (CTO S2: `esc()` doesn't stop CSS injection): a plain hex colour, else
 *  null (the caller's default). */
export const safeColor = (c: unknown): string | null => (typeof c === "string" && HEX.test(c) ? c : null);

/** A message's kind (docs/art/arcade-hud.md "HUD message slots"): palette names pass through; the legacy toast hex
 *  colours map by hue (reds -> warn, yellows/greens -> good news, the rest normal) so no off-palette colour reaches the
 *  line; anything else (bad input included) is normal. */
export function msgKind(c?: string | null): MsgKind {
  if (c === "warn" || c === "good" || c === "normal") return c;
  const hex = safeColor(c);
  if (!hex) return "normal";
  let h = hex.slice(1);
  if (h.length === 3 || h.length === 4) h = h.slice(0, 3).split("").map((x) => x + x).join("");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (max === 0 || d / max < 0.25) return "normal"; // greys, bone, white
  const hue = max === r ? (60 * ((g - b) / d) + 360) % 360 : max === g ? 60 * ((b - r) / d) + 120 : 60 * ((r - g) / d) + 240;
  if (hue < 25 || hue >= 330) return "warn";
  if (hue < 170) return "good";
  return "normal";
}

// ------------------------------------------------------------------------------------------------ board (H3)
/** A board row (owner 2026-12-09: "map player name to color. eventually we might want to add a score"): `score` shows
 *  only when given; `out` = eliminated. Shown in the bottom panel's free cells (hud.ts board), never over the world. */
export interface ScoreRow { name: string; color: string; score?: string | number; me?: boolean; out?: boolean }

/** A board row's size in px (hud.css .hud-board: --hud-board-w / --hud-board-row must match). */
export const BOARD_W = 168, BOARD_ROW = 22, BOARD_GAP = 4;

/** Board columns and rows in the free part of the bottom panel at this window width: the tiles' grid takes its
 *  columns first (commandBarLogic.barLayout), the board gets what is left. Pure arithmetic: no layout reads (D1). */
export function boardLayout(free: number, innerH: number): { cols: number; rows: number; capacity: number } {
  const cols = Math.max(0, Math.floor((free + BOARD_GAP) / (BOARD_W + BOARD_GAP)));
  const rows = Math.max(0, Math.floor((innerH + BOARD_GAP) / (BOARD_ROW + BOARD_GAP)));
  return { cols, rows, capacity: cols * rows };
}

/** The rows that fit `capacity` cells (CTO H3, the "can't fit" case): rows beyond the free cells collapse into a last
 *  "+N more" row; your own row always shows (it takes the place of the last one that would). rows + the "+N more" row
 *  (shown when more > 0) never exceed capacity. */
/** A unit in the board slot's icon grid (Bling's selected grunts): health 0..1, gold = has its own orders. */
export interface UnitCell {
  id: number; icon: string; hp: number; gold?: boolean;
  /** Fang step 9: an atlas portrait instead of the text icon, and a word under it ("Ready"). */
  sprite?: { image: string; size: string; pos: string }; label?: string;
}
export const UNIT_CELL = 28, UNIT_GAP = 2;
/** Fang step 9: a labelled cell (portrait + "Ready"), as hud.css .hud-unit.labelled draws it. */
export const LABEL_CELL = { w: 52, h: 52 } as const; // Fang Ready tiles: 52 px portraits (art 14)

/** How many unit cells the board slot holds (cols x rows of UNIT_CELL), from the board's own fit; one is kept for "+N"
 *  when they don't all fit. */
export function unitCapacity(fit: { cols: number }, innerH: number, cw: number = UNIT_CELL, ch: number = UNIT_CELL): number {
  const w = Math.max(0, fit.cols * (BOARD_W + BOARD_GAP) - BOARD_GAP);
  return Math.floor((w + UNIT_GAP) / (cw + UNIT_GAP)) * Math.floor((innerH + UNIT_GAP) / (ch + UNIT_GAP));
}

/** The unit grid's write key: hp in 10 % steps (a bar 22 px wide shows no finer), so a frame with the same picture
 *  writes nothing. */
export const unitsKey = (cells: readonly UnitCell[], cap: number) =>
  `${cap}|${cells.length}|${cells.slice(0, cap).map((u) => `${u.id}${u.icon}${Math.round(u.hp * 10)}${u.gold ? "g" : ""}${u.label ?? ""}`).join(",")}`;

export function boardRows(rows: readonly ScoreRow[], capacity: number): { rows: ScoreRow[]; more: number } {
  if (capacity <= 0) return { rows: [], more: rows.length };
  if (rows.length <= capacity) return { rows: rows.slice(), more: 0 };
  const keep = capacity - 1; // one cell for "+N more"
  const shown = rows.slice(0, keep);
  const mine = rows.findIndex((r) => r.me);
  if (mine >= keep && keep > 0) shown[keep - 1] = rows[mine];
  else if (mine >= 0 && keep === 0) return { rows: [rows[mine]], more: 0 }; // one cell: yours, no room to say more
  return { rows: shown, more: rows.length - shown.length };
}

/** A team column of the split board (CTF): a head over its players; a row may carry the flag or be dead. */
export interface TeamRow extends ScoreRow { flag?: boolean; dead?: boolean }
export interface TeamCol { name: string; color: string; score: string | number; rows: readonly TeamRow[] }
/** A team column's head and player row heights in px (hud.css .hud-team-head / .hud-team .hud-board-row; 2 px gaps). */
export const TEAM_HEAD_H = 16, TEAM_ROW_H = 18;

/** A team column's rows in its `cap` (the rows that fit under the head): "+N more" past it, your own row always shown. */
export function teamColumn(rows: readonly TeamRow[], cap: number): { rows: TeamRow[]; more: number } {
  return boardRows(rows, cap) as { rows: TeamRow[]; more: number };
}

/** The team board's change key (D2). */
export const teamsKey = (cols: readonly TeamCol[], cap: number) => `teams|${cap}|` + cols.map((t) => `${t.name}\u0001${t.color}\u0001${t.score}\u0003`
  + t.rows.map((r) => `${r.name}\u0001${r.color}\u0001${r.score ?? ""}\u0001${r.me ? 1 : 0}${r.out ? 1 : 0}${r.flag ? 1 : 0}${r.dead ? 1 : 0}`).join("\u0002")).join("\u0004");

/** The board's change key: the DOM is written only when this changes (D2). */
export const boardKey = (rows: readonly ScoreRow[], capacity: number, cols: number) =>
  `${capacity}|${cols}|` + rows.map((r) => `${r.name}\u0001${r.color}\u0001${r.score ?? ""}\u0001${r.me ? 1 : 0}${r.out ? 1 : 0}`).join("\u0002");

// ------------------------------------------------------------------------------- message line + ping (top bar)
/** How long a message stays on the line (ms of frames the player saw). */
export const MSG_MS = 4000;
/** How long the current message stays when others wait behind it (ms): the queue drains faster but each line reads. */
export const MSG_BUSY_MS = 1800;
/** Most messages waiting behind the visible one (D5); the oldest waiting one is dropped first. */
export const MSG_MAX_PENDING = 8;
/** The most one frame ages the line: a frame that blocked the page for seconds counts as this (Polar Pickup step 11:
 *  the level-clear message must survive a long board build). */
export const MSG_STEP_MS = 100;

export interface HudMessage { text: string; kind: MsgKind; key?: string; count: number; shown: number; top?: boolean }

/** The top bar's message line (owner 2026-12-13: "nothing will obscure the play area unless it can't fit on the hud";
 *  CTO D5): one visible line, ~MSG_MS each, at most MSG_MAX_PENDING waiting; a message with a `key` replaces the one
 *  with that key in place (the lag line counting up is one line); identical text still on the line or waiting merges
 *  into one with an "x2" count. Ages by frames the player saw (tick), held while the game shows a loading screen. */
export class MessageQueue {
  current: HudMessage | null = null;
  readonly pending: HudMessage[] = [];
  private last: number | null = null;
  /** Bumps on every change of the visible line (text, kind or count): the DOM key. */
  version = 0;

  /** `top` (with a key): the line outranks the queue while it runs (a live countdown): it goes on the line at once,
   *  never ages out, and leaves only when cleared by its key; what it displaced waits at the front. `"now"`: on the line
   *  at once too (any older line with its key is dropped), then it ages like any other. */
  post(text: string, kind: MsgKind = "normal", key?: string, top: boolean | "now" = false) {
    if (!text) { if (key) this.clear(key); return; }
    if (top === "now") {
      if (key) {
        for (let i = this.pending.length - 1; i >= 0; i--) if (this.pending[i].key === key) this.pending.splice(i, 1);
        if (this.current?.key === key) this.current = null;
      }
      if (this.current) this.pending.unshift(this.current);
      if (this.pending.length > MSG_MAX_PENDING) this.pending.pop();
      this.current = { text, kind, key, count: 1, shown: 0 };
      this.version++;
      return;
    }
    const all = this.current ? [this.current, ...this.pending] : this.pending;
    const keyed = key ? all.find((m) => m.key === key) : undefined;
    if (top && key) {
      const m = keyed ?? { text, kind, key, count: 1, shown: 0, top: true };
      if (m === this.current) {
        m.top = true;
        if (m.text === text && m.kind === kind) return; // nothing new: no DOM write
        m.text = text; m.kind = kind; this.version++;
        return;
      }
      if (keyed) this.pending.splice(this.pending.indexOf(keyed), 1);
      m.text = text; m.kind = kind; m.count = 1; m.shown = 0; m.top = true;
      if (this.current) this.pending.unshift(this.current);
      if (this.pending.length > MSG_MAX_PENDING) this.pending.pop();
      this.current = m;
      this.version++;
      return;
    }
    if (keyed) { // replace in place
      keyed.text = text; keyed.kind = kind; keyed.count = 1;
      if (keyed === this.current) { keyed.shown = 0; this.version++; }
      return;
    }
    const same = all.find((m) => !m.key && !key && m.text === text && m.kind === kind);
    if (same) { // coalesce: "x2"
      same.count++;
      if (same === this.current) { same.shown = 0; this.version++; }
      return;
    }
    const m: HudMessage = { text, kind, key, count: 1, shown: 0 };
    if (!this.current) { this.current = m; this.version++; return; }
    this.pending.push(m);
    if (this.pending.length > MSG_MAX_PENDING) this.pending.shift();
  }

  /** Empties the queue and returns what it held, the visible line first (another place takes them over). */
  takeAll(): HudMessage[] {
    const all = this.current ? [this.current, ...this.pending] : [...this.pending];
    this.pending.length = 0;
    if (this.current) { this.current = null; this.version++; }
    return all;
  }

  /** Drops a keyed message (e.g. the lag line once views come back). */
  clear(key: string) {
    for (let i = this.pending.length - 1; i >= 0; i--) if (this.pending[i].key === key) this.pending.splice(i, 1);
    if (this.current?.key === key) this.next();
  }

  /** Called once per frame (`now` in ms): ages the visible line by at most MSG_STEP_MS unless `hold`, and moves on to
   *  the next one when its time is up. No allocation; O(1) when nothing changes. */
  tick(now: number, hold = false) {
    const dt = this.last === null ? 0 : Math.min(MSG_STEP_MS, Math.max(0, now - this.last));
    this.last = now;
    const m = this.current;
    if (!m || hold || m.top) return;
    m.shown += dt;
    if (m.shown >= (this.pending.length ? MSG_BUSY_MS : MSG_MS)) this.next();
  }

  private next() {
    this.current = this.pending.shift() ?? null;
    if (this.current) this.current.shown = 0;
    this.version++;
  }
}


// ------------------------------------------------------------------------- message log (bottom panel, G1/G2)
/** The bottom panel's message log (docs/art/arcade-hud.md "Bottom-panel message log", CTO G1/G2): LOG_ROWS rows,
 *  newest at the bottom; at most LOG_RATE new lines per second (the rest wait, at most LOG_ROWS of them, the oldest
 *  waiting dropped first); identical text within LOG_MERGE_MS merges into one line with an "x2" count. */
export const LOG_ROWS = 5, LOG_RATE = 4, LOG_MERGE_MS = 4000;
/** A name in a log line is cut to this many characters (with "…") before the line is built, so the end survives. */
/** A log row shows about 46 characters (art-director, step 8 fix round 1): longer lines are split into rows, so the
 *  log never cuts a line (live review 8025b456). */
export const LOG_CHARS = 46;

/** Word-wraps `text` into rows of at most `max` characters (a longer single word is cut). */
export function wrapLog(text: string, max = LOG_CHARS): string[] {
  const out: string[] = [];
  let row = "";
  for (let w of text.split(/\s+/).filter(Boolean)) {
    while (w.length > max) { if (row) { out.push(row); row = ""; } out.push(w.slice(0, max)); w = w.slice(max); }
    if (!w) continue;
    if (!row) row = w;
    else if (row.length + 1 + w.length <= max) row += " " + w;
    else { out.push(row); row = w; }
  }
  if (row) out.push(row);
  return out;
}

export const LOG_NAME_MAX = 12;
/** good: your kills and good news (brass); warn: your deaths (rust); teach: a mechanic explained (brass edge). */
export type LogKind = "normal" | "good" | "warn" | "teach";
export interface LogLine { text: string; kind: LogKind; count: number; at: number; rev: number }

/** A log line's kind: a LogKind, or a legacy colour/kind mapped like the message line (msgKind). */
export const logKind = (k?: string | null): LogKind => (k === "teach" ? "teach" : msgKind(k));

/** A player name cut to LOG_NAME_MAX characters for a log line. */
export const logName = (n: string) => (n.length > LOG_NAME_MAX ? `${n.slice(0, LOG_NAME_MAX)}…` : n);

/** The log's lines (no DOM): a ring of LOG_ROWS slots; `head` is the newest. `version` bumps on every visible change,
 *  each slot's line carries its own `rev`, so the Hud writes only what changed (D2). No allocation per tick. */
export class LogRing {
  readonly slots: (LogLine | null)[] = new Array(LOG_ROWS).fill(null);
  head = LOG_ROWS - 1;
  readonly pending: LogLine[] = [];
  version = 0;
  private sent = new Array(LOG_RATE).fill(-Infinity); // the last LOG_RATE release times (a ring)
  private sentAt = 0;
  private rev = 0;

  post(text: string, kind: LogKind = "normal", now = 0) {
    if (!text) return;
    for (const l of this.slots) {
      if (l && l.text === text && l.kind === kind && now - l.at < LOG_MERGE_MS) {
        l.count++; l.at = now; l.rev = ++this.rev; this.version++;
        return;
      }
    }
    for (const l of this.pending) if (l.text === text && l.kind === kind) { l.count++; l.at = now; return; }
    this.pending.push({ text, kind, count: 1, at: now, rev: 0 });
    if (this.pending.length > LOG_ROWS) this.pending.shift(); // a flood: the oldest waiting line goes
    this.tick(now);
  }

  /** Releases waiting lines while the rate allows (call once a frame; O(1) when nothing waits). */
  tick(now: number) {
    while (this.pending.length && now - this.sent[this.sentAt] >= 1000) {
      const l = this.pending.shift()!;
      l.at = now; l.rev = ++this.rev;
      this.head = (this.head + 1) % LOG_ROWS;
      this.slots[this.head] = l;
      this.sent[this.sentAt] = now;
      this.sentAt = (this.sentAt + 1) % LOG_RATE;
      this.version++;
    }
  }

  /** The visible lines, oldest first (tests). */
  get lines(): string[] {
    const out: string[] = [];
    for (let i = 1; i <= LOG_ROWS; i++) { const l = this.slots[(this.head + i) % LOG_ROWS]; if (l) out.push(l.text); }
    return out;
  }
}
