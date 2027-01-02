// The games' command bar (the bottom panel of the shared HUD, hud.ts) (owner: "no game menu should require scrolling ... this is not how games work ... create a
// hud around all of these games, and make it so the bottom of the hud has a place for upgrade and status"; "it should
// be a pallette with every single option visible at all times"): a strip along the bottom of the screen with the
// player's status on the left and every build/upgrade as a tile in a grid; the play area shrinks to sit above it.
import { ROW_H, TILE_H, barLayout, coolStep, freeWidth, freeWidthGrid, gridLayout, leftWidth, narrowGrid, newsBoardFree, splitBoardW, type SplitBar, type TileGrid } from "./commandBarLogic";
import { BOARD_GAP, BOARD_W, boardLayout } from "./hudLogic";

/** `blank`: an empty recessed cell that keeps a fixed grid's shape (no hotkey, no click, no details). */
export type Tile = { key: string; hot: string; label: string; icon: string; desc: string; onClick: () => void; blank?: boolean;
  /** a second tile that shares this one's cell: two halves side by side, each with its own key */ half?: Tile };

/** What a tile shows (commandBar update): the last written look, so the DOM is touched only on change (CTO D3). */
type TileLook = { cost: string; disabled: boolean; on: boolean; ready: boolean; cooling: boolean; cool: number; coolAt: number;
  dim: boolean; fill: number | null };

export class CommandBar {
  readonly el = document.createElement("div");
  readonly status = document.createElement("div"); // the selection panel (hud.ts fills it)
  /** The hint row under the status box (hud.ts: tips, the one-time afford tip): a fixed carved groove. */
  readonly hint = document.createElement("div");
  /** The board (hud.ts board): the panel's free cells right of the tiles. */
  readonly board = document.createElement("div");
  /** Opt-in (Fang, art 2026-12-20 "no unused screen space"): the panel's free width right of the tiles and the board,
   *  a recessed message column that holds the hint row (the game's priority slot), so the bottom groove goes. */
  readonly news: HTMLDivElement | null = null;
  /** The board's room at this window width (columns x rows of BOARD_W x BOARD_ROW cells). */
  boardFit = { cols: 0, rows: 0, capacity: 0 };
  /** DOM writes per tile by update() (tests: steady state = 0, a 10 s cooldown <= 21). */
  readonly tileWrites = new Map<string, number>();
  private looks = new Map<string, TileLook>();
  private icons = new Map<string, string>(); // relabel's markup per tile
  private dirty = true;
  private boardFilled = false;
  private onResize = () => { this.dirty = true; };
  private statusHtml = ""; // the selection (hud.ts); a hovered tile's details show in its place until the pointer leaves
  private hovered: string | null = null;
  private grid = document.createElement("div");
  private tiles = new Map<string, HTMLButtonElement>();
  /** Each tile's cooldown sweep and charge bar (child layers; update writes their transform). */
  private layers = new Map<string, { sweep: HTMLElement; fillbar: HTMLElement }>();
  private descs = new Map<string, string>();
  private height = 0;
  /** The grid's narrow layout is on (a phone held upright). */
  narrow = false;
  /** The window's width as last measured (fit). */
  width = 0;
  /** The bottom-panel message log (hud.ts fills its rows; null in games without one). */
  readonly log: HTMLDivElement | null = null;
  /** With the log: a hovered tile's details cover the whole left column (log + status), only while hovered. */
  private desc: HTMLDivElement | null = null;
  private leftW = 0;
  /** The board's width in a split panel (px; splitBoardW). */
  boardW = 0;

  private readonly tileGrid: TileGrid | null;
  /** Split panels (CTF, docs/art/arcade-hud.md "Capture the Flag bottom panel"): the first tiles in a grid at the left
   *  edge, the other tiles right beside them, then the log column (takes what is left) and the board (splitBoardW wide). */
  private readonly split: SplitBar | null;
  private leadGrid: HTMLDivElement | null = null;

