"""What every arcade game implements. The Room (arcade/room.py) owns the clock, the sockets and the lobby; a Game
only simulates. Games never await and never do I/O, so they are plain, fast and easy to test."""
import heapq
import math
import random


class BaseGame:
    TICK = 30  # simulation steps per second
    SEND_EVERY = 2  # send a view every N steps (15 Hz)
    # True (Nexin Siege): each step the room sends 1/SEND_EVERY of the pages theirs instead of all of them every SEND_EVERY
    # steps. Such a game has `viewer(pid)` (what one page already got; `confirm(n)`: the page's last update) and
    # `view_text(viewer, must)` (its next update as JSON text, events included; None: none now, never with `must`), and never uses `fx`
    STAGGERED = False
    ONE_PAGE = False  # a player has one page: opening another ends the first (room.py _retire)
    MAX_BOTS = 7
    # a player who arrives after the start joins the match (while add_player has room); False = they watch. Only
    # non-roster-locked games (no launcher-lobby lineup) take anyone after the start (room.py connect).
    LATE_JOIN = True
    # Owner's hard rule (2026-12-25): a bot never decides anything for a person. An idle, disconnected, late or gone
    # person's character stands still and stays theirs (`let_go`); bot code runs only the pids in `bots`, which are
    # players of their own (tests/test_no_takeover.py checks every game).

    def __init__(self, settings: dict, rng: random.Random | None = None):
        self.settings = dict(settings or {})
        self.rng = rng or random.Random()
        self.names: dict = {}  # player id -> name (humans and bots)
        self.bots: set = set()
        self.connected: dict = {}  # human id -> bool
        self.t = 0.0
        self.result: str | None = None  # set when the game is over: "<name> won", ...
        self.fx: list = []  # events since the last send (sounds, flashes); the room clears it

    # ------------------------------------------------------------ lifecycle (called by the room)
    def add_player(self, pid: str, name: str) -> bool:
        """A human joins (before or after begin). False = no room for them (they watch instead)."""
        raise NotImplementedError

    def add_bot(self) -> str | None:
        # a monotonic counter, never len(self.bots) + 1: after a bot is removed that reused a live pid, add_player
        # answered True for the existing one and no bot was added (CTO C13)
        n = getattr(self, "_bot_seq", 0) + 1
        while f"bot-{n}" in self.names:
            n += 1
        self._bot_seq = n
        pid = f"bot-{n}"
        if not self.add_player(pid, f"{self.BOT_NAMES[(n - 1) % len(self.BOT_NAMES)]} (bot)"):
            return None
        self.bots.add(pid)
        return pid

    BOT_NAMES = ["Rusty", "Pickles", "Noodle", "Biscuit", "Gizmo", "Waffles", "Turbo", "Muffin", "Sprocket", "Dumpling"]

    def set_connected(self, pid: str, connected: bool) -> None:
        was = self.connected.get(pid, True)
        self.connected[pid] = connected
        if was and not connected and pid in self.names and pid not in self.bots:
            self.let_go(pid)

    def let_go(self, pid: str) -> None:
        """Game hook: `pid` just disconnected. Drop what they were holding down and their move orders, so the character
        stands still and nothing is left over when they come back. Never choose anything for them."""

    def begin(self) -> None:
        """Everyone is seated: the game starts now."""

    # input acts the room passes on while the game is still loading: data requests only, never moves (room.command)
    LOADING_ACTS: tuple = ()
    # held keys count while the game still loads: the game takes such a message without its clock running (Nexin Nebula:
    # a key pressed on the loading screen starts your match)
    LOADING_KEYS = False

    def command(self, pid: str, msg: dict) -> None:
        """An input from a player (never trusted: validate everything)."""

    def step(self, dt: float) -> None:
        raise NotImplementedError

    def view(self, pid: str | None) -> dict:
        """What this player (None = a watcher) may see. JSON-ready; keep numbers short."""
        raise NotImplementedError

    def fx_visible(self, pid: str | None, e: dict) -> bool:
        """Game hook (room.py, per socket, next to the `to` rule): may player `pid` (None = a watcher) get event `e`?
        Default: everyone gets every event. Fogged games hide events the viewer couldn't see (Chonk Sticks C47)."""
        return True

    def fx_strip(self, pid: str | None, e: dict) -> dict:
        """Game hook: the event as `pid` gets it (e.g. a public kill feed line without a hidden spot). Default: as is."""
        return e

    def emit(self, _kind: str, **data) -> None:
        self.fx.append({"k": _kind, **{k: (round(v, 1) if isinstance(v, float) else v) for k, v in data.items()}})



