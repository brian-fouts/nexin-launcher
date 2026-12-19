"""Castle Squabble bots see one screen (docs/arcade/castle-squabble.md "Feedback 2026-12-12: a map five screens long"
step 5; brief "Step 1 brief: march numbers" item 9; tech M5; memory "bots perceive fairly"). A bot looks at the enemy
castle, home or its front (SCREEN_W wide), scans at 2 Hz, and builds its counter only from what it remembers seeing.
Single interactions plus two short seeded bot-only matches (well under a minute together)."""
import random
import statistics
import time

import pytest

from arcade.tests.castle_seats import seat_bots
from arcade.games import castle as C
from arcade.games.base import Sightings

LOOKS = [n for n, _ in C.BOT_LOOKS]


def unit(uid, kind, team, x, y=C.CASTLE_Y, owner=None):
    s = C.UNITS[kind]
    return {"id": uid, "kind": kind, "team": team, "owner": owner or ("a" if team == 0 else "b"), "x": float(x),
            "y": float(y), "hp": s["hp"], "max": s["hp"], "cd": 0.0, "tgt": None, "retarget": 0.0, "lane": 0.0}


def game():
    g = C.Game({"starting_gold": 100000}, random.Random(1))
    g.add_player("a", "A")
    g.add_player("b", "B")
    g.bots.add("a")
    x0 = C.zone_x0(0) + C.FOOT
    for i, k in enumerate(("barracks", "kennel", "range", "bank")):
        g.build("a", k, x0 + i * C.CELL, C.ZONE_Y + C.FOOT)
    return g


def look(g, where, pid="a"):
    """Points the bot's screen at `where` and scans once."""
    eye = g._bot_eye_now(pid)
    eye.look = LOOKS.index(where)
    g._bot_scan(pid, eye)
    return eye


# ---------------------------------------------------------------- the look and the memory
def test_the_cycle_is_enemy_home_front_and_the_screen_is_a_players():
    assert C.BOT_LOOKS == (("enemy", 2.0), ("home", 3.0), ("front", 4.0))
    assert (C.BOT_FORGET_UNIT, C.BOT_FORGET_BUILDING, C.BOT_SCAN_EVERY) == (30.0, 120.0, 0.5)
    assert C.SCREEN_W == 2457
    g = game()
    assert g.bot_look_x(0, "home") == C.CASTLE_X[0] + 900
    assert g.bot_look_x(0, "front") == C.W / 2  # no units: the middle
    # the enemy castle with its whole build area, clamped to the map edge (as the E jump shows it)
    ex = g.bot_look_x(0, "enemy")
    assert ex + C.SCREEN_W / 2 == C.W and ex - C.SCREEN_W / 2 < C.CASTLE_X[1] - C.CASTLE_R
    assert g.bot_look_x(1, "enemy") - C.SCREEN_W / 2 == 0


def test_first_look_is_the_enemy_castle_and_bots_switch_out_of_step():
    g = seat_bots(C.Game({"starting_gold": 300}, random.Random(2)), 3, 3)
    bots = [q for q in g.players if q in g.bots]
    looks = {q: [] for q in bots}
    for _ in range(int(14.5 * C.TICK)):  # before the first castle hit
        g.step(1 / C.TICK)
        for q in bots:
            looks[q].append(LOOKS[g.eyes[q].look])
    for q in bots:
        assert looks[q][0] == "enemy"
        seq = [w for i, w in enumerate(looks[q]) if i == 0 or w != looks[q][i - 1]]
        assert seq[:4] == ["enemy", "home", "front", "enemy"], seq
    first_home = [looks[q].index("home") for q in bots]
    assert len(set(first_home)) == len(bots)  # staggered by 0.9 s each


def test_an_enemy_off_the_screen_is_not_seen():
    # W 5050 (plan "Feedback 2026-12-19" step 2): the enemy look (made with the eye) covers x >= W - SCREEN_W, so the
    # unseen spots are behind the home screen's back edge
    g = game()
    hx = g.bot_look_x(0, "home")
    g.units = {100: unit(100, "raider", 1, 300), 101: unit(101, "drake", 1, hx - C.SCREEN_W / 2 - 5)}
    look(g, "home")
    assert g.bot_seen("a") == ([], [])
    g.units[102] = unit(102, "footman", 1, hx + 100)
    look(g, "home")
    assert g.bot_seen("a") == (["footman"], [])


