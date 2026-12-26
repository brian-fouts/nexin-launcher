"""Nexin Nebula: 2 to 4 teams, always 12 ships, one station in the middle of a map without edges (rules and Balance v1:
docs/arcade/nexin-nebula.md; technical requirements, quoted by number here: docs/tech/nexin-nebula.md).

Files: nebula_data.py has every number and the release switches, nebula_math.py every formula, nebula_wrap.py the
map's geometry, nebula_station.py the station, nebula_bots.py the bots' brains; this one has the ships, the shots, the
gold, who flies what, and what each player may know.

Ships are 12 fixed slots (`Ship.i`; team = i // ships per team), apart from the people: a slot is a SEAT, and in it sits a
person or a bot, each with a ship and a record of their own (J9). No bot ever flies, buys or decides anything for a person
(owner, a hard rule in CLAUDE.md): whoever is idle or gone has a ship nobody flies, and once they are really gone it
leaves the match with them. `names` holds the people who have a seat.

One tick (`step`): bots decide and controls are read -> ships move -> shots in the air move and hit -> guns fire ->
the station's guns, repairs, capture -> gold -> is it over? A new shot first moves in the next tick."""
import math
import random

from . import nebula_bots as bots
from . import nebula_data as D
from . import nebula_math as M
from .base import BaseGame, clamp, num
from .nebula_station import ORB, Station
from .nebula_wrap import diff, hit, norm, wire

DOCKED, FLYING, DEAD = "docked", "flying", "dead"
SEQ_MAX = 2 ** 31
NEVER = -1e9
LIFE_BUCKETS = (10, 20, 30, 45, 60, 90, 120, 180, 300, 600)
ON_TARGET = (30, 180)  # s: the owner's "30 seconds to 3 minutes"


def number(v, lo: float, hi: float, default: float = 0.0) -> float:
    try:
        return num(v, default, lo, hi)
    except OverflowError:  # a whole number too big for a float
        return default


def whole(v) -> int | None:
    """A whole number in 0..2^31, or None (S1)."""
    return v if isinstance(v, int) and not isinstance(v, bool) and 0 <= v < SEQ_MAX else None


def limit(v, rule: dict) -> int:
    """A lobby number exactly as the host typed it, kept in the range the form shows; anything else is the default (S8)."""
    n = number(v, -1e9, 1e9, math.nan) if not isinstance(v, bool) else math.nan
    if math.isnan(n):
        return rule["default"]
    return int(clamp(math.floor(n + 0.5), rule["min"], rule["max"]))


def settings_ok(raw) -> dict:
    s = raw if isinstance(raw, dict) else {}
    teams = s.get("teams")
    try:
        teams = int(teams) if not isinstance(teams, (bool, float)) else teams
    except (TypeError, ValueError):
        teams = None
    skill = s.get("bot_skill")
    return {"teams": int(teams) if teams in D.TEAM_COUNTS and not isinstance(teams, bool) else D.TEAM_COUNTS[0],
            "kill_limit": limit(s.get("kill_limit"), D.KILL_LIMIT), "minutes": limit(s.get("time_limit"), D.MINUTES),
            "bot_skill": skill if isinstance(skill, str) and skill in D.BOT_SKILL else "normal"}


class Shot:
    __slots__ = ("id", "w", "team", "i", "who", "x", "y", "ux", "uy", "speed", "dmg", "r", "blast", "left", "through",
                 "done", "seq")


class Ship:
    """A slot: the ship, its pilot's record and the controls."""

    def __init__(self, i: int, team: int, place: int, bot_name: str, rng: random.Random):
        self.i, self.team, self.place, self.bot_name, self.rng = i, team, place, bot_name, rng
        # whose it is: a person (`pid`; `here` = connected, else for D.RELOAD seconds more), or a bot (None)
        self.pid: str | None = None
        self.here = False
        self.left_at = NEVER
        self.quits = False  # they said that they go, so nothing waits for them
        self.ready = False  # its pilot pressed thrust while the docks were still shut at the start
        self.life = 0  # changes with every new ship (N5)
        self.x = self.y = self.vx = self.vy = 0.0
        self.px = self.py = self.dx = self.dy = 0.0  # this tick: where it was and how it moved
        self.aspect, self.aspect_at = D.ASPECT_DEFAULT, NEVER
        self.station: dict | None = None  # the station as this seat last saw it (V4)
        self.fresh()
        self.let_go()
        self.brain = bots.Brain()

    # -------------------------------------------------------------------- the pilot's record
    RECORD = ("who", "gold", "cls", "owned", "upgraded", "paid", "parts", "kills", "deaths", "assists", "captures", "streak",
              "survived", "station", "wait")

    def fresh(self, who: int = 0, gold: float = 0.0) -> None:
        self.who = who  # names the pilot's record in kills, assists and the station's damage
        self.gold = gold
        self.cls = D.START_CLASS
        self.owned = {D.START_CLASS}
        self.upgraded: set = set()  # classes whose upgraded gun is bought
        self.paid: dict = {}  # hull or better gun -> gold paid in towards it, never given back
        self.parts = {p: 0 for p in D.PARTS}
        self.kills = self.deaths = self.assists = self.captures = self.streak = 0
        self.survived = 0.0  # since launch, without the time inside the home ring; until a death
        self.wait = 0.0  # s they stay out after coming back
        self.refit()

    @property
    def bot(self) -> bool:
        """A bot sits here, with its own ship."""
        return self.pid is None

    def saved(self) -> dict:
        return {"team": self.team, **{k: getattr(self, k) for k in self.RECORD}}

    def load(self, rec: dict) -> None:
        for k in self.RECORD:
            setattr(self, k, rec[k])
        self.refit()

    def refit(self) -> None:
        """Everything that follows from the class and its parts."""
        c, e = D.CLASSES[self.cls], self.parts["engine"]
        self.r, self.hull_max = c["r"], float(c["hull"])
        self.gun = c["guns"][self.cls in self.upgraded]
        self.thrust, self.top = M.thrust_of(self.cls, e), M.top_of(self.cls, e)
        self.shield_max = M.shield_of(self.cls, self.parts["shield"])

    # -------------------------------------------------------------------- the controls
    def let_go(self) -> None:
        """Nobody holds a key, and a gun that was charging isn't any more."""
        self.mx = self.my = 0.0
        self.fire = False
        self.click_at = NEVER
        self.charge = 0.0

    def new_page(self, t: float) -> None:
        """A browser connected: its numbers start again."""
        self.seq, self.at, self.press = -1, 0, 0
        self.last_input: tuple | None = None
        # thrust launches it: its thrust keys have been up since the ship docked. A page only sends keys pressed on it, so
        # whatever a new page holds was pressed for this ship
        self.loose = True
        self.go = 0  # and it counts its presses from none again
        self.msg_at = t
        self.quits = False

    # -------------------------------------------------------------------- one life
    def place_at(self, x: float, y: float) -> None:
        self.life += 1
        self.loose = self.last_input is None or not (self.last_input[0] or self.last_input[1])
        self.go, self.go_at = 0, NEVER  # thrust presses its page made for this ship, and when the last one came
        self.state, self.x, self.y, self.vx, self.vy = DOCKED, x, y, 0.0, 0.0
        self.px, self.py, self.dx, self.dy = x, y, 0.0, 0.0
        self.hull, self.shield = self.hull_max, self.shield_max
        self.ring: int | None = self.team
        self.clock = 0.0  # since launch
        self.cut = False  # its pilot changed: not a life to measure (L1)
        self.hit_at = self.protected_until = self.swap_at = NEVER
        self.hits: dict = {}  # who -> (when, slot, team, gun): the ships that hit it
        self.arm_hit: tuple | None = None  # (when, team)
        self.cd = 0.0
        self.run: tuple | None = None  # the needle gun's hits in a row: (slot, life, hits)
        self.heat: tuple | None = None  # the focusing beam: (slot, life, seconds)
        self.beam: tuple | None = None
        self.charge = 0.0
        self.respawn_at = 0.0
        self.killer: tuple | None = None

    @property
    def alive(self) -> bool:
        return self.state != DEAD


