// The DOM-free part of the shared arcade HUD (hud.ts; owner 2026-12-08: "There should be a consistent HUD across all of
// the games. This is where the details about selected unit(s) will go"; "a resources indicator at the top of the
// screen. For now it'll just be coins, but in the future there may be more so leave room to expand"; "the S key should
// clear the command queue and make the selected units stop moving"; "if the game world is larger than 1 screen, then I
// should be able to choose my camera mode (follow or manual)").

/** One counter on the top resource bar. `key` fixes its slot (coins first); `rate` is a small "+3/s" after it. */
export interface Resource { key: string; icon: string; value: number | string; rate?: string; title?: string }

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
export interface Selection { title: string; text?: string; rows?: [string, string][]; hint?: string }

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);

/** The selection panel's markup (all text escaped). */
export function selectionHtml(s: Selection | null): string {
  if (!s) return "";
  const rows = (s.rows ?? []).map(([k, v]) => `<div class="hud-sel-row"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join("");
  const text = s.text ? `<div class="hud-sel-text">${esc(s.text)}</div>` : "";
  return `<div class="hud-sel-title">${esc(s.title)}</div>${text}${rows}${s.hint ? `<div class="hud-sel-hint">${esc(s.hint)}</div>` : ""}`;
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

// ------------------------------------------------------------------------------------------------ scoreboard
/** A scoreboard row (owner 2026-12-09: "a compact scoreboard on the upper left or upper right ... map player name to
 *  color. eventually we might want to add a score"): `score` shows only when given. */
export interface ScoreRow { name: string; color: string; score?: string | number; me?: boolean }

/** The scoreboard's HTML: a header with the collapse triangle (▲ open, ▼ closed), then one row per player. */
export function scoreboardHtml(rows: ScoreRow[], open: boolean): string {
  const head = `<button class="hud-sb-toggle" title="${open ? "Hide" : "Show"} players">${open ? "\u25B2" : "\u25BC"}</button>`;
  if (!open) return head;
  const body = rows.map((r) => `<div class="hud-sb-row${r.me ? " me" : ""}"><i style="background:${esc(r.color)}"></i>` +
    `<span>${esc(r.name)}</span>${r.score !== undefined ? `<b>${esc(String(r.score))}</b>` : ""}</div>`).join("");
  return head + body;
}

// ------------------------------------------------------------------------------- message line + ping (top bar)
/** How many messages the top bar's message line shows (its box is fixed at this many lines; hud.css .hud-msg). */
export const MSG_LINES = 2;
/** How long a message stays on the line (ms). */
export const MSG_TTL = 8000;

export interface HudMessage { text: string; color?: string; key?: string; until: number }

/** The top bar's message line (feedback 30c1ef55: "none of the chat messages should go over the game"): kill feed and
 *  lag notices sit in a fixed-size box off the arena. Keeps the newest MSG_LINES; a message with a `key` replaces the
 *  one with the same key (the lag line counting up is one line, not a flood). */
export class MessageLog {
  private list: HudMessage[] = [];
  constructor(private readonly lines = MSG_LINES, private readonly ttl = MSG_TTL) {}
  post(text: string, now: number, color?: string, key?: string) {
    if (!text) return;
    if (key) this.list = this.list.filter((m) => m.key !== key);
    this.list.push({ text, color, key, until: now + this.ttl });
    while (this.list.length > this.lines) this.list.shift();
  }
  /** Drops a keyed message (e.g. the lag line once views come back). */
  clear(key: string) { this.list = this.list.filter((m) => m.key !== key); }
  /** The messages on the line now, oldest first (expired ones dropped). */
  visible(now: number): readonly HudMessage[] {
    if (this.list.some((m) => m.until <= now)) this.list = this.list.filter((m) => m.until > now);
    return this.list;
  }
}

/** A change key for the message line: the DOM is written only when this changes. */
export const messagesKey = (list: readonly HudMessage[]) => list.map((m) => `${m.color ?? ""}\u0001${m.text}`).join("\u0002");

/** Least time between two writes of the HUD ping (ms): at most 2 updates a second (CTO BH2). */
export const PING_EVERY_MS = 500;

/** Gates the HUD ping badge: a new look is written only when it changed and PING_EVERY_MS passed since the last write;
 *  a change held back is written on a later frame. */
export class PingGate {
  private shown = "";
  private at = -Infinity;
  /** The look to write now, or null (nothing changed, or too soon). */
  offer(level: string, badge: string, now: number): { level: string; badge: string } | null {
    const key = `${level}|${badge}`;
    if (key === this.shown || now - this.at < PING_EVERY_MS) return null;
    this.shown = key;
    this.at = now;
    return { level, badge };
  }
}
