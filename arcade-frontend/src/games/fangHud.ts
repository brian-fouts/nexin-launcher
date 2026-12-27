// Of Fire and Fang's HUD writes (play area stays clear, owner 2026-12-13): the clock, your health and the speed in the
// top bar's counters; phase lines in the top bar's message line; loading and the hero-model wait in the bottom panel's
// status box. Nothing is ever drawn over the 3D view.
import type { HintLook, Hud } from "./hud";
import { HUMANS, bearing, hudClock, phaseLine } from "./fangLogic";
import { capital } from "./fangRepair";
import { shortWarning, upright1k, uprightTip } from "./fangTopBar";
import { ACT_FRAME, EYE_ICON, FANG_ICON, PHASE_FRAME, VAMPIRE_ICON, bloodTube, xpPips } from "./fangIcons";
import { spriteCss } from "./shopLogic";
import { ORDER_ICON } from "./fangIcons";
import { STOCK_ICON, duskDarkLine, stockCounters, villageRows, type Village } from "./fangVillage";
import type { Atlas } from "./shopLogic";
import type { Resource, SelRow, Selection } from "./hudLogic";
import { BAR_ROWS, BY_HAND, MASTER_AT, NO_SKILL, TITLE_AT, forgeRow, type CrewPanel, type ForgeNow } from "./fangSkills";

