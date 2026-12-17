// The Gunner motion preview's script (flintlockMotionPreview.ts), DOM-free and tested: plan docs/arcade/flintlock-flags.md
// "Player feedback 88f19bce, d09785f7, 89006b01" steps 3-4 (art AD6). One Gunner walks a straight line across a wide flat
// yard with the aim held fixed and only the way it moves changing (the turn: the path held, the aim sweeping), so each move (forward, strafe, backpedal, diagonal; firing or not; the
// volley gun cranking; die -> body -> respawn) can be filmed at the game camera exactly as the game draws it.

export type Move = { id: string; label: string; rel: number; crank?: boolean; turn?: boolean; die?: boolean };
const D = Math.PI / 180;
/** The buttons, in order (rel: move minus aim, + = the Gunner's right). */
export const MOVES: Move[] = [
  { id: "forward", label: "Run (forward)", rel: 0 },
  { id: "strafe-right", label: "Strafe right", rel: 90 * D },
  { id: "strafe-left", label: "Strafe left", rel: -90 * D },
  { id: "back", label: "Backpedal", rel: 180 * D },
  { id: "diagonal", label: "Diagonal (45 deg)", rel: 45 * D },
  { id: "back-diagonal", label: "Back diagonal (135 deg)", rel: 135 * D },
  { id: "turn", label: "Turning (all angles)", rel: 0, turn: true },
  { id: "crank", label: "Volley crank walking", rel: 0, crank: true },
  { id: "crank-strafe", label: "Volley crank strafing", rel: 90 * D, crank: true },
  { id: "crank-strafe-left", label: "Volley crank strafing left", rel: -90 * D, crank: true }, // walk_left (89006b01 round 3)
  { id: "die", label: "Die -> body -> respawn", rel: 0, die: true },
];
export const MOVE_S = 8; // seconds per move when cycling (the turn sweeps 360 degrees over this)
export const RUN = 250, CRANK = 125; // u/s, the server's speeds
export const FIRE_EVERY = { gun: 0.6, crank: 0.2 }; // s between shots (a blunderbuss pulse; the volley crank)
/** The aim, held fixed in every move but the turn (world angle 0: screen right, so the game camera sees her side on). */
export const AIM = 0;
/** The die move: falls at 1.5 s; the die clip runs about 3.8 s, so the body lies 7 s (over 3 s held still) and then
 *  respawns back at the start. */
/** World units the Gunner may move between two preview frames before the camera snaps to it (a run moves ~25). */
export const JUMP = 100;
export const DIE_AT = 1.5, LIE_S = 7;
/** How long a move runs before it starts again: the die move through the fall, 7 s down and 3.5 s back up. */
export const moveLength = (m: Move) => (m.die ? DIE_AT + LIE_S + 3.5 : MOVE_S);
/** Seconds of each move to film (scripts/ctf-motion.py, from 1 s in): a full turn, the die move through the respawn. */
export const filmSeconds = (m: Move) => (m.die ? DIE_AT + LIE_S + 1.5 : m.turn ? MOVE_S : 4);
/** Which move runs t s into "Cycle all", and how far into it. */
export function cycleAt(t: number): { m: Move; t: number } {
  const total = MOVES.reduce((s, m) => s + moveLength(m), 0);
  let r = t % total;
  for (const m of MOVES) { if (r < moveLength(m)) return { m, t: r }; r -= moveLength(m); }
  return { m: MOVES[0], t: 0 };
}

export type MoveFrame = { x: number; y: number; a: number; rel: number; moving: boolean; dead: boolean; respawn: boolean;
  shot: boolean; cranking: boolean };

/** Where the Gunner is t s into a move and whether it fires this frame (dt: the frame's length). A straight line through
 *  the yard's middle (cx, cy), moving at `rel` off the fixed aim (the turn: moving the aim's way at t 0, the aim then
 *  sweeping a full circle while the path holds). */
export function moveAt(m: Move, t: number, dt: number, cx: number, cy: number, fire: boolean): MoveFrame {
  const speed = m.crank ? CRANK : RUN;
  const dead = !!m.die && t >= DIE_AT && t < DIE_AT + LIE_S;
  const back = !!m.die && t >= DIE_AT + LIE_S;
  // a body stays where it fell; the respawn starts the line again
  const walked = dead ? DIE_AT : back ? t - DIE_AT - LIE_S : t;
  const dir = m.turn ? AIM : AIM + m.rel; // the way it moves
  const half = (speed * MOVE_S) / 2; // the line's middle is the yard's
  const x = cx + Math.cos(dir) * (walked * speed - half), y = cy + Math.sin(dir) * (walked * speed - half);
  const rel = m.turn ? ((t / MOVE_S) * 2 * Math.PI) % (2 * Math.PI) : m.rel;
  const every = m.crank ? FIRE_EVERY.crank : FIRE_EVERY.gun;
  const shot = fire && !dead && Math.floor(t / every) !== Math.floor(Math.max(0, t - dt) / every);
  const respawn = back && t - dt < DIE_AT + LIE_S;
  return { x, y, a: dir - rel, rel, moving: !dead, dead, respawn, shot, cranking: !!m.crank };
}

/** A flat yard the size of an arena: walls round the edge, level 0 inside (the motion preview's floor). */
export function flatYard(cols: number, rows: number): string[] {
  return Array.from({ length: rows }, (_, r) => (r === 0 || r === rows - 1 ? "#".repeat(cols) : `#${"0".repeat(cols - 2)}#`));
}

/** The preview's shot (server speeds, arcade-backend flintlock.py GUNS): the crank fires volley balls; other moves
 *  fire the picked gun (&gun=musket: single musket balls; default blunderbuss pellets). */
export function previewShot(crank: boolean, gun: string | null): { k: "ball" | "pellet"; speed: number } {
  if (crank) return { k: "ball", speed: 1900 };
  return gun === "musket" ? { k: "ball", speed: 2600 } : { k: "pellet", speed: 1500 };
}
