// The camera jump buttons' icons (docs/art/arcade-hud.md "Camera jump buttons + own-front edge marker"): one inline
// SVG each, 18 x 18, a bone silhouette at 90% over a 1 px darker copy (no CSS drop-shadow, no images, no emoji).
// Home = a castle keep; Middle = a banner on a pole in the ground; Enemy = the same keep with two crossed swords
// through the gate (Home and Enemy differ by the swords, not by colour).
import type { JumpSpot } from "./castleCamera";

const BONE = "#e4dac4";
const DARK = "#0c0c0c";

/** A straight bar from (x1, y1) to (x2, y2), w wide, as a polygon. */
function bar(x1: number, y1: number, x2: number, y2: number, w: number, fill: string): string {
  const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy), nx = (-dy / l) * w / 2, ny = (dx / l) * w / 2;
  const p = (x: number, y: number) => `${+x.toFixed(2)},${+y.toFixed(2)}`;
  return `<polygon fill="${fill}" points="${p(x1 + nx, y1 + ny)} ${p(x2 + nx, y2 + ny)} ${p(x2 - nx, y2 - ny)} ${p(x1 - nx, y1 - ny)}"/>`;
}

const KEEP = "M4 6H14V17H10.5V13.5A1.5 1.5 0 0 0 7.5 13.5V17H4Z M4 3.6h2v2h-2z M8 3.6h2v2h-2z M12 3.6h2v2h-2z"
  + " M8.6 0.4h0.8v3.4h-0.8z M9.4 0.4L13 1.5L9.4 2.7z";
const BANNER = "M8.4 1.6h1.2v13.6h-1.2z M9.6 2.2H15.4L13.6 5.1L15.4 8H9.6z M3 15h12v1.6H3z M9 0.2a1.1 1.1 0 1 1 0 2.2a1.1 1.1 0 1 1 0-2.2z";

/** Two crossed swords, hilts low, tips high, with a guard each; drawn in `fill` at blade width w. */
function swords(fill: string, w: number): string {
  return bar(3.6, 16.6, 14.6, 5.6, w, fill) + bar(14.4, 16.6, 3.4, 5.6, w, fill)
    + bar(4.4, 12.8, 7.4, 15.8, w, fill) + bar(13.6, 12.8, 10.6, 15.8, w, fill);
}

function svg(spot: JumpSpot): string {
  const shape = (fill: string) =>
    spot === "middle" ? `<path fill="${fill}" d="${BANNER}"/>`
    : spot === "home" ? `<path fill="${fill}" d="${KEEP}"/>`
    : `<path fill="${fill}" d="${KEEP}"/>${swords(DARK, 3.4)}${swords(fill, 1.6)}`;
  return `<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">`
    + `<g transform="translate(0 1)" opacity=".85">${shape(DARK)}</g><g opacity=".9">${shape(BONE)}</g></svg>`;
}

export const JUMP_ICON: Readonly<Record<JumpSpot, string>> = { home: svg("home"), middle: svg("middle"), enemy: svg("enemy") };
export const JUMP_TITLE: Readonly<Record<JumpSpot, string>> = {
  home: "Your castle (H)", middle: "Middle of the map (M)", enemy: "Enemy castle (E)",
};
