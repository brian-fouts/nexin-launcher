// Of Fire and Fang, the human economy's client logic (docs/arcade/of-fire-and-fang.md plan v1 step 5; no DOM, no
// three.js, tested): the Build popover's items (buy only in the popover: shared shop rules), the command bar's orders
// (WASD stays movement only), the top bar's stock, the first-match hints for the HUD hint slot, the server's building
// rows and footprints (the placement ghost snaps exactly where the server will put it).
import { spriteCss, type Atlas, type ShopDef, type ShopGroup, type ShopItem } from "./shopLogic";
import type { Resource } from "./hudLogic";
import { KIND, WEAPONS, type Weapon } from "./fangLogic";

/** The static's kind codes (fang_village.KINDS, same order). */
export const KINDS = ["wall", "gate", "tower", "torch", "brazier", "bell", "storehouse", "forge"] as const;
export type Kind = typeof KINDS[number];
export const LABEL: Record<string, string> = {
  wall: "Wall", gate: "Gate", tower: "Watchtower", torch: "Torch", brazier: "Brazier", bell: "Alarm bell",
  storehouse: "Storehouse", forge: "Forge", settler: "Settler", upgrade: "Stone upgrade",
  "arm-bow": "Bow", "arm-sword": "Sword", "arm-axe": "Axe", "arm-pike": "Pike",
};
export const ABOUT: Record<string, string> = {
  wall: "A 4 m log wall. Blocks everyone.",
  gate: "Your side walks through, vampires don't.",
  tower: "A soldier holding next to it climbs up and shoots farther.",
  torch: "Light, radius 10 m. Burns 2 wood each night.",
  brazier: "Light, radius 18 m. Burns 4 wood each night.",
  bell: "Rings when a vampire is seen near it: everyone hears.",
  storehouse: "Workers deliver here: a nearer one is a shorter trip.",
  forge: "Pick a villager: weapons for less, faster with practice. Within 12 m of the centre: weapons 25% faster. Keep the front clear (R turns it).",
  settler: "A new worker arrives at the next dawn.",
  upgrade: "The nearest wall or gate turns to stone (more HP).",
  // N17 Arm row tooltips (game-designer's words)
  "arm-bow": "Bow: shoots 25 m, mans towers, weak up close",
  "arm-sword": "Sword: all-round, takes less from claws",
  "arm-axe": "Axe: big slow blows, best in long fights",
  "arm-pike": "Pike: reach 3 m, double damage to beasts",
};
/** Nav cells (2 m) a kind covers along x before turning (fang_village.FOOT). */
export const FOOT: Record<Kind, [number, number]> = {
  wall: [2, 1], gate: [2, 1], tower: [2, 2], torch: [1, 1], brazier: [1, 1], bell: [1, 1], storehouse: [3, 2], forge: [2, 2],
};
/** The art spec's server boxes (w along x, d, h; art 5.3); null = not a shade caster. */
export const BOX: Record<Kind, [number, number, number] | null> = {
  wall: [4.0, 0.6, 2.8], gate: [4.0, 0.6, 2.8], tower: [3.0, 3.0, 8.2], storehouse: [6.0, 4.0, 3.5], torch: null, brazier: null, bell: null, forge: [3.5, 3.5, 2.5],
};
/** Where a forge's smith stands from the footprint's centre, map metres (y north), and the way it looks in degrees, per
 *  facing (fang_village.FORGE_STAND). That spot's nav cell must be free and stays free (VS-R15). */
export const FORGE_STAND: readonly (readonly [number, number, number])[] = [[0.5, -2.2, 48], [2.2, 0.5, 138], [-0.5, 2.2, 228], [-2.2, -0.5, 318]];
export function forgeStand(x: number, y: number, f: number): { x: number; y: number; a: number } {
  const [dx, dy, a] = FORGE_STAND[f];
  return { x: x + dx, y: y + dy, a };
}

/** The Build popover (B): buy only here, never in the command bar (owner: shop is a popover). Pick, then click the
 *  ground to place (the pick stays: one paid site per click); R or the wheel turns it, Esc drops it (step 6b). */
/** A popover's most px across on the window's bottom edge: over the status box and the tiles, never the message column, which
 *  begins right of them from 700 px (status box, six tiles of 70). */
