// The shared arcade HUD (owner 2026-12-08: "There should be a consistent HUD across all of the games"): a resource bar
// along the top (coins first, room for more), the bottom panel (commandBar.ts: the selected unit(s)' details on the
// left, every option as a tile), a Stop button + S hotkey where units take move orders, a Follow/Manual camera toggle +
// C hotkey where the world is bigger than one screen, and a one-time tip the first time you can afford something.
// The play area (the canvas) sits between the two bars. All of the HUD's look lives in hud.css.
// Owner 2026-12-13: "nothing will obscure the play area unless it can't fit on the hud". Every message has a fixed slot
// in the bars (docs/tech/hud-messages.md): the top bar's message line (message/notice: every arcade notice, kill feed),
// the goal plaque (goal), the bottom panel's status box (select), hint row (tips) and free cells (board). The bars
// never resize (TOP_H, BAR_H) and each slot is written only when its key changes (writes.*).
import { stored } from "../storage";
import "./hud.css";
import { CommandBar, type Tile } from "./commandBar";
import { ROW_H, type SplitBar, type TileGrid } from "./commandBarLogic";
import {
  AffordTip, LOG_ROWS, TEAM_HEAD_H, TEAM_ROW_H, teamColumn, teamsKey, type TeamCol, LogRing, MessageQueue, logKind, stripOverflow, TipSlot, boardKey, boardRows, unitCapacity, unitsKey, LABEL_CELL, type UnitCell, cameraKeyOf, cameraLabel, fmtAmount, msgKind, nextCameraMode,
  resourceSlots, safeColor, selectionHtml, stopKeyOf,
  type Buyable, type CameraMode, type HudMessage, type MsgKind, type Resource, type ScoreRow, type Selection,
} from "./hudLogic";
import type { GameCtx, NoticeOpts } from "./types";

/** The top bar's height in px (hud.css's --hud-top-h must match). */
export const TOP_H = 40;
/** How long a one-time tip stays up (ms). */
export const TIP_MS = 9000;

/** Another place for the top bar's messages (HudOptions.sink). */
export interface MessageSink { post(text: string, kind: MsgKind, key?: string): void; clear(key: string): void }

export interface HudOptions {
  game: string; // the game's slug (the afford tip is remembered per game)
  camera?: CameraMode; // the starting camera mode, for games whose world can be bigger than the screen
  onCamera?: (m: CameraMode) => void;
  onStop?: () => void; // games with move orders: the Stop hotkey (stopKey) and the Stop tile
  stopKey?: string; // Stop's hotkey (default STOP_KEY, S); a game whose S walks picks another (Chonk: R)
  cameraKey?: string; // the camera toggle's hotkey (default CAMERA_KEY, C); Skimmer Skirmish uses V
  /** Opt-in: camera jump buttons right of the camera toggle, all on one carved plate (Castle Squabble H / M / E). The
   *  game handles the hotkeys; a button's click calls onClick. */
  jumps?: JumpButton[];
  /** Opt-in: the bottom panel's message log at the top of a wider left column (kills, deaths, pickups, teach lines:
   *  things that happened; docs/art/arcade-hud.md "Bottom-panel message log"). Hud.log writes to it. */
  log?: boolean;
  /** Opt-in: the tiles as a fixed grid (`cols` x `rows` of `tile` px at every width; Chonk 5 x 2 at 70). */
  grid?: TileGrid;
  /** Opt-in, with `grid`: a split panel (CTF): the first `split.lead` tiles at the left edge, the log column, the board,
   *  then the other tiles (`grid`) at the right edge (docs/art/arcade-hud.md "Capture the Flag bottom panel"). */
  split?: SplitBar;
  /** Opt-in (Fang): the hint row moves into a message column filling the panel right of the tiles and the board
   *  (no unused screen space; the panel's height is unchanged). */
  news?: boolean;
  /** Opt-in (Fang on a phone): while this returns a sink, the top bar's messages go there and none shows in the bar. */
  sink?: () => MessageSink | null;
  /** Where Stop goes among the tiles (default: last). */
  stopAt?: number;
}

/** A camera jump button: an inline SVG icon (no images, no emoji), the hotkey engraved bottom-right, words in the
 *  tooltip only (docs/art/arcade-hud.md "Camera jump buttons"). */
export interface JumpButton { key: string; hot: string; title: string; svg: string; onClick: () => void }

/** A game hint's look (Fang step 7, art 7.2): a tint from the HUD palette and an optional leading 16 px glyph. */
export interface HintLook { tone?: "danger" | "brass" | "bone"; svg?: string }

