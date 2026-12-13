// The games' command bar (the bottom panel of the shared HUD, hud.ts) (owner: "no game menu should require scrolling ... this is not how games work ... create a
// hud around all of these games, and make it so the bottom of the hud has a place for upgrade and status"; "it should
// be a pallette with every single option visible at all times"): a strip along the bottom of the screen with the
// player's status on the left and every build/upgrade as a tile in a grid; the play area shrinks to sit above it.
import { BAR_H, PAD, barLayout, coolStep, freeWidth } from "./commandBarLogic";
import { BOARD_GAP, BOARD_W, boardLayout } from "./hudLogic";

export type Tile = { key: string; hot: string; label: string; icon: string; desc: string; onClick: () => void };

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
  /** The board's room at this window width (columns x rows of BOARD_W x BOARD_ROW cells). */
  boardFit = { cols: 0, rows: 0, capacity: 0 };
  /** DOM writes per tile by update() (tests: steady state = 0, a 10 s cooldown <= 21). */
  readonly tileWrites = new Map<string, number>();
  private looks = new Map<string, TileLook>();
  private width = -1;
  private dirty = true;
  private onResize = () => { this.dirty = true; };
  private statusHtml = ""; // the selection (hud.ts); a hovered tile's details show in its place until the pointer leaves
  private hovered: string | null = null;
  private grid = document.createElement("div");
  private tiles = new Map<string, HTMLButtonElement>();
  private descs = new Map<string, string>();
  private height = 0;

  constructor(private readonly canvas: HTMLCanvasElement, hud: HTMLElement) {
    this.el.className = "cmdbar";
    const left = document.createElement("div");
    left.className = "cmdbar-left";
    this.status.className = "cmdbar-status";
    this.hint.className = "hud-hint";
    left.append(this.status, this.hint);
    this.grid.className = "cmdbar-grid";
    this.board.className = "hud-board";
    this.el.append(left, this.grid, this.board);
    hud.append(this.el);
    window.addEventListener("resize", this.onResize);
  }

  /** Lays out `tiles` (all visible: as many rows as they need at this width) and shrinks the play area above. */
  setTiles(tiles: Tile[]) {
    this.grid.replaceChildren();
    this.tiles.clear();
    this.looks.clear();
    for (const t of tiles) {
      const b = document.createElement("button");
      b.className = "cmdtile";
      b.innerHTML = `<span class="hot">${t.hot}</span><span class="ic">${t.icon}</span><span class="nm">${t.label}</span><span class="cost"></span>`;
      b.onclick = t.onClick;
      b.onpointerenter = () => this.show(t.key);
      b.onpointerleave = () => this.show(null);
      this.grid.append(b);
      this.tiles.set(t.key, b);
      this.descs.set(t.key, `<div class="hud-sel-title">${t.label}</div><div class="hud-sel-text">${t.desc}</div>`);
    }
    this.dirty = true;
    this.fit();
  }

  /** Lays the grid and the board out for the window's width and returns the bar's height in px (always BAR_H). Cheap
   *  to call every frame: the width is measured only after a resize or new tiles (CTO D1: no layout reads per frame). */
  fit(): number {
    if (!this.dirty) return this.height;
    this.dirty = false;
    const width = this.canvas.parentElement?.clientWidth ?? window.innerWidth;
    if (width === this.width && this.height) return this.height;
    this.width = width;
    const { cols, height, tileW, tileH } = barLayout(this.tiles.size, width);
    this.grid.style.gridTemplateColumns = `repeat(${cols}, var(--tile-w))`;
    this.el.style.setProperty("--tile-w", `${tileW}px`);
    this.el.style.setProperty("--tile-h", `${tileH}px`);
    this.boardFit = boardLayout(freeWidth(this.tiles.size, width), BAR_H - 2 * PAD);
    this.board.style.gridTemplateColumns = `repeat(${this.boardFit.cols}, var(--hud-board-w))`;
    this.board.style.display = this.boardFit.cols ? "" : "none"; // no room: no empty box (and no flex gap)
    this.board.style.width = `${Math.max(0, this.boardFit.cols * (BOARD_W + BOARD_GAP) - BOARD_GAP)}px`; // contain: size
    if (height !== this.height) {
      this.height = height;
      this.el.style.height = `${height}px`;
    }
    return height;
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
      b.style.setProperty("--cool", `${Math.round(cool * 100)}%`);
      wrote = true;
    }
    // a charge strip (Skimmer): dimmed while empty (still clickable), a refill bar along the bottom edge (0..1)
    flag("dim", !!s.dim);
    const fill = s.fill === undefined ? null : coolStep(s.fill);
    if (fill !== l.fill) {
      if ((fill === null) !== (l.fill === null)) b.classList.toggle("fill", fill !== null);
      if (fill !== null) b.style.setProperty("--fill", `${Math.round(fill * 100)}%`);
      l.fill = fill;
      wrote = true;
    }
    if (wrote) this.tileWrites.set(key, (this.tileWrites.get(key) ?? 0) + 1);
  }

  /** A tile's icon, name and details changed in place (textContent: no HTML from the caller; the bar never re-lays
   *  out, so its size stays put). */
  relabel(key: string, s: { icon: string; label: string; desc: string }) {
    const b = this.tiles.get(key);
    if (!b) return;
    const ic = b.querySelector(".ic"), nm = b.querySelector(".nm");
    if (ic && ic.textContent !== s.icon) ic.textContent = s.icon;
    if (nm && nm.textContent !== s.label) nm.textContent = s.label;
    const d = document.createElement("div");
    const t = document.createElement("div"), x = document.createElement("div");
    t.className = "hud-sel-title"; t.textContent = s.label;
    x.className = "hud-sel-text"; x.textContent = s.desc;
    d.append(t, x);
    this.descs.set(key, d.innerHTML);
    if (this.hovered === key) this.status.innerHTML = d.innerHTML;
  }

  /** A tile's button (a game hooks extra pointer handling on it, e.g. Flintlock's drag-to-swap slots). */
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
    if (!this.hovered) this.status.innerHTML = html;
  }

  private show(key: string | null) {
    this.hovered = key;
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
