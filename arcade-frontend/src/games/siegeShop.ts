// Nexin Siege's two popovers over the play view: the shop (B) and the choice of class (C). They open only when you ask, while you stand in a
// safe area or wait to come back, and close when you walk out. What is in them is worked out in siegeGear.ts; the server has the last word.
import { JOBS, JOB_NAMES, cards, inWords, weightLine, type Card, type JobName, type Pack } from "./siegeGear";
import { siegeItemUrl, type SiegeItem } from "../art/siegeItems";

export type Order = { act: "buy"; what: string[] } | { act: "take" | "put"; what: string } | { act: "job"; what: JobName };
const el = (tag: string, cls: string, ...kids: HTMLElement[]): HTMLElement => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };
const say = (e: HTMLElement, t: string): void => { if (e.textContent !== t) e.textContent = t; };
/** A press is this popover's alone: never a shot in the game under it. */
const press = (b: HTMLElement, f: () => void): void => { b.onpointerdown = (e) => { e.preventDefault(); e.stopPropagation(); if (e.button === 0) f(); }; };

abstract class Popover {
  readonly el: HTMLElement; protected title = el("b", "sg-pop-title"); protected money = el("span", "sg-pop-money"); protected body = el("div", "sg-pop-body"); protected swap = el("button", "shop-close");
  constructor(hud: HTMLElement, kind: string) {
    const x = el("button", "shop-close"); x.textContent = "Close"; press(x, () => this.close());
    this.el = el("div", `shop sg-pop ${kind}`, el("div", "shop-head", this.title, this.money, this.swap, x), this.body);
    this.el.hidden = true; this.el.onpointerdown = (e) => { e.preventDefault(); e.stopPropagation(); };
    hud.append(this.el);
  }
  get isOpen(): boolean { return !this.el.hidden; }
  open(p: Pack, bottom: number): void { this.el.style.bottom = `${bottom + 8}px`; this.el.hidden = false; this.show(p); }
  close(): void { this.el.hidden = true; }
  abstract show(p: Pack): void;
  destroy(): void { this.el.remove(); }
}

