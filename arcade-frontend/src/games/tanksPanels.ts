// Nexin Tanks' panels, all opened by the player: what the mayor can build (B), the city's people (T), and the main menu
// for whoever has no city. The menu has no game behind it, so it may cover the view; the others sit above the bottom bar.
import type { TanksArt } from "../art/tanksArt";
import { costOf, ITEM_DOES, ITEM_NAMES, newsLine, opensToOrbs, whyNot, type Kind, type Own } from "./tanksCity";
import { TEAM_HEX, TEAM_NAMES, type Row } from "./tanksLogic";

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
export type Plan = { kind: Kind; item: string | null } | "raze";
const KIND_NAMES: Record<Kind, string> = { centre: "Command centre", house: "House", research: "Research", factory: "Factory", hospital: "Hospital" };
export const planName = (p: Plan) => (p === "raze" ? "Tear down" : p.item ? `${ITEM_NAMES[p.item]} ${p.kind}` : KIND_NAMES[p.kind]);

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

export class BuildPanel extends Panel {
  private cells: { b: HTMLButtonElement; plan: Plan; price: HTMLElement; state: HTMLElement; key: string }[] = []; private tip = el("div", "tk-tip"); private over: Plan | null = null; private last: [Own, any, number] | null = null; private tipKey = "";
  constructor(host: HTMLElement, close: () => void, private pick: (p: Plan) => void) { super(host, "Build", "tk-build", close); }
  /** The pictures are the game's own, so the panel is made once they are there. */
  fill(art: TanksArt, stat: any, team: number) {
    const items = (stat.items as string[]).filter((i) => !stat.soon.includes(i)), grid = el("div", "tk-grid"); this.cells = [];
    grid.style.gridTemplateColumns = `88px repeat(${items.length}, var(--shop-cell))`;
    const cell = (plan: Plan, pic: HTMLCanvasElement | null) => {
      const b = el("button", "shop-cell"), price = el("span", "cost"), state = el("span", "tk-state"); b.setAttribute("aria-label", planName(plan));
      if (pic) { pic.className = "pic"; b.append(pic); } else b.append(el("span", "tk-raze", "Tear down"));
      b.append(price, state); b.onclick = () => { if (!b.classList.contains("off")) this.pick(plan); };
      b.onpointerenter = () => { this.over = plan; this.paintTip(); }; b.onpointerleave = () => { this.over = null; this.paintTip(); };
      this.cells.push({ b, plan, price, state, key: "" }); return b;
    };
    const px = 128, first = el("div", "tk-row-name", "City"); grid.append(first, cell({ kind: "house", item: null }, art.portrait("house", null, team, px)), cell({ kind: "hospital", item: null }, art.portrait("hospital", null, team, px)), cell("raze", null));
    for (let i = 3; i < items.length; i++) grid.append(el("i"));
    for (const kind of ["research", "factory"] as const) { grid.append(el("div", "tk-row-name", KIND_NAMES[kind])); for (const i of items) grid.append(cell({ kind, item: i }, art.portrait(kind, i, team, px))); }
    this.body.replaceChildren(grid, this.tip); this.last = null; this.tipKey = "";
  }
  view(own: Own, stat: any, coins: number) {
    this.last = [own, stat, coins]; if (!this.open) return;
    for (const c of this.cells) {
      const p = c.plan, why = p === "raze" ? null : whyNot(own, stat, coins, p.kind, p.item), at = p === "raze" ? undefined : own.b.find((b) => p.item && b.kind === p.kind && b.item === p.item);
      const state = at ? (p !== "raze" && p.kind === "research" ? (at.done ? "Done" : at.housed ? `${at.tenths * 10}%` : "No housing") : at.housed ? "Running" : "No housing") : "", key = `${why}|${state}`;
      if (key === c.key) continue; c.key = key;
      c.b.classList.toggle("off", !!why); c.b.classList.toggle("poor", why === "coins"); c.b.classList.toggle("max", why === "have");
      c.price.textContent = p === "raze" || why === "have" ? "" : String(costOf(stat, p.kind, p.item)); c.state.textContent = state; c.b.classList.toggle("stuck", state === "No housing");
    }
    this.paintTip();
  }
  private paintTip() {
    if (!this.last) return;
    const [own, stat, coins] = this.last, p = this.over; let title = "Pick a building, then click where it goes", line = "Every research facility, factory and hospital needs housing. One house serves two.";
    if (p === "raze") { title = "Tear down"; line = "Click one of your buildings to remove it. No coins back. A lost factory takes its items with it."; }
    else if (p) {
      const why = whyNot(own, stat, coins, p.kind, p.item), need = p.kind === "hospital" ? "medkit" : p.kind === "factory" ? p.item! : p.item ? stat.needs[p.item] : null;
      title = planName(p); line = p.kind === "house" ? "Housing for two buildings nearby, closest first" : p.kind === "hospital" ? "Drive onto its bay to be repaired" : p.kind === "research" ? `${ITEM_DOES[p.item!]}. Costs 2 coins a second while it stands` : `${ITEM_DOES[p.item!]}. Makes them on its bay, earns 4 coins a second`;
      if (why === "research") line = `First research: ${ITEM_NAMES[need!]}`; else if (why === "full") line = "Your city has all the houses it may have";
      else if (opensToOrbs(own, stat, p.kind, p.item)) line += ". Rivals can orb your city after this";
    }
    const key = title + line; if (key === this.tipKey) return; this.tipKey = key; this.tip.replaceChildren(el("b", "", title), el("span", "", line));
  }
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
