// The games' command bar (the bottom panel of the shared HUD, hud.ts) (owner: "no game menu should require scrolling ... this is not how games work ... create a
// hud around all of these games, and make it so the bottom of the hud has a place for upgrade and status"; "it should
// be a pallette with every single option visible at all times"): a strip along the bottom of the screen with the
// player's status on the left and every build/upgrade as a tile in a grid; the play area shrinks to sit above it.
import { barLayout } from "./commandBarLogic";

export type Tile = { key: string; hot: string; label: string; icon: string; desc: string; onClick: () => void };

export class CommandBar {
  readonly el = document.createElement("div");
  readonly status = document.createElement("div"); // the selection panel (hud.ts fills it)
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
    left.append(this.status);
    this.grid.className = "cmdbar-grid";
    this.el.append(left, this.grid);
    hud.append(this.el);
  }

  /** Lays out `tiles` (all visible: as many rows as they need at this width) and shrinks the play area above. */
  setTiles(tiles: Tile[]) {
    this.grid.replaceChildren();
    this.tiles.clear();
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
    this.fit();
  }

  /** Recomputes the grid for the window's width (call on resize; cheap) and returns the bar's height in px. The shared
   *  HUD (hud.ts) sizes the play area from it. */
  fit(): number {
    const width = this.canvas.parentElement?.clientWidth ?? window.innerWidth;
    const { cols, height, tileW, tileH } = barLayout(this.tiles.size, width);
    this.grid.style.gridTemplateColumns = `repeat(${cols}, var(--tile-w))`;
    this.el.style.setProperty("--tile-w", `${tileW}px`);
    this.el.style.setProperty("--tile-h", `${tileH}px`);
    if (height !== this.height) {
      this.height = height;
      this.el.style.height = `${height}px`;
    }
    return height;
  }

  /** A tile's state: its cost line (or "" / "MAX"), unaffordable, selected, a picture instead of the emoji. */
  update(key: string, s: { cost?: string; disabled?: boolean; on?: boolean; desc?: string; ready?: boolean; cool?: number;
    dim?: boolean; fill?: number }) {
    const b = this.tiles.get(key);
    if (!b) return;
    const c = b.querySelector(".cost")!;
    if (s.cost !== undefined && c.textContent !== s.cost) c.textContent = s.cost;
    b.disabled = !!s.disabled;
    b.classList.toggle("on", !!s.on);
    // a verb's charge: glows green when ready; while recharging greyed with a sweep that empties as it refills
    b.classList.toggle("ready", !!s.ready);
    b.classList.toggle("cooling", (s.cool ?? 0) > 0);
    b.style.setProperty("--cool", `${Math.round((s.cool ?? 0) * 100)}%`);
    // a charge strip (Skimmer): dimmed while empty (still clickable), a refill bar along the bottom edge (0..1)
    b.classList.toggle("dim", !!s.dim);
    b.classList.toggle("fill", s.fill !== undefined);
    if (s.fill !== undefined) b.style.setProperty("--fill", `${Math.round(s.fill * 100)}%`);
    if (s.desc) this.descs.set(key, s.desc);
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

  destroy() { this.el.remove(); }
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
