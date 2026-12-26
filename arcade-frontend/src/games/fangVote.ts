// Of Fire and Fang: the town plan's vote and "Change plan", one panel in the HUD's message column (docs/arcade "Numbers (TP)"
// item 9): a heading with the time left and three rows of 44 px, each a picture, a name, what it is good at (or why it can't be
// picked) and its votes. While it shows, the column's top belongs to danger lines and answers (fang.ts, hud.css .voting);
// nothing is ever drawn over the play view. The DOM is written on a change and once a second (cto TP-R23); names from players
// are textContent only.
import { spriteJsonUrl } from "../spriteVersion";
import { PLANS, countdown, planName, type Vote, type VoteRow } from "./fangPlan";

/** A tap within this (ms) of the rows moving does nothing: it was meant for what stood there before. */
export const SETTLE_MS = 400;
const NOBODY = "if nobody votes";
const DIR = "/sprites/of-fire-and-fang-plans/";
export interface PanelView { who: string; what: string; left: string; rows: VoteRow[] }
/** What the panel shows: an open vote ("Town plan 0:27", or "Ben: Stone Ring? 0:22"), else the rows to propose from. */
export const voteView = (v: Vote, t: number, name: (uid: number) => string): PanelView => {
  const n = v.by && v.want >= 0 ? name(v.by) : "";
  return { who: n && `${n}:`, what: v.by && v.want >= 0 ? `${planName(v.want)}?` : "Town plan", left: countdown(v.end - t), rows: v.rows };
};
export const changeView = (rows: VoteRow[]): PanelView => ({ who: "", what: "Change plan", left: "", rows });

export class PlanPanel {
  readonly el = document.createElement("div");
  private readonly head = { who: document.createElement("span"), what: document.createElement("span"), left: document.createElement("b") };
  private rows = new Map<number, { el: HTMLButtonElement; pic: HTMLElement; line: HTMLElement; brief: HTMLElement; votes: HTMLElement; flag: HTMLElement }>();
  private key = "";
  private left = "";
  private pics: "no" | "asked" | "in" = "no";
  /** DOM writes (tests: on a change and once a second). */
  writes = 0;

  constructor(private readonly host: HTMLElement, private readonly onPick: (p: number, why: string | null) => void) {
    this.el.className = "fang-vote";
    this.el.hidden = true;
  }
  /** Its rows, made the first time it opens: the page of one who never has a plan (a vampire, a watcher) holds no word of any. */
  private build() {
    const h = document.createElement("div");
    h.className = "fang-vote-head";
    this.head.who.className = "who"; this.head.what.className = "what"; this.head.left.className = "left";
    h.append(this.head.who, this.head.what, this.head.left);
    this.el.append(h);
    PLANS.forEach((_, p) => {
      const b = document.createElement("button"), s = (c: string, on: HTMLElement = b) => { const e = document.createElement("span"); e.className = c; on.append(e); return e; };
      b.className = "fang-vote-row";
      const pic = s("pic"), txt = s("txt"), nm = s("nm", txt), line = s("line", txt), brief = s("brief", txt), end = s("end");
      nm.textContent = planName(p);
      const flag = s("stands", end); s("hud-flagmark", flag); s("why", flag).textContent = NOBODY;
      const votes = s("votes", end);
      b.onclick = (e) => { // (e.detail 0: Enter on the row, which can't miss)
        if (e.detail !== 0 && performance.now() - this.moved < SETTLE_MS) return;
        const r = this.shown?.rows.find((x) => x.p === p); if (r) this.onPick(p, r.why); };
      this.rows.set(p, { el: b, pic, line, brief, votes, flag });
      this.el.append(b);
    });
    this.host.append(this.el);
  }
  private shown: PanelView | null = null;
  get isOpen() { return !this.el.hidden; }

  /** Once a frame, after the hint row has it: the line of danger, report or answer in the column's top (the heading's own
   *  place on a phone), or null. The rows' places are read only when it or the panel changed. */
  line(text: string | null) {
    const on = !!text;
    if (on !== this.lined) { this.lined = on; this.host.classList.toggle("line", on); this.writes++; }
    if (text !== this.text) { this.text = text; this.look = true; }
    if (!this.look || !this.isOpen) return;
    this.look = false;
    let at = "";
    for (const c of this.rows.values()) { const r = c.el.getBoundingClientRect(); at += `${Math.round(r.top)},${Math.round(r.height)}|`; }
    if (at !== this.at) { this.at = at; this.moved = performance.now(); }
  }
  private lined = false;
  private text: string | null = null;
  private look = false;
  private at = "";
  private moved = -Infinity;
  /** Once a frame: null shuts it. */
  show(v: PanelView | null) {
    this.shown = v;
    if (!v) { if (this.isOpen) { this.el.hidden = true; this.host.classList.toggle("voting", false); this.writes++; } this.key = ""; return; }
    if (!this.rows.size) this.build();
    if (!this.isOpen) { this.el.hidden = false; this.host.classList.toggle("voting", true); this.writes++; this.moved = performance.now(); this.load(); }
    if (v.left !== this.left) { this.left = v.left; this.head.left.textContent = v.left; this.writes++; }
    let key = `${v.who}|${v.what}`;
    for (const r of v.rows) key += `|${r.p},${r.votes},${r.why},${r.mine},${r.stands}`;
    if (key === this.key) return;
    this.key = key;
    this.look = true;
    this.writes++;
    this.head.who.textContent = v.who; this.head.what.textContent = v.what;
    for (const [p, c] of this.rows) {
      const r = v.rows.find((x) => x.p === p);
      c.el.hidden = !r;
      if (!r) continue;
      c.line.textContent = r.why ?? PLANS[p].line; c.brief.textContent = r.why ?? PLANS[p].brief;
      c.votes.textContent = r.votes === null ? "" : `${r.votes}`;
      c.flag.hidden = !r.stands || r.votes === null; // the mark: what stands if nobody votes
      c.el.classList.toggle("on", r.mine); c.el.classList.toggle("off", !!r.why);
      const vote = r.votes === null ? "" : `, ${r.votes} vote${r.votes === 1 ? "" : "s"}`, stands = r.stands && r.votes !== null ? ", stands if nobody votes" : "";
      c.el.title = `${planName(p)}: ${r.why ?? PLANS[p].line}${stands}`;
      c.el.setAttribute("aria-label", `${planName(p)}${vote}${stands}${r.mine ? ", your pick" : ""}. ${r.why ?? PLANS[p].line}`);
      c.el.setAttribute("aria-pressed", `${r.mine}`); c.el.setAttribute("aria-disabled", `${!!r.why}`);
    }
  }

  /** The three pictures, asked for the first time a person's panel opens; a failure is tried again the next time. */
  private load() {
    if (this.pics !== "no") return;
    this.pics = "asked";
    fetch(spriteJsonUrl(`${DIR}plans.json`)).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.json(); }).then((j) => {
      this.pics = "in";
      for (const [p, c] of this.rows) { const f = j.pictures?.[PLANS[p].id]; if (typeof f === "string") c.pic.style.backgroundImage = `url("${DIR}${f}")`; }
    }).catch(() => { this.pics = "no"; });
  }
  destroy() { this.el.remove(); }
}
