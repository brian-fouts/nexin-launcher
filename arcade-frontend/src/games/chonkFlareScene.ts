// The Chonk flare preview's made-up throws (chonkFlarePreview.ts), pure so it can be tested: two left-bank chonks each
// throw a Flare, one onto the enemy bank's grass, one onto the river; both burn the full life, then a dark gap, looping.
import { FLIGHT, LIFE } from "./chonkFlareLogic";

/** The two throws: from the hand (ox, oy, the thrower's spot) to the landing point. */
export const FLARE_SPOTS = [
  { id: "me", ox: 470, oy: 230, x: 1300, y: 200 }, // onto the enemy bank (grass)
  { id: "a1", ox: 480, oy: 470, x: 760, y: 470 }, // onto the river (clear of the fountain)
];
/** One loop: the throw, 10 s burning, 2 s with nothing lit. */
export const FLARE_PERIOD = LIFE + 2;

/** The server's fx_on rows at scene time t (s): [kind, team, x, y, r (0 in flight), tenths left, ox, oy in flight]. */
export function flareScene(t: number): any[][] {
  const e = ((t % FLARE_PERIOD) + FLARE_PERIOD) % FLARE_PERIOD;
  if (e >= LIFE) return [];
  const flying = e < FLIGHT, tenths = Math.ceil(10 * (LIFE - e) - 1e-9);
  return FLARE_SPOTS.map((s) => (flying ? ["flare", 0, s.x, s.y, 0, tenths, s.ox, s.oy] : ["flare", 0, s.x, s.y, 200, tenths]));
}
