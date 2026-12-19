"""Of Fire and Fang scenery kit: one table for nav, sight, shade and the client (cto FM5; art brief section 13.1).

A map lists its scenery as `m["scenery"]`: rows `[kind, x, y, variant, yaw_deg, scale]` (map metres, the map's x/y;
`item()` makes one with a seeded yaw and scale). The level-designer places them (step 5, FM4); the client draws them
from the map JSON only (no client scatter). The client reads this table from fangSceneryKinds.json (written by
scripts/fang-map-export.py, byte for byte, like fangMap.json).

Per kind, at scale 1 (sizes against a 1.75 m villager):
  shape      "circle" (r) or "box" (half length along the yaw, half width across), per variant
  h          height (m) per variant: what blocks sight / casts shade is judged on h x scale
  walk       blocks walking (nav marks the footprint)
  sight_over blocks sight when h x scale is over this (None: never)
  shade_over casts shade (server bake + drawn shadow) when h x scale is over this (None: never). FM5: every other
             prop has castShadow = false in the client, so the drawn shadow and the server's shade always agree.
  tris       the game LOD's triangle cap (cto FS2)
"""
from __future__ import annotations

import json
import math

KINDS = {
    "stump": {"variants": ["sawn", "broken"], "shape": "circle", "r": [0.34, 0.36], "h": [0.42, 0.55],
              "walk": True, "sight_over": None, "shade_over": None, "tris": 400},
    "log": {"variants": ["3m", "5m"], "shape": "box", "half": [[1.5, 0.26], [2.5, 0.3]], "h": [0.45, 0.55],
            "walk": True, "sight_over": None, "shade_over": None, "tris": 400},
    "rocks_small": {"variants": ["cluster"], "shape": "circle", "r": [0.65], "h": [0.4],
                    "walk": False, "sight_over": None, "shade_over": None, "tris": 300},
    "boulder": {"variants": ["round", "split"], "shape": "circle", "r": [0.95, 1.05], "h": [1.5, 1.4],
                "walk": True, "sight_over": 1.6, "shade_over": 1.6, "tris": 400},
    "outcrop": {"variants": ["slab"], "shape": "box", "half": [[2.2, 1.4]], "h": [0.3],
                "walk": False, "sight_over": None, "shade_over": None, "tris": 400},
    "fence": {"variants": ["rails", "broken"], "shape": "box", "half": [[2.0, 0.15], [2.0, 0.15]], "h": [1.1, 1.1],
              "walk": True, "sight_over": None, "shade_over": None, "tris": 300},
    "cart": {"variants": ["whole", "broken wheel"], "shape": "box", "half": [[1.55, 0.75], [1.55, 0.75]], "h": [1.0, 0.95],
             "walk": True, "sight_over": None, "shade_over": None, "tris": 400},
    "woodpile": {"variants": ["logs", "stakes"], "shape": "box", "half": [[0.9, 0.6], [1.0, 0.3]], "h": [0.85, 1.15],
                 "walk": True, "sight_over": None, "shade_over": None, "tris": 400},
    "ruin_low": {"variants": ["course", "stub"], "shape": "box", "half": [[1.5, 0.45], [0.8, 0.45]], "h": [0.55, 1.8],
                 "walk": True, "sight_over": 1.6, "shade_over": 1.6, "tris": 400},
    "bush": {"variants": ["round", "low"], "shape": "circle", "r": [0.75, 0.8], "h": [1.3, 0.85],
             "walk": False, "sight_over": 1.2, "shade_over": None, "tris": 400},
    "grass": {"variants": ["green-dry", "dry", "rush"], "shape": "circle", "r": [0.25, 0.25, 0.22], "h": [0.32, 0.3, 0.4],
              "walk": False, "sight_over": None, "shade_over": None, "tris": 120},
    "fern": {"variants": ["clump"], "shape": "circle", "r": [0.45], "h": [0.7],
             "walk": False, "sight_over": None, "shade_over": None, "tris": 120},
    "litter": {"variants": ["twigs"], "shape": "circle", "r": [0.5], "h": [0.06],
               "walk": False, "sight_over": None, "shade_over": None, "tris": 60},
}
KIND_NAMES = tuple(KINDS)
SCALE_JITTER = 0.15  # brief 13.3: scale 1 +- 15 %
SHADOW_MIN_H = 0.8  # cto FS3: props under 0.8 m never cast a shadow


