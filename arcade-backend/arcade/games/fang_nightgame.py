"""Of Fire and Fang, what the bot vampires live on beside a person ("Numbers (VB4)", points 6 to 11, in
docs/arcade/of-fire-and-fang.md). Everything here holds only where a person has a seat with the humans (`beside_person`);
all-bot villages stay as they are, and nothing decides for a person's vampire: only the game at nightfall is there for it too.

- `night_game`: at nightfall each herd that still has a deer grows to 1 + the living vampires, out of people's sight.
- `round_way`: the dark way round the lit village to a herd, a den or a deer it saw, by the lights its side remembers.
- `bot_seek`: hungry to a herd, else (Normal, Hard, up to second 150) to the dens of the bear and boar it still wants. At a
  den it stands in the dark, 8 s at each of two spots.
- `lunge_waits`, `pair_holds`: beasts before the blow, and the pair's blow instead of its own.
- `edge_blow`: one blow at the building where the dark is nearest, from `edge_blood` on.

Fair perception: herds' grounds and dens are map data (public, like the village centre); whether anything is there it sees
for itself. Lights, buildings and bows are what its side or it itself remembers."""
import math
from types import SimpleNamespace

from . import fang_maps, fang_village
from .fang_botnight import DEN_RING_M, SIEGE_SPECIES

GAME_MAX = 3  # new ones a herd and nightfall
GAME_TRIES = 8  # spots tried for each, out of people's sight
STUCK_S = 2.0
BEAST_BY_S = 150.0  # x f: a bear or boar is called until then (all-bot villages: fang_bots.BEAST_RITUAL_BY_S)
DEN_SPOT_M = 12.0  # a dark spot this near to the den
DEN_RINGS = (0.0, 4.0, 8.0, 11.5)
DEN_WAIT_S = 8.0  # x f at a spot with no beast in view: one other spot there, then the other den
DEN_APART_M = 6.0
SEEK_AGAIN_S = 5.0  # x f: nowhere to go now: look again
DEER_MOVED_M = 3.0  # its way round is worked out again when the deer moved on this far, once a second at most
DEER_AGAIN_S = 1.0
WALL_BLOOD = 0.35  # point 10: one blow at a building from the edge of the dark
EDGE_LOOK_S = 4.0  # x f: the search for that building takes about this long
EDGE_BY_S = 155.0  # x f: that blow by then
EDGE_TIES = 4  # sides no nearer to the dark than the best one so far, looked at for less threat or a shorter walk


def edge_volleys(depth):
    """Volleys each bow has at it: `depth` m in, a second there, and out again; the first after 0.6 s, one every 2 s."""
    return 1 + math.floor((2.0 * depth / 4.5 + 1.0 - 0.6) / 2.0)


def edge_cost(bows, max_blood, depth):
    from .fang_visit import ARROW_COST, BLOW_COST
    return (ARROW_COST * bows * edge_volleys(depth) + BLOW_COST) / max_blood


def edge_blood(bows, max_blood, depth):
    """The blood share that one blow needs, with `bows` it has seen."""
    from .fang_visit import LINE_RESERVE
    return max(WALL_BLOOD, LINE_RESERVE + edge_cost(bows, max_blood, depth))


