"""Of Fire and Fang UD1: the page shows what the village knows (docs/arcade/of-fire-and-fang.md "Unseen deaths", docs/tech
UD-R1 to R10). The same match twice, a villager killed out of everybody's sight in one of them: until the village knows,
nothing a person's page gets may differ."""
import json
import math
import random

import pytest

from arcade.games import fang, fang_maps, perception
from arcade.games import fang_village as fv
from arcade.tests.fang_leaks import WATCHER, assert_vampire_blind
from arcade.tests.test_fang_settlers import game as bot_game
from arcade.tests.test_fang_village import game, unit

ROW = 7
FOLK = (fang.VILLAGER, fang.SOLDIER)


def put(u, x, y):
    u.x, u.y, u.mx, u.my = float(x), float(y), 0.0, 0.0


def ids(v):
    return v["u"][::ROW]


def folk(g):
    return [u for u in g.units.values() if u.alive and u.kind in FOLK and u.side == fang.HUMANS]


def night(g, after=5.0):
    """`after` s after nightfall; under 0: before dawn."""
    g.t = g.static()["day_s"] + after + (g.static()["night_s"] if after < 0 else 0)
    for _ in range(2):
        g.step(0.05)
    assert g.phase == "night"


class World:
    """A quiet night: two people and the village in the south, one townsperson `w` alone 45 m and more north of them all.
    Nobody moves: every unit is put back on its spot after each tick."""

    def __init__(self, trade="idle", fate="alive", kill=True, past=None, after=5.0):
        self.g = g = game(humans=2, settings={"speed": "fast"})
        vx, vy = g.m["village"]["x"], g.m["village"]["y"]
        self.x, self.top = vx, vy
        for c in [u for u in g.units.values() if u.side == fang.WILD]:
            g.units.pop(c.uid)
        g.res.update(food=900, water=900, wood=900, stone=900)
        self.away = g._walkable(vx, g.play[3] - 4)
        self.town = [g._walkable(vx + dx * 2, vy - 4 + dy * 2) for dy in range(4) for dx in range(-3, 4)]
        self.h0, self.h1 = unit(g, "h0"), unit(g, "h1")
        self.w = self.pick(g)
        self.home = {self.h0.uid: self.town[0], self.h1.uid: self.town[6], self.w.uid: self.away}
        spots = iter(self.town[7:])
        for u in folk(g):
            if u is not self.w:
                self.home[u.uid] = next(spots)
        for u in g.units.values():
            if u.kind == fang.VAMPIRE:
                self.home[u.uid] = g._walkable(g.play[0] + 3, g.play[1] + 3)
        for u in folk(g):
            u.job, u.path, u.preq, u.dest = ("hold", *self.home[u.uid]), [], None, None
        night(g, after)
        self.still()
        self.trade = trade
        getattr(self, "as_" + trade)()
        self.still()
        for _ in range(30):
            self.step()
        g.vseen[self.w.uid] = g.t
        if past is not None:  # reported missing long ago, and still away or `back` since
            g._news(self.w, "missing")
            g._tell("h0", {("missing", self.w.uid): g.t})
            for k in (g.board, g.knowledge("h0").news):
                k["missing", self.w.uid] -= 800
            g.missing[self.w.uid]["t"] -= 800
            if past == "back":
                g._news(self.w, "back")
                g._tell("h0", {("back", self.w.uid): g.t})
        assert math.hypot(self.w.x - self.h0.x, self.w.y - self.h0.y) >= 45
        g.fx = []
        if fate != "alive":
            g.kill(self.w.uid, by=unit(g, "v0").uid)
            assert g.away and not g.dead_known
        self.fate, self.t0 = fate, g.t

    def pick(self, g):
        return next(u for u in folk(g) if u.kind == fang.VILLAGER)

    def still(self):
        for uid, (x, y) in self.home.items():
            u = self.g.units.get(uid)
            if u is not None and u.alive and u.post is None:
                put(u, x, y)

    def step(self):
        self.g.step(0.05)
        self.still()
        if getattr(self, "fate", None) == "covered" and self.g.t >= self.t0 + 10 and self.w.uid in self.g.units:
            self.g._remove_body(self.w)

    def sent(self, viewers):
        """What each connection is sent in a tick, and the events, as room.py does."""
        fx, self.g.fx = self.g.fx, []
        return {(p, k): x for p in viewers for k, x in (
            ("view", json.dumps(self.g.view(p))), ("static", json.dumps(self.g.static(p))), ("key", repr(self.g.static_key(p))),
            ("fx", json.dumps([self.g.fx_strip(p, e) for e in fx if self.g.fx_visible(p, e)])))}

    # the trades: what w does when it falls
    def as_idle(self):
        pass

    def as_hungry(self):
        self.w.hungry = 1

    def as_follower(self):
        self.g._take(self.h0, self.w)
        self.g._take(self.h0, next(u for u in folk(self.g) if u is not self.w and u.leader is None))

    def as_repairer(self):
        self.g.order_mend("h0", [self.w])

    def as_builder(self):
        self.g.order_plan("h0", [self.w])

    def as_forger(self):
        g = self.g
        b = g.place_building("forge", self.x - 12, self.top, done=True) or g.place_building("forge", self.x - 16, self.top + 4, done=True)
        g._side_sees_buildings(fang.HUMANS, only=[b], force=True)
        g.order_forge("h0", [self.w], b.bid)
        g.smithies[b.bid].by = "h0"

    def as_bowman(self):
        g, w = self.g, self.w
        b = g.place_building("tower", *self.away, done=True)
        g._side_sees_buildings(fang.HUMANS, only=[b], force=True)
        w.kind, w.w, b.post, w.post = fang.SOLDIER, "bow", w.uid, b.bid
        put(w, b.cx, b.cy)

    def as_titled(self):
        self.g.credit(self.w, 2, 5000.0)
        self.g.give_by_hand("h0", self.w)
        assert self.w.title and self.w.sk_out

    def as_arming(self):
        self.as_follower()
        g = self.g
        self.w.fol_n = g._fol_seq = g._fol_seq + 1  # the newest: the Arm row takes it
        g.command("h0", {"t": "arm", "w": "sword"})
        assert self.w.uid in g._arming


