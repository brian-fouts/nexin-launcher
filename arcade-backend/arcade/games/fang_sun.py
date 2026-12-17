"""Of Fire and Fang's sun: ONE function of the game clock (owner 2026-12-17: "shadows are incredibly important ...
changing the angle as dawn becomes noon becomes dusk ... build things so that good shadows (that the player can hide
in!) are possible").

`sun_at(t, speed)` gives the sun's azimuth (degrees clockwise from north: east 90, south 180, west 270) and elevation
(degrees above the horizon) at `t` seconds into the match. The renderer's directional light and shadow camera use the
same formula (arcade-frontend/src/games/fangSun.ts, checked against samples this module writes:
scripts/fang-map-export.py -> arcade-frontend/src/games/fangSunSamples.json, vitest fangSun.test.ts). The server's shade
query `in_shade(shade, x, y, sun)` casts a ray toward the sun against the crown proxies, occluders and buildings
(fang_shade.Shade, cto SH7): the same casters the client's shadow map draws.

The day: the sun rises in the east at dawn (elevation EL_MIN), crosses the south at noon (EL_MAX) and sets in the west
at dusk (EL_MIN again): azimuth 90 -> 180 -> 270 linearly with the day's progress, elevation EL_MIN + (EL_MAX - EL_MIN)
sin(pi u). At night the sun is down (elevation NIGHT_EL) and the renderer lights by the moon key instead."""
import math

from . import fang_maps

EL_MIN = 10.0  # dawn / dusk sun elevation (N13: 10, inside the art range 8-12; the cto L_max cap assumes it)
EL_MAX = 50.0  # noon
NIGHT_EL = -20.0
MOON_EL_MAX = 35.0  # cto SH1/SH6: the moon has the sun's shape over the night, lower (light only: no sun damage)


# --- light (cto CL1, N13): one level per point in 0..1, the same numbers fangSun.ts renders with -------------------
SUN_LIGHT = 1.0
SHADE_LIGHT = 0.3  # one caster between the point and the sun
DEEP_LIGHT = 0.15  # deep shade: >= 2 casters, or a roofed nest cover
MOON_LIGHT = 0.15
MOON_SHADE_LIGHT = 0.05  # render only in v1: the server has no moon layer (SH6 deferred, N13: every night value < T_DETECT)
T_DETECT = 0.4  # a vampire is seen by humans only where light >= T_DETECT (CL2), else touch / attack reveals (N13)
POOL_EDGE = 0.6  # a light pool: 1 - POOL_EDGE (d / R)^2 inside R, 0 beyond: the drawn pool's edge is exactly T_DETECT

# --- shade buckets (cto SH3): 72 a day, 2.5 degrees of azimuth each; a bucket's layer uses the sun at its centre ----
BUCKETS = 72


def pool(d: float, r: float) -> float:
    """A torch / brazier pool's light at d metres from it (N13): 1 at the flame's foot, T_DETECT at the edge R, then 0."""
    return 1.0 - POOL_EDGE * (d / r) ** 2 if d <= r else 0.0


def sky_light(night: bool, depth: int) -> float:
    """The light the sky gives a point: by day sun / shade / deep shade by `depth` (casters between it and the sun,
    0, 1 or 2+), by night the moon (no moon shade on the server in v1: SH6 is render-only, N13)."""
    if night:
        return MOON_LIGHT
    return SUN_LIGHT if depth <= 0 else SHADE_LIGHT if depth == 1 else DEEP_LIGHT


def light(night: bool, depth: int, pools=()) -> float:
    """CL1: max(sky, the brightest pool). `pools` = the lit pools' values at the point (`pool(d, r)`)."""
    return max([sky_light(night, depth), *pools])


def bucket_of(u: float) -> int:
    """The shade bucket of day share u in [0, 1)."""
    return min(BUCKETS - 1, max(0, int(u * BUCKETS)))


def bucket_sun(b: int):
    """The sun a bucket's layer is cast with: at the bucket's centre share."""
    return sun_of((b + 0.5) / BUCKETS)


def sun_of(u: float):
    """(azimuth, elevation) at day share u (SH1: the same at every speed)."""
    return 90.0 + 180.0 * u, EL_MIN + (EL_MAX - EL_MIN) * math.sin(math.pi * u)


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
    return sun_of(u)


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


def in_shade(shade, x: float, y: float, sun) -> bool:
    """Is the ground at x, y out of the sun for sun = (azimuth, elevation)? Night (sun down) is all shade. By day a ray
    toward the sun against the casters the client draws shadows from (`shade` = fang_shade.Shade, cto SH7)."""
    _az, el = sun
    if el <= 0:
        return True
    return shade.in_shade(x, y, sun)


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
