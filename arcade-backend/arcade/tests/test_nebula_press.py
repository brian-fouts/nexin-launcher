"""No thrust press is ever lost (owner's "your first key press always counts"): whenever it came, tapped or held, with
messages late, lost or in another order. And a key still down from the last ship launches nobody past their shop."""
import random

import pytest

from arcade.games import nebula_data as D
from arcade.games.nebula import DOCKED, FLYING
from arcade.tests.conftest import Clock, Sock, lineup, make_room, seat

from .nebula_kit import DT, game, run
from .test_nebula_dock import die


class Page:
    """This release's page on a bad line: it says what its keys do at once and every 0.4 s, and each message arrives late,
    in any order, or never."""

    def __init__(self, g, rng, pid="p", loss=0.3, delay=0.4):
        self.g, self.rng, self.pid, self.loss, self.delay = g, rng, pid, loss, delay
        self.seq = self.go = self.t = self.said = 0
        self.down, self.stuck, self.life, self.line = False, False, g.ship_of(pid).life, []

    def say(self):
        self.seq, self.said = self.seq + 1, self.t
        if self.rng.random() >= self.loss:
            self.line.append((self.t + self.rng.uniform(0, self.delay), {
                "seq": self.seq, "mx": int(self.down and not self.stuck), "my": 0, "aim": 0.0, "go": self.go, "life": self.life}))

    def key(self, down):
        self.go += down and not self.down
        self.down, self.stuck = down, False
        self.say()

    def step(self):
        life = self.g.ship_of(self.pid).life
        if life != self.life:  # its next ship: what it still holds counts as let go
            self.life, self.go, self.stuck = life, 0, self.down
            self.say()
        if self.t - self.said >= 0.4:
            self.say()
        for m in sorted((m for m in self.line if m[0] <= self.t), key=lambda m: m[0]):
            self.line.remove(m)
            self.g.command(self.pid, m[1])
        self.g.step(DT)
        self.t += DT


@pytest.mark.parametrize("held", [0.0, 0.03, 0.3, 60.0], ids=["let go at once", "30 ms", "0.3 s", "held"])
@pytest.mark.parametrize("where", ["alone at the start", "a running match", "after a respawn"])
def test_every_press_launches(where, held):
    for seed in range(40):
        rng = random.Random(seed)
        g = game(begin=False, shut=where == "alone at the start")
        g.add_player("p", "x")
        g.set_connected("p", True)
        g.begin()
        s = g.ship_of("p")
        page = Page(g, rng)
        if where == "after a respawn":
            die(g, s)
            while s.state != DOCKED:
                page.step()
            page.step()
        for _ in range(rng.randrange(3)):
            page.step()
        page.key(True)
        t0 = up = page.t + held
        while s.state == DOCKED and page.t < t0 + 6:
            if page.down and page.t >= up:
                page.key(False)
            page.step()
        assert s.state == FLYING and g.opened, seed


@pytest.mark.parametrize("tapped", [False, True])
def test_a_key_down_since_the_last_ship_launches_nobody_in_any_order(tapped):
    for seed in range(60):
        rng = random.Random(seed)
        g = game(begin=False)
        g.add_player("p", "x")
        g.set_connected("p", True)
        g.begin()
        s, page = g.ship_of("p"), Page(g, rng)
        page.key(True)
        while s.state == DOCKED:
            page.step()
        die(g, s)
        while s.state != DOCKED:
            if tapped and rng.random() < 0.2:  # hammering the key while dead
                page.key(not page.down)
            page.step()
        for _ in range(90):
            page.step()
            assert s.state == DOCKED, seed
        page.key(False)
        page.key(True)
        for _ in range(150):
            page.step()
        assert s.state == FLYING, seed


