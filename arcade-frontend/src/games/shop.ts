// The shared shop popover (plan 2026-12-08 step 2): a stone/iron grid of item sprites over the play area, opened by a
// hotkey or by touching the game's shop building; hover = tooltip (cost + the next level's effect, or MAX), a left
// (or right) click buys. Scrolls only where even the smallest tiles have no room (shopLogic.scrolled). Pictures come from the game's sprite atlas (public/sprites/<game>/
// shop.json), or from a placeholder atlas drawn once into a 2D canvas while the artist's atlas doesn't exist (no WebGL
// per item, tech D1). All of the look lives in hud.css (.shop-*).
import {
  ClosedGuard, DEFAULT_HINT, onRect, artPendingKeys, shopDefLayout, atlasImageUrl, atlasProblems, atlasUrl, costText, groupFrames, hasAtlas, picBox, isMax, placeholderAtlas, shopClick, spriteCss, tooltip,
  CARD, type Atlas, type ShopDef, type ShopGroup, type ShopItem,
  besideSpans, BESIDE_GAP, EDGE_CHROME, FRAME, HEAD_H, isPoor, PART_SIZES, partsSize, TIP_H,
} from "./shopLogic";
import { cropToContent } from "./commandBar";
import { SPRITE_VER, spriteJsonUrl } from "../spriteVersion";

/** Atlas JSONs: content-versioned in builds (never stale, cached by the browser); the dev server revalidates. */
const atlasFetch = (url: string) => fetch(spriteJsonUrl(url), SPRITE_VER ? {} : { cache: "no-cache" });

/** The game's atlas: the artist's if it is there and complete, else placeholder icons drawn into one canvas. */
export async function loadAtlas(game: string, def: ShopDef): Promise<Atlas> {
  const keys = def.items.map((i) => i.key);
  if (!hasAtlas(game)) return drawPlaceholders(def); // no atlas shipped: no request (no 404 in the console)
  try {
    const url = atlasUrl(game);
    const r = await atlasFetch(url);
    if (r.ok && (r.headers.get("content-type") ?? "").includes("json")) {
      const a = await r.json();
      const bad = atlasProblems(a, keys, artPendingKeys(def)); // a pending item's cell shows its placeholder (fit)
      if (!bad.length) return { ...a, image: atlasImageUrl(url, a.image) };
      console.warn(`shop atlas for ${game} not used:`, bad.join("; "));
    }
  } catch { /* no atlas yet: placeholders */ }
  return drawPlaceholders(def);
}

/** A group's atlas (public/sprites/<game>/<atlas>.json, e.g. Chonk's items.json): the artist's frames, else placeholders. */
export async function loadGroupAtlas(game: string, g: ShopGroup, artOnly = false): Promise<Atlas> {
  const keys = groupFrames(g);
  if (artOnly && !hasAtlas(game)) throw new Error("no pictures yet");
  try {
    const url = `/sprites/${game}/${g.atlas}.json`;
    const r = await atlasFetch(url);
    if (r.ok && (r.headers.get("content-type") ?? "").includes("json")) {
      const a = await r.json();
      const bad = atlasProblems(a, keys, g.items.filter((i) => i.artPending).map((i) => i.key)); // pending: placeholder (fit)
      if (!bad.length) return { ...a, image: atlasImageUrl(url, a.image) };
      console.warn(`${g.atlas} atlas for ${game} not used:`, bad.join("; "));
    }
  } catch { /* placeholders */ }
  if (artOnly) throw new Error(`the pictures for ${game}'s shop aren't there`);
  return drawPlaceholders({ title: g.title, key: "", items: g.items });
}

function drawPlaceholders(def: ShopDef): Atlas {
  const a = placeholderAtlas(def.items.map((i) => i.key));
  const cv = document.createElement("canvas");
  cv.width = a.width; cv.height = a.height;
  const g = cv.getContext("2d");
  if (g) {
    g.textAlign = "center"; g.textBaseline = "middle"; g.font = "40px serif";
    for (const it of def.items) {
      const f = a.frames[it.key];
      g.fillText(it.placeholder, f.x + f.w / 2, f.y + f.h / 2 + 2);
    }
  }
  return { ...a, image: cv.toDataURL() };
}

