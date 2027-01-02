"""Nexin Tanks (docs/arcade/nexin-tanks.md; how it is built: docs/tech/nexin-tanks.md): tanks from up to four cities on one
large map. There is no end: a game runs until its last person leaves.

This file ties the parts together: tanks_drive.py (driving), tanks_city.py (one city's buildings and coins), tanks_teams.py
(mayors, requests), tanks_field.py (turrets, walls, mines, bombs, everything solid). Players and tanks are separate: somebody
in the main menu has neither tank nor city, somebody in the holding cell is a person on foot. A tank has a turret that
always points where the hull does (a second player may get it one day)."""
import itertools
import math
from collections import deque

from . import tanks_data as D
from . import tanks_drive as drive
from . import tanks_map
from .base import BaseGame, r1
from .tanks_bots import Bots
from .tanks_drive import front  # noqa: F401 (the tools and tests take it from here)
from .tanks_city import BuildingKinds as KINDS
from .tanks_city import City, research_seconds
from .tanks_field import Field, box_gap
from .tanks_teams import Member, Team

NAME_MAX = 24
MENU = -1


class Player:
    def __init__(self, pid, n, name):
        self.pid, self.n, self.name, self.team = pid, n, name, MENU
        self.since = 0  # their place in the order of joining this team
        self.keys = 0
        self.queue = deque()  # (step number, keys) the page has sent and no step has used
        self.last = -1  # the newest step number taken in
        self.held = 0  # steps since the page last had something for us
        self.ack = -1  # the newest step number used
        self.hp = D.HEALTH
        self.cd = 0.0
        self.tank = None  # [x, y, heading, speed]
        self.foot = None  # the same, in the holding cell
        self.cell_t = 0.0
        self.gone_at = None
        self.bag: dict = {}  # item -> how many
        self.frozen = 0.0  # seconds a DFG still holds this tank
        self.thaw = 0.0  # seconds until it can be frozen again
        self.hit_by = None  # (shooter's player number or None, was it a rival's doing) of the blow that destroyed it
        self.active = 0.0  # when they last touched a key or the mouse
        self.warned = False
        self.kick_at = None
        self.asked = None  # the city they ask to join
        self.news = None  # why they are in the main menu, or what became of their request
        self.kills = self.deaths = self.razed = self.score = 0
        self.beat: dict = {}  # rival's number -> when destroying them last scored
        self.told: dict = {}  # id -> what their page knows of a building or thing
        self.told_city = None
        self.met: dict = {}  # number -> what their page knows of a rival: name and city, as last seen
        self.met_new = False
        self.wide, self.high = view_box(D.ASPECT_DEFAULT)


