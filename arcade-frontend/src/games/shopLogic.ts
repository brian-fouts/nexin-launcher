// The DOM-free part of the shared shop popover (shop.ts; plan 2026-12-08 step 2, owner: "no game menu should require
// scrolling ... this is not how games work"): a stone/iron popover grid of item sprites, hover = tooltip with the cost
// and the next level's effect (or MAX), a left or right click buys. Item pictures come from one sprite atlas per game
// (public/sprites/<game>/shop.json + its image, <= 1024 x 1024, tech D1); until the artist's atlas exists the shop
// draws placeholder icons into a 2D-canvas atlas of the same shape, so the real one drops in without code changes.
import { BAR_H, PAD } from "./commandBarLogic";

// ------------------------------------------------------------------------------------------------ shops
export interface ShopDef {
  title: string; key: string;
  /** `short`: the item's short text label (Bling My Grunt's game-over upgrade columns, feedback 0323910d A2). */
  items: { key: string; hot?: string; placeholder: string; artPending?: boolean; short?: string }[];
  /** The tooltip's line while nothing is hovered (default "Click an item to buy it"; the Armory's guns are free). */
  hint?: string;
  /** More item groups under the first, each under its heading, each from its own atlas (public/sprites/<game>/<atlas>.json):
   *  Chonk Sticks' Items (inventory step 8) under the seven stats, in the same popover. */
  groups?: ShopGroup[];
  /** Big pictures (Of Fire and Fang's Build popover, art-director DM14): the hotkey top left, the picture ~70% of the
   *  tile at the top centre (clear of the hotkey), the price as a strip along the bottom under it; no level line.
   *  scripts/fang-shop-check.mjs measures the rendered boxes in Chrome (zero overlap). */
  bigPics?: boolean;
  /** Cards (Capture the Flag, feedback 3e65ed4f): 96 px cells that show key, price, picture, name and one line on what it
   *  is for without hovering (ShopItem.line; hud.css .shop.cards). */
  cards?: boolean;
  /** No stand-ins (Nexin Nebula, owner: no dev graphics): it stays shut until the artist's pictures are there. */
  artOnly?: boolean;
  /** A low window (a phone held sideways) drops the tooltip's strip and shows one section at a time, each under its own heading
   *  button (`tab`, a group's `tab`), so every tile is in sight without scrolling (Of Fire and Fang). */
  compactWhenLow?: boolean;
  tab?: string;
  /** Where even that has no room (a phone held sideways under the site's header): the popover's most px across in a window of
   *  `w` px, standing on the window's bottom edge over the bottom panel, title, close button and every section in sight. */
  edgeWidth?: (w: number) => number;
  /** The pointer's frame a paler one than the frame of the held item (Fang's forge: "next"). */
  paleHover?: boolean;
  /** A low window puts the groups beside each other in one row, instead of below each other (Nexin Nebula's three). */
  besideWhenLow?: boolean;
}
/** A group item with `artPending` shows its placeholder glyph until its frame is in the group's atlas (no warning). */
export interface ShopGroup { title: string; atlas: string; items: ShopGroupItem[]; tab?: string }
/** `frames`: every picture the item can show (ShopItem.frame), when that isn't just the one named like it. */
export interface ShopGroupItem { key: string; placeholder: string; artPending?: boolean; frames?: string[] }
/** The pictures a group needs in its atlas. */
export const groupFrames = (g: ShopGroup) => g.items.flatMap((i) => i.frames ?? [i.key]);
export const DEFAULT_HINT = "Click an item to buy it";