def test_a_seen_unit_counts_until_its_memory_fades():
    g = game()
    hx = g.bot_look_x(0, "home")
    g.units = {100: unit(100, "raider", 1, hx)}
    look(g, "home")
    g.units[100]["x"] = hx + 3 * C.SCREEN_W  # it walked off the screen
    for t in (1.0, 15.0, C.BOT_FORGET_UNIT - 0.1):
        g.t = t
        look(g, "home")
        assert g.bot_seen("a")[0] == ["raider"], t
    g.t = C.BOT_FORGET_UNIT + 0.1
    assert g.bot_seen("a")[0] == []  # faded (even before the next scan prunes it)
    look(g, "home")
    assert g.eyes["a"].units.seen == {}


def test_a_building_counts_for_two_minutes_or_until_seen_gone():
    g = game()
    tower = C.BUILDINGS["tower"]
    bid = g._id()
    ex = g.bot_look_x(0, "enemy")
    g.buildings[bid] = {"id": bid, "kind": "tower", "team": 1, "owner": "b", "x": ex, "y": C.CASTLE_Y,
                        "hp": tower["hp"], "max": tower["hp"]}
    look(g, "enemy")
    g.t = 100.0
    look(g, "home")
    assert g.bot_seen("a")[1] == ["tower"]
    g.t = C.BOT_FORGET_BUILDING + 0.1
    assert g.bot_seen("a")[1] == []
    look(g, "enemy")  # seen again ...
    g.buildings[bid]["x"] = -1e6  # ... then not there when the bot looks at its spot: seen gone
    look(g, "enemy")
    assert g.bot_seen("a")[1] == []


def test_the_bot_still_counters_a_mix_it_saw():
    g = game()
    hx = g.bot_look_x(0, "home")
    g.units = {100 + i: unit(100 + i, "drake", 1, hx + 10 * i) for i in range(3)}
    look(g, "home")
    picks = [g._bot_choice("a") for _ in range(100)]
    assert sum(p in ("archery", "mage", "aerie") for p in picks) >= 70
    g = game()  # the same fliers off screen: no counter, so the Spire is never picked
    g.units = {100 + i: unit(100 + i, "drake", 1, hx + 3 * C.SCREEN_W) for i in range(3)}
    look(g, "home")
    assert "aerie" not in [g._bot_choice("a") for _ in range(100)]


# ---------------------------------------------------------------- M5c: _bot_choice reads nothing it hasn't seen
class Spy(dict):
    """An enemy unit or building that records every read of its fields."""
    reads: list = []

    def __getitem__(self, k):
        Spy.reads.append((self.get("id"), k))
        return super().__getitem__(k)

    def get(self, k, d=None):
        if k != "id":
            Spy.reads.append((dict.get(self, "id"), k))
        return super().get(k, d)


def test_bot_choice_reads_no_enemy_unit_or_building():
    g = game()
    hx = g.bot_look_x(0, "home")
    g.units = {100: unit(100, "raider", 1, hx), 101: unit(101, "drake", 1, hx + 3 * C.SCREEN_W)}
    tower = C.BUILDINGS["tower"]
    bid = g._id()
    g.buildings[bid] = {"id": bid, "kind": "tower", "team": 1, "owner": "b", "x": C.CASTLE_X[1], "y": C.CASTLE_Y,
                        "hp": tower["hp"], "max": tower["hp"]}
    look(g, "home")  # the scan itself looks at the screen (that is the seeing); the decision may not
    g.units = {k: Spy(v) for k, v in g.units.items()}
    g.buildings = {k: (Spy(v) if v["team"] == 1 else v) for k, v in g.buildings.items()}
    Spy.reads = []
    for _ in range(50):
        g._bot_choice("a")
    assert Spy.reads == []
    # what it decided from: the raider on screen and the tower its first (enemy castle) look caught, not the drake
    assert g.bot_seen("a") == (["raider"], ["tower"])


