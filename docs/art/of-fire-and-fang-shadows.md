# Of Fire and Fang: torch shadows in a match (art brief, step 39)

Art-director, 2026-12-26. For game-dev; arcade-frontend and the dawn line in arcade-backend. Rules and numbers: "Numbers (LS)" in [the spec](../arcade/of-fire-and-fang.md); technique: LS-R10 to R15 in [the tech doc](../tech/of-fire-and-fang.md). HUD look: [arcade-hud.md](arcade-hud.md). **No new models, textures or sounds.** One small set of SVG icons (section 3).

**Owner's words that decide everything here:**
- *"Real torch shadows."*
- *"a vampire should be able to see the shadows but not be visually obstructed by them. they should also know whether they are hidden with a status indicator"*
- *"detecting vampires in the shadows isn't really possible until its too late"*

**Buildings only.** Storehouse, forge and watchtower throw a shadow. Whether the town wall does too is an open question to the owner: build and film nothing for it.

**Base:** the phone layout this brief builds on (message column, short status rows, `narrowStatus`) is on main and not yet on `work/fang-unseen`. Bring main in first.

## 1. The picture

The shader passed on the bench (36b, 92cb0525). Its look and values stay as they are; this step puts it into a match. "Ground" below is brightness (0 to 1) of open meadow, averaged over a patch of 1 x 1 m, against unlit ground outside in the same picture.

| | People at night | Vampire's night vision |
|---|---|---|
| Ground in a shadow | as unlit ground outside, +-0.02; never darker than that | the same +-0.02, and 0.17 or more |
| Ground in the pool beside it | warm amber, as on the bench | warm, 0.60-0.80, hue 33-40 |
| Edge | soft, 0.25 m at most, no line drawn along it | the same |
| A villager, hero or body in a shadow | as dark as one outside the pools | as clear as one outside the pools: at least 0.9 x its brightness there |

- The flame's flicker moves the pool's brightness only. The edge stands still.
- **A building the camera sees through** (faded roof or wall) still throws its whole shadow. A ghost, a site nobody has worked on yet, rubble, walls, gates and posts throw none.
- Nothing inside the town may glow in a shadow: yard props, barrels, the work at the forge and its hammer, fallen bodies and stuck arrows take their light from the pools.
- **The same on every device and at every screen size.** A shadow is a rule of the game, so no saving on slow devices may leave it out.
- Lights near the lower edge of the picture: a tower's roof there keeps its light (the 8 m of step 39).
- At dusk the shadow may follow its light by the 17 frames of LS-R10. Nothing else pops, fades or slides.
- By day nothing changes.
- 0 extra draw calls, 0 extra triangles.

## 2. A person's screen never tells that somebody is there

Same picture, with and without a vampire in the shadow: **not one pixel differs**. So none of these, for a person, a fallen person or a watcher of the people's side:

- no shape, edge, eyes, dust, footprint, stain, moving grass or shadow of the vampire;
- no darker, lighter or cooler patch where it stands;
- no line, tip, count, sound or edge plaque;
- no mark on the ground that says "this is a shadow": no rim, tint, arrow or icon. The dark ground is all there is;
- the Build menu's ghost torch shows no reach, no shadow and no hint where a light would help.

What a person learns comes from the blow itself, the scream and the next morning's line, as the rules say.

## 3. The vampire's indicator: "am I hidden?"

Today it is the last of three small rows, in the same 12 px as the rest, and it moves up and down when the text above it changes. In town it decides over life and death, so it gets a fixed place and a shape of its own.

### States

The server's four, no more. The rules of "Numbers (LS)" item 4 decide; the page never works it out itself.

| State | Wide words | Short words | Icon | Colour |
|---|---|---|---|---|
| hidden | Hidden | Hidden | closed eye: one lid curve, three short lashes | moss, `#8fae5f` |
| lit, nobody sees you | In the light: not seen yet | Lit, not seen | open eye, empty | rust, `--hud-danger-text` |
| lit, and seen | Seen (in the light) | **Lit and seen** | open eye with a full pupil | rust |
| touched or struck, also in shadow | Visible: touched or struck | Visible | open eye with a full pupil | rust |

