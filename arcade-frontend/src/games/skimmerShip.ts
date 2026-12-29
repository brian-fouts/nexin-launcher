// Skimmer Skirmish's ship drawing seam (v2 step 7). The game calls drawShip() for every ship; the artist's original ship
// art (docs/art/skimmer-skirmish.md: green = eyeball, red = geometric template reused by blue / yellow) plugs in with
// setShipArt() and replaces the interim look here. Owner 2026-12-13: a circle of 4 symmetrical quadrants in the team
// colour, no turret, and NO aim cue: the seam takes no aim argument, so nothing on any ship can show where it aims
// (the mouse crosshair is the only aim cue, on your own screen).
import { DYES as SHIP_COLORS, FRINGE as SHIP_LIGHT, PHYS } from "./skimmerLogic";

/** What a ship drawing may know. Deliberately no aim. */
export interface ShipState {
  x: number; y: number; team: number;
  /** the hull as a 0-4 level (CTO fix 3: the server sends others' hulls only as hp * 4 // HP; yours is cut the same
   *  way so every ship looks alike): 0 critical (< 25%), 1 damaged (< 50%), 4 full */
  level: number;
  shield: boolean; // the spawn shield
  pen: boolean; // waiting in the holding pen
  carrying: boolean; // holds a flag
  /** which flag (step 9: the team index, any of 0-3; -1 or unset: the enemy's with two teams, or the neutral one) */
  carry?: number;
  moving: boolean; // thrusting (its velocity is not zero)
  mine: boolean; // your own ship
  now: number; // ms, for idle animation
  // art round 1 (a): what makes the thruster, hit flash and muzzle flash show. Still no aim: a muzzle flash takes the
  // direction of a shot already fired (the laser on screen shows the same), and only for its first 0.1 s
  vx?: number; vy?: number; // its velocity (thruster opposite it; none when 0)
  hitAge?: number; hitDir?: number; hitTeam?: number; // s since the last hit, the side it came from, the shooter
  fireAge?: number; fireDir?: number; // s since its last shot left the rim, and that shot's direction
  // power-ups (the server's `ar` and `ds` flags): armor plates on, weapons disabled, s since the armor ended
  armor?: boolean; disabled?: boolean; armorOff?: number;
}
export type ShipArt = (g: CanvasRenderingContext2D, s: ShipState) => void;

/** The interim ship's 4 quadrant plates (unit circle, centred on the ship): quadrant k is quadrant 0 turned k x 90°,
 *  and quadrant 0 is mirror-symmetric about its own diagonal, so the ship has 4-fold rotational and mirror symmetry. */
export function quadrantPlate(k: number, r = 1, gap = 0.12): number[] {
  const pts: number[] = [];
  const a0 = (k * Math.PI) / 2 + gap, a1 = ((k + 1) * Math.PI) / 2 - gap, steps = 8;
  const inner = 0.42 * r;
  for (let i = 0; i <= steps; i++) { const a = a0 + ((a1 - a0) * i) / steps; pts.push(Math.cos(a) * r, Math.sin(a) * r); }
  for (let i = steps; i >= 0; i--) { const a = a0 + ((a1 - a0) * i) / steps; pts.push(Math.cos(a) * inner, Math.sin(a) * inner); }
  return pts;
}
const PLATES = [0, 1, 2, 3].map((k) => quadrantPlate(k));

