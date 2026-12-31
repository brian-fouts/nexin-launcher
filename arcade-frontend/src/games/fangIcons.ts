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

const cut = (d: string) => `<path d="${d}" fill="${DARK}"/>`;

const ring = (x: number, y: number, a: number, b: number, c: number, d: number) => // an oval band, its hole wound the other way
  `M${x - a} ${y}A${a} ${b} 0 1 1 ${x + a} ${y}A${a} ${b} 0 1 1 ${x - a} ${y}ZM${x - c} ${y}A${c} ${d} 0 1 0 ${x + c} ${y}A${c} ${d} 0 1 0 ${x - c} ${y}Z`;
/** The anvil under Work the forge's hammer. */
const ANVIL_LOW = path("M5.4 8.6H17V11C14.8 11.2 13.4 11.9 13 13C13.2 14 13.8 14.6 15.2 14.9V17.2H5V14.9C6.4 14.6 7 14 7.2 13C4.2 12.6 1.8 11.2 0.6 9.2H5.4Z");

/** The shapes (fill inherited from the group), 18 x 18. */
const SHAPES = {
  // two footprints, left one lower: a sole and three toes each
  follow: oval(5.6, 11.6, 2.1, 3.4, -12) + disc(4.3, 7, 0.8) + disc(5.9, 6.6, 0.8) + disc(7.3, 7.1, 0.7)
    + oval(12.2, 7.4, 2.1, 3.4, 12) + disc(10.8, 2.9, 0.7) + disc(12.2, 2.4, 0.8) + disc(13.8, 2.8, 0.8),
  // step 12, tear down: a wall split in two, its top block tumbling off, a chip flying
  teardown: path("M1 11H7.4L8.6 13.2L7.6 17H1Z") + path("M10.4 11H17V17H10.2L11.4 14Z")
    + path("M5.2 3.6L10.6 1.8L11.9 6.2L6.5 8Z") + disc(14, 7.6, 1),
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
  // a padlock: the gates locked for the night
  lock: path("M4.8 8V6.2A4.2 4.2 0 0 1 13.2 6.2V8H11.3V6.3A2.3 2.3 0 0 0 6.7 6.3V8Z") + path("M3.4 8.6H14.6V16.6H3.4Z") + cut("M8.2 11.2H9.8V14.4H8.2Z"),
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
  // step 6 vampire tiles (art 6.4): three curved claw slashes
  strike: path("M3 2.4C6.4 6 7.4 10.4 6.4 15.6L5.2 15.4C5.8 10.8 4.8 6.8 2 3.2Z") + path("M7.6 1.6C11 5.4 12 10.2 11 15.8L9.8 15.6C10.4 10.8 9.4 6.4 6.6 2.4Z")
    + path("M12.2 2.4C15.4 6 16.4 10.4 15.4 15.6L14.2 15.4C14.8 10.8 13.8 6.8 11.2 3.2Z"),
  // two fangs over a drop
  feed: path("M2.4 1.6H15.6V3.4H2.4Z") + path("M4.2 3.4H7.2L5.7 8.6Z") + path("M10.8 3.4H13.8L12.3 8.6Z")
    + path("M9 9.4C9 9.4 6.4 12.6 6.4 14.4A2.6 2.6 0 0 0 11.6 14.4C11.6 12.6 9 9.4 9 9.4Z"),
  // a body shape dragged toward a leaf mound
  hide: path("M9.6 16.8A5.4 4.2 0 0 1 17.4 16.8Z") + oval(13.4, 11.6, 1.6, 0.9, -30) + oval(15.6, 12.2, 1.4, 0.8, 25)
    + oval(4.6, 13.4, 3.6, 1.3, -8) + disc(1.8, 12.4, 1.2) + path("M6.6 6.4H10.8L9.8 4.6L13.6 7.2L9.8 9.8L10.8 8H6.6Z"),
  // a cave arch with a dark mouth (evenodd: the mouth is a hole)
  nest: '<path fill-rule="evenodd" d="M1 17V9.4C1 4.6 4.6 1.4 9 1.4C13.4 1.4 17 4.6 17 9.4V17ZM5 17V10.6C5 8 6.8 6 9 6C11.2 6 13 8 13 10.6V17Z"/>',
  // step 8: the ritual, a blood drop over an open hand (palm and four fingers)
  ritual: path("M9 0.8C9 0.8 6.2 4.2 6.2 6.2A2.8 2.8 0 0 0 11.8 6.2C11.8 4.2 9 0.8 9 0.8Z")
    + path("M3.2 13.4L3.6 10.6H14.4L14.8 13.4C14.8 15.6 12.4 17 9 17C5.6 17 3.2 15.6 3.2 13.4Z")
    + bar(4.6, 10.8, 3.6, 8.4, 1.3) + bar(7.2, 10.8, 6.8, 7.8, 1.3) + bar(10.8, 10.8, 11.2, 7.8, 1.3) + bar(13.4, 10.8, 14.4, 8.4, 1.3),
  // step 8: your creatures, a paw print (pad and four toes)
  beasts: oval(9, 12.4, 4.2, 3.4) + oval(3.4, 7.4, 1.6, 2.1, -20) + oval(7, 4.4, 1.6, 2.2, -6) + oval(11, 4.4, 1.6, 2.2, 6)
    + oval(14.6, 7.4, 1.6, 2.1, 20),
  // N15 W4: the wing strike, one bat wing reaching forward (scalloped trailing edge)
  wing: path("M1.6 15.6L3.6 7.2C5.6 3.6 9.8 2 16.6 1.2C15.2 3.6 15.4 5.8 16.6 7.8C14.2 7.4 12.8 8.2 12 10.2C10.8 8.8 9 8.8 7.8 10.6C7 12.4 5.6 14 1.6 15.6Z"),
  // N15 W4: the wing sweep, both wings spread wide from the body
  sweep: path("M8.4 6.6L1 2.6C1.6 5.8 1.2 8.8 0.4 11.2C2.2 10.4 3.8 10.8 4.8 12.4C5.6 10.8 7.2 10.6 8.4 11.4Z")
    + path("M9.6 6.6L17 2.6C16.4 5.8 16.8 8.8 17.6 11.2C15.8 10.4 14.2 10.8 13.2 12.4C12.4 10.8 10.8 10.6 9.6 11.4Z")
    + oval(9, 9, 1.3, 3.4),
  // N15 W4: the wing guard, a folded wing closed over a curved back
  guard: path("M9.4 1C14.4 2.8 16.6 7 16.4 11.6C14.6 10.6 12.8 11.2 11.8 13C10.8 11.6 9.2 11.6 8.2 13.2C7.2 11.8 5.4 11.4 3.8 12.4C4 7 5.8 3.2 9.4 1Z")
    + bar(2.4, 16.6, 15.6, 16.6, 1.4),
  // step 12 repairs (art brief "repairs" 6). A shape with its own dark fill is a gap: it cuts what lies over from what
  // lies under. Repair: a split log, a board nailed across the split, a mallet over it (the top right stays empty: the
  // tile's count goes there)
  repair: path("M1.6 9.6H8.4L9.3 11.6L8.2 13.6L9.4 15.4L8.6 17.2H1.6L0.6 13.4Z") + path("M10 9.6H16.4L17.4 13.4L16.4 17.2H10.2L11 15.4L9.8 13.6L10.9 11.6Z")
    + cut("M2.6 12.7L14.9 10.1L15.7 14.1L3.4 16.7Z") + path("M3.5 13.4L14.3 11.1L14.8 13.4L4 15.7Z")
    + cut("M4.6 13.7L6 13.4L6.3 14.8L4.9 15.1Z") + cut("M12 12.1L13.4 11.8L13.7 13.2L12.3 13.5Z")
    + bar(0.6, 3.4, 6.6, 4.6, 1.7) + path("M6.6 0.8L10.4 1.6L9 8.4L5.2 7.6Z"),
  // break the bar: two gate leaves ajar, the bar across them snapped in two
  breakbar: path("M0.8 0.8L5.4 2.8V15.2L0.8 17.2Z") + path("M17.2 0.8L12.6 2.8V15.2L17.2 17.2Z")
    + cut("M0 3.6L6.2 5.6V11.8L0 8.6Z") + cut("M18 3.6L11.8 5.6V11.8L18 8.6Z")
    + path("M0.6 4.7L6.2 6.7L8.6 9.2L7.3 9.6L7.7 11.6L5.4 10.2L0.6 7.8Z") + path("M17.4 4.7L11.8 6.7L9.9 8.4L10.9 9.4L9.7 11.4L12.4 10.4L17.4 7.8Z"),
  // tear down a brazier: the bowl tipping off its stand, the coals falling out
  spill: path("M1 10.8H8.4V12.4H7.2L8.2 17.2H1.2L2.2 12.4H1Z") + path("M8.3 1.4L12.7 9A4.4 4.4 0 0 1 8.3 1.4Z") + bar(7.7, 0.4, 13.3, 10, 1.4)
    + disc(15.8, 8.8, 1.3) + disc(12.7, 12.7, 1.3) + disc(16.4, 12.4, 1.15) + disc(14.6, 15.9, 1.35) + disc(10.9, 16, 1.1),
  // step 9: burn a nest, a flame
  burn: path("M9 0.8C10.6 4 14.6 6.4 14.6 11.2A5.6 5.6 0 0 1 3.4 11.2C3.4 8.6 4.8 7 6.2 5.6C6.2 8 7.2 9.4 8.4 9.8C8 6.6 8.4 3.4 9 0.8Z"),
  // villager skills (art brief "skills" 15). Work the forge: the anvil with a hammer raised over it (the top right stays
  // empty: the tile's count goes there)
  forge: ANVIL_LOW + bar(9.6, 7.4, 4.6, 2.9, 1.5) + path("M7.4 0.6L1.9 6.7L0 5L5.5 -1.1Z"),
  // Free: a bird taking off, both wings up
  free: path("M0.6 11.2L5 9.4C6.4 8.8 7 9 7.6 9.4C5.4 6.8 5 3.6 5.8 0.6C8.4 2 10.2 4.6 10.8 7.6C11.6 5.2 13.4 3.2 16.2 2.2C16.6 5.4 15.6 8.4 13.4 10.4L17.4 11.6L13.8 13C12.4 15.4 9.4 16 6.8 14.6L1.2 16.6L3.4 13.2Z"),
  // the nine skills, one weight and height (they stand in a column). Lumberjack: a lying log, its end rings, a wedge cut out
  lumberjack: path("M4 4.8H9L11.6 10.2L14.2 4.8H17.6V14.8H4Z") + cut("M4 3.8A4.6 6 0 0 1 4 15.8Z") + path("M3.7 4.6A3.7 5.2 0 0 1 3.7 15A3.7 5.2 0 0 1 3.7 4.6Z") + cut(ring(3.7, 9.8, 2.5, 3.8, 1.3, 2.5)),
  // Mason: a pick laid across a squared block
  mason: path("M2.6 8.6H15.4V16.6H2.6Z") + cut("M2.4 16.2L13.2 3.6L15.6 5.6L6 16.8H2.4Z") + bar(4, 15.8, 13.2, 4.6, 1.8) + path("M6.6 1.4C11 0.6 15.8 4.4 16.6 9C14.8 6.4 9.6 2.2 6.6 1.4Z"),
  // Hunter: a haunch of meat on its bone
  hunter: path("M7.4 11.6C5 8.6 6.4 3.4 10.4 1.8C14 0.4 17.4 3 17 6.8C16.6 11 11.4 13.6 8.6 12.4Z") + bar(8.6, 10.8, 3.6, 14.6, 1.9) + disc(2.3, 13.7, 1.6) + disc(4.1, 16, 1.6),
  // Carpenter: a handsaw, teeth down
  carpenter: path("M6.6 5.2L17.6 8.8V10.8L16.6 12.2L15.6 10.8L14.6 12.2L13.6 10.8L12.6 12.2L11.6 10.8L10.6 12.2L9.6 10.8L8.6 12.2L7.6 10.8L6.6 12.2Z")
    + '<path fill-rule="evenodd" d="M7.2 3.8L6.6 13.6L2.4 13.8C0.8 12.6 0.2 6 1.6 4.2ZM5 6.2L2.8 6.4C2.4 8 2.6 10 3.2 11.4L4.8 11.2Z"/>',
  // Blacksmith: the anvil alone
  blacksmith: path("M5.6 4H17.4V7.4C14.8 7.6 13.2 8.6 12.8 10.4C12.9 11.8 13.6 12.6 15.2 13V15.6H4.4V13C6 12.6 6.8 11.8 6.8 10.4C3.8 9.8 1.4 7.6 0.4 4.8H5.6Z"),
  // Archer: a bow and its string, no arrow
  archer: path("M3.4 0.4C12.4 0.8 17.4 5.6 17.6 14.6L15.4 14.8C15.2 11.2 14.2 8.6 12.2 6.6L11.4 5.8C9.4 3.8 6.8 2.8 3.2 2.6Z") + bar(3.4, 1.6, 16.4, 14.6, 1.2),
  // Swordfighter, Axe fighter, Pike fighter: the arm row's weapons on its diagonal
  swordfighter: path("M16.8 1.2L16 4.6L7.6 13L5 10.4L13.4 2Z") + bar(2.6, 9.4, 8.6, 15.4, 1.9) + bar(5.6, 12.4, 2.6, 15.4, 1.9) + disc(2.2, 15.8, 1.5),
  axefighter: bar(1.6, 16.4, 12.6, 3, 1.9) + path("M9.6 4.4L12.6 1.4C14.8 2.6 16.6 3.4 17.6 3.4C17.8 7.6 15.8 11.4 12 13C11.8 11 11.4 9.2 9.4 7.4Z"),
  pikefighter: bar(1.2, 16.8, 12, 6, 1.7) + path("M17.2 0.8C17 4 15.6 6.8 13 8.4L9.6 5C11.2 2.4 14 1 17.2 0.8Z") + bar(8.6, 6.4, 11.6, 9.4, 1.5),
} as const;
export type FangIcon = keyof typeof SHAPES;

