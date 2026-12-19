"""Of Fire and Fang: local-only verification scenarios (step 8 verify round 1, #4).

A room setting `scenario` names one; it is honoured only when dev scenarios are allowed: the FANG_DEV_SCENARIOS=1
environment variable, or Django DEBUG (the local stack). Production runs DEBUG=false (infra/k8s/arcade), so there the
setting is ignored and the match starts as usual. The launcher's room settings carry only the catalog's keys, so on the
local stack set FANG_DEV_SCENARIO=verify8 (with DEBUG on) to start every Of Fire and Fang match in it.

- "verify8": 1v1 essentials in one short run: a wild wolf and a wild boar beside the vampire's nest (the ritual, the
  cap, the wolf's day hunt, battering), a manned watchtower facing the nest (tower sight), and the humans already
  knowing the nest (one piece of evidence pointing at it, found by every human player: raids and burning).
- "wings" (N15 W4): every vampire starts at level 7 (full blood, the S3 look) with the wings on (strike Q, sweep G, the
  guard), and the match starts at dusk, so the owner and the verifier reach the wings without 4-6 nights of play. The
  wings are off in every other match until the W3b clips land (fang_vampire.WINGS_LIVE)."""
import math
import os

SCENARIOS = ("verify8", "wings")


def allowed() -> bool:
    if os.environ.get("FANG_DEV_SCENARIOS") == "1":
        return True
    try:
        from django.conf import settings
        return bool(settings.configured and settings.DEBUG)
    except Exception:  # no Django (plain tests): off
        return False


def pick(settings) -> str | None:
    name = (settings or {}).get("scenario") or os.environ.get("FANG_DEV_SCENARIO")  # the env: every local match
    return name if name in SCENARIOS and allowed() else None


def apply(g, name):
    if name == "verify8":
        verify8(g)
    elif name == "wings":
        wings(g)


def wings(g):
    """Vampires at L7 (XP and blood to match), the clock at the start of dusk (the last EDGE_S of the first day)."""
    from .fang import EDGE_S
    from .fang_maps import DAY_S, time_factor
    from .fang_vampire import WING_LEVEL, XP_FOR
    for v in g._players():
        if v.kind == g.VAMPIRE:
            v.level, v.xp = WING_LEVEL, XP_FOR[WING_LEVEL]
            v.max = g.vampire_max(WING_LEVEL)
            v.hp = v.max
    g.t = (DAY_S - EDGE_S) * time_factor(g.speed) + 0.5


OPEN_R = 2.5  # verify8: a creature spawns with every cell this close walkable (verifier: a wolf wedged on the Hollow
#              outcrop never ran off after a failed ritual)


def is_open(g, x, y, r=OPEN_R):
    nav = g.nav
    n = int(math.ceil(r / nav.cell))
    for dj in range(-n, n + 1):
        for di in range(-n, n + 1):
            if math.hypot(di * nav.cell, dj * nav.cell) > r + 1e-6:
                continue
            k = nav.cell_of(x + di * nav.cell, y + dj * nav.cell)
            if k < 0 or not nav.walk[k]:
                return False
    return True


def clear_run(g, x, y, nx, ny, m=30.0):
    """The straight run away from the nest (where a wolf that shook off a ritual flees, FLEE_M) is walkable."""
    a = math.atan2(y - ny, x - nx)
    for i in range(1, int(m) + 1):
        k = g.nav.cell_of(x + i * math.cos(a), y + i * math.sin(a))
        if k < 0 or not g.nav.walk[k]:
            return False
    return True


def open_spot(g, nx, ny, a0):
    """Open ground 5-12 m from the nest, nearest the bearing a0 (radians): the cell centre and its OPEN_R all walkable,
    and a clear straight run away from the nest (the flee after a failed ritual)."""
    for r in (6.0, 8.0, 5.0, 10.0, 12.0):
        for k in range(24):
            a = a0 + math.radians(15.0 * ((k + 1) // 2) * (1 if k % 2 else -1))
            c = g.nav.cell_of(nx + r * math.cos(a), ny + r * math.sin(a))
            if c >= 0:
                x, y = g.nav.center(c)
                if is_open(g, x, y) and clear_run(g, x, y, nx, ny):
                    return x, y
    return g._walkable(nx + 6 * math.cos(a0), ny + 6 * math.sin(a0))


def verify8(g):
    from .fang_creatures import DEN_R
    v = next((u for u in g._players() if u.kind == g.VAMPIRE), None)
    if v is None or not v.nest:
        return
    nx, ny = v.nest[:2]
    for i, sub in enumerate(("wolf", "boar")):
        x, y = open_spot(g, nx, ny, math.pi / 2 + i * math.pi)
        c = g.spawn(g.CREATURE, g.WILD_SIDE, x, y, sub=sub)
        if c is not None:
            c.home = (x, y, DEN_R)  # it roams here, not back at its den
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    d = math.hypot(nx - vx, ny - vy) or 1.0
    base = math.atan2(ny - vy, nx - vx)
    tx = ty = None
    for off in (0.0, 0.15, -0.15, 0.3, -0.3, 0.45, -0.45, 0.6, -0.6):  # the first free spot facing the nest
        x, y = vx + 18 * math.cos(base + off), vy + 18 * math.sin(base + off)
        why = g.can_place("tower", x, y)
        if why is None or why.startswith("Not enough"):
            tx, ty = x, y
            break
    if tx is None:
        return
    t = g.place_building("tower", tx, ty, done=True)
    if t is not None:
        s = next((u for u in g.units.values() if u.alive and u.kind == g.SOLDIER and u.post is None), None)
        if s is not None:
            s.x, s.y = t.cx, t.cy
            s.job = ("hold", t.cx, t.cy)
            g._man_tower(s)
        g.vknown.add(t.bid)
    ex, ey = g._walkable(nx + 0.5 * (vx - nx), ny + 0.5 * (vy - ny))  # half way: the trail points at the nest
    g.add_evidence(ex, ey, "carcass")
    e = g.evidence[-1]
    e["dir"] = round(math.degrees(math.atan2(ny - ey, nx - ex)))
    e["until"] = g.t + 1e9
    for u in g._players():
        if u.side == g.HUMANS_SIDE:
            g.knowledge(u.pid).ev[e["id"]] = [e["id"], round(ex * 10), round(ey * 10), 1, e["dir"], e["until"]]
