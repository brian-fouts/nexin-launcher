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

import collections
import gzip
import hashlib
import heapq
import itertools
import json
import math
import operator
import random

from . import fang_crowns, fang_scenery

# --- Rules (numbers brief "Numbers v1" N1/N2/N3 + "Map brief"; the validator's only thresholds) ---------------------
WALK_SPEED = 3.0  # human walk speed at Normal, m/s: the map unit (N1)
DAY_S = 300.0  # Normal day (N1)
NIGHT_S = 240.0
SPEEDS = {"slow": 1.5, "normal": 1.0, "fast": 0.6}  # time factor f: clock and timers x f, unit speeds x 1/f (N1)

# --- size and border (step 5 brief item 1, cto FM1) ------------------------------------------------------------------
PLAY_M = 90.0  # the play rectangle's side: straight crossing 88 m between edge cell centres = 29.3 s at Normal (FM2)
CAM = {"up": 13.5, "back": 11.9, "fov": 42.0}  # fangScene CAM, 18 m away (art 17 step A); vitest checks the map's copy
# The camera the border was sized for (step 5, 22.7 m away). The closer camera (art 17 step A, 2026-12-20) needs less
# border, but the border stays at this size so the map (its world size and every anchor) does not move.
BORDER_CAM = {"up": 17.0, "back": 15.0, "fov": 42.0}
ASPECT_MAX = 21 / 9  # the widest supported screen (the border's sizing)
PLAY_VIEW_ASPECT = 3.1  # wider than any play view: 1280 x 486 is 2.63, a 2560 x 1080 screen (the HUD is fixed px) 3.03
BORDER_PAD_M = 10.0  # FM1: the border = the camera's farthest ground point from a hero on the play edge + 10 m


def cam_reach(cam=CAM, aspect=ASPECT_MAX) -> float:
    """FM1: the farthest flat-ground point (m, plan distance) the game camera shows from the point it looks at: the
    four frustum corner rays from (0, up, back) looking at the origin, fov vertical, met with the ground. The camera
    may turn (brief item 1), so the corner distance applies on every side."""
    cy, cz = cam["up"], cam["back"]
    n = math.hypot(cy, cz)
    fy, fz = -cy / n, -cz / n  # forward (y up, z toward the camera)
    ux, uy, uz = 0.0, -fz, fy  # camera up = right x forward, right = (1, 0, 0)
    ty = math.tan(math.radians(cam["fov"] / 2))
    tx = ty * aspect
    far = 0.0
    for sx in (-1, 1):
        for sy in (-1, 1):
            dx, dy, dz = sx * tx, fy + sy * ty * uy, fz + sy * ty * uz
            if dy >= 0:
                return math.inf
            t = -cy / dy
            far = max(far, math.hypot(t * dx, cz + t * dz))
    return far


def border_m() -> int:
    """The unreachable border round the play rectangle (FM1): cam_reach + 10 m, up to whole 2 m cells."""
    return 2 * math.ceil((cam_reach(BORDER_CAM) + BORDER_PAD_M) / 2)


def enclosure_r(s0: int) -> float:
    """Brief item 4: the enclosure ring's radius r = 10 + 0.15 S0 (1v1 11.2 m, 6v6 17.2 m)."""
    return ENCLOSURE[0] + ENCLOSURE[1] * s0


ENCLOSURE = (10.0, 0.15)
LIT_PAD_M = 8.0  # the ring torches light about r + 8 m (brief item 4)
S0_MAX = 48  # 6v6: 4 x 12 seats
LIT_R_MAX = ENCLOSURE[0] + ENCLOSURE[1] * S0_MAX + LIT_PAD_M  # 25.2 m: the 6v6 lit village

# --- the radii table (brief item 5, cto FM7): one table, read by the game modules and their tests -----------------
# You see and command about what your screen shows; combat ranges stay. Art 17 step A (2026-12-20, game-designer's
# rule): the camera came in from 22.7 to 18 m, so the play view (1280 x 486) shows 18.2 m to each side and 13.9 m ahead
# (was 22.9 / 17.6): the day sights went x k = 0.79 (vampire day sight at least 13 m, the L3 safe sun hop), so bots
# still see only what a player's screen shows. Night vision and the command range stay (game-designer ruling).
RADII = {
    "human_day_see": 20.0,  # x k (was 25 at the 22.7 m camera, 40 before step 5)
    "human_night_see": 8.0, "human_night_lit": 30.0,  # combat (N8, N13): unchanged
    "vampire_day_see": 16.0,  # x k (was 20); never under 13, the L3 safe sun hop
    "vampire_night_see": 25.0,  # night vision: a combat range like lit 50, not a screen range (game-designer, art 17 A)
    "vampire_night_lit": 50.0,  # light is seen from afar (FV1): unchanged
    "eye_bear": 16.0, "eye_boar": 12.0, "eye_wolf": 22.0,  # x 0.625 (25 / 20 / 35)
    "sight_wild": 12.0,  # x 0.625 (20)
    "command_r": 25.0,  # you command what you see: the screen's far corners sit ~30 m out at the 18 m camera (was 30)
    "bell_hear": 45.0,  # half the map: the village and its nearest work sites (was 120)
    "search_s": 20.0,  # a search gives up after this (x f); its end radius stays 6 m (was 40 s)
    "notice_day_s": 60.0,  # day missing notice: > the longest trip (stone 34 s) x 1.5 (was 120)
    "notice_night_s": 60.0,
}


RULES = {
    "play_m": (84.0, 90.0),  # FM1: the play rectangle's side
    "border_pad_m": BORDER_PAD_M,
    "height_spacing_max": 1.0,  # FM1: heightfield spacing over the world
    "cross_median_s": 30.0,  # FM2: edge-to-edge crossings, W-E and S-N, at Normal (x f at Slow / Fast)
    "cross_max_s": 36.0,
    "verb_max_s": 5.0,  # FM3 / brief item 2: every walkable cell to its nearest verb cell
    "verb_median_s": 3.0,
    "path_verb_m": 6.0,  # on every crossing path a verb within 6 m (2 s) of the walker ...
    "path_gap_s": 5.0,  # ... and the longest stretch without one <= 5 s (15 m)
    "density_m": 6.0,  # FM4: no walkable 6 x 6 m window outside the village ground and paths without an object
    "water_s": (3.0, 6.0),  # from the storehouse spot
    "berry_s": (5.0, 10.0),
    "berry_patches": (2, 3),
    "berry_on_way_deg": 30.0,  # one patch lies within this bearing of the nearest nest area (the "on the way" risk)
    "bushes_min": 15,  # N3: 1.5 x S0 food a day in 5-food bushes at 6v6 (S0 = 48): ceil(72 / 5)
    "forest_edge_s": (8.0, 11.0),  # the clearing's edge (first canopy or water) on every one of 16 bearings
    "quarry_s": (10.0, 15.0),  # the one quarry
    "stone_min_s": 10.0,  # no stone face under 10 s (cheap stone would give the turtle stone walls on day 1, N10 V2)
    "stone_faces_max": 3,  # the quarry + at most 2 small faces
    "wood_s": (3.0, 8.0),  # the nearest wood node
    "herd_s": (8.0, 15.0),
    "herd_zones": 3,
    "herd_to_nest_m": 30.0,  # each herd zone within this path length of one nest area's nearest spot
    "den_s": {"wolf": (12.0, 20.0), "bear": (15.0, 25.0), "boar": (0.0, 999.0)},
    "clear_r": 23.0,  # the 6v6 enclosure r 17.2 m + a 6 m build margin
    "lit_r_max": LIT_R_MAX,  # the 6v6 lit village (r + 8 m)
    "lit_share_max": 0.25,  # village + lit pools of the 6v6 bot plan, share of the play area
    "nest_lit_clear_m": 8.0,  # every nest spot >= the lit radius + 8 m from the village centre (the vampire wakes dark)
    "dark_m": LIT_R_MAX + 8.0,  # the quarry and >= 1 wood node this far out: night work has a price (N10 V1/H3)
    "tower_sites": 2,
    "tower_rise_m": 2.0,  # a tower hill stands at least this much above the village ground
    "tower_ring": (0.6, 1.25),  # tower hill distance from the village centre, x clear_r ("at the clearing edge")
    "nest_areas": 3,
    "spots_min": 9,  # 6 vampires at most, 3 per area
    "spots_per_area": 3,
    "bearing_sep_deg": 60.0,
    "tiers": {  # nest area tiers: walk band at Normal (s) and the longest sunlit gap between its spots (m)
        # day_link: its day-cover spots must share one shade-only patch at every bucket; False (A, 6b live round 1
        # ruling): they may split, the sunlit gap between them then <= max_gap_m (one L3 hop), each split recorded
        "near": {"band_s": (11.0, 14.0), "max_gap_m": 13.0, "day_link": False},  # A "Hollow": L3 hop 13 m
        "mid": {"band_s": (14.0, 19.0), "max_gap_m": 10.0},  # B "Crypt"
        "far": {"band_s": (19.0, 25.0), "max_gap_m": 5.0},  # C "Deep Wood": fully shaded links
    },
    "shade_link_spots": 6,  # N9: >= 6 of the 9 spots have a 0-sun path (every bucket) to a spot in another area
    "find_day": (0.5, 1.0),  # N9: a no-clue find takes 1/2 - 1 day (one hero)
    "hero_spawns": 6,
    "vampire_speed": 4.5,  # N1
    "kill_cycle_s": 22.0,  # N8: 10 s approach + 2-5 s kill + 4 s feed + 6 s hide at L3 (the hidden, slowest cycle)
    # M5 static budgets (cto I1 / R1-R2 / N2)
    "nav_cell_max_m": 2.0,
    "nav_cells_max": 40_000,
    "height_n_max": 256,
    "trees_max": 3000,  # instanced per kind x LOD (R1); far LOD <= 100 triangles each
    "occluders_max": 300,
    "scenery_max": 2000,
    "json_gz_max": 150 * 1024,
    "max_slope": 0.6,  # rise per metre above which a cell is a cliff (not walkable)
}