/** Every game's shop (the tests check each fits at 1280 x 720 and has a sprite per item). */
export const SHOPS: Record<string, ShopDef> = {
  "bling-my-grunt": {
    title: "Grunt upgrades", key: "u",
    items: [
      { key: "damage", hot: "1", placeholder: "🪓", short: "Dmg" }, { key: "atk_speed", hot: "2", placeholder: "⚡", short: "Atk spd" },
      { key: "splash", hot: "3", placeholder: "💥", short: "Splash" }, { key: "armor", hot: "4", placeholder: "🛡", short: "Armor" },
      { key: "health", hot: "5", placeholder: "❤️", short: "Health" }, { key: "regen", hot: "6", placeholder: "✚", short: "Regen" },
      { key: "move_speed", hot: "7", placeholder: "👢", short: "Speed" }, { key: "count", hot: "8", placeholder: "👥", short: "Grunts+" },
    ],
  },
  // plan 2026-12-08 step 5: the six 20-level upgrades at your bank's shop (only open while you stand at it)
  // owner 2026-12-11: buying lives in its own popover, never in the bar where you use things, and "selecting your
  // class/gun should be a seperate shop from the one that sells consumables": Supplies (B, gadgets) and the Armory
  // (C, guns). No buy hotkeys: a click buys; `hot` is the key that uses the gadget (flintlockLogic GADGET_KEY). Both open at your base or while dead, never by themselves.
  "capture-the-flag": {
    title: "Supplies", key: "b", cards: true,
    items: [
      // in the bar's order (flintlockLogic GADGET_KEY)
      { key: "bomb", hot: "Q", placeholder: "💣" }, { key: "tonic", hot: "E", placeholder: "🧪" }, { key: "tar", hot: "R", placeholder: "🟤" },
      { key: "mantlet", hot: "F", placeholder: "🛡️" }, { key: "keg", hot: "G", placeholder: "🛢️" },
    ],
  },
  "capture-the-flag-armory": {
    title: "Armory", key: "c", cards: true, hint: "Click a gun to take it",
    items: [
      { key: "musket", placeholder: "🎯" }, { key: "blunderbuss", placeholder: "💥" },
      { key: "volley", placeholder: "⚙️" }, { key: "mortar", placeholder: "🎆" },
    ],
  },
  "chonk-sticks": {
    title: "Chonk shop", key: "u",
    items: [
      { key: "hook_speed", hot: "1", placeholder: "💨" }, { key: "hitbox", hot: "2", placeholder: "🪝" },
      { key: "run_speed", hot: "3", placeholder: "👢" }, { key: "health", hot: "4", placeholder: "❤️" },
      { key: "damage", hot: "5", placeholder: "🍖" }, { key: "armor", hot: "6", placeholder: "🛡" },
      // round 2 step 6: the 7th stat; its icon is atlas frame "hook_length" at (480, 0) (docs/art/chonk-shop.md Part D)
      { key: "hook_length", hot: "7", placeholder: "📏" },
    ],
    // inventory step 8: the items (nine since the Bloodletter), icons from public/sprites/chonk-sticks/items.json (step 7); no buy keys (a click)
    groups: [{ title: "Items", atlas: "items", items: [
      { key: "flare", placeholder: "🔥" }, { key: "wall", placeholder: "🪵" }, { key: "totem", placeholder: "🗿" },
      { key: "mines", placeholder: "💣" }, { key: "grapple", placeholder: "⚓" }, { key: "arm", placeholder: "💪" },
      { key: "backhook", placeholder: "↩️" }, { key: "bouncy", placeholder: "🏀" },
      { key: "bloodletter", placeholder: "🩸" }, // feedback 2026-12-17 step 14 (tile "Bleed", atlas frame bloodletter)
    ] }],
  },
  // plan docs/arcade/nexin-nebula.md step 8: the gun for the ship you fly, and the next step of each part
  "nexin-nebula": {
    title: "Shop", key: "b", artOnly: true, besideWhenLow: true, items: [],
    groups: [{ title: "Weapon", atlas: "shop", items: [{ key: "needle", placeholder: "" }] },
      { title: "Parts", atlas: "shop", items: ["engine", "shield", "repair"].map((key) => ({ key, placeholder: "", frames: [1, 2, 3].map((n) => key + n) })) }],
  },
};

// ------------------------------------------------------------------------------------------------ availability
/** What the per-frame path may do to an open shop: close it, or nothing. There is no "open" (owner 2026-12-11: "shop
 *  should never pop up automatically in any map"; tech C5): only a key (the shop's hotkey) or a click (the HUD Shop tile,
 *  your stall / base) opens it. */
export type ShopChange = "close" | null;

