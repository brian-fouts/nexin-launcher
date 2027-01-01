// Nexin Tanks' panels, all opened by the player: what the mayor can build (right click or B), the city's people (T), and the main menu
// for whoever has no city. The menu has no game behind it, so it may cover the view; the others stay between the two bars.
import { costOf, doesLine, dropAt, newsLine, offers, planName, whyNot, type Own, type Plan } from "./tanksCity";
import { TEAM_HEX, TEAM_NAMES, type Row } from "./tanksLogic";

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

/** The frame of a panel: a head with a close button, over the play view only while it is open. */
class Panel {
  readonly el = el("div", "shop tk-panel"); readonly body = el("div"); private title = el("span");
  constructor(host: HTMLElement, title: string, cls: string, readonly close: () => void) {
    this.el.classList.add(cls); this.el.hidden = true; this.title.textContent = title;
    const head = el("div", "shop-head"), x = el("button", "shop-close", "✕"); x.title = "Close (Esc)"; x.onclick = close;
    head.append(this.title, x); this.el.append(head, this.body); host.append(this.el);
    for (const k of ["pointerdown", "contextmenu"]) this.el.addEventListener(k, (e) => e.stopPropagation());
  }
  get open() { return !this.el.hidden; }
  show(on: boolean, bottom = 0) { this.el.hidden = !on; if (on) this.el.style.bottom = `${bottom + 8}px`; }
  head(t: string) { if (this.title.textContent !== t) this.title.textContent = t; }
}

/** The build list: a plain dropdown where the mouse is. Its width never changes, and neither do its rows while it is open:
 *  what research opens meanwhile is there the next time. */
export class BuildMenu {
  readonly el = el("div", "tk-build"); private rows: { b: HTMLButtonElement; plan: Plan; price: HTMLElement; key: string }[] = [];
  private list = el("div", "tk-opts"); private tip = el("div", "tk-does"); private over: Plan | null = null; private tipText = "";
  constructor(private host: HTMLElement, private pick: (p: Plan) => void) {
    this.el.hidden = true; this.el.append(this.list, this.tip); host.append(this.el);
    for (const k of ["pointerdown", "contextmenu"]) this.el.addEventListener(k, (e) => { e.stopPropagation(); if (k === "contextmenu") e.preventDefault(); });
  }
  get open() { return !this.el.hidden; }
  hide() { this.el.hidden = true; }
  /** Opens with its corner at a place on the page, moved only as far as it must to stay between the two bars. */
  show(x: number, y: number, top: number, bottom: number, own: Own, stat: any, coins: number) {
    this.over = null; this.rows = [];
    let was = "";
    this.list.replaceChildren(...offers(own, stat, coins).map((plan) => {
      const b = el("button", "tk-opt"), price = el("span", "cost"), group = plan === "raze" ? "raze" : plan.item ? plan.kind : "city"; b.setAttribute("aria-label", planName(plan));
      if (was && was !== group) b.classList.add("first"); was = group;
      b.append(el("span", "nm", planName(plan)), price); b.onclick = () => { if (!b.classList.contains("off")) this.pick(plan); };
      b.onpointerenter = () => { this.over = plan; this.paint(own, stat); }; b.onpointerleave = () => { if (this.over === plan) this.over = null; this.paint(own, stat); };
      this.rows.push({ b, plan, price, key: "-" }); return b;
    }));
    this.el.hidden = false; this.list.scrollTop = 0;
    const r = this.host.getBoundingClientRect(); this.el.style.maxHeight = `${r.height - top - bottom - 8}px`; this.view(own, stat, coins);
    const at = dropAt(x - r.left, y - r.top, this.el.offsetWidth, this.el.offsetHeight, [4, top + 4, r.width - 4, r.height - bottom - 4]);
    this.el.style.left = `${at.x}px`; this.el.style.top = `${at.y}px`;
  }
  view(own: Own, stat: any, coins: number) {
    if (!this.open) return;
    for (const c of this.rows) {
      const p = c.plan, why = p === "raze" ? null : whyNot(own, stat, coins, p.kind, p.item), key = `${why}`;
      if (key === c.key) continue; c.key = key; c.b.classList.toggle("off", !!why); c.price.textContent = p === "raze" ? "" : String(costOf(stat, p.kind, p.item));
    }
    this.paint(own, stat);
  }
  private paint(own: Own, stat: any) { const t = doesLine(own, stat, this.over); if (t !== this.tipText) this.tip.textContent = this.tipText = t; }
}

