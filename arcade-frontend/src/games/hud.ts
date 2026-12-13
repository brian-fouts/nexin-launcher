// The shared arcade HUD (owner 2026-12-08: "There should be a consistent HUD across all of the games"): a resource bar
// along the top (coins first, room for more), the bottom panel (commandBar.ts: the selected unit(s)' details on the
// left, every option as a tile), a Stop button + S hotkey where units take move orders, a Follow/Manual camera toggle +
// C hotkey where the world is bigger than one screen, and a one-time tip the first time you can afford something.
// The play area (the canvas) sits between the two bars. All of the HUD's look lives in hud.css.
import "./hud.css";
import { CommandBar, type Tile } from "./commandBar";
import {
  AffordTip, MessageLog, PingGate, TipSlot, messagesKey, cameraKeyOf, cameraLabel, fmtAmount, nextCameraMode, resourceSlots, scoreboardHtml, selectionHtml, stopKeyOf,
  type Buyable, type CameraMode, type Resource, type ScoreRow, type Selection,
} from "./hudLogic";
import type { GameCtx } from "./types";

/** The top bar's height in px (hud.css's --hud-top-h must match). */
export const TOP_H = 40;
/** How long a one-time tip stays up (ms). */
export const TIP_MS = 9000;

export interface HudOptions {
  game: string; // the game's slug (the afford tip is remembered per game)
  camera?: CameraMode; // the starting camera mode, for games whose world can be bigger than the screen
  onCamera?: (m: CameraMode) => void;
  onStop?: () => void; // games with move orders: the Stop hotkey (stopKey) and the Stop tile
  stopKey?: string; // Stop's hotkey (default STOP_KEY, S); a game whose S walks picks another (Chonk: X)
  cameraKey?: string; // the camera toggle's hotkey (default CAMERA_KEY, C); Skimmer Skirmish uses V
  /** Opt-in: a fixed-size message line in the top bar (kill feed, lag notices: never over the arena). */
  messages?: boolean;
  /** Opt-in: camera jump buttons right of the camera toggle, all on one carved plate (Castle Squabble H / M / E). The
   *  game handles the hotkeys; a button's click calls onClick. */
  jumps?: JumpButton[];
  /** Opt-in: the ping badge in the top bar (the page top bar hides its own; main.ts feeds it through GameClient.ping). */
  ping?: boolean;
}

/** A camera jump button: an inline SVG icon (no images, no emoji), the hotkey engraved bottom-right, words in the
 *  tooltip only (docs/art/arcade-hud.md "Camera jump buttons"). */