export class Hud {
  readonly bar: CommandBar;
  readonly top = document.createElement("div");
  private res = document.createElement("div");
  private camBtn: HTMLButtonElement | null = null;
  private camPlate: HTMLDivElement | null = null;
  private jumpBtns = new Map<string, HTMLButtonElement>();
  private pressed: string | null = null;
  /** DOM writes of the jump buttons' pressed state (tests: only on change). */
  jumpWrites = 0;
  private tipEl: HTMLDivElement;
  private hintText = ""; // what the hint row shows when no tip is up: the game's hint, or a clipped status instruction
  private gameHint = "";
  private gameLook: HintLook | null = null; // the game hint's tint and leading glyph (Fang step 7 info lines)
  private lookKey = "";
  private strip = { cue: "", hint: "" }; // instructions the 2-line status strip clipped (log games): the hint row shows them
  private boardKey = "";
  private unitsKeyShown = "";
  private readonly unitPool: HTMLElement[] = []; // Fang step 9 (FC7): unit cells, made once
  private readonly morePool = (() => { const m = document.createElement("div"); m.className = "hud-unit more"; return m; })();
  private unitEl(): HTMLElement {
    const d = document.createElement("div");
    d.append(document.createElement("span"), document.createElement("i"), document.createElement("b"));
    return d;
  }
  private onPick: ((id: number) => void) | null = null;
  private boardRows: readonly ScoreRow[] | null = null;
  private boardFitShown: object | null = null;
  private goalEl = document.createElement("div");
  private goalKey = "";
  private tip: AffordTip;
  private resKey = "";
  private resShape = "";
  private resEls: { d: HTMLElement; b: HTMLElement; small: HTMLElement | null }[] = [];
  private pulseKey = "";
  private pulseUntil = 0;
  private pulseMs = 600;
  private selKey = "";
  private bottom = -1;
  private tipTimer = 0;
  private slot = new TipSlot();
  private msgEl = document.createElement("div");
  private msgLines: [HTMLDivElement, HTMLDivElement];
  private msgShown: [string, string] = ["", ""]; // what each line holds (kind + text), so a count change stays put
  private msgFront = 0;
  private msgs = new MessageQueue();
  private msgVersion = -1;
  private held = false;
  private fpsEl: HTMLElement | null = null;
  private fpsCss = "";
  private goalBox: HTMLElement;
  private logLines = new LogRing();
  private logVersion = 0;
  /** The log's 5 row nodes (G1: reused, never one per line) with their text and count spans, and what each shows. */
  private logRows: { row: HTMLDivElement; text: HTMLSpanElement; n: HTMLSpanElement; rev: number; cls: string }[] = [];
  /** DOM writes per slot (tests: only on change; 100 steady frames = 0). */
  writes = { msg: 0, goal: 0, board: 0, status: 0, hint: 0, log: 0 };
  cameraMode: CameraMode;