/** The interim look: a dark core, 4 team-colour plates with a lit edge, a ring for your own ship, the shield. */
export const interimShip: ShipArt = (g, s) => {
  const R = PHYS.radius, c = SHIP_COLORS[s.team] ?? "#999", l = SHIP_LIGHT[s.team] ?? "#ccc";
  g.globalAlpha = s.pen ? 0.6 : 1;
  g.fillStyle = "rgba(0,0,0,.35)"; // the shadow, a fixed offset down-right
  g.beginPath(); g.arc(s.x + 3, s.y + 4, R, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#1b1e26";
  g.beginPath(); g.arc(s.x, s.y, R, 0, Math.PI * 2); g.fill();
  for (const p of PLATES) {
    g.beginPath();
    g.moveTo(s.x + p[0] * R, s.y + p[1] * R);
    for (let i = 2; i < p.length; i += 2) g.lineTo(s.x + p[i] * R, s.y + p[i + 1] * R);
    g.closePath();
    g.fillStyle = c; g.fill();
    g.strokeStyle = l; g.lineWidth = 1; g.stroke();
  }
  g.fillStyle = s.level === 0 && Math.floor(s.now / 250) % 2 ? "#ff6040" : l; // the core light
  g.beginPath(); g.arc(s.x, s.y, R * 0.22, 0, Math.PI * 2); g.fill();
  if (s.shield) {
    g.globalAlpha = 0.55 + 0.25 * Math.sin(s.now / 90);
    g.strokeStyle = "#cfefff"; g.lineWidth = 2;
    g.beginPath(); g.arc(s.x, s.y, R + 6, 0, Math.PI * 2); g.stroke();
  }
  g.globalAlpha = 1;
  if (s.mine) { g.strokeStyle = "rgba(255,255,255,.6)"; g.lineWidth = 1; g.beginPath(); g.arc(s.x, s.y, R + 9, 0, Math.PI * 2); g.stroke(); }
};

let art: ShipArt = interimShip;
/** The artist's ship art takes over every ship drawing (pass null to go back to the interim look). */
export function setShipArt(a: ShipArt | null) { art = a ?? interimShip; }
export function drawShip(g: CanvasRenderingContext2D, s: ShipState) { art(g, s); }

/** Where a laser leaves the hull: the rim point on the line from the ship's centre toward (tx, ty). */
export function muzzle(x: number, y: number, tx: number, ty: number, out = { x: 0, y: 0 }): { x: number; y: number } {
  const d = Math.hypot(tx - x, ty - y) || 1, r = PHYS.radius + 2;
  out.x = x + ((tx - x) / d) * r; out.y = y + ((ty - y) / d) * r;
  return out;
}

// ------------------------------------------------------------------------------- the crosshair (owner rule 13)
/** Owner 2026-12-13: "the queue is the mouse cursor, which should ideally be crosshairs that change color when hovering
 *  over an enemy". The only aim cue in the game, on your own screen only: a CSS cursor over the canvas. */
export const CROSSHAIR_COLORS = { idle: "#e8f4ff", enemy: "#ff3b3b" } as const;
const crossSvg = (c: string) =>
  `<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'>` +
  `<g fill='none' stroke='#000' stroke-opacity='.55' stroke-width='3.5'><circle cx='16' cy='16' r='7'/>` +
  `<path d='M16 2v8M16 22v8M2 16h8M22 16h8'/></g>` +
  `<g fill='none' stroke='${c}' stroke-width='1.6'><circle cx='16' cy='16' r='7'/><path d='M16 2v8M16 22v8M2 16h8M22 16h8'/></g>` +
  `<circle cx='16' cy='16' r='1.3' fill='${c}'/></svg>`;
/** The CSS cursor value: the crosshair, hot spot at its centre, in the idle or the over-an-enemy colour. */
export function crosshairCursor(overEnemy: boolean): string {
  const svg = crossSvg(overEnemy ? CROSSHAIR_COLORS.enemy : CROSSHAIR_COLORS.idle);
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 16 16, crosshair`;
}
/** Is the world point (wx, wy) over an enemy ship, by the ships' drawn (interpolated) positions? */
export function overEnemy(ships: readonly { x: number; y: number; tm: number }[], myTeam: number | undefined, wx: number, wy: number): boolean {
  if (myTeam == null) return false;
  const r2 = (PHYS.radius + 2) ** 2;
  for (const s of ships) if (s.tm !== myTeam && (s.x - wx) ** 2 + (s.y - wy) ** 2 <= r2) return true;
  return false;
}