/** Is the shop available (Chonk: at your stall; Flintlock: in your base)? It closes on its own when it stops being
 *  available (closing is not popping up), never opens. `changed` says the availability cue (the lit HUD tile) needs
 *  repainting this update, so the cue is touched only when it changes (tech C2). */
export class ShopAvailability {
  private last: boolean | null = null;
  changed = false;
  get available() { return this.last === true; }
  update(available: boolean, isOpen: boolean): ShopChange {
    this.changed = available !== this.last;
    this.last = available;
    return !available && isOpen ? "close" : null;
  }
  /** Forget the cue's state (the bar's tiles were rebuilt), so the next update repaints it. */
  repaint() { this.last = null; }
}

// ------------------------------------------------------------------------------------------------ just-closed guard
/** How long a popover that just closed still owns clicks on the spot where it was (ms; plus until two frames are drawn). */
export const CLOSE_GRACE_MS = 300;
export interface Rect { left: number; top: number; width: number; height: number }
const inside = (r: Rect, x: number, y: number) => x >= r.left && x <= r.left + r.width && y >= r.top && y <= r.top + r.height;

/** A popover can close under the cursor (it stopped being available: you respawned or left your base; Esc; the ✕)
 *  while the player is already clicking a cell they still see: the frame showing it closed may not be drawn yet (slow
 *  frames), or drawn too late to react to. Such a click lands on the game under it; this says to drop it there (no
 *  shot, no walk), so a click meant for the shop never plays (owner 2026-12-11: the shop must not interfere with play).
 *  Clocks are the caller's (performance.now()); `frame()` once per drawn frame. */
export class ClosedGuard {
  private rect: Rect | null = null;
  private at = 0;
  private frames = 0;
  closed(rect: Rect, now: number) { this.rect = rect; this.at = now; this.frames = 0; }
  frame() { if (this.rect) this.frames++; }
  swallows(x: number, y: number, now: number): boolean {
    if (!this.rect) return false;
    if (this.frames >= 2 && now - this.at >= CLOSE_GRACE_MS) { this.rect = null; return false; }
    return inside(this.rect, x, y);
  }
}
/** Is (x, y) on the popover's box? */
export const onRect = (r: Rect, x: number, y: number) => inside(r, x, y);

/** The label drawn at the stall / base while the shop is available, e.g. "U: shop". */
export const shopCue = (def: ShopDef) => `${def.key.toUpperCase()}: shop`;

// ------------------------------------------------------------------------------------------------ layout
/** One cell of the grid (hud.css .shop-cell must match), the gap between cells, the frame round the grid. */
export const CELL = 76, CELL_MIN = 52, CELL_GAP = 6, FRAME = 14, HEAD_H = 30, TIP_H = 92;
/** A card (ShopDef.cards): its cell, and the room for its picture in it (guns 60 x 42, square pictures 42 x 42). */
export const CARD = { cell: 96, picW: 60, picH: 42 } as const;
/** A group's heading row (hud.css .shop-group: 18 px tall in the grid, plus the grid gap), and the most columns a shop
 *  with groups may use (each group starts on its own row: wider rows keep 7 stats + 9 items in two rows). */
export const GROUP_H = 18, MAX_GROUP_COLS = 10; // Fang's Build has 10 (the forge), Chonk's Items 9: still one row each
/** Most columns, and the popover's least width (room for the tooltip's "now → next" line). */
export const MAX_COLS = 6, MIN_W = 440;

/** `beside`: the groups stand next to each other in one row. `fits` false: the grid scrolls inside the popover. */
export interface ShopLayout { cols: number; rows: number; cell: number; width: number; height: number; fits: boolean; beside?: boolean; compact?: boolean; edge?: boolean }

/**
 * The popover's grid for `n` items in a `w` x `h` play area (between the HUD's top bar and bottom panel): every item
 * visible without a scrollbar (but for a play area too small for that: scrolled). Fewest rows (at most MAX_COLS columns, rows evenly filled), shrinks the cells (down to
 * CELL_MIN) only if it must. The tooltip has its own strip under the grid (TIP_H) so it never covers an item.
 */