  constructor(private readonly canvas: HTMLCanvasElement, hud: HTMLElement, opts: { log?: boolean; grid?: TileGrid; split?: SplitBar; news?: boolean } = {}) {
    this.tileGrid = opts.grid ?? null;
    this.split = opts.split && opts.grid ? opts.split : null;
    this.el.className = "cmdbar";
    if (this.tileGrid && this.tileGrid.tile < TILE_H) this.el.classList.add("small-tiles");
    const left = document.createElement("div");
    left.className = "cmdbar-left";
    this.status.className = "cmdbar-status";
    this.hint.className = "hud-hint";
    const statusBox = document.createElement("div"); // flex item; the status inside is a relayout boundary (CTO D7)
    statusBox.className = "cmdbar-status-box";
    statusBox.append(this.status);
    if (opts.log) { // the log on top, the status shrinks to a 2-line strip under it (docs/art/arcade-hud.md)
      this.el.classList.add("has-log");
      this.log = document.createElement("div");
      this.log.className = "hud-log";
      this.desc = document.createElement("div");
      this.desc.className = "cmdbar-desc";
      left.append(this.log, statusBox, this.desc);
    } else left.append(statusBox);
    this.grid.className = "cmdbar-grid";
    this.board.className = "hud-board";
    if (this.split) { // actions | inventory | log column | board
      this.el.classList.add("split");
      this.leadGrid = document.createElement("div");
      this.leadGrid.className = "cmdbar-grid cmdbar-lead";
      this.leadGrid.style.gridTemplateColumns = `repeat(${this.split.lead.cols}, var(--tile-w))`;
      this.el.append(this.leadGrid, this.grid, left, this.board, this.hint);
    } else if (opts.news) { // status | tiles | board | the message column holding the hint (hud.css .cmdbar.news)
      this.el.classList.add("news");
      this.news = document.createElement("div");
      this.news.className = "hud-news";
      this.news.append(this.hint);
      this.el.append(left, this.grid, this.board, this.news);
    } else this.el.append(left, this.grid, this.board, this.hint); // the hint: across the bottom (hud.css)
    hud.append(this.el);
    window.addEventListener("resize", this.onResize);
  }

  /** Lays out `tiles` (all visible: as many rows as they need at this width) and shrinks the play area above. */
  setTiles(tiles: Tile[]) {
    this.grid.replaceChildren();
    this.leadGrid?.replaceChildren();
    const lead = this.split ? this.split.lead.cols * this.split.lead.rows : 0;
    this.tiles.clear();
    this.layers.clear();
    this.looks.clear();
    this.icons.clear();
    const put = (t: Tile, into: HTMLElement): void => {
      if (t.half) { // both in one cell
        const pair = document.createElement("div"); pair.className = "cmdpair"; into.append(pair);
        put({ ...t, half: undefined }, pair); put(t.half, pair); return;
      }
      const b = document.createElement("button");
      b.className = "cmdtile";
      if (t.blank) { // a blank recess: holds the grid's shape
        b.className = "cmdtile empty blank";
        b.disabled = true;
        into.append(b);
        return;
      }
      b.innerHTML = `<span class="hot">${t.hot}</span><span class="ic">${t.icon}</span><span class="nm">${t.label}</span><span class="cost"></span>`;
      const sweep = document.createElement("i"), fillbar = document.createElement("i");
      sweep.className = "sweep"; fillbar.className = "fillbar";
      b.append(sweep, fillbar);
      this.layers.set(t.key, { sweep, fillbar });
      b.onclick = t.onClick;
      b.onpointerenter = () => this.show(t.key);
      b.onpointerleave = () => this.show(null);
      into.append(b);
      this.tiles.set(t.key, b);
      this.descs.set(t.key, `<div class="hud-sel-title">${t.label}</div><div class="hud-sel-text">${t.desc}</div>`);
    };
    tiles.forEach((t, i) => put(t, i < lead ? this.leadGrid! : this.grid));
    this.dirty = true;
    this.fit();
  }

  /** Lays the grid and the board out for the window's width and returns the bar's height in px (always BAR_H). Cheap
   *  to call every frame: the width is measured only after a resize or new tiles (CTO D1: no layout reads per frame). */
  fit(): number {
    if (!this.dirty) return this.height;
    this.dirty = false;
    const width = this.width = this.canvas.parentElement?.clientWidth ?? window.innerWidth;
    const narrow = this.tileGrid ? narrowGrid(this.tileGrid, width) : null;
    const leftW = narrow ? narrow.left : leftWidth(!!this.log, width);
    this.el.classList.toggle("narrow", this.narrow = !!narrow);
    if (leftW !== this.leftW) { this.leftW = leftW; this.el.style.setProperty("--hud-left-w", `${leftW}px`); }
    const n = this.grid.children.length; // every cell, blanks included
    const { cols, height, tileW, tileH } = this.tileGrid ? gridLayout(this.tileGrid, width) : barLayout(n, width, leftW);
    this.grid.style.gridTemplateColumns = `repeat(${cols}, var(--tile-w))`;
    this.el.style.setProperty("--tile-w", `${tileW}px`);
    this.el.style.setProperty("--tile-h", `${tileH}px`);
    this.boardW = this.split ? splitBoardW(width) : 0;
    const free = this.split ? this.boardW : this.tileGrid ? freeWidthGrid(width, leftW, this.tileGrid) : freeWidth(n, width, leftW);
    this.boardFit = boardLayout(this.news ? newsBoardFree(free, BOARD_W, BOARD_GAP) : free, ROW_H); // Fang: room for the message column
    this.board.style.gridTemplateColumns = `repeat(${this.boardFit.cols}, var(--hud-board-w))`;
    this.showBoard();
    if (height !== this.height) {
      this.height = height;
      this.el.style.height = `${height}px`;
    }
    return height;
  }