TRADES = [k[3:] for k in vars(World) if k.startswith("as_")]
ACTS = {
    "gather": {"t": "cmd", "c": "gather", "tgt": {"id": 0}},
    "hunt": {"t": "cmd", "c": "hunt", "tgt": {"id": 0}},
    "guard": {"t": "cmd", "c": "guard", "tgt": {"x": 300, "y": 300}},
    "repair": {"t": "cmd", "c": "repair"},
    "plan": {"t": "cmd", "c": "plan"},
    "free": {"t": "cmd", "c": "free"},
    "no site": {"t": "cmd", "c": "build", "tgt": {"id": 9999}},
    "unfollow": {"t": "unfollow"},
    "follow": {"t": "follow"},
}
ALONE = {
    "hold": [{"t": "order", "o": "hold"}],
    "arm": [{"t": "arm", "w": "axe"}, {"t": "arm", "w": "axe"}, {"t": "arm", "w": "bow"}],
    "order gather": [{"t": "order", "o": "gather"}],
    "order hunt": [{"t": "order", "o": "hunt"}],
    "order build": [{"t": "order", "o": "build"}],
    "one": [{"t": "order", "o": "follow"}],
    "all": [{"t": "order", "o": "follow", "all": True}],
    "settler": [{"t": "settler"}, {"t": "settler"}],
}


def same(a, b, viewers, what, moving=False):
    """`moving`: one who was told to go somewhere takes its turn at the path finder, so the others may start a tick later:
    whose rows there are counts, not where they stand."""
    x, y = a.sent(viewers), b.sent(viewers)
    if moving:
        for z in (x, y):
            for p in viewers:
                v = json.loads(z[p, "view"])
                z[p, "view"] = json.dumps({**v, "u": ids(v)})
    for k in x:
        assert x[k] == y[k], f"{what}: {k[0]}'s {k[1]} tells\n{x[k][-1500:]}\n{y[k][-1500:]}"


@pytest.mark.parametrize("fallen_mate", [False, True])
@pytest.mark.parametrize("trade", TRADES)
def test_nothing_tells_for_59_seconds(trade, fallen_mate):
    """UD-R7: leader, team-mate (living and fallen) and watcher; the body left lying and covered after 10 s."""
    worlds = [World(trade, fate) for fate in ("alive", "left", "covered")]
    if fallen_mate:
        for w in worlds:
            w.g.kill(w.h1.uid)
            w.g.fx = []
    viewers = ("h0", "h1", WATCHER)
    base = worlds[0]
    n = int(59 * base.g._f() * base.g.TICK) - 2
    for tick in range(n):
        shown = tick % 4 == 0 or tick < 4
        for w in worlds:
            w.step()
        if not shown:
            continue
        want = base.sent(viewers)
        for w in worlds[1:]:
            got = w.sent(viewers)
            for k in want:
                assert want[k] == got[k], f"{trade}, {w.fate}, tick {tick}: {k[0]}'s {k[1]} tells\n{want[k][-1200:]}\n{got[k][-1200:]}"
    assert worlds[2].w.uid not in worlds[2].g.units and all(w.w.uid in w.g.fell for w in worlds[1:])


@pytest.mark.parametrize("past", ["missing", "back"])
@pytest.mark.parametrize("trade", ["follower", "arming", "idle"])
def test_an_old_notice_tells_nothing_of_the_death(trade, past):
    """Once reported missing, still away or back since, then killed unseen: his leader keeps him (`fol`, `fl`, the arming
    price) until the news of this death. An old notice another player reads only now tells nothing either."""
    a, b = (World(trade, fate, past=past) for fate in ("alive", "left"))
    uid = b.w.uid
    fol, = {w.g.view("h0")["me"]["fol"] for w in (a, b)}
    assert fol == (0 if trade == "idle" else 2)
    n = int(59 * a.g._f() * a.g.TICK) - 2
    for tick in range(n):
        a.step(), b.step()
        if tick == n // 2 and past == "missing":
            for w in (a, b):
                w.g._tell("h1", {("missing", uid): w.g.t - 800})
        if tick % 4 == 0 or tick < 4:
            same(a, b, ("h0", "h1", WATCHER), f"{trade}, {past}, tick {tick}")
    assert uid in b.g.fell and b.g.away and b.g.view("h0")["me"]["fol"] == fol


@pytest.mark.parametrize("covered", [False, True])
@pytest.mark.parametrize("trade", ["bowman", "forger", "builder", "repairer", "follower", "idle"])
def test_who_was_missed_alive_is_missed_again_and_its_place_is_free(trade, covered):
    """The old notice is not of this death: the same words come again one delay after it, once, and then it leaves the count,
    the tower, the forge and the plan for good."""
    w = World(trade, "covered" if covered else "left", past="missing")
    g, uid = w.g, w.w.uid
    f, before = g.fell[uid], g.view("h0")["r"][4]
    smith, post, plan = [s for s in g.smithies.values() if s.smith == uid], f.post, f.plan
    assert {"bowman": post, "forger": smith, "builder": plan}.get(trade, True)
    g._tell("h1", {("missing", uid): g.t - 800})  # it was in the board's old news too
    g.fx = []
    assert news(w, 58 * g._f()) == [] and g.view("h0")["r"][4] == before
    for h in (w.h0, w.h1):  # at the storehouse's board
        w.home[h.uid] = g._walkable(*g._store())
    told = news(w, 6 * g._f())
    assert [(e["k"], e["n"]) for e in told] == [("missing", g.name_of(uid))]
    news(w, 30 * g._f())
    w.step()
    assert uid not in g.fell and not g.away and (uid not in g.vseen or not covered)
    assert g.view("h0")["r"][4] == g.townsfolk() == before - 1
    assert not any(b.post == uid for b in g.buildings.values()) and not any(s.smith == uid for s in g.smithies.values())
    assert uid not in g._plan_units() and uid not in g._mend_units()