class NightGame:
    """Mixin on fang.Game (needs BotNight, BotVisit, BotPair, VampireCore)."""

    def beside_person(self) -> bool:
        """A person plays the humans here."""
        return not self.bot_village()

    # ------------------------------------------------------------------------------------------- 6. the night's game
    def night_game(self):
        """Nightfall. A herd hunted out stays gone, and the dens keep their room under the wild cap for the dawn."""
        if not self.started or not self.beside_person():
            return
        want = 1 + sum(1 for u in self._players() if u.kind == self.VAMPIRE and u.alive)
        herds = [self.herd_alive(i) for i in range(len(self.m["herds"]))]
        room = self.MAX_WILD - getattr(self, "creature_n", 0) - sum(n + fang_village.herd_regrowth(n) for n in herds)
        eyes = [u for u in self.units.values() if u.alive and (u.side == self.HUMANS_SIDE or u.pid is not None and u.pid not in self.bots
                                                               and u.kind == self.VAMPIRE)]
        for i, n in enumerate(herds):
            for _ in range(min(GAME_MAX, want - n) if n > 0 else 0):
                if room <= 0:
                    return
                at = self._unseen_ground(i, eyes)
                a = at and self._herd_animal(i, self.STAG if self.rng.random() < 0.25 else self.HIND)
                if a is None:
                    break
                a.x, a.y = at
                room -= 1

    def _unseen_ground(self, i, eyes):
        """A spot of herd i's ground that no person sees, or None."""
        hd = self.m["herds"][i]
        for _ in range(GAME_TRIES):
            a, d = self.rng.uniform(0, 2 * math.pi), self.rng.uniform(0, hd["r"])
            x, y = self._walkable(hd["x"] + d * math.cos(a), hd["y"] + d * math.sin(a))
            it = SimpleNamespace(x=x, y=y, kind=self.HIND, side=self.WILD_SIDE, lit=self.pool_light(x, y) >= self.T_DETECT)
            if not any(self.sees(e, it) and self.unit_los(e, it) for e in eyes):
                return x, y
        return None

    def wander_stuck(self, u, d):
        """A grazing or roaming animal, `d` m from the spot it ambles to, came no nearer for STUCK_S: it walks into a rock.
        (Beside a person only: a boar stood in a Firelight's light for a whole match. All-bot matches stay equal.)"""
        last = getattr(u, "amble", None)
        if last is None or last[0] is not u.goal or d < last[1] - 0.3:
            u.amble = (u.goal, d, self.t)
            return False
        return self.t - last[2] >= STUCK_S and self.started and self.beside_person()

    # ------------------------------------------------------------------------------------------- 7. round the light
    def round_way(self, u, x, y):
        """The points of a dark way from u to x, y by the lights it knows: straight, or round the lit village. Or None."""
        if self._dark_way(u.x, u.y, x, y):
            return [(x, y)]
        for pts in self._ways_round(u, x, y):
            if all(self._dark_way(*a, *b) for a, b in zip([(u.x, u.y), *pts], pts)):
                return pts
        return None

    def round_go(self, u, way):
        """One think's walk along it. False: the next leg is dark no more (a new light)."""
        while len(way) > 1 and math.hypot(way[0][0] - u.x, way[0][1] - u.y) <= 2.0:
            way.pop(0)
        if not self._dark_way(u.x, u.y, *way[0]):
            return False
        self._goto(u, *way[0], layer="o", repath=1.0)
        return True

    def deer_way(self, u, uid, x, y):
        """Its way to the deer it saw at x, y behind the light, kept until the deer moved on. None: no dark one."""
        r = getattr(u, "deer", None)
        if r is None or r["uid"] != uid or self.t >= r["t"] + DEER_AGAIN_S and (
                r["way"] is None or math.hypot(r["way"][-1][0] - x, r["way"][-1][1] - y) > DEER_MOVED_M):
            r = u.deer = {"uid": uid, "t": self.t, "way": self.round_way(u, x, y)}
        if r["way"] and not self._dark_way(u.x, u.y, *r["way"][0]):
            r["way"] = None
        return r["way"]

    # ------------------------------------------------------------------------------------------- 7 to 9. herds and dens
    def beast_by_s(self):
        """x f: how long after nightfall a bot calls a bear or boar."""
        from .fang_bots import BEAST_RITUAL_BY_S
        return BEAST_BY_S if self.pairs() else BEAST_RITUAL_BY_S

    def _wants_den(self, u, blood):
        """It may look for a bear or boar now: the time, a slot, and the blood to call one (`bot_hunger`'s gate)."""
        nt = self.night_t()
        return nt is not None and self.pairs() and nt <= self.beast_by_s() * self._f() and self.wants_batterer(u) and \
            blood >= self.bot_hunger(u)

    def _dens_left(self, u):
        """The dens it hasn't been to tonight, of the species it lacks, within DEN_RING_M of its prowl ring: indices."""
        from .fang_vampire import PROWL_OUT_M
        held, been = {c.sub for c in self.batterers(u.pid)}, self.bn(u)["dens"]
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        far = self.known_lit_r() + PROWL_OUT_M + DEN_RING_M
        return [i for i, d in enumerate(self.m.get("dens", ())) if d["kind"] in SIEGE_SPECIES and d["kind"] not in held and
                i not in been and math.hypot(d["x"] - vx, d["y"] - vy) <= far]

    def bot_seek(self, u, blood, hunger):
        """A night think with nobody to hunt: on its way to a herd or a den, or looking for one. True while it moves u."""
        from .fang_visit import LOOK_S
        st = self.bn(u)
        s = st["seek"]
        if s is not None and not (blood < hunger if s["kind"] == "herd" else
                                  self._wants_den(u, blood) and s["sub"] not in {c.sub for c in self.batterers(u.pid)}):
            s = st["seek"] = None
        if s is None:
            v = self.visit_of(u)
            if v["look"] - self.t > LOOK_S - 0.01 or v["edge"] is not None:
                return False  # its visit searched on this think
            s = st["seek"] = self._seek_next(u, st, blood, hunger)
            if s is None:
                return False
            u.goal = None
        if s["since"] is None and math.hypot(s["way"][-1][0] - u.x, s["way"][-1][1] - u.y) > 1.5:
            if self.round_go(u, s["way"]):
                return True
            st["seek"] = None  # a light went on across it
            st["dens"].discard(s["i"] if s["kind"] == "den" else None)
            return False
        self._halt(u)
        if s["kind"] == "herd":
            st["seek"] = None  # there, and none it may take in view
            return False
        if s["since"] is None:
            s["since"] = self.t
        if self.t - s["since"] < DEN_WAIT_S * self._f():
            return True
        way = self.round_way(u, *s["spots"][0]) if s["spots"] else None
        if way is None:
            st["seek"] = None
        else:
            s.update(way=way, since=None, spots=[])
        return True

    def _seek_next(self, u, st, blood, hunger):
        """Where to: the nearest herd it hasn't looked over lately while hungry, else a den. One way worked out a think."""
        from .fang_vampire import HERD_REVISIT_S
        q = st["seeks"]
        if not q:
            if self.t < st["seek_t"]:
                return None
            st["seek_t"] = self.t + SEEK_AGAIN_S * self._f()
            been = getattr(u, "herds_seen", None) or {}
            if blood < hunger:
                q += sorted((math.hypot(h["x"] - u.x, h["y"] - u.y), "herd", i, None) for i, h in enumerate(self.m["herds"])
                            if self.t - been.get(i, -1e9) > HERD_REVISIT_S * self._f())
            if self._wants_den(u, blood):
                q += sorted((math.hypot(d["x"] - u.x, d["y"] - u.y), "den", i, None) for i in self._dens_left(u)
                            for d in (self.m["dens"][i],))
            if not q:
                return None
        dist, kind, i, spots = q.pop(0)
        if kind == "herd":
            if blood >= hunger:
                return None
            h = self.m["herds"][i]
            way = self.round_way(u, *self._walkable(h["x"], h["y"]))
            if way is None:
                return None
            if getattr(u, "herds_seen", None) is None:
                u.herds_seen = {}
            u.herds_seen[i] = self.t
            q.clear()
            return {"kind": "herd", "i": i, "sub": None, "way": way, "since": None, "spots": []}
        d = self.m["dens"][i]
        if not self._wants_den(u, blood) or i not in self._dens_left(u):
            return None
        if spots is None:  # its dark spots this think, the way there the next
            spots = self._den_spots(d)
            if spots:
                q.insert(0, (dist, kind, i, spots))
            return None
        way = self.round_way(u, *spots[0])
        if way is None:
            return None
        st["dens"].add(i)
        st["den"] = (float(d["x"]), float(d["y"]))  # the map den it went to (the leak test)
        q.clear()
        return {"kind": "den", "i": i, "sub": d["kind"], "way": way, "since": None, "spots": spots[1:]}

    def _den_spots(self, d):
        """The dark spot within DEN_SPOT_M of den d by the lights it knows that is nearest to it, and another one
        DEN_APART_M from that."""
        out = []
        for r in DEN_RINGS:
            for k in range(8 if r else 1):
                x, y = self._walkable(d["x"] + r * math.cos(k * math.pi / 4), d["y"] + r * math.sin(k * math.pi / 4))
                if math.hypot(x - d["x"], y - d["y"]) > DEN_SPOT_M or out and math.dist(out[0], (x, y)) < DEN_APART_M or \
                        self.bot_light(x, y) >= self.T_DETECT:
                    continue
                out.append((x, y))
                if len(out) == 2:
                    return out
        return out

    # ------------------------------------------------------------------------------------------- 8. beasts before the blow
    def lunge_waits(self, u):
        """u's own lunge waits: it still wants a bear or boar tonight and has a den left to look at, or its coven has two to send. Until second 150, less
        its walk to the edge of the light and the search for the spot."""
        from .fang_visit import LAST_ENTRY_S
        if not self.pairs():
            return False
        f = self._f()
        walk = max(0.0, math.hypot(u.x - self.m["village"]["x"], u.y - self.m["village"]["y"]) - self.known_lit_r()) / 4.5
        if self.night_t() >= (BEAST_BY_S - walk - EDGE_LOOK_S) * f:
            return False
        v = self.visit_of(u)
        if self.left - self.blow_home_s(u, v, self.home_need_s(u)) <= (LAST_ENTRY_S + walk + 2 * EDGE_LOOK_S) * f:
            return False  # any later and there is no night left for a blow: one contact a night comes first
        seek = self.bn(u)["seek"]
        going = seek is not None and seek["kind"] == "den" or bool(self._dens_left(u))
        return self.wants_batterer(u) and going or self._pair_tonight(u)

    def blow_home_s(self, u, v, need):
        """The night it keeps for the walk home (`home_need_s` reckons the longest there is) while its blow waited for the
        beasts or a gap is open: the way it really has, once a second."""
        from .fang_vampire import BOT_HOME_MARGIN
        from .fang_visit import LAST_ENTRY_S
        if not self.pairs() or v["contact"] and not self.known_gaps() or self.left > need + LAST_ENTRY_S * self._f():
            return need
        if self.t >= v["home_t"]:
            nx, ny = (u.nest or u.home)[:2]
            v["home_t"], way = self.t + 1.0, self._home_way(u, nx, ny)[2]
            v["home"] = way / fang_maps.unit_speed(u.base, self.speed) * BOT_HOME_MARGIN + 10 * self._f()
        return min(need, v["home"])

    def _pair_tonight(self, u):
        """The coven's two may still give u its contact tonight: under way with one of u's, or held and not sent yet."""
        from .fang_pair import PAIR_NIGHT
        if self.pair is not None:
            return u.pid in self.pair["pids"] and self.pair["blow"] is None
        if self.day < PAIR_NIGHT[self.bot_skill] or self.pair_day == self.day:
            return False
        two = self._pair_beasts(u)
        return two is not None and u.pid in {c.pid for c in two}

    def pair_holds(self, u):
        """Its beasts are called to a wall or at it: it waits in the dark near the piece until that fell. With no blow by
        second 150 it goes for its own."""
        p = self.pair
        if p is None or u.pid not in p["pids"] or p["blow"] is None and self.night_t() >= BEAST_BY_S * self._f():
            return False
        return any(m["stage"] in ("gather", "wait", "wall") for m in p["of"].values())

    def may_feint(self, u):
        """Beside a person no step into the rim's light while its blow waits for the beasts, nor once it had its contact."""
        v = self._visit_now(u)
        return not self.beside_person() or not (v is not None and v["contact"] or self.lunge_waits(u))

    def gap_waits(self, u, blood):
        """A piece of the ring is down as far as its side knows, and it has the blood and the aim to go in there: no animal
        and no den before that. It waits in the dark by the gap for somebody its visit may go for, until the gap is closed."""
        from .fang_visit import ENTER_BLOOD
        v = self._visit_now(u)
        return blood >= ENTER_BLOOD and v is not None and v["stage"] == "approach" and bool(self.known_gaps()) and \
            self.night() and self.aim_room(u)

    def gap_stand(self, u):
        """One think's walk to the dark spot by the nearest gap, or standing there. False: it knows none. As close to the gap
        as the dark goes, for it looks in through 2 m of wall; where an arrow found it, further off."""
        from .fang_botnight import SHOT_M, SIEGE_RETRY_S, SIEGE_RINGS, SIEGE_WAIT_R
        st = self.bn(u)
        g = st["gap"]
        if g is None or g["at"] not in self.vgaps.values():
            at = min(self.vgaps.values(), key=lambda q: math.hypot(q[0] - u.x, q[1] - u.y))
            g = st["gap"] = {"at": at, "spot": None, "ring": -1, "next": -math.inf}
        if g["spot"] is not None and not self._dark_way(u.x, u.y, *g["spot"]):
            g.update(spot=None, ring=-1)  # a light went on
        if g["spot"] is None:
            if self.t < g["next"]:
                return False
            if g["ring"] < 0:
                ent = self._visit_entry(u, *g["at"], SIEGE_WAIT_R, start=0.0)
                if ent is not None and not any(math.dist(q, ent[1]) < SHOT_M for q in st["shot"]):
                    g["spot"] = ent[1]
            else:
                g["spot"] = self._siege_wait(u, None, rings=SIEGE_RINGS[g["ring"]:][:1], at=g["at"])
            g["ring"] = (g["ring"] + 1) % len(SIEGE_RINGS)
            if g["spot"] is None:
                g["next"] = -math.inf if g["ring"] else self.t + SIEGE_RETRY_S * self._f()
                return bool(g["ring"])
        x, y = g["spot"]
        if math.hypot(x - u.x, y - u.y) > 1.5:
            self.bot_walk(u, x, y)
        else:
            self._halt(u)
        return True

    def shot_waiting(self, u):
        """An arrow came at it while it waited near its beasts' piece or a gap: another dark spot."""
        st = self.bn(u)
        if self.pairs() and st["gap"] is not None and st["gap"]["spot"] is not None:
            st["shot"].append(st["gap"]["spot"])
            st["gap"].update(spot=None, ring=-1)
        if self.pairs() and st["wait"] is not None:
            st["shot"].append(st["wait"])
            st["wait"] = None

    # ------------------------------------------------------------------------------------------- 10. one blow at a wall
    def blow_need(self, u, bows, depth=0.0):
        """The blood share a lunge at a building needs."""
        from .fang_visit import lunge_blood
        return edge_blood(bows, u.max, depth) if self.beside_person() else lunge_blood(bows, u.max, depth)

    def blow_line(self, u, v):
        """It turns back before that blow only once it lost all it was reckoned to cost."""
        bows = self.bows_near(u, *v["at"])
        return edge_blood(bows, u.max, v["depth"]) - edge_cost(bows, u.max, v["depth"])

    def _edge_sides(self, kinds):
        """[(at least so many metres to the dark, bid, x, y)] of the sides of the buildings of these kinds its side remembers,
        the nearest to the dark first."""
        pools, out = self.known_pools() if self.lights_on() else (), []
        for bid, (row, _light) in self.vrows.items():
            if not (row[11] and 0 <= row[1] < len(fang_village.KINDS) and fang_village.KINDS[row[1]] in kinds):
                continue
            x0, y0, x1, y1 = row[2:6]
            cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
            for x, y in ((x0 - 1.6, cy), (x1 + 1.6, cy), (cx, y0 - 1.6), (cx, y1 + 1.6)):
                deep = 0.0
                for lx, ly, r in pools:
                    dx, dy = lx - x, ly - y
                    if dx * dx + dy * dy < (r - deep) ** 2 and r > deep:
                        deep = r - math.sqrt(dx * dx + dy * dy)
                out.append((deep, bid, x, y))
        return sorted(out)

    def edge_blow(self, u, humans, v, show):
        """(the search is over, the pick as `_visit_building`'s or None): of the walls, gates, towers and storehouses its side
        remembers the side where the dark is nearest, then with the least threat, then the shortest walk; one side a think.
        One it can strike by second 155 (120 while that is still possible) goes before a later one."""
        from .fang_visit import APPROACH_S, ENTRY_GAP_M, ENTRY_SHARE_M, FIRST_BLOW_S, LUNGE_KINDS, LUNGE_MAX_M, VISIT_SPEED, WALK_SLACK
        from .fang_vampire import THREAT_R
        if v["edge"] is None or self.t - v["edge"][2] > 1.0:  # (or broken off a while ago)
            sides = self._edge_sides(LUNGE_KINDS)
            sides.sort(key=lambda s: (round(s[0]), math.hypot(s[2] - u.x, s[3] - u.y)))
            v["edge"] = [sides, None, self.t, EDGE_TIES]
            return False, None
        sides, best, _t, ties = v["edge"]
        v["edge"][2] = self.t
        nt = self.night_t() / self._f()
        by = FIRST_BLOW_S if nt + 30.0 <= FIRST_BLOW_S else EDGE_BY_S
        good = best is not None and not best[0][0] and (not best[0][1] or nt + 2.0 > by)  # (all of them too late: the nearest to the dark)
        if good and sides and round(sides[0][0]) == best[0][2]:
            v["edge"][3] -= 1  # as near to the dark: a few of them, not the whole ring
        if sides and not (good and (round(sides[0][0]) > best[0][2] or ties <= 0)):
            _d, bid, x, y = sides.pop(0)
            while sides and not self._known_free(x, y):
                _d, bid, x, y = sides.pop(0)  # that side is built on
            ent = self._visit_entry(u, x, y, min(self.deep_reach(), best[0][2] + 1.0) if good else self.deep_reach(), n=12, start=0.0,
                                    gap=ENTRY_SHARE_M) if self._known_free(x, y) else None
            if ent is not None and (ent[0] > 0 or not show) and \
                    u.hp >= edge_blood(self.bows_near(u, x, y), u.max, ent[0]) * u.max and \
                    (ent[0] <= LUNGE_MAX_M or self.wound_affords(u, None, x, y, humans, ent[0])):
                depth, stand = ent
                known = self._mem(u).seen
                threat = sum(self._dps_of(h, known) for h in humans if math.hypot(h.x - x, h.y - y) <= THREAT_R)
                beside = any(math.hypot(ox - stand[0], oy - stand[1]) < ENTRY_GAP_M for ox, oy in (
                    o["stand"] for q, o in self._visits() if q is not u and o["stand"] is not None))
                walk = self._walk_s(u, *stand) * WALK_SLACK
                score = (beside, nt + walk + depth / VISIT_SPEED + 1.0 > by, round(depth), threat, walk, bid)
                if walk < APPROACH_S and (best is None or score < best[0]):
                    v["edge"][1] = (score, {"bid": bid, "at": (x, y), "depth": depth, "stand": stand})
            return False, None
        v["edge"] = None
        return True, best and best[1]