export interface FangMe {
  side: number; hp: number; max: number; alive: boolean; hidden?: boolean;
  // own vampire only (step 6a, server values): in shade (null at night), light level, seen by a touch / attack,
  // level, young vampires' seconds until the sun reaches them (SH5)
  shade?: boolean | null; light?: number; seen_by?: string | null; level?: number; shade_end?: number;
  // own vampire only (step 6, server values): XP into this level and the gap to the next (0 at L8), starving (0 blood),
  // seconds in the sun this exposure, the nest [x, y, area name], and the act under way (feed / drag / cover)
  xp?: number; xp_need?: number; starving?: boolean; sun_t?: number; nest?: [number, number, string]; act?: string;
  // own vampire only (step 8, server values): the enchanted creatures you steer by day, your creature cap (N2)
  cr?: number[]; cap?: number;
  // own hero only (step 6c, server value, own units only: FO3): how many villagers follow you
  fol?: number;
  fw?: number; // step 7: the worker followers among them (server value)
  fl?: number[][]; // step 9: own followers in joining order, [uid, 1 = on a building errand, kind code (UD1; an older server sends none)] (the Ready tiles)
  // own vampire only (N16, server values): the body you drag / cover, [body uid, metres from where it fell x 10]
  drag?: [number, number];
  // own vampire only (N15 W4, wings on): seconds until the wing strike and sweep are ready, the guard up (1) or not
  wings?: [number, number, number];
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
  if (act === "nest" || act === "ritual" || act === "sabotage") return { send: false, hint: "Drop the body first (V)" };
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

// ---------------------------------------------------------------------------------------------- N15 W4: the wings
/** The level the wings open at (fang_vampire WING_LEVEL) and their one reach (WING_R, m). */
export const WING_LEVEL = 7, WING_REACH = 2.2;
/** The info slot's line when the wings open (once; the `wings` dev scenario starts there). */
export const WING_LINE = "Level 7: your wings open. Q: wing strike, G: wing sweep. They guard your back";
export const GUARD_TIP = "Turns one blow from behind, three times in four, then rests 6 s. Only while your claws are free. "
  + "Never arrows. Not while feeding, covering or enchanting";
/** The wing tiles (bottom bar, after the vampire's acts); shown only in a match with the wings on (static `wings`). */
export const WING_TILES = [
  { key: "wing", hot: "Q", label: "Wing strike", desc: "one wing strikes the foe nearest you within 2.2 m: half a claw strike, lands in 0.5 s; every 4 s" },
  { key: "sweep", hot: "G", label: "Wing sweep", desc: "both wings hit every foe in front of you within 2.2 m: half a claw strike each; every 10 s" },
  { key: "guard", hot: "", label: "Wing guard", desc: GUARD_TIP },
] as const;
export type WingKey = (typeof WING_TILES)[number]["key"];
/** The vampire's info line on a parry (fx "parry", to you only). */
export const parryLine = (name?: string) => `Your wing turned ${name || "a foe"}'s blow from behind`;
/** The attacker's hint line (fx "parried": your hero's or follower's blow, your side seeing the vampire). */
export const PARRIED_HINT = "Its wing guards its back: strike from the side or front, or shoot it";
const WING_CD = { wing: 4, sweep: 10 } as const;

/** The wing tiles' looks: greyed with a "Level 7" tooltip below L7; strike / sweep greyed while cooling (the sweep
 *  shows the cooldown) or with no foe in reach; the guard greyed while it rests or is off (server `wings[2]`). The
 *  server decides every press; this only dims. `foe`: a foe this view holds within WING_REACH. */
export function wingTiles(me: FangMe | null | undefined, foe: boolean, tf = 1): Record<WingKey, { dim: boolean; desc: string; cool: number }> {
  const low = (me?.level ?? 0) < WING_LEVEL, w = me?.wings ?? [0, 0, 0];
  const one = (k: WingKey, i: number) => {
    const desc = low ? "Level 7" : WING_TILES[i].desc;
    if (k === "guard") return { dim: low || !w[2], desc, cool: 0 };
    const left = w[i] ?? 0;
    return { dim: low || left > 0 || !foe, desc, cool: low ? 0 : Math.min(1, left / (WING_CD[k] * tf)) };
  };
  return { wing: one("wing", 0), sweep: one("sweep", 1), guard: one("guard", 2) };
}

/** The wings' level line, once: when the own vampire first holds level 7+ in a match with the wings on. */
export function wingInfo(level: number | undefined, wings: boolean, said: boolean): string | null {
  return wings && !said && (level ?? 0) >= WING_LEVEL ? WING_LINE : null;
}

/** The own vampire's row in the status box (step 6a, N13): shade or sun, from the server. */
export function vampireRows(me: FangMe): SelRow[] {
  return me.shade === undefined ? [] : [["Sun", me.shade === null ? "Night: no sun" : me.shade ? "In shade" : "In the sun"]];
}

/** The vampire's plate "am I hidden?" (LS step 39; art brief "shadows" 3): the server's four states, never worked out here. `short`: the words
 *  below SHORT_WORDS px and on a phone held upright. None for a person, a fallen vampire or from an older server (no `hidden`). */
export const SHORT_WORDS = 800;
export function plateOf(me: FangMe | null | undefined, short = false): Selection["plate"] {
  if (!me || me.side === HUMANS || !me.alive || me.hidden === undefined) return undefined;
  if (me.hidden) return { svg: EYE_ICON.shut, word: "Hidden", tone: "moss" };
  if (!me.seen_by) return { svg: EYE_ICON.open, word: short ? "Lit, not seen" : "In the light: not seen yet", tone: "rust" };
  const lit = me.seen_by === "light"; // else a touch or a blow, also in a shadow
  return { svg: EYE_ICON.seen, word: lit ? (short ? "Lit and seen" : "Seen (in the light)") : short ? "Visible" : "Visible: touched or struck", tone: "rust" };
}

/** The shade warning (SH5; every vampire since live 7, the burn's own centre-point test): the status box's text line, whole seconds so it changes once a second. */
export function shadeLine(me: FangMe): string | null {
  if (me.shade_end === undefined || me.shade_end === null) return null;
  const s = Math.max(0, Math.ceil(me.shade_end));
  return `The sun is coming: get to shade (${s} s)`; // a warning only: nothing ever steers a player (owner 2026-12-25)
}

/** Step 9: the status box's line while villagers are selected (the keys of the command row). */
export const SELECTED_TEXT = "F follow, H unfollow, V repair, or G gather, T hunt, E build, Y guard and a click on the target. Esc clears.";

/** The fx kinds that carry a refused act's reason (step 7, FC5). */
export const REFUSAL_KINDS = ["refused", "noorder", "armno", "wingno", "feedno", "sabno"]; // feedno: a day feed refused (first 10 minutes item 1); sabno: a sabotage

export class FangHud {
  private statusKey = "";
  constructor(private readonly hud: Pick<Hud, "resources" | "message" | "select" | "hint"> & { bar?: { narrow: boolean } }) {}
  /** A phone held upright: the status box holds four short lines under its title, and no tile shows its key. */
  private get narrow() { return !!this.hud.bar?.narrow; }