export const edgeWidth = (w: number) => (w < 700 ? w - 12 : Math.min(720, Math.min(260, w - 590) + 470));
export const BUILD_SHOP: ShopDef = {
  title: "Build", key: "b", hint: "Click a building, then the ground near your hero", bigPics: true, compactWhenLow: true, tab: "Build", edgeWidth,
  items: [
    { key: "wall", hot: "1", placeholder: "▭" }, { key: "gate", hot: "2", placeholder: "⊓" }, { key: "tower", hot: "3", placeholder: "⊼" },
    { key: "torch", hot: "4", placeholder: "ı" }, { key: "brazier", hot: "5", placeholder: "ᐯ" }, { key: "bell", hot: "6", placeholder: "∩" },
    { key: "storehouse", hot: "7", placeholder: "⌂" }, { key: "settler", hot: "8", placeholder: "+" }, { key: "upgrade", hot: "9", placeholder: "▦" },
    { key: "forge", hot: "0", placeholder: "╥" }, // VS step 20: last, so the nine keys before it stay
  ],
  // N17: the Arm row, click only (no hot key: 1-9 are the buildings', WASD moves): arms your newest follower. Its
  // pictures are frames arm-<weapon> in the Build atlas (shop.json); until the artist adds them, the glyphs.
  groups: [{ title: "Arm your newest follower", tab: "Arm", atlas: "shop", items: [
    { key: "arm-bow", placeholder: ")", artPending: true }, { key: "arm-sword", placeholder: "†", artPending: true },
    { key: "arm-axe", placeholder: "ᚠ", artPending: true }, { key: "arm-pike", placeholder: "↑", artPending: true },
  ] }],
};
export const PICK_KEYS: Record<string, string> = Object.fromEntries(BUILD_SHOP.items.map((i) => [i.hot!, i.key]));
/** N17: the Arm row's tile key per weapon ("arm-pike") and back. */
export const armKey = (w: Weapon) => `arm-${w}`;
export const armOf = (key: string): Weapon | null => (WEAPONS as readonly string[]).includes(key.slice(4)) && key.startsWith("arm-") ? key.slice(4) as Weapon : null;
/** "a" or "an" before a word ("an axe", "a pike"); the server's fang_village.article. */
export const article = (word: string) => ("aeiou".includes(word.charAt(0).toLowerCase()) && word ? "an" : "a");
/** The info slot's arm lines (fx "arm", to you only): s 0 the order ("Ada walks to the storehouse for a pike (20 wood)"),
 *  s 1 done ("Ada: pike"). `prices`: the static's "arms". */
export function armLine(e: { n?: string; w?: string; s?: number; r?: number }, prices?: Record<string, Record<string, number>>): string | null {
  if (!e.n || !e.w) return null;
  if (!e.s && e.r) return `${e.n} walks to the storehouse for ${article(e.w)} ${e.w} from the forge's rack`; // VS: made, so no price
  return e.s ? `${e.n}: ${e.w}` : `${e.n} walks to the storehouse for ${article(e.w)} ${e.w} (${costLine(prices?.[e.w])})`;
}

/** The command bar's orders (key, label, what it does). Never W/A/S/D (movement), B (Build), R (turn), Esc. */
export const ORDERS = [
  { key: "follow", hot: "F", label: "Follow", desc: "the selected villagers follow you (click one or drag a box to select); none selected: the one under the cursor; Shift+F: everyone near you, soldiers too" },
  { key: "gather", hot: "G", label: "Gather", desc: "the selected workers gather what you click next (trees, quarry, river, bushes) until told otherwise; none selected: a worker who follows you gathers what you stand by" },
  { key: "build", hot: "E", label: "Build sites", desc: "the selected workers build the site you click next, then the next one near it; none selected: a worker who follows you builds the nearest site" },
  { key: "hunt", hot: "T", label: "Hunt", desc: "the selected workers hunt the deer herd you click next (12 food an animal; a herd hunted out never comes back)" },
  { key: "guard", hot: "Y", label: "Guard", desc: "the selected villagers guard the spot you click next (a bowman by a watchtower climbs it)" },
  { key: "repair", hot: "V", label: "Repair", desc: "the selected workers mend what is damaged, the worst first, until told otherwise, at most half the price of new; V with the cursor over a building: that one first. At night only in good light, and slower" },
  { key: "teardown", hot: "K", label: "Tear down", desc: "the selected workers take down the building you click next: one you placed (or a player who left placed), never the last storehouse; half its build time, half its materials back" },
  { key: "hold", hot: "H", label: "Unfollow", desc: "the selected followers leave you (none selected: all of them), back to their work or standing where they are" },
  { key: "ring", hot: "Q", label: "Ring bell", desc: "ring the alarm bell you stand by: every villager hears it" },
  { key: "burn", hot: "I", label: "Burn nest", desc: "by day at a nest's entrance: 20 wood and 20 s standing still; a vampire inside is in the sun" },
] as const;
/** Nobody picked and nobody under the cursor: F asks who. */
export const FOLLOW_WHO = "Who should follow? Click a villager first, or point at one and press F";
/** At dusk and night, with a finished gate, it takes Burn nest's place on the bar (nests burn by day only). */
export const LOCK_KEY = "l";
export const lockTile = (locked: boolean) => ({ key: "lock", hot: "L", label: locked ? "Open gates" : "Lock gates",
  desc: locked ? "the gates are locked: open them, so villagers go out on orders again (they open by themselves at dawn)"
    : "lock the gates for the night: every villager comes in and stays till dawn; you and whoever follows you still pass" });
