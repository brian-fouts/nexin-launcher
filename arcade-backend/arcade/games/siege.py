"""Nexin Siege (docs/arcade/nexin-siege.md, docs/tech/nexin-siege.md). Plan step 2: the engine, measured under load; it is in no catalog and
nobody can reach it yet. Full rules come in step 3.

The parts: siege_map (the map file), siege_move (a step of a soldier and of a shot, the same in the page), siege_sight (who sees what, who
is near), siege_field (everything that moves and shoots), siege_view (what a page is told), siege_bots, and siege_modes: what the match is
about. Only this file and siege_modes.py know there is a mode."""
import json
import random
from collections import deque

from . import siege_data as D
from . import siege_map, siege_modes
from .base import BaseGame
from .siege_bots import DECISIONS_A_STEP, THINK_EVERY, Brain
from .siege_field import Field, Soldier
from .siege_view import Viewer, Views

EVENTS_KEPT = 30  # steps an event is kept for who still has to get it


def view_half(aspect: float) -> tuple:
    """Half the width and height of a window's view: at least 19.5 x 10 m each way, an odd shape shows more of the other (balance 1)."""
    h = D.VIEW_H
    if h * aspect >= D.VIEW_W:
        return min(h * aspect, D.VIEW_W_MAX), h
    return D.VIEW_W, min(D.VIEW_W / aspect, D.VIEW_H_MAX)


