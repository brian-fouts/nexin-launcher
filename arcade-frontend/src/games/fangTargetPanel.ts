// Of Fire and Fang: the Village popover and its buttons (docs/art/of-fire-and-fang-village.md): ten rows of 44 px, one a target,
// with its picture, its number, why it isn't met and a minus and a plus; Lights has one switch. Opened by U or a button, never
// by itself; the forge popover's slab (.shop) over the play view. What it shows comes from fangTargets.ts; the DOM is written on
// a change only, and never while it is shut.
import { ClosedGuard, onRect, spriteCss, type Atlas } from "./shopLogic";
import { BUTTON_CROP, BUTTON_FRAME, ROWS, isArm, panelShape, type RowView } from "./fangTargets";

export const FOOT_NONE = "Set a number, the village keeps it";
export const FOOT_ORDER = { 1: "Filled from the top down", 2: "Lights first, then soldiers, stores, village size" } as const;
/** Once somebody asks for soldiers, until the popover shuts. */
export const FOOT_ARMS = "Each soldier is one worker less, for good";
/** A button held this long goes on by itself, this often (ms): 8 a second. */
export const HOLD_MS = 400, REPEAT_MS = 125;

const make = <T extends HTMLElement = HTMLElement>(tag: string, cls: string, on?: HTMLElement, text = "") => {
  const e = document.createElement(tag) as T;
  e.className = cls;
  if (text) e.textContent = text;
  on?.append(e);
  return e;
};
/** A picture in a square of `box` px, cut to its content. */
function picture(e: HTMLElement, a: Atlas | null, frame: string, crop: readonly number[], box = 32) {
  const f = a?.frames[frame];
  if (!a || !f) return;
  const c = spriteCss(a, { x: f.x + crop[0], y: f.y + crop[1], w: crop[2], h: crop[3] }, box);
  Object.assign(e.style, { width: `${c.w}px`, height: `${c.h}px`, backgroundImage: `url("${a.image}")`, backgroundSize: c.size, backgroundPosition: c.pos });
}

interface Row { el: HTMLElement; pic: HTMLElement; now: HTMLElement; want: HTMLElement; why: HTMLElement; minus: HTMLElement | null; plus: HTMLElement; key: string }
export class TargetPanel {
  readonly el = document.createElement("div");
  private rows: Row[] = [];
  private free!: HTMLElement;
  private notes: HTMLElement[] = [];
  private list!: HTMLElement;
  private readonly guard = new ClosedGuard();
  private atlas: Atlas | null = null;
  private shape = "";
  private cols: 1 | 2 = 2;
  private note = "";
  private arms = false; // a plus on a soldiers' row was pressed since it opened
  private held: { k: number; dir: number; next: number; ran: boolean } | null = null;
  /** DOM writes (tests). */
  writes = 0;

  constructor(private readonly hud: HTMLElement, private readonly onPress: (k: number, dir: number) => void, private readonly onClose: () => void) {
    this.el.hidden = true;
  }
  /** Made the first time it opens: the page of a vampire or a watcher holds no word of it. */
  private build() {
    this.el.className = "shop fang-village";
    const head = make("div", "shop-head", this.el);
    make("span", "ttl", head, "Village (U)");
    this.notes.push(make("span", "note", head));
    this.free = make("span", "free", head);
    const x = make("button", "shop-close", head, "✕");
    x.title = "Close (Esc)";
    x.onclick = () => this.close();
    this.list = make("div", "fv-list", this.el);
    ROWS.forEach((r, k) => {
      const e = make("div", `fv-row${k === 0 || k === 4 || k === 8 ? " last" : ""}`, this.list), pic = make("span", "pic", make("span", "cell", e));
      const txt = make("div", "txt", e), top = make("div", "fv-top", txt);
      make("span", "nm", top, r.label);
      const num = make("span", "num", top), now = make("span", "now", num), want = make("b", "want", num), why = make("div", "why", txt);
      let minus: HTMLElement | null = null, plus: HTMLElement;
      if (k === 0) {
        plus = this.button("fv-switch", k, 1, "Keep the lights whole and burning", e);
        plus.setAttribute("role", "switch");
        make("span", "half", plus, "Off"); make("span", "half", plus, "On");
      } else { minus = this.button("pm minus", k, -1, `${r.label}: less`, e); plus = this.button("pm plus", k, 1, `${r.label}: more`, e); }
      this.rows.push({ el: e, pic, now, want, why, minus, plus, key: "" });
    });
    this.notes.push(make("div", "foot", this.el));
    this.hud.append(this.el);
    this.pictures();
  }
  /** One press a click; held down it repeats (frame). A swipe that begins on it scrolls the list and gives no click. */
  private button(cls: string, k: number, dir: number, name: string, on: HTMLElement): HTMLElement {
    const b = make("button", cls, on);
    b.setAttribute("aria-label", name);
    b.onpointerdown = (e) => { e.stopPropagation(); this.held = e.button === 0 && k ? { k, dir, next: performance.now() + HOLD_MS, ran: false } : null; };
    b.onpointerup = b.onpointerleave = b.onpointercancel = () => { if (this.held?.ran) this.held.next = Infinity; else this.held = null; };
    b.onclick = () => {
      const ran = !!this.held?.ran; // held: its presses are done
      this.held = null;
      if (!ran) this.press(k, dir);
    };
    b.oncontextmenu = (e) => e.preventDefault(); // a long touch
    return b;
  }
  private press(k: number, dir: number) {
    if (dir > 0 && isArm(k)) this.arms = true;
    this.onPress(k, dir);
  }
  setAtlas(a: Atlas) { this.atlas = a; this.pictures(); }
  private pictures() { this.rows.forEach((r, k) => picture(r.pic, this.atlas, ROWS[k].frame, ROWS[k].crop)); }

