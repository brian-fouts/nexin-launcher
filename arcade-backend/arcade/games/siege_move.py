"""Nexin Siege: one step of a soldier and one of a shot (tech P1, P5, T7). The page takes the same steps to show your own soldier
and every shot (arcade-frontend/src/games/siegeMoveLogic.ts): siegeMove.fixture.json holds runs both must reproduce, so a change here is
made there too and the fixture is written again (python -m arcade.tools.siege_move_record)."""
import math

from .siege_data import (ACCEL, BACK, BACKWARDS, BOUNCES_A_STEP, COAST, DT, ENERGY, FIRE, FRESH, FWD, GUN_UP_STEPS, LEFT, REFILL, RELOAD,
                         REST_STEPS, RIGHT, SPRINT, SPRINT_COST, SPRINT_X, STOP, TICK)
from .siege_map import KERB, LOW, WALL

HALF = math.sqrt(0.5)


def move(m, s, keys: int, a: float, top: float, load: float, r: float) -> None:
    """Moves `s` (x, y, vx, vy) one step. Keys go by the way it faces (`a`): forward, back, strafe. `top`: its class' top speed, `load`:
    what its weight leaves of it (siege_data.load_factor)."""
    go = (1 if keys & FWD else 0) - (1 if keys & BACK else 0)
    side = (1 if keys & RIGHT else 0) - (1 if keys & LEFT else 0)
    vx, vy = s.vx, s.vy
    if (go or side) and load > 0:
        k = top * load
        if go < 0:
            k *= BACKWARDS
        if go and side:
            k *= HALF
        ca, sa = math.cos(a), math.sin(a)
        dx, dy = (ca * go - sa * side) * k - vx, (sa * go + ca * side) * k - vy
        d, by = math.sqrt(dx * dx + dy * dy), ACCEL * top * load * load * DT
        if d > by:
            dx, dy = dx / d * by, dy / d * by
        vx, vy = vx + dx, vy + dy
    elif vx or vy:
        vx, vy = vx * COAST, vy * COAST
        if vx * vx + vy * vy < (STOP * top) ** 2:
            vx = vy = 0.0
    if not vx and not vy:
        s.vx = s.vy = 0.0
        return
    x0, y0 = s.x, s.y
    x, y = x0 + vx * DT, y0 + vy * DT
    if not m.free_feet[int(y0) * m.size + int(x0)]:
        px, py = push_out(m, x, y, r)
        if px != x or py != y:  # what got in the way takes that part of the speed
            x, y = px, py
            wx, wy = (x - x0) / DT, (y - y0) / DT
            was, now = math.sqrt(vx * vx + vy * vy), math.sqrt(wx * wx + wy * wy)
            if now > was:
                wx, wy = wx / now * was, wy / now * was
            vx, vy = wx, wy
    s.x, s.y, s.vx, s.vy = x, y, vx, vy


def legs(s, keys: int) -> float:
    """One step of the energy bar. What the top speed is times in this step: more than 1 in a sprint. Sprinting goes straight ahead only,
    not with the trigger pulled, not overloaded and not with a capped speed (`cap`)."""
    if keys & SPRINT and keys & (FWD | BACK | LEFT | RIGHT) == FWD and not keys & FIRE and not s.tired and s.load >= 1 and s.cap == math.inf:
        s.energy -= SPRINT_COST
        s.rest, s.up = REST_STEPS, GUN_UP_STEPS + 1  # this step's own included
        if s.energy <= 1e-9:
            s.energy, s.tired = 0.0, True
        return SPRINT_X
    if s.rest > 0:
        s.rest -= 1
    else:
        s.energy = min(ENERGY, s.energy + REFILL)
    if s.energy >= FRESH:
        s.tired = False
    return 1.0


def hands(s, keys: int, haven: bool) -> bool:
    """One step of the weapon: `cool` s until it can fire again, `reload` and `up` in steps. True: it fires now."""
    w = s.w
    if s.cool > 0:
        s.cool -= DT
    if s.firing > 0:
        s.firing -= 1
    if s.up > 0:
        s.up -= 1
    if s.reload > 0:
        s.reload -= 1
        if s.reload <= 0:
            s.ammo = w.magazine
        return False
    if keys & RELOAD and s.ammo < w.magazine:
        s.reload = round(w.reload * TICK)
        return False
    if not keys & FIRE or s.cool > 1e-9 or s.up > 0 or haven:
        return False
    s.cool += 1 / w.rate  # what is left of a step isn't lost: 7 shots a second are 7
    s.firing = 8
    s.ammo -= 1
    if s.ammo <= 0:
        s.reload = round(w.reload * TICK)
    return True