- "Lit and seen" replaces today's short "In the light", which leaves out that they see you.
- The shape says it without the colour: shut, open and empty, open and looking. It must work in grey.
- `#8fae5f` is for this plate only (contrast 7.4 on the dark box; today's moss has 4.8). Other moss texts stay.
- By day the same four, from the same server values.
- **Fallen, watching, or a person:** no plate, and no gap. An older server that sends no `hidden`: no plate.
- While you steer a creature the plate still speaks of your own body.
- The word tells the truth also when a building you haven't seen yet throws the shadow. That is accepted.

### Look

- **A carved plate, not a button:** the dark box's own ground (`--hud-recess`) with a 1 px line `--hud-iron` round it, corners 2 px. No stone, no rivets, no brass, no key letter, no hover. It can't be pressed. (The people's Village button lies in the same place and is raised stone; the two never show together.)
- Icon in SVG like the other small ones in `FANG_ICON`: lines 2 px on a 24 px field, round ends, one colour, the word's.
- Word: serif, bold, one line, left of centre after the icon, never cut.
- **It changes at once,** in the view the server's word arrives: no fade, blink, pulse, glow, shake, sound or counter. The plate's place and size never change.
- The row "Seen" goes: it is told once.

### Place and size

| Screen | Status box (inside) | The plate |
|---|---|---|
| **1280 x 800** | 260 px wide | on the box's bottom edge, 260 wide, **38 high**; icon 24 px, 10 px from the left; word 14 px, 8 px after it; wide words |
| **844 x 390** | 254 px wide | the same, 254 wide |
| **740 x 360** | 150 px wide | the same place, 150 wide, 38 high; icon 20 px, 6 px from the left; word 13 px, 6 px after it; **short words** |
| **390 x 844** | 84 px high | right under the title: full inner width, **20 high**, no line round it; icon 16 px, word 13 px, 5 px after it; **short words** |
| **360 x 800** | 84 px high | the same as 390 |

- Short words below 800 px of width, and always when upright. From 700 to 719 px the box is only 110 to 129 px wide: icon 18 px at 4 px, word 12 px, 4 px after it.
- **Sideways and desktop:** title, text and the "Sun" row stay above the plate and end 2 px before it. Three lines of text at 740 px still fit.
- **Upright,** the box holds 76 px: title 18, plate 20, then the warning (two lines of 14 at most). With no warning the "Sun" row stands there by day. At night it goes: the moon in the top bar says so.
- The panel, the tiles and the message column keep their size and place at all sizes.

### With the picture

Three things change together when the middle of the body crosses the drawn edge: the ground under it, the word, and the vampire's own darker "hidden" look (it blends over 0.3 s, as built).

- The word changes with the edge within 0.25 m and 0.15 s, in and out, at a walk and at a run.
- Hidden in a shadow, its own player still finds the figure at once: 0.05 brighter or darker than the ground round it, as built (5.6). The faint moon rim stays; no ring, no outline.

## 4. The lines

All in the message column. Nothing over the play view, never a second place.

| Line | Who, when | How |
|---|---|---|
| "Cora was killed in the shadow of the storehouse." | a person, at dawn; only a death they know of, and only a building their side remembers | bone, 8 s, **after** the night's summary has had its time |
| "A torch within 7 m closes a shadow." | a person, once a match, after the first such line | the tip's look, 8 s |
| "Torch shadows hide you, inside the town too." | a vampire player, once a match, the first time it is hidden in a town shadow at night | the tip's look, 8 s |

- Buildings by name: "the storehouse", "the forge", "the watchtower".
- **The name alone:** "Cora", never "Cora the blacksmith" or "a guard".
- **A building their side doesn't remember: no line at all** (game-designer). "Killed in a shadow" would tell them that a building stands where their picture shows none, and not where a torch could help.
- One such line a morning. With more deaths in shadows: the first one that may be told by these rules.
- While a plan vote is open, line and tip wait. If dusk comes first they are dropped; the tip then waits for the next such morning.
- Never at night, never for a missing one, never who did it, and nothing of it to vampires and watchers.
- The vampire's tip uses what its own page knows. If its page draws no shadow there, no tip.
- At 740 x 360 the column is 94 px wide: 12 px letters, at most 5 lines for the longest one. No word is cut or broken.

## 5. Shots for the review

Local build, the real game page, muted, through `scripts/harness.sh`. The five sizes: 1280 x 800, 844 x 390, 740 x 360, 390 x 844, 360 x 800. Invented test towns only: real plan layouts and pictures of them stay out of git and off review pages.

1. **The town at night,** five sizes, person and vampire: one storehouse, one forge and one watchtower with two braziers and three torches, hero in the middle.
2. **The same town and moment, shadows off and on,** 1280 x 800, both views, side by side.
3. **The indicator,** five sizes x four states (20), the whole page; and the plate cut out three times enlarged, all four states, in colour and in grey.
4. **Text above the plate:** at 740 x 360 and 360 x 800 with the longest warnings: "The sun is coming: get to shade (12 s)", "Burning 3.2 s: get to shade", dragging a body.
5. **Fallen vampire, watcher, person** at 1280 x 800 and 390 x 844: no plate, no gap.
6. **Is somebody there?** Person's view, clock and flame held still, shadow without and with a vampire standing, feeding and dragging in it, 3 m from the hero (for feeding and dragging the same body lies in both pictures, where the people last saw it), 1280 x 800 and 844 x 390, with the difference picture (all black).
7. **A villager in a shadow and one on unlit ground outside,** vampire's view, 1280 x 800.
8. **What throws none:** wall, open and shut gate, torch post, building ghost, rubble, each beside a brazier. And a storehouse seen through, with its shadow whole.
9. **A tower at the lower edge** of the picture, its roof lit, 1280 x 800 and 844 x 390.
10. **The three lines** of section 4 at all five sizes, and the dawn line during a plan vote and after it.

**Clips** (15 frames a second, from the game camera, 1280 x 800):

11. The vampire walks into a storehouse's shadow and out again, at four headings, once at a run. The whole page, so ground, figure and word show together. A strip of single frames for each crossing.
12. The same scene for a person: 5 s of flicker, with nobody moving.
13. A light goes out and a building falls: 2 s round each, both views.
14. Dusk to night with all lights coming on, both views.

## 6. Done means

1. In a match a storehouse, forge and watchtower throw shadows in both views, as on the bench. Walls, gates, posts, ghosts and rubble throw none (shots 1, 2, 8).
2. Shadow ground is as bright as unlit ground outside, +-0.02, in both views; in night vision 0.17 or more.
3. The vampire's player sees everything in a shadow as clearly as outside the pools (7).
4. The edge is soft within 0.25 m and stands still while the flame flickers. Nothing glows in a shadow (1, 12).
5. **The difference picture of shot 6 is black.** No line, tip, sound or plaque either.
6. A stranger names the state in under a second from the plate, also in grey, at every size.
7. The plate stands in the same place in all four states and under every text. No word is cut, wrapped or touching at any size (3, 4).
8. Ground, word and figure change together, to 0.25 m and 0.15 s (11).
9. It changes without a fade, blink or sound; it doesn't look like a button.
10. The three lines read as in section 4, the dawn line at most once a morning and each tip once a match, in the message column. Nobody is called by a craft (10).
11. Nothing new lies over the play view: no ring, particle, marker, icon or text. HUD, tiles and column keep their size.
12. Fallen, watching, person: no plate and no gap (5).
13. Draw calls and triangles as before, counted in the town of shot 1, both views.
14. Tests: the four states to icon, wide and short word; no plate without `hidden`; the lines' rules of section 4; shadows drawn at every screen size.