@pytest.mark.parametrize("feed", ["all", "none", "some"])
@pytest.mark.parametrize("trade", ["idle", "hungry", "follower"])
def test_a_dawn_tells_nothing(trade, feed):
    """Killed unseen 20 s before dawn: the dawn's line, the stock, who is hungry and who starved are as if it lived."""
    a, b = (World(trade, fate, after=-20.0) for fate in ("alive", "left"))
    uid, seen = b.w.uid, []
    for w in (a, b):
        before = 2 + sum(1 for u in folk(w.g) if u.uid != uid and (u.kind == fang.SOLDIER or u.uid < uid))
        n = {"all": 900, "none": 0, "some": 2 * before}[feed]  # some: enough for all who eat before it
        w.g.res.update(food=n, water=n)
        w.g._refill_berries = lambda: None  # (the day's pickers walk: the stock is the dawn's alone)
    for tick in range(int(27 * a.g.TICK)):  # (the notice comes after it)
        for w in (a, b):
            w.step()
            seen += [{k: v for k, v in e.items() if k != "t"} for e in w.g.fx if e.get("k") == "dawn"]
        same(a, b, ("h0", "h1", WATCHER), f"{trade}, {feed}, tick {tick}", moving=True)
        for w in (a, b):
            for v in folk(w.g):
                v.path, v.preq, v.dest = [], None, None
            w.g.fx = []
    assert a.g.phase != "night" and len(seen) == 2 and seen[0] == seen[1]
    assert seen[0]["fed"] + seen[0]["hungry"] + seen[0]["starved"] == len(folk(a.g)) + 2 + seen[0]["starved"]
    starves = trade == "hungry" and feed != "all"
    assert seen[0]["starved"] == starves == (uid not in [f.uid for f in b.g.away]) and a.g.starved == b.g.starved
    if not starves:
        assert b.g.fell[uid].hungry == a.w.hungry == (feed != "all")


def test_a_soldier_killed_unseen_leaves_the_popovers_counts():
    """What a row that is off says ("3 now", step 33): soldiers from `vc`, stocks and the village's size from `r`."""
    here, gone = World("bowman", "alive"), World("bowman", "left")
    seen = 0
    for _ in range(100):
        here.step()
        gone.step()
        a, b = here.g.view("h0"), gone.g.view("h0")
        assert a.get("vc") == b.get("vc") and a["r"] == b["r"]
        seen += "vc" in b
    assert seen and gone.g.away and gone.g._vc[1] == 1 + sum(1 for u in folk(gone.g) if u.kind == fang.SOLDIER and u.w == "bow")


def test_who_starved_far_off_leaves_the_count_with_the_dawns_line():
    for fate in ("alive", "left"):
        w = World("hungry", fate)
        g, uid = w.g, w.w.uid
        n = g.view("h0")["r"][4]
        g.res.update(food=0, water=0)
        g._dawn()
        assert g.view("h0")["r"][4] == n - 1 and not g.units[uid].alive and not g.away and g.starved == 1
        g.res.update(food=900, water=900)
        w.home[w.h0.uid] = g._walkable(*g._store())  # he reads the board
        assert [(e["k"], e["n"]) for e in news(w, 62 * g._f())] == [("missing", g.name_of(uid))] and uid not in g.fell


@pytest.mark.parametrize("act", [*ACTS, *ALONE])
@pytest.mark.parametrize("trade", ["follower", "arming", "idle", "bowman"])
def test_every_order_gets_the_same_answer(trade, act):
    """UD-R6: refusals, events, prices, stock and limits, with the fallen one's id among the others and alone."""
    a, b = World(trade, "alive"), World(trade, "left")
    for alone in (False, True):
        for w in (a, b):
            g, uid = w.g, w.w.uid
            mates = [] if alone else [v.uid for v in folk(g) if v.leader == w.h0.uid and v.uid != uid]
            for m in ALONE.get(act) or [{**ACTS[act], "v": [uid, *mates]}]:
                if m.get("o") in ("gather", "hunt"):
                    n = g.nodes[0] if m["o"] == "gather" else g.m["herds"][0]
                    m = {**m, "x": n["x"], "y": n["y"]}
                g.command("h0", m)
        for tick in range(40):
            same(a, b, ("h0", "h1", WATCHER), f"{trade}, {act}, alone {alone}, tick {tick}", moving=True)
            for w in (a, b):
                w.step()
                # who is told to go somewhere stays where it is: only the answers and the lists are compared
                for v in folk(w.g):
                    v.path, v.preq, v.dest = [], None, None


def news(w, seconds, pid="h0"):
    out = []
    for _ in range(int(seconds * w.g.TICK)):
        w.step()
        fx, w.g.fx = w.g.fx, []
        out += [e for e in fx if e.get("k") in ("missing", "taken") and e.get("to") == pid]
    return out


def test_the_news_changes_everything_in_one_view():
    """At the notice: head count, price, lists and follower count together, on every page; the leader is told."""
    w = World("follower", "left")
    g, uid = w.g, w.w.uid
    g.give_by_hand("h0", next(iter(g.away)))
    g.credit(g.away[0], 2, 5000.0)
    was = g.view("h0")
    assert was["me"]["fol"] == 2 and [r[0] for r in was["me"]["fl"]][0] == uid
    got = []
    for _ in range(int(62 * g._f() * g.TICK)):
        w.step()
        v = g.view("h0"), g.view("h1")
        got += [e for e in g.fx if e.get("k") == "missing" and e.get("to") == "h0"]
        g.fx = []
        if got:
            break
        assert v[0]["r"][4:9] == was["r"][4:9] and v[0]["me"]["fol"] == 2
    assert got and got[0]["n"] == g.name_of(uid)
    for x in v:
        assert x["r"][4] == was["r"][4] - 1 and x["r"][8] == was["r"][8] - 1 and x["r"][9] <= was["r"][9]
        assert uid not in x["bh"] and uid not in x["ti"][::2] and uid not in x["sk"]
    assert v[0]["me"]["fol"] == 1 and uid not in [r[0] for r in v[0]["me"]["fl"]]
    assert uid not in g.fell and not g.away