  constructor(private readonly c: GameCtx, private readonly opts: HudOptions) {
    this.top.className = "hud-top";
    this.res.className = "hud-res";
    this.goalEl.className = "hud-goal";
    this.goalEl.hidden = true; // until a game sets a goal
    this.goalBox = hudBox(this.goalEl, "goal");
    this.goalBox.hidden = true;
    this.top.append(this.goalBox, hudBox(this.res, "res"));
    // the message line: two stacked lines that cross-fade by one class swap each (D4: no per-frame style writes)
    this.msgEl.className = "hud-msg";
    const line = () => { const d = document.createElement("div"); d.className = "hud-msg-line"; return d; };
    this.msgLines = [line(), line()];
    this.msgEl.append(...this.msgLines);
    this.top.append(hudBox(this.msgEl, "msg"));
    this.adoptFps(); // framerate and ping, top bar right
    if (opts.camera) {
      const b = document.createElement("button");
      b.className = "hud-cam";
      b.title = `Switch camera (${cameraKeyOf(opts.cameraKey).toUpperCase()})`;
      b.onclick = () => this.toggleCamera();
      this.camBtn = b;
      if (opts.jumps?.length) { // one carved plate: the toggle, then the jumps (Home - Middle - Enemy)
        const plate = this.camPlate = document.createElement("div");
        plate.className = "hud-camplate";
        plate.append(b);
        for (const j of opts.jumps) {
          const jb = document.createElement("button");
          jb.className = "hud-jump";
          jb.title = j.title;
          jb.innerHTML = `${j.svg}<span class="hud-jump-key">${j.hot}</span>`;
          jb.onclick = () => j.onClick();
          this.jumpBtns.set(j.key, jb);
          plate.append(jb);
        }
        this.top.append(plate);
      } else this.top.append(b);
    }
    this.cameraMode = opts.camera ?? "follow";
    this.paintCamera();
    c.hud.append(this.top);
    this.bar = new CommandBar(c.canvas, c.hud, { log: opts.log, grid: opts.grid, split: opts.split, news: opts.news });
    if (this.bar.log) {
      for (let i = 0; i < LOG_ROWS; i++) {
        const row = document.createElement("div"), text = document.createElement("span"), n = document.createElement("span");
        text.className = "hud-log-text"; n.className = "hud-log-n";
        row.append(text, n);
        this.logRows.push({ row, text, n, rev: 0, cls: "" });
        this.bar.log.append(row);
      }
      this.paintLog(true);
    }
    this.bar.el.classList.add("hud-bottom");
    // the tip lives in the bottom panel's hint row (never over the world); click still dismisses it
    this.tipEl = this.bar.hint;
    // a click on a unit cell picks it (event delegation: one listener, cells are rebuilt on change)
    this.bar.board.addEventListener("click", (e) => {
      const id = (e.target as HTMLElement)?.closest?.(".hud-unit")?.getAttribute("data-id");
      if (id != null && this.onPick) this.onPick(Number(id));
    });
    this.tipEl.onclick = () => { if (!this.tipShowing) return; clearTimeout(this.tipTimer); this.clearTip(); this.slot.expire(); };
    if (opts.onStop) this.setTiles([]);
    this.tip = new AffordTip(opts.game, stored);
    window.addEventListener("keydown", this.kd);
    this.fit();
  }

