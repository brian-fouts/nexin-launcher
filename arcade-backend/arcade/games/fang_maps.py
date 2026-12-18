"""Of Fire and Fang maps (docs/arcade/of-fire-and-fang.md "Map brief (step 3)", tech doc "Requirements (cto)" M1-M5,
I1, H4, N2). A map is plain data (a dict) in the format a future generator will emit; this module holds:

- `MAPS`: the fixed v1 map, "fang-vale", built once by `_build_vale()` (hand-placed anchors; trees scattered with a
  fixed seed, so the data never changes between runs).
- `NavGrid` (cto I1): 2 m walk cells over the map's play rectangle. A build/destroy touches only its footprint and
  bumps `nav_version`. Shade is not here any more (step 6a retired the fixed-sun H4 bitmap): it comes from
  fang_shade (the exact ray + the 72 bucket layers on these same cells, cto SH3/SH4).
- `validate(m)` (cto M1-M5): schema/bounds, reachability, walk times at Slow/Normal/Fast, nest shade and shade gaps,
  herds/berries/dens/forest/clearing, static budgets. Every threshold comes from `RULES` (the numbers brief), never
  from a particular map, so a generated map must pass the same function.
- `export_json` / `map_hash` (cto N2): the client copy of the map and the hash the view carries.

Coordinates: metres, x east, y north, z up. The sun moves (fang_sun, cto SH1): east at dawn (10 degrees), south at noon
(50), west at dusk; the validator checks nest shade and gaps at every one of the 72 day buckets (SH10).

Math only: one Dijkstra from the village (16 neighbours, so a path is within ~3% of the straight walk), a few
bounded ones, and a Voronoi sweep for the sunlit gaps. No simulation."""

import gzip
import hashlib
import heapq
import json
import math
import random

from . import fang_crowns

# --- Rules (numbers brief "Numbers v1" N1/N2/N3 + "Map brief"; the validator's only thresholds) ---------------------
WALK_SPEED = 3.0  # human walk speed at Normal, m/s: the map unit (N1)
DAY_S = 300.0  # Normal day (N1)
NIGHT_S = 240.0
SPEEDS = {"slow": 1.5, "normal": 1.0, "fast": 0.6}  # time factor f: clock and timers x f, unit speeds x 1/f (N1)

RULES = {
    "world_min_m": 640,  # brief: at least 640 x 640 m (the play rectangle + the unreachable landscape buffer)
    "settlement_share": (0.10, 0.30),  # owner Q11: village -> vampire settlement = 10-30% of the day
    "water_s": (7.0, 13.0),  # 10 +/- 3 s from the storehouse spot
    "berry_s": (15.0, 25.0),
    "berry_patches": (2, 3),
    "berry_on_way_deg": 30.0,  # one patch lies within this bearing of the nearest nest area (the "on the way" risk)
    "bushes_min": 15,  # N3: 1.5 x S0 food a day in 5-food bushes at 6v6 (S0 = 48): ceil(72 / 5)
    "forest_edge_s": (10.0, 20.0),  # the clearing's edge (first canopy or water) on every one of 16 bearings
    "quarry_s": (30.0, 40.0),
    "wood_s": (10.0, 20.0),
    "herd_s": (30.0, 40.0),
    "herd_zones": 3,
    "herd_to_nest_m": 90.0,  # each herd zone within this path length of one nest area's nearest spot
    "den_s": {"wolf": (40.0, 60.0), "bear": (50.0, 70.0), "boar": (0.0, 999.0)},
    "clear_r": 34.0,  # 6v6 enclosure r = 12 + 0.25 x 48 = 24 m, plus a 10 m build margin
    "tower_sites": 2,
    "tower_rise_m": 2.0,  # a tower hill stands at least this much above the village ground
    "tower_ring": (0.6, 1.25),  # tower hill distance from the village centre, x clear_r ("at the clearing edge")
    "nest_areas": 3,
    "spots_min": 9,  # 6 vampires at most, 3 per area
    "spots_per_area": 3,
    "bearing_sep_deg": 60.0,
    "tiers": {  # nest area tiers: walk band at Normal (s) and the longest sunlit gap between its spots (m)
        # max_kills: hidden kills a night from the area's nearest spot (N8, Done means 5); None = not gated
        # day_link: its day-cover spots must share one shade-only patch at every bucket; False (A, 6b live round 1
        # ruling): they may split, the sunlit gap between them then <= max_gap_m (one L3 hop), each split recorded
        "near": {"band_s": (30.0, 40.0), "max_gap_m": 13.0, "max_kills": 9.0, "day_link": False},  # A "Hollow": L3 hop 13 m
        "mid": {"band_s": (50.0, 60.0), "max_gap_m": 10.0, "max_kills": None},  # B "Crypt"
        "far": {"band_s": (75.0, 90.0), "max_gap_m": 5.0, "max_kills": 6.0},  # C "Deep Wood": fully shaded links
    },
    "hero_spawns": 6,
    "vampire_speed": 4.5,  # N1
    "kill_cycle_s": 22.0,  # N8: 10 s approach + 2-5 s kill + 4 s feed + 6 s hide at L3 (the hidden, slowest cycle)
    # M5 static budgets (cto I1 / R1-R2 / N2)
    "nav_cell_max_m": 2.0,
    "nav_cells_max": 40_000,
    "height_n_max": 256,
    "trees_max": 3000,  # instanced per kind x LOD (R1); far LOD <= 100 triangles each
    "occluders_max": 300,
    "json_gz_max": 150 * 1024,
    "max_slope": 0.6,  # rise per metre above which a cell is a cliff (not walkable)
}

SPOT_KINDS = ("cave", "crypt", "cellar", "hollow-tree", "deep-wood")
RESOURCE_KINDS = ("wood", "stone", "berries")
DEN_KINDS = ("wolf", "bear", "boar")


def time_factor(speed: str) -> float:
    return SPEEDS[speed]


def unit_speed(base: float, speed: str) -> float:
    """Every unit speed at a speed setting (N1): base / f, so distances and walk shares never change."""
    return base / SPEEDS[speed]


def day_s(speed: str) -> float:
    return DAY_S * SPEEDS[speed]


def walk_s(path_m: float, speed: str = "normal") -> float:
    return path_m / unit_speed(WALK_SPEED, speed)


def kills_per_night(nest_m: float) -> float:
    """N8: hidden kills a vampire can make in one night from a nest nest_m metres (path) from the village:
    (night - walk there and back at vampire speed) / kill cycle. Speed-free (night and speed scale together)."""
    return max(0.0, (NIGHT_S - 2 * nest_m / RULES["vampire_speed"]) / RULES["kill_cycle_s"])


def gather_rate(d_m: float) -> float:
    """N3: one worker's units per second from a node d_m metres (path) from the storehouse: 5 / (2d/3 + 5)."""
    return 5.0 / (2 * d_m / WALK_SPEED + 5.0)


# --- the v1 map ------------------------------------------------------------------------------------------------------
def _bearing_pt(cx, cy, deg, dist):
    r = math.radians(deg)
    return cx + math.sin(r) * dist, cy + math.cos(r) * dist


def _seg_dist(px, py, ax, ay, bx, by):
    vx, vy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy)))
    return math.hypot(px - ax - t * vx, py - ay - t * vy)


def _river_dist(river, x, y):
    pts = river["pts"]
    return min(_seg_dist(x, y, *pts[i], *pts[i + 1]) for i in range(len(pts) - 1))


