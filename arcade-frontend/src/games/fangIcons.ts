// Of Fire and Fang's HUD icons (art-director DM14, docs/art/arcade-hud.md): one inline SVG each, 18 x 18, a single-
// colour bone silhouette at 90% over a 1 px darker copy, as the camera jump buttons (castleJumpIcons). No emoji, no
// images: the order tiles (Build, Follow, Gather, Build sites, Hunt, Hold, Ring) and the top bar's clock and health.
// The clock prefers the artist's baked sun / moon discs (Build atlas frames `phase-sun`, `phase-moon`) when they are in.

const BONE = "#e4dac4";
const DARK = "#0c0c0c";

/** A straight bar from (x1, y1) to (x2, y2), w wide, as a polygon. */
function bar(x1: number, y1: number, x2: number, y2: number, w: number): string {
  const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy), nx = (-dy / l) * w / 2, ny = (dx / l) * w / 2;
  const p = (x: number, y: number) => `${+x.toFixed(2)},${+y.toFixed(2)}`;
  return `<polygon points="${p(x1 + nx, y1 + ny)} ${p(x2 + nx, y2 + ny)} ${p(x2 - nx, y2 - ny)} ${p(x1 - nx, y1 - ny)}"/>`;
}
const disc = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
const path = (d: string) => `<path d="${d}"/>`;
const oval = (x: number, y: number, rx: number, ry: number, a = 0) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" transform="rotate(${a} ${x} ${y})"/>`;

/** The shapes (fill inherited from the group), 18 x 18. */
const SHAPES = {
  // two footprints, left one lower: a sole and three toes each
  follow: oval(5.6, 11.6, 2.1, 3.4, -12) + disc(4.3, 7, 0.8) + disc(5.9, 6.6, 0.8) + disc(7.3, 7.1, 0.7)
    + oval(12.2, 7.4, 2.1, 3.4, 12) + disc(10.8, 2.9, 0.7) + disc(12.2, 2.4, 0.8) + disc(13.8, 2.8, 0.8),
  // a basket: woven bowl and a handle
  gather: path("M2 8.5H16L14.2 16H3.8Z") + path("M4.4 8.5A4.6 5.6 0 0 1 13.6 8.5H12.2A3.2 4.2 0 0 0 5.8 8.5Z"),
  // a hammer: a slanted handle and a heavy head
  build: bar(4, 16, 11, 6.5, 1.8) + path("M7.3 4.2L11.6 0.9L16.6 7.4L14.6 8.9L12.2 6.6L10 8.4Z"),
  // a bow, its string and a nocked arrow
  hunt: path("M5 1.2A11 11 0 0 1 5 16.8L6.4 15.6A9 9 0 0 0 6.4 2.4Z") + bar(5.6, 1.8, 5.6, 16.2, 0.7)
    + bar(3.4, 9, 15, 9, 1) + path("M17.4 9L14.2 6.9V11.1Z"),
  // an open hand, palm out
  hold: path("M4.6 9.6V5.2a1.1 1.1 0 0 1 2.2 0V9M6.8 8V2.8a1.1 1.1 0 0 1 2.2 0V8M9 8V2.2a1.1 1.1 0 0 1 2.2 0V8M11.2 8.4V3.6a1.1 1.1 0 0 1 2.2 0V10.6")
    + path("M4.6 8.4H13.4V11.8C13.4 15 11.4 17 8.8 17C6.6 17 5.4 15.8 4.2 13.8L1.9 10.2A1.2 1.2 0 0 1 3.9 8.9L4.6 9.9Z"),
  // a bell with its clapper
  ring: path("M9 1.4A1.1 1.1 0 0 1 10.1 2.5V3.1C12.8 3.7 14.2 6 14.2 9V12.4L15.8 14.2V15H2.2V14.2L3.8 12.4V9C3.8 6 5.2 3.7 7.9 3.1V2.5A1.1 1.1 0 0 1 9 1.4Z")
    + disc(9, 16.2, 1.4),
  // the sun: a disc and eight rays
  sun: disc(9, 9, 3.6) + [0, 45, 90, 135, 180, 225, 270, 315].map((a) => {
    const r = (a * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
    return bar(9 + c * 5.2, 9 + s * 5.2, 9 + c * 8, 9 + s * 8, 1.6);
  }).join(""),
  // a crescent moon
  moon: path("M11.6 1.6A7.6 7.6 0 1 0 16.6 12.6A6.2 6.2 0 1 1 11.6 1.6Z"),
  // a heater shield with a boss
  shield: path("M9 1L16 3.4V8.6C16 12.8 13 15.6 9 17C5 15.6 2 12.8 2 8.6V3.4Z"),
  // a drop of blood
  blood: path("M9 1C9 1 3.6 7.6 3.6 11.4A5.4 5.4 0 0 0 14.4 11.4C14.4 7.6 9 1 9 1Z"),
} as const;
export type FangIcon = keyof typeof SHAPES;

function svg(k: FangIcon): string {
  return `<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">`
    + `<g fill="${DARK}" transform="translate(0 1)" opacity=".85">${SHAPES[k]}</g><g fill="${BONE}" opacity=".9">${SHAPES[k]}</g></svg>`;
}

export const FANG_ICON: Readonly<Record<FangIcon, string>> =
  Object.fromEntries((Object.keys(SHAPES) as FangIcon[]).map((k) => [k, svg(k)])) as Record<FangIcon, string>;

/** The order tiles' icons (fang.ts command bar). */
export const ORDER_ICON: Readonly<Record<string, string>> = {
  build: FANG_ICON.build, follow: FANG_ICON.follow, gather: FANG_ICON.gather, hunt: FANG_ICON.hunt, hold: FANG_ICON.hold, ring: FANG_ICON.ring,
};
// the "Build sites" order (key "build" in ORDERS) and the Build popover tile (key "build" too) share the hammer

/** The artist's baked clock discs in the Build atlas (wired by name; the SVG until they land). */
export const PHASE_FRAME = { day: "phase-sun", night: "phase-moon" } as const;
