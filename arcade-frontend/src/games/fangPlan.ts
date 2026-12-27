// Of Fire and Fang, town plans on the humans' screen (docs/arcade "Numbers (TP)", docs/tech "TP wire"; no DOM, no three.js,
// tested): what the static's `plan` and `offer` and the view's `pv` mean. Everything here is a pure function of what the
// server sent this person, so "12 of 34", the ghosts and the tips follow what the humans remember, never the truth. An
// older server, a vampire or a watcher has none of these fields: null, nothing shown.
import type { GhostKind, GhostPiece } from "../art/fangGhosts";
import { KINDS, type BuildingRow, type Kind } from "./fangVillage";
import { toScene } from "./fangLogic";

/** The wire's plan numbers (the server's PLAN_IDS, same order). `line`: what it is good at and what it asks for; `brief` the
 *  same on a phone; `gone`: why it is greyed when its resource is out of reach (offer code 1). */
export const PLANS = [
  { id: "stone-ring", name: "Stone Ring", line: "Hardest to break. Slow, needs stone.", brief: "Hardest, needs stone", gone: "No stone in reach" },
  { id: "firelight", name: "Firelight", line: "Little dark. Burns wood every night.", brief: "Little dark, burns wood", gone: "No trees in reach" },
  { id: "watchposts", name: "Watchposts", line: "Sees far. Needs bowmen, walls last.", brief: "Sees far, needs bows", gone: "The herds are hunted out" },
] as const;
export const planName = (p: number) => PLANS[p]?.name ?? "";
export const PLAN_KEY = "p";
export const SHORT_WOOD = "Not enough wood";
/** Offer code -> why it can't be picked; null: it can. */
export const offerWhy = (p: number, code: number): string | null => (code === 1 ? PLANS[p]?.gone ?? "" : code === 2 ? SHORT_WOOD : null);

// ------------------------------------------------------------------------------------------------ the vote
export interface VoteRow { p: number; votes: number | null; why: string | null; mine: boolean; stands: boolean }
export interface Vote { no: number; end: number; by: number; want: number; rows: VoteRow[] }
/** The view's `pv`: [round, end on the clock x 10, the plan that stands if nobody votes, proposer uid or 0, plan proposed or
 *  -1, my pick or -1, [plan, votes, 0 / why it can't be picked], ...]. Anything else: null. */
export function voteOf(pv: unknown): Vote | null {
  if (!Array.isArray(pv) || pv.length < 7) return null;
  const [no, end, stands, by, want, mine, ...rest] = pv;
  const rows = rest.filter((r: any) => Array.isArray(r) && PLANS[r[0]]).map((r: any): VoteRow =>
    ({ p: r[0], votes: r[1], why: offerWhy(r[0], r[2]), mine: r[0] === mine, stands: r[0] === stands }));
  if (rows.some((r) => r.votes)) for (const r of rows) r.stands = false; // it says what stands if nobody votes: over with the first vote
  return rows.length ? { no, end: end / 10, by, want, rows } : null;
}
/** The open vote as this page knows it: kept from the last `pv` (sent on a change and every 2 s), over at its end time or on the
 *  event `plan`; a round that is over never opens again. */
