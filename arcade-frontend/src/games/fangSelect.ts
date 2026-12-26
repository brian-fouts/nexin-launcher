// Of Fire and Fang feedback 2026-12-19 step 9: select villagers and command them, Bling-style (owner 722856d7,
// 52e4abcd, 8acc6e9c, 18f97712; cto FC6-FC7). DOM-free so vitest checks it: the selection, the command that waits for
// its target, the one batched act a click sends, and the Ready tiles' cells. fang.ts wires it to input and the HUD.

import type { Atlas } from "./shopLogic";
import { spriteCss } from "./shopLogic";
import { KIND, farUnit, isSoldier, weaponOf, type UnitRow } from "./fangLogic";
import type { UnitCell } from "./hudLogic";

/** The server's limit on ids per act (fang_village.MAX_PICK, FC1): a selection holds at most this many. */
export const MAX_PICK = 20;
/** A press that moves less than this (px) is a click; more is a box. */
export const DRAG_PX = 6;

/** Step 9 (FC7): the command tiles as a fixed 6 x 2 grid of 70 px (Chonk's size; both sides have at most 12 tiles), so the
 *  board slot beside them holds the Ready tiles at every width from 1024 px; the panel's height never changes. */
export const FANG_GRID = { cols: 6, rows: 2, tile: 70, narrow: { below: 700, minLeft: 140, cols: 4, rows: 3 } }; // a phone held upright: 4 x 3, status over message (hud.css)

/** Step 8/9 (planner call 3): a site placed with no worker following waits for one (the hint slot). */
export const SITE_WAITS = "The site waits for a builder: select a worker, E (Build), then click the site";

export type Cmd = "gather" | "hunt" | "build" | "guard" | "teardown" | "forge";

/** The command keys while villagers are selected. Never W/A/S/D (movement), B (Build), R (turn), Q / I / X, Esc.
 *  V (repair), Z (free, VS) and P (build the plan, TP) wait for no click; nor does C (the forge) with a single forge. */
export const CMD_KEYS: Record<string, "follow" | "unfollow" | "repair" | "free" | "plan" | Cmd> = { f: "follow", h: "unfollow", g: "gather", t: "hunt", e: "build", y: "guard", k: "teardown", v: "repair", c: "forge", z: "free", p: "plan" };

/** What a picked command asks you to click (the hint slot while it waits). */
export const CMD_TARGET: Record<Cmd, string> = {
  gather: "Gather: click a tree, rock, the water or berry bushes",
  hunt: "Hunt: click a deer herd",
  build: "Build: click a building site",
  guard: "Guard: click the spot to guard",
  teardown: "Tear down: click one of your buildings, a bot's or a piece of the plan",
  forge: "Work the forge: click a finished forge",
};

const own = (u: { kind: number }) => u.kind === KIND.villager || u.kind === KIND.soldier || isSoldier(u.kind);

/** The selection: your side's workers and soldiers (a vampire never sees one selected, the server checks again). */
export class FangSelection {
  readonly ids = new Set<number>();
  /** The command waiting for its target click, or null. */
  pending: Cmd | null = null;
  /** Bumped on every change (the HUD and the markers rewrite only on a new version). */
  version = 0;

  /** A click: a villager under the cursor is selected (shift adds or drops it); a click on nothing with no shift clears.
   *  Returns true when the click was a selection click (fang.ts then sends nothing else). */
  click(hit: number | null, shift: boolean): boolean {
    if (hit === null) {
      if (shift || !this.ids.size) return false;
      this.clear();
      return true;
    }
    if (shift && this.ids.has(hit)) this.ids.delete(hit);
    else {
      if (!shift) this.ids.clear();
      if (this.ids.size < MAX_PICK) this.ids.add(hit);
    }
    this.pending = null;
    this.version++;
    return true;
  }

