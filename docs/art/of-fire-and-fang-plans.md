# Of Fire and Fang: town plans, art brief (step 25)

Owner 2026-12-25: "the bots don't build in continuous walls. they build so that walls are parallel and don't connect. my hope is that the
"town plans" fix this". Rules: `docs/arcade/of-fire-and-fang.md` "Town plans", "Numbers (TP)", "Layouts built", step 25. Budgets:
`docs/tech/of-fire-and-fang.md` TP-R1, R4, R8, R22, R23. Style, timber and stone: `docs/art/of-fire-and-fang.md` 5.3; looks per state: `-repairs.md`.
No new downloads: everything is built from the building kit and its CC0 photo textures already in the game.

**Order: section 1 first, and it ships as soon as it passes.** The rest never holds it up.

## 1. Joined walls (ship first)

**Goal:** from the game camera a finished wall is one unbroken line. No ground is seen through it at a turn, and nobody can point at where a piece ends.

There are two kinds of opening. The second is the one the owner described, and it is in every bot town today.

| Opening | Where | Size today | Join |
|---|---|---|---|
| **Corner** (L or T): a piece ends against the side of another | plans, today's bot ring, hand-placed | 0.70 m between the boxes; 0.84 m to the logs of a wood wall, 0.80 m to a wood gate post | the ending piece runs on to the other |
| **Step**: two pieces side by side, one row (2 m) apart, overlapping by one cell | today's bot ring (4 at 1v1, 13 at 3v3, 18 at 6v6) and hand-placed; never in a plan | 1.4 m between the boxes, 1.7 m log to log | a short cross wall from one to the other, on the middle of the shared cell edge |

**When there is a join**
- Corner: look at the one cell straight past each end of a wall or gate. If a wall or gate stands in it crosswise, that end gets a join. So a piece has at most two, and each opening exactly one.
- Step: only where the two overlap by exactly one cell. It belongs to the piece with the lower id. Two pieces fully side by side are a double wall somebody chose: no join.
- Pieces that touch only at a cell's tip (diagonally) get none: a body cannot be promised to be stopped there, so the look must not say so.
- None to a tower, storehouse, forge, rock or tree, none to rubble, to a footing (`site1`) or to a piece that side doesn't remember.
- Both pieces as that side last saw them. A join appears and goes with its neighbour's look, in the same frame. No animation.

**The look**
- **Wood:** the row simply goes on: 3 more logs at a corner, 5 to 6 at a step. Same thickness (0.30-0.35 m), tips, heights and spread as the wall, tight to the last log and to the
  other wall's logs (sunk 2-4 cm into them, never through to the far face). Both rails run on and end on the other wall's logs. No extra braces.
- **Stone:** the courses go on with the same plinth, coping height and texture size, running into the other wall's face. Coping lines meet at one height. A merlon on a step's middle; none on a corner
  (0.7 m is too short, and two would crowd). No flicker where faces meet: overlap, never two faces in one plane.
- **Material = the ending piece's tier** (step: the lower id's). Wood against stone: the last log stands tight against the stone. Stone against wood: the courses run up to the
  logs. No pier, no post, no third material: a mended village looks just like that.
