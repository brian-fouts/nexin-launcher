// Of Fire and Fang's HUD writes (play area stays clear, owner 2026-12-13): the clock, your health and the speed in the
// top bar's counters; phase lines in the top bar's message line; loading and the hero-model wait in the bottom panel's
// status box. Nothing is ever drawn over the 3D view.
import type { HintLook, Hud } from "./hud";
import { HUMANS, bearing, hudClock, phaseLine } from "./fangLogic";
import { ACT_FRAME, FANG_ICON, PHASE_FRAME, VAMPIRE_ICON, bloodTube, xpPips } from "./fangIcons";
import { spriteCss } from "./shopLogic";
import { STOCK_ICON, darkFollowersLine, stockCounters, villageRows, type Village } from "./fangVillage";
import type { Atlas } from "./shopLogic";
import type { Resource, SelRow } from "./hudLogic";

export interface FangMe {
  side: number; hp: number; max: number; alive: boolean; hidden?: boolean;
  // own vampire only (step 6a, server values): in shade (null at night), light level, seen by a touch / attack,
  // level, young vampires' seconds until the sun reaches them (SH5) and whether the auto-retreat is steering
  shade?: boolean | null; light?: number; seen_by?: string | null; level?: number; shade_end?: number; retreat?: boolean;
  // own vampire only (step 6, server values): XP into this level and the gap to the next (0 at L8), starving (0 blood),
  // seconds in the sun this exposure, the nest [x, y, area name], and the act under way (feed / drag / cover)
  xp?: number; xp_need?: number; starving?: boolean; sun_t?: number; nest?: [number, number, string]; act?: string;
  // own vampire only (step 8, server values): the enchanted creatures you steer by day, your creature cap (N2)
  cr?: number[]; cap?: number;
  // own hero only (step 6c, server value, own units only: FO3): how many villagers follow you
  fol?: number;
  // own vampire only (N16, server values): the body you drag / cover, [body uid, metres from where it fell x 10]
  drag?: [number, number];
}

/** N16: H covers only once the body lies this far (m) from where it fell. */
export const COVER_MIN_M = 3;

/** N16: the status box line while you drag or cover a body, or null. */
export function dragStatus(me: FangMe): string | null {
  if (me.act === "drag") return "Dragging: H cover, V drop";
  if (me.act === "cover") return "Covering the body: a move key drags it again";
  return null;
}

/** N16: the hint slot while dragging: under 3 m from the fall spot H can't cover yet. */
export function dragHint(me: FangMe | null | undefined): string | null {
  if (!me || me.act !== "drag" || !me.drag) return null;
  return me.drag[1] < COVER_MIN_M * 10 ? `Drag it further (${COVER_MIN_M} m)` : null;
}

/** N16: what an act key does while the hands hold a body: "send", or a hint for the hint slot (sent anyway: the
 *  server decides, every bad case a no-op). E and N do nothing while dragging. */
export function dragKey(me: FangMe | null | undefined, act: string): { send: boolean; hint: string | null } {
  const busy = me?.act === "drag" || me?.act === "cover";
  if (!busy) return { send: act !== "drop", hint: null };
  if (act === "nest" || act === "ritual") return { send: false, hint: "Drop the body first (V)" };
  if (act === "hide" && me?.act === "drag") return { send: true, hint: dragHint(me) };
  return { send: true, hint: null };
}

/** The vampire's sun / blood warning for the status box (art 6.4: rust text), or null: burning beats starving. */
export function burnLine(me: FangMe): string | null {
  if (me.shade === false && (me.sun_t ?? 0) > 0) return `Burning ${(me.sun_t ?? 0).toFixed(1)} s: get to shade`;
  if (me.starving) return "Starving: feed before dawn or die";
  return null;
}

/** The info slot's line for a step 6 event sent to you alone (fed, kill hidden, level, nest), or null. `x, y`: you. */
export function vampireInfo(e: { k: string; g?: number; h?: number; lv?: number; n?: string }, me: FangMe | null, prevLevel: number | undefined,
  x?: number, y?: number): string | null {
  if (e.k === "fed") {
    const up = e.lv !== undefined && prevLevel !== undefined && e.lv > prevLevel ? `. Level ${e.lv}` : "";
    return `Fed on ${e.h ? "a townsperson" : "an animal"}: +${e.g ?? 0} blood${up}`;
  }
  if (e.k === "hidden") return "Kill hidden: no trace left";
  if (e.k === "nest") {
    const n = me?.nest;
    const where = n && x !== undefined && y !== undefined ? `, ${bearing(x, y, n[0], n[1])}` : "";
    return `Nest: the ${e.n ?? n?.[2] ?? "spot"}${where}`;
  }
  return null;
}