# --- the nest models' walls (art 6.5, N12 round 3; step 6b) --------------------------------------------------------------
# The client's fangLand NEST_BOXES / NEST_SLEEP, the same numbers (arcade-frontend fangNests.test.ts checks fangMap.json's
# "nest" occluders equal fangNests.nestOccluders()): the Crypt's blocking footprints in its own frame [x0, z0, x1, z1, h]
# (local +z = the mouth, due south on the map: map x = spot x + lx, map y = spot y - (lz - sleep z)), true to the model
# +- 0.3 m. The crypt roof is overhead, never a box: the way in stays open (>= 2 nav cells).
NEST_BOXES = {
    "crypt": [[-3.0, -7.0, -2.5, 0, 3.9], [2.5, -7.0, 3.0, 0, 3.6], [-3.0, -7.0, 3.0, -6.5, 3.8],
              [-3.0, -0.5, -2.15, 0, 2.8], [2.15, -0.5, 3.0, 0, 2.1], [3.0, -3.6, 5.0, -1.2, 1.2]],
}
# The Hollow (fangLand HOLLOW_ROCKS, 6b live round 1): one fitted ellipsoid per drawn rock, the way the map's boulders
# cast (fang_crowns.ROCK_FIT: the lumpy rock's bounding box), in the spot's frame [dx, dy, z, rx, ry, rz] (map axes, z
# above the ground at the spot): west and east side rocks, back rock, roof shelf (overhead: casts, blocks no walking),
# two strays. The scene casts these smooth ellipsoids (hidden proxies), never the lumpy rocks: no box shadow bands.
HOLLOW_CASTERS = [
    [-4.29, -1.34, 1.54, 1.89, 4.17, 2.08], [4.3, -1.78, 1.53, 1.9, 3.84, 1.99], [-0.03, 3.88, 1.82, 5.62, 2.27, 2.67],
    [0.15, -1.52, 3.07, 5.62, 4.82, 0.86], [-6.9, -6.26, 0.34, 1.11, 1.07, 0.93], [6.71, -6.47, 0.15, 0.86, 0.91, 0.81],
]
NEST_SLEEP = {"hollow": -5.4, "crypt": -4.8}
NEST_MODEL = {"cave": "hollow", "crypt": "crypt", "cellar": "crypt", "deep-wood": "deepwood", "hollow-tree": "deepwood"}
# The Deep Wood root hollow (art 4a/6.5, fangLand nestParts "deepwood", game = true): a fallen giant's root plate stood
# on edge over the den, its trunk running north. It casts drawn shade, so the server casts it too (step 6b ruling 3):
# fitted ellipsoids in the spot's frame [dx, dy, z, rx, ry, rz] (map axes, z above the ground at the spot, where the
# model stands), the plate as a disc + a ring of 20 round its ragged rim, the trunk as a base + a chain of 8.
# fangNests.test.ts builds the model and checks every plate / trunk vertex lies within 0.3 m of these (hair roots,
# <= 0.19 m thick, are left out) and that fangNests.DEEPWOOD_CASTERS holds the same numbers.
DEEPWOOD_CASTERS = [
    [0.13, -1.56, 5.44, 1.95, 0.66, 1.95],
    [2.03, -1.55, 5.44, 0.5, 0.6, 0.5],
    [2.13, -1.55, 6.09, 0.5, 0.6, 0.5],
    [1.89, -1.55, 6.72, 0.5, 0.6, 0.5],
    [1.29, -1.55, 7.03, 0.5, 0.6, 0.5],
    [0.62, -1.55, 6.94, 0.5, 0.6, 0.5],
    [0.13, -1.55, 7.36, 0.5, 0.6, 0.5],
    [-0.49, -1.55, 7.34, 0.5, 0.6, 0.5],
    [-0.96, -1.55, 6.94, 0.5, 0.6, 0.5],
    [-1.34, -1.55, 6.5, 0.5, 0.6, 0.5],
    [-1.71, -1.55, 6.04, 0.5, 0.6, 0.5],
    [-1.92, -1.55, 5.44, 0.5, 0.6, 0.5],
    [-1.76, -1.55, 4.83, 0.5, 0.6, 0.5],
    [-1.54, -1.55, 4.22, 0.5, 0.6, 0.5],
    [-1.02, -1.55, 3.86, 0.5, 0.6, 0.5],
    [-0.43, -1.55, 3.73, 0.5, 0.6, 0.5],
    [0.13, -1.55, 3.5, 0.5, 0.6, 0.5],
    [0.73, -1.55, 3.59, 0.5, 0.6, 0.5],
    [1.12, -1.55, 4.08, 0.5, 0.6, 0.5],
    [1.5, -1.55, 4.44, 0.5, 0.6, 0.5],
    [1.81, -1.55, 4.89, 0.5, 0.6, 0.5],
    [0.04, -0.7, 4.8, 0.9, 0.5, 0.9],
    [0.03, 1, 4.36, 0.81, 1.5, 0.91],
    [0.03, 3.04, 3.87, 0.75, 1.5, 0.85],
    [0.03, 5.07, 3.37, 0.7, 1.5, 0.8],
    [0.03, 7.11, 2.88, 0.64, 1.5, 0.74],
    [0.03, 9.14, 2.38, 0.58, 1.5, 0.68],
    [0.03, 11.18, 1.89, 0.53, 1.5, 0.63],
    [0.03, 13.21, 1.39, 0.47, 1.5, 0.57],
    [0.03, 15.25, 0.9, 0.41, 1.5, 0.51]
]
NEST_CASTERS = {"hollow": HOLLOW_CASTERS, "deepwood": DEEPWOOD_CASTERS}

HEADROOM = 1.8  # a root-hollow caster whose underside is higher than this is overhead: it blocks no walking
# The way in (N9 / step 6b Done 3): a 4.2 m lane (2 nav cells) from LANE_L m south of the spot (the mouths face due
# south) up to the spot, and the nest's inside behind it (NEST_BACK m past the spot: the back wall / the den). No
# occluder other than the nest's own may come within NEST_CLEAR m of it (validate, "M2 lane").
LANE_W = 4.2
LANE_L = 8.0
NEST_BACK = {"hollow": 1.8, "crypt": 1.7, "deepwood": 1.4}
NEST_CLEAR = 0.3
SPOT_TREE_CLEAR_R = 2.0  # step 6b ruling 2: no map tree within 2 m of a spot centre or with its trunk in a lane


def spot_id(aid, sp):
    return f"{aid}:{sp['x']:g},{sp['y']:g}"


def nest_lanes(areas):
    """{spot id: (x0, y0, x1, y1)}: each spot's way in, the lane up to it and the nest's inside behind it."""
    out = {}
    for a in areas:
        for sp in a["spots"]:
            back = NEST_BACK[NEST_MODEL[sp["kind"]]]
            out[spot_id(a["id"], sp)] = (sp["x"] - LANE_W / 2, sp["y"] - LANE_L, sp["x"] + LANE_W / 2, sp["y"] + back)
    return out


def nest_occluders(areas):
    """The nest models' casters at every nest spot, map metres. The Crypt's walls: kind "nest" (a box on the ground,
    blocks walking; the client draws the nest model there, not masonry). The Hollow's rocks and the Deep Wood root
    hollow: kind "root", one fitted ellipsoid each (the plan box x0..y1, underside z0 and top h above the ground at
    `at`, the spot; `model` says which); it blocks walking only where its underside is under HEADROOM."""
    out = []
    for a in areas:
        for sp in a["spots"]:
            model = NEST_MODEL[sp["kind"]]
            flip = -1 if sp.get("mirror") else 1  # the model drawn mirrored east-west at this spot (step 6b: B1)
            if model in NEST_CASTERS:
                for dx, dy, z, rx, ry, rz in NEST_CASTERS[model]:
                    cx, cy = sp["x"] + flip * dx, sp["y"] + dy
                    out.append({"kind": "root", "x0": round(cx - rx, 3), "y0": round(cy - ry, 3), "x1": round(cx + rx, 3),
                                "y1": round(cy + ry, 3), "z0": round(z - rz, 3), "h": round(z + rz, 3),
                                "at": [sp["x"], sp["y"]], "model": model, "nest": spot_id(a["id"], sp)})
                continue
            sz = NEST_SLEEP[model]
            for lx0, lz0, lx1, lz1, h in NEST_BOXES[model]:
                if flip < 0:
                    lx0, lx1 = -lx1, -lx0
                out.append({"kind": "nest", "x0": round(sp["x"] + lx0, 3), "y0": round(sp["y"] - (lz1 - sz), 3),
                            "x1": round(sp["x"] + lx1, 3), "y1": round(sp["y"] - (lz0 - sz), 3), "h": h,
                            "nest": spot_id(a["id"], sp)})
    return out


def root_ellipsoid(o):
    """(cx, cy, z, rx, ry, rz) of a "root" occluder, z above the ground at its spot (o["at"])."""
    return ((o["x0"] + o["x1"]) / 2, (o["y0"] + o["y1"]) / 2, (o["z0"] + o["h"]) / 2, (o["x1"] - o["x0"]) / 2,
            (o["y1"] - o["y0"]) / 2, (o["h"] - o["z0"]) / 2)


def tree_kept(areas, x, y):
    """Step 6b ruling 2: a map tree stays unless its trunk stands in a spot's lane or within 2 m of a spot centre."""
    for a in areas:
        for sp in a["spots"]:
            if (x - sp["x"]) ** 2 + (y - sp["y"]) ** 2 < SPOT_TREE_CLEAR_R ** 2:
                return False
            if abs(x - sp["x"]) <= LANE_W / 2 and sp["y"] - LANE_L <= y <= sp["y"]:
                return False
    return True