def _hash(*v) -> float:
    """A fixed 0..1 value from the inputs (no global random state)."""
    s = 0
    for x in v:
        s = (s * 1000003 + int(round(float(x) * 1000))) & 0xFFFFFFFF
    s ^= s >> 13
    s = (s * 0x5BD1E995) & 0xFFFFFFFF
    s ^= s >> 15
    return s / 0xFFFFFFFF


def item(kind: str, x: float, y: float, variant: int = 0, seed: int = 0, yaw: float | None = None, scale: float | None = None):
    """One scenery row [kind, x, y, variant, yaw_deg, scale]: seeded yaw 0-360 and scale 1 +- 15 % unless given."""
    k = KINDS[kind]
    if not 0 <= variant < len(k["variants"]):
        raise ValueError(f"{kind} has no variant {variant}")
    if yaw is None:
        yaw = round(_hash(x, y, seed, 1) * 360.0, 1)
    if scale is None:
        scale = round(1.0 + (_hash(x, y, seed, 2) * 2 - 1) * SCALE_JITTER, 3)
    return [kind, round(float(x), 2), round(float(y), 2), int(variant), float(yaw), float(scale)]


def height(row) -> float:
    kind, _, _, v, _, s = row
    return KINDS[kind]["h"][v] * s


def blocks_walk(row) -> bool:
    return KINDS[row[0]]["walk"]


def blocks_sight(row) -> bool:
    over = KINDS[row[0]]["sight_over"]
    return over is not None and height(row) > over


def casts_shade(row) -> bool:
    over = KINDS[row[0]]["shade_over"]
    return over is not None and height(row) > over


def footprint(row):
    """("circle", x, y, r) or ("box", x, y, half_len, half_wid, yaw_rad): the map-plane footprint at its scale."""
    kind, x, y, v, yaw, s = row
    k = KINDS[kind]
    if k["shape"] == "circle":
        return ("circle", x, y, k["r"][v] * s)
    hl, hw = k["half"][v]
    return ("box", x, y, hl * s, hw * s, math.radians(yaw))


def covers(row, px: float, py: float, pad: float = 0.0) -> bool:
    """Whether the point is inside the footprint grown by `pad` (nav marking, density checks)."""
    f = footprint(row)
    if f[0] == "circle":
        return math.hypot(px - f[1], py - f[2]) <= f[3] + pad
    _, x, y, hl, hw, a = f
    dx, dy = px - x, py - y
    # yaw turns the prop's length axis from the map's +y toward +x (bearing, like the rest of the map)
    along = dx * math.sin(a) + dy * math.cos(a)
    across = dx * math.cos(a) - dy * math.sin(a)
    return abs(along) <= hl + pad and abs(across) <= hw + pad


def shade_caster(row):
    """The shape a tall prop casts shade from (server bake and the client's hidden caster, fangScenery.sceneryCaster):
    ("ellipsoid", x, y, rx, ry, h, yaw_rad) for a boulder, ("box", x, y, half_wid, half_len, h, yaw_rad) for a wall
    stub, from the ground at (x, y) up to h; None when the prop casts no shade."""
    if not casts_shade(row):
        return None
    kind, x, y, v, yaw, s = row
    k = KINDS[kind]
    h = k["h"][v] * s
    if k["shape"] == "circle":
        return ("ellipsoid", x, y, k["r"][v] * s * 0.92, k["r"][v] * s * 0.85, h, math.radians(yaw))
    hl, hw = k["half"][v]
    return ("box", x, y, hw * s, hl * s, h, math.radians(yaw))


def tris_ok(kind: str, tris: int) -> bool:
    return tris <= KINDS[kind]["tris"]


def export_json() -> bytes:
    """The client's copy of the table (fangSceneryKinds.json), compact, sorted keys."""
    out = {"kinds": KINDS, "scale_jitter": SCALE_JITTER, "shadow_min_h": SHADOW_MIN_H}
    return json.dumps(out, separators=(",", ":"), sort_keys=True).encode()