def test_a_teammate_told_first_leaves_the_leaders_group_as_it_is():
    """Two clocks: the village knows when one living hero is told; the leader's own followers change when he is."""
    w = World("follower", "left")
    g, uid = w.g, w.w.uid
    before = g.view("h1")["r"]
    g._taken(g.units[uid], ["h1"])
    v0, v1 = g.view("h0"), g.view("h1")
    assert v0["r"] == v1["r"] and v0["r"][4] == before[4] - 1
    assert v0["me"]["fol"] == 2 and uid in [r[0] for r in v0["me"]["fl"]]
    assert [e["k"] for e in news(w, 62 * g._f())] == ["missing"]
    assert g.view("h0")["me"]["fol"] == 1 and uid not in g.fell


def test_what_only_a_fallen_hero_hears_the_village_does_not_know():
    w = World("idle", "alive")
    g = w.g
    g.kill(w.h1.uid)
    before = g.view("h0")["r"]
    x, y = w.h1.x, w.h1.y + 25
    put(w.w, x, y)
    # nobody living near: the others move off
    for u in [w.h0, *folk(g)]:
        if u is not w.w:
            w.home[u.uid] = g._walkable(g.play[2] - 4, g.play[3] - 4)
    w.home[w.w.uid] = (x, y)
    w.step()
    g.fx = []
    g.kill(w.w.uid, by=unit(g, "v0").uid)
    assert [(e["k"], e["to"]) for e in g.fx if e.get("k") == "taken"] == [("taken", "h1")]
    assert w.w.uid in ids(g.view("h1")) and w.w.uid not in ids(g.view("h0"))
    assert g.view("h0")["r"][4] == before[4] and len(g.away) == 1


def test_an_arming_followers_price_comes_back_once_when_its_player_knows():
    w = World("arming", "left")
    g = w.g
    cost = fv.WEAPONS["sword"]["cost"]
    g._refill_berries = g._burn = lambda: None
    stock = dict(g.res)
    assert [e["k"] for e in news(w, 58 * g._f())] == [] and g.res == stock
    assert [e["k"] for e in news(w, 4 * g._f())] == ["missing"]
    w.step()
    assert all(g.res[k] == stock[k] + cost.get(k, 0) for k in stock) and not g._arming
    news(w, 3)
    assert all(g.res[k] == stock[k] + cost.get(k, 0) for k in stock)


def test_an_arming_one_let_go_gives_its_price_back_at_once_as_a_living_one():
    for fate in ("alive", "left"):
        w = World("arming", fate)
        g = w.g
        stock = dict(g.res)
        g.command("h0", {"t": "order", "o": "hold"})
        w.step()
        assert all(g.res[k] == stock[k] + fv.WEAPONS["sword"]["cost"].get(k, 0) for k in stock), fate


def test_the_twenty_followers_count_who_fell_unseen():
    w = World("follower", "left")
    g = w.g
    x, y = w.town[3]
    for i in range(30):
        u = g._unit(fang.VILLAGER, fang.HUMANS, x, y, 30, 3.0)
        u.job = ("hold", x, y)
    g.fx = []
    g.command("h0", {"t": "order", "o": "follow", "all": True})
    assert g.view("h0")["me"]["fol"] == fv.MAX_FOLLOWERS == 20
    g.command("h0", {"t": "order", "o": "follow"})
    assert [e["c"] for e in g.fx if e.get("k") == "noorder"] == ["max_followers"]


def test_a_leader_who_falls_lets_its_fallen_followers_go_as_the_living():
    a, b = World("follower", "alive"), World("follower", "left")
    for w in (a, b):
        w.g.kill(w.h0.uid)
        w.g.fx = []
        w.step()
    assert not a.g.followers(a.h0) and not b.g.followers(b.h0) and all(w.g.view("h0")["me"]["fol"] == 0 for w in (a, b))
    same(a, b, ("h0", "h1"), "after the leader fell")


# --------------------------------------------------------------------------------------- earshot (UD-R2)
def level(g):
    """The heights a flat field would have."""
    g._los_model()
    g._hgrid = type(g._hgrid)("f", [3.0]) * len(g._hgrid)


@pytest.mark.parametrize("dx,dy,heard", [(0, -29.9, True), (0, -30.1, False), (29, 13, True), (-29, 13, True), (29, -13, False),
                                         (0, -31, False), (32, 13, True), (34.3, 13, False), (37, 0, False), (0, 31, False)])
def test_who_hears_and_who_gets_the_row_is_one_shape(dx, dy, heard):
    """On level ground: heard means the line, the body on that page and the village told, in that view; else nothing."""
    w = World("idle", "alive")
    g = w.g
    level(g)
    hero = w.h0
    x, y = g.m["village"]["x"], (g.play[1] + g.play[3]) / 2
    w.home[hero.uid] = (x, y)
    spot = (x + dx, y + dy)
    for u in [w.h1, *folk(g)]:
        w.home[u.uid] = (x - 40 * (1 if dx >= 0 else -1), y + 40)
    w.home[w.w.uid] = spot
    w.still()
    g.lights[:] = []
    g._sight()
    assert (w.w.uid in ids(g.view("h0"))) == heard  # living: its row
    g.fx = []
    g.kill(w.w.uid, by=unit(g, "v0").uid)
    assert not g.dead_known
    assert [e["k"] for e in g.fx if e.get("to") == "h0"] == (["taken"] if heard else [])
    assert (w.w.uid in ids(g.view("h0"))) == heard and bool(g.away) != heard
    assert w.w.uid not in ids(g.view("h1"))


def corners(aspect, n=9):
    """Rays of a play view of `aspect` with CAM: (direction east, up, north) from the camera."""
    cam = fang_maps.CAM
    d = math.hypot(cam["up"], cam["back"])
    f, up = (0.0, -cam["up"] / d, cam["back"] / d), (0.0, cam["back"] / d, cam["up"] / d)
    t = math.tan(math.radians(cam["fov"] / 2))
    for i in range(n):
        for j in range(n):
            a, b = (2 * i / (n - 1) - 1) * t * aspect, (2 * j / (n - 1) - 1) * t
            yield a, f[1] + b * up[1], f[2] + b * up[2]