  /** The top bar's one-row form on a phone held upright (fangTopBar.ts): the clock without its words, health without its
   *  most, stock up to three figures; the day goes to the status box's title. */
  upright = false;
  /** A phone held sideways below 800 px with the Village button in its status box: the upright form's few lines, with their keys. */
  tight = false;
  /** The page is under SHORT_WORDS px wide: the vampire's plate has its short words. */
  short = false;
  /** The Village button takes the status box's last 40 px: under a plan's row a picked villager's line is a short one. */
  button = false;
  private day = 0;
  private hintKey: string | null = null;
  /** The Build atlas once loaded: the stock counters' icons (fang.ts loads it at start). */
  atlas: Atlas | null = null;

  /** Top bar: the clock (phase, time left, day), your health, then (humans) the village's food, water, wood, stone. */
  top(t: number, speed: string, me: FangMe | null | undefined, teams: string[], village?: Village | null) {
    const { night, day, short, ...clock } = hudClock(t, speed);
    this.day = day;
    if (this.upright) clock.value = short;
    // the clock: the artist's baked sun / moon disc when the atlas has it, else the bone SVG (DM14, never emoji)
    const frame = this.atlas?.frames[night ? PHASE_FRAME.night : PHASE_FRAME.day];
    const disc = frame && this.atlas ? spriteCss(this.atlas, frame, STOCK_ICON) : null;
    const list: Resource[] = [{ ...clock, ...(disc && this.atlas ? { sprite: { image: this.atlas.image, size: disc.size, pos: disc.pos } } : { svg: night ? FANG_ICON.moon : FANG_ICON.sun }) }];
    if (me && me.side !== HUMANS && me.level !== undefined) { // art 6.4: the blood meter, then the level with XP pips
      list.push({ icon: "", svg: bloodTube(me.alive && me.max ? me.hp / me.max : 0), ...this.health(me), title: `${teams[me.side] ?? ""} · blood` });
      list.push({ key: "level", icon: "", svg: xpPips(me.xp ?? 0, me.xp_need || 1), value: `L${me.level}`,
        title: me.xp_need ? `level ${me.level} · ${me.xp ?? 0}/${me.xp_need} to the next` : `level ${me.level} · the highest` });
    } else if (me) list.push({ icon: "", svg: me.side === HUMANS ? FANG_ICON.shield : FANG_ICON.blood, ...this.health(me), title: `${teams[me.side] ?? ""} · health` });
    if (village && me?.side === HUMANS) list.push(...stockCounters(village, this.atlas).map((r) => (this.upright ? { ...r, value: upright1k(Number(r.value)) } : r)));
    this.hud.resources(list);
  }

  private health(me: FangMe): { key: string; value: string } {
    if (this.upright) return me.alive ? { key: "hp", value: `${me.hp}` } : { key: "hp-fallen", value: "–" }; // a grey dash (hud.css)
    return { key: "hp", value: me.alive ? `${me.hp}/${me.max}` : "fallen" };
  }

  /** The first-match hints and placement notes: the bottom panel's hint slot (never over the view), on change only. */
  hint(text: string | null, look: HintLook | null = null) {
    const key = text === null ? null : `${text}|${look?.tone ?? ""}|${look?.svg ? 1 : 0}|${this.narrow ? "narrow" : ""}`; // the layout too: a phone turned round gets its own words
    if (key === this.hintKey) return;
    this.hintKey = key;
    this.hud.hint(this.narrow ? noKeys(uprightTip(text ?? "")) : text ?? "", look);
  }