function svg(k: FangIcon): string {
  return `<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">`
    + `<g fill="${DARK}" transform="translate(0 1)" opacity=".85">${SHAPES[k]}</g><g fill="${BONE}" opacity=".9">${SHAPES[k]}</g></svg>`;
}

export const FANG_ICON: Readonly<Record<FangIcon, string>> =
  Object.fromEntries((Object.keys(SHAPES) as FangIcon[]).map((k) => [k, svg(k)])) as Record<FangIcon, string>;

/** The vampire's plate "am I hidden?" (art brief "shadows" 3): three eyes told apart by their shape alone, in lines of 2 px on a
 *  24 px field with round ends, in the colour of the word beside them. */
const eye = (d: string, more = "") => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/>${more}</svg>`;
const EYE_OPEN = "M2 12C5 7.4 8.4 5.2 12 5.2C15.6 5.2 19 7.4 22 12C19 16.6 15.6 18.8 12 18.8C8.4 18.8 5 16.6 2 12Z";
export const EYE_ICON = {
  shut: eye("M2.5 9.5C5 13.2 8.2 15 12 15C15.8 15 19 13.2 21.5 9.5M12 15V18.6M6.4 13.3L4.6 16.4M17.6 13.3L19.4 16.4"), // a lid, three lashes
  open: eye(EYE_OPEN),
  seen: eye(EYE_OPEN, '<circle cx="12" cy="12" r="3.6" fill="currentColor" stroke="none"/>'),
} as const;

/** The order tiles' icons (fang.ts command bar). */
export const ORDER_ICON: Readonly<Record<string, string>> = {
  plan: FANG_ICON.build, propose: FANG_ICON.build, village: FANG_ICON.build, // TP: until the atlas is in (planIcon)
  build: FANG_ICON.build, follow: FANG_ICON.follow, gather: FANG_ICON.gather, hunt: FANG_ICON.hunt, hold: FANG_ICON.hold, ring: FANG_ICON.ring, burn: FANG_ICON.burn,
  guard: FANG_ICON.guard, // step 9: the shield the wing guard uses (bone on iron)
  teardown: FANG_ICON.teardown, // step 12
  forge: FANG_ICON.forge, free: FANG_ICON.free, // VS step 20
  lock: FANG_ICON.lock,
  repair: FANG_ICON.repair, // RP: the glyph, as its neighbours' (the atlas frame ord-repair is the same picture)
};
// the "Build sites" order (key "build" in ORDERS) and the Build popover tile (key "build" too) share the hammer

/** The vampire's action tiles (art 6.4), and the hero's Strike. The artist's atlas icons replace these by frame name
 *  once they land (VAMPIRE_FRAME); never emoji. */
export const VAMPIRE_ICON: Readonly<Record<string, string>> = {
  strike: FANG_ICON.strike, feed: FANG_ICON.feed, hide: FANG_ICON.hide, nest: FANG_ICON.nest,
  ritual: FANG_ICON.ritual, beasts: FANG_ICON.beasts, wing: FANG_ICON.wing, sweep: FANG_ICON.sweep, guard: FANG_ICON.guard, sabotage: FANG_ICON.breakbar, spill: FANG_ICON.spill,
};
export const VAMPIRE_FRAME = { strike: "act-strike", feed: "act-feed", hide: "act-hide", nest: "act-nest" } as const;
/** Step 8 tiles (Enchant, Creatures) and the N15 wing tiles: their atlas frames once the artist bakes them (then they move into VAMPIRE_FRAME,
 *  whose test holds every frame to the atlas); until then the bone SVG. */
export const PENDING_FRAME = { ritual: "act-ritual", beasts: "act-beasts", wing: "act-wing", sweep: "act-sweep", guard: "act-guard" } as const;
/** Repairs and sabotage (step 12 art, wired in step 13): the glyph and its atlas frame. The vampire's one sabotage tile shows the bar or the
 *  brazier, whichever it stands by (ACT_FRAME). */
export const REPAIR_FRAME = { repair: "ord-repair", breakbar: "act-bar", spill: "act-brazier" } as const;
export const ACT_FRAME = { ...VAMPIRE_FRAME, ...PENDING_FRAME, sabotage: REPAIR_FRAME.breakbar, spill: REPAIR_FRAME.spill } as const;

/** The blood meter (art 6.4): a forged-iron tube, dried-blood fill to `frac` (quantised to 1/16 so the top bar
 *  rebuilds at most 16 times over a full meter), a thin iron tick at 25% (the starving warning). No glow, no sheen. */
export function bloodTube(frac: number): string {
  const q = Math.round(Math.max(0, Math.min(1, frac)) * 16) / 16;
  const top = 2, h = 14, fy = +(top + h * (1 - q)).toFixed(2);
  return `<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">`
    + `<defs><linearGradient id="fang-blood" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#3e0a0c"/><stop offset="1" stop-color="#6e0f12"/></linearGradient></defs>`
    + `<rect x="5.5" y="1" width="7" height="16" rx="2" fill="#1b1b1d" stroke="#5c5852" stroke-width="1.2"/>`
    + (q > 0 ? `<rect x="6.6" y="${fy}" width="4.8" height="${+(top + h - fy).toFixed(2)}" fill="url(#fang-blood)"/>` : "")
    + `<rect x="4.6" y="${top + h * 0.75}" width="2.2" height="0.8" fill="#8a847a"/></svg>`;
}