@pytest.mark.parametrize("aspect", [16 / 9, 2.63, 3.03, 3.1])
def test_everything_on_screen_is_in_earshot(aspect):
    """Done means 1: from the village, both tower hills, the river bed and the field's corners, with the map's heights."""
    g = game()
    x0, y0, x1, y1 = g.play
    hg = g._los_model()[0]
    walk = [k for k in range(len(hg)) if g.nav.walk[k]]
    high = sorted(walk, key=lambda k: -hg[k])
    first = g.nav.center(high[0])
    second = next(g.nav.center(k) for k in high if math.dist(g.nav.center(k), first) > 20)
    river = g.nav.center(min(walk, key=lambda k: hg[k]))
    spots = [(g.m["village"]["x"], g.m["village"]["y"]), first, second, river, (x0, y0), (x1, y0), (x0, y1), (x1, y1)]
    cam = fang_maps.CAM
    for hx, hy in spots:
        ground = g._hgrid_at(hx, hy)
        for ex, ez, ny in corners(aspect):
            p = None
            for s in range(1, 600):  # walk the ray down to the ground
                k = s * 0.1
                px, py, pz = hx + ex * k, hy - cam["back"] + ny * k, ground + cam["up"] + ez * k
                if pz <= g._hgrid_at(px, py):
                    p = (px, py)
                    break
            if p is not None and x0 <= p[0] <= x1 and y0 <= p[1] <= y1:
                assert g.in_earshot(hx, hy, *p), (hx, hy, p)


def test_the_hero_walks_there_in_the_dark_and_finds_nothing():
    w = World("idle", "left")
    g = w.g
    g.lights[:] = []
    x, y = w.w.x, w.w.y
    away = 12.0  # farther than anybody sees a body in the dark, well within earshot
    assert away > g.sight_range(fang.HUMANS)
    w.home[w.h0.uid] = g._walkable(x, y - away)
    g.fx = []
    for _ in range(60):
        w.step()
        v = g.view("h0")
        assert w.w.uid not in ids(v) and v["r"][4] == g.townsfolk() + 1
    assert not [e for e in g.fx if e.get("to") == "h0"]
    w.home[w.h0.uid] = (x + 1, y)  # and now he sees it
    for _ in range(12):
        w.step()
    v = g.view("h0")
    assert w.w.uid in ids(v)
    assert [e["k"] for e in g.fx if e.get("to") == "h0" and e["k"] != "evidence"] == ["taken"]
    assert v["r"][4] == g.townsfolk()


def test_missing_and_not_found_draws_no_body():
    w = World("idle", "left")
    g = w.g
    news(w, 62 * g._f())
    assert w.w.uid in g.missing and w.w.uid in g.units
    w.home[w.h0.uid] = g._walkable(w.w.x, w.w.y - 12.0)
    w.step()
    assert w.w.uid not in ids(g.view("h0"))


def test_a_fallen_heros_page_stays_where_its_body_was_last_seen():
    """UD-R7, fourth: a vampire drags the hero's body 20 m, nobody sees it: the same rows as with the body left."""
    a, b = World("idle", "alive"), World("idle", "alive")
    out = []
    for w in (a, b):
        g, hero = w.g, w.h1
        w.home[hero.uid] = (w.x - 20, w.top + 34)
        w.home[w.w.uid] = (w.x - 20, w.top + 8)  # in earshot of the fallen one, 26 m off
        for u in folk(g):
            if u is not w.w:
                w.home[u.uid] = g._walkable(g.play[2] - 4, g.play[3] - 4)
        w.home[w.h0.uid] = g._walkable(g.play[2] - 6, g.play[3] - 4)
        w.step()
        g.kill(hero.uid, by=unit(g, "v0").uid)
        g.fx = []
        w.step()
        if w is b:
            v = unit(g, "v0")
            g._mask(v, hero)
            put(hero, hero.x - 14, hero.y + 14)
        w.step()
        out.append(json.dumps(g.view("h1")))
        if w is b:
            g._remove_body(hero)
            assert g.ear_of(hero) == (round(w.x - 20, 1), round(w.top + 34, 1))
    assert out[0] == out[1] and a.w.uid in ids(json.loads(out[0]))


def test_a_bots_only_room_and_the_end_still_show_all():
    g = fang.Game({"speed": "fast"}, random.Random(1))
    for side in (fang.HUMANS, fang.VAMPIRES):
        g.add_bot(side)
    g.begin()
    w = folk(g)[0]
    put(w, g.play[0] + 2, g.play[1] + 2)
    assert w.uid in ids(g.view(WATCHER))
    w = World("idle", "left")
    assert ids(w.g.view(WATCHER)) == []
    w.g.result = "Draw"
    assert w.w.uid in ids(w.g.view("h0"))


def test_vampires_and_watchers_get_nothing_of_it():
    def seat(g):
        for u in list(g.units.values()):
            if u.side == fang.WILD:
                g.units.pop(u.uid)
        x0, y0, x1, y1 = g.play
        for k, p in enumerate(("v0", "v1")):
            put(unit(g, p), *g._walkable(x0 + 3 + 3 * k, y1 - 3))
        for u in folk(g):
            u.job = ("hold", u.x, u.y)

    def told(g):
        seat(g)
        w = folk(g)[0]
        g.kill(w.uid)
        g.fx = []

    def untold(g):
        seat(g)
        w = folk(g)[0]
        see, g.near = g.near, lambda *a: []  # nobody saw it
        g.kill(w.uid)
        g.near = see
        g.fx = []
        assert g.fell

    assert_vampire_blind(told, untold, vampires=2, ticks=3)


