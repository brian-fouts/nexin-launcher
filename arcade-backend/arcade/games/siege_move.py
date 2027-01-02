"""Nexin Siege: one step of a soldier and one of a shot (tech P1, P5, T7). The page takes the same steps to show your own soldier
and every shot (arcade-frontend/src/games/siegeMoveLogic.ts): siegeMove.fixture.json holds runs both must reproduce, so a change here is
made there too and the fixture is written again (python -m arcade.tools.siege_move_record)."""
import math

from .siege_data import (ACCEL, CAR_GUN, AIM_SLOW, BACK, BACKWARDS, BOUNCES_A_STEP, BUILDING, CLOAK, COAST, DT, ENERGY, FIRE, FRESH, FWD, GUN_UP_STEPS, HEAL, HEAL_COST, HEAL_SLOW,
                         LEFT, LOB_BOUNCE, PULSE, PULSE_GAP, PULSE_UP, REFILL, RELOAD, REST_STEPS, RIGHT, SCOPE, SCOPE_STEPS, SHOWN_ATTACK, SMOKES, SPRINT, SPRINT_COST, SPRINT_X,
                         STOP, SWAP, SWAP_STEPS, THROW, THROW_STEPS, THROW_UP, TICK, VEIL_MOVING, VEIL_STEPS, VEIL_STILL)
from .siege_map import KERB, LOW, OPEN, WALL, WORKS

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
        x, y = push_out(m, x, y, r)
    if m.cars:
        px, py = shove(m, x, y, r)
        if px != x or py != y:
            x, y = push_out(m, px, py, r)
            px, py = shove(m, x, y, r)
            if (px - x) ** 2 + (py - y) ** 2 > 1e-4:  # no room between it and a wall: he stays where he is
                x, y = x0, y0
    if x != x0 + vx * DT or y != y0 + vy * DT:  # what got in the way takes that part of the speed
        wx, wy = (x - x0) / DT, (y - y0) / DT
        was, now = math.sqrt(vx * vx + vy * vy), math.sqrt(wx * wx + wy * wy)
        if now > was:
            wx, wy = wx / now * was, wy / now * was
        vx, vy = wx, wy
    s.x, s.y, s.vx, s.vy = x, y, vx, vy


def heals(s, keys: int) -> bool:
    """Does his tool work in this step? `s.heal`: there is somebody to heal (siege_field.py _patient), or something to build, which costs no energy."""
    return bool(keys & HEAL and s.heal and not keys & FIRE and (s.heal == BUILDING or not s.tired))


def legs(s, keys: int) -> float:
    """One step of the energy bar. What the top speed is times in this step: more than 1 in a sprint, less while healing. Sprinting goes
    straight ahead only, not with the trigger pulled, not overloaded and not with a capped speed (`cap`)."""
    works = heals(s, keys)
    if works and s.heal != BUILDING:
        s.energy -= HEAL_COST
        s.rest = REST_STEPS
        if s.energy <= 1e-9:
            s.energy, s.tired = 0.0, True
        return HEAL_SLOW
    if not works and keys & SPRINT and keys & (FWD | BACK | LEFT | RIGHT) == FWD and not keys & FIRE and not s.tired and s.load >= 1 and s.cap == math.inf:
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
    return HEAL_SLOW if works else 1.0


FIRED, THREW, SMOKED, PULSED = 1, 2, 3, 4


def swap(s, loaded: bool = False) -> bool:
    """The next gun on him in hand; `loaded`: the first one that can still shoot, the large one before the others."""
    n = len(s.guns)
    for i in range(n) if loaded else ((s.hold + 1) % n,):
        g = s.guns[i]
        if i != s.hold and (not loaded or not g.w.melee and (g.ammo or g.spare)):
            s.stow()
            s.draw(i)
            s.reload, s.up = 0, SWAP_STEPS
            # changing guns to and fro is no way to shoot sooner: what the other one still had to wait, it waits; a rocket doesn't hold up the next gun
            s.cool, s.away = min(s.away, 1 / s.w.rate), max(s.away, s.cool)
            return True
    return False