  private kd = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === "INPUT" || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === cameraKeyOf(this.opts.cameraKey) && this.camBtn && (this.camPlate ?? this.camBtn).style.display !== "none") this.toggleCamera();
    else if (k === stopKeyOf(this.opts.stopKey) && this.opts.onStop && this.c.role === "player") this.opts.onStop();
  };

  /** The game's tiles, plus Stop (S, or opts.stopKey) at the end for games with move orders. */
  setTiles(tiles: Tile[]) {
    const stop = this.opts.onStop && this.c.role === "player"
      ? [{ key: "stop", hot: stopKeyOf(this.opts.stopKey).toUpperCase(), label: "Stop", icon: "✋", desc: "clears the move queue and stops (still fights back)", onClick: this.opts.onStop }]
      : [];
    const at = Math.min(tiles.length, this.opts.stopAt ?? tiles.length);
    this.bar.setTiles([...tiles.slice(0, at), ...stop, ...tiles.slice(at)]);
    this.fit();
  }

  /** The bottom panel's height in px (popovers sit just above it). */
  get bottomH() { return Math.max(0, this.bottom); }

  /** Lays the play area out between the top bar and the bottom panel and ages the message line (call every frame;
   *  cheap: no layout reads, no DOM writes unless something changed). */
  fit() {
    const now = performance.now();
    this.msgs.tick(now, this.held);
    this.paintMessages();
    if (this.logRows.length) { this.logLines.tick(now); this.paintLog(); }
    const h = this.bar.fit();
    if (h === this.bottom) return;
    this.bottom = h;
    this.c.canvas.style.top = `${TOP_H}px`;
    this.c.canvas.style.height = `calc(100% - ${TOP_H + h}px)`;
  }

  /** Holds the message line while the game shows a loading screen (a message must not run out unseen). */
  hold(on: boolean) { this.held = on; }

  /** Posts a line to the top bar's message line. `color` is a kind ("warn", "good", "normal") or a legacy hex colour
   *  (mapped to a kind: the line shows HUD palette colours only). A `key` replaces the earlier line with that key; `top`
   *  (with a key) keeps it on the line, ahead of the queue, until cleared (a live countdown); `"now"` shows it at once
   *  (dropping older lines with its key), then it ages as usual. */
  message(text: string, color?: string, key?: string, top: boolean | "now" = false) {
    const sink = this.opts.sink?.();
    if (sink) { sink.post(text, msgKind(color), key); return; }
    this.msgs.post(text, msgKind(color), key, top);
    this.paintMessages();
  }

  /** Adds a line to the bottom panel's log (something that happened: a kill, a death, a pickup, a teach line).
   *  `kind`: "good" (your kills, good news), "warn" (your deaths), "teach" (a mechanic explained), "normal", or a
   *  legacy colour. Games without the log (opts.log) get it on the top message line instead. */
  log(text: string, kind?: string) {
    if (!this.logRows.length) { this.message(text, kind); return; }
    this.logLines.post(text, logKind(kind), performance.now());
    this.paintLog();
  }

  /** The log's visible lines, oldest first (tests). */
  get logShown(): string[] { return this.logLines.lines; }

  /** Writes the log rows that changed: a new line rewrites one row's text and every row's age class (one class
   *  each: position, opacity, the fade-in; D4); a merge rewrites that row's count. Nothing when nothing changed. */
  private paintLog(force = false) {
    const L = this.logLines;
    if (!force && L.version === this.logVersion) return;
    this.logVersion = L.version;
    this.writes.log++;
    for (let i = 0; i < LOG_ROWS; i++) {
      const r = this.logRows[i], l = L.slots[i];
      const age = (L.head - i + LOG_ROWS) % LOG_ROWS;
      const cls = `hud-log-row a${age}${l ? ` ${l.kind}` : ""}`;
      if (cls !== r.cls) { r.cls = cls; r.row.className = cls; }
      if (l && l.rev !== r.rev) {
        r.rev = l.rev;
        r.text.textContent = l.text; // S1: text only
        r.n.textContent = l.count > 1 ? `x${l.count}` : "";
        r.row.title = l.count > 1 ? `${l.text} (x${l.count})` : l.text;
      }
    }
  }

  /** Takes the line with `key` off the message line. */
  clearMessage(key: string) {
    this.opts.sink?.()?.clear(key);
    this.msgs.clear(key);
    this.paintMessages();
  }

  /** The arcade's notices (main.ts: server errors, game toasts) for GameClient.notice: always taken here. Empty
   *  text with a key clears that line. */
  notice = (text: string, o?: NoticeOpts): boolean => {
    if (text) this.message(text, o?.color, o?.key);
    else if (o?.key) this.clearMessage(o.key);
    return true;
  };

  /** Takes every message off the top bar (the bar's messages move to the sink). */
  takeMessages(): HudMessage[] {
    const all = this.msgs.takeAll();
    this.paintMessages();
    return all;
  }

  /** The messages waiting behind the visible one (tests). */
  get messagesWaiting() { return this.msgs.pending.length; }

  private paintMessages() {
    if (this.msgs.version === this.msgVersion) return;
    this.msgVersion = this.msgs.version;
    this.writes.msg++;
    const m = this.msgs.current;
    const front = this.msgFront, a = this.msgLines[front], b = this.msgLines[1 - front];
    if (!m) { a.classList.remove("on"); this.msgShown[front] = ""; return; } // fades out
    const id = `${m.kind}\u0001${m.text}`;
    const same = this.msgShown[front] === id;
    const to = same ? a : b; // a count going up stays put; a new line cross-fades in
    this.msgShown[same ? front : 1 - front] = id;
    to.className = `hud-msg-line ${m.kind}${same ? " on" : ""}`;
    to.title = m.count > 1 ? `${m.text} (x${m.count})` : m.text;
    const t = document.createElement("span");
    t.className = "hud-msg-text";
    t.textContent = m.text;
    if (m.count > 1) {
      const n = document.createElement("span");
      n.className = "hud-msg-n";
      n.textContent = `x${m.count}`;
      to.replaceChildren(t, n);
    } else to.replaceChildren(t);
    if (!same) {
      a.classList.remove("on");
      this.msgShown[front] = "";
      to.classList.add("on");
      this.msgFront = 1 - front;
    }
  }

  /** The goal plaque left of the resources ("First to 15", "12:30", "Castle 840"): `value` in bone after a dim
   *  `label`. Fixed width, long text ellipsized (H2); written only on change. Empty value: the plaque goes. */
  goal(value: string, label = "") {
    const key = `${label}\u0001${value}`;
    if (key === this.goalKey) return;
    this.goalKey = key;
    this.writes.goal++;
    const l = document.createElement("span"); l.className = "hud-goal-l"; l.textContent = label;
    const v = document.createElement("b"); v.textContent = value;
    this.goalEl.replaceChildren(...(label ? [l, v] : [v]));
    this.goalEl.title = label ? `${label} ${value}` : value;
    this.goalEl.hidden = !value;
    this.goalBox.hidden = !value;
  }

  /** The FPS badge (fpsMeter.ts, mounted by main.ts on the page) with the ping next to the framerate,
   *  moves into the top bar's right end:
   *  never over the bottom panel or the world. */
  private adoptFps() {
    const el = typeof document.querySelector === "function" ? document.querySelector<HTMLElement>("[data-fps]") : null;
    if (!el) return;
    this.fpsEl = el;
    this.fpsCss = el.style.cssText;
    el.style.cssText = "";
    el.classList.add("hud-fps");
    this.top.append(hudBox(el, "fps"));
  }

  /** The top bar's counters. Rebuilt only when the set of counters changes; a new value or title is written in place
   *  into the existing slot (text only: no new boxes, so the row's layout stays put; CTO D7). */
  resources(list: Resource[]) {
    const slots = resourceSlots(list);
    const key = JSON.stringify(slots);
    if (key === this.resKey) return;
    this.resKey = key;
    const shape = slots.map((r) => `${r.key}\u0001${r.icon}\u0001${r.rate ? 1 : 0}\u0001${r.sprite ? r.sprite.image + r.sprite.pos : ""}\u0001${r.svg ?? ""}`).join("\u0002");
    if (shape === this.resShape) {
      slots.forEach((r, i) => {
        const e = this.resEls[i];
        const v = fmtAmount(r.value), t = r.title ?? "";
        if (e.b.textContent !== v) e.b.textContent = v;
        if (e.small && e.small.textContent !== r.rate) e.small.textContent = r.rate ?? "";
        if (e.d.title !== t) e.d.title = t;
      });
      return;
    }
    this.resShape = shape;
    this.resEls = [];
    this.res.replaceChildren(...slots.map((r) => {
      const d = document.createElement("div");
      d.className = `hud-res-slot hud-res-${r.key}`;
      if (r.title) d.title = r.title;
      const ic = document.createElement("span"); ic.className = "ic";
      if (r.sprite) { // an atlas frame (the game's icon art), the text icon only as its accessible name
        ic.classList.add("sprite");
        ic.setAttribute("role", "img"); ic.setAttribute("aria-label", r.key);
        Object.assign(ic.style, { backgroundImage: `url("${r.sprite.image}")`, backgroundSize: r.sprite.size, backgroundPosition: r.sprite.pos });
      } else if (r.svg) { // a game's inline SVG icon (constant markup from the game's icon module)
        ic.classList.add("svg");
        ic.setAttribute("role", "img"); ic.setAttribute("aria-label", r.key);
        ic.innerHTML = r.svg;
      } else ic.textContent = r.icon;
      const v = document.createElement("b"); v.textContent = fmtAmount(r.value);
      d.append(ic, v);
      let small: HTMLElement | null = null;
      if (r.rate) { small = document.createElement("small"); small.textContent = r.rate; d.append(small); }
      this.resEls.push({ d, b: v, small });
      const left = this.pulseUntil - performance.now(); // a slot rebuilt mid-pulse picks the pulse up where it was
      if (r.key === this.pulseKey && left > 0) runPulse(d, this.pulseMs - left, this.pulseMs);
      return d;
    }));
  }

  /** Flashes one counter (e.g. coins when a kill pays you): a short brass glow + pop (hud.css .hud-res-pulse). Each call
   *  restarts it, so a run of kills keeps it lit. */
  pulse(key: string, ms = 600) {
    this.pulseKey = key;
    this.pulseUntil = performance.now() + ms;
    this.pulseMs = ms;
    const el = this.res.querySelector<HTMLElement>(`.hud-res-${key}`);
    if (el) runPulse(el, 0, ms);
  }

  /** The board in the bottom panel's free cells (scoreboard, team lists, race standings): one recessed slab per row,
   *  player colour as a small swatch, your row brass-edged, eliminated rows rust. Rows that don't fit collapse into
   *  "+N more", your own row always shows (H3); never grows the panel, never an overlay. Written only on change. */
  /** Bling's selected grunts as an icon grid in the board slot (owner 2026-12-13: it was a card over the map). Each
   *  cell: icon, a health bar, a gold edge when it has its own orders; a click picks it (onPick). Cells beyond the
   *  slot become a "+N" cell. null: back to the board rows. Written only on change. */
  units(cells: readonly UnitCell[] | null, onPick?: (id: number) => void) {
    this.onPick = onPick ?? null;
    const fit = this.bar.boardFit;
    const big = !!cells?.some((u) => u.label); // Fang's Ready tiles: portrait + word
    const cap = big ? unitCapacity(fit, ROW_H, LABEL_CELL.w, LABEL_CELL.h) : unitCapacity(fit, ROW_H);
    const key = cells ? unitsKey(cells, cap) : "";
    if (key === this.unitsKeyShown) return;
    this.unitsKeyShown = key;
    this.writes.board++;
    if (!cells) { // back to the scoreboard rows
      this.bar.board.classList.remove("units", "tiles52");
      this.boardKey = ""; this.boardRows = null;
      this.fillBoard();
      return;
    }
    this.bar.board.classList.add("units");
    this.bar.board.classList.toggle("tiles52", big); // art 14: Fang's fixed 52 px Ready grid
    this.boardKey = ""; this.boardRows = null; // a later board() call redraws its rows
    const more = cells.length > cap ? cells.length - (cap - 1) : 0;
    const shown = more ? cells.slice(0, Math.max(0, cap - 1)) : cells;
    // Fang step 9 (cto FC7): the cells are made once and reused; a change rewrites their text, class and style only
    const els: HTMLElement[] = shown.map((u, i) => {
      const d = this.unitPool[i] ?? (this.unitPool[i] = this.unitEl());
      const [ic, hp, lab] = d.children as unknown as HTMLElement[];
      d.className = `hud-unit${u.gold ? " gold" : ""}${u.label ? " labelled" : ""}${u.label === "Ready" ? " ready" : ""}${u.sprite ? " portrait" : ""}`;
      d.setAttribute("data-id", String(u.id));
      ic.textContent = u.sprite ? "" : u.icon;
      ic.style.backgroundImage = u.sprite ? `url('${u.sprite.image}')` : "";
      ic.style.backgroundSize = u.sprite?.size ?? "";
      ic.style.backgroundPosition = u.sprite?.pos ?? "";
      hp.style.width = `${Math.round(Math.max(0, Math.min(1, u.hp)) * 10) * 10}%`;
      hp.className = u.hp > 0.5 ? "" : u.hp > 0.25 ? "mid" : "low";
      lab.textContent = u.label ?? "";
      return d;
    });
    if (more) { this.morePool.textContent = `+${more}`; this.morePool.className = `hud-unit more${big ? " labelled" : ""}`; els.push(this.morePool); }
    this.fillBoard(...els);
  }

  /** Writes the board slot; an empty board takes no room (Skimmer keeps its minimap + board beside it). */
  private fillBoard(...els: HTMLElement[]) {
    this.bar.board.replaceChildren(...els);
    this.bar.setBoardFilled(els.length > 0);
  }

  board(rows: readonly ScoreRow[]) {
    if (this.unitsKeyShown) return; // the unit grid has the slot
    const fit = this.bar.boardFit;
    if (rows === this.boardRows && fit === this.boardFitShown) return; // the same list again (per frame): no key built
    this.boardRows = rows;
    this.boardFitShown = fit;
    const key = boardKey(rows, fit.capacity, fit.cols);
    if (key === this.boardKey) return;
    this.boardKey = key;
    this.writes.board++;
    const { rows: shown, more } = boardRows(rows, fit.capacity);
    const els: HTMLElement[] = shown.map((r) => {
      const d = document.createElement("div");
      d.className = `hud-board-row${r.me ? " me" : ""}${r.out ? " out" : ""}`;
      const sw = document.createElement("i");
      const c = safeColor(r.color);
      if (c) sw.style.background = c; // S2: hex only, else the default swatch
      const n = document.createElement("span"); n.textContent = r.name;
      d.append(sw, n);
      if (r.score !== undefined) { const b = document.createElement("b"); b.textContent = String(r.score); d.append(b); }
      d.title = r.score !== undefined ? `${r.name}: ${r.score}` : r.name;
      return d;
    });
    if (more > 0) {
      const m = document.createElement("div");
      m.className = "hud-board-row more";
      m.textContent = `+${more} more`;
      els.push(m);
    }
    this.fillBoard(...els);
  }

  /** The board as team columns (CTF, docs/art/arcade-hud.md "Scoreboard"): per team a head (swatch, name, score) over
   *  its players stacked one row each (swatch, name, k/d, a brass flag mark while carrying), your row brass-edged,
   *  dead rows dim. Rows past the column collapse to "+N more", your own row always shows (H3). Text only (S1);
   *  written only on change. */
  teams(cols: readonly TeamCol[]) {
    const cap = Math.floor((ROW_H - TEAM_HEAD_H) / (TEAM_ROW_H + 2));
    const key = teamsKey(cols, cap);
    if (key === this.boardKey) return;
    this.boardKey = key;
    this.boardRows = null;
    this.writes.board++;
    this.bar.board.classList.add("teams");
    this.fillBoard(...cols.map((t) => {
      const col = document.createElement("div");
      col.className = "hud-team";
      const head = document.createElement("div");
      head.className = "hud-team-head";
      const sw = document.createElement("i");
      const c = safeColor(t.color);
      if (c) sw.style.background = c;
      const n = document.createElement("span"); n.textContent = t.name;
      const b = document.createElement("b"); b.textContent = String(t.score);
      head.append(sw, n, b);
      head.title = `${t.name}: ${t.score}`;
      col.append(head);
      const { rows, more } = teamColumn(t.rows, cap);
      for (const r of rows) {
        const d = document.createElement("div");
        d.className = `hud-board-row${r.me ? " me" : ""}${r.out ? " out" : ""}${r.dead ? " dead" : ""}`;
        const rs = document.createElement("i");
        const rc = safeColor(r.color);
        if (rc) rs.style.background = rc;
        const rn = document.createElement("span"); rn.textContent = r.name;
        const kd = document.createElement("b"); kd.textContent = String(r.score ?? "");
        d.append(rs, rn, kd);
        if (r.flag) { const f = document.createElement("em"); f.className = "hud-flagmark"; d.append(f); }
        d.title = `${r.name}: ${r.score ?? ""}${r.flag ? ", has the flag" : ""}`;
        col.append(d);
      }
      if (more > 0) {
        const m = document.createElement("div");
        m.className = "hud-board-row more";
        m.textContent = `+${more} more`;
        col.append(m);
      }
      return col;
    }));
  }

  /** The bottom panel's selection details (or yours, where you are the one unit). */
  select(s: Selection | null) {
    const html = selectionHtml(s);
    if (html === this.selKey) return;
    this.selKey = html;
    this.writes.status++;
    this.bar.setStatus(html);
    if (this.bar.log) { this.strip = stripOverflow(s); this.paintHint(); }
  }

  /** Shows or hides the camera toggle (only when the world is bigger than the screen). */
  cameraAvailable(on: boolean) {
    const el = this.camPlate ?? this.camBtn;
    if (el) el.style.display = on ? "" : "none";
  }

  /** Shows `key`'s jump button pressed (null: none). Touches the DOM only when it changes (call every frame). */
  pressJump(key: string | null) {
    if (key === this.pressed) return;
    if (this.pressed) this.jumpBtns.get(this.pressed)?.classList.remove("on");
    if (key) this.jumpBtns.get(key)?.classList.add("on");
    this.pressed = key;
    this.jumpWrites++;
  }

  toggleCamera() {
    this.cameraMode = nextCameraMode(this.cameraMode);
    this.paintCamera();
    this.opts.onCamera?.(this.cameraMode);
  }

  setCamera(m: CameraMode) {
    if (m === this.cameraMode) return;
    this.toggleCamera();
  }

  private paintCamera() {
    if (!this.camBtn) return;
    this.camBtn.textContent = `${cameraLabel(this.cameraMode)} (${cameraKeyOf(this.opts.cameraKey).toUpperCase()})`;
    this.camBtn.classList.toggle("on", this.cameraMode === "follow");
  }

  /** Is the one-time tip on screen? */
  get tipShowing() { return this.tipEl.classList.contains("show"); }

  /** Takes the tip off the screen if `id` owns it ("afford", or a game's own id; no id: any tip). The afford tip stays
   *  remembered as shown; a game's tip cut short hears onCut and may show again. */
  hideTip(id?: string) {
    if (!this.slot.hide(id)) return;
    clearTimeout(this.tipTimer);
    this.clearTip();
  }

  private clearTip() {
    if (!this.tipShowing && this.tipEl.textContent === this.hintText) return;
    this.writes.hint++;
    this.tipEl.classList.remove("show");
    this.writeHint(); // the game's standing hint comes back
  }

  /** The standing hint into the row: its text, and (a game's info line) a tint and a trusted constant SVG glyph. */
  private writeHint() {
    const look = this.hintText && this.hintText === this.gameHint ? this.gameLook : null;
    this.tipEl.title = this.hintText;
    if (look?.svg) {
      const g = document.createElement("span");
      g.className = "hud-hint-glyph";
      g.innerHTML = look.svg; // constant icon markup from the game's icon module, never player text
      const t = document.createElement("span");
      t.textContent = this.hintText;
      this.tipEl.replaceChildren(g, t);
    } else {
      if (this.tipEl.children.length) this.tipEl.replaceChildren();
      this.tipEl.textContent = this.hintText;
    }
    this.tipEl.setAttribute("data-tone", look?.tone ?? "");
  }

  /** The hint row's standing text (Castle's "B: Build menu ..."): shown whenever no one-time tip is up. Written only
   *  on change. */
  hint(text: string, look?: HintLook | null) {
    this.gameHint = text;
    this.gameLook = look ?? null;
    this.paintHint();
  }

  /** The hint row's standing text (art ruling 2026-12-17: a clipped instruction is never lost): a cue the status strip
   *  clipped ("U: shop"), else the game's hint, else the selection's clipped hint line. Written only on change. */
  private paintHint() {
    const text = this.strip.cue || this.gameHint || this.strip.hint;
    const lk = text === this.gameHint && this.gameLook ? `${this.gameLook.tone ?? ""}|${this.gameLook.svg ?? ""}` : "";
    if (text === this.hintText && lk === this.lookKey) return;
    this.hintText = text;
    this.lookKey = lk;
    if (this.tipShowing) return; // a tip is up: the hint shows once it goes
    this.writes.hint++;
    this.writeHint();
  }

  private putTip(text: string, id: string, onFull?: () => void, onCut?: () => void) {
    this.slot.show(id, onFull, onCut);
    this.writes.hint++;
    if (this.tipEl.children.length) this.tipEl.replaceChildren(); // a game info line's glyph goes with it
    this.tipEl.setAttribute("data-tone", "");
    this.tipEl.textContent = text;
    this.tipEl.title = text; // the row ellipsizes; the full tip on hover
    this.tipEl.classList.add("show");
    clearTimeout(this.tipTimer);
    this.tipTimer = window.setTimeout(() => { this.clearTip(); this.slot.expire(); }, TIP_MS);
  }

  /** Shows a game's own one-time tip under `id`; onFull when it stayed its full time (or was clicked away), onCut when
   *  hidden early or replaced (the game remembers it only on onFull). Same place and timing as the afford tip. */
  showTip(text: string, id: string, onFull?: () => void, onCut?: () => void) {
    if (this.c.role !== "player") { onCut?.(); return; }
    this.putTip(text, id, onFull, onCut);
  }

  /** The one-time "you can afford something" tip (players only). */
  afford(coins: number, items: Buyable[]) {
    if (this.c.role !== "player" || this.tip.shown) return;
    const text = this.tip.check(coins, items);
    if (!text) return;
    this.putTip(text, "afford");
  }

  destroy() {
    window.removeEventListener("keydown", this.kd);
    clearTimeout(this.tipTimer);
    if (this.fpsEl) { // the FPS badge goes back to its page corner
      this.fpsEl.classList.remove("hud-fps");
      this.fpsEl.style.cssText = this.fpsCss;
      document.body.append(this.fpsEl);
    }
    this.top.remove();
    this.bar.destroy();
    this.c.canvas.style.top = "";
    this.c.canvas.style.height = "";
  }
}