# --------------------------------------------------------------------------------------- the wire (UD-R8)
def test_vc_counts_what_the_village_knows():
    w = World("bowman", "left")
    g = w.g
    men = folk(g)
    bows = sum(u.kind == fang.SOLDIER and u.w == "bow" for u in men) + 1  # and the one nobody misses yet
    lights = sum(b.kind in ("torch", "brazier") and b.done and b.light[3] for b in g.buildings.values())
    g.set_connected("h0", True)
    for _ in range(25):
        w.step()
        g.view("h1")
    vc, free = g.view("h0")["vc"], g.spare_count()  # (who can be spared: test_fang_targets)
    assert free > 0
    assert vc[0] == free and vc[1] == bows and vc[5] == lights and len(vc) == 6
    g.view("h0")
    g.give_by_hand("h1", next(u for u in men if u.kind == fang.VILLAGER and g._work_of(u) in ("stone", "hold")))
    got = []
    for _ in range(40):
        w.step()
        got += [v["vc"] for v in [g.view("h0")] if "vc" in v]
    assert got[-1][0] == free - 1


def test_vc_comes_at_once_on_a_change_and_every_4_seconds():
    w = World("idle", "alive")
    g = w.g
    got = []
    for _ in range(int(16 * g.TICK)):
        w.step()
        if g.tick_no % g.SEND_EVERY == 0 and "vc" in g.view("h0"):
            got.append(g.tick_no)
    assert len(got) in (4, 5) and all(b - a == 80 for a, b in zip(got[-3:], got[-2:]))
    size = len(json.dumps({"vc": [60, 20, 20, 20, 20, 32]}, separators=(",", ":")))
    assert size * (1 + 0.25) <= 35 * 1.3 and size <= 35  # a change a second and the 4 s beat
    assert not any("vc" in g.view(p) for p in ("v0", WATCHER))
    g.set_connected("h1", True)  # a second tab, a rejoin: the next view has it
    assert "vc" in g.view("h1") and "vc" not in g.view("h1")


def test_fl_carries_the_kind_code():
    w = World("arming", "left")
    v = w.g.view("h0")
    assert [r[2] for r in v["me"]["fl"]] == [u.code() for u in w.g.followers(w.h0)]
    assert len(v["me"]["fl"]) == 2 and v["me"]["fw"] >= 1
    assert [r[0] for r in v["me"]["fl"] if r[0] not in ids(v)] == [w.w.uid]  # no row: the page needs the code


def test_the_settlers_price_shown_is_the_price_paid():
    for known in (False, True):
        w = World("idle", "left")
        g = w.g
        if known:
            g._taken(g.units[w.w.uid], ["h1"])
        shown = g.view("h0")["r"][9:11]
        food, water = g.res["food"], g.res["water"]
        g.command("h0", {"t": "settler"})
        assert [food - g.res["food"], water - g.res["water"]] == shown


def test_the_dawn_counts_only_the_dead_this_player_knows_of():
    w = World("idle", "alive")
    g = w.g
    w.w.ordered_by, w.w.ordered_t = "h0", g.t
    g.kill(w.w.uid, by=unit(g, "v0").uid)
    assert not any("killed" in ln for ln in g.night_summary_lines("h0"))
    g._taken(g.units[w.w.uid], ["h0"])
    assert [ln for ln in g.night_summary_lines("h0") if "killed" in ln]


def test_a_tower_is_manned_until_the_village_knows():
    """A second bowman sent there stands at its foot, as beside a living one."""
    w = World("bowman", "left")
    g = w.g
    b = g.buildings[w.w.post]
    other = next(u for u in folk(g) if u.kind == fang.SOLDIER)
    other.w = "bow"
    w.home.pop(other.uid)
    put(other, *b.door)
    other.job = ("hold", other.x, other.y)
    g.near = lambda *a: []
    for _ in range(10):
        g.step(0.05)
    assert other.post is None and b.post == w.w.uid


def test_fell_stays_small_and_empties():
    g = game(humans=2, settings={"speed": "fast"})
    night(g)
    g.near = lambda *a: []
    for pid in ("h0", "h1"):
        put(unit(g, pid), g.play[0] + 1, g.play[1] + 1)
    far = (g.play[2] - 1, g.play[3] - 1)
    for u in folk(g):
        put(u, *far)
        g.kill(u.uid)
    assert len(g.fell) == len(g.away) == 12 or len(g.fell) <= 60
    for uid in list(g.fell):
        g._news(g.fell[uid], "missing")
        g._tell("h0", {("missing", uid): g.t})
        g._fell_drop(uid)
    assert not g.fell and not g.away


def test_the_notice_words_do_not_change():
    w = World("titled", "left")
    g = w.g
    got = news(w, 62 * g._f())
    assert [(e["k"], e["n"], e.get("c")) for e in got] == [("missing", g.name_of(w.w.uid), w.w.title)]
    assert perception.NOTICE_S == 60.0


# --------------------------------------------------------------------------------------- older leaks (UD1, own commit)
def site_far(gone, work=3.0, kind="wall"):
    """An unfinished site of h0's in the north, 40 m off, as the village remembers it; `gone`: broken since, unseen."""
    w = World("idle", "alive")
    g = w.g
    w.home[w.w.uid] = w.town[20]  # everybody is at home
    w.still()
    g._take(w.h0, w.w)
    b = g.place_building(kind, g.m["village"]["x"], g.play[3] - 12, pay=True, owner="h0")
    assert b is not None
    b.work = work
    g._side_sees_buildings(fang.HUMANS, only=[b], force=True)
    if gone:
        g.destroy_building(b.bid)
    g._sight()
    g.fx = []
    assert b.bid in g.hrows
    return w, b