export const lockShown = (phase: string, rows: readonly { kind: string; stage: number }[]) =>
  (phase === "dusk" || phase === "night") && rows.some((r) => r.kind === "gate" && r.stage >= 3);
export const lockLine = (locked: boolean) => (locked ? "The gates are locked: everyone comes in and stays" : "The gates are open");
/** VS step 20: while villagers are picked, Ring bell's and Burn nest's places on the bar hold these two (both keep their
 *  keys); Work the forge only once a finished forge is known. Neither key moves anybody. */
export const PICKED_ORDERS = [
  { key: "free", hot: "Z", label: "Free", desc: "the picked villagers go back to the village's own work and keep their skills; the number: how many of them it frees" },
  { key: "forge", hot: "C", label: "Work the forge", desc: "one picked worker works the forge until told otherwise: it makes the village's weapons for less (or click the forge). Nobody picked: C chooses what it makes" },
] as const;
export const ORDER_KEYS: Record<string, string> = Object.fromEntries(ORDERS.map((o) => [o.hot.toLowerCase(), o.key]));

export type Stock = Record<"food" | "water" | "wood" | "stone", number>;
/** `rep`: how many damaged buildings the village knows of, `mend`: how many villagers have the Repair order (RP).
 *  The human view's "r": [food, water, wood, stone, villagers alive, cap, settlers, hungry, people, a settler's price
 *  now in food, in water]. An older server sends the first 9: no `price`. */
export interface Village { stock: Stock; alive: number; cap: number; settlers: number; hungry: number; people: number; rep?: number; mend?: number; price?: { food: number; water: number } }
export function villageOf(r: readonly number[] | undefined): Village | null {
  if (!r || r.length < 9) return null;
  return { stock: { food: r[0], water: r[1], wood: r[2], stone: r[3] }, alive: r[4], cap: r[5], settlers: r[6], hungry: r[7], people: r[8],
    ...(r[9] > 0 && r[10] > 0 ? { price: { food: r[9], water: r[10] } } : {}) };
}

/** A settler's price now (cheaper below the starting size): the view's, else the static's base price. */
export const settlerCost = (st: any, v: Village | null): Record<string, number> => v?.price ?? st?.settler ?? {};
const settlerCheap = (st: any, v: Village | null) => Object.entries(settlerCost(st, v)).some(([k, n]) => n < (st?.settler?.[k] ?? 0));

/** "10 wood", "30 wood + 10 stone". */
export const costLine = (c: Record<string, number> | undefined) => Object.entries(c ?? {}).map(([k, v]) => `${v} ${k}`).join(" + ");
const afford = (c: Record<string, number> | undefined, s: Stock) => Object.entries(c ?? {}).every(([k, v]) => (s as any)[k] >= v);
/** What the stock is short of a cost, per good (step 6b grey-out): [["wood", 3]] = 3 wood missing. */
export function shortfall(c: Record<string, number> | undefined, s: Stock): [string, number][] {
  return Object.entries(c ?? {}).filter(([k, v]) => ((s as any)[k] ?? 0) < v).map(([k, v]) => [k, v - ((s as any)[k] ?? 0)]);
}

