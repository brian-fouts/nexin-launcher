"""Move orders with a queue (owner: "shift+click should queue up a movement action. the queue is endless. a click
without shift resets the queue ... every game where you control a character, you must be able to queue commands")."""
import math

MAX_QUEUE = 1000  # "endless" for any human; only stops a runaway client from growing it forever


def order(route: list, x: float, y: float, queue: bool) -> None:
    """A move order: shift (`queue`) adds it to the end; a plain one replaces the whole queue."""
    if not queue:
        route.clear()
    if len(route) < MAX_QUEUE:
        route.append((float(x), float(y)))


def steer(route: list, x: float, y: float, arrive: float):
    """The unit direction toward the current waypoint (dropping those already reached), or None when done."""
    while route and math.hypot(route[0][0] - x, route[0][1] - y) <= arrive:
        route.pop(0)
    if not route:
        return None
    dx, dy = route[0][0] - x, route[0][1] - y
    d = math.hypot(dx, dy)
    return dx / d, dy / d


def view(route: list, r=lambda v: round(v, 1)) -> list:
    """The queue for the snapshot (the client draws its own path)."""
    return [[r(x), r(y)] for x, y in route[:64]]