def hands(s, keys: int, haven: bool) -> int:
    """One step of the hands: `cool` s until the gun can fire again, `away` the same of those put away, `reload`, `up` and `thrown` in steps. `pulses`
    charges of his pulse, which only a new life gives him back, `pushed` steps until he can use the next. FIRED, THREW (a frag grenade), SMOKED (a smoke grenade), PULSED, or 0."""
    w = s.w
    if s.cool > 0:
        s.cool -= DT
    if s.away > 0:
        s.away -= DT
    if s.firing > 0:
        s.firing -= 1
    if s.up > 0:
        s.up -= 1
    if s.thrown > 0:
        s.thrown -= 1
    if s.pushed > 0:
        s.pushed -= 1
    if keys & PULSE and s.pulses > 0 and s.pushed <= 0 and s.scope <= 0 and not haven:  # whatever else his hands do: it is there to save him
        s.pulses -= 1
        s.pushed, s.up = PULSE_GAP, max(s.up, PULSE_UP)
        return PULSED
    if w.aim:  # he aims while he holds the trigger, and all the while he looks through the scope
        s.aim = s.aim + 1 if (keys & FIRE or s.scope >= SCOPE_STEPS) and s.up <= 0 and s.reload <= 0 and not haven else 0
    if keys & SWAP and s.up <= 0 and swap(s):
        return 0
    if keys & THROW and s.grenades > 0 and s.thrown <= 0 and s.up <= 0 and not haven:
        s.grenades -= 1
        s.thrown, s.up = THROW_STEPS, THROW_UP
        return THREW
    if keys & SMOKES and s.smokes > 0 and s.thrown <= 0 and s.up <= 0 and not haven:
        s.smokes -= 1
        s.thrown, s.up = THROW_STEPS, THROW_UP
        return SMOKED
    if s.reload > 0:
        s.reload -= 1
        if s.reload <= 0:
            n = w.magazine - s.ammo if s.spare < 0 else min(w.magazine - s.ammo, s.spare)
            s.ammo += n
            if s.spare > 0:
                s.spare -= n
        return 0
    if (keys & RELOAD and s.ammo < w.magazine or s.ammo <= 0) and s.spare:
        s.reload = round(w.reload * TICK)
        return 0
    if not keys & FIRE or s.up > 0 or haven:
        return 0
    if s.ammo <= 0:  # nothing left for this one
        swap(s, True)
        return 0
    if s.cool > 1e-9 or w.aim and s.aim < round(w.aim * TICK):
        return 0
    s.cool += 1 / w.rate  # what is left of a step isn't lost: 7 shots a second are 7
    s.firing, s.aim = 8, 0
    if w.melee:
        return FIRED
    s.ammo -= 1
    if s.ammo <= 0 and s.spare:
        s.reload = round(w.reload * TICK)
    return FIRED


def veil(s, keys: int) -> None:
    """One step of invisibility. Nobody sees him once `veil` is at VEIL_STEPS. It takes FRESH energy to begin and costs some all the while; `shown`
    steps after he attacked or was hit it begins again. Not with a capped speed, which is who carries something, and not with the scope up."""
    if s.shown > 0:
        s.shown -= 1
    if not (keys & CLOAK and s.j.cloak and s.shown <= 0 and s.scope <= 0 and s.cap == math.inf and not s.tired and (s.veil or s.energy >= FRESH)):
        s.veil = 0
        return
    s.veil = min(VEIL_STEPS, s.veil + 1)
    s.energy -= VEIL_MOVING if s.vx or s.vy else VEIL_STILL
    s.rest = REST_STEPS
    if s.energy <= 1e-9:
        s.energy, s.tired, s.veil = 0.0, True, 0


