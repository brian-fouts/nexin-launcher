// Nexin Nebula's HUD (docs/art/nexin-nebula.md "HUD, minimap and shop"): the shared arcade bars, Skimmer's three-column
// bottom panel. Fixed size, never over the play view, text only through textContent, and the page is written only when
// something changed (F8). The pictures and the look: src/art/nebulaHudArt.ts and nebulaHud.css.
import { Hud } from "./hud";
import { SK_CENTRE_W, SK_GAP, SK_PAD, skBarLayout } from "./skimmerLogic";
import { teamColor } from "../art/nebulaMaterial";
import { emblem, emblemStyle, goldStyle, gunPicture, HUD_GUNS, MiniMap, PartsRack, StationPicture, type MapView, type PlaqueLook } from "../art/nebulaHudArt";
import { boardRows, clock, garageLine, Log, LOG_ROWS, penLine, stationLine, TEAM, toSpend, type StationRow } from "./nebulaLogic";
import type { GameCtx } from "./types";

const div = (cls: string) => { const d = document.createElement("div"); d.className = cls; return d; };
const span = (cls: string) => { const d = document.createElement("span"); d.className = cls; return d; };

/** The scoreboard's width: what the shared layout gives it, less in a narrow window, so the minimap beside it (one size)
 *  never reaches into the middle column. */
export const boardWidth = (width: number) =>
  Math.max(0, Math.min(skBarLayout(width).board.w, Math.floor((width - 2 * SK_PAD - 2 * SK_GAP - SK_CENTRE_W) / 2) - SK_GAP - MiniMap.SIZE));

/** Is a column of the board wide enough for the bounty beside a whole name? "Bellatrix" 50, bounty 22, kills 31, gaps and edges 20. */
export const showsBounty = (board: number) => (board - 10) / 2 >= 123;

/** One bar of the pair at the top of the middle column: a name plate, the enamel, a number plate. */
interface Meter { el: HTMLElement; num: HTMLElement; fill: HTMLElement }
const meter = (kind: string, name: string): Meter => {
  const el = div(`neb-meter ${kind}`), b = document.createElement("b"), well = div("neb-well"), fill = div("neb-fill"), num = span(""); b.textContent = name; well.append(fill); el.append(b, well, num); return { el, num, fill };
};

const BOUNTY = "Bounty: the gold for destroying this ship. It pays less from your third time in 3 minutes";
export class NebulaHud {
  readonly shell: Hud;
  readonly log = new Log();
  /** Writes to the page, counted (F8: none while nothing changes). */
  writes = 0;
  private logEl = div("sk-feed"); private pen = div("sk-pen"); private say = div("neb-say");
  /** "Press B to shop", in the message box beside the parts; a click on it does the same. */
  readonly shopHint = div("neb-shop-hint");
  private rows: { row: HTMLElement; parts: HTMLElement[] }[] = [];
  private hull = div("sk-hp neb-hull"); private hullFill = div("neb-fill"); private hullText = span("neb-num"); private hullWell = div("neb-well");
  private gun = div("neb-gun"); private gunPic = document.createElement("i"); private gunTeam = -1;
  private hull2 = meter("hull", "Hull"); private shield = meter("shield", "Shield"); private rack = new PartsRack(); private foot = div("neb-foot"); private garage = false; private gunKind = "";
  /** Your warhead is under way and the next click sets it off: the gun tile shows that. */
  burst = false;
  readonly picture = new StationPicture(); readonly map = new MiniMap();
  private st = div("neb-station"); private stText = div("neb-station-text"); private stBar = div("neb-station-bar"); private stFill = div("neb-fill");
  private right = div("sk-right"); private board = div("sk-board neb-board"); private heads: HTMLElement[] = []; private grid = div("neb-grid");
  private cells: { d: HTMLElement; n: HTMLElement; b: HTMLElement; s: HTMLElement }[] = [];
  private shown = new Map<HTMLElement, string>();
  private styled = new Map<HTMLElement, string>();
  private logV = -1; private boardV = -1; private meShown = -2;
  private dirty = true;
  private resize = () => { this.dirty = true; };