def _build_vale():
    """Fang Vale: village clearing centre-south, river along the south, forest ring, meadows with the herds, quarry
    east, nest areas Hollow (WNW, near), Crypt (ENE, mid), Deep Wood (N, far). Anchors are hand placed (step 3 brief);
    `validate()` prints every walk time."""
    world = 640
    play = [120, 120, 520, 520]  # 400 x 400 m reachable = 200 x 200 nav cells (cto I1); 120 m landscape buffer around
    vx, vy = 320.0, 205.0  # village centre
    store = [320.0, 197.0]
    river = {"kind": "river", "width": 20.0,
             "pts": [[120, 162], [180, 156], [240, 160], [300, 158], [340, 158], [400, 156], [460, 160], [520, 156]]}
    towers = [[305.0, 233.0], [348.0, 224.0]]

    # occluders: rocks, ruins, cave outcrops (axis-aligned boxes, block walking and sight, shade h m to the north)
    occ = [
        # A Hollow: the nest models' own boxes (nest_occluders, step 6b) replaced the old outcrop (210-224 x 216-222)
        # its west shoulder (step 6a SH10, moved west in 6b): at dusk its shadow joins the A1/A2 covers (one patch)
        {"kind": "rock", "x0": 195, "y0": 213, "x1": 201.5, "y1": 226, "h": 7.0},
        # B Crypt: the nest models' boxes replaced the two old crypt walls (460-470 and 478-484 x 254-258, step 6b)
        {"kind": "ruin", "x0": 456, "y0": 244, "x1": 460, "y1": 248, "h": 1.5},  # fallen stones in front
        # quarry (east): stone faces around the stone node
        {"kind": "rock", "x0": 428, "y0": 196, "x1": 436, "y1": 202, "h": 3.0},
        {"kind": "rock", "x0": 430, "y0": 210, "x1": 438, "y1": 216, "h": 2.5},
        # bear den (NW) and scattered boulders for sight lines
        {"kind": "rock", "x0": 176, "y0": 312, "x1": 186, "y1": 318, "h": 4.0},
        {"kind": "rock", "x0": 384, "y0": 330, "x1": 388, "y1": 334, "h": 2.0},
        {"kind": "rock", "x0": 250, "y0": 360, "x1": 254, "y1": 364, "h": 2.0},
        {"kind": "rock", "x0": 404, "y0": 400, "x1": 408, "y1": 404, "h": 2.5},
        {"kind": "rock", "x0": 200, "y0": 410, "x1": 206, "y1": 414, "h": 2.0},
        # A Hollow: the linking outcrop (step 6b ruling 1), south of the two caves' ways in (two overlapping boulders: one
        # drawn boulder stays under 8.8 m radius, fangCrowns' faceting margin). 6b live round 1 camera rule (hard limit):
        # its ridge (y ~214) stays <= 1.13 d - 0.5 m under the line from the game camera to the lips (y 219.6): tops
        # 5.75 / 5.74 m against 5.93 / 5.79. Of the 3 ruled candidates (sideways out of the corridor, lowered in place,
        # 3.5 m south) this one keeps the most linked buckets with the smallest midday split (one 2 m cell)
        {"kind": "rock", "x0": 203, "y0": 211.5, "x1": 218.5, "y1": 216.2, "h": 5.3},
        {"kind": "rock", "x0": 214, "y0": 211.5, "x1": 231.3, "y1": 216.2, "h": 5.3},  # the outcrop's east half
    ]

    canopy = []
    # forest ring around the clearing (wood, cover), skipping the river and the berry glades
    berries = [
        {"kind": "berries", "x": 266.0, "y": 215.0, "r": 6.0},  # on the way to the Hollow (the risk)
        {"kind": "berries", "x": 358.0, "y": 249.0, "r": 6.0},
        {"kind": "berries", "x": 372.0, "y": 194.0, "r": 6.0},
    ]
    for ring_r in (50.0, 59.0, 68.0):
        n = round(2 * math.pi * ring_r / 8.0)
        for k in range(n):
            x, y = _bearing_pt(vx, vy, 360.0 * k / n + ring_r, ring_r)
            if _river_dist(river, x, y) < 14 or any(math.hypot(x - b["x"], y - b["y"]) < 8 for b in berries):
                continue
            canopy.append([round(x, 1), round(y, 1), 6.0])
    # far bank of the river (scenery, out of reach)
    for x in range(126, 520, 9):
        canopy.append([float(x), 136.0 + 3 * math.sin(x / 23.0), 6.0])
    # A Hollow: one small copse 10 m of sun north of the outcrop's shadow (A3, the exposed spot)
    canopy.append([217.0, 244.0, 5.0])
    # B Crypt: two old yews east of the second ruin (no link to the ruin shade: the B gap stays the 8 m one)
    canopy.append([496.0, 270.0, 4.0])
    # C Deep Wood: a closed canopy block
    for gx in range(272, 346, 7):
        for gy in range(428, 484, 7):
            canopy.append([float(gx), float(gy), 5.5])
    # copses in the meadows (cover for walkers, scenery), each well away from the nest areas
    for x, y, r in ((300, 330, 7), (420, 300, 6), (230, 300, 6), (380, 420, 8), (190, 380, 7), (460, 360, 7),
                    (250, 470, 7), (430, 470, 8), (160, 250, 6), (500, 200, 6), (150, 460, 8), (480, 440, 6)):
        canopy.append([float(x), float(y), float(r)])

    areas = [
        {"id": "A", "name": "Hollow", "tier": "near", "spots": [
            {"x": 213.0, "y": 225.0, "kind": "cave", "night_exit_only": False},
            {"x": 223.0, "y": 225.0, "kind": "cave", "mirror": True, "night_exit_only": False},  # strays clear of A1
            {"x": 217.0, "y": 244.0, "kind": "hollow-tree", "night_exit_only": True},  # across the 10 m sunlit gap
        ]},
        {"id": "B", "name": "Crypt", "tier": "mid", "spots": [
            {"x": 463.0, "y": 259.0, "kind": "crypt", "mirror": True, "night_exit_only": False},  # slab west (6b)
            {"x": 469.0, "y": 259.0, "kind": "crypt", "night_exit_only": False},
            {"x": 481.0, "y": 259.0, "kind": "cellar", "night_exit_only": True},  # across the 6 m sunlit gap (6b)
        ]},
        {"id": "C", "name": "Deep Wood", "tier": "far", "spots": [
            {"x": 291.0, "y": 449.0, "kind": "deep-wood", "night_exit_only": False},
            {"x": 307.0, "y": 455.0, "kind": "hollow-tree", "night_exit_only": False},
            {"x": 323.0, "y": 449.0, "kind": "deep-wood", "night_exit_only": False},
        ]},
    ]

    resources = [
        {"kind": "wood", "x": 320.0, "y": 251.0, "r": 4.0},
        {"kind": "wood", "x": 272.0, "y": 203.0, "r": 4.0},  # ~45 m from the storehouse: the N3/N4 wood distance
        {"kind": "wood", "x": 371.0, "y": 203.0, "r": 4.0},
        {"kind": "stone", "x": 426.0, "y": 206.0, "r": 5.0},
    ]
    for b in berries:  # 5-food bushes in a ring inside the patch
        n = 6 if b is berries[0] else 5
        b["bushes"] = [[round(b["x"] + 3.5 * math.cos(2 * math.pi * k / n), 1),
                        round(b["y"] + 3.5 * math.sin(2 * math.pi * k / n), 1)] for k in range(n)]
        resources.append(b)

    herds = [{"x": 215.0, "y": 198.0, "r": 10.0}, {"x": 404.0, "y": 274.0, "r": 10.0},
             {"x": 263.0, "y": 295.0, "r": 10.0}]
    dens = [{"kind": "wolf", "x": 372.0, "y": 345.0}, {"kind": "wolf", "x": 230.0, "y": 340.0},
            {"kind": "bear", "x": 181.0, "y": 321.0}, {"kind": "boar", "x": 390.0, "y": 280.0}]
    zones = [{"kind": "clearing", "x": vx, "y": vy, "r": 40.0},
             {"kind": "riverbank", "x": 320.0, "y": 170.0, "r": 30.0},
             {"kind": "quarry", "x": 430.0, "y": 206.0, "r": 18.0},
             {"kind": "hollow", "x": 217.0, "y": 230.0, "r": 20.0},
             {"kind": "crypt", "x": 472.0, "y": 258.0, "r": 22.0},
             {"kind": "deepwood", "x": 308.0, "y": 455.0, "r": 40.0}]

    heights = _vale_heights(world, 256, (vx, vy), towers, river)
    # step 6b: the nest models' walls and root hollows, true to the models (art 6.5). Ruling 2: a tree goes only where
    # its trunk stands in a lane, within 2 m of a spot or in a wall (the forest is the Deep Wood's shade): the root
    # hollows' casters clear no trees
    nests = nest_occluders(areas)
    occ += [o for o in nests if o.get("model") != "deepwood"]  # the Crypt's walls, the Hollow's rocks: no tree inside
    trees = _scatter_trees(canopy, river, occ, play, world, seed=1716, keep=lambda x, y: tree_kept(areas, x, y))
    occ += [o for o in nests if o.get("model") == "deepwood"]
    hero = [[round(vx + 6 * math.cos(2 * math.pi * k / 6), 1), round(vy + 6 * math.sin(2 * math.pi * k / 6), 1)]
            for k in range(6)]
    return {
        "id": "fang-vale", "format": 1, "name": "Fang Vale",
        "world": [world, world], "play": play, "cell": 2.0,
        "height": {"n": 256, "step": 0.1, "data": heights},
        "village": {"x": vx, "y": vy, "storehouse": store},
        "spawns": {"heroes": hero, "villagers": [store]},
        "tower_sites": towers,
        "water": [river],
        "canopy": canopy,
        "trees": trees,
        "crowns": fang_crowns.crowns(trees),  # cto SH2 / art 1.4c: one shade proxy per tree (fang_crowns)
        "crown_table": fang_crowns.table_json(),
        "occluders": occ,
        "resources": resources,
        "herds": herds,
        "dens": dens,
        "nest_areas": areas,
        "zones": zones,
    }


