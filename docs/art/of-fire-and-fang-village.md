# Of Fire and Fang: the Village popover (art brief, step 33)

Art-director, 2026-12-26. For game-dev, step ST4 (33). Rules and words: "Numbers (ST)" item 6 in [the plan](../arcade/of-fire-and-fang.md). Look: [arcade-hud.md](arcade-hud.md),
[arcade-shop.md](arcade-shop.md). **No new art.** Everything comes from the atlas `of-fire-and-fang-build` and the `.shop` styles the forge popover uses.

**In one line:** ten quiet lines, of which only the ones you set are bright.

## 1. The button

- The twelve command tiles are all taken (6 x 2; 4 x 3 on an upright phone). So the button is not a 13th tile, and no tile shrinks or moves for it.
- **Place, from 700 px wide:** the empty bottom of the status box (left column), its full inner width (240 px), drawn **38 px high** on the box's bottom edge. Its touch area is 44 px: the
  other 6 px reach down into the panel's empty edge. The rows above keep their place: title, hint line and five rows (today's five skill bars) just fit over it.
  It stays there with villagers picked, and for a fallen player.
- If a state ever needs a sixth row, two are merged. The button never moves and the box never grows.
- **Look:** the command tiles' stone and iron rim, lying down: `ord-village` at 32 px on the left, "Village" beside it in the tiles' lettering, "U" top right as on a tile. Popover open: the tile's `on` look.
  No count, badge, dot or glow on it, ever, also when a target is stuck.