export function shopLayout(n: number, w: number, h: number, groups: number[] = [], top = CELL): ShopLayout {
  const maxW = w - 2 * PAD, maxH = h - 2 * PAD, m = Math.max(1, n);
  if (groups.length) { // each group on its own rows under a heading: the most columns that fit = the fewest rows
    const most = Math.min(MAX_GROUP_COLS, Math.max(n, ...groups, 1));
    for (let cell = CELL; cell >= CELL_MIN; cell -= 4) {
      for (let cols = most; cols >= 1; cols--) {
        const rows = Math.ceil(n / cols) + groups.reduce((t, g) => t + Math.ceil(Math.max(1, g) / cols), 0);
        const grid = cols * cell + (cols - 1) * CELL_GAP + 2 * FRAME;
        const width = Math.max(MIN_W, grid);
        const height = HEAD_H + rows * cell + (rows - 1 + groups.length) * CELL_GAP + groups.length * GROUP_H + 2 * FRAME + TIP_H;
        if (width <= maxW && height <= maxH) return { cols, rows, cell, width, height, fits: true };
      }
    }
    return scrolled(n, maxW, maxH, groups, most);
  }
  for (let cell = top; cell >= CELL_MIN; cell -= 4) {
    for (let rows = Math.ceil(m / MAX_COLS); rows <= m; rows++) {
      const cols = Math.ceil(m / rows); // even rows: 8 items = 4 x 2, not 6 + 2
      const grid = cols * cell + (cols - 1) * CELL_GAP + 2 * FRAME;
      const width = Math.max(MIN_W, grid);
      const height = HEAD_H + rows * cell + (rows - 1) * CELL_GAP + 2 * FRAME + TIP_H;
      if (width <= maxW && height <= maxH) return { cols, rows, cell, width, height, fits: true };
    }
  }
  return scrolled(m, maxW, maxH, [], MAX_COLS);
}

/** The last resort, a play area too small for even the smallest tiles: as wide and as high as there is room for, and the grid
 *  scrolls inside (shop.ts). Never a popover without a width: that was a 28 px strip. */
function scrolled(n: number, maxW: number, maxH: number, groups: number[], most: number): ShopLayout {
  const room = maxW - 2 * FRAME - SCROLL_W, cols = Math.max(1, Math.min(most, Math.floor((room + CELL_GAP) / (CELL_MIN + CELL_GAP))));
  const rows = Math.ceil(n / cols) + groups.reduce((t, g) => t + Math.ceil(Math.max(1, g) / cols), 0);
  const grid = cols * CELL_MIN + (cols - 1) * CELL_GAP + 2 * FRAME + SCROLL_W;
  return { cols, rows, cell: CELL_MIN, width: Math.max(grid, Math.min(MIN_W, maxW)), height: Math.max(maxH, HEAD_H + CELL_MIN + 2 * FRAME + TIP_H), fits: false };
}
const SCROLL_W = 16; // room for a scrollbar

/** Where each group starts when they stand beside each other: its first column in the grid (from 1; between two groups there is
 *  a narrow empty column) and how many it has. */
export function besideSpans(groups: number[]): [number, number][] {
  let at = 1;
  return groups.map((g) => { const s: [number, number] = [at, Math.max(1, g)]; at += s[1] + 1; return s; });
}
export const BESIDE_GAP = 8;

