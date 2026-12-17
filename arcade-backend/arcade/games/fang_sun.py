"""Of Fire and Fang's sun: ONE function of the game clock (owner 2026-12-17: "shadows are incredibly important ...
changing the angle as dawn becomes noon becomes dusk ... build things so that good shadows (that the player can hide
in!) are possible").

`sun_at(t, speed)` gives the sun's azimuth (degrees clockwise from north: east 90, south 180, west 270) and elevation
(degrees above the horizon) at `t` seconds into the match. The renderer's directional light and shadow camera use the
same formula (arcade-frontend/src/games/fangSun.ts, checked against samples this module writes:
scripts/fang-map-export.py -> arcade-frontend/src/games/fangSunSamples.json, vitest fangSun.test.ts). The server's shade
query `in_shade(nav, x, y, sun)` takes the sun, not just a position, so time-bucketed shade maps from tree and building
geometry (cto, docs/tech/of-fire-and-fang.md) drop in behind it; step 4b still answers from the static shade bitmap
(fang_maps.NavGrid.shade: canopy, rocks and buildings with their noon shadow strips).

The day: the sun rises in the east at dawn (elevation EL_MIN), crosses the south at noon (EL_MAX) and sets in the west
at dusk (EL_MIN again): azimuth 90 -> 180 -> 270 linearly with the day's progress, elevation EL_MIN + (EL_MAX - EL_MIN)
sin(pi u). At night the sun is down (elevation NIGHT_EL) and the renderer lights by the moon key instead."""
import math

from . import fang_maps

EL_MIN = 8.0  # dawn / dusk sun elevation (art brief: dawn 8-12 degrees, dusk 10)
EL_MAX = 50.0  # noon
NIGHT_EL = -20.0
MOON_EL_MAX = 35.0  # cto SH1/SH6: the moon has the sun's shape over the night, lower (light only: no sun damage)


def day_progress(t: float, speed: str):
    """u in [0, 1) through the day, or None at night."""
    f = fang_maps.time_factor(speed)
    day, night = fang_maps.DAY_S * f, fang_maps.NIGHT_S * f
    p = t % (day + night)
    return p / day if p < day else None


def sun_at(t: float, speed: str = "normal"):
    """(azimuth, elevation) in degrees at match time t."""
    u = day_progress(t, speed)
    if u is None:
        return 270.0, NIGHT_EL
    return 90.0 + 180.0 * u, EL_MIN + (EL_MAX - EL_MIN) * math.sin(math.pi * u)


def night_progress(t: float, speed: str):
    """u in [0, 1) through the night, or None by day."""
    f = fang_maps.time_factor(speed)
    day, night = fang_maps.DAY_S * f, fang_maps.NIGHT_S * f
    p = t % (day + night)
    return (p - day) / night if p >= day else None


def moon_at(t: float, speed: str = "normal"):
    """(azimuth, elevation) of the moon: east at nightfall, south at midnight (MOON_EL_MAX), west at dawn; down by day
    (NIGHT_EL). The night's light and moon shade (SH6) use it; the renderer swings its one light to it at night."""
    u = night_progress(t, speed)
    if u is None:
        return 90.0, NIGHT_EL
    return 90.0 + 180.0 * u, EL_MIN + (MOON_EL_MAX - EL_MIN) * math.sin(math.pi * u)


def sun_vector(az: float, el: float):
    """Unit vector toward the sun in map coordinates (x east, y north, z up)."""
    a, e = math.radians(az), math.radians(el)
    return math.cos(e) * math.sin(a), math.cos(e) * math.cos(a), math.sin(e)


def in_shade(nav, x: float, y: float, sun) -> bool:
    """Is the ground at x, y out of the sun for sun = (azimuth, elevation)? Night (sun down) is all shade. Step 4b
    answers by day from the static shade bitmap; the time-bucketed shade maps (cto) replace this body, not its callers."""
    _az, el = sun
    if el <= 0:
        return True
    return not nav.in_sun(x, y)


def samples():
    """The sample table the frontend mirror is checked against (times across two cycles at every speed)."""
    out = []
    for speed in fang_maps.SPEEDS:
        f = fang_maps.time_factor(speed)
        cyc = (fang_maps.DAY_S + fang_maps.NIGHT_S) * f
        for k in range(25):
            t = round(cyc * 2 * k / 24 + 3.7 * k, 3)
            az, el = sun_at(t, speed)
            maz, mel = moon_at(t, speed)
            out.append({"t": t, "speed": speed, "az": round(az, 6), "el": round(el, 6), "moon_az": round(maz, 6),
                        "moon_el": round(mel, 6)})
    return out
