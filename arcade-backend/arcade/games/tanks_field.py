"""Nexin Tanks: what stands and lies on the map besides tanks (docs/arcade/nexin-tanks.md "Items", "Turret aim"): turrets, walls,
mines, DFGs and bombs, everything solid, and who a turret shoots at. It changes no tank: it tells the game what happened."""
import math

from . import tanks_data as D
from . import tanks_drive as drive

CELL = 8  # solid things are looked up by squares of this many tiles


class Thing:
    """kind: turret, wall, mine, dfg or bomb. x, y: its middle."""
    __slots__ = ("id", "kind", "type", "team", "by", "x", "y", "w", "h", "hp", "t", "cd", "target", "a", "far", "shown", "v")

    def __init__(self, id_, kind, type_, team, by, x, y, w=0.0, h=0.0, hp=0):
        self.id, self.kind, self.type, self.team, self.by = id_, kind, type_, team, by
        self.x, self.y, self.w, self.h, self.hp = x, y, w, h, hp
        self.t = 0.0  # a bomb's age
        self.cd = 0.0
        self.target = None  # the player a turret aims at
        self.a = -math.pi / 2
        self.far = 0.0  # how far its last shot flies
        self.shown = 0.0  # a sleeper: seconds it is still seen by rivals
        self.v = 0

    @property
    def box(self):
        return self.x - self.w / 2, self.y - self.h / 2, self.w, self.h


def meet(x, y, tx, ty, vx, vy, speed):
    """Where a shot from (x, y) meets something at (tx, ty) that keeps moving at (vx, vy), seen from (x, y)."""
    dx, dy = tx - x, ty - y
    a, b, c = vx * vx + vy * vy - speed * speed, 2 * (dx * vx + dy * vy), dx * dx + dy * dy
    t = (-b - math.sqrt(max(0.0, b * b - 4 * a * c))) / (2 * a) if a else -c / b if b else 0.0  # a < 0: tanks are slower than shots
    return dx + vx * t, dy + vy * t


def lead(x, y, tx, ty, vx, vy, speed):
    """Which way to shoot from (x, y) to meet it."""
    dx, dy = meet(x, y, tx, ty, vx, vy, speed)
    return math.atan2(dy, dx)


def box_gap(x, y, box):
    """How far a point is from a box (0 inside)."""
    bx, by, bw, bh = box
    return math.hypot(max(bx - x, 0.0, x - bx - bw), max(by - y, 0.0, y - by - bh))


def overlap(a, b):
    return a[0] < b[0] + b[2] and b[0] < a[0] + a[2] and a[1] < b[1] + b[3] and b[1] < a[1] + a[3]