  /** A box (canvas px) drawn and released: the villagers whose projected feet are inside, projected once now (FC6:
   *  on release, never per frame). Shift adds to the selection. */
  box(units: readonly UnitRow[], project: (x: number, y: number) => [number, number], x0: number, y0: number, x1: number, y1: number, shift: boolean) {
    const lx = Math.min(x0, x1), hx = Math.max(x0, x1), ly = Math.min(y0, y1), hy = Math.max(y0, y1);
    if (!shift) this.ids.clear();
    for (const u of units) {
      if (!own(u) || this.ids.size >= MAX_PICK) continue;
      const [sx, sy] = project(u.x, u.y);
      if (sx >= lx && sx <= hx && sy >= ly && sy <= hy) this.ids.add(u.uid);
    }
    this.pending = null;
    this.version++;
  }

  /** Only this one (a Ready tile's click). */
  only(id: number) { this.ids.clear(); this.ids.add(id); this.pending = null; this.version++; }

  clear() {
    if (!this.ids.size && !this.pending) return;
    this.ids.clear();
    this.pending = null;
    this.version++;
  }

  /** Drops the selected ones no longer in your view (fallen, gone): per server view, not per frame. Your own followers
   *  (`fl`) stay, also out of earshot, where they have no row (UD1). */
  prune(units: readonly UnitRow[], fl?: readonly (readonly number[])[]) {
    if (!this.ids.size) return;
    const keep = new Set<number>();
    for (const u of units) if (this.ids.has(u.uid) && own(u)) keep.add(u.uid);
    if (keep.size === this.ids.size) return;
    if (fl) for (const f of fl) if (this.ids.has(f[0])) keep.add(f[0]);
    if (keep.size === this.ids.size) return;
    this.ids.clear();
    for (const id of keep) this.ids.add(id);
    if (!this.ids.size) this.pending = null;
    this.version++;
  }

  /** {t:"follow"|"unfollow", v:[ids]}: one act for the whole selection (FC1). */
  act(t: "follow" | "unfollow"): { t: string; v: number[] } | null {
    return this.ids.size ? { t, v: [...this.ids].slice(0, MAX_PICK) } : null;
  }

  /** RP-R5: the standing Repair order for the selection, building `bid` first when one is named. */
  repair(bid: number | null): { t: "cmd"; v: number[]; c: "repair"; tgt?: { id: number } } | null {
    if (!this.ids.size) return null;
    return { t: "cmd", v: [...this.ids].slice(0, MAX_PICK), c: "repair", ...(bid === null ? {} : { tgt: { id: bid } }) };
  }

  /** VS step 20: {t:"cmd", c:"free", v:[ids]}: the picked ones are nobody's again. */
  free(): { t: "cmd"; v: number[]; c: "free" } | null {
    return this.ids.size ? { t: "cmd", v: [...this.ids].slice(0, MAX_PICK), c: "free" } : null;
  }

  /** TP step 28: {t:"cmd", c:"plan", v:[ids]}: "Build the plan", no target: the plan names the next piece. */
  plan(): { t: "cmd"; v: number[]; c: "plan" } | null {
    return this.ids.size ? { t: "cmd", v: [...this.ids].slice(0, MAX_PICK), c: "plan" } : null;
  }

  /** VS step 20: the picked villagers' order to work forge `bid` (the server takes the nearest one); ends a waiting command. */
  forge(bid: number): { t: "cmd"; v: number[]; c: "forge"; tgt: { id: number } } | null {
    if (!this.ids.size) return null;
    if (this.pending) { this.pending = null; this.version++; }
    return { t: "cmd", v: [...this.ids].slice(0, MAX_PICK), c: "forge", tgt: { id: bid } };
  }