export class Shop {
  readonly el = document.createElement("div");
  private grid = document.createElement("div");
  private tipTitle = document.createElement("div");
  private tipLines = document.createElement("div");
  private cells = new Map<string, { el: HTMLButtonElement; pic: HTMLSpanElement; lv: HTMLSpanElement; cost: HTMLSpanElement; sell: HTMLSpanElement;
    nm?: HTMLSpanElement; ln?: HTMLSpanElement }>();
  private atlasOf = new Map<string, number>(); // a group item's key -> its group (its atlas)
  private groupAtlas: (Atlas | null)[] = [];
  private items = new Map<string, ShopItem>();
  private atlas: Atlas | null = null;
  private hover: string | null = null;
  private gold = 0;
  private cell = 0;
  private cols = 0;
  private wide = 0; // the popover's width, and its height while the grid scrolls
  private tall = 0;
  private groupEls: { head: HTMLElement; keys: string[] }[] = [];
  private stateKey = "";
  private guard = new ClosedGuard();
  private pics = new Map<string, string>(); // a game's own picture per item (Castle Squabble's baked buildings)

  constructor(hud: HTMLElement, private readonly def: ShopDef, game: string, private readonly onBuy: (key: string) => void,
    private readonly onSell?: (key: string) => void, icons?: Promise<Atlas | null>) { // icons: the game loads its atlas itself (null: stand-ins)
    this.el.className = ["shop", def.cards ? "cards" : "", def.bigPics ? "big" : "", def.paleHover ? "pale" : ""].filter(Boolean).join(" ");
    this.el.hidden = true;
    const head = document.createElement("div");
    head.className = "shop-head";
    const title = document.createElement("span");
    title.textContent = `${def.title} (${def.key.toUpperCase()})`;
    const close = document.createElement("button");
    close.className = "shop-close"; close.textContent = "✕"; close.title = "Close (Esc)";
    close.onclick = () => this.close();
    this.title = title;
    head.append(title, close);
    if (def.compactWhenLow && def.groups?.length) { // the sections' heading buttons, shown in the low layout only
      const tabs = document.createElement("div");
      tabs.className = "shop-tabs"; tabs.hidden = true;
      [{ tab: def.tab, title: def.title }, ...def.groups].forEach((s, i) => {
        const b = document.createElement("button");
        b.className = "shop-tab"; b.textContent = s.tab ?? s.title; b.title = s.title;
        b.onclick = () => { this.section = i; this.paintSection(); };
        tabs.append(b);
        this.tabEls.push(b);
      });
      this.tabs = tabs;
      head.replaceChildren(title, tabs, close);
    }
    this.grid.className = def.groups?.length ? "shop-grid grouped" : "shop-grid";
    const tip = document.createElement("div");
    tip.className = "shop-tip";
    this.tipTitle.className = "shop-tip-title";
    this.tipLines.className = "shop-tip-lines";
    tip.append(this.tipTitle, this.tipLines);
    this.tip = tip;
    this.el.append(head, this.grid, tip);
    this.el.addEventListener("contextmenu", (e) => e.preventDefault());
    const cell = (it: { key: string; hot?: string }) => {
      const b = document.createElement("button");
      b.className = "shop-cell";
      const hot = document.createElement("span"); hot.className = "hot"; hot.textContent = it.hot ?? "";
      const pic = document.createElement("span"); pic.className = "pic";
      const lv = document.createElement("span"); lv.className = "lv";
      const cost = document.createElement("span"); cost.className = "cost";
      const sell = document.createElement("span"); sell.className = "shop-sell"; sell.hidden = true;
      b.append(hot, pic, lv, cost, sell);
      const text = (cls: string) => { const e = document.createElement("span"); e.className = cls; b.append(e); return e; };
      const card = def.cards ? { nm: text("nm"), ln: text("ln") } : {};
      b.onpointerenter = () => { this.hover = it.key; this.paintTip(); };
      b.onpointerleave = () => { if (this.hover === it.key) { this.hover = null; this.paintTip(); } };
      // a click on a cell is the shop's alone (tech F2): never a shot, a walk order or a move in the game under it
      b.onpointerdown = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (shopClick(e.button) !== "buy") return;
        // an owned item's "Sell" chip sells (step 8): a click there never buys
        if (!sell.hidden && e.target === sell) { if (!b.classList.contains("off")) this.onSell?.(it.key); }
        else if (!b.classList.contains("off") && !b.classList.contains("max") && !b.classList.contains("full")) this.onBuy(it.key);
        this.hover = it.key; this.paintTip();
      };
      this.grid.append(b);
      this.cells.set(it.key, { el: b, pic, lv, cost, sell, ...card });
    };
    for (const it of def.items) cell(it);
    (def.groups ?? []).forEach((g, gi) => {
      const head = document.createElement("div");
      head.className = "shop-group"; head.textContent = g.title;
      this.grid.append(head);
      this.groupEls.push({ head, keys: g.items.map((i) => i.key) });
      for (const it of g.items) { cell(it); this.atlasOf.set(it.key, gi); }
      this.groupAtlas.push(null);
      const load = (wait: number) => { loadGroupAtlas(game, g, def.artOnly).then((a) => { this.groupAtlas[gi] = a; this.cell = 0; })
        .catch(() => { if (def.artOnly && hasAtlas(game) && !this.gone) setTimeout(() => load(Math.min(30, wait * 2)), wait * 1000); }); };
      load(2);
    });
    hud.append(this.el);
    if (def.items.length) (icons ? icons.then((a) => a ?? drawPlaceholders(def)) : loadAtlas(game, def)).then((a) => { this.atlas = a; this.cell = 0; this.stateKey = ""; }).catch(() => { /* icons stay blank */ });
  }

  private title: HTMLElement | null = null;
  private tip: HTMLElement | null = null;
  private tabs: HTMLElement | null = null;
  private tabEls: HTMLElement[] = [];
  private section = 0;
  private compact = false;
  private edge = false;
  /** The low layout: the open section's tiles and its pressed button; else every tile under its heading. */
  private paintSection() {
    const on = this.compact && !!this.tabs;
    if (this.tabs) { this.tabs.hidden = !on; this.title!.hidden = on; }
    this.tabEls.forEach((b, i) => { b.classList.toggle("on", i === this.section); b.setAttribute("aria-pressed", `${i === this.section}`); });
    if (this.tip) this.tip.hidden = this.compact || this.edge;
    this.el.classList.toggle("compact", this.compact);
    this.el.classList.toggle("edge", this.edge); // on the window's bottom edge, over the bottom panel (hud.css)
    for (const { key } of this.def.items) this.cells.get(key)!.el.hidden = on && this.section !== 0;
    this.groupEls.forEach(({ head, keys }, i) => { head.hidden = this.compact; for (const k of keys) this.cells.get(k)!.el.hidden = on && this.section !== i + 1; });
  }
  private gone = false;
  /** Are its pictures there? Always, but for a shop without stand-ins (artOnly). */
  get ready() { return !this.def.artOnly || ((!this.def.items.length || !!this.atlas) && this.groupAtlas.every(Boolean)); }
  get isOpen() { return !this.el.hidden; }
  /** The popover's height in px (0 when closed). */
  get height() { return this.isOpen ? this.el.offsetHeight : 0; }
  open() { if (this.ready) this.el.hidden = false; }
  close() {
    if (this.isOpen) this.guard.closed(this.el.getBoundingClientRect(), performance.now()); // where it was, for covers()
    this.el.hidden = true; this.hover = null;
  }
  /** One drawn frame (the just-closed guard counts them). */
  frame() { this.guard.frame(); }
  /** Does a click at (clientX, clientY) belong to this popover: it is open there, or it closed there a moment ago
   *  (ClosedGuard)? The game under it must then not act on the click. */
  covers(x: number, y: number): boolean {
    if (this.isOpen) return onRect(this.el.getBoundingClientRect(), x, y);
    return this.guard.swallows(x, y, performance.now());
  }
  toggle() { if (this.isOpen) this.close(); else this.open(); }

  /** The popover's width in px as last laid out (0 before its first `fit`). */
  get width() { return this.wide; }
  /** Fits the grid into the play area (`w` x `h` px, between the HUD bars); cheap when nothing changed. */
  fit(w: number, h: number, bottom: number) {
    const L = shopDefLayout(this.def, w, h, bottom);
    this.el.style.bottom = `${L.edge ? Math.max(2, Math.min(6, h + bottom - 2 - L.height)) : bottom + 8}px`;
    const tall = L.fits ? 0 : L.height;
    if (L.cell === this.cell && L.cols === this.cols && L.width === this.wide && tall === this.tall && !!L.compact === this.compact && !!L.edge === this.edge) return;
    if (!!L.compact !== this.compact || !!L.edge !== this.edge) { this.compact = !!L.compact; this.edge = !!L.edge; this.section = 0; this.paintSection(); }
    this.cols = L.cols; this.wide = L.width; this.tall = tall;
    this.grid.style.maxHeight = tall ? `${tall - (L.edge ? EDGE_CHROME : HEAD_H + TIP_H + 2 * FRAME)}px` : ""; this.grid.style.overflowY = tall ? "auto" : "";
    this.el.style.width = `${L.width}px`;
    this.cell = L.cell;
    this.el.style.setProperty("--shop-cell", `${L.cell}px`);
    const spans = L.beside ? besideSpans(this.groupEls.map((g) => g.keys.length)) : null;
    this.grid.style.gridTemplateColumns = spans ? spans.map(([, n]) => `repeat(${n}, var(--shop-cell))`).join(` ${BESIDE_GAP}px `) : `repeat(${L.cols}, var(--shop-cell))`;
    this.groupEls.forEach(({ head, keys }, i) => { // beside each other: headings on the first row, tiles under them
      head.style.gridArea = spans ? `1 / ${spans[i][0]} / 2 / span ${spans[i][1]}` : "";
      keys.forEach((k, j) => { this.cells.get(k)!.el.style.gridArea = spans ? `2 / ${spans[i][0] + j}` : ""; });
    });
    for (const [k, c] of this.cells) { this.paintCell(k); const it = this.items.get(k); if (it) this.paintCost(c.cost, it); }
  }

  private paintCell(k: string) {
    const c = this.cells.get(k)!, box = picBox(this.cell, !!this.def.bigPics);
    if (!this.cell || this.paintPic(k)) return;
    const gi = this.atlasOf.get(k);
    const atlas = gi === undefined ? this.atlas : this.groupAtlas[gi];
    const f = atlas?.frames[this.items.get(k)?.frame ?? k];
    if (atlas && !f) { // art pending (shopLogic artPendingKeys): the placeholder glyph until the frame lands
      Object.assign(c.pic.style, { width: `${box}px`, height: `${box}px`, fontSize: `${Math.round(box * 0.8)}px`,
        lineHeight: `${box}px`, textAlign: "center", backgroundImage: "none" });
      c.pic.textContent = (gi === undefined ? this.def.items : this.def.groups![gi].items).find((i) => i.key === k)?.placeholder ?? "";
      return;
    }
    if (!atlas || !f) return;
    const k1 = this.cell / CARD.cell;
    const s = this.def.cards ? spriteCss(atlas, f, CARD.picW * k1, CARD.picH * k1) : spriteCss(atlas, f, box);
    c.pic.textContent = "";
    Object.assign(c.pic.style, { width: `${s.w}px`, height: `${s.h}px`, backgroundImage: `url("${atlas.image}")`,
      backgroundSize: s.size, backgroundPosition: s.pos });
  }

  /** An item's picture from the game (a baked sprite), over its atlas frame; set once per item. */
  picture(key: string, img: HTMLCanvasElement) {
    if (this.pics.has(key) || !this.cells.has(key)) return;
    this.pics.set(key, cropToContent(img).toDataURL());
    this.paintPic(key);
  }

  private paintPic(k: string): boolean {
    const url = this.pics.get(k), c = this.cells.get(k);
    if (!url || !c || !this.cell) return false;
    const box = Math.round(this.cell * 0.72);
    c.pic.textContent = "";
    Object.assign(c.pic.style, { width: `${box}px`, height: `${box}px`, backgroundImage: `url("${url}")`,
      backgroundSize: "contain", backgroundPosition: "center", backgroundRepeat: "no-repeat" });
    return true;
  }

  /** The items' levels and prices and your gold (DOM only touched when something changed, tech 1.1). */
  update(items: ShopItem[], gold: number, disabled = false) {
    const g = Math.floor(gold);
    const key = JSON.stringify([items.map((i) => [i.key, i.level, i.cost, i.badge, i.held, i.full, i.about, i.sell, i.fullText, i.extra, i.price, i.poor, i.parts, i.frame, i.mark, i.head, i.foot, i.use, i.line]), g, disabled, !!this.atlas]);
    if (key === this.stateKey) return;
    this.stateKey = key;
    this.gold = g;
    for (const it of items) {
      const was = this.items.get(it.key)?.frame;
      this.items.set(it.key, it);
      const c = this.cells.get(it.key);
      if (!c) continue;
      if (it.frame !== was) this.paintCell(it.key);
      c.lv.textContent = it.badge ?? `${it.level}/${it.max}`;
      this.paintCost(c.cost, it);
      c.el.classList.toggle("off", disabled); // not `disabled`: a disabled button gets no hover, and the tooltip must show
      c.el.classList.toggle("max", isMax(it) || !!it.held);
      c.el.classList.toggle("poor", !isMax(it) && !it.held && isPoor(it, g));
      c.el.classList.toggle("full", !!it.full);
      c.sell.hidden = it.sell === undefined;
      if (c.nm) c.nm.textContent = it.label;
      if (c.ln) c.ln.textContent = it.line ?? "";
      if (it.sell !== undefined) c.sell.textContent = `Sell ${it.sell}g`;
      c.el.setAttribute("aria-label", c.nm ? [it.label, it.line, it.badge, costText(it)].filter(Boolean).join(", ") : it.item ? `${it.label}${it.badge ? `, ${it.badge}` : ""}, ${costText(it)}` : `${it.label}, level ${it.level} of ${it.max}, ${costText(it)}`);
    }
    this.paintTip();
  }

  /** The tile's price: text top right, or (a multi-good price with `parts`) amounts with the atlas's small icons in
   *  the bottom row; without the atlas yet, the amounts alone ("30+10"). */
  private paintCost(el: HTMLSpanElement, it: ShopItem) {
    const parts = !isMax(it) && !it.held ? it.parts : undefined;
    const size = parts?.length ? partsSize(this.cell || Infinity, parts) : 0;
    el.className = parts?.length ? `cost parts${size ? ` t${size}` : ""}` : "cost";
    if (!parts?.length) { el.textContent = costText(it); return; }
    const a = this.atlas;
    if (!a || parts.some((q) => !a.frames[q.key])) { el.textContent = parts.map((q) => q.n).join("+"); return; }
    el.replaceChildren(...parts.flatMap((q) => {
      const n = document.createElement("b"); n.textContent = String(q.n);
      const ic = document.createElement("i"); ic.className = "ic"; ic.title = q.key.replace("fang-", "");
      const css = spriteCss(a, a.frames[q.key], PART_SIZES[size].icon);
      Object.assign(ic.style, { backgroundImage: `url("${a.image}")`, backgroundSize: css.size, backgroundPosition: css.pos });
      return [n, ic];
    }));
  }

  private paintTip() {
    const it = this.hover ? this.items.get(this.hover) : null;
    if (!it) {
      this.tipTitle.textContent = "Hover an item";
      this.tipLines.replaceChildren(Object.assign(document.createElement("div"), { textContent: this.def.hint ?? DEFAULT_HINT }));
      return;
    }
    const t = tooltip(it, this.gold);
    this.tipTitle.textContent = t.title;
    this.tipLines.replaceChildren(...t.lines.map((l, i) => {
      const d = document.createElement("div");
      d.textContent = l;
      // what it does: two lines (hud.css) where the 84 px strip has room for them
      if ((it.item && i > 0) || (l === it.about && t.lines.length < 3)) d.className = "about";
      else if (i === 0) d.className = isMax(it) ? "max" : t.can ? "cost" : "cost poor";
      return d;
    }));
  }

  destroy() { this.gone = true; this.el.remove(); }
}