def _vale_heights(world, n, village, towers, river):
    """1 byte per 0.1 m: gentle rolling ground (~4 m), flat village, two tower hills (+4.5 m), a river bed."""
    sp = world / (n - 1)
    out = []
    vx, vy = village
    for j in range(n):
        y = j * sp
        for i in range(n):
            x = i * sp
            h = 4.0 + 0.8 * math.sin(x / 41.0) * math.cos(y / 53.0) + 0.6 * math.sin((x + y) / 67.0)
            dv = math.hypot(x - vx, y - vy)
            if dv < 60:  # flatten the clearing
                w = max(0.0, (dv - 40) / 20)
                h = 4.0 * (1 - w) + h * w
            for tx, ty in towers:
                h += 4.5 * math.exp(-((x - tx) ** 2 + (y - ty) ** 2) / (2 * 7.0 ** 2))
            dr = _river_dist(river, x, y)
            if dr < river["width"] / 2 + 6:
                h -= 1.6 * (1 - max(0.0, dr - river["width"] / 2) / 6)
            if x < 60 or x > world - 60 or y < 60 or y > world - 60:  # far hills frame the landscape buffer
                edge = min(x, world - x, y, world - y)
                h += (60 - edge) * 0.12
            out.append(max(0, min(255, round(h / 0.1))))
    return out