class Game(BaseGame):
    TICK = D.TICK
    SEND_EVERY = 2
    MAX_BOTS = 0
    LOG_ABANDONED = False
    view_since = True  # the player list goes out only when it changed

    def __init__(self, settings, rng=None):
        super().__init__(settings, rng)
        self.map = tanks_map.load()
        self.players: dict = {}
        self.shots: list = []  # [id, x, y, ux, uy, far, flown, by, damage, speed, team, fired from (id), aimed at]
        self.next_id = itertools.count(1).__next__
        self.field = Field(self.map, self.next_id)
        self.cities: dict = {}  # team -> City; a team is its site's number
        self.teams: dict = {}  # team -> Team
        self._n = self._joined = 0
        self.steps = 0
        self.board_v = 0
        self.ai = Bots(self)

    # ---------------------------------------------------------------- people
    def add_player(self, pid, name):
        """Everybody arrives in the main menu."""
        if pid in self.players:
            return True
        if len(self.players) - len(self.bots) >= D.CITIES * D.PER_CITY:  # bots don't keep a person out
            return False
        self._n += 1
        p = self.players[pid] = Player(pid, self._n, str(name)[:NAME_MAX])
        p.active = self.t
        self.names[pid] = p.name
        self.connected[pid] = True
        self.board_v += 1
        return True

    def add_bot(self, *_):
        return None  # nobody adds bots from outside: they come by themselves (tanks_bots.py)

    def seat_bot(self, name):
        """A bot arrives in the main menu, like anybody."""
        pid = f"bot-{self._n + 1}"
        if not self.add_player(pid, f"{name} (bot)"):
            return None
        self.bots.add(pid)
        return pid

    def join_bot(self, p, team):
        """A bot joins without asking: the mayor's "Bots may join" is on."""
        t = self.teams.get(team)
        if p.team == MENU and p.pid in self.bots and t and t.bots_ok and len(self._of(team)) < D.PER_CITY:
            self._join(p, team)

    def set_connected(self, pid, connected):
        super().set_connected(pid, connected)
        p = self.players.get(pid)
        if p is None:
            return
        if connected:
            p.gone_at = None
            p.active = self.t
            p.queue.clear()
            p.last = p.ack = -1  # a fresh page counts its steps from 0
            p.told, p.told_city = {}, None
        elif p.gone_at is None:
            p.gone_at = self.t
        self.board_v += 1

    def let_go(self, pid):
        p = self.players.get(pid)
        if p:
            p.queue.clear()
            p.keys = 0

    def _by_n(self, n):
        return next((p for p in self.players.values() if p.n == n), None)

    def _of(self, team):
        return [p for p in self.players.values() if p.team == team] if team != MENU else []

    def _members(self, team):
        return [Member(p.n, p.pid in self.bots, p.since, p.tank is not None, p.gone_at is None, p.bag.get("orb", 0) > 0) for p in self._of(team)]

    def _remove(self, p):
        self._to_menu(p, None)
        del self.players[p.pid]
        self.bots.discard(p.pid)
        self.names.pop(p.pid, None)
        self.connected.pop(p.pid, None)
        self.board_v += 1

    def _to_menu(self, p, news):
        """Out of their city, with nothing."""
        for t in self.teams.values():
            t.forget(p.n)
        p.team, p.tank, p.foot, p.bag, p.asked, p.news = MENU, None, None, {}, None, news
        p.keys, p.frozen, p.thaw, p.hit_by = 0, 0.0, 0.0, None
        p.queue.clear()
        p.told, p.told_city = {}, None
        self.board_v += 1

    def _join(self, p, team):
        for t in self.teams.values():
            t.forget(p.n)
        self._joined += 1
        p.team, p.since, p.asked, p.news, p.bag, p.hp = team, self._joined, None, None, {}, D.HEALTH
        self._arrive(p)
        self.board_v += 1

    def _start(self, p, team):
        """A new city on a free site, with its founder as mayor."""
        c = self.cities[team] = City(team, self.map.sites[team], self.next_id)
        c.born = self.t
        for b in c.buildings.values():
            self._clear(b)
            self.field.block(b.id, b.solid)
        self.teams[team] = Team(team, p.n)
        self._join(p, team)

    def _clear(self, b):
        """What lies on the ground where a building goes up is gone."""
        for q in [q for q in self.field.things.values() if not q.w and box_gap(q.x, q.y, (b.x, b.y, D.BUILD, D.BUILD)) <= 0]:
            self.field.remove(q.id)

    def _fall(self, team, how, by=None, points=0):
        """A city is gone, with everything it built. Its people choose again in the main menu."""
        c, t = self.cities.pop(team), self.teams.pop(team)
        self.ai.fell[team] = self.t
        for b in c.buildings.values():
            self.field.unblock(b.id)
        for q in [q for q in self.field.things.values() if q.team == team]:
            self.field.remove(q.id)
        self.emit("fell", tm=team, how=how, by=by.n if by else 0, bt=by.team if by else MENU, pts=points)
        for p in self._of(team):
            self._to_menu(p, [how, by.name if by else ""])
        for n, _ in t.asks:
            q = self._by_n(n)
            if q:
                q.asked, q.news = None, ["gone", ""]
        self.board_v += 1

    def _arrive(self, p):
        """A fresh tank on the command centre's bay, whoever else is there; beside the city if walls have filled the bay."""
        x, y = self.map.sites[p.team][0] + D.SPAWN[0], self.map.sites[p.team][1] + D.SPAWN[1]
        bay = [(x + k * D.SPAWN_GAP, y) for k in (0, -1, 1)]
        bay = [q for q in bay if all(box_gap(*q, b) >= D.TANK_R for b in self.field.around(*q))]
        x, y = next((q for q in bay if self._free(*q)), None) or (bay[0] if bay else self._near(x, y) or (x, y))
        p.tank, p.foot = [x, y, math.pi / 2, 0.0], None
        p.hp, p.cd, p.cell_t, p.frozen, p.thaw = D.HEALTH, 0.0, 0.0, 0.0, 0.0
        p.hit_by = None

    def _near(self, x, y, out=None):
        """The closest place to (x, y) where a tank fits, `out` (a box) left free. None: nowhere within 40 tiles."""
        for r in range(1, 41):
            n = 8 + 4 * r
            for k in range(n):
                q = x + r * math.cos(k * 2 * math.pi / n), y + r * math.sin(k * 2 * math.pi / n)
                if (out is None or box_gap(*q, out) >= D.TANK_R) and self._free(*q):
                    return q
        return None

    def _free(self, x, y):
        r = D.TANK_R
        return all(q.tank is None or math.hypot(q.tank[0] - x, q.tank[1] - y) >= 2 * r for q in self.players.values()) \
            and all(box_gap(x, y, b) >= r for b in self.field.around(x, y)) \
            and not any(self.map.at(x + i, y + j) for i in (-r, 0, r) for j in (-r, 0, r))

    # ---------------------------------------------------------------- the page's word
    def command(self, pid, msg):
        p = self.players.get(pid)
        if p is None:
            return
        act = msg.get("act")
        if act is not None:
            f = self.ACTS.get(act) if isinstance(act, str) else None
            if f:
                p.active, p.warned = self.t, False
                f(self, p, msg)
            return
        shape = msg.get("aspect")
        if type(shape) in (int, float) and math.isfinite(shape):
            p.wide, p.high = view_box(shape)
        first, keys = msg.get("n"), msg.get("k")
        if type(first) is not int or not isinstance(keys, list) or not 0 <= first < 1 << 40:
            return
        for i, k in enumerate(keys[:30]):
            if type(k) is not int:
                return
            if first + i > p.last:
                p.last = first + i
                p.queue.append((first + i, k & D.KEYS))
        while len(p.queue) > D.QUEUE_MAX:  # it fell behind: those steps were driven on the keys it had
            p.ack = p.queue.popleft()[0]

    def _no(self, p, why, **more):
        """Why something they asked for didn't happen: for them alone."""
        self.emit("no", to=p.pid, why=why, **more)

    def _mayor(self, p):
        """Their city's (Team, City) if they are its mayor now, else None."""
        t = self.teams.get(p.team)
        return (t, self.cities[p.team]) if t and t.mayor == p.n else None

    def _do_leave(self, p, msg):
        self._remove(p)

    def _do_here(self, p, msg):
        pass  # their page saw a key, a click or the mouse move

    def _do_start(self, p, msg):
        team = msg.get("site")
        if p.team != MENU or type(team) is not int or not 0 <= team < len(self.map.sites):
            return
        if team in self.teams:
            return self._no(p, "taken")
        self._start(p, team)

    def _do_ask(self, p, msg):
        t = self.teams.get(msg.get("team")) if type(msg.get("team")) is int else None
        if p.team != MENU or t is None:
            return
        self._do_unask(p, msg)
        why = t.ask(p.n, self.t, len(self._of(t.team)))
        if why:
            p.news = [why, ""]
        else:
            p.asked, p.news = t.team, None

    def _do_unask(self, p, msg):
        for t in self.teams.values():
            t.forget(p.n)
        p.asked = None

    def _do_answer(self, p, msg):
        got, n = self._mayor(p), msg.get("n")
        if not got or type(n) is not int or not isinstance(msg.get("yes"), bool):
            return
        q = self._by_n(n)
        if q is None or q.team != MENU:
            return got[0].forget(n)
        if got[0].answer(p.n, n, msg["yes"], self.t, len(self._of(p.team))):
            self._join(q, p.team)
        elif not msg["yes"]:
            q.asked, q.news = None, ["declined", ""]

    def _do_name(self, p, msg):
        got, n = self._mayor(p), msg.get("n")
        if got and (n is None or type(n) is int):
            got[0].name(p.n, n, self._members(p.team))

    def _do_bots(self, p, msg):
        """The mayor lets bots join, or not. Those who are there stay until they are fired."""
        got = self._mayor(p)
        if got and isinstance(msg.get("yes"), bool):
            got[0].bots_ok = msg["yes"]

    def _do_fire(self, p, msg):
        got, n = self._mayor(p), msg.get("n")
        if got and type(n) is int and got[0].may_fire(p.n, n, self._members(p.team)):
            q = self._by_n(n)
            got[0].refuse(n, self.t)
            self.emit("fired", tm=p.team, v=n)
            self._to_menu(q, ["fired", ""])

    def _do_build(self, p, msg):
        got = self._mayor(p)
        kind, item, x, y = (msg.get(k) for k in ("kind", "item", "x", "y"))
        if not got or not isinstance(kind, str) or not (item is None or isinstance(item, str)):
            return
        c = got[1]
        why = c.why_not(kind, item)
        if why is None and not c.fits(self.map, x, y, self._taken(p.team, x, y)):
            why = "room"
        if why == "nonsense":
            return
        if why:
            return self._no(p, why)
        for q in self._parked(p.team, x, y):  # a teammate bot that hasn't driven off yet is moved aside, never in the way
            at = self._near(q.tank[0], q.tank[1], (x, y, D.BUILD, D.BUILD))
            if at is None:
                return self._no(p, "room")
            q.tank[:] = [*at, q.tank[2], 0.0]
        c.plan = None
        b = c.build(kind, item, x, y)
        self._clear(b)
        self.field.block(b.id, b.solid)
        self.emit("built", i=b.id, x=b.x + 3, y=b.y + 3)
        if p.pid not in self.bots:
            self.ai.wake()
            self.ai.touched(p.team)

    def _do_plan(self, p, msg):
        """Where the mayor is about to build: the bots of the city drive off it."""
        got, x, y = self._mayor(p), msg.get("x"), msg.get("y")
        if got and type(x) is int and type(y) is int and abs(x) < 1 << 20 and abs(y) < 1 << 20:
            got[1].plan = (x, y, self.t + D.PLAN_SECONDS)

    def _parked(self, team, x, y):
        """Bots of this city whose tank touches the ground of a building here."""
        return [q for q in self._of(team) if q.pid in self.bots and q.tank and box_gap(q.tank[0], q.tank[1], (x, y, D.BUILD, D.BUILD)) < D.TANK_R]

    def _taken(self, team, x, y):
        """Boxes a new building here may not touch: what stands, and tanks (not the city's own bots: they make way)."""
        if type(x) is not int or type(y) is not int or abs(x) > 1 << 20 or abs(y) > 1 << 20:
            return []
        n, r = D.BUILD, D.TANK_R
        return [*(self.field.solids[i] for i in self.field.near(x, y, n, n)),
                *((q.tank[0] - r, q.tank[1] - r, 2 * r, 2 * r) for q in self.players.values()
                  if q.tank and not (q.team == team and q.pid in self.bots))]

    def _do_raze(self, p, msg):
        got, i = self._mayor(p), msg.get("id")
        if got and type(i) is int and i in got[1].buildings and got[1].buildings[i].kind != "centre":
            self._ruin(got[1], i, None)
            if p.pid not in self.bots:
                self.ai.touched(p.team)

    def _do_grab(self, p, msg):
        c = self.cities.get(p.team)
        if not p.tank or p.frozen or not c or self._release(p):
            return
        for b in c.buildings.values():
            if b.kind == "factory" and b.on_bay(p.tank[0], p.tank[1]):
                have = p.bag.get(b.item, 0)
                n = c.take(b, have)
                if n:
                    p.bag[b.item] = have + n
                    self.emit("took", to=p.pid, it=b.item, c=n)
                    if b.item == "orb":
                        c.orb_hits = 0
                        if not any(r.orbable for r in self.cities.values() if r is not c):
                            self.emit("noorb", to=p.pid)
                else:
                    self._no(p, "carry" if b.stock else "empty")
                return

    def _release(self, p):
        """An orb dropped on a rival's command centre: the city is gone at once. True: they are on such a bay with an orb."""
        if not p.bag.get("orb"):
            return False
        for team, c in self.cities.items():
            if team == p.team or not c.centre.on_bay(p.tank[0], p.tank[1]):
                continue
            if not c.orbable:
                self._no(p, "small")
                return True
            p.bag.pop("orb")
            self.emit("blast", tm=team, x=c.site[0], y=c.site[1])
            self._pay(p.team, c.worth)
            self._fall(team, "orbed", p, c.worth)
            return True
        return False

    def _pay(self, team, points):
        for q in self._of(team):
            q.score += points
        self.board_v += 1

    def _do_use(self, p, msg):
        self.use(p, msg.get("item"))

    def use(self, p, item, at=None):
        """`at`: only from a bot, never from a page: the exact place it means, within NUDGE of where the item would land."""
        c = self.cities.get(p.team)
        if not p.tank or p.frozen or not c or not isinstance(item, str) or p.bag.get(item, 0) <= 0:
            return
        if item == "orb":
            if not self._release(p):
                self._no(p, "centre")
            return
        if item == "medkit":
            if p.hp >= D.HEALTH:
                return self._no(p, "healthy")
            p.hp = D.HEALTH
        elif item in D.TURRETS or item in ("wall", "mine", "dfg", "bomb"):
            why = self.field.why_not(item, p.tank, c, [q.tank for q in self.players.values() if q.tank], at=at)
            if why:
                return self._no(p, why)
            self.field.put(item, p.tank, p.team, p.pid, at)
        else:
            return
        p.bag[item] -= 1
        self.emit("used", o=p.n, it=item, x=0, y=0, tm=p.team)
        self.fx[-1].update(x=round(p.tank[0], 1), y=round(p.tank[1], 1))
        if item in ("mine", "dfg", "sleeper"):
            self.fx[-1]["own"] = 1  # rivals are told nothing of what is hidden

    ACTS = {"leave": _do_leave, "here": _do_here, "start": _do_start, "ask": _do_ask, "unask": _do_unask, "answer": _do_answer,
            "name": _do_name, "bots": _do_bots, "fire": _do_fire, "build": _do_build, "plan": _do_plan, "raze": _do_raze, "grab": _do_grab, "use": _do_use}

    def _keys(self, p):
        """This step's keys: one step the page sent per step here, so nobody drives faster by sending more."""
        if p.pid in self.bots:
            return p.keys
        if p.queue:
            p.ack, p.keys = p.queue.popleft()
            p.held = 0
        else:
            p.held += 1
            if p.held > D.HOLD_STEPS:
                p.keys = 0
        return p.keys

    # ---------------------------------------------------------------- one step
    def step(self, dt):
        self.t += dt
        self.steps += 1
        self.ai.step()
        for p in list(self.players.values()):
            if self._away(p):
                continue
            keys = self._keys(p)
            if p.tank is not None:
                p.cd, p.frozen, p.thaw = max(0.0, p.cd - dt), max(0.0, p.frozen - dt), max(0.0, p.thaw - dt)
                if p.frozen > 1e-9:
                    p.tank[3] = 0.0
                    continue
                p.tank[:] = drive.drive(self.map, *p.tank, keys, self.field.around(p.tank[0], p.tank[1]), D.ORB_SLOW if p.bag.get("orb") else 1.0)
                if p.cd <= 1e-9 and keys & (D.FIRE | D.ROCKET):
                    if keys & D.ROCKET and p.bag.get("rocket", 0) > 0:
                        self._fire(p, "rocket")
                    elif keys & D.FIRE and p.bag.get("laser", 0) > 0:
                        self._fire(p, "laser")
            elif p.foot is not None:
                p.foot[:] = drive.walk(self.map.sites[p.team], p.foot[0], p.foot[1], p.foot[2], keys)
                p.cell_t -= dt
                if p.cell_t <= 1e-9:
                    self._arrive(p)
        self._defend(dt)
        self._fly(dt)
        self._ground(dt)
        self._deaths()
        for team, c in list(self.cities.items()):
            for what, item in c.step(dt, self._out_there(team)):
                if what == "research":
                    self.emit("known", it=item, tm=team, own=1)
                elif item == "orb":
                    c.orb_hits = 0
                    self.emit("orb", tm=team, own=1)
            if c.orbable != c.told_orbable:
                c.told_orbable = c.orbable
                if c.orbable:
                    self.emit("orbable", tm=team, own=1)
            self._heal(c, dt)
        self._mayors()
        for t in self.teams.values():
            for n in t.tidy(self.t):
                q = self._by_n(n)
                if q:
                    q.asked, q.news = None, ["silent", ""]

    def _away(self, p):
        """Who is gone for a minute, or hasn't touched anything for ten, loses their place. True: skip them."""
        if p.gone_at is not None and self.t - p.gone_at >= D.GONE_SECONDS or p.kick_at is not None and self.t >= p.kick_at:
            self._remove(p)
            return True
        idle = self.t - p.active
        if p.pid not in self.bots and p.gone_at is None:
            if idle >= D.AWAY_SECONDS and p.kick_at is None:
                p.kick_at = self.t + 0.5  # their page hears it first
                self.emit("away", to=p.pid)
            elif idle >= D.AWAY_WARNING and not p.warned:
                p.warned = True
                self.emit("idle", to=p.pid)
        return False

    def _out_there(self, team):
        """How many of each limited item this city's people carry or have placed."""
        n = dict.fromkeys(D.EXIST, 0)
        for p in self._of(team):
            for i, k in p.bag.items():
                if i in n:
                    n[i] += k
        for q in self.field.things.values():
            if q.kind == "turret" and q.team == team:
                n[q.type] += 1
        return n

    def _heal(self, c, dt):
        hospitals = [b for b in c.buildings.values() if b.kind == "hospital" and b.housed]
        if hospitals:
            for p in self._of(c.team):
                if p.tank and p.hp < D.HEALTH and any(h.on_bay(p.tank[0], p.tank[1]) for h in hospitals):
                    p.hp = min(D.HEALTH, p.hp + D.HEAL * dt)

    def _mayors(self):
        """Settled once a step, after every death in it, so two at once can't leave a dead mayor."""
        for team, t in list(self.teams.items()):
            was = t.mayor
            if t.settle(self._members(team)):
                self.board_v += 1
                if t.mayor is None:
                    last = max((p for p in self._of(team) if p.hit_by), key=lambda p: p.deaths, default=None)
                    by = last and last.hit_by[1] and self._by_n(last.hit_by[0]) or None
                    points = round(self.cities[team].worth * D.WIPE_SHARE) if by and self._of(team) else 0
                    if points:
                        self._pay(by.team, points)
                    self._fall(team, "wiped" if self._of(team) else "left", by, points)
                elif was is not None:
                    self.emit("mayor", tm=team, n=t.mayor, own=1)

    # ---------------------------------------------------------------- shots
    def _shoot(self, x, y, a, reach, dmg, speed, team, by, src=None, aimed=None, kind=0):
        """`by`: the player number of who fired (0: a turret). The shot starts in the middle of the tank or turret, so a barrel
        pushed past a wall can't shoot over it."""
        ux, uy = math.cos(a), math.sin(a)
        rock = drive.rock_ahead(self.map, x, y, ux, uy, reach)
        far, what = self.field.ahead(x, y, ux, uy, rock, src)
        id_ = self.next_id()
        self.shots.append([id_, x, y, ux, uy, rock, 0.0, by, dmg, speed, team, src, aimed])
        self.emit("shot", i=id_, o=by, tm=team, st=what is not None or rock < reach, **({"w": kind} if kind else {}))
        self.fx[-1].update(x=round(x, 2), y=round(y, 2), a=round(a, 3), d=round(far, 2))

    def _fire(self, p, item):
        """Both are guns: they fire for as long as somebody has them. The bazooka is the better one (owner: "upgraded lasers")."""
        w = D.LASER if item == "laser" else D.ROCKETS
        p.cd = w["every"]
        self._shoot(p.tank[0], p.tank[1], p.tank[2], w["range"] + D.MUZZLE, w["dmg"], w["speed"], p.team, p.n, kind=1 if item == "laser" else 3)

    def _works(self, team, type_):
        c = self.cities.get(team)
        return c is not None and c.works(type_)

    def _tanks(self):
        return [(p.n, p.team, p.tank[0], p.tank[1], p.tank[3] * math.cos(p.tank[2]), p.tank[3] * math.sin(p.tank[2]))
                for p in self.players.values() if p.tank is not None]

    def _defend(self, dt):
        for q, a in self.field.turrets(dt, self.steps, self._tanks(), self._works):
            self._shoot(q.x, q.y, a, q.far, D.TURRET[q.type][0], D.TURRET_SPEED, q.team, 0, q.id, q.target, 2)

    def _fly(self, dt):
        keep = []
        for s in self.shots:
            i, x, y, ux, uy, far, flown, by, dmg, speed, team, src, aimed = s
            go = min(speed * dt + (D.MUZZLE if flown == 0 else 0.0), far - flown)
            at, what = self.field.ahead(x, y, ux, uy, go, src)
            hit = None
            for q in self.players.values():
                if q.tank is None or q.n == by:
                    continue
                t = first_touch(x, y, ux, uy, q.tank[0], q.tank[1], D.SHOT_HIT_R)
                if t is not None and t <= at:
                    hit, at = q, t
            own = self._hits_own(by)
            for b in self.field.things.values() if hit is None else ():  # what lies there is shot at too, but turrets leave traps alone
                if not b.w and (b.team != team and (by or b.kind == "bomb") or own):
                    t = first_touch(x, y, ux, uy, b.x, b.y, D.LIES_R)
                    if t is not None and t <= at and (b.team != team or flown + t > D.MUZZLE):  # not what its own tank stands on
                        what, at = b.id, t
            orb = None
            for c in self.cities.values() if hit is None else ():  # so does an orb on its bay
                b = c.find("factory", "orb") if c.team != team else None
                if b and b.stock:
                    t = first_touch(x, y, ux, uy, b.x + D.BUILD / 2, b.y + D.BUILD - D.BAY / 2, D.ORB_R)
                    if t is not None and t <= at:
                        orb, what, at = (c, b), b.id, t
            s[1], s[2], s[6] = x + ux * at, y + uy * at, flown + at
            if hit is not None:
                self._hurt(hit, dmg, by, team, aimed)
            elif orb is not None:
                if orb[0].hit_orb(orb[1]):
                    self.emit("orbgone", tm=orb[0].team, own=1)
                    self.emit("burst", th="orb", i=orb[1].id, x=orb[1].x + 3, y=orb[1].y + 5)
            elif what is not None:
                self._struck(what, dmg, team, by)
            if hit is not None or what is not None:
                self.emit("hit", i=i, **({} if hit is not None else {"r": 1}))
                self.fx[-1].update(x=round(s[1], 2), y=round(s[2], 2))
            elif s[6] < far - 1e-9:
                keep.append(s)
        self.shots = keep

    def _hits_own(self, by):
        """Do this player's shots damage their own team's things? A person's do (owner: all but "terrain and city center"). Turrets
        and bots don't take their own city apart by accident."""
        p = self._by_n(by) if by else None
        return p is not None and p.pid not in self.bots

    def _struck(self, id_, dmg, team, by):
        """A shot ended on something that stands or lies there. Only rock and command centres take no damage."""
        own = self._hits_own(by)
        q = self.field.things.get(id_)
        if q:
            if (q.team != team or own) and self.field.hurt(id_, dmg):
                self._burst(q)
            return
        for c in self.cities.values():
            b = c.buildings.get(id_)
            if b and b.kind != "centre" and (c.team != team or own):
                b.hp -= dmg
                if b.hp <= 0 or c.team != team and b.kind != "house" and not b.housed:  # without housing a rival's first hit is enough
                    self._ruin(c, id_, self._by_n(by), None if c.team == team else team)

    def _burst(self, q):
        self.emit("burst", th=q.kind, i=q.id)
        self.fx[-1].update(x=q.x, y=q.y)

    def _ruin(self, c, id_, by, raiders=None):
        """A building is gone, by a rival (`raiders`: their team) or by its own mayor."""
        b = c.buildings[id_]
        self.field.unblock(id_)
        item = c.lose(id_)
        self.emit("ruin", i=id_)
        self.fx[-1].update(x=b.x + 3, y=b.y + 3)
        if item:
            for p in self._of(c.team):
                p.bag.pop(item, None)
            self.emit("lost", it=item, tm=c.team, own=1)
        if raiders is not None and raiders in self.cities:
            self.cities[raiders].coins += D.RAID["building"]
            if by:
                by.razed += 1
                by.score += D.SCORE["building"]
                self.board_v += 1

    def _ground(self, dt):
        """Mines, DFGs and bombs."""
        def held(n):
            return self._by_n(n).thaw > 0
        for q, n in self.field.traps(self._tanks(), self._works, held):
            p = self._by_n(n)
            self._burst(q)
            if q.kind == "mine":
                owner = self.players.get(q.by)
                self._hurt(p, D.MINE_DMG, owner.n if owner else 0, q.team, None)
            else:
                p.frozen, p.thaw = D.FREEZE, D.FREEZE + D.FREEZE_FREE
        soft = [(b.id, c.team, (b.x, b.y, D.BUILD, D.BUILD), b.kind != "centre") for c in self.cities.values()
                for b in c.buildings.values()] if any(q.kind == "bomb" for q in self.field.things.values()) else []
        for q, ids in self.field.bombs(dt, soft):
            self._burst(q)
            for i in ids:
                if i in self.field.things:
                    self._burst(self.field.remove(i))
                    continue
                c = next(c for c in self.cities.values() if i in c.buildings)
                self._ruin(c, i, self.players.get(q.by), q.team)

    def _hurt(self, p, dmg, by, team, aimed=None):
        """`by`: who fired (0: a turret of `team`). When a turret shoots its own teammate, the rival it aimed at did it."""
        if p.hp <= 0 or p.tank is None:
            return
        p.hp -= dmg
        if p.hp <= 1e-9:
            p.hp = 0
            if not by and team == p.team and aimed is not None:
                by = aimed
                k = self._by_n(by)
                team = k.team if k else team
            p.hit_by = (by, team != p.team, team)

    def _deaths(self):
        """Everybody destroyed in this step, together."""
        for p in [p for p in self.players.values() if p.tank is not None and p.hp <= 0]:
            x, y, a, _ = p.tank
            by, rival, team = p.hit_by
            p.tank, p.bag, p.queue, p.frozen = None, {}, deque(), 0.0
            bx, by_, bw, bh = drive.cell_box(self.map.sites[p.team])
            p.foot = [bx + bw / 2, by_ + bh / 2, math.pi / 2, 0.0]
            p.cell_t = D.CELL_SECONDS
            p.deaths += 1
            k = self._by_n(by) if by else None
            if rival:
                if k:
                    k.kills += 1
                    if self.t - k.beat.get(p.n, -D.SAME_VICTIM) >= D.SAME_VICTIM:
                        k.score += D.SCORE["bot" if p.pid in self.bots else "kill"]
                        k.beat[p.n] = self.t
                if team in self.cities:
                    self.cities[team].coins += D.RAID["kill"]
            self.board_v += 1
            self.emit("boom", o=p.n, tm=p.team)
            self.fx[-1].update(x=round(x, 2), y=round(y, 2), a=round(a, 3))
            # who did it, for the message logs of both teams; no place in it. by 0: a turret or mine of team `bt`
            self.emit("kill", v=p.n, by=k.n if k else 0, bt=team, tm=p.team)
            for q in self.players.values():
                if q.team in (p.team, team):
                    for o in (p, k):
                        self._meet(q, o)

    # ---------------------------------------------------------------- what a page is told
    def _eye(self, pid):
        p = self.players.get(pid)
        q = p and (p.tank or p.foot)
        if not q:
            return None
        return q[0], q[1], p.wide / 2 + D.VIEW_PAD, p.high / 2 + D.VIEW_PAD

    @staticmethod
    def _sees(eye, x, y, r=0.0):
        return eye is not None and abs(x - eye[0]) <= eye[2] + r and abs(y - eye[1]) <= eye[3] + r

    def fx_visible(self, pid, e):
        p = self.players.get(pid)
        if p is None or "to" in e:
            return p is not None
        if e.get("own") and e["tm"] != p.team:
            return False
        if e["k"] in ("kill", "fell"):  # you learn of other cities by going there (owner): only what your own team did or suffered
            return p.team >= 0 and p.team in (e["tm"], e["bt"])
        if "x" not in e:
            return True
        eye = self._eye(pid)
        return self._sees(eye, e["x"], e["y"]) or e["k"] == "shot" and self._sees(
            eye, e["x"] + math.cos(e["a"]) * e["d"], e["y"] + math.sin(e["a"]) * e["d"])

    def _rows(self, me, eye):
        """What stands or lies on this player's screen: id -> row. Rivals' hidden things are left out entirely."""
        out = {}
        for c in self.cities.values():
            for b in c.buildings.values():
                if self._sees(eye, b.x + 3, b.y + 3, 4):
                    out[b.id] = [b.id, "b", KINDS.index(b.kind), D.ITEMS.index(b.item) if b.item else -1, b.x, b.y, c.team,
                                 (1 if b.housed else 0) | (2 if b.done else 0) | 4 * min(2, int(3 * (1 - b.hp / D.BUILDING_HP))), b.stock]
        for q in self.field.things.values():
            if not self._sees(eye, q.x, q.y, 2):
                continue
            mine = q.team == me.team
            if not mine and (q.kind in ("mine", "dfg") or q.type == "sleeper" and q.shown <= 0):
                continue
            row = out[q.id] = [q.id, q.kind[0], q.x, q.y, q.team]
            if q.kind == "turret":
                full = D.TURRET[q.type][1]
                row += [D.TURRETS.index(q.type), 1 if self._works(q.team, q.type) else 0, q.target or 0, min(2, int(3 * (1 - q.hp / full)))]
            elif q.kind == "wall":
                row += [q.w, q.h, min(2, int(3 * (1 - q.hp / D.WALL_HP)))]
            elif q.kind in ("mine", "dfg"):
                row += [1 if self._works(q.team, q.type) else 0]
        return out

    def _own_city(self, c, t):
        """What a city's own people know of it, wherever they are."""
        return {"inc": round(c.income, 1), "known": sorted(D.ITEMS.index(i) for i in c.known), "orbable": c.orbable, "succ": t.successor or 0,
                "off": sorted(D.ITEMS.index(i) for i in c.off), "asks": [[a[0], q.name] for a in t.asks if (q := self._by_n(a[0]))],
                "bots": t.bots_ok, "b": [[b.id, KINDS.index(b.kind), D.ITEMS.index(b.item) if b.item else -1, b.x, b.y,
                                          (1 if b.housed else 0) | (2 if b.done else 0),
                                          int(10 * b.work / research_seconds(b.item)) if b.kind == "research" else 0] for b in c.buildings.values()]}

    @staticmethod
    def _board_row(p):
        return [p.n, p.name, p.team, p.kills, p.deaths, 1 if p.gone_at is None else 0, p.score]

    @staticmethod
    def _meet(me, p):
        """This rival was on their screen, or fought them: their page may know the name now, and nothing more."""
        if p is not None and p.team != me.team and p.team >= 0 and me.met.get(p.n) != (r := [p.n, p.name, p.team, 0, 0, 1, 0]):
            me.met[p.n] = r
            me.met_new = True

    def view(self, pid, since=None):
        me = self.players.get(pid)
        out = {"t": self.steps, "bv": self.board_v}
        if me is None:  # nobody watches: it would show places no player of yours is
            return {**out, "board": [], "teams": []}
        if since is None:
            me.told, me.told_city = {}, None
        eye = self._eye(pid)
        if eye is None:  # the main menu: nothing of the map
            if since != self.board_v:  # to choose from: who is where, and no scores
                out["board"] = [self._board_row(p) if p is me else [p.n, p.name, p.team, 0, 0, 1, 0] for p in self.players.values()]
                out["teams"] = [[t.team, t.mayor or 0] for t in self.teams.values()]
            me.met = {}
            out["menu"] = {"n": me.n, "asked": -1 if me.asked is None else me.asked, "news": me.news}
            return out
        q = me.tank or me.foot
        c, t = self.cities[me.team], self.teams[me.team]
        out["me"] = {"n": me.n, "ack": me.ack, "x": round(q[0], 4), "y": round(q[1], 4), "a": round(q[2], 5),
                     "v": round(q[3], 3), "hp": math.ceil(me.hp), "cd": round(me.cd, 3), "coins": int(c.coins),
                     **({"cell": r1(max(0.0, me.cell_t))} if me.foot else {}), **({"fz": r1(me.frozen)} if me.frozen else {}),
                     **({"bag": {i: k for i, k in me.bag.items() if k}} if any(me.bag.values()) else {})}
        rows = self._rows(me, eye)
        new = [r for i, r in rows.items() if me.told.get(i) != r]
        gone = [i for i in me.told if i not in rows]
        me.told = rows
        if new:
            out["th"] = new
        if gone:
            out["un"] = gone
        own = self._own_city(c, t)
        if own != me.told_city:
            out["own"] = me.told_city = own
        tanks, feet = [], []
        for p in self.players.values():
            if p is me:
                continue
            for q, to in ((p.tank, tanks), (p.foot, feet)):
                if q is not None and self._sees(eye, q[0], q[1]):
                    self._meet(me, p)
                    to.append([p.n, round(q[0], 2), round(q[1], 2), round(q[2], 3), round(q[3], 1), *([f] if (f := (1 if p.frozen else 0) | (2 if p.tank and p.bag.get("orb") else 0)) else [])])
        out["tanks"], out["feet"] = tanks, feet
        if since != self.board_v or me.met_new:  # your own team, and the names of the rivals you have come across
            me.met_new = False
            out["board"] = [self._board_row(p) for p in self._of(me.team)] + [r for r in me.met.values() if (q := self._by_n(r[0])) and q.team != me.team]
            out["teams"] = [[t.team, t.mayor or 0]]
        points = [[r.team, round(math.atan2(r.site[1] - eye[1], r.site[0] - eye[0]), 2)] for r in self.cities.values()
                  if r is not c and r.orbable and not self._sees((*eye[:2], me.wide / 2, me.high / 2), *r.site[:2])]
        if points:  # the way to every rival city an orb can destroy: a direction, never a place
            out["to"] = points
        out["team"] = [[p.n, round(q[0]), round(q[1])] for p in self.players.values()  # for the minimap
                       if p is not me and p.team == me.team and (q := p.tank or p.foot)]
        return out

    def static(self):
        return {"sites": self.map.sites, "teams": list(D.TEAMS), "viewArea": D.VIEW_AREA, "aspect": [D.ASPECT_MIN, D.ASPECT_MAX], "cell": D.CELL,
                "cellSeconds": D.CELL_SECONDS, "health": D.HEALTH, "muzzle": D.MUZZLE,
                "laser": {k: D.LASER[k] for k in ("every", "range", "speed")}, "rocket": {k: D.ROCKETS[k] for k in ("every", "range", "speed")}, "orbSlow": D.ORB_SLOW, "turret": {"range": D.TURRET_RANGE, "speed": D.TURRET_SPEED},
                "perCity": D.PER_CITY, "items": list(D.ITEMS), "soon": [], "kinds": list(KINDS), "needs": D.NEEDS, "carry": D.CARRY, "cost": D.COST,
                "orbCost": D.ORB_COST, "reach": D.REACH, "grid": D.GRID, "houseRange": D.HOUSE_RANGE, "upkeep": D.UPKEEP, "earns": D.EARNS,
                "houses": D.HOUSES_PER_BUILDING, "turretNear": D.TURRET_NEAR,
                "orbable": D.ORBABLE,
                "limits": {"wall": D.WALLS_MAX, "mine": D.MINES_MAX, "dfg": D.DFGS_MAX, "house": D.HOUSES_MAX}}


def view_box(aspect) -> tuple:
    """How wide and high a window of this shape (width / height) shows the map, in tiles."""
    a = min(D.ASPECT_MAX, max(D.ASPECT_MIN, aspect))
    return math.sqrt(D.VIEW_AREA * a), math.sqrt(D.VIEW_AREA / a)


def first_touch(x, y, ux, uy, cx, cy, r):
    """How far along its line (a unit heading) a point first comes within r of (cx, cy); None if never ahead of it."""
    fx, fy = x - cx, y - cy
    c = fx * fx + fy * fy - r * r
    if c <= 0:
        return 0.0
    b = fx * ux + fy * uy
    disc = b * b - c
    if b >= 0 or disc < 0:
        return None
    return -b - math.sqrt(disc)