def drive(m, s, keys: int, a: float) -> bool:
    """One input of a soldier, all of it. True: it fires, from where it now stands."""
    top = s.j.top if s.firing <= 0 or s.w.slows == 1.0 else s.j.top * s.w.slows
    move(m, s, keys, a, min(top * legs(s, keys), s.cap), s.load, s.r)
    return hands(s, keys, m.is_haven(s.x, s.y))


def push_out(m, x: float, y: float, r: float) -> tuple:
    """A circle out of every cell that stops feet. Two rounds, so a corner settles."""
    for _ in range(2):
        for cy in range(math.floor(y - r), math.floor(y + r) + 1):
            for cx in range(math.floor(x - r), math.floor(x + r) + 1):
                c = m.at(cx, cy)
                if c != WALL and c != LOW and c != KERB:
                    continue
                nx, ny = min(max(x, cx), cx + 1), min(max(y, cy), cy + 1)
                dx, dy = x - nx, y - ny
                d2 = dx * dx + dy * dy
                if d2 >= r * r:
                    continue
                if d2 == 0:  # its middle is inside: out by the nearest side
                    left, right, up, down = x - cx, cx + 1 - x, y - cy, cy + 1 - y
                    least = min(left, right, up, down)
                    if least == left:
                        x = cx - r
                    elif least == right:
                        x = cx + 1 + r
                    elif least == up:
                        y = cy - r
                    else:
                        y = cy + 1 + r
                    continue
                d = math.sqrt(d2)
                x, y = nx + dx / d * r, ny + dy / d * r
    return x, y


def _stops(m, cx, cy, over) -> int:
    """0: a shot flies on here; 1: it bounces; 2: it is gone (a safe area)."""
    c = m.at(cx, cy)
    if c == WALL or c == LOW and not over:
        return 1
    return 2 if 0 <= cx < m.size and 0 <= cy < m.size and m.haven[cy * m.size + cx] else 0


def fly(m, s) -> bool:
    """Moves a shot `s` (x, y, vx, vy, bounces, over: steps it still crosses low cover) one step, bouncing off walls at most
    BOUNCES_A_STEP times. False: it ended, at (x, y)."""
    over = s.over > 0
    if over:
        s.over -= 1
    if m.free_shot[int(s.y) * m.size + int(s.x)]:
        s.x += s.vx * DT
        s.y += s.vy * DT
        return True
    left = DT
    for _ in range(BOUNCES_A_STEP + 1):
        x, y, vx, vy = s.x, s.y, s.vx, s.vy
        cx, cy = math.floor(x), math.floor(y)
        sx, sy = 1 if vx > 0 else -1, 1 if vy > 0 else -1
        tx = (cx + (1 if vx > 0 else 0) - x) / vx if vx else math.inf
        ty = (cy + (1 if vy > 0 else 0) - y) / vy if vy else math.inf
        flip_x = flip_y = False
        while True:
            t = min(tx, ty)
            if t >= left:
                s.x, s.y = x + vx * left, y + vy * left
                return True
            if abs(tx - ty) < 1e-9:  # exactly through a corner
                a, b, c = _stops(m, cx + sx, cy, over), _stops(m, cx, cy + sy, over), _stops(m, cx + sx, cy + sy, over)
                hit = max(a, b, c)
                flip_x, flip_y = bool(a) or not b, bool(b) or not a
                cx, cy, tx, ty = cx + sx, cy + sy, tx + abs(1 / vx), ty + abs(1 / vy)
            elif tx < ty:
                cx += sx
                hit, flip_x = _stops(m, cx, cy, over), True
                tx += abs(1 / vx)
            else:
                cy += sy
                hit, flip_y = _stops(m, cx, cy, over), True
                ty += abs(1 / vy)
            if hit:
                break
            flip_x = flip_y = False
        s.x, s.y = x + vx * t, y + vy * t
        if hit == 2 or s.bounces <= 0:
            return False
        s.bounces -= 1
        if flip_x:
            s.vx = -vx
            s.x -= sx * 1e-6  # back on its own side of the wall
        if flip_y:
            s.vy = -vy
            s.y -= sy * 1e-6
        left -= t
    return False