  /** The waiting command's act for a click at map point p (FC1): build names the site there, the rest a point (the
   *  server names the node, grove or herd there); teardown names the building there (step 12). null: nothing to send
   *  (no site / building under the click). */
  target(p: [number, number], siteAt: (x: number, y: number) => number | null,
    buildingAt: (x: number, y: number) => number | null = () => null, forgeAt: (x: number, y: number) => number | null = () => null): { t: "cmd"; v: number[]; c: Cmd; tgt: Record<string, number> } | null {
    const c = this.pending;
    if (!c || !this.ids.size) return null;
    let tgt: Record<string, number>;
    if (c === "build" || c === "teardown" || c === "forge") {
      const bid = (c === "build" ? siteAt : c === "forge" ? forgeAt : buildingAt)(p[0], p[1]);
      if (bid === null) return null;
      tgt = { id: bid };
    } else tgt = { x: Math.round(p[0] * 10) / 10, y: Math.round(p[1] * 10) / 10 };
    this.pending = null;
    this.version++;
    return { t: "cmd", v: [...this.ids].slice(0, MAX_PICK), c, tgt };
  }

  /** [workers, soldiers] among them: from the rows in view, and your followers without a row by their kind code (UD1). */
  private counts(units: readonly UnitRow[], fl?: readonly (readonly number[])[]): [number, number] {
    let w = 0, s = 0;
    const count = (u: { kind: number }) => { if (u.kind === KIND.villager) w++; else if (own(u)) s++; };
    for (const u of units) if (this.ids.has(u.uid)) count(u);
    if (fl && w + s < this.ids.size) for (const f of fl) if (this.ids.has(f[0]) && !units.some((u) => u.uid === f[0])) count(farUnit(f[0], f[2]));
    return [w, s];
  }

  /** How many of them a worker's job is for (soldiers only guard and follow): the number the page's own line says. */
  workers(units: readonly UnitRow[], fl?: readonly (readonly number[])[]): number {
    return this.ids.size - this.counts(units, fl)[1];
  }

  /** "3 selected: 2 workers, 1 soldier" (the bottom panel's status row), living or fallen unseen alike. */
  line(units: readonly UnitRow[], fl?: readonly (readonly number[])[]): string | null {
    if (!this.ids.size) return null;
    const [w, s] = this.counts(units, fl);
    const part = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;
    return [w ? part(w, "worker") : "", s ? part(s, "soldier") : ""].filter(Boolean).join(", ") || `${this.ids.size}`;
  }
}

/** The atlas frame of a follower's portrait: the artist's `portrait-*` frame once baked, else the closest frame the
 *  Build atlas has today (a worker: the settler; a soldier: his weapon's Arm tile). Never a dev graphic. */
export function portraitFrame(u: { uid: number; kind: number; w?: string } | undefined, atlas: Atlas | null): string | null {
  if (!atlas || !u) return null;
  const w = u.w ?? weaponOf(u.kind);
  const soldier = u.kind === KIND.soldier || w !== null && w !== undefined;
  const want = soldier ? `portrait-soldier-${w ?? "bow"}` : `portrait-worker${u.uid % 2 === 1 ? "-girl" : ""}`;
  if (atlas.frames[want]) return want;
  const fall = soldier ? `arm-${w ?? "bow"}` : "settler";
  return atlas.frames[fall] ? fall : null;
}

export const TILE_ICON = 52; // art 14: the portrait fills the 52 px Ready tile

/** The Ready tiles (owner 18f97712: "the villager pops into an icon at the bottom of the ui and says 'ready'"): one
 *  cell per own follower in joining order (me.fl: [uid, on a building errand, kind code]), its portrait, health and Ready /
 *  Building; a selected one is brass-edged. One without a row (UD1: out of earshot) keeps its tile: its kind from the code,
 *  its health as last seen (`hp`: uid -> hp, kept up to date here), full if never. */
