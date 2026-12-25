// Nexin Nebula's HUD (docs/art/nexin-nebula.md "HUD, minimap and shop"): the shared arcade bars, Skimmer's three-column
// bottom panel. Fixed size, never over the play view, text only through textContent, and the page is written only when
// something changed (F8). Pictures still to come (minimap plate and symbols, weapon, station plaque) are not drawn at
// all until the artist's sheet is here.
import { Hud } from "./hud";
import { BOARD_HEAD_H, BOARD_ROW_H, skBarLayout } from "./skimmerLogic";
import { teamColor } from "../art/nebulaMaterial";
import { boardRows, clock, Log, LOG_ROWS, penLine, stationLine, TEAM, type StationRow } from "./nebulaLogic";
import type { GameCtx } from "./types";

const div = (cls: string) => { const d = document.createElement("div"); d.className = cls; return d; };
const span = (cls: string) => { const d = document.createElement("span"); d.className = cls; return d; };

export class NebulaHud {
  readonly shell: Hud;
  readonly log = new Log();
  /** Writes to the page, counted (F8: none while nothing changes). */
  writes = 0;
  private logEl = div("sk-feed"); private pen = div("sk-pen");
  private rows: { row: HTMLElement; parts: HTMLElement[] }[] = [];
  private hull = div("sk-hp neb-hull"); private hullFill = div("neb-fill"); private hullText = span("neb-num");
  private st = div("neb-station"); private stText = div("neb-station-text"); private stBar = div("neb-station-bar"); private stFill = div("neb-fill");
  private right = div("sk-right"); private board = div("sk-board neb-board"); private head = div("neb-head"); private grid = div("neb-grid");
  private cells: { d: HTMLElement; n: HTMLElement; s: HTMLElement }[] = [];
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
    box.append(this.logEl, this.pen);
    this.shell.bar.status.style.display = "none";
    this.shell.bar.status.parentElement?.append(box);
    this.hull.append(this.hullFill, this.hullText);
    this.stBar.append(this.stFill); this.st.append(this.stText, this.stBar);
    this.board.append(this.head, this.grid); this.right.append(this.board);
    bar.append(this.hull, this.st, this.right);
    this.head.style.height = `${BOARD_HEAD_H}px`; this.grid.style.gridAutoRows = `${BOARD_ROW_H - 1}px`;
    window.addEventListener("resize", this.resize);
  }

  private text(el: HTMLElement, t: string) { if (this.shown.get(el) !== t) { this.shown.set(el, t); el.textContent = t; this.writes++; } }
  private cls(el: HTMLElement, t: string) { if (this.styled.get(el) !== t) { this.styled.set(el, t); el.className = t; this.writes++; } }
  private wide = new Map<HTMLElement, number>();
  private width(el: HTMLElement, share: number) { const v = Math.round(Math.max(0, Math.min(1, share)) * 100); if (this.wide.get(el) !== v) { this.wide.set(el, v); el.style.width = `${v}%`; this.writes++; } }

  private name = new Map<number, string>();
  nameOf = (i: number) => this.name.get(i) ?? "";

  /** One view of the server. */
  view(g: any, stat: any, hint: string) {
    const me = g.me ?? null, teams: number = stat.nteams;
    if (g.board) this.name = new Map(g.board.map((r: any) => [r[0], String(r[1]).replace(/\s*\(bot\)$/i, "")]));
    // top bar: a score per team, the kill limit once, the clock
    this.shell.resources(Array.from({ length: teams }, (_, t) => ({ key: `team${t}`, icon: TEAM(t), value: g.sc[t], title: `${TEAM(t)}: ${g.sc[t]} kills` })));
    this.shell.goal(clock(stat.minutes * 60 - g.t), `First to ${stat.killLimit}`);
    if (this.log.version !== this.logV) {
      this.logV = this.log.version;
      this.rows.forEach(({ row, parts }, i) => {
        const r = this.log.rows[i];
        [r?.by ?? "", r?.tail ?? "", r?.v ?? "", r?.end ?? ""].forEach((t, k) => this.text(parts[k], t));
        this.cls(row, r ? `sk-feed-row sk-k-${r.kind}${r.v ? "" : " neb-news"}` : "sk-feed-row");
      });
    }
    this.text(this.pen, penLine(me, this.nameOf, hint, stat.weapons));
    this.text(this.hullText, me ? (me.st === "dead" ? "Hull 0" : `Hull ${me.hp} / ${me.max}`) : "");
    this.width(this.hullFill, me && me.st !== "dead" ? me.hp / me.max : 0);
    const line = stationLine(g.st as StationRow | null, stat.station.capture);
    this.text(this.stText, line.text); this.width(this.stFill, line.share); this.cls(this.st, `neb-station ${line.kind}`);
    const id = me ? me.id : -1;
    if (g.board && (g.bv !== this.boardV || id !== this.meShown)) { this.boardV = g.bv; this.meShown = id; this.paintBoard(g.board, stat, id); }
  }
  private paintBoard(board: any[], stat: any, id: number) {
    const rows = boardRows(board, stat.perTeam, stat.nteams), cols = `repeat(${stat.nteams},minmax(0,1fr))`;
    if (this.styled.get(this.grid) !== cols) { this.styled.set(this.grid, cols); this.grid.style.gridTemplateColumns = cols; this.head.style.gridTemplateColumns = cols; this.writes++;
      this.head.replaceChildren(...Array.from({ length: stat.nteams }, (_, t) => { const s = span("neb-team"); s.textContent = TEAM(t); s.style.color = teamColor(t); return s; })); }
    while (this.cells.length < rows.length) { const d = div("sk-brow"), n = span("sk-bn"), s = span("sk-bs"); d.append(n, s); this.grid.append(d); this.cells.push({ d, n, s }); }
    this.cells.forEach(({ d, n, s }, i) => {
      const r = rows[i];
      this.text(n, r ? r.n.replace(/\s*\(bot\)$/i, "") : ""); this.text(s, r ? `${r.k}/${r.d}` : "");
      this.cls(d, r && r.i === id ? "sk-brow neb-me" : "sk-brow");
      if (r) { const c = String(r.team + 1); if (d.style.gridColumn !== c) { d.style.gridColumn = c; d.style.gridRow = String(Math.floor(i / stat.nteams) + 1); this.writes++; } }
    });
  }
  /** Every frame: lays the bars out (no layout reads, no writes unless something changed). */
  frame() {
    if (this.dirty) {
      this.dirty = false;
      const l = skBarLayout(Number(this.c.canvas.parentElement?.clientWidth) || Number(window.innerWidth) || 1280);
      this.board.style.width = `${l.board.w}px`;
    }
    this.shell.fit();
  }
  destroy() { window.removeEventListener("resize", this.resize); this.shell.destroy(); }
}
