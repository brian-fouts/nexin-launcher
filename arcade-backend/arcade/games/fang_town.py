"""Of Fire and Fang, choosing the town plan: the offer, the vote and the switch (docs/arcade/of-fire-and-fang.md "Town
plans" and "Numbers (TP)" items 5 and 8, docs/tech TP-R5 to TP-R13; build plan step 26). The layouts are in fang_plans.

- Only persons vote and propose, by an act of their own. A village only bots run takes the random default at once and
  changes only at a dawn when its plan has gone off the offer. A person who is idle, away or gone keeps the seat, so
  with one in the village no bot decides anything here.
- The clocks run in real seconds at every match speed: people read, not villagers.
- `town_plan` and everything about it is for the human side alone. It has its own version (`town_ver`), which goes into
  the humans' static key only: `static_version` is a watcher's key and would tell the moment of a change.
- A switch is one assignment. No building, site, stock, order or job is touched."""
import hashlib
import heapq
import math
import random

from . import fang_maps, fang_plans
from .fang_village import KINDS, why_

VOTE_S, PAUSE_S = 30.0, 60.0  # real seconds, never x f (TP-R10)
PROPOSE_R = 8.0  # m from the middle of a standing storehouse
LATEST_S = 60.0  # x f before nightfall: the last moment for a proposal
SEND_S = 2.0  # an open vote goes out this often, beside once on a change

QUARRY_R, TREES_R = 60.0, 40.0  # walking metres from the storehouse
WATCH = (25.0, 60.0)  # a place worth a post is this far out; Watchposts needs WATCH_N of quarry, trees, herd
WATCH_N = 2
FIRELIGHT_WOOD = 16  # one night of its four braziers
OK, GONE, SHORT = 0, 1, 2  # why a plan can't be picked now: its resource is gone, the wood is short

STONE_RING, FIRELIGHT, WATCHPOSTS = range(3)  # the wire's numbers: fang_plans.PLAN_IDS
VOTED, DEFAULT, KEPT, AT_ONCE = range(4)  # how a round ended (fx `plan`)

_WALKS = {}  # map hash -> {(x, y): walking metres}: the land alone, so it is the same in every match


def walks(m, key):
    """Walking metres from the village's storehouse to the quarry, each wood and each herd, over the open land.
    Buildings don't count: a wall that fell unseen must not change the offer. `key`: map m's hash. Worked out once a
    process, for the map in use as the server starts (fang.py)."""
    hit = _WALKS.get(key)
    if hit is None:
        nav = fang_maps.build_nav(m)
        far = _spread(nav, *m["village"]["storehouse"])

        def to(x, y):
            return min((far[k] for k in nav.cells_near(x, y, 4.0) if k in far), default=math.inf)
        quarry = next((r for r in m["resources"] if r["kind"] == "stone" and not r.get("face")), None)
        hit = _WALKS[key] = {
            "quarry": to(quarry["x"], quarry["y"]) if quarry is not None else math.inf,
            "trees": [to(r["x"], r["y"]) for r in m["resources"] if r["kind"] == "wood"],
            "herds": [to(h["x"], h["y"]) for h in m["herds"]]}
    return hit


def _spread(nav, x, y):
    """Dijkstra over the walkable cells from x, y: {cell: metres}. A diagonal step needs both its corners open."""
    start = min(nav.cells_near(x, y, 6.0), key=lambda k: math.dist(nav.center(k), (x, y)))
    out, heap, w, h, walk = {}, [(0.0, start)], nav.w, nav.h, nav.walk
    while heap:
        d, k = heapq.heappop(heap)
        if k in out:
            continue
        out[k] = d
        j, i = divmod(k, w)
        for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            a, b = i + di, j + dj
            if 0 <= a < w and 0 <= b < h and walk[b * w + a] and b * w + a not in out and \
                    (not (di and dj) or walk[j * w + a] and walk[b * w + i]):
                heapq.heappush(heap, (d + nav.cell * math.hypot(di, dj), b * w + a))
    return out


def places(far, gone=()):
    """How far each kind of place worth a watchpost misses WATCH, the nearest first (0: it lies in it)."""
    lo, hi = WATCH
    herds = [d for i, d in enumerate(far["herds"]) if i not in gone]
    miss = [min((max(lo - d, d - hi, 0.0) for d in ds), default=math.inf)
            for ds in ([far["quarry"]], far["trees"], herds)]
    return sorted(miss)


def fits(far):
    """The plans this land offers (TP item 5): those whose resource is near; with fewer than two, the nearest miss too."""
    miss = {STONE_RING: max(0.0, far["quarry"] - QUARRY_R), FIRELIGHT: max(0.0, min(far["trees"], default=math.inf) - TREES_R),
            WATCHPOSTS: places(far)[WATCH_N - 1]}
    order = sorted(miss, key=lambda p: (miss[p], p))
    n = max(2, sum(1 for d in miss.values() if d == 0.0))
    return sorted(order[:n])