# --- scenery (cto FM5, art 13.1): the one table is fang_scenery.KINDS (walk / sight / shade flags, footprints); the
# map lists rows [kind, x, y, variant, yaw_deg, scale] (fang_scenery.item). The boulder and ruin_low kinds stay map
# occluders here ("rock" / "ruin": they block walking and cast the server's shade), so no scenery row casts shade.
TALL_M = 1.2  # nothing taller within 1.5 m of a verb's use point (art 13.3)
TALL_CLEAR_M = 1.5
SCENERY_TRIS_MAX = 140_000  # the whole map's scenery at the game LOD (art 13.7)


def prop_reach(p) -> float:
    """The footprint's farthest point from the row's x, y (m)."""
    f = fang_scenery.footprint(p)
    return f[3] if f[0] == "circle" else math.hypot(f[3], f[4])


def prop_cells(nav, p):
    """The nav cells a blocking prop covers: cell centres inside its footprint grown by a body (ROCK_BODY_R)."""
    rr = prop_reach(p) + ROCK_BODY_R
    x, y = p[1], p[2]
    return [k for k in nav._cells_in_rect(x - rr, y - rr, x + rr, y + rr)
            if fang_scenery.covers(p, *nav.center(k), pad=ROCK_BODY_R)]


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
    """Fang Vale, step 5 (small dense map, docs/arcade/of-fire-and-fang.md "Step 5 brief"): a 90 x 90 m play
    rectangle inside a border computed from the game camera (border_m, FM1). Village clearing centre-south, river along
    the south edge, a forest ring just past the clearing, nest areas Hollow (W, near), Crypt (NE, mid), Deep Wood
    (NNW, far) on the edges, a quarry east in the dark, a wood node at every tree group and prop groups filling every
    bare 6 x 6 m window (FM4). Anchors are hand placed in play-local metres (L); `validate()` prints every number."""
    B = float(border_m())
    P = PLAY_M
    world = int(round(P + 2 * B))
    play = [B, B, B + P, B + P]

    def L(u, v):
        return [round(B + u, 2), round(B + v, 2)]

    vx, vy = L(45, 26.5)  # village centre: water 24.5 m south (the forest-edge ray), north corners ~70 m
    store = L(45, 18.5)
    # the river along the south edge: its north bank is the play's bottom 2 m row (water verb all along); far bank in
    # the border. The centre line stays 1.5-2.5 m south of the play edge (row 0 water, row 1 dry).
    river = {"kind": "river", "width": 8.0,
             "pts": [L(u, -2.0 + 0.5 * math.sin(u / 9.0)) for u in range(-int(B), int(P + B) + 1, 10)]}
    towers = [L(27, 45), L(63, 45)]  # 25.8 m from the centre: at the clearing edge (tower_ring x clear_r 23)

    areas = [
        {"id": "A", "name": "Hollow", "tier": "near", "spots": [  # W, 33-38 m: two caves + a hollow tree, 34-40 m walk
            {"x": L(16, 50)[0], "y": L(16, 50)[1], "kind": "cave", "night_exit_only": False},
            {"x": L(12, 33)[0], "y": L(12, 33)[1], "kind": "cave", "mirror": True, "night_exit_only": False},
            {"x": L(9, 15.5)[0], "y": L(9, 15.5)[1], "kind": "hollow-tree", "night_exit_only": True},
        ]},
        {"id": "B", "name": "Crypt", "tier": "mid", "spots": [  # NE, 44-55 m: two crypts side by side, the cellar behind
            {"x": L(78, 56)[0], "y": L(78, 56)[1], "kind": "crypt", "mirror": True, "night_exit_only": False},
            {"x": L(84, 56)[0], "y": L(84, 56)[1], "kind": "crypt", "night_exit_only": False},
            {"x": L(81, 67.5)[0], "y": L(81, 67.5)[1], "kind": "cellar", "night_exit_only": True},
        ]},
        {"id": "C", "name": "Deep Wood", "tier": "far", "spots": [  # NNW on the north edge, 58-63 m: closed canopy
            {"x": L(16.5, 82)[0], "y": L(16.5, 82)[1], "kind": "deep-wood", "night_exit_only": False},
            {"x": L(31.5, 85)[0], "y": L(31.5, 85)[1], "kind": "hollow-tree", "night_exit_only": False},
            {"x": L(46, 86)[0], "y": L(46, 86)[1], "kind": "deep-wood", "night_exit_only": False},
        ]},
    ]

    berries = [
        # 22 m out: the bushes stay inside the forest ring (canopy from 24.5 m)
        {"kind": "berries", "x": L(23, 35)[0], "y": L(23, 35)[1], "r": 6.0},  # W: on the way to the Hollow (the risk)
        {"kind": "berries", "x": L(64, 13)[0], "y": L(64, 13)[1], "r": 6.0},
        {"kind": "berries", "x": L(53, 48)[0], "y": L(53, 48)[1], "r": 6.0},
    ]
    for b in berries:  # 5-food bushes in a ring inside the patch
        n = 6 if b is berries[0] else 5
        b["bushes"] = [[round(b["x"] + 3.5 * math.cos(2 * math.pi * k / n), 1),
                        round(b["y"] + 3.5 * math.sin(2 * math.pi * k / n), 1)] for k in range(n)]
    quarry = L(84, 30)
    face = L(63, 77)
    herds = [{"x": L(8, 6)[0], "y": L(8, 6)[1], "r": 10.0}, {"x": L(60, 63)[0], "y": L(60, 63)[1], "r": 10.0},
             {"x": L(26, 62)[0], "y": L(26, 62)[1], "r": 10.0}]
    dens = [{"kind": "wolf", "x": L(70, 80)[0], "y": L(70, 80)[1]}, {"kind": "wolf", "x": L(4, 66)[0], "y": L(4, 66)[1]},
            {"kind": "bear", "x": L(86, 85)[0], "y": L(86, 85)[1]}, {"kind": "boar", "x": L(72, 6)[0], "y": L(72, 6)[1]}]

    # boulders first (fang_crowns.ROCK_FIT holds 12 fits, by occluder index): the quarry's two faces, the small face,
    # a few prop-group boulders off every lane and path
    occ = [
        {"kind": "rock", "x0": quarry[0] + 1.5, "y0": quarry[1] - 6.0, "x1": quarry[0] + 5.5, "y1": quarry[1] - 2.0, "h": 2.6},
        {"kind": "rock", "x0": quarry[0] + 1.0, "y0": quarry[1] + 2.5, "x1": quarry[0] + 5.0, "y1": quarry[1] + 6.0, "h": 2.2},
        {"kind": "rock", "x0": face[0] + 1.2, "y0": face[1] - 1.0, "x1": face[0] + 3.6, "y1": face[1] + 1.6, "h": 1.8},
        {"kind": "rock", "x0": L(36, 70)[0], "y0": L(36, 70)[1], "x1": L(38.2, 72)[0], "y1": L(38.2, 72)[1], "h": 1.7},
        {"kind": "rock", "x0": L(70, 40)[0], "y0": L(70, 40)[1], "x1": L(72, 41.8)[0], "y1": L(72, 41.8)[1], "h": 1.6},
        {"kind": "rock", "x0": L(3, 44)[0], "y0": L(3, 44)[1], "x1": L(5, 46)[0], "y1": L(5, 46)[1], "h": 1.8},
        {"kind": "ruin", "x0": L(85, 12)[0], "y0": L(85, 12)[1], "x1": L(87.5, 13)[0], "y1": L(87.5, 13)[1], "h": 1.2},
    ]
    resources = [{"kind": "stone", "x": quarry[0], "y": quarry[1], "r": 5.0},
                 {"kind": "stone", "x": face[0], "y": face[1], "r": 3.0, "face": True}]

    # wood: a node at every tree group (r 3.5), on a ~15 m lattice over the forest, never on a lane, a spot, a herd's
    # middle, a den, a berry patch, the quarry or the clearing; one at the clearing edge is the nearest (wood_s)
    keep_off = ([(s["x"], s["y"], 9.0) for a in areas for s in a["spots"]] + [(b["x"], b["y"], 9.0) for b in berries]
                + [(h["x"], h["y"], 6.0) for h in herds] + [(d["x"], d["y"], 6.0) for d in dens]
                + [(quarry[0], quarry[1], 9.0), (face[0], face[1], 6.0)] + [(t[0], t[1], 6.0) for t in towers])
    wood = [L(33, 52), L(72, 21.5), L(3, 27), L(86, 43), L(5, 44)]  # the nearest (E), the west and east edges
    for gu in range(0, 91, 15):
        for gv in range(0, 91, 15):
            u, v = gu + (7.5 if (gv // 15) % 2 else 0) + 3.0, gv + 4.0
            if not (3 <= u <= 87 and 7 <= v <= 87):
                continue
            x, y = L(u, v)
            if math.hypot(x - vx, y - vy) < 29 or any(math.hypot(x - a, y - b) < r for a, b, r in keep_off):
                continue
            if any(math.hypot(x - w[0], y - w[1]) < 11 for w in wood):
                continue
            wood.append([x, y])
    for w in wood:
        resources.append({"kind": "wood", "x": w[0], "y": w[1], "r": 3.5})
    for b in berries:
        resources.append(b)

    # canopy: a ring just past the clearing (forest edge 24-33 m on every bearing), then forest everywhere else in play
    # and in the border to 38 m out (the camera's ground reach), skipping the berry glades, the quarry, the tower hills
    # and the river; a tight disk over every wood node (its tree group)
    open_ = ([(b["x"], b["y"], 7.5) for b in berries] + [(quarry[0], quarry[1], 8.5), (face[0], face[1], 4.0)]
             + [(t[0], t[1], 6.5) for t in towers])
    canopy = []

    def add(x, y, r, bank=3.0, glade=0.0):
        if _river_dist(river, x, y) < river["width"] / 2 + bank or any(
                math.hypot(x - a, y - b) < q - glade for a, b, q in open_):
            return
        canopy.append([round(x, 1), round(y, 1), r])

    for k in range(24):  # the ring closes up to the river bank and the berry bushes (they sit at the forest edge)
        x, y = _bearing_pt(vx, vy, 15.0 * k + 7.5, 29.0)
        add(x, y, 4.5, bank=1.0, glade=2.5)
    step = 7.0
    for gi in range(-6, 20):
        for gj in range(-6, 20):
            x, y = B + gi * step + (step / 2 if gj % 2 else 0), B + gj * step
            if not (B - 38 <= x <= B + P + 38 and B - 38 <= y <= B + P + 38):
                continue
            if math.hypot(x - vx, y - vy) < 33.5:
                continue
            add(x, y, 4.8)
    for w in wood:
        canopy.append([round(w[0], 1), round(w[1], 1), 4.0])

    heights = _vale_heights(world, 256, (vx, vy), towers, river, play)
    nests = nest_occluders(areas)
    occ += [o for o in nests if o.get("model") != "deepwood"]  # the Crypt's walls, the Hollow's rocks: no tree inside
    trees = _scatter_trees(canopy, river, occ, play, world, seed=1716, keep=lambda x, y: tree_kept(areas, x, y))
    occ += [o for o in nests if o.get("model") == "deepwood"]
    hero = [[round(vx + 6 * math.cos(2 * math.pi * k / 6), 1), round(vy + 6 * math.sin(2 * math.pi * k / 6), 1)]
            for k in range(6)]
    cx = lambda aid: [round(sum(s[c] for s in next(a for a in areas if a["id"] == aid)["spots"]) / 3, 1) for c in "xy"]
    zones = [{"kind": "clearing", "x": vx, "y": vy, "r": RULES["clear_r"]},
             {"kind": "riverbank", "x": vx, "y": B + 4.0, "r": 14.0},
             {"kind": "quarry", "x": quarry[0], "y": quarry[1], "r": 9.0},
             {"kind": "hollow", "x": cx("A")[0], "y": cx("A")[1], "r": 14.0},
             {"kind": "crypt", "x": cx("B")[0], "y": cx("B")[1], "r": 12.0},
             {"kind": "deepwood", "x": cx("C")[0], "y": cx("C")[1], "r": 20.0}]
    # paths (FM4, art 13.2): trodden ways from the village edge to the water, the quarry and the three nest areas
    paths = [
        {"w": 2.0, "pts": [L(45, 8), L(45, 3)]},
        {"w": 2.0, "pts": [L(66, 28), L(76, 30), L(80, 30)]},
        {"w": 2.0, "pts": [L(24, 28), L(16, 27), L(12, 25)]},
        {"w": 2.0, "pts": [L(60, 44), L(68, 48), L(76, 51)]},
        {"w": 2.0, "pts": [L(42, 50), L(38, 62), L(36, 74), L(38, 79)]},
    ]
    m = {
        "id": "fang-vale", "format": 2, "name": "Fang Vale",
        "world": [world, world], "play": play, "cell": 2.0, "cam": dict(CAM, aspect_max=round(ASPECT_MAX, 4)),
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
        "paths": paths,
        "scenery": [],
    }
    m["scenery"] = _scatter_props(m, seed=2026)
    return m


def _vale_heights(world, n, village, towers, river, play):
    """1 byte per 0.1 m: gentle rolling ground (~2 m), flat village, two tower hills (+4.5 m), a river bed, and low hills
    rising at the world's edge (past the camera's reach)."""
    sp = world / (n - 1)
    out = []
    vx, vy = village
    # the river only matters within `lim` of it: a segment counts only where its box grown by lim holds the point (a
    # point outside every such box is >= lim away, so the result is the same as the full min; FM6 speed)
    lim = river["width"] / 2 + 4
    pts = river["pts"]
    segs = [(*pts[i], *pts[i + 1]) for i in range(len(pts) - 1)]
    boxes = [(min(a, c) - lim, min(b, d) - lim, max(a, c) + lim, max(b, d) + lim) for a, b, c, d in segs]
    for j in range(n):
        y = j * sp
        for i in range(n):
            x = i * sp
            h = 4.0 + 0.6 * math.sin(x / 19.0) * math.cos(y / 23.0) + 0.4 * math.sin((x + y) / 31.0)
            dv = math.hypot(x - vx, y - vy)
            if dv < 34:  # flatten the clearing
                w = max(0.0, (dv - 24) / 10)
                h = 4.0 * (1 - w) + h * w
            for tx, ty in towers:
                h += 4.5 * math.exp(-((x - tx) ** 2 + (y - ty) ** 2) / (2 * 6.0 ** 2))
            near = [g for g, (x0, y0, x1, y1) in zip(segs, boxes) if x0 <= x <= x1 and y0 <= y <= y1]
            dr = min(_seg_dist(x, y, *g) for g in near) if near else math.inf
            if dr < lim:
                h -= 1.6 * (1 - max(0.0, dr - river["width"] / 2) / 4)
            edge = min(x, world - x, y, world - y)
            if edge < 12:  # far hills frame the border
                h += (12 - edge) * 0.15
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
        self.gate = bytearray(size)  # 1 = a gate's footprint (cto S2 gate)
        self.barred = bytearray(size)  # 1 = a gate with its bar: humans pass, nobody else (0: broken, RP-R15)
        self.vgate = bytearray(size)  # 1 = shut as far as the vampires' side knows: their paths (fang_sabotage)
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
        self._rock_at = None  # (i, j) -> rocks whose ellipse box touches that cell (in_rock)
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
        # scenery props (FM5): the blocking kinds (stump, log, fence, cart, woodpile, stakes) close the cells their
        # footprint + a body covers; the rest (grass, fern, litter, small rocks, outcrops, bushes) are walked through
        self.prop_cells = set()
        for p in m.get("scenery", ()):
            if fang_scenery.blocks_walk(p):
                for k in prop_cells(self, p):
                    if not self.water[k]:
                        self.walk[k] = 0
                        self.prop_cells.add(k)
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
        """The boulder (ex, ey, rx, ry) whose walk ellipse holds the point, or None. Step 5: the rocks are listed per
        nav cell their ellipse's box touches (the 90 m map's 130 root hollows made the plain loop a tick cost)."""
        if self._rock_at is None:
            at: dict = {}
            for r in self.rocks:
                ex, ey, rx, ry = r
                i0, i1 = int((ex - rx - self.x0) // self.cell), int((ex + rx - self.x0) // self.cell)
                j0, j1 = int((ey - ry - self.y0) // self.cell), int((ey + ry - self.y0) // self.cell)
                for j in range(j0, j1 + 1):
                    for i in range(i0, i1 + 1):
                        at.setdefault((i, j), []).append(r)
            self._rock_at = at
        for r in self._rock_at.get((int((x - self.x0) // self.cell), int((y - self.y0) // self.cell)), ()):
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
                self.gate[k] = self.barred[k] = self.vgate[k] = 1
            else:
                self.walk[k] = 0
        if bump:
            self.nav_version += 1
        return foot

    def set_barred(self, bid, on):
        """A gate's bar broken or mended: who may step through (the paths follow `vgate`, so no nav bump)."""
        for k in self.buildings[bid][0]:
            self.barred[k] = int(on)

    def remove_building(self, bid):
        foot, gate = self.buildings.pop(bid)
        blocked, gated = set(), set()
        for f, gt in self.buildings.values():
            (gated if gt else blocked).update(f)
        for k in foot:
            self.walk[k] = self.static_walk[k] if k not in blocked else 0
            self.gate[k] = self.barred[k] = self.vgate[k] = 1 if k in gated else 0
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

    def astar(self, a, b):
        """(path length m, [cells]) of the shortest 16-neighbour walk from cell a to cell b (Euclidean heuristic: the
        same lengths as `dijkstra`, a few hundred cells expanded for an edge-to-edge crossing); (inf, []) if none."""
        w, h, c = self.w, self.h, self.cell
        walk = self.walk
        if a < 0 or b < 0 or not walk[a] or not walk[b]:
            return math.inf, []
        bj, bi = divmod(b, w)
        moves = [(dx, dy, c * L, via) for dx, dy, L, via in _MOVES]
        g = {a: 0.0}
        came = {a: -1}
        aj, ai = divmod(a, w)
        heap = [(c * math.hypot(ai - bi, aj - bj), 0.0, a)]
        while heap:
            _f, d, k = heapq.heappop(heap)
            if k == b:
                out = [k]
                while came[out[-1]] >= 0:
                    out.append(came[out[-1]])
                return d, out[::-1]
            if d > g[k]:
                continue
            j, i = divmod(k, w)
            for dx, dy, L, via in moves:
                ni, nj = i + dx, j + dy
                if ni < 0 or nj < 0 or ni >= w or nj >= h:
                    continue
                nk = nj * w + ni
                nd = d + L
                if not walk[nk] or nd >= g.get(nk, math.inf):
                    continue
                if via and not all(walk[(j + vy) * w + i + vx] for vx, vy in via):
                    continue
                g[nk] = nd
                came[nk] = k
                heapq.heappush(heap, (nd + c * math.hypot(ni - bi, nj - bj), nd, nk))
        return math.inf, []

    def cells_near(self, x, y, r):
        """Walkable cells within r of x, y (at least the nearest walkable cell within r + 2 cells)."""
        out = []
        for k in self._cells_in_rect(x - r - 2 * self.cell, y - r - 2 * self.cell, x + r + 2 * self.cell,
                                     y + r + 2 * self.cell):
            cx, cy = self.center(k)
            if self.walk[k] and math.hypot(cx - x, cy - y) <= r + self.cell:
                out.append(k)
        return out

    def sun_adjacency(self, rect):
        """The walkable cells inside `rect` and their 8-neighbours (no corner cutting), built once per area and reused
        for every bucket (cto FM6: the validator's cost). ([cells], {k: [(nk, metres)]})"""
        cells = [k for k in self._cells_in_rect(*rect) if self.walk[k]]
        inside = set(cells)
        w = self.w
        nb8 = [(dx, dy, math.hypot(dx, dy) * self.cell) for dx, dy, _, _ in _MOVES[:8]]
        adj = {}
        for k in cells:
            j, i = divmod(k, w)
            row = []
            for dx, dy, L in nb8:
                nk = (j + dy) * w + i + dx
                if 0 <= i + dx < w and nk in inside:
                    if dx and dy and not (self.walk[j * w + i + dx] and self.walk[(j + dy) * w + i]):
                        continue
                    row.append((nk, L))
            adj[k] = row
        return cells, adj

    def sun_gaps(self, rect, shade, adjacency=None):
        """The sunlit gaps between shade patches inside `rect` (x0, y0, x1, y1) for one shade layer (`shade[k]` 1 =
        shaded, fang_shade.Shade.layer): a multi-source sweep from every walkable shade cell over walkable sunlit cells
        (8 neighbours). Returns (comp, edges): comp[k] = the shade patch id of a walkable shade cell; edges =
        {(a, b): metres of sun on the shortest crossing from patch a to b}. `adjacency`: sun_adjacency(rect), reused."""
        cells, adj = adjacency or self.sun_adjacency(rect)
        comp = {}
        n_comp = 0

        def neighbours(k):
            return adj[k]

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


# --- verbs, paths and density (step 5 brief item 2, cto FM3 / FM4) --------------------------------------------------
def shore_cells(nav):
    """Walkable cells next to water (the water edge verb)."""
    n = nav.w * nav.h
    return [k for k in range(n) if nav.walk[k] and any(
        0 <= k + o < n and nav.water[k + o] and (o in (nav.w, -nav.w) or (k + o) // nav.w == k // nav.w)
        for o in (1, -1, nav.w, -nav.w))]


def village_cells(nav, m):
    """The village build ground: cells within clear_r of the village centre."""
    vx, vy = m["village"]["x"], m["village"]["y"]
    r = RULES["clear_r"]
    return {k for k in nav._cells_in_rect(vx - r, vy - r, vx + r, vy + r)
            if math.hypot(nav.center(k)[0] - vx, nav.center(k)[1] - vy) <= r}


def path_cells(nav, m):
    """Cells whose centre lies on a map path (w wide)."""
    out = set()
    for pth in m.get("paths", ()):
        half = pth["w"] / 2
        for a, b in zip(pth["pts"], pth["pts"][1:]):
            for k in nav._cells_in_rect(min(a[0], b[0]) - half, min(a[1], b[1]) - half, max(a[0], b[0]) + half,
                                        max(a[1], b[1]) + half):
                if _seg_dist(*nav.center(k), *a, *b) <= half:
                    out.add(k)
    return out


def verb_cells(nav, m, permanent=False):
    """Brief item 2: the cells where you can act. Wood nodes (never run out), stone faces, the water edge, dens, nest
    spots, the storehouse and the village build ground always; berry bushes (refill at dawn) and herd zones (can be
    hunted out) unless `permanent` (FM3's run with every depleting node removed)."""
    out = set(shore_cells(nav)) | {k for k in village_cells(nav, m) if nav.walk[k]}
    out.update(nav.cells_near(*m["village"]["storehouse"], 2.0))
    for r in m["resources"]:
        if r["kind"] == "berries":
            if not permanent:
                for b in r["bushes"]:
                    out.update(nav.cells_near(b[0], b[1], 1.0))
        else:
            out.update(nav.cells_near(r["x"], r["y"], r.get("r", 0)))
    if not permanent:
        for hd in m["herds"]:
            out.update(nav.cells_near(hd["x"], hd["y"], hd.get("r", 0)))
    for d in m["dens"]:
        out.update(nav.cells_near(d["x"], d["y"], 4.0))
    for a in m["nest_areas"]:
        for s in a["spots"]:
            out.update(nav.cells_near(s["x"], s["y"], 2.0))
    return {k for k in out if nav.walk[k]}


def use_points(m):
    """The verb objects' use points (art 13.3: nothing taller than 1.2 m within 1.5 m): nodes, bushes, spots, store."""
    pts = [tuple(m["village"]["storehouse"])]
    for r in m["resources"]:
        pts += [tuple(b) for b in r.get("bushes", ())] or [(r["x"], r["y"])]
    pts += [(s["x"], s["y"]) for a in m["nest_areas"] for s in a["spots"]]
    pts += [(d["x"], d["y"]) for d in m["dens"]]
    return pts


def object_cells(nav, m):
    """Cells holding a scenery object (FM4): a tree trunk, a prop, a boulder / ruin / nest wall."""
    out = set()
    for t in m["trees"]:
        out.add(nav.cell_of(t[0], t[1]))
    for p in m.get("scenery", ()):
        out.add(nav.cell_of(p[1], p[2]))
    for i, o in enumerate(m["occluders"]):
        if o["kind"] == "root" and o["z0"] >= HEADROOM:
            continue
        out.update(nav._cells_in_rect(o["x0"], o["y0"], o["x1"], o["y1"]))
        out.add(nav.cell_of((o["x0"] + o["x1"]) / 2, (o["y0"] + o["y1"]) / 2))
    out |= nav.prop_cells | nav.rock_cells
    out.discard(-1)
    return out


def density_gaps(nav, m, objects=None, verbs=None, skip=None):
    """FM4: every all-walkable 6 x 6 m window (3 x 3 nav cells) outside the village ground and the paths with no
    scenery object and no verb cell in it, as its lower-left cell."""
    n = int(round(RULES["density_m"] / nav.cell))
    objects = object_cells(nav, m) if objects is None else objects
    verbs = verb_cells(nav, m) if verbs is None else verbs
    skip = (village_cells(nav, m) | path_cells(nav, m)) if skip is None else skip
    full = objects | verbs
    gaps = []
    for j in range(nav.h - n + 1):
        for i in range(nav.w - n + 1):
            cells = [(j + dj) * nav.w + i + di for dj in range(n) for di in range(n)]
            if any(not nav.walk[k] or k in skip for k in cells):
                continue
            if not any(k in full for k in cells):
                gaps.append(j * nav.w + i)
    return gaps


PROP_MIX = {  # prop groups (art 13.3): weights by ground; (kind, variant)
    "forest": {("fern", 0): 3, ("litter", 0): 2, ("stump", 0): 0.6, ("stump", 1): 0.6, ("log", 0): 0.4, ("log", 1): 0.2,
               ("rocks_small", 0): 1.2, ("bush", 0): 0.5, ("bush", 1): 0.5, ("grass", 2): 0.8},
    "open": {("grass", 0): 1.5, ("grass", 1): 1.5, ("rocks_small", 0): 1.5, ("bush", 1): 1.2, ("fern", 0): 0.8,
             ("stump", 0): 0.6, ("outcrop", 0): 0.4, ("litter", 0): 0.5, ("woodpile", 0): 0.15, ("fence", 1): 0.15,
             ("cart", 1): 0.08},
}


def _scatter_props(m, seed):
    """Prop groups (art 13.3, FM4): clusters of 3-7 mixed kinds (fang_scenery.item), seeded yaw / scale; a floor lattice (~6 m) for the
    look, then one group in every 6 x 6 m window still bare. Nothing in a nest lane, on a path or on the village
    ground; blocking kinds keep 3 m from every verb use point; bushes stay under 1.2 m within 1.5 m of one."""
    rng = random.Random(seed)
    nav = NavGrid(m)
    verbs = verb_cells(nav, m)
    vil, pth = village_cells(nav, m), path_cells(nav, m)
    skip = vil | pth
    lanes = list(nest_lanes(m["nest_areas"]).values())
    uses = use_points(m)
    objects = object_cells(nav, m)
    props = []

    def near_use(x, y, r):
        return any((x - ux) ** 2 + (y - uy) ** 2 < r * r for ux, uy in uses)

    def in_lane(x, y, pad):
        return any(x0 - pad <= x <= x1 + pad and y0 - pad <= y <= y1 + pad for x0, y0, x1, y1 in lanes)

    def group(x, y):
        k0 = nav.cell_of(x, y)
        mix = PROP_MIX["forest" if k0 >= 0 and nav.canopy[k0] else "open"]
        kinds, weights = list(mix), list(mix.values())
        blockers = 0
        for _ in range(rng.randint(3, 7)):
            kind, var = rng.choices(kinds, weights)[0]
            px, py = x + rng.uniform(-1.8, 1.8), y + rng.uniform(-1.8, 1.8)
            k = nav.cell_of(px, py)
            if k < 0 or not nav.walk[k] or k in skip or in_lane(px, py, 1.0):
                continue
            p = fang_scenery.item(kind, px, py, var, seed=seed)
            if fang_scenery.blocks_walk(p):
                cells = prop_cells(nav, p)
                if blockers or near_use(px, py, 3.0) or in_lane(px, py, 3.0) or any(
                        c in skip or c in verbs or not nav.walk[c] for c in cells):
                    p = fang_scenery.item("fern", px, py, 0, seed=seed)
                else:
                    blockers += 1
            if fang_scenery.height(p) > TALL_M and near_use(px, py, TALL_CLEAR_M + prop_reach(p)):
                p = fang_scenery.item("bush", px, py, 1, seed=seed)  # the low bush: under the 1.2 m rule
            props.append(p)
            objects.add(k)

    x0, y0, x1, y1 = m["play"]
    for gx in range(int(x0) + 3, int(x1), 6):  # step 5: dense (the owner: "we spend our time interacting with it")
        for gy in range(int(y0) + 3, int(y1), 6):
            x, y = gx + rng.uniform(-2.5, 2.5), gy + rng.uniform(-2.5, 2.5)
            k = nav.cell_of(x, y)
            if k >= 0 and nav.walk[k] and k not in skip and k not in verbs and not in_lane(x, y, 1.0):
                group(x, y)
    n = int(round(RULES["density_m"] / nav.cell))
    for _pass in range(3):
        gaps = density_gaps(nav, {**m, "scenery": props}, objects=objects, verbs=verbs, skip=skip)
        if not gaps:
            break
        for g in gaps:
            j, i = divmod(g, nav.w)
            cells = [(j + dj) * nav.w + i + di for dj in range(n) for di in range(n)]
            if any(c in objects for c in cells):
                continue  # filled by a group placed for an earlier window this pass
            cx, cy = nav.center((j + 1) * nav.w + i + 1)
            before = len(props)
            group(cx, cy)
            if len(props) == before or not any(c in objects for c in cells):  # all skipped: one grass tuft, centred
                props.append(fang_scenery.item("grass", cx, cy, 0, seed=seed))
                objects.add(nav.cell_of(cx, cy))
    return props


MAPS = {"fang-vale": _build_vale()}
DEFAULT_MAP = "fang-vale"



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
    adjacency = nav.sun_adjacency(rect)
    for b, shade in layers.items():
        for s, k in zip(a["spots"], cells):
            if k >= 0 and not shade[k]:
                sunlit.append((b, s["x"], s["y"]))
        comp, gaps = nav.sun_gaps(rect, shade, adjacency)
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


def is_real(m) -> bool:
    """One of `MAPS` itself, which nobody ever changes; a test's own or changed copy is not."""
    return MAPS.get(m.get("id")) is m


_HASHES: dict = {}  # map id -> map_hash of a real map (15 ms: once a process, not once a room)


def map_hash(m) -> str:
    known = _HASHES.get(m["id"]) if is_real(m) else None
    if known is None:
        known = hashlib.sha256(export_json(m)).hexdigest()[:16]
        if is_real(m):
            _HASHES[m["id"]] = known
    return known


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
    # FM1: the play side, the border from the camera (the world edge never shows), the heightfield spacing
    side = min(px1 - px0, py1 - py0)
    lo_p, hi_p = RULES["play_m"]
    if not lo_p <= side <= hi_p or abs((px1 - px0) - (py1 - py0)) > 1e-6:
        err.append(f"FM1 play {px1 - px0} x {py1 - py0} m outside {lo_p}-{hi_p} m square")
    need = cam_reach(m.get("cam", CAM)) + RULES["border_pad_m"]
    border = min(px0, py0, world[0] - px1, world[1] - py1)
    if border < need - 1e-6:
        err.append(f"FM1 border {border} m < camera reach + {RULES['border_pad_m']} m = {need:.1f} m")
    if not (0 <= px0 < px1 <= world[0] and 0 <= py0 < py1 <= world[1]):
        err.append("M1 play rectangle outside the world")
    hf = m["height"]
    n = hf.get("n", 0)
    if not (2 <= n <= RULES["height_n_max"]) or len(hf.get("data", ())) != n * n:
        err.append(f"M1 heightfield must be n x n with n <= {RULES['height_n_max']}")
    elif any(not isinstance(v, int) or not 0 <= v <= 255 for v in hf["data"]):
        err.append("M1 heightfield values must be ints 0-255")
    elif world[0] / (n - 1) > RULES["height_spacing_max"]:
        err.append(f"FM1 heightfield spacing {world[0] / (n - 1):.2f} m > {RULES['height_spacing_max']} m")

    def in_play(x, y, what):
        if not (px0 <= x < px1 and py0 <= y < py1):
            err.append(f"M1 {what} at ({x}, {y}) outside the play rectangle")

    def in_world(x, y, what):
        if not (0 <= x < world[0] and 0 <= y < world[1]):
            err.append(f"M1 {what} at ({x}, {y}) outside the world")

    for p in m.get("scenery", ()):
        if not (isinstance(p, list) and len(p) == 6 and p[0] in fang_scenery.KINDS
                and 0 <= p[3] < len(fang_scenery.KINDS[p[0]]["variants"])):
            err.append(f"FM5 scenery entry {p} is not [kind, x, y, variant, yaw, scale] of a table kind")
            break
        in_play(p[1], p[2], f"{p[0]} prop")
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
    key = (n, step, sp, span, tuple(data))  # step 5: a test's map changes rarely touch the heightfield (memo)
    hit = _SLOPE_MEMO.get(key)
    if hit is not None:
        return dict(hit, at=list(hit["at"]))
    best = (0.0, 0.0, 0, 0)
    sub = operator.sub
    for di, dj in ((1, 0), (0, 1), (1, 1), (1, -1)):
        k = max(1, round(span / (sp * math.hypot(di, dj))))
        over = k * sp * math.hypot(di, dj)
        w = n - di * k
        if w <= 0:
            continue
        for j in range(n):
            j2 = j + dj * k
            if not 0 <= j2 < n:
                continue
            a = data[j * n:j * n + w]
            b = data[j2 * n + di * k:j2 * n + di * k + w]
            diffs = list(map(abs, map(sub, b, a)))  # the same rises as the plain loop, row by row (C speed)
            top = max(diffs)
            if top * step / over > best[0] / max(best[1], 1e-9):
                i = diffs.index(top)  # the first one, as the plain loop's strict > kept it
                lo = (i, j) if data[j * n + i] <= data[j2 * n + i + di * k] else (i + di * k, j2)
                best = (top * step, over, *lo)
    rise, over, i, j = best
    out = {"rise_m": round(rise, 2), "over_m": round(over, 1), "deg": round(math.degrees(math.atan2(rise, over)), 1),
           "at": [round(i * sp, 1), round(j * sp, 1)]}
    if len(_SLOPE_MEMO) > 16:
        _SLOPE_MEMO.clear()
    _SLOPE_MEMO[key] = out
    return dict(out, at=list(out["at"]))


_SLOPE_MEMO: dict = {}


def _clearance(i, o, rect, cap=math.inf):
    """Plan distance (m) from occluder i's footprint (a box; a boulder's or root caster's ellipse) to the rectangle,
    0 when they overlap. `cap` (step 5, validator speed): an ellipse whose box is already >= cap away returns that box
    distance (a lower bound, so a running minimum below cap is unchanged)."""
    x0, y0, x1, y1 = rect

    def to_rect(x, y):
        return math.hypot(max(x0 - x, 0.0, x - x1), max(y0 - y, 0.0, y - y1))

    if o["kind"] not in ("rock", "root"):
        return math.hypot(max(x0 - o["x1"], 0.0, o["x0"] - x1), max(y0 - o["y1"], 0.0, o["y0"] - y1))
    if o["kind"] == "rock":
        ex, ey, rx, ry = fang_crowns.rock_footprint(i, o)
    else:
        ex, ey, _z, rx, ry, _rz = root_ellipsoid(o)
    lb = math.hypot(max(x0 - (ex + abs(rx)), 0.0, (ex - abs(rx)) - x1), max(y0 - (ey + abs(ry)), 0.0, (ey - abs(ry)) - y1))
    if lb >= cap:
        return lb
    if any(((px - ex) / rx) ** 2 + ((py - ey) / ry) ** 2 <= 1.0 for px, py in ((x0, y0), (x0, y1), (x1, y0), (x1, y1))):
        return 0.0
    return min(to_rect(ex + rx * math.cos(a), ey + ry * math.sin(a)) for a in (k * math.pi / 90 for k in range(180)))


def _pct(vals, q):
    vals = sorted(vals)
    return vals[min(len(vals) - 1, int(q * (len(vals) - 1) + 0.5))] if vals else math.inf


def crossings(nav, dist):
    """FM2: for every play column (S-N) and row (W-E), the shortest walk between its outermost walkable cells on
    opposite edges (reachable from the village; the water row is not ground). {dir: [(length m, [cells])]}"""
    out = {"S-N": [], "W-E": []}
    for i in range(nav.w):
        col = [j * nav.w + i for j in range(nav.h) if nav.walk[j * nav.w + i] and dist[j * nav.w + i] < math.inf]
        if len(col) > 1:
            out["S-N"].append(nav.astar(col[0], col[-1]))
    for j in range(nav.h):
        row = [j * nav.w + i for i in range(nav.w) if nav.walk[j * nav.w + i] and dist[j * nav.w + i] < math.inf]
        if len(row) > 1:
            out["W-E"].append(nav.astar(row[0], row[-1]))
    return out


def multi_dijkstra(nav, sources):
    return nav.dijkstra(sorted(sources))


def shade_link_spots(nav, m, layers):
    """N9 (brief item 6): the spots with a 0-sun path at every bucket to a spot in another area: per bucket, 8-connected
    patches of walkable shade (no corner cutting); a spot counts at a bucket when its patch holds another area's spot.
    {spot id: buckets where it is cut off}"""
    w, h = nav.w, nav.h
    spots = [(a["id"], s, nav.cell_of(s["x"], s["y"])) for a in m["nest_areas"] for s in a["spots"]]
    cut = {spot_id(aid, s): [] for aid, s, _k in spots}
    nb = ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1))
    walk = nav.walk
    for b, shade in layers.items():
        comp = [-1] * (w * h)
        n = 0
        for aid, s, k0 in spots:
            if k0 < 0 or comp[k0] >= 0 or not (walk[k0] and shade[k0]):
                continue
            comp[k0] = n
            stack = [k0]
            while stack:
                k = stack.pop()
                j, i = divmod(k, w)
                for dx, dy in nb:
                    ni, nj = i + dx, j + dy
                    if not (0 <= ni < w and 0 <= nj < h):
                        continue
                    nk = nj * w + ni
                    if comp[nk] >= 0 or not (walk[nk] and shade[nk]):
                        continue
                    if dx and dy and not (walk[j * w + ni] and shade[j * w + ni] and walk[nj * w + i] and shade[nj * w + i]):
                        continue
                    comp[nk] = n
                    stack.append(nk)
            n += 1
        areas_in = collections.defaultdict(set)
        for aid, s, k0 in spots:
            if k0 >= 0 and comp[k0] >= 0:
                areas_in[comp[k0]].add(aid)
        for aid, s, k0 in spots:
            if k0 < 0 or comp[k0] < 0 or len(areas_in[comp[k0]] - {aid}) == 0:
                cut[spot_id(aid, s)].append(b)
    return cut


NEST_DAY_SHARE = 0.8  # Done 4: each nest area reaches all three in shade at >= 80% of the day buckets
WORK_RING_M = 2.0  # a gatherer stands within its site's r + this (a chop stand: trunk + reach <= 1.5 m)
VAMPIRE_DAY_SIGHT_M = RADII["vampire_day_see"]  # a vantage: a tower site within the vampire's day sight (16 m at the 18 m camera; was 20)


def nest_day_targets(nav, m):
    """First 10 minutes brief item 1 / Done 4: the cells a day vampire wants to reach in shade. {kind: {name: cells}}:
    herd (walkable cells within the herd's roam r), work (a gather site's work ring: r + WORK_RING_M round a wood,
    stone or berry site, where a lone villager stands), vantage (cells within VAMPIRE_DAY_SIGHT_M of a tower site:
    the vampire's day sight sees the tower from there)."""
    out = {"herd": {}, "work": {}, "vantage": {}}
    for hd in m["herds"]:
        out["herd"][f"herd {hd['x']:g},{hd['y']:g}"] = set(nav.cells_near(hd["x"], hd["y"], hd["r"]))
    for r in m["resources"]:
        if r["kind"] in ("wood", "stone", "berries"):
            out["work"][f"{r['kind']} {r['x']:g},{r['y']:g}"] = set(nav.cells_near(r["x"], r["y"], r["r"] + WORK_RING_M))
    for tx, ty in m["tower_sites"]:
        out["vantage"][f"tower {tx:g},{ty:g}"] = set(nav.cells_near(tx, ty, VAMPIRE_DAY_SIGHT_M))
    return out


def nest_day_reach(nav, m, layers):
    """Done 4: per nest area and bucket, the shortest 0-sun walk (m) from its day-cover spots (not night exit only) to
    the nearest herd, dark work site and tower vantage: 8-connected walkable shade, no corner cutting (as N9), the
    spot's own cell counted (roofed covers are shaded by rule). {area id: {bucket: {kind: (metres, name) or None}}}"""
    targets = nest_day_targets(nav, m)
    where = {kind: {k: name for name, cells in t.items() for k in cells} for kind, t in targets.items()}
    w, h, walk, c = nav.w, nav.h, nav.walk, nav.cell
    nb = [(dx, dy, math.hypot(dx, dy) * c) for dx, dy in
          ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1))]
    out = {}
    for a in m["nest_areas"]:
        srcs = [nav.cell_of(s["x"], s["y"]) for s in a["spots"] if not s.get("night_exit_only")]
        srcs = [k for k in srcs if k >= 0]
        per = out[a["id"]] = {}
        for b, shade in layers.items():
            def ok(k):
                return walk[k] and shade[k]

            best = {kind: None for kind in targets}
            dist = {k: 0.0 for k in srcs}
            heap = [(0.0, k) for k in srcs]
            heapq.heapify(heap)
            left = len(best)
            while heap and left:
                d, k = heapq.heappop(heap)
                if d > dist.get(k, math.inf):
                    continue
                for kind, wh in where.items():
                    if best[kind] is None and k in wh:
                        best[kind] = (round(d, 1), wh[k])
                        left -= 1
                j, i = divmod(k, w)
                for dx, dy, step in nb:
                    ni, nj = i + dx, j + dy
                    if not (0 <= ni < w and 0 <= nj < h):
                        continue
                    nk = nj * w + ni
                    if not ok(nk) or (dx and dy and not (ok(j * w + ni) and ok(nj * w + i))):
                        continue
                    nd = d + step
                    if nd < dist.get(nk, math.inf):
                        dist[nk] = nd
                        heapq.heappush(heap, (nd, nk))
            per[b] = best
    return out


def nest_day_share(reach):
    """{area id: (buckets with all three reached, buckets checked)} from nest_day_reach."""
    return {aid: (sum(1 for best in per.values() if all(v is not None for v in best.values())), len(per))
            for aid, per in reach.items()}


def find_estimate(nav, m, dist):
    """N9: a no-clue find by one hero: the shortest walk village -> the 3 areas (each area's spots in a row) + a search
    (RADII search_s) at each of the 9 spots; the expected find is 2/3 of the tour. (walk m, tour s, find s, find day)"""
    areas = m["nest_areas"]
    cells = {a["id"]: [nav.cell_of(s["x"], s["y"]) for s in a["spots"]] for a in areas}
    inner = {a["id"]: sum(math.hypot(p["x"] - q["x"], p["y"] - q["y"]) for p, q in zip(a["spots"], a["spots"][1:]))
             for a in areas}
    between = {}
    for a in areas:
        d = nav.dijkstra(cells[a["id"]])
        for b in areas:
            between[(a["id"], b["id"])] = min(d[k] for k in cells[b["id"]])
    best = math.inf
    for order in itertools.permutations([a["id"] for a in areas]):
        walk = min(dist[k] for k in cells[order[0]]) + sum(between[(p, q)] for p, q in zip(order, order[1:]))
        best = min(best, walk + sum(inner.values()))
    n = sum(len(a["spots"]) for a in areas)
    tour = best / WALK_SPEED + n * RADII["search_s"]
    find = tour * 2 / 3
    return round(best, 1), round(tour, 1), round(find, 1), round(find / DAY_S, 3)


def lit_share(m, s0=S0_MAX):
    """Brief item 4: the 6v6 lit village (the enclosure r + 8 m, the ring torches' reach, the brazier inside it) as a
    share of the play area (0.5 m samples)."""
    vx, vy = m["village"]["x"], m["village"]["y"]
    r = enclosure_r(s0) + LIT_PAD_M
    x0, y0, x1, y1 = m["play"]
    lit = tot = 0
    y = y0 + 0.25
    while y < y1:
        x = x0 + 0.25
        while x < x1:
            tot += 1
            lit += (x - vx) ** 2 + (y - vy) ** 2 <= r * r
            x += 0.5
        y += 0.5
    return lit / tot


def small_map_checks(m, nav, dist, layers, err, rep):
    # FM2 crossings (Normal; the seconds scale with f at Slow / Fast, M3)
    cr = crossings(nav, dist)
    rep["crossings"] = {}
    for d, rows in cr.items():
        ts = [walk_s(L) for L, _p in rows]
        row = {"n": len(ts), "median_s": round(_pct(ts, 0.5), 2), "max_s": round(max(ts, default=math.inf), 2),
               "min_s": round(min(ts, default=math.inf), 2)}
        row["speeds"] = {sp: {"median_s": round(row["median_s"] * f, 2), "max_s": round(row["max_s"] * f, 2)}
                         for sp, f in SPEEDS.items()}
        rep["crossings"][d] = row
        if row["median_s"] > RULES["cross_median_s"] + 1e-6 or row["max_s"] > RULES["cross_max_s"] + 1e-6:
            err.append(f"FM2 {d} crossings median {row['median_s']} s / max {row['max_s']} s over "
                       f"{RULES['cross_median_s']} / {RULES['cross_max_s']} s")
    # FM3 verb reach, with and without the depleting verbs (berries, herds)
    reach_rows = {}
    walkable = [k for k in range(nav.w * nav.h) if nav.walk[k] and dist[k] < math.inf]
    vd_all = None
    for name, permanent in (("all", False), ("permanent", True)):
        vd = multi_dijkstra(nav, verb_cells(nav, m, permanent))
        if not permanent:
            vd_all = vd
        ts = [walk_s(vd[k]) for k in walkable]
        reach_rows[name] = {"max_s": round(max(ts), 2), "median_s": round(_pct(ts, 0.5), 2), "p90_s": round(_pct(ts, 0.9), 2)}
        if reach_rows[name]["max_s"] > RULES["verb_max_s"] + 1e-6 or reach_rows[name]["median_s"] > RULES["verb_median_s"] + 1e-6:
            worst = max(walkable, key=lambda k: vd[k])
            err.append(f"FM3 verb reach ({name}) max {reach_rows[name]['max_s']} s / median {reach_rows[name]['median_s']} s "
                       f"over {RULES['verb_max_s']} / {RULES['verb_median_s']} s (worst at {nav.center(worst)})")
    rep["verb_reach"] = reach_rows
    # path rule: on every crossing a verb within 6 m of the walker, the longest stretch without one <= 15 m
    longest, at = 0.0, None
    near = RULES["path_verb_m"]
    for rows in cr.values():
        for _L, path in rows:
            run = 0.0
            for a, b in zip(path, path[1:]):
                (ax, ay), (bx, by) = nav.center(a), nav.center(b)
                run = 0.0 if vd_all[b] <= near else run + math.hypot(bx - ax, by - ay)
                if run > longest:
                    longest, at = run, (bx, by)
    rep["path_gap_s"] = round(walk_s(longest), 2)
    if longest > RULES["path_gap_s"] * WALK_SPEED + 1e-6:
        err.append(f"brief: a crossing walks {longest:.1f} m without a verb within {near} m (at {at})")
    # FM4 density
    gaps = density_gaps(nav, m)
    rep["density_gaps"] = len(gaps)
    if gaps:
        err.append(f"FM4 {len(gaps)} bare 6 x 6 m windows, first at {nav.center(gaps[0])}")
    # art 13.3: nothing taller than 1.2 m within 1.5 m of a verb's use point (props; bushes by scale)
    uses = use_points(m)
    for p in m.get("scenery", ()):
        if fang_scenery.height(p) > TALL_M and any(math.hypot(p[1] - ux, p[2] - uy) < TALL_CLEAR_M + prop_reach(p)
                                                    for ux, uy in uses):
            err.append(f"art 13.3: {p[0]} {fang_scenery.height(p):.2f} m tall within {TALL_CLEAR_M} m of a verb at "
                       f"({p[1]}, {p[2]})")
            break
    # brief item 4: the lit village share
    rep["lit_share_6v6"] = round(lit_share(m), 4)
    rep["lit_share_1v1"] = round(lit_share(m, 8), 4)
    if rep["lit_share_6v6"] > RULES["lit_share_max"] + 1e-9:
        err.append(f"brief: the 6v6 lit village is {rep['lit_share_6v6']:.1%} of the play area > {RULES['lit_share_max']:.0%}")
    # N9: shade links between areas and the no-clue find estimate
    cut = shade_link_spots(nav, m, layers)
    linked = [sid for sid, bs in cut.items() if not bs]
    rep["shade_links"] = {"linked": sorted(linked), "cut_buckets": {sid: len(bs) for sid, bs in cut.items() if bs}}
    if len(layers) == 72 and len(linked) < RULES["shade_link_spots"]:
        err.append(f"N9: {len(linked)} of {len(cut)} spots have a 0-sun path to another area at every bucket "
                   f"(need {RULES['shade_link_spots']})")
    # first 10 minutes brief Done 4: each nest area's 0-sun day path to a herd, a dark work site and a tower vantage
    if layers:
        reach = nest_day_reach(nav, m, layers)
        rep["nest_day"] = {aid: {"share": (n, of), "reach": reach[aid]} for aid, (n, of) in nest_day_share(reach).items()}
        for aid, (n, of) in nest_day_share(reach).items():
            if len(layers) == 72 and n < NEST_DAY_SHARE * of:
                err.append(f"brief Done 4: nest {aid} reaches a herd, a dark work site and a tower vantage in shade at "
                           f"{n} of {of} buckets (need {NEST_DAY_SHARE:.0%})")
    walk_m, tour_s, find_s, find_day = find_estimate(nav, m, dist)
    rep["find"] = {"walk_m": walk_m, "tour_s": tour_s, "find_s": find_s, "find_day": find_day}
    lo, hi = RULES["find_day"]
    if not lo <= find_day <= hi:
        err.append(f"N9: a no-clue find takes {find_day} day (outside {lo}-{hi})")
    tris = sum(fang_scenery.KINDS[p[0]]["tris"] for p in m.get("scenery", ()))
    rep["scenery"] = {"props": len(m.get("scenery", ())), "blocking_cells": len(nav.prop_cells), "tris": tris}
    if tris > SCENERY_TRIS_MAX:
        err.append(f"art 13.7: scenery {tris} triangles > {SCENERY_TRIS_MAX}")
    if any(fang_scenery.casts_shade(p) for p in m.get("scenery", ())):
        err.append("FM5: a scenery row casts shade (tall boulders / ruins are map occluders until the bake reads rows)")


VALIDATE_SECTIONS = ("shade", "lanes", "herds", "small", "budgets")


def validate(m, buckets=None, only=None):
    """Check a map against M1-M5, the step 3 brief and SH10 (nest shade at every day bucket). Returns (errors,
    report): errors is a list of strings (empty = pass); report holds every measured number (walk times per speed,
    gaps and their buckets, bearings, budgets) for the review. `buckets` limits the shade checks to some buckets (a
    test's modified map has no offline layer file, and computing all 72 takes ~10 s); None = all 72. `only` (tests,
    FM6) runs just those of VALIDATE_SECTIONS on top of the cheap core (schema, nav, spawns, bands, resources, nest
    spots): "shade" (SH10 layers and nest shade), "lanes", "herds", "small" (step 5 FM2-FM5), "budgets" (M5)."""
    want = (lambda _s: True) if only is None else (lambda s_: s_ in only)
    assert only is None or set(only) <= set(VALIDATE_SECTIONS), only
    err = []
    rep = {"map_id": m.get("id")}
    if not _schema(m, err):
        return err, rep
    nav = NavGrid(m)
    rep["nav"] = {"cell_m": nav.cell, "cells": nav.w * nav.h}
    layers = shade_layers(m, err, buckets) if want("shade") else {}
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
    dark = RULES["dark_m"]
    for kind, key in (("wood", "wood_s"), ("stone", "quarry_s"), ("berries", "berry_s")):
        nodes = [r for r in res if r["kind"] == kind]
        rows = []
        for r in nodes:
            pm = reach(r["x"], r["y"], r.get("r", 0))
            if pm == math.inf:
                err.append(f"M2 {kind} node at ({r['x']}, {r['y']}) unreachable")
                continue
            # wood: the band holds for the nearest node only (a node at every tree group); stone: the quarry in its
            # band, the small faces (face: true) only "none under 10 s"
            banded = kind == "berries" or (kind == "stone" and not r.get("face"))
            rows.append({"kind": kind, "path_m": round(pm, 1), "face": bool(r.get("face")),
                         "s": band(f"{kind} node", pm, RULES[key]) if banded else
                         {sp: round(walk_s(pm, sp), 1) for sp in SPEEDS},
                         "centre_m": round(math.hypot(r["x"] - vx, r["y"] - vy), 1),
                         "from_store_m": round(min((sall[k] for k in nav.cells_near(r["x"], r["y"], r.get("r", 0))),
                                                   default=math.inf), 1)})
        if not rows:
            err.append(f"brief: no reachable {kind} node")
        elif kind == "wood":
            near_w = min(rows, key=lambda q: q["path_m"])
            near_w["nearest"] = True
            band("nearest wood node", near_w["path_m"], RULES[key])
            if not any(q["centre_m"] >= dark for q in rows):
                err.append(f"N10 V1: no wood node in the dark (>= {dark:.1f} m from the village centre)")
        elif kind == "stone":
            quarries = [q for q in rows if not q["face"]]
            if len(quarries) != 1:
                err.append(f"brief: {len(quarries)} quarries (need exactly 1)")
            if len(rows) > RULES["stone_faces_max"]:
                err.append(f"brief: {len(rows)} stone faces > {RULES['stone_faces_max']}")
            for q in rows:
                if q["path_m"] < RULES["stone_min_s"] * WALK_SPEED - 1e-6:
                    err.append(f"N10 V2: a stone face {q['path_m']} m from the village (< {RULES['stone_min_s']} s)")
            if any(q["centre_m"] < dark for q in quarries):
                err.append(f"N10 V1: the quarry is not in the dark (>= {dark:.1f} m from the village centre)")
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
            straight = math.hypot(s["x"] - vx, s["y"] - vy)
            row["spots"].append({"path_m": round(pm, 1), "centre_m": round(straight, 1),
                                 "s": band(f"village -> nest {a['id']}", pm, tier["band_s"]) if pm < math.inf else None})
            if straight < RULES["lit_r_max"] + RULES["nest_lit_clear_m"]:  # the vampire wakes in the dark (item 3)
                err.append(f"brief: nest spot {a['id']} ({s['x']}, {s['y']}) {straight:.1f} m from the village centre "
                           f"< lit radius {RULES['lit_r_max']} + {RULES['nest_lit_clear_m']} m")
        cx = sum(s["x"] for s in a["spots"]) / len(a["spots"])
        cy = sum(s["y"] for s in a["spots"]) / len(a["spots"])
        bearings[a["id"]] = row["bearing"] = round(_bearing(vx, vy, cx, cy), 1)
        if want("shade"):
            area_shade(nav, layers, a, tier, row, err)  # SH10: nest shade, gaps and L1-2 cover at all 72 buckets
        near_m = min((p["path_m"] for p in row["spots"]), default=math.inf)
        row["kills_per_night"] = round(kills_per_night(near_m), 2)  # N8: exposure limits kills now, not distance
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
    for sid, rect in (nest_lanes(areas).items() if want("lanes") else ()):
        x0, y0, x1, y1 = rect
        sx = (x0 + x1) / 2
        runs = []
        for k_row in nav._cells_in_rect(*nav.center(nav.cell_of(sx, y0 + nav.cell / 2))[:1], y0,
                                        nav.center(nav.cell_of(sx, y0 + nav.cell / 2))[0] + 1e-6, y1 - NEST_BACK["crypt"]):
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
            c = _clearance(i, o, rect, clear)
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
    for hd in (m["herds"] if want("herds") else ()):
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

    # --- step 5: crossings, verbs, density, light, shade links (brief items 1-6, cto FM2-FM4) -------------------------
    if want("small"):
        small_map_checks(m, nav, dist, layers, err, rep)
    if not want("budgets"):
        return err, rep

    # M5 static budgets
    raw = export_json(m)
    gz = len(gzip.compress(raw, 9))
    rep["budgets"] = {"trees": len(m["trees"]), "occluders": len(m["occluders"]), "json_kb": round(len(raw) / 1024),
                      "json_gz_kb": round(gz / 1024, 1), "height_n": m["height"]["n"]}
    if len(m["trees"]) > RULES["trees_max"]:
        err.append(f"M5 {len(m['trees'])} trees > {RULES['trees_max']}")
    if len(m.get("scenery", ())) > RULES["scenery_max"]:
        err.append(f"M5 {len(m['scenery'])} props > {RULES['scenery_max']}")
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
