"""More bodies than the cap (40), whoever kills: nothing is taken out of a table while a loop goes over it (2026-12-27: a
hunter's 41st body ended the match, "dictionary changed size during iteration")."""
import random

import pytest

from arcade.games import fang
from arcade.tests import test_fang_repair as rp
from arcade.tests.test_fang import game, noon, unit

H, V, CAP = fang.HUMANS, fang.VAMPIRES, fang.MAX_EVIDENCE
TABLES = ("units", "buildings", "hrows", "vrows", "carcasses", "smithies", "fell", "night_jobs", "dusk_jobs", "lost_builds",
          "ghosts", "_arming", "_upgrading")


class Watched(dict):
    """A dict that fails at the change itself while anybody goes over it, also when that loop happens to end there."""

    def __init__(self, *a):
        super().__init__(*a)
        self.open = 0

    def _go(self, it):
        self.open += 1
        try:
            yield from it
        finally:
            self.open -= 1

    def __iter__(self):
        return self._go(super().__iter__())

    def values(self):
        return self._go(super().values())

    def items(self):
        return self._go(super().items())

    def _still(self, k, there):
        assert not self.open or there, f"{k} comes or goes in the middle of a loop"

    def __setitem__(self, k, v):
        self._still(k, k in self)
        super().__setitem__(k, v)

    def __delitem__(self, k):
        self._still(k, False)
        super().__delitem__(k)

    def pop(self, k, *d):
        self._still(k, k not in self)
        return super().pop(k, *d)


def watch(g):
    for name in TABLES:
        if type(getattr(g, name)) is dict:
            setattr(g, name, Watched(getattr(g, name)))
    assert isinstance(g.units, Watched) and isinstance(g.buildings, Watched)


