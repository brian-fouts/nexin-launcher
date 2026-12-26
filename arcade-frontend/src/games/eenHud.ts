// Een's HUD (docs/een-design.md "Screen"; owner 2026-12-13: the play area stays clear). Everything that is not a card
// goes in the shared HUD's fixed slots: the top bar's goal plaque (whose turn + the turn clock) and counters (direction,
// current colour, pending stack); the bottom panel's status line (the last action, the server's private line: "Time's
// up: you drew a card", "Pick a colour", the caught teaching line) and the tiles Draw (Space), Een! (E), Catch (C) and,
// only while you pick a Wild's colour, the four colour tiles 1-4. A fixed 4 x 2 grid: the panel never resizes.
import { Hud } from "./hud";
import type { Tile } from "./commandBar";
import type { Resource } from "./hudLogic";
import { COLOURS, type Atlas, type Colour, type Rect } from "./eenAtlas";
import { COLOUR_NAMES, hudModel, keyInput, secondsLeft, type EenView, type HudModel, type Input } from "./eenLogic";
import type { GameCtx } from "./types";

export const EEN_GRID = { cols: 4, rows: 2, tile: 70, narrow: { below: 560, minLeft: 130 } };
const BLANK = (key: string): Tile => ({ key, hot: "", label: "", icon: "", desc: "", onClick: () => {}, blank: true });

/** CSS for one atlas rect drawn at `px` (an emblem in a tile or counter): background size and position. */
export function spriteCss(a: Pick<Atlas, "width" | "height">, r: Rect, px: number) {
  const k = px / Math.max(r.w, r.h);
  return { size: `${Math.round(a.width * k)}px ${Math.round(a.height * k)}px`, pos: `-${Math.round(r.x * k)}px -${Math.round(r.y * k)}px` };
}

/** Top-bar readouts with a fixed width (hud.css .hud-res-een-*), so a longer word (Amethyst, Counter-clockwise) never
 *  moves the slots after it (art-director 2026-12-19). */
export const EEN_FIXED_SLOTS = ["een-dir", "een-colour", "een-stack"] as const;

export class EenHud {
  readonly hud: Hud;
  private atlas: Atlas | null = null;
  private image = "";
  private picking: boolean | null = null;
  private model: HudModel | null = null;
  private secs = -1;
  private label = "";
  /** Times the tiles were rebuilt (tests: only when picking starts or ends). */
  rebuilds = 0;

  constructor(private readonly c: GameCtx, private readonly send: (i: Input) => void) {
    this.hud = new Hud(c, { game: "een", grid: EEN_GRID });
    c.hud.classList.toggle("een-hud", true); // hud.css: Een's phone top bar
    this.tiles(false);
    window.addEventListener("keydown", this.kd);
  }

  private kd = (e: KeyboardEvent) => {
    if (this.c.role !== "player" || e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement)?.tagName === "INPUT") return;
    const i = keyInput(e.key, !!this.model?.picking);
    if (!i) return;
    if ("draw" in i) e.preventDefault(); // Space never scrolls the page
    this.send(i);
  };

  /** The card atlas arrived: the colour tiles and the colour counter show its emblems. */
  setAtlas(a: Atlas, image: string) {
    this.atlas = a; this.image = image;
    if (this.picking) { this.picking = null; this.tiles(true); }
    if (this.model) this.top(this.model);
  }

  private emblem(c: Colour, px: number) {
    if (!this.atlas) return "";
    const r = this.atlas.emblems?.[c];
    if (!r) return "";
    const s = spriteCss(this.atlas, r, px);
    return `<i class="een-emb" style="display:inline-block;width:${px}px;height:${px}px;background:url('${this.image}') ${s.pos} / ${s.size} no-repeat"></i>`;
  }

  private tiles(picking: boolean) {
    if (this.picking === picking) return;
    this.picking = picking;
    this.rebuilds++;
    if (this.c.role !== "player") { this.hud.setTiles([]); return; }
    const t: Tile[] = [
      { key: "draw", hot: "Space", label: "Draw", icon: "🂠", desc: "Draw a card (or take the whole Draw Two stack). After drawing a card that fits, Draw again keeps it and passes.", onClick: () => this.send({ draw: true }) },
      { key: "een", hot: "E", label: "Een!", icon: "☝", desc: "Call Een! while you hold 2 cards on your turn (or just after dropping to 1). Forget it and anyone can Catch you: +2.", onClick: () => this.send({ een: true }) },
      { key: "catch", hot: "C", label: "Catch", icon: "✋", desc: "Someone dropped to 1 card without calling Een!: catch them within 3 s and they draw 2.", onClick: () => this.send({ catch: true }) },
      BLANK("b0"),
      ...(picking ? COLOURS.map((c, i) => ({ key: `col-${c}`, hot: String(i + 1), label: cap(COLOUR_NAMES[c]), icon: this.emblem(c, 30),
        desc: `The Wild plays as ${COLOUR_NAMES[c]}.`, onClick: () => this.send({ color: c }) })) : [0, 1, 2, 3].map((i) => BLANK(`c${i}`))),
    ];
    this.hud.setTiles(t);
  }

  /** A new view: tiles, status line and top bar (each slot writes only when its text changes). */
  update(v: EenView, meId: string, last: string) {
    const m = this.model = hudModel(v, meId, last);
    this.tiles(m.picking);
    const bar = this.hud.bar;
    bar.update("draw", { ready: m.draw.ready, dim: !m.draw.ready, cost: m.draw.cost });
    bar.update("een", { ready: m.een, dim: !m.een });
    bar.update("catch", { ready: m.catch, dim: !m.catch });
    this.hud.select(m.status);
    this.top(m);
  }

  private top(m: HudModel) {
    const res: Resource[] = [
      { key: "een-dir", icon: m.dir === "Clockwise" ? "↻" : "↺", value: m.dir, title: "Direction of play" },
      { key: "een-colour", icon: "◆", value: m.colour ? cap(COLOUR_NAMES[m.colour]) : "-", title: "The colour to match",
        ...(m.colour && this.atlas?.emblems?.[m.colour] ? { sprite: { image: this.image, ...spriteCss(this.atlas, this.atlas.emblems[m.colour], 18) } } : {}) },
      { key: "een-stack", icon: "+", value: m.stack ? String(m.stack) : "0", title: "Draw Two stack: the next player answers with a Draw Two or draws it all" },
    ];
    this.hud.resources(res);
  }

  /** Every frame: the turn clock in the goal plaque (written only when the whole second or the label changes). */
  frame(v: EenView | null, sinceMs: number) {
    if (v && this.model) {
      const s = v.over ? 0 : secondsLeft(v.left, sinceMs);
      if (s !== this.secs || this.model.turnLabel !== this.label) {
        this.secs = s; this.label = this.model.turnLabel;
        if (v.over) this.hud.goal(this.label); else this.hud.goal(`${s}s`, this.label);
      }
    }
    this.hud.fit();
  }

  destroy() {
    window.removeEventListener("keydown", this.kd);
    this.hud.destroy();
  }
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