def drive(m, s, keys: int, a: float) -> int:
    """One input of a soldier, all of it. What his hands did, from where he now stands."""
    if keys & SCOPE and s.w.far and s.cap == math.inf and not m.is_haven(s.x, s.y):
        s.scope = min(SCOPE_STEPS, s.scope + 1)
    elif s.scope:
        s.scope -= 1
    if s.scope:  # on, or on its way: his feet stay where they are
        keys &= ~(FWD | BACK | LEFT | RIGHT | SPRINT)
    top = s.j.top if s.firing <= 0 or s.w.slows == 1.0 else s.j.top * s.w.slows
    if s.w.aim and keys & FIRE:
        top *= AIM_SLOW
    move(m, s, keys, a, min(top * legs(s, keys), s.cap), s.load, s.r)
    did = hands(s, keys, m.is_haven(s.x, s.y))
    if did:
        s.shown, s.veil = SHOWN_ATTACK, 0
    veil(s, keys)
    return did


def aims(w, a: float, n: int) -> list:
    """The ways the shots of one pull of the trigger fly. `n`: the number of the input it came with, so that the page knows them too."""
    if w.pellets > 1:
        return [a + w.spread * (2 * i / (w.pellets - 1) - 1) for i in range(w.pellets)]
    return [a + w.spread * ((n * 7919 % 1000) / 499.5 - 1)] if w.spread else [a]


def flung(q, dx: float, dy: float, a: float, speed: float) -> tuple:
    """How something flies that a pulse flings away: straight away from who pulsed, (dx, dy) from him; what is right on him, back the way it came."""
    d, v = math.sqrt(dx * dx + dy * dy), math.sqrt(q.vx * q.vx + q.vy * q.vy)
    if d < 0.3:
        dx, dy, d = (-q.vx, -q.vy, v) if v else (math.cos(a), math.sin(a), 1.0)
    return dx / d * speed, dy / d * speed


def lob(m, q) -> bool:
    """One step of a grenade (x, y, vx, vy, bounces, `over` steps it still flies, `left` until it goes off): it flies, off walls too, then lies
    there. False: it goes off."""
    if q.over > 0 and (q.vx or q.vy):
        vx, vy = q.vx, q.vy
        if not fly(m, q):
            q.vx = q.vy = 0.0
        elif vx != q.vx or vy != q.vy:
            q.vx, q.vy = q.vx * LOB_BOUNCE, q.vy * LOB_BOUNCE
    else:
        q.vx = q.vy = 0.0
    q.left -= 1
    return q.left > 0


def beside(c, x: float, y: float) -> tuple:
    """A place as the vehicle `c` has it: m along its nose, and to its right."""
    ca, sa, dx, dy = math.cos(c.a), math.sin(c.a), x - c.x, y - c.y
    return dx * ca + dy * sa, dy * ca - dx * sa


def gap(c, x: float, y: float) -> float:
    """m from its side to a place; 0 inside."""
    u, v = beside(c, x, y)
    du, dv = max(abs(u) - c.hl, 0.0), max(abs(v) - c.hw, 0.0)
    return math.sqrt(du * du + dv * dv)


def shove(m, x: float, y: float, r: float) -> tuple:
    """Somebody out of every vehicle, by its nearest side."""
    for c in m.cars:
        dx, dy = x - c.x, y - c.y
        if dx * dx + dy * dy >= (c.hl + c.hw + r) ** 2:
            continue
        u, v = beside(c, x, y)
        nu, nv = min(max(u, -c.hl), c.hl), min(max(v, -c.hw), c.hw)
        du, dv = u - nu, v - nv
        d2 = du * du + dv * dv
        if d2 >= r * r:
            continue
        if d2 == 0:
            if c.hw - abs(v) <= c.hl - abs(u):
                v = c.hw + r if v >= 0 else -c.hw - r
            else:
                u = c.hl + r if u >= 0 else -c.hl - r
        else:
            d = math.sqrt(d2)
            u, v = nu + du / d * r, nv + dv / d * r
        ca, sa = math.cos(c.a), math.sin(c.a)
        x, y = c.x + u * ca - v * sa, c.y + u * sa + v * ca
    return x, y


FIT, FIT_FAR = 6, 0.6  # rounds until a vehicle stands free; m it is moved for that at most in one