def lying(g, n):
    """n dead stags about the wood, none of them noticed yet."""
    at = g.m["herds"][0]
    for k in range(n):
        s = g.spawn(fang.STAG, fang.WILD, at["x"] + k % 7, at["y"] + k // 7)
        g.kill(s.uid)
        g.units[s.uid].home = None
    assert len(g.bodies) == n
    return list(g.bodies)


def fight(g, by, victim, s=4):
    """`by` strikes the victim, which has one point left, until it is dead."""
    victim.hp = 1
    for _ in range(round(s / 0.05)):
        if not victim.alive:
            return
        by.x, by.y, by.hp, by.target, by.next_strike = victim.x + 1.0, victim.y, by.max, victim.uid, min(by.next_strike, g.t)
        g.seen[by.side].add(victim.uid)
        g.step(0.05)


def arrow(g, victim, post):
    s = g.spawn(fang.SOLDIER, H, *g._walkable(g.m["village"]["x"] + 3, g.m["village"]["y"] + 3))
    victim.hp = 1
    g.arrows.append([g.t, victim.uid, True, 25, fang.SOLDIER, s.uid, post, s.x, s.y, victim.x, victim.y])
    g.step(0.05)


@pytest.mark.parametrize("already", [CAP, CAP + 5])
@pytest.mark.parametrize("who", ["a hunter", "a soldier's arrow", "a tower's arrow", "a soldier's blow", "a beast", "a vampire", "the sun", "hunger"])
def test_a_kill_with_more_bodies_than_the_cap(who, already):
    g = game(1, 2)
    noon(g)
    old = lying(g, already)
    watch(g)
    man, vamp = rp.workers(g)[0], unit(g, "v1")
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    if who == "a hunter":
        victim = next(a for herd in g.herds() for a in herd if a.alive)
        man.job, man.leader, man.carry, man.by_hand = ("hunt", victim.herd, False, victim.uid), None, None, True
        for _ in range(100):
            if victim.alive:
                man.x, man.y = victim.x + 0.5, victim.y
                g.step(0.05)
    elif who in ("a soldier's arrow", "a tower's arrow"):
        victim = g.spawn(fang.STAG, fang.WILD, vx + 20, vy)
        arrow(g, victim, who == "a tower's arrow")
    elif who == "a soldier's blow":
        victim = g.spawn(fang.STAG, fang.WILD, vx + 12, vy)
        s = g.spawn(fang.SOLDIER, H, vx + 13, vy)
        s.w = "sword"
        fight(g, s, victim)
    elif who in ("a beast", "a vampire"):
        victim, by = man, vamp
        if who == "a beast":
            by = g.spawn(fang.CREATURE, V, vx + 12, vy, owner="v0", sub="wolf")
        victim.x, victim.y = g._walkable(vx + 12, vy)
        fight(g, by, victim)
    elif who == "the sun":
        victim, vamp.hp = vamp, 1
        for _ in range(100):
            vamp.burn += 1.0 if vamp.alive else 0.0
            g.step(0.05)
    else:
        victim, vamp.hp = vamp, 0
        g.at_dawn_starve()
    assert not victim.alive
    g.step(0.05)
    assert len(g.bodies) == CAP and len(set(g.bodies)) == CAP
    body = victim.kind != fang.VAMPIRE
    assert (victim.uid in g.bodies) is body and g.bodies[:CAP - body] == old[-(CAP - body):]  # the oldest went first
    gone = set(old) - set(g.bodies)
    assert (gone or already == CAP and not body) and not gone & set(g.units) and not any(e.get("b") in gone for e in g.evidence)


def test_ten_kills_in_one_tick_and_nobody_removed_is_seen_struck_or_counted():
    g = game(2, 2)
    noon(g)
    old = lying(g, CAP)
    watch(g)
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    stags = [g.spawn(fang.STAG, fang.WILD, vx + 14 + k, vy) for k in range(10)]
    s = g.spawn(fang.SOLDIER, H, vx + 3, vy + 3)
    for w in stags:
        w.hp = 1
        for _ in range(2):  # the second arrow comes for one that is dead already
            g.arrows.append([g.t, w.uid, True, 25, fang.SOLDIER, s.uid, False, s.x, s.y, w.x, w.y])
    looked = []
    real = g._sight
    g._sight = lambda: looked.append((len(g.bodies), [u for u in old[:10] if u in g.units])) or real()
    g.step(0.05)
    assert not any(w.alive for w in stags) and looked == [(CAP, [])]  # gone before anybody looks
    assert g.bodies[-10:] == [w.uid for w in stags]
    for _ in range(20):
        g.step(0.05)
    gone = set(old[:10])
    for side in (H, V):
        assert not gone & set(g.seen[side])
    for pid in ("h0", "v0"):
        assert not gone & {g.view(pid)["u"][i] for i in range(0, len(g.view(pid)["u"]), 7)}


def at_work(g, how, body):
    """Somebody busy with this body: (who, are they still?)."""
    if how == "butchered":
        u = rp.workers(g)[0]
        body.herd = 0
        u.job, u.leader, u.carry, u.by_hand, u.work = ("hunt", 0, False, body.uid), None, None, True, 0.0
        g.carcasses[body.uid] = u.uid
        u.x, u.y = body.x + 0.5, body.y
        return u, lambda: u.job[3:] == (body.uid,)
    u = unit(g, "v0")
    u.x, u.y, u.hp = body.x + 1.0, body.y, u.max
    if how == "dragged":
        u.act = ("drag", body.uid)
        body.drag = u.uid
    else:
        u.act = ("feed" if how == "fed on" else "cover", body.uid, g.t + 60)
    return u, lambda: u.act is not None and u.act[1] == body.uid


@pytest.mark.parametrize("how", ["dragged", "fed on", "hidden", "butchered"])
def test_a_body_somebody_is_busy_with_stays_and_the_next_oldest_goes(how):
    g = game(1, 2)
    noon(g)
    old = lying(g, CAP + 1)
    watch(g)
    u, still = at_work(g, how, g.units[old[0]])
    for _ in range(3):
        g.step(0.05)
    assert still() and old[0] in g.units and old[1] not in g.units and g.bodies == [old[0], *old[2:]]
    (u.job, u.act) = (None, None)  # it lets go: the next time its body is the oldest again
    s = g.spawn(fang.STAG, fang.WILD, *g._walkable(g.m["village"]["x"], g.m["village"]["y"]))
    g.kill(s.uid)
    g.step(0.05)
    assert old[0] not in g.units and g.bodies == [*old[2:], s.uid]


@pytest.mark.parametrize("how", ["dragged", "fed on", "hidden"])
def test_a_vampire_whose_body_is_gone_stands_up(how):
    g = game(1, 2)
    noon(g)
    body = g.units[lying(g, 1)[0]]
    u, still = at_work(g, how, body)
    g.step(0.05)
    assert still() and u.state == {"dragged": 31, "fed on": 30, "hidden": 32}[how]
    u.drag_v = 1.2
    g._remove_body(body)
    u.mx = 1.0
    g.step(0.05)
    assert u.act is None and u.drag_v == 0.0 and u.state not in (30, 31, 32)
    g.step(0.05)
    assert u.state == 1  # and walks like anybody


def test_a_carcass_whose_hunter_fell_or_left_isnt_kept():
    for left in ("fell", "left"):
        g = game(1, 2)
        noon(g)
        old = lying(g, CAP)
        u, _ = at_work(g, "butchered", g.units[old[0]])
        if left == "fell":
            g.kill(u.uid)
        else:
            u.job = ("hold", u.x, u.y)
            g.kill(g.spawn(fang.STAG, fang.WILD, u.x, u.y).uid)
        g._trim_bodies()
        assert old[0] not in g.units and len(g.bodies) == CAP


@pytest.mark.parametrize("seed", [1, 2])
def test_a_match_beside_a_person_goes_on_past_the_cap(seed):
    """A day and a night of 3 against 3, Hard and Fast, the person idle, with 40 bodies lying about from the start."""
    g = fang.Game({"bot_skill": "hard", "speed": "fast"}, random.Random(seed))
    g.seat("h0", "P", H)
    for side in (H, H, V, V, V):
        g.add_bot(side)
    g.begin()
    old = lying(g, CAP)
    watch(g)
    st = g.static()
    while g.t < st["day_s"] + st["night_s"] + 5 and not g.result:
        g.step(0.05)
        assert len(g.bodies) <= CAP
    assert not g.result or g.t > st["day_s"]
    assert len(set(old) - set(g.units)) >= 5  # people hunted, and the oldest went
