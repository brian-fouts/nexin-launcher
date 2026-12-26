// Of Fire and Fang step 6b, build mode (docs/arcade/of-fire-and-fang.md step 6b; cto RO1/RO3): the pick and its facing
// (no DOM, tested). A picked piece stays on the cursor after each paid click until Esc or a right-click off your own
// queued sites; R or the mouse wheel turns it in 90 deg steps (f 0-3: door / ladder side south, east, north, west),
// one turn per +-100 of accumulated wheel deltaY so a trackpad doesn't spin it. A right-click on one of your own unbuilt
// sites cancels it (refund on the server) and keeps the pick. A Build tile the stock can't pay does nothing.
import type { ShopItem } from "./shopLogic";
import type { BuildingRow, Kind } from "./fangVillage";

/** The HUD hint slot while a piece is picked (never over the view). */
export const TURN_HINT = "R / wheel: turn, Esc: drop";
/** Accumulated wheel deltaY per turn (RO3). */
export const WHEEL_STEP = 100;
export const FACINGS = 4;

export class BuildMode {
  picked: Kind | null = null;
  f = 0;
  private acc = 0;

  pick(k: Kind) { this.picked = k; this.acc = 0; }
  drop() { this.picked = null; this.acc = 0; }
  /** The wheel listener is live only while something is picked (RO3). */
  get wheelLive() { return this.picked !== null; }
  /** R: one turn (true when it turned). */
  turn(dir = 1): boolean {
    if (!this.picked) return false;
    this.f = (((this.f + dir) % FACINGS) + FACINGS) % FACINGS;
    return true;
  }
  /** A wheel event's deltaY: the turns it made (0 until +-WHEEL_STEP has built up). */
  wheel(dy: number): number {
    if (!this.picked || !Number.isFinite(dy)) return 0;
    this.acc += dy;
    let n = 0;
    while (this.acc >= WHEEL_STEP) { this.acc -= WHEEL_STEP; this.turn(1); n++; }
    while (this.acc <= -WHEEL_STEP) { this.acc += WHEEL_STEP; this.turn(-1); n++; }
    return n;
  }
  /** A right-click: on one of your queued sites (`site`) it cancels that site and keeps the pick; elsewhere it drops
   *  the pick. Returns the site to cancel, or null. */
  rightClick(site: BuildingRow | null): number | null {
    if (site) return site.bid;
    this.drop();
    return null;
  }
  /** The place act for a ground click (the pick and facing stay: sticky placement). */
  place(x: number, y: number): { t: "place"; k: Kind; f: number; x: number; y: number } | null {
    if (!this.picked) return null;
    return { t: "place", k: this.picked, f: this.f, x: +x.toFixed(1), y: +y.toFixed(1) };
  }
}

/** An unbuilt site under the map point (0.5 m slack) that `me` may cancel, or null: their own, and (TP) whatever `may` allows:
 *  a piece of the plan or another's, which may be a bot's; the server judges, and leaves another person's alone. */
export function ownSiteAt(rows: readonly BuildingRow[], x: number, y: number, me: number | undefined, may: (r: BuildingRow) => boolean = () => false): BuildingRow | null {
  if (!me) return null;
  for (const r of rows) {
    if (r.stage >= 3 || r.owner !== me && !may(r)) continue;
    if (x >= r.x0 - 0.5 && x <= r.x1 + 0.5 && y >= r.y0 - 0.5 && y <= r.y1 + 0.5) return r;
  }
  return null;
}

/** What a click on a Build tile does: nothing on a greyed (poor) or full tile (the popover stays open), else a
 *  pick (buildings) or a buy (settler, stone upgrade). */
export function tileAction(k: string, items: readonly ShopItem[], kinds: readonly string[]): "none" | "pick" | "buy" {
  const it = items.find((i) => i.key === k);
  if (!it || it.poor || it.full) return "none";
  return kinds.includes(k) ? "pick" : "buy";
}

/** Step 7 (owner b110cd7a): why a Build tile click did nothing, for the hint slot: the shortfall (the tile's red
 *  parts) or the full village. */
/** `quarry`: the static's [place, walk s] (the server's quarry_place); short of stone, the line says where it is, as
 *  the server's own refusal does (audit 10, verifier item 9). */
export function tileRefusal(k: string, items: readonly ShopItem[], quarry?: readonly [string, number] | null): string | null {
  const it = items.find((i) => i.key === k);
  if (!it) return null;
  if (it.full) return (it as any).fullText ?? "The village is full (villager cap)";
  if (!it.poor) return null;
  const parts = (it.parts ?? []).filter((p) => p.n < 0).map((p) => [String(p.key).replace("fang-", ""), -p.n] as const);
  const short = parts.map(([w, n]) => `${w} (${n} more)`);
  const where = quarry && parts.some(([w]) => w === "stone") ? `: the quarry is ${quarry[0]}, about ${quarry[1]} s away` : "";
  return `Not enough ${short.length ? short.join(" and ") : "in the stock"}${where}`; // as the server's Arm line
}

/** Step 7: a build click that hit no ground (the sky, off the map). */
export const NO_GROUND = "Point at open ground near your hero to build";

/** The hint slot's line: a placement note (4 s) first, then the turn keys while a piece is picked, then the
 *  first-match hint. */
export const buildHint = (note: string | null, picked: Kind | null, first: string | null): string | null =>
  note ?? (picked ? TURN_HINT : first);