@pytest.mark.parametrize("how", ["build", "teardown", "cancel", "cancel twice", "builder follows", "press E"])
def test_a_site_gone_unseen_answers_as_if_it_stood(how):
    """Leaks 1 and 2: same answer, same view and stock with the site whole and with it gone unseen."""
    (a, x), (b, y) = site_far(False), site_far(True)
    for w, s in ((a, x), (b, y)):
        g, uid = w.g, w.w.uid
        if how == "press E":  # the nearest site within reach
            w.home[w.h0.uid] = g._walkable(s.cx, s.cy - 22)
            w.still()
            g._sight()
            g._side_sees_buildings(fang.HUMANS)
            assert s.bid in g.hrows
        for m in {"build": [{"t": "cmd", "c": "build", "v": [uid], "tgt": {"id": s.bid}}],
                  "teardown": [{"t": "cmd", "c": "teardown", "v": [uid], "tgt": {"id": s.bid}}],
                  "cancel": [{"t": "cancel", "b": s.bid}], "cancel twice": [{"t": "cancel", "b": s.bid}] * 2,
                  "builder follows": [{"t": "cmd", "c": "build", "v": [uid], "tgt": {"id": s.bid}}, {"t": "follow", "v": [uid]},
                                      {"t": "unfollow", "v": [uid]}],
                  "press E": [{"t": "order", "o": "build"}]}[how]:
            g.command("h0", m)
        w.home.pop(uid)
        w.stock = dict(g.res)
    for tick in range(40):
        same(a, b, ("h0", "h1"), f"{how}, tick {tick}")  # (a watcher has always had the real buildings)
        for w in (a, b):
            w.step()
    assert a.w.job == b.w.job and a.stock == b.stock
    if how in ("build", "builder follows", "press E"):
        assert b.w.job == ("build", y.bid)
    else:
        left = math.floor((1 - y.progress()) * fv.COST["wall"]["wood"] + 1e-9)
        assert b.stock["wood"] == 900 - fv.COST["wall"]["wood"] + left and y.bid not in b.g.hrows


def test_the_builder_walks_there_until_somebody_sees_it_is_gone():
    w, b = site_far(True)
    g = w.g
    g.command("h0", {"t": "cmd", "c": "build", "v": [w.w.uid], "tgt": {"id": b.bid}})
    del w.home[w.w.uid]
    put(w.w, b.cx, b.cy - 20)
    wood = g.res["wood"]
    for _ in range(20 * g.TICK):
        w.step()
        if w.w.job[0] != "build":
            break
    assert b.bid not in g.hrows and not g.lost_builds and w.w.job[0] == "hold" and g.res["wood"] == wood
    g.fx = []
    put(w.w, *w.town[20])
    g.command("h0", {"t": "cmd", "c": "build", "v": [w.w.uid], "tgt": {"id": b.bid}})
    assert [e["c"] for e in g.fx if e["k"] == "noorder"] == ["no_site"]


def test_the_reserve_and_the_forge_line_count_who_fell_at_the_forge_until_known():
    """Leak 3: the wood that stays for the next weapon, and who works the forge."""
    a, b = World("forger", "alive"), World("forger", "left")
    uid = b.w.uid
    assert a.g.plan_reserve() == b.g.plan_reserve() and b.g._smith(next(iter(b.g.smithies.values()))) is None
    line = b.g.forge_view, a.g.forge_view
    a.g.forge_changed = b.g.forge_changed = b.g.t
    assert line[0]() == line[1]() and line[0]()["fo"][-1] == uid
    was = b.g.plan_reserve()
    b.g._taken(b.g.units[uid], ["h1"])
    now = b.g.plan_reserve()
    cost = fv.FORGE_COST[b.g.forge_make]
    assert (was[0] - now[0], was[1] - now[1]) == (cost.get("wood", 0), cost.get("stone", 0)) and b.g.forge_view()["fo"][-1] == 0


@pytest.mark.parametrize("seen", [True, False])
def test_a_tower_whose_bowman_fell_can_be_manned_again_once_they_know(seen):
    w = World("bowman", "alive")
    g = w.g
    b = g.buildings[w.w.post]
    if seen:
        put(w.h1, b.cx + 1, b.cy + 3)
        g._sight()
    g.kill(w.w.uid, by=unit(g, "v0").uid)
    assert (b.post is None) == seen
    g._taken(g.units[w.w.uid], ["h1"])
    assert b.post is None
    other = next(u for u in folk(g) if u.kind == fang.SOLDIER)
    other.w, other.job = "bow", ("hold", *b.door)
    put(other, *b.door)
    g._man_tower(other)
    assert b.post == other.uid


# ------------------------------------------------------------------------------------------- the news lines (UD1, own commit)
def told(g, pid):
    """The "empty" events this player is sent, and the list is cleared."""
    out = [e["w"] for e in g.fx if e["k"] == "empty" and g.fx_visible(pid, e) and e.get("to") in (None, pid)]
    return out


PLACES = [("forger", "forge"), ("builder", "plan")]


@pytest.mark.parametrize("trade, place", PLACES)
def test_a_death_seen_that_empties_a_place_is_said_at_once_to_who_gave_the_order(trade, place):
    w = World(trade, "alive")
    g = w.g
    put(w.h1, w.w.x + 2, w.w.y)
    g._sight()
    g.kill(w.w.uid, by=unit(g, "v0").uid)
    assert (told(g, "h0"), told(g, "h1"), told(g, "v0"), told(g, WATCHER)) == ([place], [], [], [])
    g.fx = []
    for _ in range(40):
        w.step()
    assert told(g, "h0") == told(g, "h1") == []  # once


@pytest.mark.parametrize("news", ["missing", "found", "heard later"])
@pytest.mark.parametrize("trade, place", PLACES)
def test_an_unseen_death_that_empties_a_place_is_said_with_the_news(trade, place, news):
    w = World(trade, "left")
    g = w.g
    for _ in range(40):
        w.step()
        assert not told(g, "h0") and not told(g, "h1")
    g.fx = []
    if news == "missing":
        g._tell("h1", {("missing", w.w.uid): g.t})
    elif news == "found":
        put(w.h1, w.w.x + 2, w.w.y)
        g._sight()
        g._notices()
    else:
        g._taken(w.w, ["h1"])
    assert (told(g, "h0"), told(g, "h1")) == ([place], [])  # the one who told him to, whoever brought the news
    g._village_learns(w.w.uid)
    assert len([e for e in g.fx if e["k"] == "empty"]) == 1


def test_a_fallen_hero_who_hears_it_alone_brings_no_line():
    w = World("forger", "left")
    w.g.kill(w.h1.uid)
    w.g.fx = []
    w.g._taken(w.w, ["h1"])
    assert told(w.g, "h0") == told(w.g, "h1") == []


