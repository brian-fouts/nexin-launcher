"""Of Fire and Fang, "Two beasts at one wall" ("Numbers (VB4)", means 1, in docs/arcade/of-fire-and-fang.md).

A lone bear or boar never gets through a closed wall under three tower bows; the two together do. So where a person plays
the humans, a Normal / Hard vampire bot keeps its beasts at the nest by day and by its side at night until the coven's
bots hold two, and then, from the skill's first night on (PAIR_NIGHT) and once a night, sends both at one piece. Easy,
all-bot villages and a person's vampire and beasts have none of this (`pairs`).

    gather -> wait -> (near ->) wall -> in -> back

- `gather`: each walks round in the dark it knows to a dark spot out of the towers' reach. One dies, is lost or doesn't get
  there: off, the other goes back to its vampire (`_pair_off`), and the coven may try again tonight.
- `wait`: until their vampire is there and fed (`fang_assault.pair_start`), or second 150.
- `near`, `wall`: the bear goes first; the boar comes to the dark's edge and leaves it at the bear's first blow, its vampire
  with it. Now the pair is sent: one of them dies, the other goes on.
- `in`: the piece fell: each goes for the nearest person it sees, a group too, then the next; with nobody in sight to where
  its vampire's bot last saw somebody, then to the middle; until it dies or the coven has its aim for the night.
- `back`: out by the gap to that dark spot, and with its vampire again. Closed in, it breaks the nearest piece it knows from inside.

Fair perception: the piece, the bows and the lights come from what the coven's side remembers and the sending bot saw
(`_siege_pick`, as built); that a piece fell from the side's memory too; whom a beast goes for from its own eyes."""
import math

from . import fang_village
from .fang_botnight import SIEGE_RETRY_S, SIEGE_RINGS

PAIR = 2
PAIR_NIGHT = {"easy": None, "normal": 3, "hard": 2}  # the first night a pair is sent; None: the rules don't hold at all
PAIR_REACH_M = 60.0  # inside: whoever it sees (its sight is shorter)
GATHER_R = 2.5  # this near to the dark spot it is there
GATHER_SLACK, GATHER_MORE_S = 1.3, 10.0  # its walk there x 1.3 + 10 s x f, then the pair is off
PAIR_AGAIN_S = 30.0  # x f: ... and tried again no sooner
WALL_BY_S = 20.0  # x f out of the dark: not at the piece by then, it gives up
LOOK_IN_S = 2.0  # x f: this long out of its sight: it goes for somebody else
CLOSE_M = 3.0  # it closes in for the blow from here; until then it walks a path round the houses
THERE_M = 1.5  # at the dark's edge
STAND_M = 1.0  # in front of the piece, and this far apart