/** The coin pulse (hud.css .hud-res-slot::after): the glow layer fades (opacity) and the number pops (transform), started
 *  `at` ms in. Web Animations, so a restart needs no forced reflow (CTO D7); each call replaces the running pulse. */
export function runPulse(el: HTMLElement, at: number, ms: number) {
  if (typeof el.animate !== "function") return;
  const opts = { duration: ms, delay: -at, easing: "ease-out" };
  const prev = (el as any).__pulse as Animation[] | undefined;
  for (const a of prev ?? []) a.cancel();
  const anims = [el.animate([{ opacity: 1 }, { opacity: 0 }], { ...opts, pseudoElement: "::after" })];
  const b = el.querySelector("b");
  if (b) anims.push(b.animate([{ transform: "scale(1.35)" }, { transform: "scale(1)" }], opts));
  (el as any).__pulse = anims;
}

/** A slot's flex-item wrapper (hud.css .hud-box). Chrome never makes a flex item a relayout boundary, so each fixed
 *  slot (goal, counters, message, FPS) sits in a plain box and is itself `contain`ed: a text change in a slot lays out
 *  that slot only, not the whole page (CTO D7). */
export function hudBox(el: HTMLElement, kind: string): HTMLElement {
  const b = document.createElement("div");
  b.className = `hud-box ${kind}`;
  b.append(el);
  return b;
}
