// Bounty Hunters daggers are melee (owner: "the weapons used in this game should be melee"; "you made the dagger into
// a gun. thats not how daggers work"). A stab is drawn as a short slash arc in front of the hunter, matching the
// server's reach and arc (arcade-backend bounty.py STAB_REACH / STAB_ARC).
export const STAB_REACH = 2 * 16 + 26;
export const STAB_ARC = (55 * Math.PI) / 180;

export type Seg = [number, number, number, number];

/** The slash: `n` segments along a crescent at reach distance, spanning the stab arc around facing `a`. */
export function slashSegments(x: number, y: number, a: number, n = 6, reach = STAB_REACH, arc = STAB_ARC): Seg[] {
  const out: Seg[] = [];
  for (let i = 0; i < n; i++) {
    const a1 = a - arc + (2 * arc * i) / n;
    const a2 = a - arc + (2 * arc * (i + 1)) / n;
    // the crescent bulges at the centre: full reach in front, shorter at the edges
    const r1 = reach * (0.75 + 0.25 * Math.cos(a1 - a));
    const r2 = reach * (0.75 + 0.25 * Math.cos(a2 - a));
    out.push([x + Math.cos(a1) * r1, y + Math.sin(a1) * r1, x + Math.cos(a2) * r2, y + Math.sin(a2) * r2]);
  }
  return out;
}