export class VoteState {
  private vote: Vote | null = null;
  private over = -Infinity;
  take(pv: unknown) { const v = voteOf(pv); if (v && v.no > this.over) this.vote = v; }
  /** The event `plan`. */
  close() { if (this.vote) { this.over = this.vote.no; this.vote = null; } }
  /** The vote at match clock `t` (s), or null. */
  at(t: number): Vote | null { return this.vote && t < this.vote.end ? this.vote : null; }
}
/** "0:27": whole real seconds to the end; the clock runs in real seconds at every speed. */
export const countdown = (s: number) => { const n = Math.max(0, Math.ceil(s - 1e-6)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`; };
/** The rows of "Change plan" (the static's `offer`): no vote yet, so no counts; the plan in force can't be asked for again. */
export function offerRows(offer: unknown, now: number): VoteRow[] {
  if (!Array.isArray(offer)) return [];
  return offer.filter((o) => Array.isArray(o) && PLANS[o[0]]).map(([p, code]) => ({ p, votes: null, why: p === now ? IN_FORCE : offerWhy(p, code), mine: false, stands: p === now }));
}
export const IN_FORCE = "The plan now";

// ------------------------------------------------------------------------------------------------ the plan and what stands
interface Piece { kind: Kind; x: number; y: number; f: number }
export interface Plan { p: number; ver: number; pieces: Piece[] }
/** The static's `plan`: [plan, version, [[kind number, x, y, f], ...]] in build order, without what was taken out. */
export function planOf(st: any): Plan | null {
  const a = st?.plan;
  if (!Array.isArray(a) || !PLANS[a[0]] || !Array.isArray(a[2])) return null;
  return { p: a[0], ver: a[1], pieces: a[2].filter((r: any) => KINDS[r[0]]).map(([k, x, y, f]: number[]) => ({ kind: KINDS[k], x, y, f })) };
}
const inLine = (k: Kind) => k === "wall" || k === "gate";
/** What makes two pieces the same (the server's ident): the cells it covers and its kind, a gate for a wall and the other way
 *  round; a wall lies along one axis, everything else is square. */
const ident = (k: Kind, x: number, y: number, alongX: boolean) => `${inLine(k) ? (alongX ? "x" : "y") : k}:${Math.round(x * 10)},${Math.round(y * 10)}`;
const pieceId = (p: Piece) => ident(p.kind, p.x, p.y, p.f % 2 === 0);
export const rowId = (r: BuildingRow) => ident(r.kind, (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, r.x1 - r.x0 >= r.y1 - r.y0);
/** Half a kind's footprint, along and across (m). */
const HALF: Record<Kind, [number, number]> = { wall: [2, 1], gate: [2, 1], tower: [2, 2], torch: [1, 1], brazier: [1, 1], bell: [1, 1], storehouse: [3, 2], forge: [2, 2] };
const covers = (r: BuildingRow, p: Piece) => {
  const [a, b] = HALF[p.kind], [w, d] = p.f % 2 === 0 ? [a, b] : [b, a];
  return r.x0 < p.x + w - 0.01 && r.x1 > p.x - w + 0.01 && r.y0 < p.y + d - 0.01 && r.y1 > p.y - d + 0.01;
};
/** Two pieces of the line beside each other: end to end or at a corner (their footprints touch). */
const beside = (a: Piece, b: Piece) => {
  const w = (p: Piece) => (p.f % 2 === 0 ? HALF[p.kind] : [HALF[p.kind][1], HALF[p.kind][0]]), [aw, ad] = w(a), [bw, bd] = w(b);
  return a !== b && Math.abs(a.x - b.x) < aw + bw + 0.01 && Math.abs(a.y - b.y) < ad + bd + 0.01;
};
/** What the builders put up next (the server's rule, fang_build._plan_calc): the first missing piece in build order whose spot
 *  is free; once a piece of the line stands, its turn means the line's open ends, all of them. */
function nextOf(plan: Plan, up: readonly boolean[], rows: readonly BuildingRow[]): Set<Piece> {
  const free = (p: Piece) => !rows.some((b) => covers(b, p)), line = plan.pieces.filter((p, i) => up[i] && inLine(p.kind));
  let stood = line.length;
  const ends = plan.pieces.filter((p, i) => !up[i] && inLine(p.kind) && line.some((q) => beside(p, q)) && free(p));
  for (const [i, p] of plan.pieces.entries()) {
    if (inLine(p.kind) && line.length) {
      if (stood-- > 0) continue;
      if (ends.length) return new Set(ends);
    }
    if (!up[i] && free(p)) return new Set([p]);
  }
  return new Set();
}
/** The plan against the building rows of the same static: k of n standing (stage 3), the wall line's own k of n, the plan's kinds
 *  (k, n each), and the ghosts for PlanGhosts in scene metres. A piece with a site on it has no ghost, but doesn't count yet. */
export interface PlanState { p: number; k: number; n: number; line: [number, number]; kinds: Partial<Record<Kind, [number, number]>>; ghosts: GhostPiece[]; ids: Set<string> }
export function planState(plan: Plan | null, rows: readonly BuildingRow[]): PlanState | null {
  if (!plan) return null;
  const at = new Map<string, BuildingRow>();
  for (const r of rows) at.set(rowId(r), r);
  const s: PlanState = { p: plan.p, k: 0, n: plan.pieces.length, line: [0, 0], kinds: {}, ghosts: [], ids: new Set() };
  const next = nextOf(plan, plan.pieces.map((p) => at.has(pieceId(p))), rows);
  for (const p of plan.pieces) {
    const id = pieceId(p), r = at.get(id), up = !!r && r.stage >= 3, c = (s.kinds[p.kind] ??= [0, 0]);
    s.ids.add(id);
    c[1]++;
    if (inLine(p.kind)) { s.line[1]++; if (up) s.line[0]++; }
    if (up) { s.k++; c[0]++; }
    const [x, z] = toScene(p.x, p.y), g: GhostPiece = { kind: (p.kind === "tower" ? "watchtower" : p.kind) as GhostKind, x, z, f: p.f };
    if (plan.p === 0 && inLine(p.kind)) g.stone = true; // the Stone Ring's line is marked as stone from the start
    if (r) g.stands = true;
    else if (next.has(p)) g.next = true;
    s.ghosts.push(g);
  }
  return s;
}
/** The status box's row: ["Firelight", "12 of 34"]. */
export const planRow = (s: PlanState | null): [string, string] | null => (s ? [planName(s.p), `${s.k} of ${s.n}`] : null);

/** Says "Firelight stands." when the last missing piece goes up while you look on: not to one who joins later, once a plan. */
export class StandsLine {
  private was = "";
  private missing = false;
  step(s: PlanState | null, ver: number): string | null {
    if (!s) return null;
    const key = `${s.p}:${ver}`, done = s.n > 0 && s.k === s.n;
    if (key !== this.was) { this.was = key; this.missing = false; }
    if (!done) { this.missing = true; return null; }
    if (!this.missing) return null;
    this.missing = false;
    return `${planName(s.p)} stands.`;
  }
}

// ------------------------------------------------------------------------------------------------ the lines
export const PICK_FIRST = "Pick a villager, then Build the plan (P).", NOW_BUILD = "Now Build the plan (P).";
/** Item 11b: the next step stands in the status box by day until the first builder of the match has the order, whoever gave
 *  it, and never comes back. While bots beside them build the plan (`bb` with `pb`) nobody is told to: the box has its usual
 *  line; the step is back when they stop. `heard`: the server has said who builds, or the vote has just ended (one who joins later knows neither). */
export class NextStep {
  private heard = false;
  private done = false;
  private bots = false;
  /** The vote ended before this page. */
  chosen() { this.heard = true; }
  /** `pb`, the villagers who have the order. */
  take(pb: readonly number[], bots = false) { this.heard = true; this.bots = bots; if (pb.length) this.done = true; }
  /** `picked`: "worker" (one at least), "other" (soldiers only) or null. */
  line(s: PlanState | null, day: boolean, picked: "worker" | "other" | null): string | null {
    if (!s || s.k === s.n || !this.heard || this.done || this.bots || !day || picked === "other") return null;
    return picked ? NOW_BUILD : PICK_FIRST;
  }
}
/** The event `plan` {p, h}: h 0 voted, 1 the default, 2 the plan stays, 3 switched at once. */
export function planLine(e: { p?: number; h?: number }, builders: boolean): string | null {
  if (e.p === undefined || !PLANS[e.p]) return null;
  if (e.h === 2) return `The plan stays: ${planName(e.p)}.`;
  return `Plan: ${planName(e.p)}. ${builders ? "Your builders go on with it." : PICK_FIRST}`;
}
/** fx "empty": a death left nobody at the forge or on the plan. To the player who gave that order (the team when that one is away). */
export const emptyLine = (e: { w?: string }): string | null =>
  e.w === "forge" ? "The forge stands idle. Any villager can work it." : e.w === "plan" ? "Nobody builds the plan now. Any villager can (P)." : null;
/** The day-1 tip of the plan in force (Numbers (TP) item 10): the plan's own first pieces, then the line. (A builder first: NextStep.) */
export function planTip(s: PlanState | null, dusk60 = false): string | null {
  if (!s || s.k === s.n) return null;
  const [bk, bn] = s.kinds.brazier ?? [0, 0], [tk, tn] = s.kinds.tower ?? [0, 0];
  if (s.p === 1 && bk < bn) return `Light the corners: ${bk} of ${bn} braziers`;
  if (s.p === 2 && tk < tn) return `Raise the posts: ${tk} of ${tn}. Each needs a bowman`;
  return s.line[0] < s.line[1] && !dusk60 ? `Close the ring: ${s.line[0]} of ${s.line[1]} walls. Gaps let beasts in` : null;
}
/** Within the server's 8 m of the middle of a storehouse this side knows of (fang_town.PROPOSE_R). */
export const PROPOSE_R = 8;
export const byStorehouse = (rows: readonly BuildingRow[], h: { x: number; y: number } | null, r = PROPOSE_R) =>
  !!h && rows.some((b) => b.kind === "storehouse" && b.stage >= 3 && Math.hypot((b.x0 + b.x1) / 2 - h.x, (b.y0 + b.y1) / 2 - h.y) <= r);
export const PLAN_WHO = "Pick a villager to build the plan, or stand by a storehouse to change it";

/** The two tiles that stand in for Strike (villagers picked) and Burn nest (nobody picked, by a storehouse, by day); X and I
 *  go on working. */
export const PLAN_TILE = { key: "plan", hot: "P", label: "Build the plan", desc: "the picked workers put up the town plan's next piece, and the next, and keep it repaired, until told otherwise; the number: how many have this job" } as const;
export const CHANGE_TILE = { key: "propose", hot: "P", label: "Change plan", desc: "propose another town plan: by day, at a storehouse; the others get 30 seconds to vote" } as const;

// ------------------------------------------------------------------------------------------------ before the click (item 13 b)
export const LEAVES_GAP = "The wall goes here: this leaves a gap.", GOES_ROUND = "The wall will go round this.";
interface Rect { x0: number; y0: number; x1: number; y1: number }
/** Would `kind` on this footprint take the place of a piece of the plan's line that isn't there yet? A wall or gate in the
 *  piece's own place is that piece. */
export function inLinesWay(plan: Plan | null, rows: readonly BuildingRow[], kind: Kind, r: Rect): boolean {
  if (!plan) return false;
  const own = inLine(kind) ? ident(kind, (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, r.x1 - r.x0 >= r.y1 - r.y0) : "";
  const hit = plan.pieces.filter((p) => inLine(p.kind) && covers(r as BuildingRow, p)).map(pieceId);
  return hit.length > 0 && !hit.includes(own) && hit.some((id) => !rows.some((b) => rowId(b) === id));
}
/** What the wall does round the building in hand: only the server knows whether the bots find a way round, so the page asks
 *  ({t: "plan", a: "ask"}) once a spot, and again after a while; the answer is the fx `wallask` {kd, f, x, y, r}. */
export class WallAsk {
  static readonly WAIT = 350; // ms between two asks (the server takes one every 0.3 s)
  static readonly AGAIN = 2000; // ms: the town around it may have changed
  private asked = "";
  private at = -Infinity;
  private known = new Map<string, number>();
  private key = (kind: string, f: number, x: number, y: number) => `${kind}:${f}:${Math.round(x)}:${Math.round(y)}`;
  /** The line for the hint slot, or null; `send` puts the question. */
  line(kind: Kind, r: Rect, f: number, now: number, send: (m: Record<string, unknown>) => void): string | null {
    const k = this.key(kind, f, r.x0, r.y0);
    if (now - this.at >= (k === this.asked ? WallAsk.AGAIN : WallAsk.WAIT)) {
      this.asked = k; this.at = now;
      send({ t: "plan", a: "ask", k: kind, f, x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 });
    }
    const a = this.known.get(k);
    return a === 1 ? LEAVES_GAP : a === 2 ? GOES_ROUND : null;
  }
  take(e: { kd?: string; f?: number; x?: number; y?: number; r?: number }) {
    if (typeof e.kd !== "string" || typeof e.r !== "number") return;
    if (this.known.size > 200) this.known.clear();
    this.known.set(this.key(e.kd, e.f ?? 0, e.x ?? 0, e.y ?? 0), e.r);
  }
  /** Another plan, or nothing in hand: what was said no longer holds. */
  clear() { if (this.asked) { this.asked = ""; this.known.clear(); } }
}
