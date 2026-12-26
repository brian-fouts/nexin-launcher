# Art: Of Fire and Fang, villager skills and the forge (slice VS)

Art-director, 2026-12-25. **This is only the forge size note (build plan step 15), for the server step 18.** The full
art brief comes at step 19. Rules and numbers: [the plan](../arcade/of-fire-and-fang.md) "Numbers (VS)" item 7. Budgets:
[tech](../tech/of-fire-and-fang.md) R5, R6. Style and materials: [of-fire-and-fang.md](of-fire-and-fang.md) 5.3.

Model frame, as every building: origin at the foot centre, x along the front, +z out of the front, y up; at f 0 the front
faces south, to the camera. All lengths in metres.

## 1. Size: 2 x 2 cells, shade box 3.5 x 3.5 x **2.5** (was 3.0)

- `FOOT["forge"] = (2, 2)`, `BOX["forge"] = (3.5, 3.5, 2.5)`, `FANG_BOXES` the same. Four facings.
- **Why lower:** only the back half has a roof; the front half is an open yard. The rules shade the whole box, so a lower
  box keeps the shade closer to what stands there. It also keeps the roof from hiding the anvil when the front faces
  north, and it reads lower than the storehouse (3.5).
- The model stays within box + 0.3: nothing past 2.05 from the centre, chimney top at most 2.8. It casts by the hidden
  box (`SHADOW_MODE 'proxy'`, as the gate and the watchtower), so the drawn shade is the ruled shade.

## 2. Layout

| Part | Where (x, z) | Height |
|---|---|---|
| Stone hearth with chimney, back wall | hearth x -0.9 to 0.9, z -1.7 to -0.6; chimney at (-0.6, -1.3) | hearth 0.8, chimney 2.8 |
| Lean-to roof on posts, over the back half only | z -1.75 to -0.1 | 2.0 at the back, 2.45 at its front edge |
| Low stone side walls | x = -1.6 and 1.6, z -1.7 to 1.6 | 1.3 |
| **Anvil** on a stump, open sky above | face centre **(0.95, 1.7)** | face **0.70** |
| Weapon rack, facing the front | (-0.95, 1.3), 1.1 wide | 1.9 |
| Quench trough, bellows | trough (0, 0.5); bellows beside the hearth, under the roof | 0.5; 1.0 |

The side walls also give repairers something to hit at the `repair` clip's height (1.12 to 1.18).

## 3. The smith's spot