class Round:
    """One open vote."""
    __slots__ = ("no", "end", "offer", "by", "want", "picks", "seq")

    def __init__(self, no, end, offer, by=0, want=-1):
        self.no, self.end, self.offer = no, end, offer  # offer: [(plan, OK / GONE / SHORT), ...]
        self.by, self.want = by, want  # the proposer's uid and plan (0, -1: the vote at the start)
        self.picks = {}  # pid -> (plan, when: a count, so two in one tick keep the order they came in)
        self.seq = 0


class TownPlans:
    """Mixin for `fang.Game` (needs fang_village.Village and fang_botplan.BotPlans)."""

    def _town_init(self):
        self.town_plan = -1  # the plan in force; -1 until the first vote is over
        self.town_ver = 0
        self.town_out = set()  # `fang_plans.ident` of pieces a person took down: out until a plan is chosen again
        self.town_offer = []  # [(plan, OK / GONE / SHORT)] as last checked: at the start, each dawn, each proposal
        self.town_default = -1
        self.town_round = None
        self.town_rounds = 0
        self.town_ended = -1e9  # when the last vote was over
        self.town_changed = -1e9  # the open vote changed: the tick
        self.town_lays = []  # the three layouts for this village
        self.town_gone = set()  # herds the humans know to be hunted out
        self._town_scarce = set()  # what is on offer and can't be picked, the plan in force included
        self._town_rng = None

    def _town_begin(self):
        """At match start, after everybody has a seat."""
        # its own random numbers, from the match's without drawing any: later rolls, which vampires see, stay where they
        # are, and nobody can work back from them to the default
        seed = hashlib.sha256(repr(self.rng.getstate()).encode()).digest()
        self._town_rng = random.Random(int.from_bytes(seed[:8], "big"))
        n = self.tower_count()
        self.town_lays = [fang_plans.layout(p, self.s0, n) for p in fang_plans.PLAN_IDS]
        self._town_check()
        self.town_default = self._town_rng.choice([p for p, why in self.town_offer if why == OK])
        if self.bot_village():
            self.switch_plan(self.town_default)
        else:
            self._town_open()

    # ------------------------------------------------------------------------------------------- the offer
    def _town_check(self):
        """What is on offer now, and what of it can't be picked. The plan in force always can (item 5: scarce)."""
        far, out = walks(self.m, self.map_hash), []
        for p in fits(far):
            why = OK
            if p == WATCHPOSTS and places(far, self.town_gone)[WATCH_N - 1] > places(far)[WATCH_N - 1]:
                why = GONE
            elif p == FIRELIGHT and self.res["wood"] < FIRELIGHT_WOOD:
                why = SHORT
            out.append((p, why))
        self._town_scarce = {p for p, why in out if why != OK}
        out = [(p, OK if p == self.town_plan else why) for p, why in out]
        if out != self.town_offer:
            self.town_offer = out
            if self.town_plan >= 0:
                self.town_ver += 1  # the humans' static carries it

    def _town_herds(self):
        """A herd is gone once a human stands where it grazed and no animal is left. What a vampire finished off unseen
        stays on the offer until then."""
        from .fang import SIGHT
        reach = SIGHT[self.HUMANS_SIDE]["night" if self.night() else "day"]["see"]
        for i, h in enumerate(self.m["herds"]):
            if i not in self.town_gone and not self.herd_alive(i) and any(
                    u.alive and u.side == self.HUMANS_SIDE and math.hypot(u.x - h["x"], u.y - h["y"]) <= reach
                    for u in self.units.values()):
                self.town_gone.add(i)

    # ------------------------------------------------------------------------------------------- the vote
    def _persons(self):
        """Every person's seat in the village, also of those who are away or gone."""
        return [pid for pid, uid in self.by_pid.items()
                if pid not in self.bots and self.units[uid].side == self.HUMANS_SIDE]

    def _present(self, pid):
        return self.connected.get(pid, True)

    def _town_open(self, by=0, want=-1):
        self.town_rounds += 1
        self.town_round = Round(self.town_rounds, self.t + VOTE_S, list(self.town_offer), by, want)
        self.town_changed = self.tick_no

    def _town_tally(self):
        """{plan: [votes, when the oldest of them was cast]}: only of those who are here now."""
        out = {}
        for pid, (p, when) in self.town_round.picks.items():
            if self._present(pid):
                n, first = out.get(p, (0, when))
                out[p] = (n + 1, min(first, when))
        return out

    def _town_tick(self):
        if self.tick_no % self.TICK == 7:
            self._town_herds()
        r = self.town_round
        if r is None or self.t < r.end - 1e-6:
            return
        votes = self._town_tally()
        first = self.town_plan < 0
        self.town_round, self.town_ended = None, self.t
        if votes:
            self._town_choose(min(votes, key=lambda p: (-votes[p][0], votes[p][1])), VOTED)
        elif first:
            self._town_choose(self.town_default, DEFAULT)
        else:
            self.emit("plan", side=self.HUMANS_SIDE, p=self.town_plan, h=KEPT)

    def _town_choose(self, p, how):
        self.switch_plan(p)
        self.emit("plan", side=self.HUMANS_SIDE, p=p, h=how)

    def switch_plan(self, p):
        """Plan p is in force from now on (TP-R13). Nothing in the village changes."""
        if p != self.town_plan or self.town_out:
            self.town_ver += 1
        self.town_plan, self.town_out = p, set()
        self.bends_switch()

    # ------------------------------------------------------------------------------------------- a person's act (TP-R9)
    def plan_act(self, pid, u, msg):
        """{t:"plan", a:"vote", p, r}: a pick in the open round r. {t:"plan", a:"propose", p}: a new vote, by a hero at
        the storehouse; at once when nobody else is here to ask. `u` is their living hero. Returns why not, or None."""
        a, p, r = msg.get("a"), msg.get("p"), msg.get("r", 0)
        if a == "ask":  # fang_bend
            self.wall_ask(pid, msg)
            return None
        if a not in ("vote", "propose") or type(p) is not int or type(r) is not int or not 0 <= p < len(fang_plans.PLAN_IDS):
            return None
        if not self._follow_rate_ok(pid):
            return why_("too_fast")
        return self._vote(pid, p, r) if a == "vote" else self._propose(pid, u, p)

    def _vote(self, pid, p, r):
        o = self.town_round
        if o is None or r != o.no:
            return None  # too late: it never counts in the next round
        if (p, OK) not in o.offer:
            return why_("plan_off")
        if pid not in o.picks or o.picks[pid][0] != p:  # the same pick again keeps its time
            o.seq += 1
            o.picks[pid] = (p, o.seq)
            self.town_changed = self.tick_no
        return None

    def _propose(self, pid, u, p):
        if self.town_round is not None:
            return why_("plan_open")
        if self.town_plan < 0:
            return None
        if not any(math.hypot(b.cx - u.x, b.cy - u.y) <= PROPOSE_R for b in self.storehouses()):
            return why_("plan_far")
        f = self._f()
        if self.night() or fang_maps.DAY_S * f - self.t % ((fang_maps.DAY_S + fang_maps.NIGHT_S) * f) < LATEST_S * f:
            return why_("plan_night")
        wait = self.town_ended + PAUSE_S - self.t
        if wait > 1e-6:
            return why_("plan_wait", s=math.ceil(wait - 1e-6))
        self._town_check()
        if (p, OK) not in self.town_offer:
            return why_("plan_off")
        if not any(o != pid and self._present(o) and self.units[self.by_pid[o]].alive for o in self._persons()):
            self.town_ended = self.t
            self._town_choose(p, AT_ONCE)
            return None
        self._town_open(u.uid, p)
        return self._vote(pid, p, self.town_rounds)

    # ------------------------------------------------------------------------------------------- seats and dawns
    def set_connected(self, pid, connected):
        super().set_connected(pid, connected)
        if self.town_round is not None and pid in self.by_pid and pid not in self.bots:
            self.town_changed = self.tick_no  # their pick counts, or not, and one who is back sees the vote at once

    def town_dawn(self):
        self._town_herds()
        self._town_check()
        if self.town_plan in self._town_scarce and self.bot_village():
            rest = [p for p, why in self.town_offer if why == OK and p != self.town_plan]
            if rest:
                self.switch_plan(self._town_rng.choice(rest))
                self._town_check()

    # ------------------------------------------------------------------------------------------- what the humans get
    def town_line(self):
        """How many walls and gates the plan in force has."""
        return len(self.town_lay()["line"])

    def town_static(self):
        """For the humans' static (TP-R5): `plan` [plan, version, [[kind, x, y, f], ...]], the whole plan in build order
        without what was taken out; `offer` [[plan, 0 ok / 1 its resource is gone / 2 short of wood], ...]; `ring_n`.
        The client takes off what its own static shows standing. Nothing before the first vote is over."""
        if self.town_plan < 0:
            return {}
        rows = [[KINDS.index(p[0]), *fang_plans.spot(self, p), p[3]] for p in self.town_lay()["pieces"]
                if fang_plans.ident(p) not in self.town_out]
        return {"plan": [self.town_plan, self.town_ver, rows], "offer": [list(o) for o in self.town_offer],
                "ring_n": self.town_line()}

    def town_view(self, pid):
        """`pv` (TP-R7), only while a vote is open, once on a change and every 2 s: [round, end on the clock x 10, the
        plan that stands if nobody votes, proposer uid or 0, the plan proposed or -1, my pick or -1, [plan, votes, 0 / why
        it can't be picked], ...]."""
        r = self.town_round
        if r is None or self.tick_no - self.town_changed > self.SEND_EVERY and \
                self.tick_no % round(SEND_S * self.TICK) >= self.SEND_EVERY:
            return {}
        votes = self._town_tally()
        return {"pv": [r.no, round(r.end * 10), self.town_default if self.town_plan < 0 else self.town_plan, r.by, r.want,
                       r.picks.get(pid, (-1,))[0], *([p, votes.get(p, (0,))[0], why] for p, why in r.offer)]}