  /** The server's answer to you alone: why an act did nothing (step 7, owner b110cd7a "it cant just be no with no
   *  feedback"; cto FC5: fx refused / noorder / armno / wingno, a REFUSALS code `c` and its text). Returned for the
   *  bottom panel's hint slot (fang.ts holds it there 4 s, ahead of the build keys), never the top bar's short message
   *  line, where a long reason was cut off. */
  answer(e: { k: string; why?: string; c?: string }): string | null {
    if (!e.why || !REFUSAL_KINDS.includes(e.k)) return null;
    if (e.c === "forge_front" || e.c === "forge_yard") return e.why; // VS: whole sentences, three lines on a phone
    return e.k === "refused" ? `Can't build there: ${e.why}` : e.why;
  }

  /** fx "dark" (step 6c, dusk start): followers outside the light, and (step 11 item 7, `o`) the villagers you sent
   *  out at night who are, for the hint slot (held like a placement note). */
  dark(e: { k: string; n?: number; o?: number }): string | null {
    return e.k === "dark" ? duskDarkLine(e.n ?? 0, e.o ?? 0) : null;
  }

  /** fx "nightsum" (step 11 item 7, at dawn, to you only): the night's lines for your side, joined: what to repair
   *  first (a narrow column cuts the end off), then the dawn losses line if any, then the rest, for the hint slot's danger tier (never over the play view). */
  nightSummary(e: { k: string; lines?: unknown }, dawn: string | null = null): string | null {
    if (e.k !== "nightsum" || !Array.isArray(e.lines)) return null;
    const lines = e.lines.filter((l): l is string => typeof l === "string" && l.length > 0).slice(0, 4);
    const all = [...lines.filter(isRepairLine), ...(dawn ? [dawn] : []), ...lines.filter((l) => !isRepairLine(l))].map(capital);
    return all.map((l, i) => (i === all.length - 1 ? l : l.endsWith(".") ? `${l} ` : `${l}. `)).join("") || null;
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

  /** A picked villager's skills (one: always five bar rows; several: their titles counted), VS step 20. */
  private crew(c: CrewPanel, work: string | null | undefined, next?: string | null): Pick<Selection, "text" | "bars" | "hint"> {
    if (!c.bars) return { text: work ?? next ?? c.count ?? SELECTED_TEXT, ...(!work && (c.count || next) ? { hint: SELECTED_TEXT } : {}) };
    return { text: work ?? next ?? (c.byHand ? BY_HAND : c.bars.length ? "Esc clears." : NO_SKILL),
      bars: { list: c.bars.map((b) => ({ svg: FANG_ICON[b.icon as keyof typeof FANG_ICON], label: b.label, pct: b.pct })), rows: BAR_ROWS, marks: [TITLE_AT, MASTER_AT] } };
  }

  /** The bottom panel's status box: the world loading, then the hero model wait (the `fang-hero` hook), else you. */
  status(world: "loading" | "ready", hero: "loading" | "ready" | "missing", me: FangMe | null | undefined, teams: string[], village?: Village | null, picking?: string | null, selected?: string | null,
    work?: string | null, crew?: CrewPanel | null, forge?: ForgeNow | null, plan?: [string, string] | null, next?: string | null) { // `work`: what goes on under your hand (a repair by the picked villagers, your own sabotage); `next`: the next step (fangPlan.NextStep)
    let s: Selection | null;
    if (world === "loading") s = { title: "Loading Fang Vale", text: "Trees, river and torches are on their way" };
    else if (hero !== "ready" && me?.side === HUMANS) s = { title: "Your hero is on the way", text: hero === "missing" ? "The hero model isn't in this build yet: you are there, unseen" : "Loading the hero model" };
    else if (picking) s = { title: `Placing: ${picking}`, text: "Click the ground near your hero. R turns it, Esc cancels." };
    else if (selected && me?.side === HUMANS && me.alive) s = { title: `Selected: ${crew?.title ?? selected}`, ...(crew ? this.crew(crew, work, next) : { text: work ?? next ?? SELECTED_TEXT }),
      ...(village && !crew?.bars ? { rows: villageRows(village, me.fol, me.fw) } : {}) }; // step 9: what you selected (52e4abcd)
    else if (me && me.side !== HUMANS) s = { title: me.alive ? `You: ${teams[me.side] ?? ""}` : "Fallen",
      text: (me.alive && (burnLine(me) ?? work ?? dragStatus(me) ?? shadeLine(me))) || "WASD to move. X strike, F feed, H hide, N nest.", ...(me.alive ? { rows: vampireRows(me), plate: plateOf(me, this.short || this.narrow) } : {}) };
    else if (me) s = { title: me.alive ? `You: ${teams[me.side] ?? ""}` : "Fallen", text: (me.alive && next) || "WASD to walk. Stay in the light at night.",
      ...(village ? { rows: [...villageRows(village, me.fol, me.fw), ...(forge && me.side === HUMANS ? [forgeRow(forge)] : [])] } : {}) };
    else s = { title: "Watching" };
    if (plan && me?.side === HUMANS && world === "ready") s = { ...s, lead: plan }; // TP: "Firelight 12 of 34" stays, whatever is picked
    if (this.narrow && this.day && me && world === "ready") s = { ...s, title: s.title.replace(/^(You: .+|Fallen)$/, `$1, day ${this.day}`).replace(/^You: /, "") }; // the top bar has no room for the day
    if (this.tight) s = { ...s, title: s.title.replace(/^You: /, "") }; // the name alone fits
    if (this.narrow || this.tight) s = narrowStatus(s, { me, village, forge, plan: world === "ready" ? plan : null, crew, work, next: next && this.narrow ? noKeys(next) : next });
    if (this.button && s.bars && s.lead && crew && (s.text === BY_HAND || s.text === NO_SKILL)) s = { ...s, text: crew.byHand ? "Keeps the job you gave" : "No skill yet" };
    const key = JSON.stringify(s);
    if (key === this.statusKey) return;
    this.statusKey = key;
    this.hud.select(s);
  }
}

/** A hint without the keys: "Pick a villager, then Build the plan." (the tiles of the narrow layout show none). */
const TILE_FOR_KEY: readonly [string, string][] = [["E by a bear or boar (a wolf from level 2) enchants it", "Enchant works by a bear or boar (a wolf from level 2)"], ["C steers", "Creatures steers"],
  ["press C to", "tap Creatures to"], ["WASD moves it, X strikes", "you move it, Strike hits"], [". C: next", ". Creatures: the next one"], ["Q by the bell rings", "Ring bell, by the bell, rings"], ["(V): F drops", "(V): Feed drops"], ["Dragging: H cover, V drop", "Dragging: Hide covers it"]];
export const noKeys = (t: string) => TILE_FOR_KEY.reduce((s, [k, tile]) => s.replace(k, tile), t).replace(/ \([A-Z](, \d)?\)/g, "").replace(/\([A-Z] (by |near )/g, "($1");

/** The status box on a phone held upright (126 x 76 px of text): a title of one line and at most four whole lines under it, the
 *  first ones first. Text may take two of them; what doesn't fit is left out, the forge first. */
export const NARROW_LINES = 4;
export function narrowStatus(s: Selection, o: { me?: FangMe | null; village?: Village | null; forge?: ForgeNow | null; plan?: [string, string] | null; crew?: CrewPanel | null; work?: string | null; next?: string | null }): Selection {
  const { me, village: v, forge: f, crew } = o, picked = s.title.startsWith("Selected: ");
  const out: Selection = { title: s.title.replace(/^Selected: /, "") };
  if (s.title.startsWith("Placing: ")) return { ...out, text: "Tap the ground near your hero" };
  if (s.title === "Your hero is on the way") return { title: "Hero on the way" }; // the whole title in one line
  if (!me || !me.alive || s.title === "Loading Fang Vale") return out;
  if (me.side !== HUMANS) { // the plate, then a warning, else by day the sun (at night the top bar's moon says it)
    const warn = burnLine(me) ?? (o.work && shortWarning(o.work)) ?? dragStatus(me) ?? shadeLine(me);
    const rows = warn || me.shade === null ? [] : s.rows ?? [];
    return { ...out, ...(s.plate ? { plate: s.plate } : {}), ...(warn ? { text: noKeys(warn) } : {}), ...(rows.length ? { rows } : {}) };
  }
  const rows: SelRow[] = [];
  let text = "";
  if (picked && crew?.bars) {
    text = o.work ?? o.next ?? (crew.byHand ? "Keeps the job you gave" : crew.bars.length ? "" : "No skill yet");
    out.bars = { list: crew.bars.slice(0, NARROW_LINES - (o.plan ? 1 : 0) - (text ? text.length > NARROW_CHARS ? 2 : 1 : 0)).map((b) => ({ svg: FANG_ICON[b.icon as keyof typeof FANG_ICON], label: b.label, pct: b.pct })), rows: 0, marks: [] };
    out.bars.rows = out.bars.list.length;
  } else {
    if (picked) text = o.work ?? o.next ?? crew?.count ?? "";
    if (v) {
      rows.push([v.rep ? "" : "Villagers", `${v.alive}/${v.cap}${v.rep ? `, ${v.rep} to repair` : ""}`]);
      if (v.hungry) rows.push(["Hungry", `${v.hungry}, feed them`]);
      if (!picked && me.fol) rows.push(["Following", `${me.fol}`]);
    }
    if (f && !picked) rows.push(["Forge", f.begun ? `${f.begun} ${f.pct}%` : f.smith ? "at rest" : "nobody"]);
  }
  const left = NARROW_LINES - (o.plan ? 1 : 0) - (text ? text.length > NARROW_CHARS ? 2 : 1 : 0);
  // the next step takes the last two lines, under "Villagers", so no row moves; the hungry need them more
  if (o.next && !picked && !v?.hungry) return { ...out, ...(o.plan ? { lead: o.plan } : {}), rows: rows.slice(0, 1), hint: o.next };
  return { ...out, ...(o.plan ? { lead: o.plan } : {}), ...(text ? { text } : {}), ...(rows.length ? { rows: rows.slice(0, left) } : {}) };
}
/** More letters than this may wrap onto a second line there (11 px). */
const NARROW_CHARS = 19;

/** The server's dawn line for damage nobody is on (fang_repair.mend_dawn_line). */
export const isRepairLine = (l: string) => /^\d+ to repair, /.test(l);

/** A vampire action tile's icon (art 6.4): the artist's baked frame from the Build atlas (bone on forged iron) once
 *  it has loaded and holds the frame, else the bone SVG; never emoji. `box` = the icon's square, CSS px. */
export const ACT_ICON_BOX = 46;
/** TP: the two plan tiles' pictures and the Village tile's (atlas frames ord-plan, ord-propose, ord-village), small enough for a name of two lines under them. */
export const PLAN_FRAME = { plan: "ord-plan", propose: "ord-propose", village: "ord-village" } as const;
export function planIcon(key: keyof typeof PLAN_FRAME, atlas: Atlas | null, box = 28): string {
  return frameSpan(PLAN_FRAME[key], atlas, box) ?? ORDER_ICON[key];
}
export function actIcon(key: keyof typeof ACT_FRAME, atlas: Atlas | null, box = ACT_ICON_BOX): string {
  return frameSpan(ACT_FRAME[key], atlas, box) ?? VAMPIRE_ICON[key];
}
function frameSpan(frame: string, atlas: Atlas | null, box: number): string | null {
  const f = atlas?.frames[frame];
  if (!atlas || !f) return null;
  const c = spriteCss(atlas, f, box);
  return `<span class="act-ic" data-frame="${frame}" style="display:inline-block;width:${c.w}px;height:${c.h}px;` +
    `background-image:url('${atlas.image}');background-size:${c.size};background-position:${c.pos};background-repeat:no-repeat"></span>`;
}