def fit(m, c, x: float, y: float, a: float):
    """Where a vehicle stands that wants to be here: out of everything that stops wheels, and of other vehicles. None: nowhere near."""
    ca, sa = math.cos(a), math.sin(a)
    for _ in range(FIT):
        most, bx, by = 1e-12, 0.0, 0.0
        for o in c.rings:
            x0, y0 = x + ca * o, y + sa * o
            px, py = push_out(m, x0, y0, c.hw, True)
            for q in m.cars:
                if q is c or (q.x - px) ** 2 + (q.y - py) ** 2 >= (2 * q.hl + c.hw) ** 2:
                    continue
                cb, sb = math.cos(q.a), math.sin(q.a)
                for k in q.rings:
                    dx, dy = px - q.x - cb * k, py - q.y - sb * k
                    d = math.sqrt(dx * dx + dy * dy)
                    if 0 < d < c.hw + q.hw:
                        px, py = px + dx / d * (c.hw + q.hw - d), py + dy / d * (c.hw + q.hw - d)
            px, py = px - x0, py - y0
            d = px * px + py * py
            if d > most:
                most, bx, by = d, px, py
        if most <= 1e-12:
            return x, y
        if most > FIT_FAR * FIT_FAR:
            return None
        x, y = x + bx, y + by
    return (x, y) if most < 1e-4 else None


def roll(m, c, keys: int, still: bool = False) -> None:
    """One step of a vehicle `c` (x, y, a, v: m/s along its nose). W and S: on and back, and each brakes the other way; A and D turn its
    front wheels. `still`: nobody steers, it brakes."""
    d, v = c.spec, c.v
    if still:
        v = max(0.0, v - d.brake * DT) if v > 0 else min(0.0, v + d.brake * DT)
    elif keys & FWD and not keys & BACK:
        v = min(0.0, v + d.brake * DT) if v < 0 else min(d.top, v + d.accel * DT)
    elif keys & BACK and not keys & FWD:
        v = max(0.0, v - d.brake * DT) if v > 0 else max(-d.back, v - d.accel * DT)
    else:
        v = max(0.0, v - d.rolls * DT) if v > 0 else min(0.0, v + d.rolls * DT)
    if v == 0:
        c.v = 0.0
        return
    side = 0 if still else (1 if keys & RIGHT else 0) - (1 if keys & LEFT else 0)
    a = c.a + side * max(-d.turns, min(d.turns, v / d.bend)) * DT
    for way in (a, c.a) if side else (a,):
        ca, sa = math.cos(way), math.sin(way)
        at = fit(m, c, c.x + ca * v * DT, c.y + sa * v * DT, way)
        if at is not None:
            went = ((at[0] - c.x) * ca + (at[1] - c.y) * sa) / (v * DT)  # the part of its way that a wall leaves it
            c.x, c.y, c.a = at[0], at[1], way
            if went < 1 - 1e-6:  # along a wall it slides at that part of its top speed: a touch costs little, head on it stops
                v = min(v, d.top * max(0.0, went)) if v > 0 else max(v, -d.back * max(0.0, went))
            c.v = v
            return
    c.v = 0.0


def gunner(s, keys: int) -> bool:
    """One step of who is at a vehicle's gun. Does it fire?"""
    if s.cool > 0:
        s.cool -= DT
    if s.firing > 0:
        s.firing -= 1
    if not keys & FIRE or s.cool > 1e-9:
        return False
    s.cool += 1 / CAR_GUN.rate
    s.firing = 8
    return True


def push_out(m, x: float, y: float, r: float, wheels: bool = False) -> tuple:
    """A circle out of every cell that stops feet, or wheels: those stop at a doorway's sill and a safe area too. Two rounds, so a corner settles."""
    for _ in range(2):
        for cy in range(math.floor(y - r), math.floor(y + r) + 1):
            for cx in range(math.floor(x - r), math.floor(x + r) + 1):
                c = m.at(cx, cy)
                if c == OPEN and not m.haven[cy * m.size + cx] if wheels else c != WALL and c != LOW and c != KERB and c != WORKS:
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
    """0: a shot flies on here; 1: it bounces; 2: it is gone (a safe area, a barricade)."""
    c = m.at(cx, cy)
    if c == WALL or c == LOW and not over:
        return 1
    if c == WORKS and not over:
        return 2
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