- **No two alike:** turn the log order per join (from the building's id), so four corners don't show the same three tips.

**States.** The join takes the **worse** of the two looks; site heights before damage.

| The lower of the two | Wood join | Stone join |
|---|---|---|
| site, half up (`site2`) | logs cut flat at the site's height, one rail | courses to the site's height, no coping |
| rising (stage 2) | the finished join, squashed with the building (0.75) | same |
| whole | as above | as above |
| battered | one log snapped 0.6 m under its tip, pale | one coping corner chipped, pale |
| wrecked | one log snapped at 1.6-1.9 m, pale; upper rail broken | coping gone, top course broken in one step, lowest point 1.9 m |

- **A join never opens.** Whatever the state, it is shut from the ground to at least 1.5 m: the server lets nobody through. No log on the ground, no chips: the pieces beside it have those.

**Gates**
- Gate ends against a wall: from the gate post to the wall in the gate's own tier (logs or courses, not planks), to wall height. The lintel's end and the capstone stay visible.
- Something ends against a **gate's** side, or steps onto one: its line hits the leaf 1 m in, not the post. The join then goes to the **nearer post** and stops there. **No slanting join** (cto, 2026-12-26):
  only a short return, which turns inside the wall's own cell and enters the gate's cell within 0.45 m of the gate's end. A step onto a gate stands at that end, straight.
  It never touches a leaf when shut. An opening leaf may pass through a wall somebody put in its way, as it does today; the plans never do that.
- **Gate against gate, none:** humans walk from one gate's cell into the other's, so that opening stays open to see (`test_fang_joins.py`).
- The bar, hinges and "broken bar" look stay readable and unchanged.

**What the cto requires (TP-R4, 2026-12-26; decides over the text above):**

**Walls join, as drawn: corners and steps. None between two gates.** A corner leaves 0.70 m between the server's boxes. A step (two parallel pieces one row apart, overlapping by exactly one cell; today's bot rings and hand-placed walls, never a plan) leaves 1.40 m.
- **Looks only.** The server already stops walking, sight, arrows and blows there (whole 2 m cells). It gets no join box. Sun still falls through the gap, and the drawn shade shows that; looked at again in step 36.
- **Where:** only between two walls or gates that are both `solid` in the viewer's static and share a cell edge. None to rubble, a footing, a piece not remembered, or one touching only at a cell's tip. Inside a gate's cells a join stays within 0.45 m of the gate's end and never touches a shut leaf.
- **What it knows:** presence, tier and state come from the viewer's **own** static (as that side last saw both pieces), never the truth. No new field on the wire.
- **Drawing:** in the not-casting batches (`:0`) under the owning building's id. No shadow, no new material. Shapes cached per look, at most 4 log orders. Worked out only when the rows change, through a cell map and not all pairs: <= 1 ms at 120 pieces, 0 a frame.
- **Cutaway (VS-R28 to R36):** a join has its owner's cut value from its first frame, and its own box in the "in the way" test: the owner and its joins fade together when any of their boxes is in the way. Still <= 0.1 ms a frame.
- **Budget:** corner <= 70 triangles, step <= 110, all joins <= 3k at 6v6. On `&hurt=1`: +0 calls, +0 in the shadow pass. In a small village at most 1 call more per material that has no `:0` batch yet. R5 holds.
- Client tests, on generic fixtures: (a) largest gap <= 0.02 m for corner and step, wall-wall and wall-gate, wood and stone, four turns and mirrored, every state; (b) every join of the three bot rings lies in cells the server blocks, or within 0.45 m of a gate's end; (c) a neighbour destroyed unseen keeps the join, seen as rubble drops it, an unknown site gives none; (d) hero behind a join only: owner and join fade, and a join that appears on a cut wall is cut; (e) casters and shadow triangles are the same with and without joins.
- Cutaway code (only on work/fang-vs when this was built; `VillageView.joinBoxes()` gives the boxes per owner bid and `slots()` lists the joins, the merge does the rest): `cutBoxes()` in fangBuildings.ts also returns one box per join with the owner's `bid`; `BuildingCut.update` in fangBuildingCut.ts fades a building when ANY of its boxes is in the way (today the last box would win); `slots()` lists the join parts so `setCut` reaches them.

**Oaks:** section 2. **Cutaway:** a join is cut with its building at the same height; the hollow log tops accepted in step 20 are fine.