  get isOpen() { return !this.el.hidden; }
  open() { if (!this.rows.length) this.build(); this.el.hidden = false; }
  close() {
    if (!this.isOpen) return;
    this.guard.closed(this.el.getBoundingClientRect(), performance.now());
    this.el.hidden = true;
    this.held = null;
    this.arms = false;
    this.onClose();
  }
  /** Does this click belong to it (it is open there, or was a moment ago)? The ground under it must not get it. */
  covers(x: number, y: number) { return this.isOpen ? onRect(this.el.getBoundingClientRect(), x, y) : this.guard.swallows(x, y, performance.now()); }

  /** Once a frame: the just-shut guard; while it is open its shape and a button held down. */
  frame(now: number, w: number, h: number, bottomH: number) {
    this.guard.frame();
    if (!this.isOpen) return;
    const key = `${w}|${h}|${bottomH}`;
    if (key !== this.shape) {
      this.shape = key;
      this.writes++;
      const s = panelShape(w, h, bottomH);
      this.cols = s.cols;
      this.el.classList.toggle("one", s.cols === 1);
      this.el.classList.toggle("low", s.low);
      Object.assign(this.el.style, { width: `${s.width}px`, bottom: `${s.bottom}px` });
      Object.assign(this.list.style, { height: s.list === null ? "" : `${s.list}px`, overflowY: s.list === null ? "" : "auto" });
    }
    const p = this.held;
    if (p && now >= p.next) { p.ran = true; p.next = now + REPEAT_MS; this.press(p.k, p.dir); }
  }

  /** The ten rows, the free villagers (null: not known yet), whether nothing is set. */
  show(rows: readonly RowView[], free: number | null, none: boolean) {
    if (!this.isOpen) return;
    const f = free === null ? "" : `Free villagers: ${free}`, note = this.arms ? FOOT_ARMS : none ? FOOT_NONE : FOOT_ORDER[this.cols];
    if (this.free.textContent !== f) { this.free.textContent = f; this.writes++; }
    if (note !== this.note) { this.note = note; for (const n of this.notes) n.textContent = note; this.writes++; }
    rows.forEach((v, k) => {
      const r = this.rows[k], key = `${v.on}|${v.now}|${v.want}|${v.why}|${v.calm}|${v.minus}|${v.plus}`;
      if (key === r.key) return;
      r.key = key;
      this.writes++;
      r.el.classList.toggle("off", !v.on);
      r.now.textContent = v.now; r.want.textContent = v.want; r.why.textContent = v.why;
      r.why.classList.toggle("calm", v.calm);
      if (!r.minus) { r.plus.classList.toggle("on", v.on); r.plus.setAttribute("aria-checked", `${v.on}`); return; }
      for (const [b, live] of [[r.minus, v.minus], [r.plus, v.plus]] as const) { b.classList.toggle("dead", !live); b.setAttribute("aria-disabled", `${!live}`); }
    });
  }
  destroy() { this.el.remove(); }
}

/** The way in: the button at the bottom of the status box (from 700 px wide), below that the one in the Build popover's head.
 *  Both are put on the page the first time a person of a village with targets needs them. */
export class VillageButtons {
  private box: HTMLElement | null = null;
  private tab: HTMLElement | null = null;
  private atlas: Atlas | null = null;
  private pic: HTMLElement | null = null;
  private state = "";
  constructor(private readonly statusBox: HTMLElement, private readonly buildHead: HTMLElement | null, private readonly hud: HTMLElement, private readonly onClick: () => void) {}
  private build() {
    this.box = make("button", "fang-village-btn", this.statusBox);
    this.pic = make("span", "pic", make("span", "cell", this.box));
    make("span", "nm", this.box, "Village");
    make("span", "hot", this.box, "U");
    this.tab = make("button", "shop-tab fang-village-tab", undefined, "Village");
    this.box.onclick = this.tab.onclick = this.onClick;
    if (this.buildHead) { const kids = Array.from(this.buildHead.children), x = kids.pop()!; this.buildHead.replaceChildren(...kids, this.tab, x); } // before the close button
    this.setAtlas(this.atlas);
  }
  setAtlas(a: Atlas | null) { this.atlas = a; if (this.pic) picture(this.pic, a, BUTTON_FRAME, BUTTON_CROP); }
  /** `has`: the village keeps targets and this is a person of it. */
  show(has: boolean, upright: boolean, open: boolean) {
    const key = `${has}|${upright}|${open}`;
    if (key === this.state) return;
    this.state = key;
    if (has && !this.box) this.build();
    if (this.box) { this.box.hidden = !has || upright; this.box.classList.toggle("on", open); }
    if (this.tab) this.tab.hidden = !has || !upright;
    this.hud.classList.toggle("fang-has-village", has && !upright); // the status text ends above the button
  }
}
