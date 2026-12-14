// The Gunner motion preview's script (flintlockMotionPreview.ts), DOM-free and tested: plan docs/arcade/flintlock-flags.md
// "Player feedback 88f19bce, d09785f7, 89006b01" steps 3-4 (art AD6). One Gunner walks a wide circle on a flat yard,
// aiming at a fixed angle off the way it moves, so each move (forward, strafe, backpedal, diagonal; firing or not; the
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
  { id: "die", label: "Die -> body -> respawn", rel: 0, die: true },
];
export const MOVE_S = 8; // seconds per move when cycling
export const RADIUS = 560; // the circle walked (world units): gentle enough to read as straight lines
export const RUN = 250, CRANK = 125; // u/s, the server's speeds
export const FIRE_EVERY = { gun: 0.6, crank: 0.2 }; // s between shots (a blunderbuss pulse; the volley crank)
export const DIE_AT = 2, LIE_S = 3.5; // the die move: falls at 2 s, lies 3.5 s, then respawns across the circle

export type MoveFrame = { x: number; y: number; a: number; rel: number; moving: boolean; dead: boolean; respawn: boolean;
  shot: boolean; cranking: boolean };

/** Where the Gunner is t s into a move (centre cx, cy) and whether it fires this frame (dt: the frame's length). */
export function moveAt(m: Move, t: number, dt: number, cx: number, cy: number, fire: boolean): MoveFrame {
  const speed = m.crank ? CRANK : RUN;
  const dead = !!m.die && t >= DIE_AT && t < DIE_AT + LIE_S;
  const back = !!m.die && t >= DIE_AT + LIE_S;
  // the path: along the circle; a body stays where it fell; the respawn starts on the far side
  const walked = m.die ? (dead ? DIE_AT : back ? DIE_AT + (t - DIE_AT - LIE_S) : t) : t;
  const th = (walked * speed) / RADIUS + (back ? Math.PI : 0);
  const x = cx + Math.cos(th) * RADIUS, y = cy + Math.sin(th) * RADIUS;
  const dir = th + Math.PI / 2; // the way it moves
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