@pytest.mark.parametrize("fate", ["alive", "left"])
@pytest.mark.parametrize("trade, place", PLACES)
def test_a_players_own_order_brings_no_line(trade, place, fate):
    """Told to do something else, or replaced at the forge, before the news: the place wasn't emptied by the death."""
    w = World(trade, fate)
    g = w.g
    if trade == "forger":
        g.order_forge("h0", [w.pick(g) if fate == "left" else next(u for u in folk(g) if u is not w.w and u.kind == fang.VILLAGER)],
                      next(iter(g.smithies)))
    else:
        g._mend_off(g.fell.get(w.w.uid, w.w))  # what every other order begins with
    if fate == "left":
        g._taken(w.w, ["h1"])
    assert told(g, "h0") == told(g, "h1") == []


def test_two_builders_of_whom_one_falls_bring_no_line_until_the_other_is_known_to_be_gone():
    w = World("builder", "alive")
    g = w.g
    other = next(u for u in folk(g) if u is not w.w and u.kind == fang.VILLAGER)
    g.order_plan("h1", [other])
    g.kill(w.w.uid, by=unit(g, "v0").uid)
    put(other, *w.away)
    w.home[other.uid] = w.away
    g._sight()
    g.kill(other.uid, by=unit(g, "v0").uid)
    g.fx = []
    g._taken(g.units[w.w.uid], ["h0"])
    assert not told(g, "h0") and not told(g, "h1")  # as far as they know the other still builds
    g._taken(g.units[other.uid], ["h0"])
    assert (told(g, "h0"), told(g, "h1")) == ([], ["plan"])  # who gave the last one his order


@pytest.mark.parametrize("trade, place", PLACES)
def test_the_team_hears_it_when_the_player_has_left(trade, place):
    w = World(trade, "left")
    g = w.g
    g.set_connected("h0", False)
    g._taken(w.w, ["h1"])
    assert told(g, "h1") == [place] and told(g, "v0") == []


def test_a_village_only_bots_run_gets_no_line():
    w = World("forger", "alive")
    w.g.smithies[w.w.forge].by = None
    w.g._place_empties(w.w)
    assert not [e for e in w.g.fx if e["k"] == "empty"]


# ------------------------------------------------------------------------------------------- UD1b: the village's bots
@pytest.mark.parametrize("dx, dy, hears", [(0, -29.9, True), (0, -30.5, False), (29, 13, True), (29, -13, False), (0, 40, False)])
def test_a_hero_bot_hears_by_the_same_shape(dx, dy, hears):
    g = game(humans=1, vampires=1)
    x, y = g.m["village"]["x"], g.m["village"]["y"] + 30
    h = unit(g, "h0")
    put(h, x, y)
    g._hgrid = [0.0] * len(g._los_model()[0])  # level ground
    person = g._hears("h0", x + dx, y + dy)
    g.bots.add("h0")
    assert g._hears("h0", x + dx, y + dy) == person == hears
    h.alive = False
    assert not g._hears("h0", x + dx, y + dy)  # no page to fill: a fallen bot learns nothing


def bots_only(n=1, lost=0):
    g = bot_game(humans=0, vampires=1, bots=n, skill="normal")
    vs = [u for u in folk(g) if u.kind == fang.VILLAGER]
    for v in vs[:lost]:
        g.kill(v.uid)
        g.dead_known.add(v.uid)
        g._village_learns(v.uid)
    g.res.update(food=999, water=999, wood=999, stone=999)
    return g, vs[lost]


def unseen_kill(g, v):
    near, hears = g.near, g._hears
    g.near, g._hears = lambda *a: [], lambda *a: False
    g.kill(v.uid)
    g.near, g._hears = near, hears


def test_a_bot_village_buys_a_settler_only_once_it_knows_of_the_loss():
    g, v = bots_only()
    unseen_kill(g, v)
    for _ in range(3):
        g.t += 1.0
        g.bot_settle()
    assert g.settlers == 0 and g.res["food"] == 999
    g._taken(g.units[v.uid], g._human_pids())
    g.t += 1.0
    g.bot_settle()
    assert g.settlers == 1


def test_a_bot_village_pays_the_price_and_keeps_the_upkeep_of_the_people_it_believes_in():
    """One known loss, one it doesn't know of: the price of the one, and food for the other stays in store."""
    (a, _), (b, v) = bots_only(lost=1), bots_only(lost=1)
    unseen_kill(b, v)
    for g in (a, b):
        g.t += 1.0
        g.bot_settle()
    assert a.settlers == b.settlers == 1 and a.res == b.res
    people = sum(1 for u in a.units.values() if u.alive and u.side == fang.HUMANS)
    keep, price = fv.upkeep_need(people), {k: 999 - a.res[k] for k in ("food", "water")}
    for g, food, buys in ((a, 0, 1), (b, 0, 1), (a, -1, 0), (b, -1, 0)):
        g.settlers = g.bot_settlers = 0
        g.res.update(food=keep["food"] + price["food"] + food, water=999)
        g.t += 1.0
        g.bot_settle()
        assert g.settlers == buys, food


def test_a_bot_village_fills_the_forge_only_once_it_knows():
    g, _ = bots_only()
    b = next(b for dx in range(8, 30, 2) if (b := g.place_building("forge", g.m["village"]["x"] - dx, g.m["village"]["y"], done=True)))
    g._side_sees_buildings(fang.HUMANS, only=[b], force=True)
    g.phase = "day"
    for u in folk(g):
        u.job = ("gather", 0)
    g.t += 1.0
    g.bot_smith()
    s = g.smithies[b.bid]
    first = s.smith
    assert first
    unseen_kill(g, g.units[first])
    g.t += 1.0
    g.bot_smith()
    assert s.smith == first
    g._taken(g.units[first], g._human_pids())
    g.t += 1.0
    g.bot_smith()
    assert s.smith not in (0, first)


def test_the_shape_is_the_one_the_page_narrows_its_camera_to():
    """fangScene.ts VIEW_ASPECT and CAM (fangFarRows.test.ts holds them there): change both or neither."""
    assert fang_maps.PLAY_VIEW_ASPECT == 3.1 and fang_maps.CAM == {"up": 13.5, "back": 11.9, "fov": 42}
