# Art: the shop building (merchant's bazaar stall)

> Owner 2026-12-10: "we also need art for the shop buildings. many modes will have this. use your judgement, dont
> overcomplicate it. but it should look like a shop from a nomadic traveler or maybe a renessance bazaar."
> Replaces the orc war-camp stall of [chonk-shop.md](chonk-shop.md) Part A (the shop sprites of Part B stay).

## What it is

One shop building for every game with a walk-up shop: a travelling merchant's bazaar stall.

- A pavilion of red-and-cream striped canvas (saffron pinstripes) on turned wooden poles with brass finials, a cloth
  gable at each end, a scalloped red valance with saffron tassels on every side, a saffron pennant on the ridge pole.
- The pavilion covers the back two-thirds of the footprint (an indigo back curtain, burlap spice sacks, clay
  amphorae, rolled kilims). The trestle counter stands out in front, facing the buyer, under open sky so its goods
  read from the tilted game camera: a draped kilim with fringe, three brass bowls heaped with saffron, paprika and
  green spice, clay jugs, a brass ewer, a small brass-bound chest.
- **In-reach tell:** two pierced brass lanterns on iron brackets out over the counter; lit (warm glow and light pool
  in front of the counter) while you can shop, unlit otherwise. No UI glow, no ground circle.
- **No team colour.** The same stall for every side, mirrored per bank (owner: ownership only by a slight pigment
  shader, never stripes or dots; the side of the map already says whose it is).
- Scale: counter top 40 world px (an orc's waist), eaves 66, ridge 82, finial 90 (an orc is ~90).

## Where it lives

- `arcade-frontend/src/games/merchantStall.ts`: `buildMerchantStall({ w, d, lit })`, built in code (no asset files,
  nothing to credit), any footprint (goods placed in proportion). Tests: `merchantStall.test.ts` (footprint within
  6 px, heights, lit adds exactly the two lantern lights, no colour argument, triangle budget, other footprints).
- Shared copy for the Menagerie: `matchmaker-frontend/src/castle/merchantStall.ts` (identical,
  `scripts/tests/test_shared_art.sh`).
- **Chonk Sticks:** baked by `arcade-frontend/tools/stall-bake` (orcs' camera, sun top left) into
  `public/sprites/chonk-sticks/stall-{left,right}-{off,on}.png` (169 KB for all four); `drawStall()` unchanged.
- **Review:** the Stronghold, "Merchant Stall" (`/stronghold?pick=building-shop`; moved from the Menagerie 2026-12-11): 3D orbit (lanterns lit) and
  the game-camera view.
- A new game with a walk-up shop: bake its frames with the stall-bake rig at its own footprint, or build it live.