/** The XP pips to the next level (art 6.4; N6 gaps 1, 2, 2, 3, 3): filled pips bone, empty ones a dark recess. */
export function xpPips(have: number, need: number): string {
  const n = Math.max(1, need), w = 6 * n;
  let out = "";
  for (let i = 0; i < n; i++) out += `<circle cx="${3 + 6 * i}" cy="9" r="2.2" fill="${i < have ? BONE : "#1b1b1d"}" stroke="#5c5852" stroke-width=".8"/>`;
  return `<svg viewBox="0 0 ${w} 18" width="${w}" height="18" aria-hidden="true">${out}</svg>`;
}

/** The artist's baked clock discs in the Build atlas (wired by name; the SVG until they land). */
export const PHASE_FRAME = { day: "phase-sun", night: "phase-moon" } as const;

/** Step 7 edge-marker emblems (art 7.1): canvas path data in a 14 x 14 box, drawn inside the 30 x 36 iron plaque
 *  (Path2D built once by the HUD, never per frame). Live vampire = the feed fangs without the drop, filled, rust; last
 *  known = the same fangs outlined (1.5 px), grey bone; a human last known (vampire view) = a hooded head, outlined.
 *  Step 8.5: evidence = a cross-hatched mound, bone on iron; the vampire's enchanted creature = a moss paw, filled. */