  constructor(private c: GameCtx) {
    this.shell = new Hud(c, { game: "nexin-nebula" });
    const bar = this.shell.bar.el;
    bar.classList.add("sk-bar", "neb-bar");
    const box = div("sk-box");
    for (let i = 0; i < LOG_ROWS; i++) {
      const row = div("sk-feed-row"), parts = ["sk-fn", "sk-fa", "sk-fn", "sk-ft"].map(span);
      row.append(...parts); this.logEl.append(row); this.rows.push({ row, parts });
    }
    this.rack.el.style.display = "none"; this.foot.append(this.rack.el, this.pen); this.pen.append(this.shopHint, this.say);
    this.shopHint.style.display = "none"; box.append(this.logEl, this.foot);
    this.shell.bar.status.style.display = "none";
    this.shell.bar.status.parentElement?.append(box);
    const label = span("neb-label"), track = div("neb-track"); label.textContent = "Hull";
    this.hullWell.append(this.hullFill); track.append(this.hullWell); this.hull.append(label, this.hullText, track);
    this.gun.append(this.gunPic); this.gun.title = "Your guns: hold the left mouse button to fire";
    this.stBar.append(this.stFill); this.st.append(this.picture.canvas, this.stText, this.stBar);
    this.board.append(this.grid); this.right.append(this.map.canvas, this.board);
    bar.append(this.hull, this.gun, this.st, this.right);
    window.addEventListener("resize", this.resize);
  }

  private text(el: HTMLElement, t: string) { if (this.shown.get(el) !== t) { this.shown.set(el, t); el.textContent = t; this.writes++; } }
  private cls(el: HTMLElement, t: string) { if (this.styled.get(el) !== t) { this.styled.set(el, t); el.className = t; this.writes++; } }
  private wide = new Map<HTMLElement, number>();
  private width(el: HTMLElement, share: number) { const v = Math.round(Math.max(0, Math.min(1, share)) * 100); if (this.wide.get(el) !== v) { this.wide.set(el, v); el.style.width = `${v}%`; this.writes++; } }

  private name = new Map<number, string>();
  nameOf = (i: number) => this.name.get(i) ?? "";

