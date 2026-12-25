"""Bots never decide anything for a person (owner, a hard rule): random joins, leaves, idling, reloads and rematches."""
import random

import pytest

from arcade.games import nebula, nebula_bots, nebula_data as D
from arcade.games.nebula import FLYING
from arcade.tests.nebula_kit import DT, ON
from arcade.tools.nebula_rehearsal import Ledger

KEEPS = ("cls", "owned", "upgraded", "paid", "parts")


def things(s):
    return [sorted(v.items()) if isinstance(v, dict) else sorted(v) if isinstance(v, set) else v
            for v in (getattr(s, k) for k in KEEPS)]


class Watch:
    """Fails as soon as bot code runs for a person's seat or record, or a person's ship does what they didn't ask for."""

    def __init__(self, g, monkeypatch):
        self.g, self.people, self.asked, self.bot_runs = g, set(), False, 0
        for name in ("think", "drive", "shop"):
            monkeypatch.setattr(nebula_bots, name, self.only_bots(self.real(name)))
        for name in ("buy", "pay", "swap"):
            setattr(g, name, self.only_asked(getattr(g, name)))
        self.last, fire = {}, g._fire  # who -> when they last did something

        def _fire(s, w):
            assert s.pid is None or g.t - self.last.get(s.who, g.t) < 2  # letting go sets a charged gun off, no more
            fire(s, w)
        g._fire = _fire

    @staticmethod
    def real(name, kept={}):
        return kept.setdefault(name, getattr(nebula_bots, name))

    def only_bots(self, act):
        def inner(g, s, *a, **k):
            assert s.pid is None and s.who not in self.people
            self.bot_runs += 1
            return act(g, s, *a, **k)
        return inner

    def only_asked(self, act):
        def inner(s, *a):
            assert s.pid is None or self.asked
            return act(s, *a)
        return inner

    def say(self, pid, msg):
        self.asked = True
        self.g.command(pid, msg)
        self.asked = False

    def step(self, active):
        g = self.g
        self.people |= {s.who for s in g.ships if s.pid}
        self.last.update({s.who: g.t for s in g.ships if s.pid in active or s.who not in self.last})
        was = {s.i: (s.who, s.life, s.state, s.aim, things(s)) for s in g.ships if s.pid and s.pid not in active}
        g.step(DT)
        for s in g.ships:
            if s.pid and s.pid not in active and was[s.i][0] == s.who:
                _, life, state, aim, had = was[s.i]
                assert things(s) == had and not (s.mx or s.my or s.fire)
                assert not (s.state == FLYING and state != FLYING)  # nobody launched it
                assert s.life != life or s.aim == aim


def play(seed, monkeypatch, people):
    rng = random.Random(seed)
    g = nebula.Game({"teams": rng.choice("234")}, random.Random(seed))
    book, w = Ledger(g), Watch(g, monkeypatch)
    here, seq = set(), 0
    for pid in people[:rng.randrange(1, 6)]:
        assert g.add_player(pid, pid)
        g.set_connected(pid, True)
        here.add(pid)
    g.begin()
    for s in g.ships:  # a new match: nothing of the last one
        assert (s.cls, s.kills, s.deaths, s.gold) == ("scout", 0, 0, g._start_gold()) and not s.paid
    modes = {p: "plays" for p in people}
    records = {}
    for _ in range(600):
        pid = rng.choice(people)
        roll = rng.random()
        if pid not in here:
            if g.ship_of(pid):  # a reload
                g.set_connected(pid, True)
                here.add(pid)
            elif g.add_player(pid, pid):
                g.set_connected(pid, True)
                here.add(pid)
                s = g.ship_of(pid)
                assert records.get(pid, s.who) == s.who  # their own record, always
                records[pid] = s.who
        elif roll < 0.35:
            if rng.random() < 0.5:
                w.say(pid, {"act": "leave"})
            g.set_connected(pid, False)
            here.discard(pid)
        elif roll < 0.55:
            modes[pid] = rng.choice(["plays", "idles", "idles"])
            if modes[pid] == "idles" and rng.random() < 0.5:
                w.say(pid, {"seq": (seq := seq + 1), "mx": 0, "my": 0, "fire": False, "aim": 0.0})
            elif modes[pid] == "idles":
                g.ship_of(pid).let_go()
        active = {p for p in here if modes[p] == "plays" and g.ship_of(p)}
        for p in active:
            seq += 1
            s = g.ship_of(p)
            w.say(p, {"seq": seq, "mx": 0, "my": 0, "life": s.life})
            w.say(p, {"seq": seq, "mx": rng.uniform(-1, 1), "my": rng.uniform(-1, 1), "aim": rng.uniform(-3, 3),
                      "fire": rng.random() < 0.6, "dist": 300, "life": s.life})
            if rng.random() < 0.3:
                w.say(p, {"act": "buy", "item": rng.choice(["needle", "engine1", "shield1", "gunship"])})
        for _ in range(rng.randrange(1, 40)):
            w.step(active)
        book.meet()
        for s in g.ships:
            assert s.gold == pytest.approx(book.gold[s.who], abs=1e-3), (s.i, s.pid)  # no gold made, lost or moved
        for p, rec in g.saved.items():
            assert rec["gold"] == pytest.approx(book.gold[rec["who"]], abs=1e-3) and g.ship_of(p) is None
        whos = [s.who for s in g.ships] + [r["who"] for r in g.saved.values()]
        assert len(whos) == len(set(whos)) and {s.pid for s in g.ships if s.pid} == set(g.names)
    assert w.bot_runs > 1000 and len(records) > 3
    return g


@pytest.mark.parametrize("seed", range(4))
def test_no_bot_ever_touches_a_person_or_their_things(seed, monkeypatch):
    monkeypatch.setattr(D, "SWITCHES", dict(ON))
    people = [f"p{i}" for i in range(14)]
    for match in range(2):  # and the rematch
        play(seed * 10 + match, monkeypatch, people)


def test_the_words_of_the_old_takeover_are_gone():
    import inspect
    text = inspect.getsource(nebula) + inspect.getsource(D) + inspect.getsource(nebula_bots)
    for word in ("IDLE", "_pilot(", "BOT_SPENDS_AFTER", "bot_may_spend", '"auto"', "active_at", "BOT_WAITS"):
        assert word not in text