class Game(BaseGame):
    TICK = D.TICK
    SEND_EVERY = D.SEND_EVERY
    STAGGERED = True  # the room sends half of the pages each step, and every page what it lacks (room.py)
    MAX_BOTS = D.BOTS_MAX

    def __init__(self, settings: dict, rng: random.Random | None = None):
        super().__init__(settings, rng)
        id_ = self.settings.get("map")
        self.map = siege_map.load(id_ if isinstance(id_, str) and id_ in siege_map.MAPS else siege_map.DEFAULT)
        self.mode = siege_modes.build(self, self.settings)
        self.field = Field(self.map, self.rng, self._tell, self.mode.friends)
        self.field.starts = self.mode.starts()
        self.views = Views(self.field)
        self.events: deque = deque()  # (number, x, y, text); x None: news without a place
        self.event_steps: deque = deque()
        self.event_n = 0
        self.soldiers: dict = {}  # pid -> Soldier
        self.brains: dict = {}  # pid -> Brain
        self.numbers = 0
        self.match_v, self.match = 0, self._match()
        self.static_version = 0

    # ---------------------------------------------------------------- who plays
    def _free_team(self) -> int:
        taken = {s.team for s in self.soldiers.values()}
        return next(t for t in range(len(taken) + 1) if t not in taken)

    def _enter(self, pid, name, team, job=None) -> bool:
        if pid in self.soldiers:
            return True
        people = len(self.soldiers) - len(self.bots)
        if not pid.startswith("bot-") and people >= D.PEOPLE_MAX:
            return False
        most = self.map.mode["teams"]["max_size"]
        if team is None or sum(s.team == team for s in self.soldiers.values()) >= most:
            team = self._free_team()
        self.numbers += 1
        s = Soldier(self.numbers, pid, name, team, job or ("heavy" if self.numbers % 3 == 0 else "rifleman"))
        self.soldiers[pid] = s
        self.field.add(s)
        self.names[pid] = name
        self.field.place(s)
        self.static_version += 1
        return True

    def add_player(self, pid, name):
        return self._enter(pid, name, None)

    def seat(self, pid, name, team):
        return self._enter(pid, name, team)

    def add_bot(self, team=None):
        pid = super().add_bot()
        if pid is not None:
            s = self.soldiers[pid]
            if team is not None:
                s.team = team
            self.brains[pid] = Brain(s, self.rng)
        return pid

    def set_connected(self, pid, connected):
        super().set_connected(pid, connected)
        if connected and pid in self.soldiers:  # a page just opened counts its inputs from 0
            s = self.soldiers[pid]
            s.ack = s.last = -1
            s.queue.clear()

    def let_go(self, pid):
        s = self.soldiers.get(pid)
        if s is not None:
            s.keys = 0
            s.queue.clear()

    def begin(self):
        self.mode.start()

    # ---------------------------------------------------------------- input
    def command(self, pid, msg):
        """{n: number of the first step, k: [keys per step], a: [facing per step], aspect}: one message for two steps (tech N5)."""
        s = self.soldiers.get(pid)
        if s is None:
            return
        shape = msg.get("aspect")
        if type(shape) in (int, float) and 0.1 < shape < 10:
            s.half_w, s.half_h = view_half(shape)
        first, keys, faces = msg.get("n"), msg.get("k"), msg.get("a")
        if type(first) is not int or not 0 <= first < 1 << 40 or not isinstance(keys, list) or not isinstance(faces, list):
            return
        for i, (k, a) in enumerate(zip(keys[:D.HOLD_STEPS], faces)):
            if type(k) is not int or type(a) not in (int, float) or not -1e4 < a < 1e4:
                return
            if first + i > s.last:
                s.last = first + i
                s.queue.append((first + i, k & D.KEYS, float(a)))
        while len(s.queue) > D.QUEUE_MAX:  # it fell behind: those steps were walked on the keys it had
            s.ack = s.queue.popleft()[0]

    # ---------------------------------------------------------------- one step
    def step(self, dt):
        self.t += dt
        if self.brains:
            self._bot()
        f = self.field
        for s, by in f.step():
            self.mode.death(s, by)
            self._tell("kill", None, None, by=0 if by is None else by.n, n=s.n)
        for key, x, y, r in self.mode.spots():
            for s in f.grid.near(x - r, y - r, x + r, y + r):
                if s.alive and s.n in f.soldiers and (s.x - x) ** 2 + (s.y - y) ** 2 <= r * r:
                    self.mode.touch(s, key)
                    break
        self.mode.step(dt)
        if f.steps % siege_modes.PUBLIC_EVERY == 0:
            now = self._match()
            if now != self.match:
                self.match, self.match_v = now, self.match_v + 1
        while self.event_steps and self.event_steps[0] < f.steps - EVENTS_KEPT:
            self.event_steps.popleft()
            self.events.popleft()
        self.result = self.mode.result()

    def _bot(self):
        """All bots, one call a step: the room times it under this name (metrics.py)."""
        f, left = self.field, DECISIONS_A_STEP
        for b in self.brains.values():
            if not b.s.alive:
                continue
            if left and f.steps >= b.due:
                left -= 1
                b.due = f.steps + THINK_EVERY
                b.think(f, self.t, self.bot_goal(b.s))
            b.steer(f, self.t)

    def bot_goal(self, s):
        return self.mode.goal(s)

    def _tell(self, kind, x, y, **who):
        """Something happened: at a place, for who can see it, or news for all."""
        self.event_n += 1
        rest = [kind, *([] if x is None else [round(x * 100), round(y * 100)]), *who.values()]
        self.events.append((self.event_n, x, y, json.dumps(rest, separators=(",", ":"))))
        self.event_steps.append(self.field.steps if hasattr(self, "field") else 0)

    def _match(self) -> str:
        return json.dumps(self.mode.view(), separators=(",", ":"))

    # ---------------------------------------------------------------- what a page gets
    def viewer(self, pid) -> Viewer:
        return Viewer(pid)

    def view_text(self, v: Viewer) -> str | None:
        return self.views.text(v, self.soldiers.get(v.pid), self.events, self.match_v, self.match)

    def view(self, pid):
        return json.loads(self.view_text(Viewer(pid)))

    def static(self) -> dict:
        """The map by name (the page fetches the file itself, tech N2) and who is who."""
        return {"map": self.map.id, "hash": self.map.hash,
                "who": [[s.n, s.name, s.team, 1 if s.pid in self.bots else 0] for s in self.soldiers.values()]}