class Game(BaseGame):
    TICK = 30
    SEND_EVERY = 2
    LOG_ABANDONED = True  # L5
    LOADING_KEYS = True
    view_since = True  # the scoreboard goes out only when it changed
    BOT_NAMES = ["Vega", "Rigel", "Altair", "Deneb", "Mira", "Capella", "Sirius", "Antares", "Pollux", "Castor", "Spica",
                 "Bellatrix"]

    def __init__(self, settings: dict, rng: random.Random | None = None):
        super().__init__(settings, rng)
        s = settings_ok(self.settings)
        self.nteams, self.kill_limit, self.minutes, self.skill = s["teams"], s["kill_limit"], s["minutes"], s["bot_skill"]
        self.on = dict(D.SWITCHES)
        self.garage = bool(self.on["garage"])
        self.classes = [c for c in D.CLASSES if D.class_on(c, self.on)]  # in the order the page has them (D.front)
        self.per_team = D.SHIPS // self.nteams
        angles = list(D.DOCK_ANGLES[self.nteams])
        if self.nteams == 3:  # no place for three docks is quite as good as the others: chance deals them
            self.rng.shuffle(angles)
        self.docks = D.docks(self.nteams, angles)  # one per team: whatever needs a team's dock takes it from here
        self.station = Station(self.nteams, angles)
        self.ships = [Ship(i, i // self.per_team, i % self.per_team, self.BOT_NAMES[i], random.Random(self.rng.random()))
                      for i in range(D.SHIPS)]
        self.shots: list = []
        self.score = [0] * self.nteams
        self.saved: dict = {}  # pid -> record of someone who left the match
        self.repeats: dict = {}  # (killer, victim) -> times of those kills
        self.begun = False
        self.opened = False  # the docks: shut until every pilot is ready (_shut)
        self.held = 0.0  # s they were, or are, shut. The match itself (`t`) starts when they open
        self.first: float | None = None  # of those seconds: when the first pilot was ready
        self.tick = 0
        self.winner: int | None = None
        self.lives_ended: list = []  # for the metrics (metrics.observe_lives)
        self.lives: dict = {}  # (class, pilot) -> seconds of each full life
        self.cuts = {"match_end": 0, "pilot_change": 0}
        self._shot_id = self._who = 0
        self._near: list | None = None  # who has whom on screen this tick (T5)
        self._board: list = []
        self._bounties: list = []
        self._bounties_at = -1  # the whole second they were read at
        self._board_ver = 0
        for s in self.ships:
            s.fresh(self._new_who(), self._start_gold())
            s.new_page(0.0)
            s.station = self.station.look()
            self._dock(s)
            self.bots.add(self._bot_id(s))

    def _new_who(self) -> int:
        self._who += 1
        return self._who

    def _start_gold(self) -> float:
        return M.catch_up(self.t) if self.garage else 0.0

    @staticmethod
    def _bot_id(s: Ship) -> str:
        return f"ship-{s.i}"

    # ================================================================================================ people (J)
    def add_player(self, pid: str, name: str) -> bool:
        """Before the start: remember them (they get a ship at the start, if they came). After it: a ship now."""
        if self.result:
            return False
        if pid not in self.names:
            if self.begun:
                s = self._slot_for(pid)
                if s is None:
                    return False
                self.names[pid] = name
                self._take(s, pid)
            elif len(self.names) >= D.SHIPS:
                return False
        self.names[pid] = name
        self.connected[pid] = True
        return True

    def add_bot(self, *_):
        return None  # every slot without a person has a bot already

    def ship_of(self, pid) -> Ship | None:
        return next((s for s in self.ships if s.pid == pid), None) if pid is not None and pid in self.names else None

    def begin(self) -> None:
        self.begun = True
        for pid in list(self.names):  # J10: whoever isn't here yet drops in later, as anyone else
            if self.connected.get(pid) and (s := self._slot_for(pid)):
                self._take(s, pid)
            else:
                del self.names[pid]

    def _slot_for(self, pid: str) -> Ship | None:
        """The owner's rule: the team with the fewest people, then the fewest kills, then chance. Someone who was here
        before goes back to their team while a bot has a seat there. Only when no bot has one, the seat of whoever is gone
        longest, a few seconds at most (J9)."""
        free = [[s for s in self.ships if s.team == t and s.bot] for t in range(self.nteams)]
        if not any(free):
            free = [[s for s in self.ships if s.team == t and not s.here] for t in range(self.nteams)]
        open_ = [t for t in range(self.nteams) if free[t]]
        if not open_:
            return None
        old = self.saved.get(pid)
        if old and free[old["team"]]:
            team = old["team"]
        else:
            rank = {t: (self.per_team - len(free[t]), self.score[t]) for t in open_}
            best = min(rank.values())
            team = self.rng.choice([t for t in open_ if rank[t] == best])
        return min(free[team], key=lambda s: (s.left_at if s.pid else NEVER, s.place))

    def _take(self, s: Ship, pid: str) -> None:
        """A person sits down here. The bot goes with its own ship and all it had; theirs waits in the dock."""
        if s.pid is not None:
            self._leave(s)
        self._sit(s, pid, self.saved.pop(pid, None))
        s.here, s.ready = True, False

    def _leave(self, s: Ship) -> None:
        """This person is gone, and their ship with them: no kill, no bounty, nothing for anyone. What they have waits for
        them, and nobody touches it. Gone within seconds of a hit counts as a death, so nobody saves gold by leaving. No time
        either: a respawn goes on when they are back, and whoever left in flight waits as long as after a death."""
        s.wait = {DEAD: max(0.0, s.respawn_at - self.t), FLYING: D.RESPAWN}.get(s.state, 0.0)
        if s.state == FLYING and s.hit_at >= s.left_at - D.KILL_CREDIT:
            s.deaths, s.streak, s.survived = s.deaths + 1, 0, 0.0
            s.gold *= D.DEATH_KEEP
        self.saved[s.pid] = s.saved()
        while len(self.saved) > D.SAVED_MAX:
            del self.saved[next(iter(self.saved))]
        self.names.pop(s.pid, None)
        self.connected.pop(s.pid, None)
        self._sit(s, None)

    def _sit(self, s: Ship, pid: str | None, rec: dict | None = None) -> None:
        """Another pilot in this seat, with a ship of their own in the dock: their saved one, or a bare Scout."""
        self._cut(s, "pilot_change")
        s.pid, s.here = pid, False
        if rec:
            s.load(rec)
        else:
            s.fresh(self._new_who(), self._start_gold())
            # they haven't seen the station: known at the start, or if it is their own team's
            known = self.t == 0 or self.station.owner == s.team
            s.station = self.station.look() if known else None
        s.new_page(self.t)
        s.let_go()
        s.brain = bots.Brain()
        self._dock(s)
        if s.wait > 0:  # as after a death: the page counts it down, then their ship is in the dock
            s.state, s.respawn_at, s.wait = DEAD, self.t + s.wait, 0.0
            s.hull = s.shield = 0.0
        self._bounties_at = -1
        (self.bots.add if pid is None else self.bots.discard)(self._bot_id(s))

    def _empty_seats(self) -> None:
        """Whoever has been gone for longer than a reload takes leaves the match; a new bot sits down there."""
        for s in self.ships:
            if s.pid is not None and not s.here and self.t - s.left_at >= D.RELOAD - 1e-9:
                self._leave(s)

    def set_connected(self, pid: str, connected: bool) -> None:
        self.connected[pid] = connected
        s = self.ship_of(pid) if self.begun else None
        if s is None:
            return
        if connected:
            was, go, s.here = s.here, s.go, True
            s.new_page(self.t)
            if was:
                s.go = go  # a second tab: the first one still sends its count, which is no new press
            if not was and s.state == DOCKED:
                self._face_station(s)  # a page without a mouse launches where it points
        elif s.here:
            s.here, s.left_at = False, self.t
            s.let_go()
            if s.quits and not self.result:
                self._leave(s)

    def _cut(self, s: Ship, reason: str) -> None:
        if s.state == FLYING and not s.cut:
            s.cut = True
            self.cuts[reason] += 1
            self.lives_ended.append((reason,))

    # ================================================================================================ input (S)
    def command(self, pid: str, msg: dict) -> None:
        s = self.ship_of(pid)
        if s is None or self.result or not isinstance(msg, dict):
            return
        act = msg.get("act")
        if act is not None:
            s.msg_at = self.t
            s.quits = act == "leave"  # the page's Launcher link: the line goes next
            if act == "buy":
                self.buy(s, msg.get("item"))
            elif act == "pay":
                self.pay(s, msg.get("item"))
            elif act == "swap":
                self.swap(s, msg.get("cls"))
            return
        seq = whole(msg.get("seq"))
        if seq is not None:
            if seq <= s.seq:
                return
            s.seq, s.at = seq, 0
        mx, my = number(msg.get("mx"), -1, 1), number(msg.get("my"), -1, 1)
        n = math.hypot(mx, my)
        if n > 1:
            mx, my = mx / n, my / n
        aim = math.remainder(number(msg.get("aim"), -1e6, 1e6, s.aim), math.tau)
        dist = number(msg.get("dist"), 0, D.RANGE_MAX, D.RANGE_MAX)
        fire = msg.get("fire") is True or msg.get("fire") == 1
        press = whole(msg.get("press"))
        clicked = press is not None and press > s.press
        if clicked:
            s.press = press
        if "aspect" in msg:
            a = number(msg["aspect"], D.ASPECT_MIN, D.ASPECT_MAX, s.aspect)
            if a != s.aspect and self.t - s.aspect_at >= D.ASPECT_LATCH:
                s.aspect, s.aspect_at = a, self.t
                self._near = None
        s.msg_at = self.t
        now = (mx, my, aim, dist, fire, s.press)
        s.last_input = now
        s.quits = False
        # a key that was down when the ship docked doesn't launch it: it must come up first. `life`: the ship on the page's
        # screen, so a key pressed for the last one, its message still on the way, is no fresh press either. (A page of
        # release 1 doesn't say; the other half holds for it too.)
        if not (mx or my):
            s.loose = True
        elif "life" in msg and msg["life"] != s.life:
            s.loose = False
        # `go`: how often thrust was pressed for this ship. In every message, so a press counts whichever message arrives,
        # and also when the key is up again by then
        go = whole(msg.get("go"))
        fresh = go is not None and go > s.go and msg.get("life") == s.life
        if fresh:
            s.go, s.loose = go, True
            if s.state == DOCKED:
                s.go_at = self.t
        s.mx, s.my, s.aim, s.dist, s.fire = mx, my, aim, dist, fire
        if not self.opened and (mx or my or fresh) and s.loose:
            s.ready = True
        if clicked:
            s.click_at = self.t

    # ------------------------------------------------------------------------------ the shop (S2, S4)
    def can_shop(self, s: Ship) -> bool:
        """The one answer for the rule and for the view."""
        return self.garage and not self.result and s.state != DEAD and self._docked(s)

    def _docked(self, s: Ship) -> bool:
        """In your own dock's ring, or on the station while your team holds it and it is quiet."""
        if s.state == DOCKED or s.ring == s.team:
            return True
        return s.state == FLYING and self.station.holder == s.team and self.station.on_deck(s.x, s.y) and \
            self.station.quiet(self.t)

    def offer(self, s: Ship, item) -> int | None:
        """What is left to pay for this item if this ship may buy it now, else None."""
        if not isinstance(item, str) or not self.can_shop(s):
            return None
        if item in D.CLASSES:
            return D.CLASSES[item]["price"] - s.paid.get(item, 0) if D.class_on(item, self.on) and item not in s.owned else None
        if item in D.WEAPONS:
            for cls in s.owned:
                if item == D.CLASSES[cls]["guns"][1] and cls not in s.upgraded:
                    return D.WEAPONS[item]["price"] - s.paid.get(item, 0)
            return None
        part = item[:-1]
        if part in D.PARTS and s.parts[part] < D.PART_STEPS and item == f"{part}{s.parts[part] + 1}":
            return D.PART_PRICES[s.parts[part]]
        return None

    def buy(self, s: Ship, item) -> bool:
        price = self.offer(s, item)
        if price is None or s.gold < price:
            return False
        s.gold -= price
        s.paid.pop(item, None)
        if item in D.CLASSES:
            s.owned.add(item)
            self._fit(s, item)
        elif item in D.WEAPONS:
            s.upgraded.add(next(c for c in s.owned if D.CLASSES[c]["guns"][1] == item))
            self._fit(s, s.cls)
        else:
            s.parts[item[:-1]] += 1
            had = s.shield_max
            s.refit()
            s.shield += s.shield_max - had
        if s.here:
            self.emit("bought", to=s.pid, item=item)
        return True

    def pay(self, s: Ship, item) -> bool:
        """Release 3: all the gold it carries towards a hull or its better gun. It is spent: death doesn't halve it, and it
        stays with that item. With enough of it, the item is bought."""
        left = self.offer(s, item) if self.on["hulls"] else None
        if left is None or item not in D.CLASSES and item not in D.WEAPONS:
            return False
        if s.gold >= left:
            return self.buy(s, item)
        gold = int(s.gold)
        if gold < 1:
            return False
        s.gold -= gold
        s.paid[item] = s.paid.get(item, 0) + gold
        if s.here:
            self.emit("bought", to=s.pid, item=item, paid=gold)
        return True

    def swap(self, s: Ship, cls) -> bool:
        if not isinstance(cls, str) or cls not in s.owned or cls == s.cls or not self.can_shop(s) or \
                self.t - s.swap_at < D.SWAP_GAP:
            return False
        s.swap_at = self.t
        self._fit(s, cls)
        return True

    @staticmethod
    def _fit(s: Ship, cls: str) -> None:
        """Another hull or gun: the health share, the reload and the shield and repair timers stay; a charge is lost."""
        hull = s.hull / s.hull_max
        shield = s.shield / s.shield_max if s.shield_max else 0.0
        gun = s.gun
        s.cls = cls
        s.refit()
        s.hull, s.shield = hull * s.hull_max, shield * s.shield_max
        if s.gun != gun:
            s.charge, s.run, s.heat = 0.0, None, None

    # ================================================================================================ the tick
    def step(self, dt: float) -> None:
        if self.result or not self.opened and self._shut(dt):
            return
        self.t += dt
        self.tick += 1
        self._near = None
        self._empty_seats()
        for s in self.ships:
            self._controls(s)
        for s in self.ships:
            self._fly(s, dt)
        self._near = None  # who sees whom is read again after everyone moved
        self._move_shots(dt)
        for s in self.ships:
            if s.state == FLYING:
                self._shoot(s, dt)
        self._arm_guns(dt)
        self._station(dt)
        if self.garage:
            pay = [D.INCOME + (D.HOLD_INCOME if self.station.holder == t else 0.0) + M.behind_gold(self.score, t, self.on["hulls"])
                   for t in range(self.nteams)]
            for s in self.ships:
                s.gold += pay[s.team] * dt
        self._see_station()
        self._over()

    def _missing(self) -> list:
        """The people the shut docks wait for: here, or gone a moment ago (a reload), and not ready."""
        return [s for s in self.ships if s.pid is not None and not s.ready]

    def _opens_in(self) -> float:
        most = D.DOCKS_MOST if self.first is None else min(D.DOCKS_MOST, self.first + D.DOCKS_AFTER_FIRST)
        return max(0.0, most - self.held)

    def _shut(self, dt: float) -> bool:
        """The docks open together, once: when everybody is ready, some seconds after the first one is, or after a minute. With
        nobody to wait for they open at once. Until then the match hasn't begun: no clock, no gold, no bot moves, and
        nothing of the station changes; only what people do is timed (a quiet line, a reload, a swap, a tap)."""
        self._empty_seats()
        missing = self._missing()
        if self.first is None and any(s.ready for s in self.ships):
            self.first = self.held
        if not missing or self._opens_in() <= 1e-9:
            self.opened = True
            return False
        self.held += dt
        for s in self.ships:
            s.msg_at, s.left_at = s.msg_at - dt, s.left_at - dt
            s.swap_at, s.aspect_at, s.go_at = s.swap_at - dt, s.aspect_at - dt, s.go_at - dt
            self._person(s)
        self._near = None
        return True

    def _controls(self, s: Ship) -> None:
        self._person(s)
        if s.bot:
            self._bot(s)

    def _person(self, s: Ship) -> None:
        s.at += 1
        if not s.bot and self.t - s.msg_at > D.INPUT_STALE:  # the line went quiet: nothing is held, nothing goes off
            s.mx = s.my = s.charge = 0.0
            s.fire = False

    def _bot(self, s: Ship) -> None:
        """T5: a bot decides every 6 ticks, two bots a tick at most; in between it only steers and aims. (metrics.BotTimer
        times this method, T6.)"""
        if self.tick % D.BOT_THINK == s.i % D.BOT_THINK:
            bots.think(self, s)
        bots.drive(self, s)

    # ------------------------------------------------------------------------------ flight and docks
    def _dock(self, s: Ship) -> None:
        x, y = self.docks[s.team]
        side = (s.place + 1) // 2 * (1 if s.place % 2 else -1)  # the first in front of the open side, the next beside it
        a = math.atan2(diff(y, D.STATION_Y), diff(x, D.STATION_X)) + math.tau * side / self.per_team
        s.place_at(norm(x + D.DOCK_PARK_R * math.cos(a)), norm(y + D.DOCK_PARK_R * math.sin(a)))
        self._face_station(s)
        s.dist = D.RANGE_MAX
        self._near = None

    def _face_station(self, s: Ship) -> None:
        """As every ship in its dock starts."""
        x, y = self.docks[s.team]
        s.aim = math.atan2(diff(y, D.STATION_Y), diff(x, D.STATION_X))

    def ring_at(self, x: float, y: float) -> int | None:
        for t, (dx, dy) in enumerate(self.docks):
            if diff(dx, x) ** 2 + diff(dy, y) ** 2 <= D.DOCK_R ** 2:
                return t
        return None

    def _fly(self, s: Ship, dt: float) -> None:
        s.px, s.py, s.dx, s.dy = s.x, s.y, 0.0, 0.0
        if s.state == DEAD:
            if self.t >= s.respawn_at:
                self._dock(s)
            return
        if s.state == DOCKED:
            tapped = self.t - s.go_at <= D.PRESS_BUFFER
            if s.mx == 0 and s.my == 0 and not tapped or not self._may_launch(s):
                self._mend(s, dt)
                return
            s.state = FLYING  # the first thrust launches you, at full speed where you aim
            s.vx, s.vy = s.top * math.cos(s.aim), s.top * math.sin(s.aim)
        else:
            s.vx, s.vy = M.fly(s.vx, s.vy, s.mx, s.my, s.thrust, s.top, dt)
        s.dx, s.dy = s.vx * dt, s.vy * dt
        s.x, s.y = norm(s.x + s.dx), norm(s.y + s.dy)
        was, s.ring = s.ring, self.ring_at(s.x, s.y)
        if was == s.team and s.ring is None:
            s.protected_until = self.t + D.PROTECTION
        s.clock += dt
        if s.ring != s.team:
            s.survived += dt
        self._mend(s, dt)

    def _may_launch(self, s: Ship) -> bool:
        return s.bot or s.loose

    def _mend(self, s: Ship, dt: float) -> None:
        rate = D.DOCK_REPAIR if self._docked(s) else 0.0
        if self.t - s.hit_at >= D.REPAIR_WAIT:
            rate += D.REPAIR[s.parts["repair"]]
        if rate and s.hull < s.hull_max:
            s.hull = min(s.hull_max, s.hull + rate * s.hull_max * dt)
        if s.shield < s.shield_max and self.t - s.hit_at >= D.SHIELD_WAIT:
            s.shield = min(s.shield_max, s.shield + s.shield_max * dt / D.SHIELD_FILL)

    def mending(self, s: Ship) -> bool:
        return s.state == FLYING and s.parts["repair"] > 0 and s.hull < s.hull_max and self.t - s.hit_at >= D.REPAIR_WAIT

    def protected(self, s: Ship) -> bool:
        return self.t < s.protected_until

    def sheltered(self, s: Ship) -> bool:
        return self.station.holder == s.team and self.station.on_deck(s.x, s.y)

    def target_ok(self, s: Ship, team: int) -> bool:
        """Can a shot of `team` hit this ship at all?"""
        return s.state == FLYING and s.team != team and s.ring is None

    # ------------------------------------------------------------------------------ guns (S5-S7)
    def _shoot(self, s: Ship, dt: float) -> None:
        w = D.WEAPONS[s.gun]
        s.cd -= dt
        clicked = self.t - s.click_at <= D.PRESS_BUFFER
        if s.ring is not None:  # nobody fires out of a dock's ring, their own or another's
            s.cd, s.charge, s.click_at = max(s.cd, 0.0), 0.0, NEVER
            return
        if w.get("remote") and clicked:
            live = next((b for b in self.shots if b.who == s.who and b.w == s.gun), None)
            if live is not None:  # the click sets it off
                s.click_at = NEVER
                self.shots.remove(live)
                self._burst(live, live.x, live.y, None, False)
                s.cd = max(s.cd, 0.0)
                return
        if w["kind"] == "beam":
            s.cd = max(s.cd, 0.0)  # another gun's reload still runs after a hull swap (S4)
            if s.cd <= 1e-9 and (s.fire or clicked):
                s.click_at = NEVER
                s.protected_until = NEVER
                self._beam(s, w, dt)
            else:
                self._cool(s, w, dt)
            return
        ready = s.cd <= 1e-9
        if "charge" in w:
            if ready and s.fire:
                s.charge = min(w["charge"], s.charge + dt)
                s.cd = 0.0
                s.click_at = NEVER
                return
            full = s.charge >= w["charge"] - 1e-9
            go = ready and (s.charge > 0 or clicked) and (full or not w.get("full_only"))
            share, s.charge = min(1.0, s.charge / w["charge"]), 0.0
        else:
            go, share = ready and (s.fire or clicked), 1.0
        if go:
            s.click_at = NEVER
            s.cd = max(s.cd, -dt) + M.reload_of(s.gun)
            self._fire(s, M.shot_at(s.gun, share))
        else:
            s.cd = max(s.cd, 0.0)

    def _new_shot(self, w: dict, gun: str, team: int, x: float, y: float, aim: float) -> Shot:
        b = Shot()
        self._shot_id += 1
        b.id, b.w, b.team, b.x, b.y = self._shot_id, gun, team, x, y
        b.ux, b.uy = math.cos(aim), math.sin(aim)
        b.speed, b.dmg, b.r, b.blast = float(w["speed"]), float(w["dmg"]), w["r"], w.get("blast", 0)
        b.left, b.through, b.done, b.i, b.who, b.seq = float(w["range"]), bool(w.get("through")), set(), -1, None, -1
        self.shots.append(b)
        return b

    def _fire(self, s: Ship, w: dict) -> None:
        s.protected_until = NEVER
        b = self._new_shot(w, s.gun, s.team, s.x, s.y, s.aim)
        b.i, b.who, b.seq = s.i, s.who, s.seq
        if w["kind"] == "shell":  # it bursts at the distance you aimed
            b.left = clamp(s.dist, float(s.r), float(w["range"]))

    @staticmethod
    def _cool(s: Ship, w: dict, dt: float) -> None:
        if s.heat and "heat" in w:
            left = s.heat[2] - dt
            s.heat = (s.heat[0], s.heat[1], left) if left > 0 else None

    def _beam(self, s: Ship, w: dict, dt: float) -> None:
        """One ray a tick, stopped by the first ship, the station or a dock's ring."""
        ux, uy = math.cos(s.aim), math.sin(s.aim)
        reach = float(w["range"])
        dx, dy = ux * reach, uy * reach
        end, ship, part = 1.0, None, None
        for x, y in self.docks:
            t = hit(diff(x, s.x), diff(y, s.y), dx, dy, D.DOCK_R)
            if t is not None and t < end:
                end = t
        for o in self.ships:
            if self.target_ok(o, s.team):
                t = hit(diff(o.x, s.x), diff(o.y, s.y), dx, dy, o.r + w["r"])
                if t is not None and t < end:
                    end, ship = t, o
        st = self.station
        if st.holder is not None and st.holder != s.team:
            got = st.first_hit(*st.rel(s.x, s.y), dx, dy, w["r"])
            if got and got[0] < end:
                end, ship, part = got[0], None, got[1]
        s.beam = (reach * end, ux, uy, self.tick, s.gun, end < 1)
        dmg = w["dmg"] * dt
        if ship is not None and self.sheltered(ship):
            part = st.exposed(*st.rel(ship.x, ship.y))
            dmg, ship = dmg * D.SHELTER_STRAIN, None
        if part is not None:
            self._hurt_station(part, dmg, s)
        if ship is None or self.protected(ship):
            self._cool(s, w, dt)
            return
        if s.heat is None or s.heat[:2] != (ship.i, ship.life):  # another target: from cold
            s.heat = (ship.i, ship.life, 0.0)
        bonus = M.heat_bonus(s.gun, s.heat[2])
        s.heat = (ship.i, ship.life, s.heat[2] + dt)
        self._hurt(ship, dmg * bonus, s.gun, s.team, s)

    # ------------------------------------------------------------------------------ shots in the air (T8)
    def _move_shots(self, dt: float) -> None:
        self.shots = [b for b in self.shots if self._move_shot(b, dt)]

    def _move_shot(self, b: Shot, dt: float) -> bool:
        """One tick of a shot; False = it is gone. Every hit along the way, nearest first, each tested in the target's own
        frame (T8: a railgun shot flies 80 px a tick)."""
        w = D.ARM_GUN if b.w == "arm" else D.WEAPONS[b.w]
        if "accel" in w:
            fast = min(w["top"], b.speed + w["accel"] * dt)
            go = (b.speed + fast) / 2 * dt
            b.speed = fast
        else:
            go = b.speed * dt
        last = go >= b.left - 1e-9
        if last:
            go = b.left
        dx, dy = b.ux * go, b.uy * go
        hits = []
        for s in self.ships:
            if s.state != FLYING or s.team == b.team or s.ring is not None or s.i in b.done:
                continue
            rx, ry = diff(s.px, b.x), diff(s.py, b.y)
            big = s.r + b.r
            far = big + go + 40
            if rx > far or rx < -far or ry > far or ry < -far:
                continue
            t = hit(rx, ry, dx - s.dx, dy - s.dy, big)
            if t is not None:
                hits.append((t, 0, s.i))
        for k, (x, y) in enumerate(self.docks):
            rx, ry = diff(x, b.x), diff(y, b.y)
            if rx * rx + ry * ry < (D.DOCK_R + go + 1) ** 2:
                t = hit(rx, ry, dx, dy, D.DOCK_R)
                if t is not None:
                    hits.append((t, 1, k))
        st = self.station
        if st.holder is not None and st.holder != b.team:
            got = st.first_hit(*st.rel(b.x, b.y), dx, dy, b.r)
            if got:
                hits.append((got[0], 2, got[1]))
        for t, kind, k in sorted(hits):
            x, y = norm(b.x + dx * t), norm(b.y + dy * t)
            if kind == 1:  # a dock's ring stops it, and its blast
                self._miss(b)
                self.emit("ward", x=wire(x), y=wire(y))
                return False
            if kind == 2:
                self._hurt_station(k, b.dmg * w.get("station", 1.0), self._shooter(b), b.team)
                self._land(b, x, y, None, True)
                return False
            s = self.ships[k]
            if s.state != FLYING:
                continue
            if self.sheltered(s):  # the station takes it in the ship's place; only the blast reaches the ship
                part = st.exposed(*st.rel(s.x, s.y))
                self._hurt_station(part, b.dmg * D.SHELTER_STRAIN * w.get("station", 1.0), self._shooter(b), b.team)
                self._land(b, x, y, None, True)
                return False
            b.done.add(k)
            shield = s.shield > 0 and not self.protected(s)
            if not self.protected(s):
                self._strike(b, s, w)
            if not b.through:
                self._land(b, x, y, s, False, shield)
                return False
            self._spark(b, x, y, shield)
        b.x, b.y, b.left = norm(b.x + dx), norm(b.y + dy), b.left - go
        if last:
            self._miss(b)
            if w.get("kind") == "shell":
                self._burst(b, b.x, b.y, None, False)
            return False
        return True

    def _shooter(self, b: Shot) -> Ship | None:
        """The ship that fired it, if its pilot is still the same."""
        s = self.ships[b.i] if b.i >= 0 else None
        return s if s is not None and s.who == b.who else None

    def _strike(self, b: Shot, s: Ship, w: dict) -> None:
        by, bonus = self._shooter(b), 1.0
        if "streak" in w and by is not None:
            n = by.run[2] if by.run and by.run[:2] == (s.i, s.life) else 0
            bonus = M.streak_bonus(b.w, n)
            by.run = (s.i, s.life, n + 1)
        self._hurt(s, b.dmg * bonus, b.w, b.team, by, b.i)

    def _miss(self, b: Shot) -> None:
        by = self._shooter(b)
        if by is not None and "streak" in D.WEAPONS[b.w]:
            by.run = None

    def _land(self, b: Shot, x: float, y: float, direct: Ship | None, on_station: bool, shield: bool = False) -> None:
        """It hit something: a ship directly, or the station (which is a miss for a hit streak)."""
        if on_station:
            self._miss(b)
        if b.blast:
            self._burst(b, x, y, direct, on_station)
        else:
            self._spark(b, x, y, shield)

    def _spark(self, b: Shot, x: float, y: float, shield: bool) -> None:
        """`sh`: a shield took it, which shimmers there."""
        self.emit("hit", x=wire(x), y=wire(y), w=b.w, **({"sh": 1} if shield else {}))

    def _burst(self, b: Shot, x: float, y: float, direct: Ship | None, on_station: bool) -> None:
        """The blast: every enemy ship near enough, sheltering or not, but the one hit directly; and, for a near miss, the
        nearest part of the station (one shot hurts one part, once)."""
        w, by = D.WEAPONS[b.w], self._shooter(b)
        self.emit("blast", x=wire(x), y=wire(y), w=b.w, r=round(b.blast), tm=b.team)
        for s in self.ships:
            if not self.target_ok(s, b.team) or self.protected(s):
                continue
            rx, ry = diff(x, s.x), diff(y, s.y)
            if abs(rx) > b.blast + s.r or abs(ry) > b.blast + s.r:
                continue
            d = math.hypot(rx, ry)
            share = M.blast_share(d - s.r, b.r, b.blast)
            if share <= 0:
                continue
            if "shove" in w:
                v = M.shove_speed(b.w, d - s.r, b.blast)
                nx, ny = (rx / d, ry / d) if d > 1e-6 else (b.ux, b.uy)
                s.vx, s.vy = s.vx + nx * v, s.vy + ny * v
            if s is not direct:
                self._hurt(s, b.dmg * share, b.w, b.team, by, b.i)
        st = self.station
        if on_station or st.holder is None or st.holder == b.team:
            return
        rx, ry = st.rel(x, y)
        part = st.exposed(rx, ry)
        share = M.blast_share(st.gap(part, rx, ry), b.r, b.blast)
        if share > 0:
            self._hurt_station(part, b.dmg * share * w.get("station", 1.0), by, b.team)

    # ------------------------------------------------------------------------------ damage, death and kill gold
    def _hurt(self, s: Ship, dmg: float, gun: str, team: int, by: Ship | None, slot: int = -1) -> None:
        if s.state != FLYING or dmg <= 0:
            return
        dmg = M.armored(dmg, s.cls, bool(gun != "arm" and D.WEAPONS[gun].get("pierce")))
        s.hit_at = self.t
        if gun == "arm":
            s.arm_hit = (self.t, team)
        else:  # a shooter who left meanwhile still scores for their team
            s.hits.pop(by.who if by else -1 - slot, None)
            s.hits[by.who if by else -1 - slot] = (self.t, by.i if by else slot, team, gun)
        soaked = min(s.shield, dmg)
        s.shield -= soaked
        s.hull -= dmg - soaked
        if s.hull <= 1e-9:
            self._die(s)

    def _die(self, s: Ship) -> None:
        recent = [(who, *h) for who, h in s.hits.items() if self.t - h[0] <= D.KILL_CREDIT]  # oldest first
        killer, team, gun, paid = None, None, "arm", 0
        if recent:
            who, _, slot, team, gun = recent[-1]
            killer = next((k for k in self.ships if k.who == who), None)
            for who, *_ in recent[:-1]:
                helper = next((k for k in self.ships if k.who == who), None)
                if helper is not None:
                    helper.assists += 1
                    self._pay(helper, D.ASSIST)
        elif s.arm_hit and self.t - s.arm_hit[0] <= D.KILL_CREDIT:
            team = s.arm_hit[1]
        if team is not None:
            self.score[team] += 1
        if killer is not None:
            killer.kills += 1
            killer.streak += 1
            paid = M.kill_gold(s.streak, s.survived, self._repeats(killer.who, s.who))
            self._pay(killer, paid)
        news = {"v": s.i, "by": killer.i if killer else -1, "tm": -1 if team is None else team, "w": gun}
        if self.garage and killer is not None:
            news["g"] = paid
        self.emit("kill", **news)
        self.emit("boom", x=wire(s.x), y=wire(s.y), i=s.i)
        if not s.cut:
            pilot = "bot" if s.bot else "person"
            self.lives_ended.append((s.cls, pilot, s.clock))
            self.lives.setdefault((s.cls, pilot), []).append(s.clock)
        s.killer = (killer.i if killer else -1, gun)
        s.deaths += 1
        s.streak, s.survived = 0, 0.0
        s.gold *= D.DEATH_KEEP
        self._bounties_at = -1
        s.state, s.respawn_at = DEAD, self.t + D.RESPAWN
        s.hull = s.shield = s.vx = s.vy = 0.0
        s.beam = None
        s.charge, s.click_at = 0.0, NEVER

    def _repeats(self, killer: int, victim: int) -> int:
        """This killer's kills of this victim in the last 3 minutes, before this one (which is noted)."""
        key = (killer, victim)
        old = [t for t in self.repeats.get(key, ()) if self.t - t < D.REPEAT_WINDOW]
        self.repeats[key] = old + [self.t]
        if len(self.repeats) > 400:  # bounded however many people come and go
            self.repeats = {k: v for k, v in self.repeats.items() if self.t - v[-1] < D.REPEAT_WINDOW}
        return len(old)

    def _pay(self, s: Ship, gold: float) -> None:
        if self.garage:
            s.gold += gold

    def bounty(self, s: Ship) -> int:
        """What killing this ship pays now (a first or second kill)."""
        return M.kill_gold(s.streak, s.survived if s.state == FLYING else 0.0)

    # ------------------------------------------------------------------------------ the station
    def _hurt_station(self, part: int | None, dmg: float, by: Ship | None, team: int | None = None) -> None:
        if part is None:
            return
        owner = self.station.owner
        broke = self.station.damage(part, dmg, by.who if by else 0, self.t)
        if broke is None:
            return
        pool, total = D.BREAK_ORB if part == ORB else D.BREAK_ARM, sum(broke.values())
        for s in self.ships:
            if s.who in broke:
                self._pay(s, pool * broke[s.who] / total)
        x, y = (self.station.x, self.station.y) if part == ORB else self.station.gun_at(part)
        tm = by.team if by else team if team is not None else -1
        if part == ORB:
            self.emit("orb", x=wire(x), y=wire(y), o=owner, tm=tm, news=[owner, tm])
            self._tell(owner, tm)
        else:
            self.emit("arm", x=wire(x), y=wire(y), n=part, o=owner)

    def _tell(self, *teams) -> None:
        """News of the station reaches the team that gains or loses it, wherever they are (V4)."""
        look = self.station.look()
        for s in self.ships:
            if s.team in teams:
                s.station = look

    def _arm_guns(self, dt: float) -> None:
        st, g = self.station, D.ARM_GUN
        if st.holder is None:
            return
        for i in st.standing():
            st.guns[i] = max(0.0, st.guns[i] - dt)
            if st.guns[i] > 1e-9:
                continue
            x, y = st.gun_at(i)
            best, far = None, g["range"] ** 2
            for s in self.ships:
                if self.target_ok(s, st.owner) and not self.protected(s):
                    rx, ry = diff(x, s.x), diff(y, s.y)
                    if rx * rx + ry * ry <= far:
                        best, far = (s, rx, ry), rx * rx + ry * ry
            if best is None:
                continue
            s, rx, ry = best
            t = math.hypot(rx, ry) / g["speed"]
            st.guns[i] = 1 / g["rate"]
            self._new_shot(g, "arm", st.owner, x, y, math.atan2(ry + s.vy * t, rx + s.vx * t))

    def _station(self, dt: float) -> None:
        on: dict = {}
        if self.station.holder is None:
            for s in self.ships:
                if s.state == FLYING and self.station.on_deck(s.x, s.y):
                    on.setdefault(s.team, []).append(s.who)
        got = self.station.step(self.t, dt, on)
        if got is None:
            return
        gold = M.capture_gold(got["held"])
        for s in self.ships:
            if s.who in got["who"] and s.team == got["team"]:
                s.captures += 1
                self._pay(s, gold)
        old = self.station.last
        self.emit("take", x=wire(self.station.x), y=wire(self.station.y), o=got["team"],
                  news=[got["team"]] + ([old] if old is not None else []))
        self._tell(got["team"], old)

    # ------------------------------------------------------------------------------ the end
    def _over(self) -> None:
        top = max(self.score)
        if top < self.kill_limit and self.t < self.minutes * 60 - 1e-6:
            return
        best = [t for t, k in enumerate(self.score) if k == top]
        for s in self.ships:
            self._cut(s, "match_end")
        if len(best) == 1:
            self.winner = best[0]
            self.result = f"{D.TEAM_NAMES[best[0]]} won"
        else:
            self.result = "Draw: " + " and ".join(D.TEAM_NAMES[t] for t in best)

    def abandon(self) -> None:
        """Everyone left (room.py): the running lives end here."""
        for s in self.ships:
            self._cut(s, "match_end")

    def name_of(self, s: Ship) -> str:
        return s.bot_name if s.bot else self.names.get(s.pid, "Player")

    def summary(self) -> dict | None:
        if not self.result:
            return None
        top = max(self.score)
        teams = []
        for t in sorted(range(self.nteams), key=lambda t: (-self.score[t], t)):
            rows = [{"n": self.name_of(s), "bot": s.bot, "k": s.kills, "d": s.deaths, "a": s.assists, "c": s.captures}
                    for s in self.ships if s.team == t]
            rows.sort(key=lambda r: (-r["k"], r["d"]))
            teams.append({"name": D.TEAM_NAMES[t], "won": t == self.winner,
                          "draw": self.winner is None and self.score[t] == top, "note": f"{self.score[t]} kills",
                          "players": rows})
        return {"teams": teams, "cols": [["k", "Kills"], ["d", "Deaths"], ["a", "Assists"], ["c", "Station captures"]]}

    def match_log(self) -> dict:
        """L3: numbers only, the same size however long the match was."""
        lives = {}
        for (cls, pilot), secs in sorted(self.lives.items()):
            v = sorted(secs)
            n = len(v)
            buckets, k = [], 0
            for top in LIFE_BUCKETS + (math.inf,):
                was = k
                while k < n and v[k] <= top:
                    k += 1
                buckets.append(k - was)
            lives.setdefault(cls, {})[pilot] = {
                "n": n, "median": round((v[(n - 1) // 2] + v[n // 2]) / 2, 1),
                "ok": round(sum(ON_TARGET[0] <= x <= ON_TARGET[1] for x in v) / n, 3), "buckets": buckets}
        return {"game": "nexin-nebula", "teams": self.nteams, "limit": self.kill_limit, "minutes": self.minutes,
                "seconds": round(self.t), "score": list(self.score), "captures": self.station.captures,
                "people": sum(s.here for s in self.ships), "lives": lives, "cut": dict(self.cuts)}

    # ================================================================================================ what each may know (V)
    def box_of(self, s: Ship | None) -> tuple:
        """The view box: center, half width, half height. A watcher looks at the station (V6)."""
        if s is None:
            x, y, a = self.station.x, self.station.y, D.ASPECT_DEFAULT
        else:
            x, y, a = s.x, s.y, D.BOT_ASPECT if s.bot else s.aspect
        return x, y, math.sqrt(D.VIEW_AREA * a) / 2, math.sqrt(D.VIEW_AREA / a) / 2

    def near(self) -> list:
        """T5: per ship, the enemies inside its view box and its margin: (slot, dx, dy). Every pair once a tick, for the
        bots and the views alike."""
        if self._near is not None:
            return self._near
        out = [[] for _ in self.ships]
        half = [self.box_of(s)[2:] for s in self.ships]
        m = D.VIEW_MARGIN
        for i, a in enumerate(self.ships):
            for b in self.ships[(a.team + 1) * self.per_team:]:
                dx, dy = diff(a.x, b.x), diff(a.y, b.y)
                if b.state != DEAD and abs(dx) <= half[i][0] + m and abs(dy) <= half[i][1] + m:
                    out[i].append((b.i, dx, dy))
                if a.state != DEAD and abs(dx) <= half[b.i][0] + m and abs(dy) <= half[b.i][1] + m:
                    out[b.i].append((i, -dx, -dy))
        self._near = out
        return out

    def _see_station(self) -> None:
        """Every seat's own copy of the station, renewed while any part of it is on that screen (V4)."""
        look = None
        for s in self.ships:
            _, _, hw, hh = self.box_of(s)
            rx, ry = self.station.rel(s.x, s.y)
            if abs(rx) <= hw + D.STATION_R and abs(ry) <= hh + D.STATION_R:
                look = look or self.station.look()
                s.station = look

    def _row(self, s: Ship) -> list:
        """A ship as anyone who sees it does: no exact health, gold, aim or timer (V2)."""
        thrust = round(math.degrees(math.atan2(s.my, s.mx))) if s.state == FLYING and (s.mx or s.my) else None
        flags = (1 if self.protected(s) else 0) | (2 if s.state == DOCKED else 0)
        w = D.WEAPONS[s.gun]
        charge = math.ceil(4 * s.charge / w["charge"]) if "charge" in w else \
            math.ceil(4 * (M.heat_bonus(s.gun, s.heat[2]) - 1) / (w["heat_max"] - 1)) if "heat" in w and s.heat else 0
        row = [s.i, wire(s.x), wire(s.y), round(s.vx), round(s.vy), thrust,
               math.ceil(D.HP_LEVELS * s.hull / s.hull_max), s.life, flags]
        if self.garage:  # what is bolted to the hull shows
            if self.mending(s):  # its repair bot is out welding
                row[8] |= 4
            row += [self.classes.index(s.cls), s.parts["engine"], s.parts["shield"], s.parts["repair"],
                    int(s.cls in s.upgraded), charge]
        return row

    def _me(self, s: Ship) -> dict:
        w = D.WEAPONS[s.gun]
        me = {"id": s.i, "st": s.state, "x": wire(s.x, 2), "y": wire(s.y, 2), "vx": round(s.vx, 2), "vy": round(s.vy, 2),
              "th": round(s.thrust, 2), "top": round(s.top, 2), "hp": math.ceil(s.hull), "max": round(s.hull_max),
              "aim": round(s.aim, 4), "life": s.life, "gun": s.gun, "seq": s.seq, "at": s.at, "cd": round(max(0.0, s.cd), 2)}
        if s.state == DOCKED and (not s.loose or not self.opened and any(o is not s for o in self._missing())):
            me["wait"] = 1  # let the thrust keys go first, or the docks stay shut whatever you press
        if "charge" in w:
            me["ch"] = round(s.charge / w["charge"], 2)
        if self.protected(s):
            me["prot"] = round(s.protected_until - self.t, 1)
        if s.state == DEAD:
            me["back"] = round(max(0.0, s.respawn_at - self.t), 1)
            if s.killer:
                me["by"] = list(s.killer)
        if self.garage:
            me.update(gold=int(s.gold), sh=math.ceil(s.shield), shMax=round(s.shield_max), cls=s.cls,
                      own=[c for c in D.CLASS_IDS if c in s.owned], up=[c for c in D.CLASS_IDS if c in s.upgraded],
                      parts=[s.parts[p] for p in D.PARTS], shop=self.can_shop(s))
            if s.paid:
                me["paid"] = dict(s.paid)
        return me

    def _scoreboard(self) -> list:
        rows = []
        if self.garage and int(self.t) != self._bounties_at:  # they grow all the time: once a second is enough
            self._bounties, self._bounties_at = [self.bounty(s) for s in self.ships], int(self.t)
        for s in self.ships:
            row = [s.i, self.name_of(s), int(s.bot), s.kills, s.deaths]
            if self.garage:
                row.append(self._bounties[s.i])
            rows.append(row)
        if rows != self._board:
            self._board = rows
            self._board_ver += 1
        return rows

    def view(self, pid: str | None, since: int | None = None) -> dict:
        s = self.ship_of(pid)
        bx, by, hw, hh = self.box_of(s)
        hw, hh = hw + D.VIEW_MARGIN, hh + D.VIEW_MARGIN

        def seen(x, y):
            return abs(diff(bx, x)) <= hw and abs(diff(by, y)) <= hh
        ships, mates = [], []
        if s is None:
            ships = [self._row(o) for o in self.ships if o.state != DEAD and seen(o.x, o.y)]
        else:
            ships = [self._row(self.ships[i]) for i, _, _ in self.near()[s.i]]
            for o in self.ships[s.team * self.per_team:(s.team + 1) * self.per_team]:
                if o.state == DEAD:
                    continue
                if o is s or seen(o.x, o.y):
                    ships.append(self._row(o))
                else:
                    mates.append([o.i, wire(o.x), wire(o.y)])
        shots = []
        for b in self.shots:
            if seen(b.x, b.y):
                row = [b.id, b.w, b.team, wire(b.x), wire(b.y), round(math.atan2(b.uy, b.ux), 3), round(b.speed)]
                if b.w == "charged":
                    row.append(round(b.r))
                elif s is not None and b.who == s.who:
                    row.append(0)
                if s is not None and b.who == s.who:  # your own: which of your inputs fired it (P9)
                    row.append(b.seq)
                shots.append(row)
        # `t`: the page's clock, which also runs while the docks are shut; `held`: how much of it wasn't the match
        v = {"t": round(self.t + self.held, 2), "sc": list(self.score), "ships": ships, "shots": shots,
             "st": self.station.look() if s is None else s.station}
        beams = [r for o in self.ships if o.beam and self.tick - o.beam[3] < self.SEND_EVERY and o.state == FLYING
                 for r in self._beam_row(o, bx, by, hw, hh)]
        if beams:
            v["beams"] = beams
        if self.held:
            v["held"] = round(self.held, 2)
        if not self.opened and (missing := self._missing()):  # seconds to go, how many pilots aren't ready, and whether you are
            v["docks"] = [math.ceil(self._opens_in()), len(missing), int(s is not None and s.ready)]
        if s is not None:
            v["me"] = self._me(s)
            v["mates"] = mates
        board = self._scoreboard()
        v["bv"] = self._board_ver
        if since != self._board_ver:
            v["board"] = board
        return v

    def _beam_row(self, o: Ship, bx: float, by: float, hw: float, hh: float) -> list:
        """The part of a beam inside this view: [shooter, x, y, x2, y2, gun, team, 1 = something stopped it there]; the shooter
        is -1 when off the view."""
        length, ux, uy, _, gun, stopped = o.beam
        x, y = diff(bx, o.x), diff(by, o.y)
        dx, dy = ux * length, uy * length
        t0, t1 = 0.0, 1.0
        for p, d, h in ((x, dx, hw), (y, dy, hh)):
            if d == 0:
                if abs(p) > h:
                    return []
                continue
            a, b = sorted(((-h - p) / d, (h - p) / d))
            t0, t1 = max(t0, a), min(t1, b)
        if t0 >= t1:
            return []
        return [[o.i if t0 == 0 else -1, wire(o.x + dx * t0), wire(o.y + dy * t0), wire(o.x + dx * t1),
                 wire(o.y + dy * t1), gun, o.team, int(stopped and t1 == 1)]]

    def static(self) -> dict:
        """Everything that never changes in a match, once per browser. Only what this release contains (nebula_data.front)."""
        front = D.front(self.on)
        front["dock"]["at"][str(self.nteams)] = [[round(x, 2), round(y, 2)] for x, y in self.docks]  # as dealt
        return {**front, "nteams": self.nteams, "perTeam": self.per_team, "killLimit": self.kill_limit,
                "minutes": self.minutes}

    def fx_visible(self, pid: str | None, e: dict) -> bool:
        """V1, V4: an event with a place is for whoever has that place on screen; the station's news also for the teams it
        concerns. Kill lines have no place."""
        if "x" not in e:
            return True
        s = self.ship_of(pid)
        if s is not None and s.team in e.get("news", ()):
            return True
        x, y, hw, hh = self.box_of(s)
        return abs(diff(x, e["x"])) <= hw + D.VIEW_MARGIN and abs(diff(y, e["y"])) <= hh + D.VIEW_MARGIN

    def fx_strip(self, pid: str | None, e: dict) -> dict:
        return {k: v for k, v in e.items() if k != "news"} if "news" in e else e