class BotPair:
    """Mixin on fang.Game (needs BotNight, BotVisit, CreatureRules, Village)."""

    def _pair_init(self):
        self.pair = None  # tonight's pair, from the moment both are called
        self.pair_day = 0  # the last night one was sent
        self.pair_next = -math.inf
        self.pair_log: list = []  # every pair called: for tests and counts, never sent
        self.day_prey: dict = {}  # {day: workers the coven's bots killed from their day hides} (fang_botday.day_prey_full)
        self.pair_hurt = None  # the night on which two hurt ones waited first (item 13)
        self._outside = (None, None)  # (vknown_ver, the cells its side knows a way to from outside) (fang_assault)
        self.vgaps: dict = {}  # bid -> (x, y): the middle of a wall or gate the vampires' side saw gone

    def pairs(self) -> bool:
        """The two-beast rules hold: a person plays the humans, and the skill has a first night for it."""
        return PAIR_NIGHT[self.bot_skill] is not None and not self.bot_village()

    def pair_of(self, c):
        """Beast c's place in tonight's pair, or None."""
        return self.pair["of"].get(c.uid) if self.pair is not None else None

    # ------------------------------------------------------------------------------------------- keeping them
    def missing_batterers(self, u):
        """How many bears / boars u still wants beside it."""
        if not self.pairs():
            return max(0, 1 - len(self.batterers(u.pid)))
        held = self.batterers(u.pid)
        return max(0, PAIR - len(held)) or int(self.pair_hurt == self.day and len(held) == PAIR and not {c.sub for c in held} <= self.held_kinds(u))

    def wolf_room(self, u):
        """A wolf only takes a slot the pair leaves over."""
        return self.creature_cap(u) - len(self.my_creatures(u.pid)) > self.missing_batterers(u)

    # ------------------------------------------------------------------------------------------- the vampire's side
    def bot_pair(self, u, st, lights):
        """On u's night think, in place of the siege as built: calls the coven's pair together, and while it is at the
        piece its vampires wait in the dark near it, as at a siege. True while u does that."""
        p = self.pair
        if p is None:
            st["siege"] = st["wait"] = None
            if self.day >= PAIR_NIGHT[self.bot_skill] and self.pair_day != self.day and self.t >= self.pair_next:
                self._pair_call(u, st, lights)
            return False
        if u.pid not in p["pids"] or all(m["stage"] in ("in", "back") for m in p["of"].values()) or \
                self._known_segment(p["bid"]) is None:
            st["siege"] = st["wait"] = None
            return False
        st["siege"] = p["bid"]
        if self._lead_waits(u):
            return self.lead_wait(u, st)
        if st["wait"] is None and self.t >= st["wait_next"]:
            st["wait"], st["ring"] = self._siege_wait(u, p["bid"], rings=SIEGE_RINGS[st["ring"]:][:1]), (st["ring"] + 1) % len(SIEGE_RINGS)
            if st["wait"] is None and not st["ring"]:
                st["wait_next"] = self.t + SIEGE_RETRY_S * self._f()
        return self._siege_stand(u, st)

    def _pair_beasts(self, u):
        """The two to send, a bear before a boar, one of each if there are, the strongest, then the nearest to u: or None."""
        held = sorted((c.sub != "bear", -c.hp, math.hypot(c.x - u.x, c.y - u.y), c.uid, c) for o in self.units.values()
                      if o.kind == self.VAMPIRE and o.alive and o.pid in self.bots for c in self.batterers(o.pid))
        if len(held) < PAIR:
            return None
        other = next((h for h in held if h[0] != held[0][0]), held[1])
        return held[0][-1], other[-1]

    def _pair_call(self, u, st, lights):
        """Calls the pair: the piece, the dark spot, each one's way there, the dark's edge, one step a think (its slot's time)."""
        from .fang_assault import FAR_FROM_M, PIECE_TRIES
        two = self._pair_beasts(u)
        if two is None or self.night_kills.get(self.day, 0) >= self.aim_tonight() or not self._pair_whole(two):
            st["call"] = None
            return
        call = st["call"]
        if call is None or call["uids"] != [c.uid for c in two] or call["bid"] is not None and self._known_segment(call["bid"]) is None:
            call = st["call"] = {"bid": None, "uids": [c.uid for c in two], "no": []}
        if call["bid"] is None:  # the piece
            call.update(bid=self._pair_piece(u, call["no"]), spot=None, ways=[], ring=FAR_FROM_M, far=None, towers=self._known_towers())
            if call["bid"] is None:
                st["call"] = None
            return
        if call["spot"] is None:  # one ring a think, the nearest first
            if not self._pair_far_ring(call):
                self._pair_no(st, call, PIECE_TRIES)
            return
        if len(call["ways"]) < PAIR:
            way = self.round_way(two[len(call["ways"])], *call["spot"])
            if way is None:
                self._pair_no(st, call, PIECE_TRIES)
            else:
                call["ways"].append(way)
            return
        st["call"], limit = None, 0.0
        for c, way in zip(two, call["ways"]):
            walk = sum(math.dist(a, b) for a, b in zip([(c.x, c.y), *way], way))
            limit = max(limit, walk / c.base * GATHER_SLACK + GATHER_MORE_S)
        bid = call["bid"]
        x0, y0, x1, y1 = self.vrows[bid][0][2:6]
        self.pair = {"day": self.day, "bid": bid, "spot": call["spot"], "gap": ((x0 + x1) / 2, (y0 + y1) / 2),
                     "face": self._piece_face(bid),
                     "lead": u.uid, "edge": self._pair_edge(u, bid), "with": False,  # its vampire: the one that called
                     "until": self.t + limit * self._f(), "pids": {c.pid for c in two} | {u.pid}, "uids": call["uids"],
                     "subs": [c.sub for c in two], "saw": {},  # saw: who struck, and whether a human saw it do so
                     "called": self.t, "sent": None, "blow": None, "down": None, "off": None,
                     "of": {c.uid: {"stage": "gather", "k": k, "way": way, "bid": bid, "t": self.t, "then": "in",
                                    "prey": None, "seen": self.t, "last": None, "thru": False, "skip": set(),
                                    "hunt": {"goal": None, "been": [], "round": 0}}
                            for k, (c, way) in enumerate(zip(two, call["ways"]))}}
        self.pair_log.append(self.pair)
        for c in two:
            self._pair_stand(c)

    def _pair_no(self, st, call, tries):
        """No dark spot or way for this piece: the next best, and after a few of them a while later again."""
        call["no"].append(call["bid"])
        call["bid"] = None
        if len(call["no"]) >= tries:
            st["call"], self.pair_next = None, self.t + PAIR_AGAIN_S * self._f()

    # ------------------------------------------------------------------------------------------- the beasts' side
    def _pair_stand(self, c):
        c.target = c.prey = None
        self._halt(c)

    def _pair_release(self, c):
        """c's part is over: it follows its vampire again as built."""
        self._pair_stand(c)
        self.pair["of"].pop(c.uid, None)
        if not self.pair["of"]:
            self.pair = None

    def pair_over(self):
        """The night's end, or the pair is off: whoever is left lets go of everything."""
        if self.pair is not None:
            for uid in self.pair["of"]:
                c = self.units.get(uid)
                if c is not None and c.alive:
                    self._pair_stand(c)
            self.pair = None

    def _pair_off(self, why):
        """Called off before it was sent: whoever is left goes back, and the coven may call one again later tonight."""
        self.pair["off"] = why
        self.pair_next = self.t + PAIR_AGAIN_S * self._f()
        self.pair_over()

    def pair_tick(self):
        """Once a tick, before the units move: who of the pair is gone, who may go."""
        p = self.pair
        if p is None:
            return
        for uid in list(p["of"]):
            c = self.units.get(uid)
            if c is None or not c.alive or c.side != self.VAMPIRES_SIDE or c.pid not in self.bots:
                if p["sent"] is None:
                    self._pair_off("lost one")
                    return
                del p["of"][uid]
        if not p["of"]:
            self.pair = None
            return
        go = []
        if p["sent"] is None:
            there = all(m["stage"] == "wait" for m in p["of"].values())
            if there:
                p["until"] = max(p["until"], self.t + GATHER_MORE_S * self._f())  # (a fight may take one off its spot again)
            if self.t >= p["until"]:
                self._pair_off("not there in time")
            elif there and not self._pair_whole([self.units[uid] for uid in p["of"]]):
                self._pair_off("hurt")
            elif there and self.pair_start():
                p["sent"], self.pair_day, self.pair_hurt = self.t, self.day, None
                go = [m for m in p["of"].values() if m["k"] == 0]
                for m in p["of"].values():
                    if m["k"] and p["edge"] is not None:
                        m["stage"] = "near"
                if p["with"]:
                    self.claw_begin(self.units[p["lead"]])
        elif p["blow"] is not None or len(p["of"]) < PAIR or self.t - p["sent"] >= WALL_BY_S * self._f():
            go = [m for m in p["of"].values() if m["stage"] in ("wait", "near")]
        for m in go:
            m["stage"], m["t"] = "wall", self.t

    def pair_creature(self, c):
        """Beast c's tick while it is one of the pair. True when this moved it."""
        m = self.pair_of(c)
        if m is None:
            return False
        if m["stage"] in ("gather", "wait") and c.target is not None:
            return False  # struck in the dark: it answers as built
        c.mult, c.prey = 1.0, None
        {"gather": self._pair_gather, "wait": self._pair_gather, "near": self._pair_near, "wall": self._pair_wall, "in": self._pair_in,
         "back": self._pair_back}[m["stage"]](c, m)
        return True

    def _pair_goto(self, c, x, y, repath):
        """`_goto` for a beast; False when there is no way there."""
        c.job = None
        self._goto(c, x, y, layer="o", repath=repath)
        none, c.job = c.job is not None, None  # `_goto` found none: it says "hold"
        return not none

    def _pair_gather(self, c, m):
        way = m["way"]
        while len(way) > 1 and math.dist(way[0], (c.x, c.y)) <= 2.0:
            way.pop(0)
        if len(way) == 1 and math.dist(way[0], (c.x, c.y)) <= GATHER_R:
            m["stage"] = "wait"
            self._halt(c)
            return
        m["stage"] = "gather" if self.pair["sent"] is None else "wait"  # (a fight took it off its spot)
        if not self._pair_goto(c, *way[0], repath=1.0) and self.pair["sent"] is None:
            self._pair_off("no way")

    def _pair_near(self, c, m):
        """To the dark's edge before the piece; it leaves it at the first blow."""
        c.target = None
        if math.dist(self.pair["edge"][1], (c.x, c.y)) <= THERE_M or not self._pair_goto(c, *self.pair["edge"][1], repath=1.0):
            self._halt(c)

    def _pair_wall(self, c, m):
        bid = m["bid"]
        if self._known_segment(bid) is None or bid not in self.buildings and math.dist(self._pair_front(c, m), (c.x, c.y)) <= THERE_M:
            # its side sees that it fell or that its bar is broken, or it stands before it itself
            self.pair["down"] = self.pair["down"] or self.t
            m["stage"], m["seen"] = m["then"], self.t
            self._pair_stand(c)
            return
        if c.target == ("b", bid):
            return
        c.target = None  # an arrow or a blow never takes it off the wall
        if self.engage(c, None, bid):
            self._halt(c)
        elif self.t - m["t"] >= WALL_BY_S * self._f() or not self._pair_goto(c, *self._pair_front(c, m), repath=1.0):
            if m["then"] == "back":
                self._pair_release(c)
            else:
                m["stage"] = "back"

    def _pair_front(self, c, m):
        """Where c stands to strike its piece, as its side remembers it: before the face `_piece_face` chose, the two side by side. From
        inside (`then` back) the nearest point of it."""
        x0, y0, x1, y1 = self.vrows[m["bid"]][0][2:6]
        if m["then"] == "back":
            return min(max(c.x, x0), x1), min(max(c.y, y0), y1)
        dx, dy = self.pair["face"]
        side = STAND_M if m["k"] else -STAND_M
        return (x0 + x1) / 2 + dx * ((x1 - x0) / 2 + STAND_M) + side * abs(dy), (y0 + y1) / 2 + dy * ((y1 - y0) / 2 + STAND_M) + side * abs(dx)

    def _pair_sees(self, c, v):
        return v is not None and v.alive and v.side == self.HUMANS_SIDE and v.post is None and \
            math.hypot(v.x - c.x, v.y - c.y) <= PAIR_REACH_M and self.sees(c, v) and self.unit_los(c, v)

    def _pair_in(self, c, m):
        if self.night_kills.get(self.day, 0) >= self.aim_tonight():
            m["stage"] = "back"
            self._pair_stand(c)
            return
        if (self.tick_no + c.uid) % 5 == 0:
            self._pair_look(c, m)
        if m["prey"] is None:
            c.target = None
            if not m["thru"]:  # into the gap, and from there on into the village
                if math.dist(self.pair["gap"], (c.x, c.y)) > 1.0 and self.t - m["seen"] < WALL_BY_S * self._f() and \
                        self._pair_goto(c, *self.pair["gap"], repath=1.0):
                    return
                m["thru"], m["seen"] = True, self.t
            u = self.creature_owner(c)
            if u is None:
                self._halt(c)
            else:
                self._pair_goto(c, *self._inside_goal(c, u, m["hunt"]), repath=1.0)
            return
        m["thru"] = True
        v, (x, y) = self.units.get(m["prey"]), m["last"]
        if c.target == m["prey"]:
            if math.dist((x, y), (c.x, c.y)) <= CLOSE_M + 1.0:
                return  # `_strike` closes in
            c.target = None
        if v is not None and m["seen"] == m["look"] and math.dist((x, y), (c.x, c.y)) <= CLOSE_M and \
                not self.reach_blocked(c, v) and self.engage(c, v.uid):
            c.path, c.preq, c.dest = [], None, None
        elif math.dist((x, y), (c.x, c.y)) <= 0.5:
            self._halt(c)  # where it last saw them
        elif not self._pair_goto(c, x, y, repath=1.0):
            m["skip"].add(m["prey"])  # nobody it can get at
            m["prey"] = None

    def _pair_look(self, c, m):
        """Four times a second: does it still see the one it goes for; else, or with none, the nearest person it sees."""
        v = self.units.get(m["prey"])
        m["look"] = self.t
        if self._pair_sees(c, v):
            m["seen"], m["last"] = self.t, (v.x, v.y)
            return
        near = sorted((math.hypot(x.x - c.x, x.y - c.y), x.uid, x) for x in self.near(c.x, c.y, PAIR_REACH_M)
                      if x.side == self.HUMANS_SIDE and x.alive and x.post is None and x.uid not in m["skip"] and self.sees(c, x))
        v = next((x for _d, _uid, x in near if self.unit_los(c, x)), None)
        if v is not None:
            m.update(prey=v.uid, seen=self.t, last=(v.x, v.y))
        elif self.t - m["seen"] >= LOOK_IN_S * self._f():
            m["prey"] = None

    def _pair_back(self, c, m):
        """Out by the gap to the dark spot it came from; from there it follows its vampire as built."""
        c.target = None
        if math.dist(self.pair["spot"], (c.x, c.y)) <= GATHER_R:
            self._pair_release(c)
        elif not self._pair_goto(c, *self.pair["spot"], repath=1.0):
            near = [(self._rect_dist(b, c.x, c.y), b.bid) for b in map(self.buildings.get, self.vknown)
                    if b is not None and b.solid and self.batters(c, b) and self._known_segment(b.bid) is not None]
            if near:
                m.update(stage="wall", then="back", bid=min(near)[1], t=self.t)
            else:
                self._pair_release(c)

    # ------------------------------------------------------------------------------------------- what comes of it
    def pair_blow(self, c):
        """Beast c struck a wall or gate."""
        if self.pair_of(c) is not None:
            self.pair["blow"] = self.pair["blow"] or self.t
            v = self._visit_now(self.creature_owner(c))
            if v is not None:
                v["shown"] = True  # item 8: that was tonight's contact, no lunge after it
            saw = self.pair["saw"]
            saw[c.uid] = saw.get(c.uid, False) or c.uid in self.seen.get(self.HUMANS_SIDE, ())

    def pair_line(self, by, where, stone):
        """The dawn line for a piece the pair broke, if a human saw both strike it; else None (the line as built)."""
        if self.pair_of(by) is None or list(self.pair["saw"].values()) != [True] * PAIR:
            return None
        a, b = self.pair["subs"]
        who = f"Two {a}s" if a == b else f"A {a} and a {b}"
        return f"{who} broke the {where}." + ("" if stone else " Stone holds it.")

    def pair_stops_blow(self, c):
        """The coven has its aim: no more people by the pair, whatever blow is under way."""
        return self.pair_of(c) is not None and self.night_kills.get(self.day, 0) >= self.aim_tonight()

    # ------------------------------------------------------------------------------------------- the gap
    def gap_seen(self, row):
        """The vampires' side sees that a building of its memory is gone: a wall or gate leaves a gap."""
        if row[11] and fang_village.KINDS[row[1]] in ("wall", "gate"):
            self.vgaps[row[0]] = ((row[2] + row[4]) / 2, (row[3] + row[5]) / 2)

    def known_gaps(self):
        """The middles of the gaps its side knows and hasn't seen closed since; none where the pair's rules don't hold."""
        if not self.vgaps or not self.pairs():
            return ()
        built, out = self._known_built(), self._known_outside()  # not from outside: a wall goes round it since
        for bid in [k for k, at in self.vgaps.items() if (c := self.nav.cell_of(*at)) in built or out is not None and c not in out]:
            del self.vgaps[bid]
        return self.vgaps.values()
