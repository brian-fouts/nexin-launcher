// The Bling My Grunt scoreboard (plan docs/arcade/bling-my-grunt.md 2026-12-11 step 3; tech B7): hold Tab, or click
// the top bar's Scores button, for a fixed-size stone/iron popover over the play area with every player's stats, the
// same columns as the game-over table. Tab never moves focus; the board closes on key-up, Escape, a second click on
// Scores, or when the window loses focus. Rows are rewritten only when their key changes, at most 4 times a second
// (scoreboardLogic.ts). Look: hud.css .sb-*. It is an overlay: the HUD and the play area never resize.
import {
  bestValues, boardSize, changedRows, rowCells, rowKey, SB, SCORE_COLS, scoreRows, Throttle, type ScoreCol,
} from "./scoreboardLogic";
import { color } from "../util";

interface RowEls { tr: HTMLTableRowElement; sw: HTMLElement; name: HTMLElement; cells: HTMLTableCellElement[] }

export class ScoreBoard {
  readonly el = document.createElement("div");
  readonly button = document.createElement("button");
  private head = document.createElement("tr");
  private body = document.createElement("tbody");
  private rows: RowEls[] = [];
  private keys: string[] = [];
  private cols: ScoreCol[] = [];
  private bases: any[] = [];
  private throttle = new Throttle(250);
  private opened = false;

  constructor(hud: HTMLElement, topBar: HTMLElement, private readonly meId?: string) {
    this.el.className = "sb";
    this.el.hidden = true;
    const title = document.createElement("div");
    title.className = "sb-title";
    title.textContent = "Scores";
    const hint = document.createElement("small");
    hint.textContent = "hold Tab";
    title.append(hint);
    const table = document.createElement("table");
    const thead = document.createElement("thead");
    thead.append(this.head);
    table.append(thead, this.body);
    this.el.append(title, table);
    this.setCols(SCORE_COLS);
    this.button.className = "hud-btn hud-scores";
    this.button.textContent = "Scores (Tab)";
    this.button.title = "Every player's stats (hold Tab)";
    this.button.onclick = () => { this.button.blur(); this.toggle(); };
    topBar.append(this.button);
    hud.append(this.el);
    window.addEventListener("keydown", this.kd);
    window.addEventListener("keyup", this.ku);
    window.addEventListener("blur", this.close);
  }

  get isOpen() { return this.opened; }

  /** The columns (the server's static().score_cols); the header is rebuilt only when they change. */
  setCols(cols: ScoreCol[] | undefined) {
    const next = cols?.length ? cols : SCORE_COLS;
    if (JSON.stringify(next) === JSON.stringify(this.cols)) return;
    this.cols = next;
    const { w, h } = boardSize(next);
    const st = this.el.style;
    st.width = `${w}px`; st.height = `${h}px`;
    st.setProperty("--sb-frame", `${SB.frame}px`); st.setProperty("--sb-title", `${SB.title}px`);
    st.setProperty("--sb-head", `${SB.head}px`); st.setProperty("--sb-row", `${SB.row}px`);
    st.setProperty("--sb-name", `${SB.name}px`); st.setProperty("--sb-col", `${SB.col}px`);
    const th = (t: string) => { const e = document.createElement("th"); e.textContent = t; return e; };
    this.head.replaceChildren(th("Player"), ...next.map(([, label]) => th(label)));
    this.body.replaceChildren();
    this.rows = []; this.keys = [];
  }

  /** The latest snapshot's bases; repaints (throttled) only while open. */
  update(bases: any[], now: number) {
    this.bases = bases;
    if (this.opened && this.throttle.due(now)) this.paint();
  }

  open() {
    if (this.opened) return;
    this.opened = true;
    this.el.hidden = false;
    this.button.classList.add("on");
    this.throttle.due(performance.now(), true);
    this.paint();
  }

  close = () => {
    if (!this.opened) return;
    this.opened = false;
    this.el.hidden = true;
    this.button.classList.remove("on");
  };

  toggle() { if (this.opened) this.close(); else this.open(); }

  private kd = (e: KeyboardEvent) => {
    if (e.key === "Tab") { e.preventDefault(); if (!e.repeat) this.open(); } // focus never walks
    else if (e.key === "Escape") this.close();
  };

  private ku = (e: KeyboardEvent) => { if (e.key === "Tab") { e.preventDefault(); this.close(); } };

  /** Rewrites only the rows whose key changed (text nodes only, never HTML strings). */
  private paint() {
    const rows = scoreRows(this.bases, this.meId).slice(0, SB.maxRows);
    const best = bestValues(rows, this.cols);
    const keys = rows.map((r) => rowKey(r, this.cols, best));
    while (this.rows.length < rows.length) this.rows.push(this.makeRow());
    while (this.rows.length > rows.length) { this.rows.pop()!.tr.remove(); this.keys.pop(); }
    for (const i of changedRows(this.keys, keys)) {
      const r = rows[i], el = this.rows[i];
      el.tr.className = `${r.out ? "out" : ""}${r.me ? " me" : ""}`;
      el.sw.style.background = color(r.sw);
      el.name.textContent = r.n;
      rowCells(r, this.cols, best).forEach((c, j) => { el.cells[j].textContent = c.text; el.cells[j].className = c.cls; });
    }
    this.keys = keys;
  }

  private makeRow(): RowEls {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    const sw = document.createElement("i");
    sw.className = "sb-sw";
    const name = document.createElement("span");
    td.append(sw, name);
    const cells = this.cols.map(() => document.createElement("td"));
    tr.append(td, ...cells);
    this.body.append(tr);
    return { tr, sw, name, cells };
  }

  destroy() {
    window.removeEventListener("keydown", this.kd);
    window.removeEventListener("keyup", this.ku);
    window.removeEventListener("blur", this.close);
    this.el.remove(); this.button.remove();
  }
}