/** On the window's bottom edge (hud.css .shop.edge): a head of 44 px to tap, the grid, 8 px under it, the 2 px rim. */
export const EDGE_HEAD = 44, EDGE_PAD = 8, EDGE_RIM = 2;
export const EDGE_CHROME = EDGE_HEAD + EDGE_PAD + 2 * EDGE_RIM;
/** `maxW` px wide whatever its tiles need, so no cut tile of the bottom panel shows beside it, and at most `maxH` high: the fewest rows a section, then the largest tiles; where nothing fits the grid scrolls. */
function edgeLayout(n: number, groups: number[], maxW: number, maxH: number): ShopLayout {
  const most = Math.max(1, n, ...groups);
  for (let per = 1; per <= most; per++) {
    const cols = Math.ceil(most / per), rows = [n, ...groups].reduce((t, g) => t + Math.ceil(g / cols), 0);
    for (let cell = CELL; cell >= CELL_MIN; cell -= 4) {
      const tiles = cols * cell + (cols - 1) * CELL_GAP + 2 * FRAME;
      const height = EDGE_CHROME + rows * cell + (rows - 1 + groups.length) * CELL_GAP + groups.length * GROUP_H;
      if (tiles <= maxW && height <= maxH) return { cols, rows, cell, width: maxW, height, fits: true, edge: true };
    }
  }
  const cols = Math.max(1, Math.min(most, Math.floor((maxW - 2 * FRAME - SCROLL_W + CELL_GAP) / (CELL_MIN + CELL_GAP))));
  const rows = [n, ...groups].reduce((t, g) => t + Math.ceil(g / cols), 0);
  return { cols, rows, cell: CELL_MIN, width: maxW, height: maxH, fits: false, edge: true };
}

/** A whole shop's layout: its items and its groups (shopLayout). A shop that says so (`besideWhenLow`) puts its groups beside
 *  each other when the play view is too low for one row a group. */
export function shopDefLayout(def: ShopDef, w: number, h: number, bottomH = 0): ShopLayout {
  const groups = (def.groups ?? []).map((g) => g.items.length), L = shopLayout(def.items.length, w, h, groups, def.cards ? CARD.cell : CELL);
  if (!L.fits && def.compactWhenLow) { // one row, the section with the most tiles decides, so the frame stays put between them
    const most = Math.max(def.items.length, ...groups);
    for (let cell = CELL; cell >= CELL_MIN; cell -= 4) {
      const width = Math.max(Math.min(MIN_W, w - 2 * PAD), most * cell + (most - 1) * CELL_GAP + 2 * FRAME), height = HEAD_H + cell + 2 * FRAME;
      if (width <= w - 2 * PAD && height <= h - 2 * PAD) return { cols: most, rows: 1, cell, width, height, fits: true, compact: true };
    }
    if (bottomH && def.edgeWidth && L.height > h - 2 * PAD) return edgeLayout(def.items.length, groups, def.edgeWidth(w), h + bottomH - 4);
  }
  if (L.fits || !def.besideWhenLow || def.items.length || !groups.length) return L;
  const cols = groups.reduce((t, g) => t + Math.max(1, g), 0), seams = groups.length - 1;
  for (let cell = CELL; cell >= CELL_MIN; cell -= 4) {
    const width = Math.max(MIN_W, cols * cell + seams * BESIDE_GAP + (cols + seams - 1) * CELL_GAP + 2 * FRAME);
    const height = HEAD_H + GROUP_H + CELL_GAP + cell + 2 * FRAME + TIP_H;
    if (width <= w - 2 * PAD && height <= h - 2 * PAD) return { cols, rows: 1, cell, width, height, fits: true, beside: true };
  }
  return L;
}

/** The play area the popover sits in at a window of `w` x `h` with a bottom panel `bottomH` px tall. */
export function playArea(w: number, h: number, bottomH: number, topH = 40) { return { w, h: h - topH - bottomH }; }

/** The bottom panel's height: fixed, in every game (commandBarLogic BAR_H). */
export const HUD_BAR = BAR_H;