  /** Hud: whether the board slot has anything in it. An empty board takes no room (display none, no flex gap), so a
   *  game's own panels beside the tiles (Skimmer's minimap and board) keep their place. */
  setBoardFilled(on: boolean) {
    if (on === this.boardFilled) return;
    this.boardFilled = on;
    this.showBoard();
  }

  private showBoard() {
    const on = this.boardFilled && this.boardFit.cols > 0; // no room or nothing to show: no empty box
    this.board.style.display = on ? "" : "none";
    const w = this.split ? this.boardW : this.boardFit.cols * (BOARD_W + BOARD_GAP) - BOARD_GAP;
    this.board.style.width = on ? `${w}px` : "0px"; // contain: size
  }

  /** A tile's state: its cost line (or "" / "MAX"), unaffordable, selected, a picture instead of the emoji. Call it
   *  every frame if you like: `cool`/`fill` are rounded to 5 % steps and written at most 10x/s, and nothing is written
   *  unless the look changed (CTO D3). */
  update(key: string, s: { cost?: string; disabled?: boolean; on?: boolean; desc?: string; ready?: boolean; cool?: number;
    dim?: boolean; fill?: number }, now = performance.now()) {
    const b = this.tiles.get(key);
    if (!b) return;
    if (s.desc) this.descs.set(key, s.desc);
    let l = this.looks.get(key);
    if (!l) {
      l = { cost: "", disabled: false, on: false, ready: false, cooling: false, cool: 0, coolAt: -Infinity, dim: false, fill: null };
      this.looks.set(key, l);
    }
    let wrote = false;
    if (s.cost !== undefined && s.cost !== l.cost) { l.cost = s.cost; b.querySelector(".cost")!.textContent = s.cost; wrote = true; }
    const flag = (name: "disabled" | "on" | "ready" | "dim", v: boolean) => {
      if (l![name] === v) return;
      l![name] = v;
      if (name === "disabled") b.disabled = v; else b.classList.toggle(name, v);
      wrote = true;
    };
    flag("disabled", !!s.disabled);
    flag("on", !!s.on);
    // a verb's charge: glows when ready; while recharging greyed with a sweep that empties as it refills
    flag("ready", !!s.ready);
    const cool = coolStep(s.cool ?? 0);
    if ((cool > 0) !== l.cooling) { l.cooling = cool > 0; b.classList.toggle("cooling", l.cooling); wrote = true; }
    if (cool !== l.cool && (cool === 0 || l.cool === 0 || now - l.coolAt >= 100)) {
      l.cool = cool; l.coolAt = now;
      // the sweep is a child layer scaled from the bottom: a transform, no layout, no inherited custom property (CTO D7)
      this.layers.get(key)!.sweep.style.transform = `scaleY(${Math.round(cool * 100) / 100})`;
      wrote = true;
    }
    // a charge strip (Skimmer): dimmed while empty (still clickable), a refill bar along the bottom edge (0..1)
    flag("dim", !!s.dim);
    const fill = s.fill === undefined ? null : coolStep(s.fill);
    if (fill !== l.fill) {
      if ((fill === null) !== (l.fill === null)) b.classList.toggle("fill", fill !== null);
      if (fill !== null) this.layers.get(key)!.fillbar.style.transform = `scaleX(${Math.round(fill * 100) / 100})`;
      l.fill = fill;
      wrote = true;
    }
    if (wrote) this.tileWrites.set(key, (this.tileWrites.get(key) ?? 0) + 1);
  }