# ---------------------------------------------------------------- the strike only while looking home
def test_a_bot_looking_at_its_front_never_fires_the_strike():
    g = game()
    g.players["a"]["strike"] = True
    g.units = {100 + i: unit(100 + i, "footman", 1, C.CASTLE_X[0] + 150, C.CASTLE_Y + 10 * i) for i in range(8)}
    g._index()
    for where in ("front", "enemy"):
        eye = g._bot_eye_now("a")
        eye.look, eye.until = LOOKS.index(where), 99.0
        g.ai_t["a"] = 99.0
        g._bot("a", 0)
        assert g.players["a"]["strike"] and not g.strikes, where
    g.eyes["a"].look = LOOKS.index("home")
    g._bot("a", 0)
    assert g.strikes and not g.players["a"]["strike"]


def test_a_castle_hit_sends_the_bot_home_at_once():
    g = game()
    eye = g._bot_eye_now("a")
    eye.look, eye.until = LOOKS.index("front"), 99.0
    g.castle[0] -= 10
    g._bot_eye("a")
    assert LOOKS[eye.look] == "home" and eye.until == pytest.approx(g.t + 3.0)


# ---------------------------------------------------------------- M5a/b: cheap and bounded, over a whole match
def test_scans_are_2hz_staggered_and_memory_stays_bounded_over_a_match():
    g = seat_bots(C.Game({"starting_gold": 600, "time_limit": 5}, random.Random(5)), 5, 5)
    bots = [q for q in g.players if q in g.bots]
    assert len(bots) == 10
    per_tick = []
    biggest = 0
    while not g.result:
        before = sum(e.scans for e in g.eyes.values())
        g.step(1 / C.TICK)
        per_tick.append(sum(e.scans for e in g.eyes.values()) - before)
        biggest = max(biggest, max(e.size() for e in g.eyes.values()))
    secs = g.t
    assert secs > 30
    for q in bots:
        assert g.eyes[q].scans <= 2 * secs + 1, (q, g.eyes[q].scans, secs)
    assert max(per_tick) == 1  # 10 bots, 10 ticks per 0.5 s: never two scans on one tick
    assert biggest <= C.UNIT_CAP + C.SLOTS_PER_TEAM == 380


def test_the_bot_look_adds_almost_nothing_to_a_tick():
    """M5: with 10 bots the look + scan work stays within 0.3 ms per tick (median, scan ticks included); the full
    tick numbers are test_castle_bigmap's / test_castle_pace's."""
    rng = random.Random(7)
    g = seat_bots(C.Game({"starting_gold": 100000}, random.Random(1)), 5, 5)
    kinds = list(C.UNITS)
    g.units = {}
    for i in range(2 * C.UNIT_CAP):
        uid = 10000 + i
        g.units[uid] = unit(uid, rng.choice(kinds), i % 2, rng.uniform(100, C.W - 100),
                            C.CASTLE_Y + rng.uniform(-C.LANE, C.LANE))
    g._index()
    bots = [q for q in g.players if q in g.bots]
    times = []
    for _ in range(200):
        g.t += 1 / C.TICK
        t0 = time.perf_counter()
        for q in bots:
            g._bot_eye(q)
        times.append(time.perf_counter() - t0)
    med = statistics.median(times)
    print(f"bot look, 10 bots, 400 units: median {med * 1000:.3f} ms, max {max(times) * 1000:.3f} ms")
    if med > 0.0003:  # cto I2b: the budget; CI asserts ~2x so a loaded Mac never blocks a deploy
        print(f"\nWARNING: castle bot look median s {med} over its 0.0003 budget (cto I2b)")
    assert med <= 0.0006


def test_sightings_prune_drops_faded_and_gone():
    m = Sightings(forget=5.0)
    m.saw(1, 0.0, 0, 0)
    m.saw(2, 4.0, 0, 0)
    m.saw(3, 4.0, 0, 0)
    m.prune(5.5, alive={1, 2})
    assert set(m.seen) == {2}  # 1 faded, 3 gone