def test_a_tap_long_ago_launches_nobody():
    """Ann tapped and waits for Bob: she is ready, but only a key she holds takes her out when the docks open."""
    g = game(begin=False, shut=True)
    for p in "ab":
        g.add_player(p, p)
        g.set_connected(p, True)
    g.begin()
    a, b = g.ship_of("a"), g.ship_of("b")
    g.command("a", {"seq": 1, "mx": 0, "my": 0, "go": 1, "life": a.life})
    run(g, 2)
    assert a.ready and not g.opened
    g.command("b", {"seq": 1, "mx": 1, "my": 0, "go": 1, "life": b.life})
    run(g, 1)
    assert g.opened and b.state == FLYING and a.state == DOCKED


def test_a_tap_counts_after_a_reload_too():
    """The new page counts its presses from none, and only the message after the tap arrives."""
    g = game(begin=False)
    g.add_player("p", "x")
    g.set_connected("p", True)
    g.begin()
    s = g.ship_of("p")
    g.command("p", {"seq": 1, "mx": 1, "my": 0, "go": 3, "life": s.life})
    run(g, 1)
    die(g, s)
    while s.state != DOCKED:
        g.step(DT)
    g.command("p", {"seq": 2, "mx": 0, "my": 0, "go": 0, "life": s.life})
    s.go = 3  # it had pressed for this one too
    g.set_connected("p", False)
    g.set_connected("p", True)
    g.command("p", {"seq": 0, "mx": 0, "my": 0, "go": 1, "life": s.life})
    g.step(DT)
    assert s.state == FLYING


def test_a_second_tab_launches_nobody():
    """The first tab keeps sending the press it counted long ago: only a key held in either tab, or a new press, launches."""
    g = game(begin=False)
    g.add_player("p", "x")
    g.set_connected("p", True)
    g.begin()
    s = g.ship_of("p")
    s.go = 1  # a tap while the docks were shut
    g.set_connected("p", True)
    g.command("p", {"seq": 9, "mx": 0, "my": 0, "go": 1, "life": s.life})
    run(g, D.PRESS_BUFFER)
    assert s.state == DOCKED
    g.command("p", {"seq": 10, "mx": 0, "my": 0, "go": 2, "life": s.life})
    g.step(DT)
    assert s.state == FLYING


@pytest.mark.asyncio
@pytest.mark.parametrize("tap", [False, True])
async def test_a_press_on_the_loading_screen_starts_the_match(tap):
    """The cause of the lost presses: the room dropped every message until the match ran, and the ship had to hear "no key" first."""
    r = make_room("nexin-nebula", {}, lineup(["a"]), clock=Clock())
    r.load_gate = True
    a = Sock()
    await r.connect(a, seat("a"))
    assert r.phase == "loading"
    g = r.game
    s = g.ship_of(r.ords["a"])
    await r.command(a, {"type": "input", "seq": 1, "mx": 1, "my": 0, "go": 1, "life": s.life})
    if tap:
        await r.command(a, {"type": "input", "seq": 2, "mx": 0, "my": 0, "go": 1, "life": s.life})
    await r.command(a, {"type": "input", "act": "buy", "item": "engine1"})
    assert s.ready and not any(s.parts.values()) and s.state == DOCKED and g.t == 0
    await r.command(a, {"type": "loaded"})
    r.tick(DT)
    assert r.phase == "playing" and g.opened and s.state == FLYING


@pytest.mark.asyncio
async def test_other_games_still_drop_keys_while_loading():
    from arcade import catalog
    assert [k for k, spec in catalog.GAMES.items() if spec.game_class().LOADING_KEYS] == ["nexin-nebula"]


@pytest.mark.parametrize("go", [None, -1, 1.5, "2", [], True, 1e400])
def test_a_strange_count_is_no_press(go):
    g = game(begin=False)
    g.add_player("p", "x")
    g.begin()
    s = g.ship_of("p")
    g.command("p", {"seq": 1, "mx": 0, "my": 0, "go": go, "life": s.life})
    run(g, D.PRESS_BUFFER)
    assert s.state == DOCKED
