"""Nexin Tanks: one step of driving, walking and of a shot. The page predicts your own tank with the same steps
(arcade-frontend/src/games/tanksDrive.ts); tanks_drive.fixture.json holds drives both must reproduce, so any change here is
made there too and the fixture is written again (arcade/tools/tanks_drive_record.py)."""
import math

from .tanks_data import (SPAWN, CELL_WALL, ACCEL, BACK, CELL, DT, FWD, LEFT, REVERSE, RIGHT, SPEED, TANK_R, TURN, WALK, WALK_R)
from .tanks_map import ROCK


def _toward(v: float, want: float, by: float) -> float:
    return min(want, v + by) if v < want else max(want, v - by)


def push_out(m, x: float, y: float, r: float, boxes=()) -> tuple:
    """Moves a circle out of every tile that can't be driven over and out of `boxes` (x, y, w, h). Two rounds, so a corner
    settles."""
    for _ in range(2):
        for ty in range(math.floor(y - r), math.floor(y + r) + 1):
            for tx in range(math.floor(x - r), math.floor(x + r) + 1):
                if m.at(tx + 0.5, ty + 0.5):
                    x, y = _out(x, y, r, tx, ty, 1.0, 1.0)
        for bx, by, bw, bh in boxes:
            x, y = _out(x, y, r, bx, by, bw, bh)
    return x, y


def _out(x, y, r, bx, by, bw, bh):
    nx = min(max(x, bx), bx + bw)
    ny = min(max(y, by), by + bh)
    dx, dy = x - nx, y - ny
    d2 = dx * dx + dy * dy
    if d2 >= r * r:
        return x, y
    if d2 == 0:  # its middle is inside: out by the nearest side
        left, right, up, down = x - bx, bx + bw - x, y - by, by + bh - y
        least = min(left, right, up, down)
        if least == left:
            return bx - r, y
        if least == right:
            return bx + bw + r, y
        if least == up:
            return x, by - r
        return x, by + bh + r
    d = math.sqrt(d2)
    return nx + dx / d * r, ny + dy / d * r


def drive(m, x: float, y: float, a: float, v: float, keys: int, boxes=(), pace: float = 1.0) -> tuple:
    """A tank turns on its own middle and moves only along its heading: (x, y, heading, speed) one step on."""
    turn = (1 if keys & RIGHT else 0) - (1 if keys & LEFT else 0)
    go = (1 if keys & FWD else 0) - (1 if keys & BACK else 0)
    a += turn * TURN * DT
    if a > math.pi:
        a -= 2 * math.pi
    elif a <= -math.pi:
        a += 2 * math.pi
    v = _toward(v, SPEED * pace if go > 0 else -REVERSE * pace if go < 0 else 0.0, ACCEL * DT)
    ux, uy = math.cos(a), math.sin(a)
    x0, y0 = x, y
    x, y = push_out(m, x + ux * v * DT, y + uy * v * DT, TANK_R, boxes)
    along = ((x - x0) * ux + (y - y0) * uy) / DT  # what got in the way takes the speed with it
    if v > 0:
        v = max(0.0, min(v, along))
    elif v < 0:
        v = min(0.0, max(v, along))
    return x, y, a, v


def walk(site, x: float, y: float, a: float, keys: int) -> tuple:
    """A person in the holding cell: any direction at walking pace, inside its walls. (x, y, heading, speed)"""
    dx = (1 if keys & RIGHT else 0) - (1 if keys & LEFT else 0)
    dy = (1 if keys & BACK else 0) - (1 if keys & FWD else 0)
    if not dx and not dy:
        return x, y, a, 0.0
    k = WALK * DT / math.sqrt(dx * dx + dy * dy)
    bx, by, bw, bh = cell_box(site)
    x = min(max(x + dx * k, bx + WALK_R), bx + bw - WALK_R)
    y = min(max(y + dy * k, by + WALK_R), by + bh - WALK_R)
    return x, y, math.atan2(dy, dx), WALK


def kept(site) -> list:
    """Ground of a site nobody may build on: where tanks arrive, the holding cell, and the way out of its gate."""
    cx, cy, sx, sy = site
    x, y, w, h = cell_box(site)
    k = CELL_WALL
    y0 = cy + SPAWN[1] * sy
    return [(cx - 5.0, y0 - 1.5, 10.0, 3.0), (x - k - (0 if sx > 0 else 2.0), y - k, w + 2 * k + 2.0, h + 2 * k)]


def cell_box(site) -> tuple:
    """The yard of a site's holding cell on the map (x, y, w, h), mirrored with the site."""
    cx, cy, sx, sy = site
    x, y, w, h = CELL
    return cx + (x if sx > 0 else -x - w), cy + (y if sy > 0 else -y - h), w, h


def rock_ahead(m, x: float, y: float, ux: float, uy: float, far: float, boxes=()) -> float:
    """How far a shot from (x, y) flies before rock or one of `boxes` stops it, at most `far`."""
    best = far
    for bx, by, bw, bh in boxes:
        t = _enter(x, y, ux, uy, bx, by, bw, bh)
        if t is not None and t < best:
            best = t
    # from tile to tile along the line
    tx, ty = math.floor(x), math.floor(y)
    sx, sy = (1 if ux > 0 else -1), (1 if uy > 0 else -1)
    nx = ((tx + (sx > 0)) - x) / ux if ux else math.inf
    ny = ((ty + (sy > 0)) - y) / uy if uy else math.inf
    d = 0.0
    while d < best:
        if m.at(tx + 0.5, ty + 0.5) == ROCK:
            return d
        if nx < ny:
            d, tx = nx, tx + sx
            nx += abs(1 / ux)
        else:
            d, ty = ny, ty + sy
            ny += abs(1 / uy)
    return best


def _enter(x, y, ux, uy, bx, by, bw, bh):
    t0, t1 = 0.0, math.inf
    for p, u, lo, hi in ((x, ux, bx, bx + bw), (y, uy, by, by + bh)):
        if u == 0:
            if p < lo or p > hi:
                return None
            continue
        a, b = (lo - p) / u, (hi - p) / u
        if a > b:
            a, b = b, a
        t0, t1 = max(t0, a), min(t1, b)
        if t0 > t1:
            return None
    return t0