export const MARKER_TINT = { live: "#a8443a", last: "#8a857b", moss: "#6f8a4a" } as const;
export const MARKER_PLAQUE = { iron: "#3d3f42", ironLast: "#2e2f31", bevelHi: "#6b6e72", bevelLo: "#0c0c0c" } as const;
export const MARKER_STROKE = 1.5;
export const MARKER_EMBLEM = {
  // audit 2026-12-20 #6: an open mouth seen from the front (lips, the dark of the mouth an evenodd hole) with two
  // short sharp fangs dropping from the upper lip: the old pair of long hanging canines read as a claw at 30 x 36 px
  fangs: "M0.6 5Q7 0.6 13.4 5C12.4 9.6 9.6 11.2 7 11.2C4.4 11.2 1.6 9.6 0.6 5Z M2.6 5.8Q7 3.6 11.4 5.8C10.6 8.6 8.8 9.6 7 9.6C5.2 9.6 3.4 8.6 2.6 5.8Z M4 5.35L5.8 4.95L5 8.6Z M8.2 4.95L10 5.35L9 8.6Z",
  // a hooded head: the hood's peak and drape, the face an opening in it (outline only)
  hood: "M7 0.9C9.6 2.2 11.6 4.6 12 7.6L12.8 13.2H1.2L2 7.6C2.4 4.6 4.4 2.2 7 0.9Z M7 4.6C5.4 4.6 4.6 6 4.6 7.8C4.6 9.6 5.6 10.8 7 10.8C8.4 10.8 9.4 9.6 9.4 7.8C9.4 6 8.6 4.6 7 4.6Z",
  // step 8.5 enchanted creature (the vampire's own, off screen): a paw, the main pad and four toe pads, filled moss
  paw: "M7 7.4C9.5 7.4 11.3 9.8 11.1 11.6C10.9 13.1 9.4 13.3 7 12.6C4.6 13.3 3.1 13.1 2.9 11.6C2.7 9.8 4.5 7.4 7 7.4Z M1 6.3A1.35 1.7 0 1 0 3.7 6.3A1.35 1.7 0 1 0 1 6.3Z M3.8 3.3A1.35 1.75 0 1 0 6.5 3.3A1.35 1.75 0 1 0 3.8 3.3Z M7.5 3.3A1.35 1.75 0 1 0 10.2 3.3A1.35 1.75 0 1 0 7.5 3.3Z M10.3 6.3A1.35 1.7 0 1 0 13 6.3A1.35 1.7 0 1 0 10.3 6.3Z",
  // step 8.5 evidence (a known body or carcass off screen): a low earth mound, outlined, cross-hatched once each way
  mound: "M1 12C2.5 6.5 5 4 7 4C9 4 11.5 6.5 13 12Z M4.8 5.8L10.2 11.2 M3.4 7.4L7.2 11.2 M9.2 5.8L3.8 11.2 M10.6 7.4L6.8 11.2",
} as const;
export type MarkerKind = "vampireLive" | "vampireLast" | "humanLast" | "evidence" | "creature";
/** How each marker kind draws its emblem: path, filled or outlined, tint, emblem opacity, plaque iron. */
export const MARKER_STYLE: Readonly<Record<MarkerKind, { emblem: keyof typeof MARKER_EMBLEM; fill: boolean; tint: string; alpha: number; iron: string }>> = {
  vampireLive: { emblem: "fangs", fill: true, tint: MARKER_TINT.live, alpha: 1, iron: MARKER_PLAQUE.iron },
  vampireLast: { emblem: "fangs", fill: false, tint: MARKER_TINT.last, alpha: 0.7, iron: MARKER_PLAQUE.ironLast },
  humanLast: { emblem: "hood", fill: false, tint: MARKER_TINT.last, alpha: 1, iron: MARKER_PLAQUE.ironLast },
  evidence: { emblem: "mound", fill: false, tint: MARKER_TINT.last, alpha: 1, iron: MARKER_PLAQUE.iron },
  creature: { emblem: "paw", fill: true, tint: MARKER_TINT.moss, alpha: 1, iron: MARKER_PLAQUE.iron },
};
/** The emblem as a 14 x 14 SVG (reviews, DOM fallbacks): the canvas draws the same path data. */
export function markerEmblemSvg(kind: MarkerKind, px = 14): string {
  const s = MARKER_STYLE[kind], d = MARKER_EMBLEM[s.emblem];
  const paint = s.fill ? `fill="${s.tint}" fill-rule="evenodd"` : `fill="none" stroke="${s.tint}" stroke-width="${MARKER_STROKE}" stroke-linejoin="round"`;
  return `<svg viewBox="0 0 14 14" width="${px}" height="${px}" aria-hidden="true"><path d="${d}" ${paint} opacity="${s.alpha}"/></svg>`;
}