- **Upright phones (below 700 px, the 4 x 3 tiles):** the status box is only 84 px high there, so the button is not in it. Instead:
  - **Living hero:** the **Build** popover's head carries a "Village" button between its title and the close button, in the style of the "Build" and "Arm" buttons it has on a phone held sideways, touch area 44 px high.
    It shuts Build and opens Village in the same place. Two taps in all. Nothing leads back: the Build tile does that.
  - **Fallen hero:** the Build popover is closed to them (they can't build), but targets stay open (ST-R1, R14). So the **Build tile becomes the Village tile** while they are fallen: same place, `ord-village` at 28 px, name "Village";
    one tap opens and shuts the popover. No other tile changes. Back on their feet it is Build again; an open Village popover stays open. From 700 px up the Build tile never changes, since the button is in the status box.
- Hidden without `tg`, and for vampires and watchers: then status box, Build popover and Build tile are as today.

## 2. A row

44 px high at every size, so no row changes height when a reason comes or goes. From left to right:

| Part | Size | Look |
|---|---|---|
| Picture | 32 px, cut to its content | the atlas frame below, on the bare stone, no cell or frame round it |
| Name | first line, serif 14 px bold | bone |
| Number | same line, right-aligned before the buttons, 14 px, tabular | "3 of 4": the target bone and bold, "3 of" dim |
| Reason | second line, under the name, 12 px sans | only while short; else empty. The name does not move up or down for it |
| Minus, plus | 44 x 44 px each, touching | small stone blocks in iron rims, a bold minus and plus of 16 px; hover brass rim, as a shop cell |

| Row | Frame | Row | Frame |
|---|---|---|---|
| Lights | `brazier` (a torch is a hair at 32 px) | Food | `food` |
| Bows | `arm-bow` | Water | `water` |
| Swords | `arm-sword` | Wood | `fang-wood` |
| Axes | `arm-axe` | Stone | `fang-stone` |
| Pikes | `arm-pike` | Village size | `portrait-worker` |

- **Lights** has no plus and minus. In their 88 px stands one switch of two halves, "Off" and "On": the half that holds is pressed in with a brass rim, the other plain. The whole switch is one button.
  Its number is lit of all known, "5 of 6". The server sends only the first; if the page can't know the second, write "5 lit" rather than a wrong total.
- No bars, percentages, ticks, arrows, prices or sums. A price is not shown: "not enough wood" says what matters.

## 3. Calm

- **Off:** picture grey and at half strength (the shop's `off` filter), name dim, a dash for the number, no "now". Minus is there but dead: no rim, sign barely visible, so plus never moves. **Plus is the only
  lively thing in an off row.** Stock and people are in the HUD already; don't repeat them here.
- **Set and met:** picture in colour, name and number bright, second line empty. Nothing says "done".
- **Set and short:** the same, plus the reason. "On it", "the forge is making them" and "waits for dawn" in dim bone: all is well. So are "saving food / water for a settler" and "keeping food for dawn". The others in brass (`--hud-brass-hi`): something is missing.
  Never red, never blinking. The words carry it; the colour only helps.
- **A change** by you or a teammate: the number is simply the new one. No flash, no name in the row; the message column says who.
- At the most: plus goes dead like the minus.
- **Groups:** lights / soldiers / stores / village size, parted by one dark hairline (`--hud-iron`). No headings: "Bows" and "Food" need none.
- **Head:** "Village (U)", on the right "To spare: 5" in 12 px sans, then the close button.
- **Foot:** one dim line of 20 px in place of the 84 px tooltip strip. It gives the order rule:
  two columns "Lights first, then soldiers, stores, village size"; one column "First at the top".
  While nothing is set it says "Set a number, the village keeps it" instead. Hovering changes nothing down there, and no row has a tooltip.
- Same place and size whatever is set.

**First look, nothing set:** ten grey pictures, ten dim names with a dash, ten bright pluses, Lights on "Off". No numbers but the free villagers. The foot says "Set a number, the village keeps it".

## 4. Three sizes

| Window | Shape | Where |
|---|---|---|
| **1280 x 800** and up | two columns of five, 640 px wide, about 300 high. Left: Lights, Bows, Swords, Axes, Pikes. Right: Food, Water, Wood, Stone, Village size | centred, 8 px above the bottom panel, as the forge's |
| **390 wide**, upright | one column of ten, 370 px wide, about 520 high | same; between top bar and bottom panel |
| **844 x 390** | the same two columns, 720 px wide, about 280 high: the foot line moves up into the head, between title and free villagers | see below |

- Down the left column, then the right, is the order of item 2 in the plan.
- **844 x 390:** only 108 px of view lie between top bar and panel, too little for any list. While open, the popover stands on the window's **bottom edge**, 6 px up and flush left, over the status box and the command
  tiles. The site header, the top bar and the message column on the right stay in sight, so a danger line is still read. Nobody gives an order while setting numbers; closing brings the tiles back. The panel itself doesn't move or resize.
  This is for windows too low for the normal place (fewer than 310 px between top bar and panel) and wide enough for two columns.
- **The Build and forge popovers do the same** where the play view has no room for them, even in one row (844 x 390 under the site's header, 740 x 360 with or without it): bottom edge, title, a close button to tap, every section at once, no tooltip strip (`shopLogic.edgeLayout`, `fangVillage.edgeWidth`). Before that their top went off the window. Upright phones, larger windows and other games' shops keep their place.
- **Upright phones with less height** (browser bars, about 660): the list scrolls, head and foot stay. Cut it so that a half row shows at the lower edge. A swipe that begins on a button scrolls and doesn't press.
- It never covers the site header or the top bar.
- Opened by U or its button (section 1); closed by U, the button, the close button or Esc. Where it covers its own button, the close button does it: 44 x 44 px to the thumb there and on 390, whatever its drawn size.

## 5. Shots for the review

Local build, real game page. 1280 x 800, 844 x 390 and 390 x 844 each, unless said.

1. Nothing set, the first look. The same with the popover closed: the button in the status box; at 390 the Build popover with its "Village" button.
2. **Mixed:** lights on, bows 3 of 4 "no free villager", pikes met, food 60 short "on it", stone "nothing left to gather", five rows off.
3. **Worst case:** all ten set and short, the longest reasons, three-figure numbers ("340 of 400", Village size "58 of 60").
4. Every reason text once in a row, 390 wide.
5. One row at its most, one just switched off, a button hovered and one held down (1280).
6. 390 x 660: list at the top and scrolled to the end.
7. The button with villagers picked (skill rows showing), with the plan's progress row, and for a fallen player. At 390 for a fallen player: the tile, and the popover it opens.
8. Shots 1 and 2 in grey.
9. The game before and after opening, laid over each other: the HUD in the same pixels.

## 6. Done means

1. First look: only the pluses and the Lights switch stand out. A new player says what a plus does without help.
2. In shot 2 the five set rows are found at a glance, and the two stuck ones among them, in grey too.
3. All ten rows are in the plan's order, each with the right picture, all pictures whole and named right at 32 px. No emoji, letter or stand-in.
4. Name, number and reason never touch, wrap or get cut, in shots 3 and 4 at every size.
5. Rows, plus and minus stand in the same place in shots 1, 2 and 3: nothing shifts when a row is set, met or stuck.
6. Every button is at least 44 x 44 px, and all ten rows can be reached at every size; on 390 x 660 it shows that there is more below.
7. Site header and top bar are free at every size; at 844 x 390 the message column too. Closed, nothing of it is over the view.
8. The HUD keeps its size, and no command tile moved, shrank or lost its label. The Village button is whole at every size and covers no row of the status box.
   At 390 a living player gets there from the Build popover in two taps, a fallen one from the Build tile's place in one.
9. No red, bar, badge, glow, blinking or heading. At most three kinds of text in a row: name, number, reason.
10. It looks like the forge popover's sister: same slab, rim, rivets, head and lettering.
11. A vampire, a watcher and a page without `tg` see neither button nor popover, and no gap where the button would be.

## 7. Not in this step

The Build and forge popovers got their own low shape at 844 x 390 in step 28. They keep it.