// ------------------------------------------------------------------------------------------------ items + tooltip
export interface ShopItem {
  key: string; label: string; hot?: string;
  level: number; max: number;
  cost: number; // the next level's price (ignored at MAX)
  now?: string; next?: string; // what the current and the next level give, in words
  does?: string; // one level's change, in words
  // shops of things you stock up on or pick (Flintlock's gadgets and armory) rather than level up:
  badge?: string; // shown instead of "level/max" (e.g. "x2" owned)
  unit?: string; // the currency after a price (default "g")
  held?: boolean; // already yours (the gun in hand): nothing to buy
  full?: boolean; // no room for it (Flintlock: all 5 gadget slots taken by other gadgets): greyed out
  about?: string; // what it does, a tooltip line
  line?: string; // on a card (ShopDef.cards): what it is for, in two or three words
  // an inventory item (Chonk Sticks step 8): a compact tooltip (cost line with `extra`, then `about`), sold from the popover
  item?: boolean;
  extra?: string[]; // more facts on the cost line (charges, sell value)
  fullText?: string; // why it is greyed out (`full`, or `poor` with a `price`): "Inventory full", "Stack full", "Yours"
  sell?: number; // you own it here: the cell offers "Sell <n>g" (clicked = sold, never bought)
  // a price in several goods (Of Fire and Fang's Build popover: "30 wood + 10 stone"): shown instead of cost + unit,
  // and `poor` says whether you can pay it (the gold comparison does not apply)
  price?: string;
  poor?: boolean;
  // the same multi-good price as amounts + atlas frame keys (Fang: 30 fang-wood, 10 fang-stone): the tile shows it as
  // numbers with small icons in its bottom row (never wrapping over the hotkey or the picture); `price` stays the text
  parts?: { n: number; key: string }[];
  // Nexin Nebula's hulls and guns, which can be yours already or paid in parts: the tile's corner and the tooltip's first
  // and last lines say this instead
  mark?: string; head?: string; foot?: string;
  use?: string; // how to use it, when that isn't plain: the tooltip's last line, also at MAX
  frame?: string; // the picture to show, when it changes with the level (default: the one named like the item)
}

export const isMax = (i: ShopItem) => i.level >= i.max;

/** A shop tile's text metrics, as hud.css sets them (.shop-cell .hot/.cost/.lv/.ic): 10 px bold text (~0.62 em a
 *  character), rows 12 px tall 2 px in from the edge, side padding 4 px, a parts icon 12 px + 3 px around it; the
 *  picture is a centred square of 0.62 x the cell (shop.ts). */
export const TILE = { pad: 4, edge: 2, row: 12, charW: 6.2, icon: 12, iconGap: 3, pic: 0.62, bigPic: 0.68, bigTop: 3 };
/** A tile's picture box in px: 0.62 x the cell, or (bigPics) 0.68 x the cell above the bottom price strip. */
export const picBox = (cell: number, big = false) =>
  big ? Math.min(Math.round(cell * TILE.bigPic), cell - TILE.bigTop - 2 * TILE.edge - TILE.row - 1) : Math.round(cell * TILE.pic);
export interface TileRect { x0: number; y0: number; x1: number; y1: number }
/** Where a tile's hotkey, picture and price sit in a `cell`-px tile (the layout test checks they never overlap). */
export function tileRects(cell: number, hot: string, it: ShopItem, big = false): { hot: TileRect; pic: TileRect; cost: TileRect } {
  const T = TILE, w = (t: string) => t.length * T.charW;
  const p = picBox(cell, big), x0 = (cell - p) / 2, y0 = big ? T.bigTop : x0; // big: at the top, centred
  const hx = big ? T.edge : T.pad; // big tiles: the number 2 px in, clear of the picture
  const hotR = { x0: hx, y0: T.edge, x1: hx + w(hot), y1: T.edge + T.row };
  const cw = it.parts?.length ? it.parts.reduce((s, q) => s + w(String(q.n)) + T.icon + T.iconGap, 0) : w(costText(it));
  const cost = it.parts?.length || big // bottom row, centred
    ? { x0: (cell - cw) / 2, y0: cell - T.edge - T.row, x1: (cell + cw) / 2, y1: cell - T.edge }
    : { x0: cell - T.pad - cw, y0: T.edge, x1: cell - T.pad, y1: T.edge + T.row }; // top right
  return { hot: hotR, pic: { x0, y0, x1: x0 + p, y1: y0 + p }, cost };
}
/** A multi-good price on a tile too small for it at full size (Fang's 52 px tiles on a phone): the largest of these sizes
 *  at which every good shows whole, with its icon; 0 = the usual one. hud.css .cost.parts.t1 / .t2. */