interface Cell { el: HTMLElement; kg: HTMLElement; cost: HTMLElement; nm: HTMLElement; ln: HTMLElement; put: HTMLElement; card: Card }
export class SiegeShop extends Popover {
  private set = el("button", "sg-set"); private setName = el("b", "sg-set-name"); private setWhat = el("span", "sg-set-what"); private setCost = el("span", "sg-set-cost");
  private rows = [el("div", "sg-row"), el("div", "sg-row")]; private weight = el("div", "sg-pop-kg"); private fill = el("i", "sg-kg-fill"); private more = el("i", "sg-kg-more");
  private cells = new Map<string, Cell>(); private shape = ""; private hover = ""; private pack: Pack | null = null;
  constructor(hud: HTMLElement, private send: (o: Order) => void, classes: () => void) {
    super(hud, "sg-shop");
    this.set.append(this.setName, this.setWhat, this.setCost);
    this.body.append(this.set, ...this.rows, this.weight, el("div", "sg-kg", this.fill, this.more));
    press(this.set, () => { const r = this.pack?.ready(); if (r && r.price <= this.pack!.money) this.send({ act: "buy", what: r.keys }); });
    this.set.onpointerenter = () => this.over("set"); this.set.onpointerleave = () => this.over("");
    press(this.swap, classes);
  }
  private over(k: string): void { this.hover = k; if (this.pack) this.foot(this.pack); }
  private cell(k: string, row: HTMLElement): void {
    const b = el("button", "shop-cell sg-card"), pic = document.createElement("img"), t = (c: string) => { const e = el("span", c); b.append(e); return e; };
    pic.className = "sg-pic"; pic.src = siegeItemUrl(k as SiegeItem); pic.alt = ""; pic.draggable = false;
    const kg = t("hot"), cost = t("cost"); b.append(pic);
    const c: Cell = { el: b, kg, cost, nm: t("nm"), ln: t("ln"), put: t("sg-put"), card: null as never };
    c.put.textContent = "Leave"; c.put.title = "Leave it behind, to carry less";
    b.onpointerdown = (e) => {
      e.preventDefault(); e.stopPropagation(); if (e.button !== 0) return;
      if (e.target === c.put) { if (c.card.put) this.send({ act: "put", what: k }); }
      else if (c.card.state === "buy") this.send({ act: "buy", what: [k] });
      else if (c.card.state === "yours") this.send({ act: "take", what: k });
    };
    c.put.onpointerenter = () => this.over(`-${k}`); c.put.onpointerleave = () => this.over(k);
    b.onpointerenter = () => this.over(k); b.onpointerleave = () => this.over("");
    row.append(b); this.cells.set(k, c);
  }
  show(p: Pack): void {
    this.pack = p;
    const rows = cards(p), shape = rows.map((r) => r.map((c) => c.key).join()).join("|");
    if (shape !== this.shape) { this.shape = shape; this.cells.clear(); rows.forEach((r, i) => { this.rows[i].replaceChildren(); for (const c of r) this.cell(c.key, this.rows[i]); }); }
    say(this.title, "Shop"); say(this.money, `Money ${Math.floor(p.money)}`); say(this.swap, `${JOBS[p.job].name}: change class (C)`);
    const r = p.ready();
    this.set.classList.toggle("done", !r); this.set.classList.toggle("poor", !!r && r.price > p.money);
    say(this.setName, r ? r.name : "You have all you need"); say(this.setWhat, r ? inWords(r.keys) : "Ammo fills up for nothing when you come back");
    say(this.setCost, r ? (r.price > p.money ? `${r.price}: ${r.price - Math.floor(p.money)} short` : `Buy for ${r.price}`) : "");
    for (const c of rows.flat()) {
      const q = this.cells.get(c.key)!; q.card = c;
      say(q.nm, c.name); say(q.ln, c.line); say(q.cost, c.tag); say(q.kg, c.state === "on" ? "" : `${c.adds < 0 ? "-" : "+"}${Math.abs(c.adds)} kg`);
      for (const s of ["buy", "poor", "on", "yours", "full"]) q.el.classList.toggle(s === "on" ? "max" : s, c.state === s);
      q.el.classList.toggle("heavy", c.heavy); q.put.hidden = !c.put;
    }
    this.foot(p);
  }
  /** What you carry, and what you would with what is under the cursor: seen before you buy. */
  private foot(p: Pack): void {
    const c = this.cells.get(this.hover)?.card, r = this.hover === "set" ? p.ready() : null;
    const adds = this.hover[0] === "-" ? -p.drops(this.hover.slice(1)) : r ? r.keys.reduce((s, k) => s + p.adds(k), 0) : c && c.state !== "on" && c.state !== "full" ? c.adds : 0;
    const w = weightLine(p, adds), most = p.j.limit * 1.5, at = (v: number) => `scaleX(${Math.max(0, Math.min(1, v / most))})`;
    say(this.weight, w.text); this.weight.classList.toggle("over", w.over > 0); this.fill.style.transform = at(Math.min(p.kg, p.kg + adds)); this.more.style.transform = at(Math.max(p.kg, p.kg + adds));
    this.more.classList.toggle("over", w.over > 0); this.fill.classList.toggle("over", p.over > 0 && w.over > 0);
  }
}

export class SiegeClasses extends Popover {
  private all = new Map<JobName, { el: HTMLElement; pic: HTMLImageElement; tag: HTMLElement }>();
  constructor(hud: HTMLElement, send: (o: Order) => void, shop: () => void) {
    super(hud, "sg-classes");
    for (const k of JOB_NAMES) {
      const j = JOBS[k], b = el("button", "shop-cell sg-job"), pic = document.createElement("img"), line = (c: string, t: string) => { const e = el("span", c); e.textContent = t; return e; }, tag = line("cost", "");
      pic.className = "sg-man"; pic.alt = "";
      b.append(tag, pic, line("nm", j.name), line("ln", j.line), line("st", `${j.health} health`), line("st", `Runs ${j.top} m/s`), line("st", `Carries ${j.limit} kg`));
      press(b, () => { send({ act: "job", what: k }); this.close(); });
      this.all.set(k, { el: b, pic, tag }); this.body.append(b);
    }
    press(this.swap, shop); this.swap.textContent = "Shop (B)"; this.title.textContent = "Choose your class"; this.money.textContent = "What you bought stays yours";
  }
  pictures(of: Record<JobName, string>): void { for (const [k, q] of this.all) q.pic.src = of[k]; }
  show(p: Pack): void { for (const [k, q] of this.all) { q.el.classList.toggle("max", k === p.job); say(q.tag, k === p.job ? "You are this" : ""); } }
}