/** N17 / WS1: what an Arm click for `cost` is short of, counting the refund `back` of your newest follower's pending
 *  order (a second click replaces it: its price comes back in the same act). The server's arm_act rule exactly
 *  (mirrored case by case in test_fang_weapons.test_arm_shortfall_mirrors_the_client); the old weapon of a soldier
 *  who swaps is refunded at the storehouse, not at the click, so it does not count here. */
export function armShortfall(cost: Record<string, number> | undefined, s: Stock, back?: Record<string, number> | null): [string, number][] {
  const have = (k: string) => ((s as any)[k] ?? 0) + (back?.[k] ?? 0);
  return Object.entries(cost ?? {}).filter(([k, n]) => have(k) < n).map(([k, n]) => [k, n - have(k)]);
}

/** The same where the tooltip is too narrow for ABOUT's line (it is one line, never wrapped): phones, held upright (292 px of
 *  text at 360) or sideways (570). What a forge gives by where it stands is there before it is placed. */
export const ABOUT_BRIEF: Record<string, string> = { forge: "Weapons cost less; 25% faster near the centre." };
export const briefly = (items: ShopItem[]) => items.map((i) => (ABOUT_BRIEF[i.key] ? { ...i, about: ABOUT_BRIEF[i.key] } : i));
/** Is a Build popover of `width` px (0: not laid out yet) too narrow for the longest ABOUT, 753 px of text and 46 of frame? */
export const tightShop = (width: number) => width > 0 && width < 820;

/** An Arm tile's last tooltip line: who takes the weapon, and where. */
const ARM_FOOT = "Click: that follower takes it at a storehouse";
/** A good's frame in the Build atlas (its tile price and the top bar's counters use the same icons). */
export const STOCK_FRAME: Record<string, string> = { food: "food", water: "water", wood: "fang-wood", stone: "fang-stone" };

/** `rack`: what lies ready in the village's forge (VS): an Arm click takes it first, for nothing.
 *  The Build popover's cells: each one's cost as text (shop.cost is a single number, so `unit` carries the rest). */
export function buildItems(st: any, v: Village | null, pending?: string | null, rack?: Partial<Record<string, number>> | null): ShopItem[] {
  const s = v?.stock ?? { food: 0, water: 0, wood: 0, stone: 0 };
  const cost = (k: string): Record<string, number> =>
    k === "settler" ? settlerCost(st, v) : k === "upgrade" ? { stone: st?.upgrade?.wall?.[0] ?? 15 } : st?.cost?.[k] ?? {};
  const arms = (BUILD_SHOP.groups ?? []).flatMap((g) => g.items).map((i) => {
    const c: Record<string, number> = st?.arms?.[armOf(i.key) ?? ""] ?? {};
    const short = armShortfall(c, s, pending ? st?.arms?.[pending] : null), poor = short.length > 0; // the pending order's refund counts
    const ready = rack?.[armOf(i.key) ?? ""] ?? 0;
    if (ready > 0) return { key: i.key, label: LABEL[i.key], level: 0, max: 1, badge: "", cost: 0, mark: `${ready} ready`, price: `nothing, ${ready} ready on the forge's rack`, poor: false,
      about: ABOUT[i.key], foot: ARM_FOOT } as ShopItem; // VS: a made one is free
    return {
      key: i.key, label: LABEL[i.key], level: 0, max: 1, badge: "", cost: 0, price: costLine(c), poor,
      parts: poor ? short.map(([k, n]) => ({ n: -n, key: STOCK_FRAME[k] ?? k })) : Object.entries(c).map(([k, n]) => ({ n, key: STOCK_FRAME[k] ?? k })),
      about: ABOUT[i.key], foot: ARM_FOOT,
    } as ShopItem;
  });
  return [...BUILD_SHOP.items.map((i) => {
    const c = cost(i.key);
    const full = i.key === "settler" && !!v && v.alive + v.settlers >= v.cap;
    const short = shortfall(c, s), poor = !afford(c, s);
    // a tile the stock can't pay is greyed with the shortfall in its price strip (step 6b: "-3" + the wood icon); the
    // tooltip keeps the whole cost
    return {
      key: i.key, hot: i.hot, label: LABEL[i.key], level: 0, max: 1, badge: "", cost: 0, price: costLine(c), poor,
      parts: poor ? short.map(([k, n]) => ({ n: -n, key: STOCK_FRAME[k] ?? k })) : Object.entries(c).map(([k, n]) => ({ n, key: STOCK_FRAME[k] ?? k })),
      about: ABOUT[i.key] + (i.key === "settler" && settlerCheap(st, v) ? " Cheaper while the village is below its starting size." : ""), full, fullText: full ? "The village is full (villager cap)" : undefined,
    };
  }), ...arms];
}