def _scatter_trees(canopy, river, occ, play, world, seed, keep=None):
    """Tree instances under the canopy (render data): a jittered 4.5 m lattice, one tree per lattice point inside a
    crown, never in water or in a rock. Deterministic (fixed seed)."""
    rng = random.Random(seed)
    lat = 4.5
    seen = set()
    trees = []
    for cx, cy, r in canopy:
        for gi in range(int((cx - r) // lat), int((cx + r) // lat) + 1):
            for gj in range(int((cy - r) // lat), int((cy + r) // lat) + 1):
                if (gi, gj) in seen:
                    continue
                x, y = gi * lat + lat / 2, gj * lat + lat / 2
                if (x - cx) ** 2 + (y - cy) ** 2 > r * r:
                    continue
                seen.add((gi, gj))
                x += rng.uniform(-1.4, 1.4)
                y += rng.uniform(-1.4, 1.4)
                if not (0 <= x < world and 0 <= y < world) or _river_dist(river, x, y) < river["width"] / 2 + 1:
                    continue
                if any(o["x0"] - 1 <= x <= o["x1"] + 1 and o["y0"] - 1 <= y <= o["y1"] + 1 for o in occ):
                    continue
                if keep is not None and not keep(x, y):
                    continue
                trees.append([round(x, 1), round(y, 1), round(rng.uniform(0.8, 1.25), 2)])
    trees.sort()
    return trees


MAPS = {"fang-vale": _build_vale()}
DEFAULT_MAP = "fang-vale"


# --- heights (cto H1) ------------------------------------------------------------------------------------------------
def ground(m, x, y):
    """Bilinear ground height (m) at world x, y: the one height model sim, sight and client share."""
    hf = m["height"]
    n, step, data = hf["n"], hf["step"], hf["data"]
    sp = m["world"][0] / (n - 1)
    fx = min(max(x / sp, 0.0), n - 1.000001)
    fy = min(max(y / sp, 0.0), n - 1.000001)
    i, j = int(fx), int(fy)
    tx, ty = fx - i, fy - j
    a = data[j * n + i]
    b = data[j * n + i + 1]
    c = data[(j + 1) * n + i]
    d = data[(j + 1) * n + i + 1]
    return step * (a * (1 - tx) * (1 - ty) + b * tx * (1 - ty) + c * (1 - tx) * ty + d * tx * ty)


# --- nav grid + shade bitmap (cto I1, H4) ----------------------------------------------------------------------------
# 16 neighbours: straight, diagonal and knight moves; each lists the cells it passes through (all must be walkable,
# no corner cutting). Knight moves keep grid paths within ~3% of the straight line.
_MOVES = []
for _dx, _dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1),
                 (2, 1), (1, 2), (-1, 2), (-2, 1), (-2, -1), (-1, -2), (1, -2), (2, -1)):
    if abs(_dx) + abs(_dy) == 1:
        _via = ()
    elif abs(_dx) == abs(_dy):
        _via = ((_dx, 0), (0, _dy))
    elif abs(_dx) == 2:
        _via = ((_dx // 2, 0), (_dx // 2, _dy))
    else:
        _via = ((0, _dy // 2), (_dx, _dy // 2))
    _MOVES.append((_dx, _dy, math.hypot(_dx, _dy), _via))


ROCK_BODY_R = 0.3  # a walker's body radius against a boulder's ellipse (the drawn rock's widest section)


class NavGrid:
    """Walk cells (cto I1) over the play rectangle; cell (i, j) covers [x0 + i c, x0 + (i+1) c) x
    [y0 + j c, y0 + (j+1) c), and a shape covers a cell when it covers the cell centre.

    `walk[k]` 1 = walkable; `water[k]` 1 = water; `canopy[k]` 1 = under a forest canopy disk (scatter area: its shade
    comes from the trees in it, fang_shade). `add_building` / `remove_building` touch only the footprint and bump
    `nav_version`."""

    def __init__(self, m):
        self.cell = c = float(m["cell"])
        x0, y0, x1, y1 = m["play"]
        self.x0, self.y0 = float(x0), float(y0)
        self.w, self.h = int(round((x1 - x0) / c)), int(round((y1 - y0) / c))
        size = self.w * self.h
        self.walk = bytearray(b"\x01") * size
        self.water = bytearray(size)
        self.canopy = bytearray(size)
        self.gate = bytearray(size)  # 1 = a gate: humans pass, nobody else (cto S2 gate)
        self.nav_version = 0
        self.buildings = {}
        for wtr in m["water"]:
            half = wtr["width"] / 2
            pts = wtr["pts"]
            for a, b in zip(pts, pts[1:]):
                for k in self._cells_in_rect(min(a[0], b[0]) - half, min(a[1], b[1]) - half,
                                             max(a[0], b[0]) + half, max(a[1], b[1]) + half):
                    cx, cy = self.center(k)
                    if _seg_dist(cx, cy, *a, *b) <= half:
                        self.water[k] = 1
                        self.walk[k] = 0
        for cx0, cy0, r in m["canopy"]:
            for k in self._cells_in_rect(cx0 - r, cy0 - r, cx0 + r, cy0 + r):
                cx, cy = self.center(k)
                if (cx - cx0) ** 2 + (cy - cy0) ** 2 <= r * r:
                    self.canopy[k] = 1
        # boulders: the drawn rock's ellipse (+ ROCK_BODY_R) blocks, not its box (live 6a: a vampire wedged in a box
        # corner the rock doesn't fill). Paths use the cells (centre inside = blocked); a walker is tested against the
        # ellipse itself (`in_rock`) and slides round it (fang.Fang._round_rocks), so `rock_cells` stay passable
        # wherever the point is outside every rock.
        self.rocks = []
        self.rock_cells = set()
        for i, o in enumerate(m["occluders"]):
            if o["kind"] == "root" and o["z0"] >= HEADROOM:
                continue  # an overhead part of a root hollow (the plate, the trunk's raised end): walked under
            if o["kind"] in ("rock", "root"):
                if o["kind"] == "rock":
                    ex, ey, rx, ry = fang_crowns.rock_footprint(i, o)
                else:  # its widest plan section (step 6b: the trunk's low end, a fitted ellipsoid like a boulder's)
                    ex, ey, _z, rx, ry, _rz = root_ellipsoid(o)
                rx, ry = rx + ROCK_BODY_R, ry + ROCK_BODY_R
                self.rocks.append((ex, ey, rx, ry))
                for k in self._cells_in_rect(ex - rx, ey - ry, ex + rx, ey + ry):
                    cx, cy = self.center(k)
                    if ((cx - ex) / rx) ** 2 + ((cy - ey) / ry) ** 2 <= 1.0 and not self.water[k]:
                        self.walk[k] = 0
                        self.rock_cells.add(k)
                continue
            for k in self._cells_in_rect(o["x0"], o["y0"], o["x1"], o["y1"]):
                self.walk[k] = 0
        self._mark_slopes(m)
        self.static_walk = bytes(self.walk)

    def _mark_slopes(self, m):
        hf = m["height"]
        n, step, data = hf["n"], hf["step"], hf["data"]
        sp = m["world"][0] / (n - 1)
        limit = RULES["max_slope"]
        for k in range(self.w * self.h):
            if not self.walk[k]:
                continue
            x, y = self.center(k)
            i, j = min(max(int(round(x / sp)), 1), n - 2), min(max(int(round(y / sp)), 1), n - 2)
            gx = (data[j * n + i + 1] - data[j * n + i - 1]) * step / (2 * sp)
            gy = (data[(j + 1) * n + i] - data[(j - 1) * n + i]) * step / (2 * sp)
            if math.hypot(gx, gy) > limit:
                self.walk[k] = 0

    def in_rock(self, x, y):
        """The boulder (ex, ey, rx, ry) whose walk ellipse holds the point, or None."""
        for r in self.rocks:
            ex, ey, rx, ry = r
            if ((x - ex) / rx) ** 2 + ((y - ey) / ry) ** 2 < 1.0:
                return r
        return None

    # --- cells
    def cell_of(self, x, y):
        i, j = int((x - self.x0) // self.cell), int((y - self.y0) // self.cell)
        if 0 <= i < self.w and 0 <= j < self.h:
            return j * self.w + i
        return -1

    def center(self, k):
        j, i = divmod(k, self.w)
        return self.x0 + (i + 0.5) * self.cell, self.y0 + (j + 0.5) * self.cell

    def _cells_in_rect(self, x0, y0, x1, y1):
        """Cells whose centre lies in [x0, x1) x [y0, y1)."""
        c = self.cell
        i0 = max(0, math.ceil((x0 - self.x0) / c - 0.5))
        i1 = min(self.w, math.ceil((x1 - self.x0) / c - 0.5))
        j0 = max(0, math.ceil((y0 - self.y0) / c - 0.5))
        j1 = min(self.h, math.ceil((y1 - self.y0) / c - 0.5))
        return [j * self.w + i for j in range(j0, j1) for i in range(i0, i1)]

    # --- buildings (cto I1: only the footprint is touched; its shade is fang_shade's dynamic layer, SH4)
    def add_building(self, bid, x0, y0, x1, y1, h=0.0, gate=False, bump=True):
        """Block (or, for a gate, gate) the footprint cells; returns them (cto I1: only these are touched). `bump`
        False: the caller bumps `nav_version` once for a batch (RO4)."""
        foot = self._cells_in_rect(x0, y0, x1, y1)
        self.buildings[bid] = (foot, gate)
        for k in foot:
            if gate:
                self.gate[k] = 1
            else:
                self.walk[k] = 0
        if bump:
            self.nav_version += 1
        return foot

    def remove_building(self, bid):
        foot, gate = self.buildings.pop(bid)
        blocked, gated = set(), set()
        for f, gt in self.buildings.values():
            (gated if gt else blocked).update(f)
        for k in foot:
            self.walk[k] = self.static_walk[k] if k not in blocked else 0
            self.gate[k] = 1 if k in gated else 0
        self.nav_version += 1
        return foot

    # --- paths
    def dijkstra(self, sources, limit=math.inf, allowed=None):
        """Path lengths (m) from `sources` (cell ids) over walkable cells, 16 neighbours. `allowed` (bytes/bytearray)
        further restricts the cells (e.g. the shade bitmap for a sun-proof path). Stops at `limit` metres."""
        w, h, c = self.w, self.h, self.cell
        walk = self.walk
        ok = walk if allowed is None else bytes(a & b for a, b in zip(walk, allowed))
        dist = [math.inf] * (w * h)
        heap = []
        for s in sources:
            if s >= 0 and ok[s]:
                dist[s] = 0.0
                heap.append((0.0, s))
        heapq.heapify(heap)
        moves = [(dx, dy, c * L, [(vx, vy) for vx, vy in via]) for dx, dy, L, via in _MOVES]
        pop, push = heapq.heappop, heapq.heappush
        while heap:
            d, k = pop(heap)
            if d > dist[k]:
                continue
            j, i = divmod(k, w)
            for dx, dy, L, via in moves:
                ni, nj = i + dx, j + dy
                if ni < 0 or nj < 0 or ni >= w or nj >= h:
                    continue
                nk = nj * w + ni
                nd = d + L
                if nd >= dist[nk] or nd > limit or not ok[nk]:
                    continue
                if via and not all(ok[(j + vy) * w + i + vx] for vx, vy in via):
                    continue
                dist[nk] = nd
                push(heap, (nd, nk))
        return dist

    def cells_near(self, x, y, r):
        """Walkable cells within r of x, y (at least the nearest walkable cell within r + 2 cells)."""
        out = []
        for k in self._cells_in_rect(x - r - 2 * self.cell, y - r - 2 * self.cell, x + r + 2 * self.cell,
                                     y + r + 2 * self.cell):
            cx, cy = self.center(k)
            if self.walk[k] and math.hypot(cx - x, cy - y) <= r + self.cell:
                out.append(k)
        return out

    def sun_gaps(self, rect, shade):
        """The sunlit gaps between shade patches inside `rect` (x0, y0, x1, y1) for one shade layer (`shade[k]` 1 =
        shaded, fang_shade.Shade.layer): a multi-source sweep from every walkable shade cell over walkable sunlit cells
        (8 neighbours). Returns (comp, edges): comp[k] = the shade patch id of a walkable shade cell; edges =
        {(a, b): metres of sun on the shortest crossing from patch a to b}."""
        cells = [k for k in self._cells_in_rect(*rect) if self.walk[k]]
        inside = set(cells)
        comp = {}
        w = self.w
        n_comp = 0
        nb8 = [(dx, dy, math.hypot(dx, dy) * self.cell) for dx, dy, _, _ in _MOVES[:8]]

        def neighbours(k):
            j, i = divmod(k, w)
            for dx, dy, L in nb8:
                nk = (j + dy) * w + i + dx
                if 0 <= i + dx < w and nk in inside:
                    if dx and dy and not (self.walk[j * w + i + dx] and self.walk[(j + dy) * w + i]):
                        continue
                    yield nk, L

        for k in cells:  # shade patches: 8-connected walkable shade cells
            if shade[k] and k not in comp:
                comp[k] = n_comp
                stack = [k]
                while stack:
                    u = stack.pop()
                    for v, _ in neighbours(u):
                        if shade[v] and v not in comp:
                            comp[v] = n_comp
                            stack.append(v)
                n_comp += 1
        dist = {k: 0.0 for k in comp}
        label = dict(comp)
        heap = [(0.0, k) for k in comp]
        heapq.heapify(heap)
        while heap:
            d, u = heapq.heappop(heap)
            if d > dist[u]:
                continue
            for v, L in neighbours(u):
                if shade[v]:
                    continue
                if d + L < dist.get(v, math.inf):
                    dist[v] = d + L
                    label[v] = label[u]
                    heapq.heappush(heap, (d + L, v))
        edges = {}
        for u in label:
            for v, L in neighbours(u):
                if v in label and label[v] != label[u]:
                    a, b = sorted((label[u], label[v]))
                    gap = max(0.0, dist[u] + L + dist[v] - self.cell)
                    if gap < edges.get((a, b), math.inf):
                        edges[(a, b)] = gap
        return comp, edges


def build_nav(m):
    return NavGrid(m)


# --- shade at every bucket (cto SH10) ---------------------------------------------------------------------------------
def shade_layers(m, err=None, buckets=None):
    """{bucket: static shade layer} of map m (fang_shade: the offline file when fresh, else computed here, ~0.15 s a
    bucket, and for a shipped map an error: re-run `python -m arcade.tools.fang_shade_layers`)."""
    from . import fang_shade, fang_sun  # fang_shade imports this module

    s = fang_shade.Shade(m)
    if s.static.packed is None and err is not None and MAPS.get(m.get("id")) is m:
        err.append("SH4 static shade layer file missing or stale: python -m arcade.tools.fang_shade_layers")
    return {b: s.static.get(b) for b in (range(fang_sun.BUCKETS) if buckets is None else buckets)}


def _bottleneck(gaps, need):
    """Smallest "longest sunlit crossing" that links every patch in `need` (a bottleneck spanning tree), or None."""
    parent = {}

    def find(u):
        while parent.get(u, u) != u:
            u = parent[u]
        return u

    worst = 0.0
    for (u, v), g in sorted(gaps.items(), key=lambda e: e[1]):
        if len({find(c) for c in need}) == 1:
            break
        ru, rv = find(u), find(v)
        if ru != rv:
            parent[ru] = rv
            worst = g
    return worst if len({find(c) for c in need}) == 1 else None


def area_shade(nav, layers, a, tier, row, err):
    """One nest area against SH10 at every bucket: each spot shaded (roofed covers pass by rule), the worst sunlit gap
    linking all its spots within the tier (A 13, B 10, C 5 m), and its day-cover spots (not "night exit only") on one
    shade-only patch (a level 1-2 vampire's day path). Writes the worst gap and its bucket into `row`."""
    pad = tier["max_gap_m"] + 12
    rect = (min(s["x"] for s in a["spots"]) - pad, min(s["y"] for s in a["spots"]) - pad,
            max(s["x"] for s in a["spots"]) + pad, max(s["y"] for s in a["spots"]) + pad)
    cells = [nav.cell_of(s["x"], s["y"]) for s in a["spots"]]
    worst, worst_b, sunlit, split = 0.0, None, [], []
    for b, shade in layers.items():
        for s, k in zip(a["spots"], cells):
            if k >= 0 and not shade[k]:
                sunlit.append((b, s["x"], s["y"]))
        comp, gaps = nav.sun_gaps(rect, shade)
        sc = [comp.get(k) for k in cells]
        if None in sc:
            continue  # a sunlit spot: reported above
        g = _bottleneck(gaps, set(sc))
        if g is None or g > worst:
            worst, worst_b = (math.inf if g is None else g), b
        day = {c for s, c in zip(a["spots"], sc) if not s["night_exit_only"]}
        if len(day) > 1:
            dg = _bottleneck(gaps, day)
            split.append((b, None if dg is None else round(dg, 1)))  # <= the area's worst gap, checked below
    row["max_gap_m"] = None if worst == math.inf else round(worst, 1)
    row["max_gap_bucket"] = worst_b
    row["day_cover_spots"] = sum(not s["night_exit_only"] for s in a["spots"])
    for b, x, y in sunlit[:3]:
        err.append(f"M4/SH10 nest spot {a['id']} ({x}, {y}) is sunlit at bucket {b}")
    if len(sunlit) > 3:
        err.append(f"M4/SH10 area {a['id']}: {len(sunlit)} sunlit spot-buckets in all")
    if worst > tier["max_gap_m"]:
        err.append(f"SH10 area {a['id']} sunlit gap {row['max_gap_m']} m > {tier['max_gap_m']} m at bucket {worst_b}")
    row["day_split"] = sorted(split)  # [(bucket, sunlit gap m between the day-cover spots)]
    if split and tier.get("day_link", True):
        err.append(f"M4/SH10 area {a['id']}: spots without night_exit_only are not on one shade-only patch at "
                   f"buckets {[b for b, _ in split][:6]}{'...' if len(split) > 6 else ''}")


# --- client export (cto N2) ------------------------------------------------------------------------------------------
def export_json(m) -> bytes:
    """The static map as compact JSON (sorted keys): the client's copy, never part of a snapshot."""
    return json.dumps(m, separators=(",", ":"), sort_keys=True).encode()


def map_hash(m) -> str:
    return hashlib.sha256(export_json(m)).hexdigest()[:16]


# --- validator (cto M1-M5) -------------------------------------------------------------------------------------------
def _bearing(ax, ay, bx, by):
    return math.degrees(math.atan2(bx - ax, by - ay)) % 360


def _ang(a, b):
    d = abs(a - b) % 360
    return min(d, 360 - d)


def _schema(m, err):
    need = {"id": str, "format": int, "world": list, "play": list, "cell": float, "height": dict, "village": dict,
            "spawns": dict, "tower_sites": list, "water": list, "canopy": list, "trees": list, "crowns": list, "crown_table": dict, "occluders": list,
            "resources": list, "herds": list, "dens": list, "nest_areas": list, "zones": list}
    for key, typ in need.items():
        if not isinstance(m.get(key), typ):
            err.append(f"M1 schema: '{key}' missing or not {typ.__name__}")
    if err:
        return False
    world = m["world"]
    px0, py0, px1, py1 = m["play"]
    if min(world) < RULES["world_min_m"]:
        err.append(f"M1 world {world} smaller than {RULES['world_min_m']} m")
    if not (0 <= px0 < px1 <= world[0] and 0 <= py0 < py1 <= world[1]):
        err.append("M1 play rectangle outside the world")
    hf = m["height"]
    n = hf.get("n", 0)
    if not (2 <= n <= RULES["height_n_max"]) or len(hf.get("data", ())) != n * n:
        err.append(f"M1 heightfield must be n x n with n <= {RULES['height_n_max']}")
    elif any(not isinstance(v, int) or not 0 <= v <= 255 for v in hf["data"]):
        err.append("M1 heightfield values must be ints 0-255")

    def in_play(x, y, what):
        if not (px0 <= x < px1 and py0 <= y < py1):
            err.append(f"M1 {what} at ({x}, {y}) outside the play rectangle")

    def in_world(x, y, what):
        if not (0 <= x < world[0] and 0 <= y < world[1]):
            err.append(f"M1 {what} at ({x}, {y}) outside the world")

    v = m["village"]
    in_play(v["x"], v["y"], "village")
    in_play(*v["storehouse"], "storehouse")
    for p in m["spawns"].get("heroes", []) + m["spawns"].get("villagers", []):
        in_play(*p, "spawn")
    for p in m["tower_sites"]:
        in_play(*p, "tower site")
    for r in m["resources"]:
        if r.get("kind") not in RESOURCE_KINDS:
            err.append(f"M1 resource kind {r.get('kind')!r}")
        in_play(r["x"], r["y"], f"{r.get('kind')} node")
        for b in r.get("bushes", []):
            in_play(*b, "berry bush")
    for hd in m["herds"]:
        in_play(hd["x"], hd["y"], "herd")
    for d in m["dens"]:
        if d.get("kind") not in DEN_KINDS:
            err.append(f"M1 den kind {d.get('kind')!r}")
        in_play(d["x"], d["y"], f"{d.get('kind')} den")
    for a in m["nest_areas"]:
        if a.get("tier") not in RULES["tiers"]:
            err.append(f"M1 nest area {a.get('id')} tier {a.get('tier')!r}")
        for s in a.get("spots", []):
            if s.get("kind") not in SPOT_KINDS or not isinstance(s.get("night_exit_only"), bool) or not isinstance(
                    s.get("mirror", False), bool):
                err.append(f"M1 nest spot {s} kind/night_exit_only")
            in_play(s["x"], s["y"], f"nest spot {a.get('id')}")
    for t in m["trees"]:
        in_world(t[0], t[1], "tree")
    if len(m["crowns"]) != len(m["trees"]):
        err.append(f"M1 {len(m['crowns'])} crowns for {len(m['trees'])} trees")
    for c in m["crowns"]:
        if len(c) != 7 or c[1] not in (0, 1, 2) or c[5] <= 0 or c[6] <= 0:
            err.append(f"M1 crown {c} is not [kind, shape, ox, oy, z, r_h, r_v]")
            break
    for c in m["canopy"]:
        in_world(c[0], c[1], "canopy")
    for o in m["occluders"]:
        if not (o["x0"] < o["x1"] and o["y0"] < o["y1"] and o["h"] > 0):
            err.append(f"M1 occluder {o} is not a box")
        in_world(o["x0"], o["y0"], "occluder")
        in_world(o["x1"] - 1e-6, o["y1"] - 1e-6, "occluder")
    for z in m["zones"]:
        in_world(z["x"], z["y"], f"zone {z.get('kind')}")
    for w in m["water"]:
        for p in w["pts"]:
            in_world(*p, "water")
    return not err


def steepest_slope(m, span=20.0):
    """SH13: the steepest ground rise over `span` metres along the heightfield's rows, columns and diagonals:
    {rise_m, over_m, deg, at: [x, y] of the low end}. Terrain does not cast yet (deferred), which holds only while no
    slope is steeper than the sun's lowest elevation (E_min) over >= 10 m; the validator reports this number."""
    hf = m["height"]
    n, step, data = hf["n"], hf["step"], hf["data"]
    sp = m["world"][0] / (n - 1)
    best = (0.0, 0.0, 0, 0)
    for di, dj in ((1, 0), (0, 1), (1, 1), (1, -1)):
        k = max(1, round(span / (sp * math.hypot(di, dj))))
        over = k * sp * math.hypot(di, dj)
        for j in range(n):
            j2 = j + dj * k
            if not 0 <= j2 < n:
                continue
            for i in range(n - di * k):
                rise = abs(data[j2 * n + i + di * k] - data[j * n + i]) * step
                if rise / over > best[0] / max(best[1], 1e-9):
                    lo = (i, j) if data[j * n + i] <= data[j2 * n + i + di * k] else (i + di * k, j2)
                    best = (rise, over, *lo)
    rise, over, i, j = best
    return {"rise_m": round(rise, 2), "over_m": round(over, 1), "deg": round(math.degrees(math.atan2(rise, over)), 1),
            "at": [round(i * sp, 1), round(j * sp, 1)]}


def _clearance(i, o, rect):
    """Plan distance (m) from occluder i's footprint (a box; a boulder's or root caster's ellipse) to the rectangle,
    0 when they overlap."""
    x0, y0, x1, y1 = rect

    def to_rect(x, y):
        return math.hypot(max(x0 - x, 0.0, x - x1), max(y0 - y, 0.0, y - y1))

    if o["kind"] not in ("rock", "root"):
        return math.hypot(max(x0 - o["x1"], 0.0, o["x0"] - x1), max(y0 - o["y1"], 0.0, o["y0"] - y1))
    if o["kind"] == "rock":
        ex, ey, rx, ry = fang_crowns.rock_footprint(i, o)
    else:
        ex, ey, _z, rx, ry, _rz = root_ellipsoid(o)
    if any(((px - ex) / rx) ** 2 + ((py - ey) / ry) ** 2 <= 1.0 for px, py in ((x0, y0), (x0, y1), (x1, y0), (x1, y1))):
        return 0.0
    return min(to_rect(ex + rx * math.cos(a), ey + ry * math.sin(a)) for a in (k * math.pi / 90 for k in range(180)))


def validate(m, buckets=None):
    """Check a map against M1-M5, the step 3 brief and SH10 (nest shade at every day bucket). Returns (errors,
    report): errors is a list of strings (empty = pass); report holds every measured number (walk times per speed,
    gaps and their buckets, bearings, budgets) for the review. `buckets` limits the shade checks to some buckets (a
    test's modified map has no offline layer file, and computing all 72 takes ~10 s); None = all 72."""
    err = []
    rep = {"map_id": m.get("id")}
    if not _schema(m, err):
        return err, rep
    nav = NavGrid(m)
    rep["nav"] = {"cell_m": nav.cell, "cells": nav.w * nav.h}
    layers = shade_layers(m, err, buckets)
    if nav.cell > RULES["nav_cell_max_m"] or nav.w * nav.h > RULES["nav_cells_max"]:
        err.append(f"I1/M5 nav grid {nav.w}x{nav.h} at {nav.cell} m over the cap")
    vil = m["village"]
    vx, vy = vil["x"], vil["y"]
    v_cell = nav.cell_of(vx, vy)
    if v_cell < 0 or not nav.walk[v_cell]:
        err.append("M2 village centre not walkable")
        return err, rep
    dist = nav.dijkstra([v_cell])
    s_cell = nav.cell_of(*vil["storehouse"])

    def reach(x, y, r=0.0):
        cells = nav.cells_near(x, y, r)
        return min((dist[k] for k in cells), default=math.inf)

    def spawn_ok(x, y, what):
        k = nav.cell_of(x, y)
        if k < 0 or not nav.walk[k] or nav.water[k]:
            err.append(f"M1 {what} spawns at ({x}, {y}) in water/rock/out of bounds")
        elif dist[k] == math.inf:
            err.append(f"M2 {what} at ({x}, {y}) unreachable from the village")

    spawn_ok(*vil["storehouse"], "storehouse")
    for p in m["spawns"]["heroes"]:
        spawn_ok(*p, "hero")
    for p in m["spawns"]["villagers"]:
        spawn_ok(*p, "villager")
    if len(m["spawns"]["heroes"]) < RULES["hero_spawns"]:
        err.append(f"M1 {len(m['spawns']['heroes'])} hero spawns < {RULES['hero_spawns']}")

    def band(name, path_m, lo_hi):
        """Walk time at all three speeds: seconds = path / (3.0 / f), the band scales with f (M3)."""
        row = {}
        for sp in SPEEDS:
            f = SPEEDS[sp]
            t = walk_s(path_m, sp)
            row[sp] = round(t, 1)
            lo, hi = lo_hi[0] * f, lo_hi[1] * f
            if not (lo - 1e-6 <= t <= hi + 1e-6):
                err.append(f"M3 {name}: {t:.1f} s at {sp} outside {lo:.1f}-{hi:.1f} s")
        return row

    # water: shore cells (walkable, next to water) from the storehouse spot
    shore = [k for k in range(nav.w * nav.h) if nav.walk[k] and any(
        0 <= k + o < nav.w * nav.h and nav.water[k + o] for o in (1, -1, nav.w, -nav.w))]
    sall = nav.dijkstra([s_cell])  # node-to-storehouse distances (N3 gather rates use them)
    water_m = min((sall[k] for k in shore), default=math.inf)
    rep["water"] = {"path_m": round(water_m, 1), "s": band("water", water_m, RULES["water_s"])}

    # clearing, forest edge (16 bearings), tower hills
    r0 = RULES["clear_r"]
    for k in nav._cells_in_rect(vx - r0, vy - r0, vx + r0, vy + r0):
        cx, cy = nav.center(k)
        if math.hypot(cx - vx, cy - vy) <= r0 and (not nav.walk[k] or nav.canopy[k]):
            err.append(f"brief: clearing radius {r0} m not clear at ({cx}, {cy})")
            break
    edges = []
    for b in range(16):
        d = 0.0
        hit = math.inf
        while d < 120:
            k = nav.cell_of(*_bearing_pt(vx, vy, b * 22.5, d))
            if k < 0:
                break
            if nav.canopy[k] or nav.water[k]:
                hit = d
                break
            d += 0.5
        edges.append(hit)
    lo, hi = (s * WALK_SPEED for s in RULES["forest_edge_s"])
    rep["forest_edge_m"] = [round(e, 1) for e in edges]
    if any(not lo <= e <= hi for e in edges):
        err.append(f"brief: forest/water edge outside {lo}-{hi} m on some bearing: {rep['forest_edge_m']}")
    g0 = ground(m, vx, vy)
    towers = [t for t in m["tower_sites"]
              if RULES["tower_ring"][0] * r0 <= math.hypot(t[0] - vx, t[1] - vy) <= RULES["tower_ring"][1] * r0
              and ground(m, *t) - g0 >= RULES["tower_rise_m"] and reach(*t) < math.inf]
    rep["tower_rise_m"] = [round(ground(m, *t) - g0, 2) for t in m["tower_sites"]]
    if len(towers) < RULES["tower_sites"]:
        err.append(f"brief: {len(towers)} tower hills at the clearing edge (need {RULES['tower_sites']})")

    # resources
    res = m["resources"]
    rep["resources"] = []
    for kind, key in (("wood", "wood_s"), ("stone", "quarry_s"), ("berries", "berry_s")):
        nodes = [r for r in res if r["kind"] == kind]
        rows = []
        for r in nodes:
            pm = reach(r["x"], r["y"], r.get("r", 0))
            if pm == math.inf:
                err.append(f"M2 {kind} node at ({r['x']}, {r['y']}) unreachable")
                continue
            rows.append({"kind": kind, "path_m": round(pm, 1), "s": band(f"{kind} node", pm, RULES[key]),
                         "from_store_m": round(min((sall[k] for k in nav.cells_near(r["x"], r["y"], r.get("r", 0))),
                                                   default=math.inf), 1)})
        if not rows:
            err.append(f"brief: no reachable {kind} node")
        rep["resources"] += rows
    patches = [r for r in res if r["kind"] == "berries"]
    lo_p, hi_p = RULES["berry_patches"]
    if not lo_p <= len(patches) <= hi_p:
        err.append(f"brief: {len(patches)} berry patches (need {lo_p}-{hi_p})")
    bushes = sum(len(p.get("bushes", [])) for p in patches)
    rep["bushes"] = bushes
    if bushes < RULES["bushes_min"]:
        err.append(f"N3: {bushes} berry bushes < {RULES['bushes_min']}")
    for p in patches:
        for b in p.get("bushes", []):
            k = nav.cell_of(*b)
            if k < 0 or nav.water[k] or reach(b[0], b[1], nav.cell) == math.inf:
                err.append(f"M2 berry bush at {b} unreachable or in water")

    # nest areas
    areas = m["nest_areas"]
    spots = [s for a in areas for s in a["spots"]]
    if len(areas) < RULES["nest_areas"]:
        err.append(f"brief: {len(areas)} nest areas < {RULES['nest_areas']}")
    if len(spots) < RULES["spots_min"]:
        err.append(f"brief: {len(spots)} nest spots < {RULES['spots_min']}")
    for tier in RULES["tiers"]:
        if not any(a["tier"] == tier for a in areas):
            err.append(f"brief: no '{tier}' nest area")
    rep["areas"] = {}
    bearings = {}
    for a in areas:
        tier = RULES["tiers"][a["tier"]]
        row = {"tier": a["tier"], "spots": []}
        if len(a["spots"]) < RULES["spots_per_area"]:
            err.append(f"brief: area {a['id']} has {len(a['spots'])} spots < {RULES['spots_per_area']}")
        for s in a["spots"]:
            k = nav.cell_of(s["x"], s["y"])
            spawn_ok(s["x"], s["y"], f"nest spot {a['id']}")
            if k < 0:
                continue
            pm = dist[k]
            row["spots"].append({"path_m": round(pm, 1),
                                 "s": band(f"village -> nest {a['id']}", pm, tier["band_s"]) if pm < math.inf else None})
            if pm < math.inf:  # owner Q11: 10-30% of the day at every speed
                for sp in SPEEDS:
                    share = walk_s(pm, sp) / day_s(sp)
                    lo_s, hi_s = RULES["settlement_share"]
                    if not lo_s <= share <= hi_s:
                        err.append(f"M3 nest {a['id']} share {share:.2f} of the day at {sp}")
                row["share_of_day"] = round(walk_s(pm) / DAY_S, 3)
        cx = sum(s["x"] for s in a["spots"]) / len(a["spots"])
        cy = sum(s["y"] for s in a["spots"]) / len(a["spots"])
        bearings[a["id"]] = row["bearing"] = round(_bearing(vx, vy, cx, cy), 1)
        area_shade(nav, layers, a, tier, row, err)  # SH10: nest shade, gaps and L1-2 cover at all 72 buckets
        near_m = min((p["path_m"] for p in row["spots"]), default=math.inf)
        row["kills_per_night"] = round(kills_per_night(near_m), 2)
        if tier["max_kills"] is not None and row["kills_per_night"] > tier["max_kills"]:
            err.append(f"N8: area {a['id']} allows {row['kills_per_night']} kills a night > {tier['max_kills']}")
        rep["areas"][a["id"]] = row
    ids = list(bearings)
    for i in range(len(ids)):
        for j in range(i + 1, len(ids)):
            if _ang(bearings[ids[i]], bearings[ids[j]]) < RULES["bearing_sep_deg"]:
                err.append(f"brief: nest areas {ids[i]} and {ids[j]} bearings < {RULES['bearing_sep_deg']} apart")
    # berry patch on the way to the nearest nest area
    near = min(areas, key=lambda a: min((dist[nav.cell_of(s["x"], s["y"])] for s in a["spots"]), default=math.inf))
    if not any(_ang(_bearing(vx, vy, p["x"], p["y"]), bearings[near["id"]]) <= RULES["berry_on_way_deg"]
               for p in patches):
        err.append(f"brief: no berry patch on the way to nest area {near['id']}")

    # the ways in (N9, step 6b Done 3): every lane keeps >= 2 side-by-side free nav cells on each row from LANE_L south
    # of its spot up to the spot, its mouth row is reachable, and no occluder but the nest's own comes within
    # NEST_CLEAR of a lane or a nest's inside (a neighbour's wall, rubble or a linking rock in the way)
    rep["lanes"] = {}
    for sid, rect in nest_lanes(areas).items():
        x0, y0, x1, y1 = rect
        sx = (x0 + x1) / 2
        runs = []
        for k_row in nav._cells_in_rect(sx, y0, sx + 1e-6, y1 - NEST_BACK["crypt"]):
            _cx, cy = nav.center(k_row)
            run = best = 0
            for k in nav._cells_in_rect(x0, cy - 0.1, x1, cy + 0.1):
                run = run + 1 if nav.walk[k] else 0
                best = max(best, run)
            runs.append(best)
        mouth = [k for k in nav._cells_in_rect(x0, y0, x1, y0 + nav.cell) if dist[k] < math.inf]
        clear, by = math.inf, None
        for i, o in enumerate(m["occluders"]):
            if o.get("nest") == sid or (o["kind"] == "root" and o["z0"] >= HEADROOM):
                continue
            c = _clearance(i, o, rect)
            if c < clear:
                clear, by = c, o.get("nest") or f"{o['kind']} {i}"
        rep["lanes"][sid] = {"cells": min(runs, default=0), "clear_m": round(clear, 2), "by": by}
        if min(runs, default=0) < 2 or len(mouth) < 2:
            err.append(f"M2 lane {sid}: {min(runs, default=0)} free cells side by side, {len(mouth)} reachable at its mouth")
        if clear < NEST_CLEAR:
            err.append(f"M2 lane {sid}: {by} within {clear:.2f} m of its lane or inside (< {NEST_CLEAR} m)")

    # herds: band from the village, and each within herd_to_nest_m of one nest area
    if len(m["herds"]) < RULES["herd_zones"]:
        err.append(f"brief: {len(m['herds'])} herd zones < {RULES['herd_zones']}")
    spot_cells = {nav.cell_of(s["x"], s["y"]): a["id"] for a in areas for s in a["spots"]}
    rep["herds"] = []
    for hd in m["herds"]:
        pm = reach(hd["x"], hd["y"], hd.get("r", 0))
        if pm == math.inf:
            err.append(f"M2 herd at ({hd['x']}, {hd['y']}) unreachable")
            continue
        hd_dist = nav.dijkstra(nav.cells_near(hd["x"], hd["y"], 0), limit=RULES["herd_to_nest_m"] + 30)
        to_nest = min(((hd_dist[k], aid) for k, aid in spot_cells.items()), default=(math.inf, None))
        rep["herds"].append({"path_m": round(pm, 1), "s": band("herd", pm, RULES["herd_s"]),
                             "nearest_nest": to_nest[1], "to_nest_m": round(to_nest[0], 1)})
        if to_nest[0] > RULES["herd_to_nest_m"]:
            err.append(f"brief: herd at ({hd['x']}, {hd['y']}) {to_nest[0]:.0f} m from every nest area")
    # dens
    rep["dens"] = []
    for kind in DEN_KINDS:
        dd = [d for d in m["dens"] if d["kind"] == kind]
        if not dd:
            err.append(f"brief: no {kind} den")
        for d in dd:
            pm = reach(d["x"], d["y"], 4.0)
            if pm == math.inf:
                err.append(f"M2 {kind} den at ({d['x']}, {d['y']}) unreachable")
                continue
            rep["dens"].append({"kind": kind, "path_m": round(pm, 1),
                                "s": band(f"{kind} den", pm, RULES["den_s"][kind])})

    # M5 static budgets
    raw = export_json(m)
    gz = len(gzip.compress(raw, 9))
    rep["budgets"] = {"trees": len(m["trees"]), "occluders": len(m["occluders"]), "json_kb": round(len(raw) / 1024),
                      "json_gz_kb": round(gz / 1024, 1), "height_n": m["height"]["n"]}
    if len(m["trees"]) > RULES["trees_max"]:
        err.append(f"M5 {len(m['trees'])} trees > {RULES['trees_max']}")
    if len(m["occluders"]) > RULES["occluders_max"]:
        err.append(f"M5 {len(m['occluders'])} occluders > {RULES['occluders_max']}")
    if gz > RULES["json_gz_max"]:
        err.append(f"M5/N2 map JSON {gz} bytes gzipped > {RULES['json_gz_max']}")
    # SH13: terrain casting is deferred while no slope beats E_min over >= 10 m; the number is always reported
    from . import fang_sun  # fang_sun imports this module
    rep["steepest_slope"] = {"10m": steepest_slope(m, 10.0), "20m": steepest_slope(m, 20.0),
                             "e_min_deg": fang_sun.EL_MIN}
    rep["hash"] = map_hash(m)
    return err, rep


if __name__ == "__main__":  # python -m arcade.games.fang_maps [out.json]: export the client copy (cto N2)
    import sys

    data = export_json(MAPS[DEFAULT_MAP])
    if len(sys.argv) > 1:
        with open(sys.argv[1], "wb") as fh:
            fh.write(data)
    print(MAPS[DEFAULT_MAP]["id"], map_hash(MAPS[DEFAULT_MAP]), len(data), "bytes")
    from . import fang_sun
    for span in (10.0, 20.0):
        sl = steepest_slope(MAPS[DEFAULT_MAP], span)
        print(f"steepest slope over {sl['over_m']} m: {sl['rise_m']} m rise ({sl['deg']} deg, E_min {fang_sun.EL_MIN}) "
              f"at {sl['at']}")