- Stands at **(0.5, 2.2)** (was (1.4, 2.2) until 2026-12-26: at the default facing the smith's back hid the hammer), in the
  same front cell on the anvil's side, 0.2 outside the footprint, facing the anvil: turned 42 degrees right from straight in. So the body never covers the anvil from the camera, and the blows show from every side.
- On the map (x east, y north), from the footprint's centre:

| f | front faces | stand | smith faces (degrees, counter-clockwise from east) |
|---|---|---|---|
| 0 | south | (0.5, -2.2) | 48 |
| 1 | east | (2.2, 0.5) | 138 |
| 2 | north | (-0.5, 2.2) | 228 |
| 3 | west | (-2.2, -0.5) | 318 |

- One fixed spot, not "any free cell": the anvil is only on that side. **For the cto (step 18):** that one cell must be
  walkable when the forge is placed, and nothing may be built on it later. If it is blocked anyway, nobody works: no
  hammering from another side or through a wall. The refusal texts are the planner's.

## 4. The rack does not show the stock

It always holds the same four weapons, one of each kind: bow, sword, axe, pike. The anvil always holds the same dull iron
bar with tongs. Neither follows the stock, the choice or a begun weapon: a vampire who sees the forge would read them
("Done means (VS)" 5). Numbers are in the HUD only. **The server sends nothing about them in the building's row.**

## 5. How it reads as a forge

- **By shape:** a squat stone hearth and chimney under half a roof, a dark anvil alone in an open yard, a rack of weapons.
  No other building has an open yard or a chimney.
- **By day:** the smith at the anvil. Soot-black hearth mouth, dull red coals in it, worn pale edges on the anvil's face.
- **By night:** the smith is home and the fire is banked. The coals are a dull red **colour, not a light**: no glow, flame,
  pool, sparks or smoke. A glow would look like a safe place, and the kit has no material for one: `flame` is a bright
  moving flame, `pitch` does not shine. The forge shows by moonlight and by the torches near it, like the storehouse.
- **All headings:** with the front to the north, the roof edge (2.45 high at z -0.1) hides the yard floor out to z 2.1 at
  screen centre, and at anvil height out to z 1.45. Anvil and smith stay clear there. Near the top edge of the screen the
  view is flatter and may hide the anvil; accepted.

## 6. Looks

| Look | What changes |
|---|---|
| Site 1 | footing stones of the back and side walls, four post stubs, a stone and timber pile in the yard |
| Site 2 | hearth and walls to half height, posts up, no roof; the bare stump. No anvil, no rack |
| Built | as above |
| Battered (90 to 50% HP) | two roof boards gone, claw marks on a post, the chimney's top course chipped, a gap in one side wall |
| Wrecked (under 50%) | the roof fallen in on one side, chimney broken off at about 1.8, rack leaning, coals black. **Anvil and stump untouched, in place** |
| Rubble | at most 0.6 high: hearth stones, a post, the tipped anvil |

The box is the same in every standing look. Where the smith stands never changes with damage; whether a damaged forge
works is a rule, not a look (Numbers (VS) sets no limit, so it works in both).

## 7. Cost

At most **2.5k triangles** per look. Materials: `stone`, `bark`, `plank`, `roof`, `iron`, `pitch`; no new one, no new texture.
0 extra draw calls.

## 8. The smith's swing: a new `smith` clip, made at step 19

Measured on both game files (first contact of each clip; height is the tool's lowest point):

| Clip | Man | Girl | Why it cannot serve |
|---|---|---|---|
| `build` | 0.70 | 0.46, kneeling, head at 0.73 | the man meets the anvil, the girl hits 0.24 under it with her face at its edge; the free palm lies flat on the work, here hot iron |
| `repair` | aims at 1.18 | aims at 1.12 | a blow forward into a wall, not down |
| `mine` | 0.58, about 1.1 ahead | 0.46, about 1.1 ahead | a two-handed overhead pick swing; too far, too big |

- **New clip, both bodies:** standing, slight bend at the hips, hammer in the right hand, blows down onto 0.70 high, about
  0.67 ahead; the left hand holds the tongs. Loop about 1.8 s with two blows. The drawn body never leaves the stand.
- **`build` may stand in for the man in local testing only.** Nothing ships with it, and never for the girl.
- **Room:** the present clips of this kind cost 17 to 20 KB each. It fits the man (55 KB free). **It does not fit the girl (10
  KB free): trim at least 10 KB of her still tracks first**, more if the hammer gets its own mesh.
- **Hammer:** an iron head is wanted; `prop_mallet` is wood. Step 19 decides it with the room that is left.
- **For step 18:** nothing in the 15 s per weapon depends on the clip. The server needs no contact frame.

## 9. Done means (the size note's part; step 19 adds the rest)

1. Model within box + 0.3 on every side and on top, for every standing look; rubble at most 0.6 high.
2. Drawn shade = ruled shade (3.5 x 3.5 x 2.5) at all four facings.
3. At all four facings, screen centre, game camera: anvil, hammer and the smith's hands are visible at the blow.
4. The hammer meets the anvil face within 3 cm for both bodies, and the smith does not slide.
5. Next to a storehouse and a watchtower, noon and night, the forge is told apart without a label.
6. At night no pixel of the forge is brighter than the same stone beside it would be, away from torches: no glow, no pool.
7. Rack and anvil look the same with an empty and a full stock, and for all four choices.