export function readyCells(fl: readonly (readonly number[])[] | undefined, units: readonly UnitRow[], sel: ReadonlySet<number>, atlas: Atlas | null, hp = new Map<number, number>()): UnitCell[] {
  if (!fl?.length) { hp.clear(); return []; }
  const at = new Map<number, UnitRow>();
  for (const u of units) at.set(u.uid, u);
  for (const id of hp.keys()) if (!fl.some((f) => f[0] === id)) hp.delete(id);
  return fl.map(([id, busy, code]) => {
    const u = at.get(id);
    if (u) hp.set(id, u.hp);
    const f = portraitFrame(u ?? farUnit(id, code), atlas);
    const c = f && atlas ? spriteCss(atlas, atlas.frames[f], TILE_ICON) : null;
    return {
      id, icon: f ?? "", hp: Math.max(0, Math.min(1, (hp.get(id) ?? 100) / 100)), gold: sel.has(id),
      label: busy ? "Building" : "Ready",
      ...(c && atlas ? { sprite: { image: atlas.image, size: c.size, pos: c.pos } } : {}),
    };
  });
}

/** The unfinished building site (anyone's on your side: every site is the village's) under a map point, 0.5 m slack. */
/** Step 12: the building (built or not) under a map point, 0.5 m slack; the server judges whose it is (FT1). */
export function buildingAt(rows: readonly { bid: number; x0: number; y0: number; x1: number; y1: number }[], x: number, y: number): number | null {
  for (const r of rows) if (x >= r.x0 - 0.5 && x <= r.x1 + 0.5 && y >= r.y0 - 0.5 && y <= r.y1 + 0.5) return r.bid;
  return null;
}

export function siteAt(rows: readonly { bid: number; stage: number; x0: number; y0: number; x1: number; y1: number }[], x: number, y: number): number | null {
  for (const r of rows) if (r.stage < 3 && x >= r.x0 - 0.5 && x <= r.x1 + 0.5 && y >= r.y0 - 0.5 && y <= r.y1 + 0.5) return r.bid;
  return null;
}

// ------------------------------------------------------------------------- audit 2026-12-20 #4: an order confirmed
type GatherMap = { resources?: { kind: string; x: number; y: number; r?: number }[]; trees?: number[][]; water?: { pts?: number[][] }[] };

/** What a gather click names, by the map (the server's node_at, near enough for a word): a resource node within its
 *  radius + 2 m, a drawn tree within 3 m (its grove), the river within 4 m; else null. */
export function gatherWord(map: GatherMap, x: number, y: number): string | null {
  let best: { d: number; k: string } | null = null;
  for (const r of map.resources ?? []) {
    const d = Math.hypot(r.x - x, r.y - y);
    if (d <= (r.r ?? 3) + 2 && (!best || d < best.d)) best = { d, k: r.kind };
  }
  if (best) return best.k;
  for (const t of map.trees ?? []) if (Math.hypot(t[0] - x, t[1] - y) <= 3) return "wood";
  for (const w of map.water ?? []) for (const p of w.pts ?? []) if (Math.hypot(p[0] - x, p[1] - y) <= 4) return "water";
  return null;
}

/** The one line a given order gets (the hint slot's answer tier, briefly): "Gathering wood: 2 workers". A refusal
 *  from the server (fx noorder) replaces it a tick later. `what`: gatherWord's answer for a gather. */
export function orderLine(c: "follow" | "unfollow" | "repair" | "plan" | Cmd, n: number, what: string | null = null): string {
  const who = `${n} ${n === 1 ? "villager" : "villagers"}`;
  switch (c) {
    case "follow": return `Following you: ${who}`;
    case "unfollow": return `Stopped following: ${who}`;
    case "gather": return what ? `Gathering ${what}: ${who}` : `Gathering: ${who}`;
    case "hunt": return `Hunting the herd: ${who}`;
    case "build": return `Building the site: ${who}`;
    case "guard": return `Guarding that spot: ${who}`;
    case "repair": return `Repairing what is damaged: ${who}`;
    case "forge": return "Working the forge: 1 villager"; // one smith a forge
    case "plan": return `Building the town plan: ${who}`;
    case "teardown": return `Tearing it down: ${who}`;
  }
}