class Sightings:
    """A bot's memory of the others (owner 2026-12-11: "bots ... perceive other players with the same rules and
    limitations as players, and they remember where they were last seen, what direction they were moving, and whether
    they had important things to know (ex. carrying a flag, low health)"). A bot acts only on what it saw itself: call
    `saw` for each target that passes the game's player-equivalent sight check this tick, then decide from `fresh` /
    `guess`. A memory fades after `forget` seconds, and is dropped when the bot reaches the spot and nobody is there."""

    def __init__(self, forget: float = 6.0):
        self.forget = forget
        self.seen: dict = {}  # key -> {"t", "x", "y", "vx", "vy", **notes}

    def saw(self, key, t: float, x: float, y: float, vx: float = 0.0, vy: float = 0.0, **notes) -> None:
        """`vx, vy`: its velocity when last seen (units/s); `notes`: what showed (carry=True, low=True, ...)."""
        self.seen[key] = {"t": t, "x": x, "y": y, "vx": vx, "vy": vy, **notes}

    def last(self, key, t: float):
        m = self.seen.get(key)
        if m is not None and t - m["t"] > self.forget:
            del self.seen[key]
            return None
        return m

    def fresh(self, t: float) -> list:
        """(key, memory) for every target not yet forgotten, newest first."""
        out = [(k, m) for k in list(self.seen) if (m := self.last(k, t)) is not None]
        out.sort(key=lambda km: -km[1]["t"])
        return out

    def guess(self, key, t: float, ahead: float = 1.5, ok=None):
        """Where it probably is now: the last-seen spot carried on along its heading for up to `ahead` seconds.
        `ok(x, y)`: can a body be there? Then the heading is walked in short steps (in order, from the last-seen
        spot) and stops before the first blocked one: nobody runs on through a wall (owner 2026-12-12: bots stood
        at walls their guess had run into)."""
        m = self.last(key, t)
        if m is None:
            return None
        k = min(t - m["t"], ahead)
        x0, y0 = m["x"], m["y"]
        x1, y1 = x0 + m["vx"] * k, y0 + m["vy"] * k
        if ok is None:
            return x1, y1
        n = max(1, math.ceil(math.hypot(x1 - x0, y1 - y0) / 8))
        best = (x0, y0)
        for i in range(1, n + 1):
            p = (x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n)
            if not ok(*p):
                break
            best = p
        return best

    def drop(self, key) -> None:
        self.seen.pop(key, None)

    def prune(self, t: float, alive=None) -> None:
        """Drops every faded memory and, with `alive` (a container of the keys that still exist), every key no longer
        in it: the dict stays bounded by what exists (Castle Squabble M5b). Membership only: nothing about the
        target itself is read."""
        gone = [k for k, m in self.seen.items() if t - m["t"] > self.forget or (alive is not None and k not in alive)]
        for k in gone:
            del self.seen[k]


# ------------------------------------------------------------------------------- small helpers
def clamp(v, lo, hi):
    return lo if v < lo else hi if v > hi else v


def dist(ax, ay, bx, by):
    return math.hypot(ax - bx, ay - by)


def num(v, default=0.0, lo=-1e9, hi=1e9) -> float:
    """A client-sent number, made safe."""
    try:
        f = float(v)
    except (TypeError, ValueError, OverflowError):
        return default
    if math.isnan(f) or math.isinf(f):
        return default
    return clamp(f, lo, hi)


def r1(v: float) -> float:
    return round(v, 1)


def seg_circle_hit(x1, y1, x2, y2, cx, cy, r) -> float | None:
    """Where along segment (0..1) a point moving x1,y1 -> x2,y2 first comes within r of (cx, cy), or None."""
    dx, dy = x2 - x1, y2 - y1
    fx, fy = x1 - cx, y1 - cy
    a = dx * dx + dy * dy
    if a == 0:
        return 0.0 if fx * fx + fy * fy <= r * r else None
    b = 2 * (fx * dx + fy * dy)
    c = fx * fx + fy * fy - r * r
    if c <= 0:
        return 0.0
    disc = b * b - 4 * a * c
    if disc < 0:
        return None
    s = math.sqrt(disc)
    t = (-b - s) / (2 * a)
    return t if 0 <= t <= 1 else None


def circle_rect_push(x, y, r, rect):
    """Push a circle out of an axis-aligned rect (x, y, w, h). Returns the new (x, y) and whether it touched."""
    rx, ry, rw, rh = rect
    nx, ny = clamp(x, rx, rx + rw), clamp(y, ry, ry + rh)
    dx, dy = x - nx, y - ny
    d2 = dx * dx + dy * dy
    if d2 >= r * r:
        return x, y, False
    if d2 == 0:  # center inside: leave by the nearest side
        opts = [(x - rx, -1, 0), (rx + rw - x, 1, 0), (y - ry, 0, -1), (ry + rh - y, 0, 1)]
        d, sx, sy = min(opts)
        return x + sx * (d + r), y + sy * (d + r), True
    d = math.sqrt(d2)
    return nx + dx / d * r, ny + dy / d * r, True