**Technical, not negotiable**
- Existing not-casting batches (`:0`) under the owning building's id; no new material, no new draw call. If no `:0` batch of that material exists in a scene, a join would make one: count it.
- No shadow and no server box. Daylight on the ground at a corner therefore still shows the gap; accepted, since the shade must stay true for vampires.
- Triangles: corner <= 70, step <= 110, all joins <= 3k (today's 6v6 ring: 12 corners + 18 steps = 2.8k).
- Shapes are cached per look; only a changed piece and its neighbours are redone.

## 2. An oak in the wall line (S0 36 to 48)

Measured: at S0 40-48 an oak 1.1 m thick stands with its middle 0.5 m **outside** the south wall's line, so it fills the wall's outer half and sticks out 0.75 m toward the camera.
At S0 36-48 a thinner one (0.8 m) stands 0.6 m outside the east wall, at S0 36 right at the south-east corner. The other trees near the line stand clear of it.

- **It stays as it is: a wall built up against a tree.** People would do that. No tree moved, cut or thinned, no notch in the wall, no special piece, no bark collar.
- The wall and its join run behind the trunk without a break: at the south-east corner of S0 36 the join closes even though the trunk stands before it.
- Check only: no bark on the town side of the wall in any state; no coping, merlon or tip poking out through the trunk's outside; no flicker where they meet; when that piece is rubble the trunk stands on the ground, not in the air.
- If one of these fails, say which: the first remedy is the plan's cell (level-designer), not a new model.
- A bush in the line: the wall stands in it, leaves may show on both sides. Nothing to make.

## 3. Plan ghosts

**What they are:** the town marked out on the ground, as a builder would with pale cord. Not see-through buildings, not lights. The placement ghost (the real model, 45%) stays the only thing that stands up.

- **Flat on the ground**, 6 cm above it (at 5 cm a line dipped under a bump), following the slope. Lines **8 cm** wide (about 3.5 px at 1280x720, 2 px on a phone). Nothing rises: so nothing can hide a unit, a gate or the ground behind it.
- Drawn by depth: units, buildings, trunks, crowns and rocks cover them. Low grass may break a line up, not swallow a piece.
- Outlines lie on what will be drawn, not on the 2 m cells: a wall is a 4.0 x 0.6 m bar. Corner bars reach the other bar, so a planned wall already reads as one line.

| Kind | Outline (top view) | Told by |
|---|---|---|
| wall, wood | bar 4.0 x 0.6 | long, empty |
| wall, stone | same bar, 12 cm lines, three cross lines (four blocks) | heavier, blocks |
| gate, wood / stone | two squares for the posts (0.4 / 0.8 m), between them no bar but the two leaves standing half open, inward | the opening in the line, and which way is in |
| watchtower | square 3.0 x 3.0 with both diagonals (its braces) | biggest crossed square |
| brazier | octagon 1.2 m with three spokes (its legs) | round, spokes |
| torch | diamond 0.5 m, filled | a dot |
| bell | two filled 0.25 m squares 1.6 m apart, a line between them, a short stroke down from its middle | a "T" with feet |
| forge | square 3.5 x 3.5, one corner filled (the hearth), a short thick bar in the middle (the anvil) | a square with things in it |

- No circles: a ring on the ground means "selected" in this game.
- **Stone Ring's line is drawn as stone from the start,** though it goes up in wood first: that is how the plan is recognised in the first minutes. Firelight and Watchposts: wood. Firelight shows by its
  four octagons, Watchposts by the crossed squares standing alone outside the line.
- A piece that stands, in wood or stone, or has a building site on it, has no ghost. No second ghost for the later stone.

**Colour**
- Bone cord, one colour for all kinds. Never red, green, blue or orange: red is "can't build", orange is fire.
- A fixed step added to the ground's own colour on screen (`CORD_STEP`), a smaller one by moon, not see-through paint: paint at 55% / 40% measured 2.3 times the ground by moon and about 3 times in the shade at noon. In between it follows the scene's own day curve. An unlit material shines at night if left alone, and that is exactly what must not happen.
- Measured on the shots against the ground beside it: **1.4 to 2.2 times** as bright at noon, **1.3 to 1.9 times** by moon. As built (median): 1.43 at noon, 1.67 by moon, 1.57 in a torch's light; the next piece 1.63 and 1.92. Never brighter than ground lit by a torch. No glow, bloom, pulse, dashes that run, label or arrow.
- Torchlight doesn't light them; fine.
- **The next piece:** same colour, a step about 1.4 times as big, lines half as wide again. Still. It moves to the next piece when that one is begun. Once a piece of the wall line stands, both its open ends carry it.

**Technical:** one mesh, one unlit material, colour and opacity per corner point; no shadow, no depth write; at most 40 triangles a piece, 4k in all with 120 pieces; rebuilt only when the list changes. Humans only;
nothing about ghosts, size or layout in the vampires' client state or in the public files. The generic fixture used for the shots must not be one of the real layouts.

## 4. Plan pictures

Three square pictures, 256 x 256, WebP, **<= 60 KB each**, public files with a hash in the name. Drawn at 40 px in the desktop row and **24 px** on a phone.

- Rendered from the real building models, joins included, with the game's own ground, sky and light. One subject, filling at least 80% of the width. No text, border, number or person. No view from
  above, nothing that shows a size, a count or where a gate is.
- Told apart three times over: by shape, by brightness and by colour.

| Plan | Scene | At 24 px it is |
|---|---|---|
| **Stone Ring** | A stone wall's corner from outside, low and close, its two sides running off left and right; coping and merlons against a plain light sky. Clear morning. | a **light grey wedge**, broad |
| **Firelight** | Night. A burning brazier in front, left of the middle, its flame a third of the picture; behind it the palisade's tips lit warm, black above. | an **orange flame on black** |
| **Watchposts** | Last light. One watchtower alone on open ground, seen from below, with one torch burning at its foot; far behind it a low dark tree line. No wall anywhere, no bell. | a **tall dark tower on blue-grey**, one spark |

- Flames as the game draws them: no halo painted in, no lens flare.
- Test: all three at 24 px side by side on the popover's dark stone, then in grey. Named right in both.
- Loaded only when a human's vote panel opens; not in the game's first load.

## 5. Icons

Into the atlas `of-fire-and-fang-build` with the existing bake and light, 160 px frames, new frames after the old ones. Same hand as the Repair and Arm tiles.

| Icon | Picture | Not to be mistaken for |
|---|---|---|
| **Build the plan** (`ord-plan`) | the ghost's outline of a wall corner in bone, a mallet standing on it | Repair (the broken board); the wall tile |
| **Change plan** (`ord-propose`) | a sheet of parchment, curled at two ends, with a rectangle drawn on it; one arrow turning round its upper right | Upgrade |
| **Village** (`ord-village`, used in step 33) | three roofs behind a short piece of palisade, the storehouse's in the middle | the storehouse tile (one building) |

- Each must read at 24 px and at 48 px without its label, whole inside the tile (the clipped stone icon of step 20 is the warning).
- **Rebake the `forge` tile** from the present model: hammer-side view with the stand turned right and the short side wall, as passed in step 19. No other old frame changes by a pixel; show it with a difference
  picture. The atlas gets a new name; credits stay.

## 6. What may go live alone

| Part | In the live game | Where it shows | `review:` flag |
|---|---|---|---|
| Joined walls | **yes, at once**: bot rings and hand-built walls, both sides | Stronghold, "Of Fire and Fang", **Wall run**: new button **"Corners"** (below) | yes: "Walls now join up at corners and steps." |
| Forge tile | **yes**, with the walls or after. If the forge can't be built live yet, it is only a file nobody sees; then it goes along unseen | Build popover, once step 21 is live | no |
| Ghosts | no, until step 28 | Stronghold, new entry "Plan outlines": each kind once, wood and stone, plus "Next piece" | yes: "How planned buildings are marked on the ground." |
| Plan pictures | no, until step 28 | same entry, a "Pictures" button: at 40 and 24 px | yes: "The three town plans." |
| Icons | no button uses them | nowhere | no |

- **"Corners" on Wall run:** a small closed yard with four corners, one T, one step, a gate in a side, one gate ending against a wall and one side in the other material. The page's tier, state, time, Turn, Game camera and gate buttons work on it.
  It must be a made-up yard, not a real plan. The straight run stays.
- **Before the deploy:** one `&hurt=1` run a side, written down. **Over 82 draw calls: stop.** Then the lever in TP-R22 comes first: count, and show me the shadow between palisade logs before and after.
- "What's new" gets one line for the walls: "Town walls now join up at every corner." Nothing about ghosts, pictures or icons. Nobody waits for the owner's answer.

## 7. The shots

**From the game camera** (18 m, 48.6 degrees down, looking north, 1280x720), noon and moonlight unless said otherwise. Label each with size, side, state and time. Local build only.

Walls
1. Whole town, finished, in one picture each (camera raised as far as needed): **1v1, 3v3, 6v6** (S0 8, 24, 48), Stone Ring in stone and Firelight in wood. Noon.
2. The same six towns at game height: **south, east, north and west side**, each with its corners. Noon. Plus S0 8 by moon.
3. Today's bot ring at 1v1, 3v3 and 6v6, **before and after**, the same spots: the steps.
4. A sheet of single joins: corner in all four turns and mirrored, T, step both ways; wood, stone, wood on stone, stone on wood; every row of the state table; the two pieces in different states.
5. Gate: ending against a wall; a wall ending against its side; a step onto it; shut, open and with a broken bar; both tiers.
6. A hero behind a corner and behind a step: the cutaway.
7. S0 36 south-east corner, S0 40 south wall and S0 48 at the two oaks: game camera, and close from the town side; whole, wrecked and rubble.
8. One join appearing (neighbour finished) and one going (neighbour destroyed): the frames before, at and after.

Ghosts
9. All kinds side by side with their names; then without names. Noon, dusk, moon, inside a torch's light.
10. All three plans with nothing built, at 1v1, 3v3 and 6v6: from the centre at game height, and one raised picture each. Noon and moon.
11. The fullest case, 6v6 with 20 people and two vampires fighting on the lines; the same on a phone (844 x 390).
12. The next piece among the others; the placement ghost of a wall beside planned walls; a selected unit standing on a planned brazier.
13. The brightness numbers for shots 9 and 10.

Pictures and icons
14. The three pictures at 256, 40 and 24 px on the popover's stone, in colour and in grey. File sizes.
15. The four frames at 160, 48 and 24 px beside Repair, Upgrade, wall and storehouse; the old forge tile next to the new; the atlas difference picture.

Numbers: triangles a join and a ghost, totals at 6v6, draw calls before and after (steady, `&hurt=1`, both sides).

## 8. Done means

Walls (these alone decide the first deploy)
1. In shots 1 to 3 no ground shows through a finished wall anywhere, on any side, at any of the three sizes. Bot rings with steps included.
2. At 1:1 nobody can point to where the join begins: same thickness, height, spacing and colour as the wall beside it.
3. Largest opening 2 cm in every row of the test (TP-R4), plus the step and the gate's side.
4. Wrecked joins look wrecked and are still shut to 1.5 m. No join to rubble, a footing or a tower.
5. Wood meets stone without a crack, a flicker or an added post.
6. Shut gates: no join touches a leaf. Leaves, bar and hinges look as before.
7. The oak reads as a tree the wall was built against. The four checks of section 2 hold.
8. Joins fade with their building; none is left standing alone in the cutaway.
9. No new draw call, no shadow from a join, <= 3k triangles, <= 82 calls before the deploy.

Ghosts
10. Without names, all eight outlines in shot 9 are named right, by day and by moon.
11. With nothing built, the three plans are told apart at every size within a glance.
12. Brightness inside the limits; at night nothing on the ground looks lit. No ring, glow, movement or label.
13. In shot 11 every unit is as easy to see as without the ghosts, on the phone too.
14. Next piece stands out from its neighbours and is not mistaken for the placement ghost.
15. One draw call, <= 4k triangles; vampires and watchers get none of it.

Pictures and icons
16. All three pictures named right at 24 px, in colour and in grey; each <= 60 KB; none gives away a layout.
17. All icons read at 24 px without a label, none clipped, none taken for its neighbour.
18. The forge tile shows today's forge; no other old frame changed.
19. Both new Stronghold views work with every button; flags in plain words. Credits present (kit textures; nothing new).

Nothing here is animated, so stills are enough, but for shot 8 and the gate in shot 5.