export interface JumpButton { key: string; hot: string; title: string; svg: string; onClick: () => void }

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
  private tipEl = document.createElement("div");
  private sb: HTMLDivElement | null = null;
  private sbRows: ScoreRow[] = [];
  private sbKey = "";
  private sbOpen = true;
  private tip: AffordTip;
  private resKey = "";
  private pulseKey = "";
  private pulseUntil = 0;
  private selKey = "";
  private bottom = -1;
  private tipTimer = 0;
  private slot = new TipSlot();
  private lift = -1;
  private msgEl: HTMLDivElement | null = null;
  private msgs = new MessageLog();
  private msgKey = "";
  private pingEl: HTMLDivElement | null = null;
  private pingGate = new PingGate();
  /** DOM writes of the message line and the ping (tests: only on change). */
  writes = { msg: 0, ping: 0 };
  cameraMode: CameraMode;

  constructor(private readonly c: GameCtx, private readonly opts: HudOptions) {
    this.top.className = "hud-top";
    this.res.className = "hud-res";
    this.top.append(this.res);
    if (opts.messages) {
      this.msgEl = document.createElement("div");
      this.msgEl.className = "hud-msg";
      this.top.append(this.msgEl);
    }
    if (opts.ping) {
      this.pingEl = document.createElement("div");
      this.pingEl.className = "hud-ping unknown";
      this.pingEl.title = "Round trip to the game server (ping)";
      this.pingEl.textContent = "ping …";
      this.top.append(this.pingEl);
    }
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
    this.tipEl.className = "hud-tip";
    this.tipEl.onclick = () => { clearTimeout(this.tipTimer); this.tipEl.classList.remove("show"); this.slot.expire(); }
    c.hud.append(this.top, this.tipEl);
    this.bar = new CommandBar(c.canvas, c.hud);
    this.bar.el.classList.add("hud-bottom");
    if (opts.onStop) this.setTiles([]);
    let store: Storage | null = null;
    try { store = window.localStorage; } catch { /* no storage: once per page */ }
    this.tip = new AffordTip(opts.game, store);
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
    this.bar.setTiles([...tiles, ...stop]);
    this.fit();
  }

  /** The bottom panel's height in px (popovers sit just above it). */
  get bottomH() { return Math.max(0, this.bottom); }

  /** Lays the play area out between the top bar and the bottom panel (call every frame; cheap). */
  fit() {
    if (this.msgEl) this.paintMessages(performance.now()); // old lines run out
    const h = this.bar.fit();
    if (h === this.bottom) return;
    this.bottom = h;
    this.c.hud.style.setProperty("--hud-panel-h", `${h}px`); // the afford tip sits just above the panel, whatever its rows
    this.c.canvas.style.top = `${TOP_H}px`;
    this.c.canvas.style.height = `calc(100% - ${TOP_H + h}px)`;
  }

  /** Posts a line to the top bar's message line (opts.messages). A `key` replaces the earlier line with that key. */
  message(text: string, color?: string, key?: string) {
    if (!this.msgEl) return;
    const now = performance.now();
    this.msgs.post(text, now, color, key);
    this.paintMessages(now);
  }

  /** Takes the line with `key` off the message line. */
  clearMessage(key: string) {
    if (!this.msgEl) return;
    this.msgs.clear(key);
    this.paintMessages(performance.now());
  }

  private paintMessages(now: number) {
    const list = this.msgs.visible(now);
    const key = messagesKey(list);
    if (key === this.msgKey || !this.msgEl) return;
    this.msgKey = key;
    this.writes.msg++;
    this.msgEl.replaceChildren(...list.map((m) => {
      const d = document.createElement("div");
      d.className = "hud-msg-line";
      d.textContent = m.text;
      d.title = m.text;
      if (m.color) d.style.color = m.color;
      return d;
    }));
  }

  /** The top bar's ping badge (opts.ping): `level` is netMeter's (good/ok/bad/stalled/lost/unknown); written only on
   *  change and at most twice a second. */
  ping(level: string, badge: string, now = performance.now()) {
    if (!this.pingEl) return;
    const w = this.pingGate.offer(level, badge, now);
    if (!w) return;
    this.writes.ping++;
    this.pingEl.textContent = w.badge;
    this.pingEl.className = `hud-ping ${w.level}`;
  }

  /** The top bar's counters (only redrawn when they change). */
  resources(list: Resource[]) {
    const slots = resourceSlots(list);
    const key = JSON.stringify(slots);
    if (key === this.resKey) return;
    this.resKey = key;
    this.res.replaceChildren(...slots.map((r) => {
      const d = document.createElement("div");
      d.className = `hud-res-slot hud-res-${r.key}${r.key === this.pulseKey && performance.now() < this.pulseUntil ? " hud-res-pulse" : ""}`;
      if (r.title) d.title = r.title;
      const ic = document.createElement("span"); ic.className = "ic"; ic.textContent = r.icon;
      const v = document.createElement("b"); v.textContent = fmtAmount(r.value);
      d.append(ic, v);
      if (r.rate) { const s = document.createElement("small"); s.textContent = r.rate; d.append(s); }
      return d;
    }));
  }

  /** Flashes one counter (e.g. coins when a kill pays you): a short brass glow + pop (hud.css .hud-res-pulse). Each call
   *  restarts it, so a run of kills keeps it lit. */
  pulse(key: string, ms = 600) {
    this.pulseKey = key;
    this.pulseUntil = performance.now() + ms;
    const el = this.res.querySelector<HTMLElement>(`.hud-res-${key}`);
    if (!el) return;
    el.classList.remove("hud-res-pulse");
    void el.offsetWidth; // restart the animation
    el.classList.add("hud-res-pulse");
  }

  /** The compact scoreboard (top right, under the resource bar): player name -> colour, a score when given. The ▲/▼
   *  triangle collapses it (remembered per browser). */
  scoreboard(rows: ScoreRow[]) {
    if (!this.sb) {
      this.sb = document.createElement("div");
      this.sb.className = "hud-sb";
      try { this.sbOpen = window.localStorage.getItem("hud-scoreboard") !== "closed"; } catch { /* no storage */ }
      this.sb.onclick = (e) => {
        if (!(e.target as HTMLElement).closest(".hud-sb-toggle")) return;
        this.sbOpen = !this.sbOpen;
        try { window.localStorage.setItem("hud-scoreboard", this.sbOpen ? "open" : "closed"); } catch { /* no storage */ }
        this.paintScoreboard();
      };
      this.c.hud.append(this.sb);
    }
    this.sbRows = rows;
    this.paintScoreboard();
  }

  private paintScoreboard() {
    if (!this.sb) return;
    const html = scoreboardHtml(this.sbRows, this.sbOpen);
    if (html === this.sbKey) return;
    this.sbKey = html;
    this.sb.innerHTML = html;
    this.sb.classList.toggle("closed", !this.sbOpen);
  }

  /** The bottom panel's selection details (or yours, where you are the one unit). */
  select(s: Selection | null) {
    const html = selectionHtml(s);
    if (html === this.selKey) return;
    this.selKey = html;
    this.bar.setStatus(html);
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
    this.tipEl.classList.remove("show");
  }

  private putTip(text: string, id: string, onFull?: () => void, onCut?: () => void) {
    this.slot.show(id, onFull, onCut);
    this.tipEl.textContent = `💡 ${text}`;
    this.tipEl.classList.add("show");
    clearTimeout(this.tipTimer);
    this.tipTimer = window.setTimeout(() => { this.tipEl.classList.remove("show"); this.slot.expire(); }, TIP_MS);
  }

  /** Lifts the tip `px` higher (above a popover that is open over the bottom panel); written only on change. */
  tipLift(px: number) {
    if (px === this.lift) return;
    this.lift = px;
    this.c.hud.style.setProperty("--hud-tip-lift", `${px}px`);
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
    this.top.remove(); this.tipEl.remove(); this.sb?.remove();
    this.c.hud.style.removeProperty("--hud-panel-h"); this.c.hud.style.removeProperty("--hud-tip-lift");
    this.bar.destroy();
    this.c.canvas.style.top = "";
    this.c.canvas.style.height = "";
  }
}