/** The top bar's stock counters, after the clock and your health (6 slots in all). Keys are the game's own so they
 *  stay in this order (hudLogic.RESOURCE_ORDER would pull wood/stone first). Icons are the artist's frames from the
 *  Build atlas (public/sprites/of-fire-and-fang-build/shop.json, frames food, water, fang-wood, fang-stone) at
 *  STOCK_ICON px; until the atlas is in, the slot shows no icon (never emoji). */
export const STOCK_KEYS = ["food", "water", "fang-wood", "fang-stone"] as const;
export const STOCK_ICON = 24; // art-director DM14: 24 px in the top bar
/** The atlas group the top bar's stock icons come from (shop.loadGroupAtlas). */
export const STOCK_ATLAS: ShopGroup = { title: "Stock", atlas: "shop", items: STOCK_KEYS.map((key) => ({ key, placeholder: key.replace("fang-", "")[0].toUpperCase() })) };
export function stockCounters(v: Village, atlas?: Atlas | null): Resource[] {
  const s = v.stock;
  const sprite = (k: string) => {
    const f = atlas?.frames[k];
    if (!atlas || !f) return undefined;
    const c = spriteCss(atlas, f, STOCK_ICON);
    return { image: atlas.image, size: c.size, pos: c.pos };
  };
  return ([
    ["food", s.food, `Food: ${s.food} · everyone eats 2 at dawn`],
    ["water", s.water, `Water: ${s.water} · everyone drinks 2 at dawn`],
    ["fang-wood", s.wood, `Wood: ${s.wood} · buildings, torches burn it at dusk`],
    ["fang-stone", s.stone, `Stone: ${s.stone} · towers, braziers, stone upgrades`],
  ] as const).map(([key, value, title]) => ({ key, icon: "", value, title, sprite: sprite(key) }));
}

/** Step 7 (owner 5da1c411: "it says no workers follow me. 4 workers are actually following me"): the follower count
 *  names its workers and soldiers (the server's `fw`: own worker followers), so a soldiers-only group reads as such. */
export function followLine(n: number, workers?: number): string {
  if (workers === undefined || n === 0) return `${n}`;
  const w = Math.min(workers, n), s = n - w;
  const part = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;
  return w && s ? `${part(w, "worker")}, ${part(s, "soldier")}` : w ? part(w, "worker") : part(s, "soldier");
}

/** The villager row's extra while something is known to be damaged: ", 3 to repair, 1 on it" (RP item 7: the count
 *  has a place with no villager picked). */
export const repairCount = (n: number, on: number) => (n > 0 ? `, ${n} to repair${on ? `, ${on} on it` : ""}` : "");
/** One line for the bottom panel's status rows: villagers, the cap, settlers coming, your followers (6c), hungry. */
export function villageRows(v: Village, followers?: number, workers?: number): [string, string][] {
  const rows: [string, string][] = [["Villagers", `${v.alive}/${v.cap}${v.settlers ? ` (+${v.settlers} at dawn)` : ""}${repairCount(v.rep ?? 0, v.mend ?? 0)}`]];
  if (followers !== undefined) rows.push(["Following you", followLine(followers, workers)]);
  if (v.hungry) rows.push(["Hungry", `${v.hungry}: feed them by dawn or they starve`]);
  return rows;
}

/**
 * The first-match hints (HUD hint slot, never over the view): day 1 water, wood, a wall; at dusk torches; at night
 * the bell. Each shows until its goal is met or its phase is over; `null` = no hint now. Only for the humans.
 */