class Field:
    def __init__(self, ground, next_id):
        self.ground, self.next_id = ground, next_id
        self.things: dict = {}
        self.solids: dict = {}  # id -> box (x, y, w, h)
        self.squares: dict = {}  # (i, j) -> ids of the solids that reach into it

    # ---------------------------------------------------------------- solid things
    @staticmethod
    def _squares(x, y, w, h):
        return [(i, j) for j in range(math.floor(y / CELL), math.floor((y + h) / CELL) + 1)
                for i in range(math.floor(x / CELL), math.floor((x + w) / CELL) + 1)]

    def block(self, id_, box):
        self.solids[id_] = box
        for k in self._squares(*box):
            self.squares.setdefault(k, set()).add(id_)

    def unblock(self, id_):
        box = self.solids.pop(id_, None)
        if box is None:
            return
        for k in self._squares(*box):
            s = self.squares[k]
            s.discard(id_)
            if not s:
                del self.squares[k]

    def near(self, x, y, w, h):
        """Ids of the solids that may touch this box, lowest first: the page drives with them in the same order."""
        found = set()
        for k in self._squares(x, y, w, h):
            found |= self.squares.get(k, frozenset())
        return sorted(found)

    def around(self, x, y, r=3.0):
        """The boxes a tank here can run into."""
        return [self.solids[i] for i in self.near(x - r, y - r, 2 * r, 2 * r)]

    def ahead(self, x, y, ux, uy, far, skip=None):
        """The first solid on this line: (how far, its id), or (far, None)."""
        x1, y1 = x + ux * far, y + uy * far
        best, what = far, None
        for i in self.near(min(x, x1), min(y, y1), abs(x1 - x), abs(y1 - y)):
            if i == skip:
                continue
            t = drive._enter(x, y, ux, uy, *self.solids[i])
            if t is not None and t < best:
                best, what = t, i
        return best, what

    def clear(self, x, y, tx, ty, skip=None):
        """Can something here be shot from there: no rock, wall, building or turret between."""
        d = math.hypot(tx - x, ty - y)
        if d < 1e-6:
            return True
        ux, uy = (tx - x) / d, (ty - y) / d
        return self.ahead(x, y, ux, uy, d, skip)[1] is None and drive.rock_ahead(self.ground, x, y, ux, uy, d) >= d

    # ---------------------------------------------------------------- putting things down
    def count(self, team, kind, type_=None):
        return sum(t.team == team and t.kind == kind and (type_ is None or t.type == type_) for t in self.things.values())

    def spot(self, item, tank):
        """Where this item goes when used from this tank: (kind, x, y, w, h), its middle and size. To the hundredth of a tile,
        which is what the page is told too: nothing here snaps to the buildings' grid."""
        x, y, a = tank[0], tank[1], tank[2]
        ux, uy = math.cos(a), math.sin(a)
        if item in D.TURRETS or item == "wall":  # just ahead
            return "wall" if item == "wall" else "turret", round(x + ux * 2.7, 2), round(y + uy * 2.7, 2), D.BLOCK, D.BLOCK
        back = 1.7 if item in ("mine", "dfg") else -1.7  # behind you; a bomb ahead
        return item, round(x - ux * back, 2), round(y - uy * back, 2), 0, 0

    def why_not(self, item, tank, city, tanks, kept=(), at=None):
        """Why this can't be put down from this tank; None if it can. `kept`: boxes that must stay free. `at`: see `put`."""
        kind, x, y, w, h = self.spot(item, tank)
        x, y = at or (x, y)
        box = (x - w / 2, y - h / 2, w, h)
        limit = D.EXIST[item] if kind == "turret" else {"wall": D.WALLS_MAX, "mine": D.MINES_MAX}.get(kind)
        if limit is not None and self.count(city.team, kind, item if kind == "turret" else None) >= limit:
            return "limit"
        if kind == "turret" and not any(math.hypot(x - b.middle[0], y - b.middle[1]) <= D.TURRET_NEAR
                                        for b in city.buildings.values()):
            return "far"
        if kind == "wall" and max(abs(x - city.site[0]), abs(y - city.site[1])) > D.REACH:
            return "far"
        if not w:
            return None if not self.ground.at(x, y) and not any(box_gap(x, y, s) <= 0 for s in self.around(x, y)) \
                else "room"
        e = 0.02  # right against something isn't in it
        box = (box[0] + e, box[1] + e, w - 2 * e, h - 2 * e)
        tiles = [(i, j) for j in range(math.floor(box[1]), math.ceil(box[1] + box[3])) for i in range(math.floor(box[0]), math.ceil(box[0] + box[2]))]
        if any(self.ground.at(*t) for t in tiles) or any(overlap(box, k) for k in kept) \
                or any(overlap(box, s) for s in self.around(x, y)) \
                or any(box_gap(t[0], t[1], box) < D.TANK_R - 0.05 for t in tanks):
            return "room"
        return None

    def put(self, item, tank, team, by, at=None):
        """The place is checked already. `at`: the exact place, for a bot that aims at one its tank is as good as in line with. An eleventh DFG makes the city's oldest disappear: returned second."""
        kind, x, y, w, h = self.spot(item, tank)
        x, y = at or (x, y)
        old = None
        if kind == "dfg" and self.count(team, "dfg") >= D.DFGS_MAX:
            old = min(t.id for t in self.things.values() if t.kind == "dfg" and t.team == team)
            self.remove(old)
        hp = D.TURRET[item][1] if kind == "turret" else D.WALL_HP if kind == "wall" else D.BOMB_HITS if kind == "bomb" else 1
        id_ = self.next_id()
        t = self.things[id_] = Thing(id_, kind, item, team, by, x, y, w, h, hp)
        if w:
            self.block(t.id, t.box)
        return t, old

    def remove(self, id_):
        self.unblock(id_)
        return self.things.pop(id_, None)

    # ---------------------------------------------------------------- one step
    def turrets(self, dt, steps, tanks, works):
        """Turrets aim and fire. `tanks`: (n, team, x, y, vx, vy) of every tank; `works(team, type)`: not switched off.
        The shots: (turret, heading)."""
        out = []
        spots: dict = {}
        for t in tanks:
            spots.setdefault((int(t[2] // 16), int(t[3] // 16)), []).append(t)
        for q in self.things.values():
            if q.kind != "turret":
                continue
            q.cd = max(0.0, q.cd - dt)
            q.shown = max(0.0, q.shown - dt)
            if not works(q.team, q.type):
                q.target = None
                continue
            if (steps + q.id) % 6 and not (q.target is not None and q.cd <= 1e-9):
                continue
            i, j = int(q.x // 16), int(q.y // 16)
            foes = [(math.hypot(t[2] - q.x, t[3] - q.y), t[0], t) for b in (j - 1, j, j + 1) for a in (i - 1, i, i + 1)
                    for t in spots.get((a, b), ()) if t[1] != q.team]
            best = next((t for d, _, t in sorted(foes, key=lambda f: f[:2]) if d <= D.TURRET_RANGE
                         and self.clear(q.x, q.y, t[2], t[3], q.id)), None)
            if best and q.target is None:  # it turns to somebody new in its range
                q.cd = max(q.cd, D.TURRET_WAKES)
            q.target = best[0] if best else None
            if best:
                dx, dy = meet(q.x, q.y, *best[2:6], D.TURRET_SPEED)
                q.a = math.atan2(dy, dx)
                # to the edge of its range and no further, or to where the tank will be: backing out saves you, driving on doesn't
                q.far = max(D.TURRET_RANGE - D.SHOT_HIT_R, math.hypot(dx, dy))
                if q.cd <= 1e-9:
                    q.cd = D.TURRET_EVERY
                    if q.type == "sleeper":
                        q.shown = D.SLEEPER_SHOWS
                    out.append((q, q.a))
        return out

    def traps(self, tanks, works, frozen):
        """Mines and DFGs that rivals drive onto: (thing, n). `frozen(n)`: this tank can't be frozen now."""
        out = []
        for q in self.things.values():
            if q.kind not in ("mine", "dfg") or not works(q.team, q.type):
                continue
            for t in tanks:
                if t[1] != q.team and abs(t[2] - q.x) <= D.MINE_R and abs(t[3] - q.y) <= D.MINE_R \
                        and math.hypot(t[2] - q.x, t[3] - q.y) <= D.MINE_R and not (q.kind == "dfg" and frozen(t[0])):
                    out.append((q, t[0]))
                    break
        for q, _ in out:
            self.remove(q.id)
        return out

    def bombs(self, dt, buildings):
        """Bombs whose fuse ran out: (bomb, ids it destroys). `buildings`: (id, team, box, can it be bombed)."""
        out = []
        for q in [q for q in self.things.values() if q.kind == "bomb"]:
            q.t += dt
            if q.t < D.BOMB_FUSE - 1e-9:
                continue
            self.remove(q.id)
            near = sorted((box_gap(q.x, q.y, box), id_) for id_, team, box, soft in buildings if soft and team != q.team)
            hit = [near[0][1]] if near and near[0][0] <= D.BOMB_REACH else []
            hit += [t.id for t in self.things.values() if t.w and t.team != q.team and box_gap(q.x, q.y, t.box) <= D.BOMB_REACH]
            out.append((q, hit))
        return out

    def hurt(self, id_, dmg):
        """A shot struck this. True: it is destroyed, and gone from here."""
        q = self.things[id_]
        q.hp -= dmg if q.w else 1
        q.v += 1
        if q.hp > 0:
            return False
        self.remove(id_)
        return True