  /** A tile's icon, name and details changed in place (textContent; the bar never re-lays out, so its size stays put).
   *  `svg`: the icon is the game's own markup (an inline SVG or an atlas span), written only when it changes. */
  relabel(key: string, s: { icon: string; label: string; desc: string; svg?: boolean }) {
    const b = this.tiles.get(key);
    if (!b) return;
    const ic = b.querySelector(".ic"), nm = b.querySelector(".nm");
    if (ic && s.svg) { if (this.icons.get(key) !== s.icon) { this.icons.set(key, s.icon); ic.innerHTML = s.icon; } }
    else if (ic && ic.textContent !== s.icon) ic.textContent = s.icon;
    if (nm && nm.textContent !== s.label) nm.textContent = s.label;
    const d = document.createElement("div");
    const t = document.createElement("div"), x = document.createElement("div");
    t.className = "hud-sel-title"; t.textContent = s.label;
    x.className = "hud-sel-text"; x.textContent = s.desc;
    d.append(t, x);
    this.descs.set(key, d.innerHTML);
    if (this.hovered === key) (this.desc ?? this.status).innerHTML = d.innerHTML;
  }

  /** A tile's button (a game sets a class on it). */
  tileEl(key: string): HTMLButtonElement | undefined { return this.tiles.get(key); }

  picture(key: string, img: HTMLCanvasElement) {
    const b = this.tiles.get(key);
    const ic = b?.querySelector(".ic");
    if (!ic || ic.querySelector("img")) return;
    const pic = document.createElement("img");
    pic.src = cropToContent(img).toDataURL();
    ic.replaceChildren(pic);
  }

  /** The selection panel's content (hud.ts); shown unless a tile is hovered. */
  setStatus(html: string) {
    this.statusHtml = html;
    if (!this.hovered || this.desc) patchHtml(this.status, html);
  }

  private show(key: string | null) {
    this.hovered = key;
    if (this.desc) { // the log stays; the details cover the left column while the pointer is on the tile
      this.desc.innerHTML = key ? this.descs.get(key) ?? "" : "";
      this.desc.classList.toggle("on", !!key);
      return;
    }
    this.status.innerHTML = key ? this.descs.get(key) ?? this.statusHtml : this.statusHtml;
  }

  destroy() { window.removeEventListener("resize", this.onResize); this.el.remove(); }
}

/** The baked image trimmed to its opaque pixels (a building sits in the middle of a lot of empty space). */
export function cropToContent(img: HTMLCanvasElement): HTMLCanvasElement {
  const g = img.getContext("2d");
  if (!g) return img;
  const { width: w, height: h } = img, d = g.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (d[(y * w + x) * 4 + 3] > 24) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) return img;
  const out = document.createElement("canvas");
  out.width = x1 - x0 + 2; out.height = y1 - y0 + 2;
  out.getContext("2d")!.drawImage(img, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

/** Writes `html` into `target`, keeping its elements when only text changed (a unit's HP ticking down): the new markup
 *  is parsed in a template (no style work), and if it has the same elements and attributes only the changed text nodes
 *  are written, so the status box gets no new elements to style, just a text relayout inside its contained box
 *  (CTO D7). Anything else (or no <template> support): plain innerHTML. Returns true when it patched in place. */
export function patchHtml(target: HTMLElement, html: string): boolean {
  const t = document.createElement("template") as HTMLTemplateElement;
  if (!t.content || !target.childNodes) { target.innerHTML = html; return false; }
  t.innerHTML = html;
  const texts: [Node, string][] = [];
  if (!sameShape(target, t.content, texts)) { target.innerHTML = html; return false; }
  for (const [n, v] of texts) n.nodeValue = v;
  return true;
}

function sameShape(a: Node, b: Node, texts: [Node, string][]): boolean {
  const ca = a.childNodes, cb = b.childNodes;
  if (ca.length !== cb.length) return false;
  for (let i = 0; i < ca.length; i++) {
    const x = ca[i], y = cb[i];
    if (x.nodeType !== y.nodeType) return false;
    if (x.nodeType === 3) { if (x.nodeValue !== y.nodeValue) texts.push([x, y.nodeValue ?? ""]); continue; }
    if (x.nodeType !== 1) return false;
    const ex = x as Element, ey = y as Element;
    if (ex.tagName !== ey.tagName || ex.attributes.length !== ey.attributes.length) return false;
    for (const at of Array.from(ey.attributes)) if (ex.getAttribute(at.name) !== at.value) return false;
    if (!sameShape(x, y, texts)) return false;
  }
  return true;
}