export interface HintState {
  day: number; phase: string; v: Village; built: Record<string, number>; litTorches: number;
  // first 10 minutes H5-H8: the torches the village started with (H5 asks for one more), the planned ring's segments
  // (static ring_n; H8 is skipped when unknown) and whether the dusk warning has begun (H8 shows until then)
  torch0?: number; ringN?: number; dusk60?: boolean;
  /** TP item 10: the plan in force has its own tips (fangPlan.planTip): they take the place of the wall, torch, tower, bell and
   *  ring ones. Undefined: no plan known (an older server), the old tips. */
  plan?: string | null;
}
export function firstHint(h: HintState): string | null {
  const { day, phase, v, built } = h;
  if (day > 1 && phase !== "dusk" && phase !== "night") return null;
  if (phase === "day" || phase === "dawn") {
    const need = 2 * v.people;
    if (v.stock.water < need) return `Day 1: send workers to the river (G by the water): ${v.stock.water}/${need} water for dawn`;
    if (v.stock.food < need) return `Day 1: pick berries (G by a bush) or hunt deer (T by a herd): ${v.stock.food}/${need} food for dawn`;
    if (h.plan !== undefined && (v.stock.wood >= 60 || built.wall)) return day > 1 ? null : h.plan;
    if (h.plan !== undefined) return "Day 1: chop wood (G by the trees)"; // the plan says what for
    if (v.stock.wood < 60 && !built.wall) return "Day 1: chop wood (G by the trees), then build walls (B)";
    if (!built.wall) return "Day 1: build a wall (B, then click near your hero)";
    // first 10 minutes item 5: after the wall, one tip each (a built step is skipped), then the ring until dusk - 60
    if (day > 1) return null;
    if ((built.torch ?? 0) <= (h.torch0 ?? 0)) return "Light the night: build a torch at the wall (B, 4). Inside the light your archers see vampires";
    if (!built.tower) return "A watchtower (B, 5) puts a soldier's bow 8 m up: 30 m range. Needs 10 stone (G at the quarry)";
    if (!built.bell) return "An alarm bell (B, 6) calls everyone when a vampire is seen";
    const k = (built.wall ?? 0) + (built.gate ?? 0);
    if (h.ringN && k < h.ringN && !h.dusk60) return `Close the ring: ${k} of ${h.ringN} walls. Gaps let beasts in`;
    return null;
  }
  if (phase === "dusk") return h.litTorches < 10 ? "Dusk: torches keep the vampires off: build more (B, 4) and keep wood for them" : null;
  if (phase === "night") return built.bell ? "Night: Q by the bell rings the alarm; soldiers shoot what the light shows" : "Night: an alarm bell (B, 6) warns everyone when a vampire is seen";
  return null;
}

/** A building row from the static: [bid, kind, x0, y0, x1, y1, stone, stage 0..3, hp%, f, owner's hero uid, solid, sabotaged]
 *  (step 6b: f 0-3 the facing, owner 0 = nobody's, solid 0 = a ghost site: no nav block, no shade; RP: sabotaged 1 = a
 *  gate's bar broken or a brazier torn down). */
export interface BuildingRow {
  bid: number; kind: Kind; x0: number; y0: number; x1: number; y1: number; stone: boolean; stage: number; hp: number;
  f?: number; owner?: number; solid?: boolean; sab?: boolean;
}
export function buildingRows(list: readonly (readonly number[])[] | undefined): BuildingRow[] {
  return (list ?? []).filter((r) => r.length >= 9 && KINDS[r[1]]).map((r) => ({
    bid: r[0], kind: KINDS[r[1]], x0: r[2], y0: r[3], x1: r[4], y1: r[5], stone: !!r[6], stage: r[7], hp: r[8],
    f: r.length > 9 ? r[9] : r[4] - r[2] >= r[5] - r[3] ? 0 : 1, owner: r[10] ?? 0, solid: r.length > 11 ? !!r[11] : true, ...(r[12] ? { sab: true } : {}),
  }));
}
/** The facing of a row (f, or from its footprint for an old row). */
export const facingOf = (b: { x0: number; y0: number; x1: number; y1: number; f?: number }) =>
  b.f ?? (b.x1 - b.x0 >= b.y1 - b.y0 ? 0 : 1);
/** Along x: the footprint is wider than deep (walls, gates); square ones count as along x. */
export const alongX = (b: { x0: number; y0: number; x1: number; y1: number }) => b.x1 - b.x0 >= b.y1 - b.y0;

