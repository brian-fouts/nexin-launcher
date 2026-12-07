"""What every gamekit game implements. The Room (gamekit/room.py) owns the clock, the sockets and the lobby; a Game
only simulates. Games never await and never do I/O, so they are plain, fast and easy to test."""
import math
import random


class BaseGame:
    TICK = 30  # simulation steps per second
    SEND_EVERY = 2  # send a view every N steps (15 Hz)
    MAX_BOTS = 7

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
        n = len(self.bots) + 1
        pid = f"bot-{n}"
        if not self.add_player(pid, f"{self.BOT_NAMES[(n - 1) % len(self.BOT_NAMES)]} (bot)"):
            return None
        self.bots.add(pid)
        return pid

    BOT_NAMES = ["Rusty", "Pickles", "Noodle", "Biscuit", "Gizmo", "Waffles", "Turbo", "Muffin", "Sprocket", "Dumpling"]

    def set_connected(self, pid: str, connected: bool) -> None:
        self.connected[pid] = connected

    def begin(self) -> None:
        """Lobby is over: the game starts now."""

    def command(self, pid: str, msg: dict) -> None:
        """An input from a player (never trusted: validate everything)."""

    def step(self, dt: float) -> None:
        raise NotImplementedError

    def view(self, pid: str | None) -> dict:
        """What this player (None = a watcher) may see. JSON-ready; keep numbers short."""
        raise NotImplementedError

    def emit(self, _kind: str, **data) -> None:
        self.fx.append({"k": _kind, **{k: (round(v, 1) if isinstance(v, float) else v) for k, v in data.items()}})


# ------------------------------------------------------------------------------- small helpers
def clamp(v, lo, hi):
    return lo if v < lo else hi if v > hi else v


def dist(ax, ay, bx, by):
    return math.hypot(ax - bx, ay - by)


def num(v, default=0.0, lo=-1e9, hi=1e9) -> float:
    """A client-sent number, made safe."""
    try:
        f = float(v)
    except (TypeError, ValueError):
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