  /** Gold and parts are in this match: the pair of bars takes the hull's place, and the rack stands beside the messages. */
  private openGarage() { this.garage = true; this.hull.style.display = "none"; this.rack.el.style.display = ""; this.shell.bar.el.append(this.hull2.el, this.shield.el); this.writes++; }
  canShop(on: boolean) {
    if (on && !this.shopHint.children.length) this.shopHint.append(...[["", "Press "], ["neb-key", "B"], ["", " to shop"]].map(([k, t]) => { const e = span(k); e.textContent = t; return e; }));
    this.shopHint.style.display = on ? "" : "none"; this.writes++;
  }
  /** One view of the server. `station`: what the page knows it looks like; `map`: what the minimap shows.
   *  `careful`: they die fast, so the message box says when to go home. */
  view(g: any, stat: any, hint: string, station: PlaqueLook, map: MapView, careful = false) {
    const me = g.me ?? null, teams: number = stat.nteams;
    if (g.board) this.name = new Map(g.board.map((r: any) => [r[0], String(r[1]).replace(/\s*\(bot\)$/i, "")]));
    // top bar: a score per team, the kill limit once, the clock
    const gold = typeof me?.gold === "number" ? [{ key: "gold", icon: "Gold", svg: `<i style="${goldStyle("top")}"></i>`, value: me.gold, title: `Your gold: ${me.gold}` }] : [];
    if (gold.length && !this.garage) this.openGarage();
    this.shell.resources([...gold, ...Array.from({ length: teams }, (_, t) => ({ key: `team${t}`, icon: TEAM(t), svg: `<i class="neb-emblem" style="${emblemStyle(t, "score")}"></i>`, rate: TEAM(t), value: g.sc[t], title: `${TEAM(t)}: ${g.sc[t]} kills` }))]);
    const mine = me ? Math.floor(me.id / stat.perTeam) : -1;
    const kind: string = !me || me.gun === "light" ? "base" : this.burst && HUD_GUNS.has("burst") ? "burst" : HUD_GUNS.has(me.gun) ? me.gun : ""; // "": no picture of this gun yet, so none
    if (mine !== this.gunTeam || kind !== this.gunKind) { this.gunTeam = mine; this.gunKind = kind; this.gun.style.visibility = mine < 0 || !kind ? "hidden" : ""; this.shell.top.dataset.mine = String(mine); if (mine >= 0 && kind) gunPicture(this.gunPic, mine, kind); this.writes++; }
    this.shell.goal(clock(stat.minutes * 60 - g.t + (g.held ?? 0)), `First to ${stat.killLimit}`);
    if (this.log.version !== this.logV) {
      this.logV = this.log.version;
      this.rows.forEach(({ row, parts }, i) => {
        const r = this.log.rows[i];
        [r?.by ?? "", r?.tail ?? "", r?.v ?? "", r?.end ?? ""].forEach((t, k) => this.text(parts[k], t));
        this.cls(row, r ? `sk-feed-row sk-k-${r.kind}${r.v ? "" : " neb-news"}` : "sk-feed-row");
      });
    }
    this.text(this.say, penLine(me, this.nameOf, hint, stat.weapons, toSpend(me, stat), g.docks, careful) || garageLine(me, stat));
    this.text(this.hullText, me ? `${me.st === "dead" ? 0 : me.hp} / ${me.max}` : "");
    this.width(this.hullFill, me && me.st !== "dead" ? me.hp / me.max : 0);
    if (this.garage && me) {
      const alive = me.st !== "dead", sh = Math.round(me.sh ?? 0), most = me.shMax ?? 0;
      this.text(this.hull2.num, `${alive ? me.hp : 0} / ${me.max}`); this.width(this.hull2.fill, alive ? me.hp / me.max : 0);
      this.cls(this.shield.el, most ? "neb-meter shield" : "neb-meter shield none"); this.text(this.shield.num, most ? `${alive ? sh : 0} / ${most}` : "none"); this.width(this.shield.fill, alive && most ? sh / most : 0);
      if (this.rack.draw(Math.max(0, mine), me.parts ?? [0, 0, 0])) this.writes++;
    }
    const line = stationLine(g.st as StationRow | null, stat.station.capture);
    this.text(this.stText, line.text); this.width(this.stFill, line.share); this.cls(this.st, `neb-station ${line.kind}${station.seen ? "" : " unseen"}`);
    const paint = line.team < 0 ? "" : teamColor(line.team);
    if (this.styled.get(this.stFill) !== paint) { this.styled.set(this.stFill, paint); this.stFill.style.setProperty("--neb-team", paint || "#8f979c"); this.writes++; }
    this.picture.draw(station); this.map.draw(map);
    const id = me ? me.id : -1;
    if (g.board && (g.bv !== this.boardV || id !== this.meShown)) { this.boardV = g.bv; this.meShown = id; this.paintBoard(g.board, stat, id); }
  }
  /** A block of rows per team under its emblem and name: side by side, three and four teams two by two, so names stay readable. */
  private paintBoard(board: any[], stat: any, id: number) {
    const rows = boardRows(board, stat.perTeam, stat.nteams), teams: number = stat.nteams, across = Math.min(2, teams), per: number = stat.perTeam, worth = rows.some((r) => r.b !== undefined), key = `${teams}x${per}${worth}`;
    if (this.styled.get(this.grid) !== key) {
      this.styled.set(this.grid, key); this.writes++;
      const high = across < teams ? Math.floor(144 / (Math.ceil(teams / across) * (per + 1))) - 1 : Math.min(24, Math.floor(125 / per) - 1);
      this.grid.style.gridTemplateColumns = `repeat(${across},minmax(0,1fr))`; this.grid.style.gridAutoRows = teams === 3 ? `${high + 2}px ${`${high}px `.repeat(per).trim()}` : `${high}px`; this.grid.style.lineHeight = `${high}px`;
      this.heads.forEach((h) => h.remove());
      this.heads = Array.from({ length: teams }, (_, t) => { const h = span("neb-team"); h.append(emblem(t, "row"), TEAM(t)); if (worth) { const i = document.createElement("i"); i.className = "neb-bounty"; i.style.cssText = goldStyle("row"); i.title = BOUNTY; h.append(i); } h.style.gridColumn = String((t % across) + 1); h.style.gridRow = String(Math.floor(t / across) * (per + 1) + 1); this.grid.append(h); return h; });
    }
    while (this.cells.length < rows.length) { const d = div("sk-brow"), n = span("sk-bn"), b = span("sk-bs neb-worth"), s = span("sk-bs"); b.title = BOUNTY; d.append(n, b, s); this.grid.append(d); this.cells.push({ d, n, b, s }); }
    const nth = new Array(teams).fill(0);
    this.cells.forEach(({ d, n, b, s }, i) => {
      const r = rows[i];
      this.text(n, r ? r.n.replace(/\s*\(bot\)$/i, "") : ""); this.text(s, r ? `${r.k}/${r.d}` : ""); this.text(b, r?.b === undefined ? "" : String(r.b));
      this.cls(d, r && r.i === id ? "sk-brow neb-me" : "sk-brow");
      if (r) { const c = String((r.team % across) + 1), at = String(Math.floor(r.team / across) * (per + 1) + 2 + nth[r.team]++); if (d.style.gridColumn !== c || d.style.gridRow !== at) { d.style.gridColumn = c; d.style.gridRow = at; this.writes++; } }
    });
  }
  /** Every frame: lays the bars out (no layout reads, no writes unless something changed). */
  frame() {
    if (this.dirty) {
      this.dirty = false;
      const wide = boardWidth(Number(this.c.canvas.parentElement?.clientWidth) || Number(window.innerWidth) || 1280);
      this.board.style.width = `${wide}px`; this.board.classList.toggle("tight", !showsBounty(wide));
    }
    this.shell.fit();
  }
  destroy() { window.removeEventListener("resize", this.resize); this.shell.destroy(); }
}