/** fang_village.footprint: the nav rect of `kind` centred near x, y, snapped to whole cells of the play grid. */
export function footprint(kind: Kind, x: number, y: number, along: boolean, grid: { cell: number; play: number[] }) {
  const [w, d] = along ? FOOT[kind] : [FOOT[kind][1], FOOT[kind][0]];
  const c = grid.cell, ox = grid.play[0], oy = grid.play[1];
  const pyRound = (v: number) => { const r = Math.round(v); return Math.abs(v % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r; }; // Python's round()
  const i0 = pyRound((x - ox) / c - w / 2), j0 = pyRound((y - oy) / c - d / 2);
  return { x0: ox + i0 * c, y0: oy + j0 * c, x1: ox + (i0 + w) * c, y1: oy + (j0 + d) * c };
}

/** The server's shade box on a footprint (fang_village.shade_box, art 5.3): centred, w along the long side. */
export function boxOn(kind: Kind, f: { x0: number; y0: number; x1: number; y1: number }): [number, number, number, number, number] | null {
  const b = BOX[kind];
  if (!b) return null;
  const cx = (f.x0 + f.x1) / 2, cy = (f.y0 + f.y1) / 2, [w, d] = alongX(f) ? [b[0], b[1]] : [b[1], b[0]];
  return [cx - w / 2, cy - d / 2, cx + w / 2, cy + d / 2, b[2]];
}

/** What the unit is doing, from its view state (fang_village: 10+k carrying, 20+k working, 7 building, 8 shooting;
 *  k = 0 wood, 1 stone, 2 water, 3 berries, 4 meat). */
export const LOADS = ["wood", "stone", "water", "berries", "meat"] as const;
export const WORK_CLIP = ["chop", "mine", "fill", "pick", "butcher"] as const;

/** The nearest building of a kind to a point (the stone upgrade's target: the nearest wall or gate). */
export function nearest(rows: BuildingRow[], x: number, y: number, kinds: readonly string[], within = Infinity): BuildingRow | null {
  let best: BuildingRow | null = null, bd = within;
  for (const b of rows) {
    if (!kinds.includes(b.kind)) continue;
    const d = Math.hypot((b.x0 + b.x1) / 2 - x, (b.y0 + b.y1) / 2 - y);
    if (d <= bd) { bd = d; best = b; }
  }
  return best;
}

/** F's target (step 6c): the worker or soldier under the cursor (within `r` m of the ground point), nearest first;
 *  null = none (the server then takes the nearest free one). Workers and soldiers are human-side units only. */
export function villagerAt(units: readonly { uid: number; kind: number; x: number; y: number }[], x: number, y: number, r = 1.5,
  drawn: ((uid: number) => { ox: number; oy: number } | null) | null = null): number | null {
  let best: number | null = null, bd = r;
  for (const u of units) {
    if (u.kind !== KIND.villager && u.kind !== KIND.soldier) continue;
    const o = drawn?.(u.uid); // F4 (cto): hit-test where it is drawn (a chopper at its trunk), not its server spot
    const d = Math.hypot(u.x + (o?.ox ?? 0) - x, u.y + (o?.oy ?? 0) - y);
    if (d <= bd) { best = u.uid; bd = d; }
  }
  return best;
}

/** The `follow` act (cto FO1): Shift+F = everyone near you (`all`), else the villager under the cursor. Null: nobody was
 *  chosen, so nobody comes (owner 2026-12-31: "a command directed to a unit"). */
export function followAct(shift: boolean, v: number | null): Record<string, unknown> | null {
  if (shift) return { t: "order", o: "follow", all: true };
  return v === null ? null : { t: "order", o: "follow", v };
}

/** Dusk start (game-designer 6c): how many of your followers stand outside every lit pool (the HUD hint slot). */
export const darkFollowersLine = (n: number) => `${n} of your followers ${n === 1 ? "is" : "are"} outside the light`;
/** Step 11 item 7 (dusk start): villagers you sent out with a night order who stand in the dark (the HUD hint slot). */
export const sentOutLine = (o: number) => `${o} sent out at night ${o === 1 ? "is" : "are"} outside the light`;
/** The dusk line: the follower count joined by the night-sent count (either may be 0). */
export const duskDarkLine = (n: number, o: number): string | null =>
  [n ? darkFollowersLine(n) : "", o ? sentOutLine(o) : ""].filter(Boolean).join("; ") || null;