/** The bell line's 16 px iron compass glyph (art 7.2): an iron ring and four ticks, a bone needle pointing one of 8
 *  directions (0 = north, clockwise in 45 degree steps; north up), its tail iron. No colour. */
export const COMPASS_DIRS = ["n", "ne", "e", "se", "s", "sw", "w", "nw"] as const;
export type CompassDir = (typeof COMPASS_DIRS)[number];
export function compassGlyph(dir: CompassDir): string {
  const a = COMPASS_DIRS.indexOf(dir) * 45;
  return `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">`
    + `<circle cx="8" cy="8" r="6.6" fill="#1b1b1d" stroke="#3d3f42" stroke-width="1.6"/>`
    + `<circle cx="8" cy="8" r="7.5" fill="none" stroke="${DARK}" stroke-width=".6"/>`
    + [0, 90, 180, 270].map((t) => `<rect x="7.5" y="1.9" width="1" height="1.6" fill="#6b6e72" transform="rotate(${t} 8 8)"/>`).join("")
    + `<g transform="rotate(${a} 8 8)"><path d="M8 2.6L9.5 8H6.5Z" fill="${BONE}"/><path d="M8 13.4L9.5 8H6.5Z" fill="#6b6e72"/></g>`
    + `<circle cx="8" cy="8" r="1" fill="${DARK}"/></svg>`;
}