def point_in_rect(x, y, rect, pad=0.0) -> bool:
    rx, ry, rw, rh = rect
    return rx - pad <= x <= rx + rw + pad and ry - pad <= y <= ry + rh + pad


def seg_hits_rect(x1, y1, x2, y2, rect) -> bool:
    """Does the segment cross the rectangle (x, y, w, h)? (Liang-Barsky clipping.)"""
    rx, ry, rw, rh = rect
    t0, t1 = 0.0, 1.0
    dx, dy = x2 - x1, y2 - y1
    for p, q in ((-dx, x1 - rx), (dx, rx + rw - x1), (-dy, y1 - ry), (dy, ry + rh - y1)):
        if p == 0:
            if q < 0:
                return False
        else:
            t = q / p
            if p < 0:
                t0 = max(t0, t)
            else:
                t1 = min(t1, t)
            if t0 > t1:
                return False
    return True


def seg_rect_gap(ax, ay, bx, by, rect) -> float:
    """Shortest distance between the segment and the rectangle (x, y, w, h); 0 if they touch."""
    if seg_hits_rect(ax, ay, bx, by, rect):
        return 0.0
    rx, ry, rw, rh = rect

    def pt(x, y):
        return dist(x, y, clamp(x, rx, rx + rw), clamp(y, ry, ry + rh))
    dx, dy = bx - ax, by - ay
    ll = dx * dx + dy * dy or 1e-9
    d = min(pt(ax, ay), pt(bx, by))
    for cx, cy in ((rx, ry), (rx + rw, ry), (rx, ry + rh), (rx + rw, ry + rh)):
        t = clamp(((cx - ax) * dx + (cy - ay) * dy) / ll, 0.0, 1.0)
        d = min(d, dist(cx, cy, ax + dx * t, ay + dy * t))
    return d


_CORNERS: dict = {}  # (walls, r, w, h) -> (corner points, corner-to-corner clear legs): built once per layout


def walk_path(x0, y0, x1, y1, r, rects, w, h) -> list:
    """Waypoints from (x0, y0) to (x1, y1) for a body of radius r on a w x h field with rectangular walls `rects`:
    straight if clear, else the shortest way through the corners of the walls grown by r (a visibility graph, as
    Chonk's rocks; the corner-to-corner legs are cached per layout, so a plan only links its two ends). No way at
    all (the end inside a wall): straight, and the body slides along what it meets."""
    m = r - 1  # 1 unit: touching a wall is fine

    def clear(ax, ay, bx, by):
        lx, hx = (ax, bx) if ax < bx else (bx, ax)
        ly, hy = (ay, by) if ay < by else (by, ay)
        for rc in rects:
            rx, ry, rw, rh = rc
            if rx - m < hx and lx < rx + rw + m and ry - m < hy and ly < ry + rh + m \
                    and seg_rect_gap(ax, ay, bx, by, rc) < m:  # only a wall near the leg's box can be too close
                return False
        return True
    if clear(x0, y0, x1, y1):
        return [(x1, y1)]
    key = (tuple(tuple(rc) for rc in rects), r, w, h)
    if key not in _CORNERS:
        pts = []
        for x, y, rw, rh in rects:
            for px, py in ((x - r - 4, y - r - 4), (x + rw + r + 4, y - r - 4), (x - r - 4, y + rh + r + 4),
                           (x + rw + r + 4, y + rh + r + 4)):
                if r <= px <= w - r and r <= py <= h - r and all(seg_rect_gap(px, py, px, py, rc) >= r for rc in rects):
                    pts.append((px, py))
        legs = [[(j, dist(*a, *b)) for j, b in enumerate(pts) if j != i and clear(*a, *b)] for i, a in enumerate(pts)]
        _CORNERS[key] = (pts, legs)
    pts, legs = _CORNERS[key]
    # nodes: the corners, then the start (n) and the end (n + 1)
    n = len(pts)
    to_end = {i: dist(*p, x1, y1) for i, p in enumerate(pts) if clear(*p, x1, y1)}
    best, prev = {n: 0.0}, {}
    heap = [(0.0, n)]
    first = [(i, dist(x0, y0, *p)) for i, p in enumerate(pts) if clear(x0, y0, *p)]
    while heap:
        d, i = heapq.heappop(heap)
        if d > best.get(i, math.inf):
            continue
        if i == n + 1:
            break
        nxt = first if i == n else legs[i] + ([(n + 1, to_end[i])] if i in to_end else [])
        for j, step in nxt:
            if d + step < best.get(j, math.inf):
                best[j], prev[j] = d + step, i
                heapq.heappush(heap, (d + step, j))
    if n + 1 not in prev:
        return [(x1, y1)]
    out, i = [(x1, y1)], prev[n + 1]
    while i != n:
        out.append(pts[i])
        i = prev[i]
    return out[::-1]
