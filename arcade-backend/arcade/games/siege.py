"""Nexin Siege (docs/arcade/nexin-siege.md, docs/tech/nexin-siege.md). Plan steps 3 to 6: flags, five classes, a shop, and what engineers build.

People come with their squad from the launcher's lobby or alone in the middle of a match; bots in teams of their own fill up to the number
the host picked and make room for people. Who is gone for AWAY_S has left the match: the soldier goes, what it did is kept, and its
place in its team is there again when it comes back.

The parts: siege_map (the map file), siege_move (a step of a soldier and of a shot, the same in the page), siege_sight (who sees what, who
is near), siege_gear (what a soldier has, and what it weighs), siege_field (everything that moves and shoots), siege_works (what engineers build), siege_view (what a page is told), siege_bots, and siege_modes: what the match is
about. Only this file and siege_modes.py know there is a mode."""
import json
import math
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
    ONE_PAGE = True  # two pages would both steer
    MAX_BOTS = D.BOTS_MAX  # fewer than there are names
    BOT_NAMES = [*BaseGame.BOT_NAMES, "Pepper", "Bolt", "Marble", "Cricket", "Domino", "Radish", "Comet", "Button", "Walnut", "Tango"]

    def __init__(self, settings: dict, rng: random.Random | None = None):
        super().__init__(settings, rng)
        id_ = self.settings.get("map")
        id_ = id_.split(" (")[0].lower().replace(" ", "-") if isinstance(id_, str) else ""  # the form shows the map's name, and what it is
        self.map = siege_modes.ground(siege_map.load(id_ if id_ in siege_map.offered() else siege_map.DEFAULT)).match()
        self.mode = siege_modes.build(self, self.settings)
        self.field = Field(self.map, self.rng, self._tell, self.mode.friends, self.mode.keeps)
        self.field.starts = self.mode.starts()
        self.field.supplies = [(x, y) for x, y, _ in self.mode.supplies()]
        self.views = Views(self.field)
        self.events: deque = deque()  # (number, x, y, text, who it hit: (x, y, team, number, text without them) or None)
        self.news: list = []  # (number, text): what everybody hears wherever they are, kept for pages that were away
        self.event_steps: deque = deque()
        self.event_n = 0
        self.soldiers: dict = {}  # pid -> Soldier
        self.brains: dict = {}  # pid -> Brain
        self.saved: dict = {}  # pid -> the soldier of a person who left the match
        self.away: dict = {}  # pid -> s until a person whose page is gone has left
        self.left: set = set()  # people who said that they go
        self.teams: dict = {}  # team -> its name
        self.pads: dict = {}  # team -> the safe area it came to life in first
        self.fill = siege_modes.whole(self.settings.get("soldiers"), 0, 0, D.PEOPLE_MAX)
        self.fill = self.mode.fill(self.fill)  # bots fill the match up to this many; 0: none ever come
        self.skill = D.BOT_SKILL.get(str(self.settings.get("bot_skill")), D.BOT_SKILL["normal"])
        self.fill_at = 0.0
        self.numbers = 0
        self.mode.furnish(self.field)
        self.match_v, self.match = 0, self._match()
        self.static_version = 0

    # ---------------------------------------------------------------- who plays
    def _free_team(self) -> int:
        """A team of nobody here, nor of anybody who left and may come back."""
        taken = {s.team for s in [*self.soldiers.values(), *self.saved.values()]}
        return next(t for t in range(len(taken) + 1) if t not in taken)

    def _enter(self, pid, name, team, job=None) -> bool:
        if pid in self.soldiers:
            return True
        people = len(self.soldiers) - len(self.bots)
        if not pid.startswith("bot-") and people >= D.PEOPLE_MAX:
            return False
        most = self.map.mode.get("teams", {}).get("max_size", D.TEAM_MAX)
        if team is None or sum(s.team == team for s in self.soldiers.values()) >= most:
            team = self._free_team()
        if pid.startswith("bot-") and any(s.team == team and p not in self.bots for p, s in [*self.soldiers.items(), *self.saved.items()]):
            team = self._free_team()  # never in a person's team
        self.numbers += 1
        s = Soldier(self.numbers, pid, name, team, job or "rifleman")
        self.names[pid] = name
        self._join(s)
        return True

    def _join(self, s):
        self.soldiers[s.pid] = s
        self.field.add(s)
        s.pad = self.pads.get(s.team)
        if s.pad is None:  # a new team: the safe area with the fewest others
            used = [self.pads.get(o.team) for o in self.soldiers.values()]
            s.pad = self.pads[s.team] = min(range(len(self.map.safe)), key=lambda i: (used.count(i), self.rng.random()))
        s.past = D.PAST_MOST if s.pid.startswith("bot-") else D.PAST_PEOPLE
        self.field.place(s)
        self._roster()

    def _leave(self, pid):
        """This soldier goes from the match."""
        s = self.soldiers.pop(pid)
        self.mode.leave(s)
        self.field.remove(s)
        if pid in self.bots:
            self.bots.discard(pid)
            del self.brains[pid], self.names[pid]
        else:
            self.saved[pid] = s
        self._roster()

    def _roster(self):
        """Who is who changed: the teams get their names after whoever is in them longest."""
        mates: dict = {}
        for s in sorted(self.soldiers.values(), key=lambda s: s.n):
            mates.setdefault(s.team, []).append(s.name.removesuffix(" (bot)"))
        for t, names in mates.items():
            self.teams[t] = names[0] if len(names) == 1 else f"{names[0]}'s team"
        self.static_version += 1

    def team_name(self, team) -> str:
        return self.teams.get(team, "Nobody")

    def team_sizes(self) -> dict:
        """How many of each team are here."""
        out: dict = {}
        for pid, s in self.soldiers.items():
            if pid in self.bots or self.connected.get(pid, True):
                out[s.team] = out.get(s.team, 0) + 1
        return out

    def _fill(self):
        """Bots come and go, one at a time, so that the match has the soldiers the host asked for. They never join people's teams."""
        people = len(self.soldiers) - len(self.bots)
        want = self.mode.bots(people)
        if len(self.bots) < want:
            squads: dict = {}
            for pid, s in self.soldiers.items():
                squads.setdefault(s.team, []).append(pid in self.bots)
            size = max(2, min(D.BOT_TEAM, max((len(v) for v in squads.values() if not all(v)), default=1)))
            room = [t for t, v in squads.items() if all(v) and len(v) < size]
            self.add_bot(min(room, key=lambda t: len(squads[t])) if room else None)
        elif len(self.bots) > max(0, want) and self.fill:
            spare = [b for b in self.bots if self.soldiers[b].cap == math.inf]  # never one that carries something
            if spare:
                sizes = self.team_sizes()
                self._leave(min(spare, key=lambda b: (self.soldiers[b].alive, sizes[self.soldiers[b].team], -self.soldiers[b].n)))

    def add_player(self, pid, name):
        return self._enter(pid, name, None)

    def seat(self, pid, name, team):
        return self._enter(pid, name, team)

    def add_bot(self, team=None):
        """One more bot, by a name nobody here has: people may well be called "Rusty (bot)"."""
        here, n = {s.name for s in self.soldiers.values()}, getattr(self, "_bot_seq", 0) + 1
        while f"bot-{n}" in self.names:
            n += 1
        self._bot_seq, pid = n, f"bot-{n}"
        k = len(self.BOT_NAMES)
        names = [*(self.BOT_NAMES[(n - 1 + i) % k] for i in range(k)), *(f"Bot {i + 1}" for i in range(len(here) + 1))]
        if not self._enter(pid, next(f"{w} (bot)" for w in names if f"{w} (bot)" not in here), team, self._bot_job(team)):
            return None
        self.bots.add(pid)
        self.brains[pid] = Brain(self.soldiers[pid], self.rng, self.skill)
        self.brains[pid].supplies = self.field.supplies
        return pid

    def _bot_job(self, team) -> str:
        """A squad starts with a rifleman, then gets one each of the others, then riflemen."""
        job = self.mode.job(team)
        if job is not None:
            return job
        have = [s.job for s in self.soldiers.values() if s.team == team]
        lacks = [j for j in ("heavy", "medic", "engineer", "infiltrator") if j not in have]
        return self.rng.choice(lacks) if have and lacks else "rifleman"

    def _bot_shop(self, b):
        """It buys what the shop puts together for its class, with its own money, a few seconds after it came to a safe area or died."""
        s = b.s
        if b.shop_at is None or not self.safe(s):
            return
        if not b.shop_at:
            b.shop_at = self.t + self.rng.uniform(2, 5)
        elif self.t >= b.shop_at:
            b.shop_at, b.broke = None, False
            self.shop(s, "fill", None)  # ammo first
            for _ in range(3):
                offers = [keys for _, keys in s.pack.offers() if b.close or "shotgun" not in keys]
                if not offers or not self.shop(s, "buy", offers[b.likes % len(offers)]):
                    break
                if b.light and s.pack.sells("plasma-carbine"):
                    self.shop(s, "buy", "plasma-carbine")

    def set_connected(self, pid, connected):
        super().set_connected(pid, connected)
        if pid in self.bots:
            return
        if not connected:
            if pid in self.soldiers:
                self.field.cars.leave(self.soldiers[pid])
            self.away[pid] = 0 if pid in self.left else D.AWAY_S
            return
        self.left.discard(pid)
        self.away.pop(pid, None)
        if pid in self.saved:  # back in its team, what it did counted on
            self._join(self.saved.pop(pid))
        if pid in self.soldiers:  # a page just opened counts its inputs from 0
            s = self.soldiers[pid]
            s.ack = s.last = -1
            s.queue.clear()

    def let_go(self, pid):
        s = self.soldiers.get(pid)
        if s is not None:
            s.keys = 0
            s.queue.clear()

    def safe(self, s) -> bool:
        """May it shop and change its class: while it is dead, and in a safe area."""
        return not s.alive or self.map.is_haven(s.x, s.y)

    def _supplied(self, s) -> bool:
        """Is somebody where ammo can be bought, and nothing else?"""
        return s.alive and any((s.x - x) ** 2 + (s.y - y) ** 2 <= r * r for x, y, r in self.mode.supplies())

    def _resupply(self):
        """Who wants ammo bought for him gets it there by himself, while he isn't shooting: as soon as a whole magazine is missing."""
        for s in self.soldiers.values():
            if s.pack.auto and s.firing <= 0 and s.reload <= 0 and (self._supplied(s) or self.mode.CAMP_FILLS and s.alive and self.map.is_haven(s.x, s.y)):
                s.stow()
                if s.pack.lacks():
                    self.shop(s, "fill", None)

    def shop(self, s, act: str, what) -> bool:
        """`buy`: each of these, one after the other, as long as the money lasts ("-smg": that stays behind); `take` and `put`: wear or pick up something of its own, or
        leave it behind; `job`: another class; `fill`: ammo up to the standard. True: something changed."""
        if not self.safe(s) and not (act == "fill" and self._supplied(s)):
            return False
        s.stow()
        p, was = s.pack, s.pack.v
        if act == "job":
            if isinstance(what, str) and what in D.JOBS:
                part = s.hp / s.j.health
                p.set_job(what)
                s.dress()
                s.hp = part * s.j.health if s.alive else 0.0
        elif act == "buy":
            keys = [k for k in (what if isinstance(what, list) else [what])[:2 * D.STACK_MAX] if isinstance(k, str)]
            pays = sum(p.cost(k) for k in keys if p.sells(k)) <= p.money
            for k in keys:
                if k[:1] == "-":  # it stays behind, if he gets what it makes room for
                    if pays:
                        p.put(k[1:])
                else:
                    p.buy(k)
            if len(keys) > 1:
                p.load()  # as it was weighed: rounds in a gun weigh nothing
        elif act == "fill":
            p.fill()
        else:
            (p.take if act == "take" else p.put)(what)
        if p.v == was:
            return False
        if s.hold != p.hold or [g.key for g in s.guns] != p.carried:
            s.reload = s.up = 0
            s.cool = 0.0
        if act == "job":
            s.plain()
        s.dress()
        return True

    def pay(self, s, kind: str, amount: int, why: str = ""):
        """Money for a deed. Its page tells what for. `no`: something he wanted didn't work, and why."""
        s.pack.money += amount
        self.event_n += 1
        s.paid.append((self.event_n, kind, why or amount))

    def _rewards(self, s, by):
        """Somebody died: money for who did it, and for who had a part in it."""
        if by is not None and by is not s:
            self.pay(by, "kill", D.KILL)
        for o in self.soldiers.values():
            if o is not by and o is not s and s.harm.get(o.n, 0) >= D.ASSIST_PART * s.j.health:
                self.pay(o, "assist", D.ASSIST)

    def _bounties(self, s, by) -> tuple:
        """His streak ends, and who killed him gets what was on his head, all of it: new money. It counts for the killer's own streak while he lives and
        is here, each enemy once. Who dies by himself or by his own side takes the bounty with him. What was
        paid, and the news of it if one is on the killer's head now, or a higher one."""
        price = s.price
        s.streak = set()
        if by is None or by.team in self.field.friends(s.team):
            return 0, ""
        if price:
            self.pay(by, "bounty", price)
        if by.alive and self.soldiers.get(by.pid) is by and s.n not in by.streak:
            was = by.price
            by.streak.add(s.n)
            if by.price > was:
                return price, f'["streak",{by.n},{len(by.streak)},{by.price}]'
        return price, ""

    def begin(self):
        for pid in [p for p in self.soldiers if p not in self.bots and not self.connected.get(p, True)]:
            self._leave(pid)  # the lobby waited for them; they come in when they come
        while len(self.bots) < min(self.mode.bots(len(self.soldiers) - len(self.bots)), D.BOTS_MAX):
            self._fill()
        self.mode.start()

    # ---------------------------------------------------------------- input
    def command(self, pid, msg):
        """{n: number of the first step, k: [keys per step], a: [facing per step], aspect}: one message for two steps (tech N5).
        `d`: m to where it points. `o`: m its view should go out through the scope.
        {act: "pad", to: number}: the safe area to come back in. {act: "buy" | "take" | "put" | "job" | "fill", what}: see `shop`. {act: "auto", what: true or false}.
        {act: "car"}: in or out of a vehicle, or pays for the one being built here, or starts one; {act: "seat"}: to the other seat (siege_cars.py).
        {act: "place", what, x, y}: an engineer puts something down near there."""
        s = self.soldiers.get(pid)
        if s is None:
            return
        if msg.get("act") == "leave":  # the page's Launcher link: nobody waits for them
            self.left.add(pid)
            return
        if msg.get("act") == "pad":
            if type(msg.get("to")) is int and 0 <= msg["to"] < len(self.map.safe):
                s.pad = msg["to"]
            return
        if msg.get("act") == "auto":  # buy ammo when he comes back?
            s.pack.auto = msg.get("what") is True
            s.pack.v += 1
            return
        if msg.get("act") in ("buy", "take", "put", "job", "fill"):
            self.shop(s, msg["act"], msg.get("what"))
            return
        if msg.get("act") == "place":
            x, y = msg.get("x"), msg.get("y")
            if type(x) in (int, float) and type(y) in (int, float) and abs(x) < 1000 and abs(y) < 1000 and self.field.steps >= s.may_place:
                s.may_place = self.field.steps + D.PLACE_STEPS
                why = self.field.works.place(s, msg.get("what"), x, y)
                if why and why != "wait":
                    self.pay(s, "no", 0, why)
            return
        if msg.get("act") in ("car", "seat"):
            cars = self.field.cars
            why = cars.press(s) if msg["act"] == "car" else cars.seat(s)
            if why:
                self.pay(s, "no", 0, why)
            return
        far = msg.get("d")
        if type(far) in (int, float) and 0 <= far < 1000:
            s.reach = far
        out = msg.get("o")
        if type(out) in (int, float) and 0 <= out < 1000:
            s.out = min(float(out), D.SCOPE_M)
        shape = msg.get("aspect")
        if type(shape) in (int, float) and 0.1 < shape < 10:
            s.half_w, s.half_h = view_half(shape)
        first, keys, faces = msg.get("n"), msg.get("k"), msg.get("a")
        if type(first) is not int or not 0 <= first < 1 << 40 or not isinstance(keys, list) or not isinstance(faces, list):
            return
        shows = msg.get("v")  # the step its page shows the others in as it makes the first of these inputs
        if type(shows) is int and 0 <= shows <= self.field.steps:
            s.shows = shows - first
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
        for pid in list(self.away):
            self.away[pid] -= dt
            if self.away[pid] <= 0:
                del self.away[pid]
                if pid in self.soldiers:
                    self._leave(pid)
        if self.fill and self.t >= self.fill_at:
            self.fill_at = self.t + 1
            self._fill()
        if self.brains:
            self._bot()
            self.map.ways.work()
        f = self.field
        for s, by, w in f.step():
            if s.told is not None:
                self.mode.death(s, by)
                continue
            self._rewards(s, by)
            price, now = self._bounties(s, by) if self.mode.bounties else (0, "")
            self.mode.death(s, by)
            self.event_n += 1
            self.news.append((self.event_n, f'["kill",{0 if by is None else by.n},{s.n},{w}{f",{price}" if price else ""}]'))
            if now:
                self.event_n += 1
                self.news.append((self.event_n, now))
        for s, kind, amount in f.works.deeds:
            self.pay(s, kind, amount)
        f.works.deeds.clear()
        for s, why in f.works.refused:
            self.pay(s, "no", 0, why)
        f.works.refused.clear()
        if f.steps % D.TICK == 0:
            for s in self.soldiers.values():
                if s.idle < D.IDLE_S * D.TICK:
                    s.pack.money += D.PAY
        if f.supplies and f.steps % 15 == 0:
            self._resupply()
        for key, x, y, r in self.mode.spots():
            for s in f.grid.near(x - r, y - r, x + r, y + r):
                if s.alive and not s.rides and s.n in f.soldiers and (s.x - x) ** 2 + (s.y - y) ** 2 <= r * r:
                    if self.mode.touch(s, key):
                        break
        self.mode.step(dt)
        if self.mode.news or f.steps % siege_modes.PUBLIC_EVERY == 0:
            self.mode.news = False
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
                b.hides = False
                if b.died != b.s.deaths:
                    b.died, b.shop_at = b.s.deaths, 0.0
                self._bot_shop(b)
                if b.s.back < 1 and self.fill:  # it picks a safe area as a person does
                    b.s.pad = self._pad_near(self.bot_goal(b.s), b.s)
                continue
            if b.hides and b.broke and b.shop_at is None and self.safe(b.s):  # it came for ammo
                b.shop_at = 0.0
            if b.shop_at is not None and self.safe(b.s):  # it shops before it walks out, as at the start of a match
                self._bot_shop(b)
                continue
            if left and f.steps >= b.due:
                left -= 1
                b.due = f.steps + THINK_EVERY
                b.think(f, self.t, self.bot_goal(b.s))
            b.steer(f, self.t)

    def bot_goal(self, s):
        return self.mode.goal(s)

    def _pad_near(self, goal, s) -> int:
        """The nearer of two safe areas to where it wants to go."""
        two = self.rng.sample(range(len(self.map.safe)), min(2, len(self.map.safe)))
        mid = [(x + w / 2, y + h / 2) for x, y, w, h in self.map.safe]
        return min(two, key=lambda i: (mid[i][0] - goal.x) ** 2 + (mid[i][1] - goal.y) ** 2) if goal else two[0]

    def _tell(self, kind, x, y, hit=None, **who):
        """Something happened at a place, for who can see it. `hit`: who it happened to, unnamed (0) for those who see the place but not them."""
        self.event_n += 1

        def text(n):
            return json.dumps([kind, round(x * 100), round(y * 100), *({**who, "n": n} if hit else who).values()], separators=(",", ":"))
        self.events.append((self.event_n, x, y, text(hit.n if hit else 0), hit and (hit.x, hit.y, hit.team, hit.n, text(0))))
        self.event_steps.append(self.field.steps if hasattr(self, "field") else 0)

    def _match(self) -> str:
        """What everybody is told when it changed: the mode's part, and everybody's kills, deaths and the bounty on him (siege_view.py `m` and `k`)."""
        score = [[s.n, s.kills, s.deaths, *([s.price] if s.price else [])] for s in self.soldiers.values()]
        return f'{json.dumps(self.mode.view(), separators=(",", ":"))},"k":{json.dumps(score, separators=(",", ":"))}'

    # ---------------------------------------------------------------- what a page gets
    def viewer(self, pid) -> Viewer:
        return Viewer(pid)

    def view_text(self, v: Viewer, must: bool = False) -> str | None:
        """`must`: also for a page that hasn't confirmed the last ones."""
        return self.views.text(v, self.soldiers.get(v.pid), self.events, self.news, self.match_v, self.match, must)

    def view(self, pid):
        return json.loads(self.view_text(Viewer(pid)))

    def static(self) -> dict:
        """The map by name (the page fetches the file itself, tech N2), the match's rules for the page to show, and who is who."""
        return {"map": self.map.id, "hash": self.map.hash, "rules": self.mode.rules(), "cars": len(self.field.cars.bays), "sells": [k for k in (*D.WEAPONS, *D.ARMOUR, *D.ITEMS, *D.BUILDS) if k not in D.OFF], "teams": [[t, self.team_name(t)] for t in
                                                                                             sorted({s.team for s in self.soldiers.values()})],
                "who": [[s.n, s.name, s.team, 1 if s.pid in self.bots else 0] for s in self.soldiers.values()]}

    def summary(self) -> dict:
        """The final table (main.ts renderEnd): every team with its people, the winners first, people who left too."""
        extra, teams = self.mode.scores(), {}
        for pid, s in [*self.soldiers.items(), *self.saved.items()]:
            teams.setdefault(s.team, []).append((pid, s))
        won, rows = self.mode.winner(), []
        for t, mates in teams.items():
            mates.sort(key=lambda m: (-m[1].kills, m[1].deaths, m[1].n))
            more = extra["teams"].get(t, {})
            rows.append({"name": self.team_name(t), "heading": f"{'Winner: ' if t == won else ''}{self.team_name(t)}", "won": self.mode.won(t), "players": [
                {"id": p, "n": s.name.removesuffix(" (bot)"), "bot": p in self.bots, "k": s.kills, "d": s.deaths, **more} for p, s in mates]})
        rows.sort(key=lambda r: (not r["won"], -sum(p["k"] for p in r["players"]), r["name"]))
        return {"cols": [["k", "Kills"], ["d", "Deaths"], *extra["cols"]], "teams": rows, "dense": 1}

    def match_log(self) -> dict:
        people = [s for p, s in [*self.soldiers.items(), *self.saved.items()] if p not in self.bots]
        return {"game": "nexin-siege", "map": self.map.id, "s": round(self.t), "flags": self.settings.get("flags"), "people": len(people),
                "bots": len(self.bots), "won_by": "nobody" if self.mode.winner() is None else
                "people" if any(s.team == self.mode.winner() for s in people) else "bots",
                "kills": sum(s.kills for s in people), "deaths": sum(s.deaths for s in people), **self.mode.log()}