/** Who asks to join and who is in the city; the mayor's buttons only for the mayor. */
export class PeoplePanel extends Panel {
  private key = "";
  constructor(host: HTMLElement, close: () => void, private act: (m: Record<string, unknown>) => void) { super(host, "Your city", "tk-people", close); }
  view(own: Own, rows: readonly Row[], team: number, me: number, mayor: number, max: number) {
    if (!this.open) return;
    const mine = rows.filter((r) => r.team === team), boss = me === mayor, key = JSON.stringify([own.asks, own.succ, own.bots, mine.map((r) => [r.n, r.name, r.here]), mayor, me]);
    if (key === this.key) return; this.key = key; this.head(`${TEAM_NAMES[team]} city, ${mine.length} of ${max} players`);
    const list = el("div", "tk-list"), button = (t: string, m: Record<string, unknown>, title = "") => { const b = el("button", "tk-btn", t); b.title = title; b.onclick = () => this.act(m); return b; };
    for (const [n, name] of own.asks) { const r = el("div", "tk-person ask"); r.append(el("span", "nm", name), el("span", "is", "asks to join")); if (boss) r.append(button("Let in", { act: "answer", n, yes: true }), button("Decline", { act: "answer", n, yes: false })); list.append(r); }
    for (const p of mine) {
      const r = el("div", "tk-person"); r.append(el("span", "nm", p.name), el("span", "is", [p.n === mayor ? "Mayor" : "", p.n === own.succ ? "Successor" : "", p.n === me ? "You" : "", p.here ? "" : "Away"].filter(Boolean).join(", ")));
      if (boss && p.n !== me) r.append(p.n === own.succ ? button("No successor", { act: "name", n: null }) : button("Successor", { act: "name", n: p.n }, "Becomes mayor if your tank is destroyed"), button("Remove", { act: "fire", n: p.n }, "Sends them to the main menu"));
      list.append(r);
    }
    if (boss) { const r = el("div", "tk-person"); r.append(el("span", "nm", "Bots may join"), el("span", "is", own.bots ? "They take free places by themselves" : "Those who are here stay until you remove them"), button(own.bots ? "On" : "Off", { act: "bots", yes: !own.bots }, own.bots ? "Click to keep new bots out" : "Click to let bots in")); list.append(r); }
    if (!boss) list.append(el("div", "tk-note", "The mayor builds the city and lets people in."));
    this.body.replaceChildren(list);
  }
}

/** The main menu: start a city on a free site, or ask to join one. */
export class MainMenu {
  readonly el = el("div", "tk-menu"); private key = "";
  constructor(host: HTMLElement, private act: (m: Record<string, unknown>) => void) { this.el.hidden = true; host.append(this.el); }
  view(menu: any | undefined, rows: readonly Row[], teams: readonly number[][], stat: any) {
    this.el.hidden = !menu; if (!menu) { this.key = ""; return; }
    const key = JSON.stringify([menu, rows.map((r) => [r.n, r.name, r.team]), teams]); if (key === this.key) return; this.key = key;
    const box = el("div", "tk-menu-box"), grid = el("div", "tk-cities"), news = newsLine(menu.news);
    box.append(el("h2", "", "Choose a city"), el("p", news ? "news" : "", news || "Start your own city and be its mayor, or ask a mayor to let you in."));
    (stat.sites as unknown[]).forEach((_, i) => {
      const t = teams.find((q) => q[0] === i), of = rows.filter((r) => r.team === i), card = el("div", "tk-city"), b = el("button", "tk-btn big");
      card.style.setProperty("--team", TEAM_HEX[i]); card.append(el("h3", "", TEAM_NAMES[i]));
      if (!t) { card.append(el("p", "", "No city here yet")); b.textContent = "Start a city"; b.onclick = () => this.act({ act: "start", site: i }); }
      else {
        const m = of.find((r) => r.n === t[1]); card.append(el("p", "", `Mayor: ${m?.name ?? "nobody"}`), el("p", "", `${of.length} of ${stat.perCity} players`));
        if (menu.asked === i) { b.textContent = "Waiting for the mayor. Cancel"; b.onclick = () => this.act({ act: "unask" }); }
        else { b.textContent = of.length >= stat.perCity ? "Full" : "Ask to join"; b.disabled = of.length >= stat.perCity; b.onclick = () => this.act({ act: "ask", team: i }); }
      }
      card.append(b); grid.append(card);
    });
    box.append(grid); this.el.replaceChildren(box);
  }
}
