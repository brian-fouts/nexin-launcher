// Of Fire and Fang's HUD writes (play area stays clear, owner 2026-12-13): the clock, your health and the speed in the
// top bar's counters; phase lines in the top bar's message line; loading and the hero-model wait in the bottom panel's
// status box. Nothing is ever drawn over the 3D view.
import type { Hud } from "./hud";
import { HUMANS, hudClock, phaseLine } from "./fangLogic";
import { FANG_ICON, PHASE_FRAME } from "./fangIcons";
import { spriteCss } from "./shopLogic";
import { STOCK_ICON, stockCounters, villageRows, type Village } from "./fangVillage";
import type { Atlas } from "./shopLogic";
import type { Resource } from "./hudLogic";

export interface FangMe {
  side: number; hp: number; max: number; alive: boolean; hidden?: boolean;
  // own vampire only (step 6a, server values): in shade (null at night), light level, seen by a touch / attack,
  // level, young vampires' seconds until the sun reaches them (SH5) and whether the auto-retreat is steering
  shade?: boolean | null; light?: number; seen_by?: string | null; level?: number; shade_end?: number; retreat?: boolean;
}

/** The own vampire's rows in the status box (step 6a, N13): shade / sun and hidden / visible, from the server. */
export function vampireRows(me: FangMe): [string, string][] {
  const rows: [string, string][] = [];
  if (me.shade !== undefined) rows.push(["Sun", me.shade === null ? "Night: no sun" : me.shade ? "In shade" : "In the sun"]);
  if (me.hidden !== undefined) rows.push(["Seen", me.hidden ? "Hidden" : me.seen_by ? "Visible: touched or struck" : "Visible: in the light"]);
  return rows;
}

/** The young vampire's shade warning (SH5): the status box's text line, whole seconds so it changes once a second. */
export function shadeLine(me: FangMe): string | null {
  if (me.shade_end === undefined || me.shade_end === null) return null;
  const s = Math.max(0, Math.ceil(me.shade_end));
  return me.retreat ? `The sun is coming: moving you to shade (${s} s)` : `Shade ends in ${s} s`;
}

export class FangHud {
  private statusKey = "";
  constructor(private readonly hud: Pick<Hud, "resources" | "message" | "select" | "hint">) {}

  private hintKey: string | null = null;
  /** The Build atlas once loaded: the stock counters' icons (fang.ts loads it at start). */
  atlas: Atlas | null = null;

  /** Top bar: the clock (phase, time left, day), your health, then (humans) the village's food, water, wood, stone. */
  top(t: number, speed: string, me: FangMe | null | undefined, teams: string[], village?: Village | null) {
    const { night, ...clock } = hudClock(t, speed);
    // the clock: the artist's baked sun / moon disc when the atlas has it, else the bone SVG (DM14, never emoji)
    const frame = this.atlas?.frames[night ? PHASE_FRAME.night : PHASE_FRAME.day];
    const disc = frame && this.atlas ? spriteCss(this.atlas, frame, STOCK_ICON) : null;
    const list: Resource[] = [{ ...clock, ...(disc && this.atlas ? { sprite: { image: this.atlas.image, size: disc.size, pos: disc.pos } } : { svg: night ? FANG_ICON.moon : FANG_ICON.sun }) }];
    if (me) list.push({ key: "hp", icon: "", svg: me.side === HUMANS ? FANG_ICON.shield : FANG_ICON.blood, value: me.alive ? `${me.hp}/${me.max}` : "fallen", title: `${teams[me.side] ?? ""} · health` });
    if (village && me?.side === HUMANS) list.push(...stockCounters(village, this.atlas));
    this.hud.resources(list);
  }

  /** The first-match hints and placement notes: the bottom panel's hint slot (never over the view), on change only. */
  hint(text: string | null) {
    if (text === this.hintKey) return;
    this.hintKey = text;
    this.hud.hint(text ?? "");
  }

  /** The server's answer to you alone (verifier 5-local #3/#4): a refused placement's reason is returned for the hint
   *  slot (fang.ts holds a placement note there 4 s); an order with nothing to do (T, G) goes to the message line. */
  answer(e: { k: string; why?: string }): string | null {
    if (!e.why) return null;
    if (e.k === "noorder") { this.note(e.why, "warn", "order"); return null; }
    if (e.k === "refused") return `Can't build there: ${e.why}`;
    return null;
  }

  /** A village event line (dusk's dark torches, dawn's upkeep): the top bar's message slot. */
  note(text: string, kind: "warn" | "good" | "normal", key: string) { this.hud.message(text, kind, key); }

  /** fx "phase": one line in the top bar's message slot. */
  phase(p: string, side: number) {
    const l = phaseLine(p, side);
    if (l) this.hud.message(l.text, l.kind, "phase");
  }

  /** The bottom panel's status box: the world loading, then the hero model wait (the `fang-hero` hook), else you. */
  status(world: "loading" | "ready", hero: "loading" | "ready" | "missing", me: FangMe | null | undefined, teams: string[], village?: Village | null, picking?: string | null) {
    let s: { title: string; text?: string } | null;
    if (world === "loading") s = { title: "Loading Fang Vale", text: "Trees, river and torches are on their way" };
    else if (hero !== "ready" && me?.side === HUMANS) s = { title: "Your hero is on the way", text: hero === "missing" ? "The hero model isn't in this build yet: you are there, unseen" : "Loading the hero model" };
    else if (picking) s = { title: `Placing: ${picking}`, text: "Click the ground near your hero. R turns it, Esc cancels." };
    else if (me && me.side !== HUMANS) s = { title: me.alive ? `You: ${teams[me.side] ?? ""}` : "Fallen",
      text: (me.alive && shadeLine(me)) || "WASD to move. Keep to the shadows by day.", ...(me.alive ? { rows: vampireRows(me) } : {}) };
    else if (me) s = { title: me.alive ? `You: ${teams[me.side] ?? ""}` : "Fallen", text: "WASD to walk. Stay in the light at night.",
      ...(village ? { rows: villageRows(village) } : {}) };
    else s = { title: "Watching" };
    const key = JSON.stringify(s);
    if (key === this.statusKey) return;
    this.statusKey = key;
    this.hud.select(s);
  }
}