export const PART_SIZES = [{ font: 10, icon: TILE.icon, gap: 4, track: 0 }, { font: 9, icon: 10, gap: 1, track: -0.3 }, { font: 8.5, icon: 8, gap: 1, track: -0.5 }] as const;
export function partsSize(cell: number, parts: readonly { n: number }[]): number {
  if (parts.length < 2) return 0;
  const chars = parts.reduce((s, q) => s + String(q.n).length, 0), em = parts.reduce((s, q) => { const t = String(q.n), m = t.startsWith("-") ? 1 : 0; return s + (t.length - m) * 0.65 + m * 0.6; }, 0);
  const at = PART_SIZES.findIndex((p) => em * p.font + chars * p.track + parts.length * (p.icon + p.gap) <= cell - 2 * TILE.edge);
  return at < 0 ? PART_SIZES.length - 1 : at;
}
export const rectsOverlap = (a: TileRect, b: TileRect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
export const costText = (i: ShopItem) => i.mark ?? (i.held ? "held" : isMax(i) ? "MAX" : i.price ?? (i.cost ? `${i.cost}${i.unit ?? "g"}` : "free"));
/** Can't pay it: `poor` when the item says, else less gold than its cost. */
export const isPoor = (i: ShopItem, gold: number) => i.poor ?? gold < i.cost;

/** Items whose atlas frame may be missing for now (their placeholder shows until the artist's frame lands). */
export const artPendingKeys = (def: ShopDef) => def.items.filter((i) => i.artPending).map((i) => i.key);

/** The tooltip's lines (plain text: shop.ts sets them with textContent). Always the cost (or MAX) and the next level. */
export function tooltip(i: ShopItem, gold: number): { title: string; lines: string[]; can: boolean } {
  if (i.item) { // two lines under the title (the tip strip is 84 px): cost + facts (or why not), what it does
    const rich = gold >= i.cost, can = (rich || !!i.foot) && !i.full;
    const cost = `Cost: ${i.cost}g${rich || i.full ? "" : ` (need ${i.cost - Math.floor(gold)} more)`}`;
    const head = i.head ?? [...(i.full ? [i.fullText ?? "Full"] : []), cost, ...(i.extra ?? [])].join(" · ");
    return { title: i.badge ? `${i.label} · ${i.badge}` : i.label, can, lines: [head, ...(i.about ? [i.about] : [])] };
  }
  if (i.badge !== undefined || i.held) {
    const title = i.badge ? `${i.label} · ${i.badge}` : i.label;
    if (i.held) return { title, lines: [i.head ?? "In your hands", ...(i.about ? [i.about] : [])], can: !!i.head && !i.poor };
    const u = i.unit ?? "g";
    const rich = !isPoor(i, gold), can = rich && !i.full;
    if (i.price !== undefined) return { title, can, lines: [`Cost: ${i.price}`, ...(i.about ? [i.about] : []),
      i.full ? i.fullText ?? "Full" : can ? i.foot ?? "Click to get it" : i.fullText ?? "Not enough in the stores"] };
    return { title, can, lines: [...(i.cost ? [`Cost: ${i.cost}${u}${rich ? "" : ` (need ${i.cost - Math.floor(gold)} more)`}`] : []), // (free: the cell says so; two lines for what it does)
      ...(i.about ? [i.about] : []), i.full ? "All 5 slots are full: use one up first" : can ? i.foot ?? "Click to get it" : "Not enough coins"] };
  }
  const title = `${i.label} · level ${i.level}/${i.max}`;
  if (isMax(i)) return { title, lines: ["MAX", ...(i.now ? [`Now: ${i.now}`] : []), ...(i.use ? [i.use] : [])], can: false };
  const lines = [i.head ?? `Cost: ${i.cost}g${gold < i.cost ? ` (need ${i.cost - Math.floor(gold)} more)` : ""}`];
  if (i.next) lines.push(`Next level: ${i.now ? `${i.now} → ` : ""}${i.next}`);
  else if (i.does) lines.push(`Next level: ${i.does}`);
  lines.push(i.use ?? i.foot ?? (gold >= i.cost ? "Click to buy" : "Not enough gold"));
  return { title, lines, can: gold >= i.cost || !!i.foot };
}

/** What a mouse button does on a shop item. Owner 2026-12-11: "buying from the shop should be left click to hit the
 *  button": left click (and a tap) buys; right click still buys too (the 2026-12-08 habit); middle does nothing. */
export function shopClick(button: number): "buy" | null {
  return button === 0 || button === 2 ? "buy" : null;
}

// ------------------------------------------------------------------------------------------------ sprite atlas
export interface AtlasFrame { x: number; y: number; w: number; h: number }
/** public/sprites/<game>/shop.json: `image` is relative to the json (or a data: URL for the placeholder). */
export interface Atlas { image: string; width: number; height: number; frames: Record<string, AtlasFrame> }
export const ATLAS_MAX = 1024;
/** Shops that show another's atlas: Capture the Flag's Supplies and Armory share one file, fetched once. */
const ATLAS_OF: Readonly<Record<string, string>> = { "capture-the-flag-armory": "capture-the-flag" };
const atlasOwner = (game: string) => ATLAS_OF[game] ?? game;
export const atlasUrl = (game: string) => `/sprites/${atlasOwner(game)}/shop.json`;
/** Games that ship an artist's atlas (public/sprites/<game>/shop.json; the test keeps this list in step with the
 *  files). Only these are fetched: the others use placeholders with no request, so no 404 in the console. */
export const SHIPPED_ATLASES: readonly string[] = ["bling-my-grunt", "capture-the-flag", "chonk-sticks", "of-fire-and-fang-build",
  "nexin-nebula-0", "nexin-nebula-1", "nexin-nebula-2", "nexin-nebula-3"]; // Nexin Nebula: one a team, in its paint
export const hasAtlas = (game: string) => SHIPPED_ATLASES.includes(atlasOwner(game));

/** What's wrong with an atlas for these item keys ([] = usable): size cap, a missing frame, a frame off the image.
 *  `optional` keys (items whose art is still pending) may have no frame yet; a frame they do have is still checked. */
export function atlasProblems(a: unknown, keys: string[], optional: string[] = []): string[] {
  const at = a as Atlas;
  if (!at || typeof at !== "object" || typeof at.image !== "string" || !at.frames || typeof at.frames !== "object") return ["not an atlas"];
  const out: string[] = [];
  if (!(at.width > 0 && at.height > 0 && at.width <= ATLAS_MAX && at.height <= ATLAS_MAX)) out.push(`size ${at.width}x${at.height} (max ${ATLAS_MAX})`);
  for (const k of keys) {
    const f = at.frames[k];
    if (!f) { if (!optional.includes(k)) out.push(`no sprite for ${k}`); continue; }
    if (!(f.w > 0 && f.h > 0 && f.x >= 0 && f.y >= 0 && f.x + f.w <= at.width && f.y + f.h <= at.height)) out.push(`${k} is off the image`);
  }
  return out;
}

/** Placeholder atlas frames: a grid of `cell`-px squares, as square as it gets (the image is drawn by shop.ts). */
export function placeholderAtlas(keys: string[], cell = 64): Atlas {
  const cols = Math.max(1, Math.ceil(Math.sqrt(keys.length)));
  const rows = Math.max(1, Math.ceil(keys.length / cols));
  const frames: Record<string, AtlasFrame> = {};
  keys.forEach((k, i) => { frames[k] = { x: (i % cols) * cell, y: Math.floor(i / cols) * cell, w: cell, h: cell }; });
  return { image: "", width: cols * cell, height: rows * cell, frames };
}

/** CSS background numbers that show `frame` of the atlas scaled to fit a `box`-px square, or `box` x `boxH` px (aspect kept, centred). */
export function spriteCss(a: Atlas, f: AtlasFrame, box: number, boxH = box): { size: string; pos: string; w: number; h: number } {
  const s = Math.min(box / f.w, boxH / f.h);
  return { size: `${a.width * s}px ${a.height * s}px`, pos: `${-f.x * s}px ${-f.y * s}px`, w: f.w * s, h: f.h * s };
}

/** The atlas image's URL from the json's URL (`image` relative to it, unless absolute or a data: URL). */
export function atlasImageUrl(jsonUrl: string, image: string): string {
  if (/^(data:|https?:|\/)/.test(image)) return image;
  return jsonUrl.replace(/[^/]*$/, "") + image;
}