/** The own vampire's rows in the status box (step 6a, N13): shade / sun and hidden / visible, from the server. */
export function vampireRows(me: FangMe): SelRow[] {
  const rows: SelRow[] = [];
  if (me.shade !== undefined) rows.push(["Sun", me.shade === null ? "Night: no sun" : me.shade ? "In shade" : "In the sun"]);
  // art 7.3: the value tinted from the server's value, Hidden in moss, Visible in rust
  if (me.hidden !== undefined) rows.push(["Seen", me.hidden ? "Hidden" : me.seen_by ? "Visible: touched or struck" : "Visible: in the light", me.hidden ? "moss" : "rust"]);
  return rows;
}

/** The shade warning (SH5; every vampire since live 7, the burn's own centre-point test): the status box's text line, whole seconds so it changes once a second. */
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
    if (me && me.side !== HUMANS && me.level !== undefined) { // art 6.4: the blood meter, then the level with XP pips
      list.push({ key: "hp", icon: "", svg: bloodTube(me.alive && me.max ? me.hp / me.max : 0), value: me.alive ? `${me.hp}/${me.max}` : "fallen", title: `${teams[me.side] ?? ""} · blood` });
      list.push({ key: "level", icon: "", svg: xpPips(me.xp ?? 0, me.xp_need || 1), value: `L${me.level}`,
        title: me.xp_need ? `level ${me.level} · ${me.xp ?? 0}/${me.xp_need} to the next` : `level ${me.level} · the highest` });
    } else if (me) list.push({ key: "hp", icon: "", svg: me.side === HUMANS ? FANG_ICON.shield : FANG_ICON.blood, value: me.alive ? `${me.hp}/${me.max}` : "fallen", title: `${teams[me.side] ?? ""} · health` });
    if (village && me?.side === HUMANS) list.push(...stockCounters(village, this.atlas));
    this.hud.resources(list);
  }

  /** The first-match hints and placement notes: the bottom panel's hint slot (never over the view), on change only. */
  hint(text: string | null, look: HintLook | null = null) {
    const key = text === null ? null : `${text}|${look?.tone ?? ""}|${look?.svg ? 1 : 0}`;
    if (key === this.hintKey) return;
    this.hintKey = key;
    this.hud.hint(text ?? "", look);
  }

  /** The server's answer to you alone (verifier 5-local #3/#4): a refused placement's reason is returned for the hint
   *  slot (fang.ts holds a placement note there 4 s); an order with nothing to do (T, G) goes to the message line. */
  answer(e: { k: string; why?: string }): string | null {
    if (!e.why) return null;
    if (e.k === "noorder") { this.note(e.why, "warn", "order"); return null; }
    if (e.k === "refused") return `Can't build there: ${e.why}`;
    return null;
  }

  /** fx "dark" (step 6c, dusk start): followers outside the light, for the hint slot (held like a placement note). */
  dark(e: { k: string; n?: number }): string | null {
    return e.k === "dark" && e.n ? darkFollowersLine(e.n) : null;
  }

  /** The info slot (the bottom panel's hint line, nothing over the view): fed, kill hidden, level, nest bearing. */
  info(text: string | null) { this.hint(text); }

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
      text: (me.alive && (burnLine(me) ?? dragStatus(me) ?? shadeLine(me))) || "WASD to move. X strike, F feed, H hide, N nest.", ...(me.alive ? { rows: vampireRows(me) } : {}) };
    else if (me) s = { title: me.alive ? `You: ${teams[me.side] ?? ""}` : "Fallen", text: "WASD to walk. Stay in the light at night.",
      ...(village ? { rows: villageRows(village, me.fol) } : {}) };
    else s = { title: "Watching" };
    const key = JSON.stringify(s);
    if (key === this.statusKey) return;
    this.statusKey = key;
    this.hud.select(s);
  }
}

/** A vampire action tile's icon (art 6.4): the artist's baked frame from the Build atlas (bone on forged iron) once
 *  it has loaded and holds the frame, else the bone SVG; never emoji. `box` = the icon's square, CSS px. */
export const ACT_ICON_BOX = 46;
export function actIcon(key: keyof typeof ACT_FRAME, atlas: Atlas | null, box = ACT_ICON_BOX): string {
  const f = atlas?.frames[ACT_FRAME[key]];
  if (!atlas || !f) return VAMPIRE_ICON[key];
  const c = spriteCss(atlas, f, box);
  return `<span class="act-ic" data-frame="${ACT_FRAME[key]}" style="display:inline-block;width:${c.w}px;height:${c.h}px;` +
    `background-image:url('${atlas.image}');background-size:${c.size};background-position:${c.pos};background-repeat:no-repeat"></span>`;
}
