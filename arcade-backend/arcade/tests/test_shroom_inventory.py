"""Shroom World's inventory and timers (plan docs/feedback-2026-12-13.md step 5; tech SW7-SW9, SW11).
Feedback f32e2493 (shrooms go to a 6-slot inventory, eaten by choice), dc3167f4 (each lasts a minute; three active at
once is fatal), 3fa457e3 (no health bars)."""
import json
import pathlib
import random

from arcade.games import escape, sugar
from arcade.games.escape import BAD_TRIP, EAT_POINTS, INV_SLOTS, SHROOM_TIME, T

DT = 1 / 30


def _game(n=2):
    g = sugar.Game({}, random.Random(1))
    for i in range(n):
        g.add_player(f"p{i}", f"P{i}")
    g.begin()
    for p in g.players.values():
        p.ready = 0.0
    return g


def _hold(p):
    """Keep a player standing still on their spot (safe ground), whatever the map around."""
    p.tx = p.ty = None
    p.kx = p.ky = 0.0


def _shroom_at(g, p):
    """Put a shroom item right under player p."""
    key = (int(p.x // T), int(p.y // T))
    g.items[key] = "o"
    return key


def _quiet(g):
    g.enemies = []  # nothing else kills during these tests


def test_walking_over_a_shroom_puts_it_in_the_inventory_without_points():
    g = _game()
    _quiet(g)
    p = g.players["p0"]
    s0 = g.team_score
    key = _shroom_at(g, p)
    g._pickups()
    assert p.inv == 1 and key not in g.items and p.act == []
    assert g.team_score == s0 and p.score == 0  # +10 comes on eating, not on pickup


def test_a_full_inventory_leaves_the_shroom_on_the_ground():
    g = _game()
    _quiet(g)
    p = g.players["p0"]
    p.inv = INV_SLOTS
    key = _shroom_at(g, p)
    g._pickups()
    assert p.inv == INV_SLOTS == 6 and g.items.get(key) == "o"


def test_eating_moves_one_from_inventory_to_active_and_scores_ten():
    g = _game()
    p = g.players["p0"]
    p.inv = 2
    g.command("p0", {"eat": 1})
    assert p.inv == 1 and len(p.act) == 1 and p.score == EAT_POINTS == 10 and g.team_score == 10
    assert any(e["k"] == "eat" for e in g.fx)


def test_each_shroom_wears_off_after_sixty_seconds_of_game_time():
    g = _game()
    _quiet(g)
    p = g.players["p0"]
    p.inv = 1
    g.command("p0", {"eat": 0})
    ticks = int(SHROOM_TIME * 30)
    for _ in range(ticks - 3):
        _hold(p)
        g.step(DT)
    assert len(p.act) == 1 and SHROOM_TIME == 60.0
    for _ in range(6):
        _hold(p)
        g.step(DT)
    assert p.act == []


def test_two_active_live_and_the_third_kills_with_a_bad_trip():
    g = _game()
    p = g.players["p0"]
    p.inv = 3
    g.command("p0", {"eat": 0})
    g.command("p0", {"eat": 0})
    assert p.alive and len(p.act) == 2
    g.fx.clear()
    g.command("p0", {"eat": 0})
    assert not p.alive and BAD_TRIP == 3
    assert any(e["k"] == "die" and e["why"] == "bad trip: 3 shrooms active" for e in g.fx)


def test_an_expired_shroom_makes_room_so_two_more_do_not_kill():
    g = _game()
    _quiet(g)
    p = g.players["p0"]
    p.inv = 3
    g.command("p0", {"eat": 0})
    g.command("p0", {"eat": 0})
    p.act[0] = g.t  # the first one wears off on the next tick
    _hold(p)
    g.step(DT)
    assert len(p.act) == 1
    g.command("p0", {"eat": 0})
    assert p.alive and len(p.act) == 2


def test_death_clears_active_and_keeps_the_inventory_and_revive_does_not_touch_it():
    g = _game()
    p, q = g.players["p0"], g.players["p1"]
    p.inv = 4
    g.command("p0", {"eat": 0})
    g._die(p, "a mutant")
    assert p.act == [] and p.inv == 3
    # revived by touch: still no active shrooms, inventory as it was
    q.x, q.y = p.body
    g._revives()
    assert p.alive and p.act == [] and p.inv == 3


def test_a_new_level_clears_active_and_keeps_the_inventory():
    g = _game()
    p = g.players["p0"]
    p.inv = 4
    g.command("p0", {"eat": 0})
    g.command("p0", {"eat": 0})
    g._level_done(p)
    assert g.level_i == 1 and p.act == [] and p.inv == 2 and p.alive


def test_bad_slots_types_and_dead_players_are_ignored():
    g = _game()
    p = g.players["p0"]
    p.inv = 2
    for bad in (-1, 6, 7, 2, 5, "0", 0.0, 1.5, True, None, [0], {"x": 0}):
        g.command("p0", {"eat": bad})
    assert p.inv == 2 and p.act == [] and p.score == 0  # slot 2..5 hold nothing; bools/floats/strings are not slots
    g._die(p, "a mutant")
    g.command("p0", {"eat": 0})
    assert p.inv == 2 and p.act == []
    g.command("nobody", {"eat": 0})  # not in the game: nothing happens


def test_eat_only_works_in_shroom_world():
    from arcade.games import ice
    g = ice.Game({}, random.Random(1))
    g.add_player("a", "A")
    g.begin()
    a = g.players["a"]
    a.inv = 2
    g.command("a", {"eat": 0})
    assert a.inv == 2 and a.act == []


def test_a_hundred_eats_in_a_second_eat_at_most_what_the_inventory_holds():
    g = _game()
    _quiet(g)
    p = g.players["p0"]
    p.inv = 2
    for k in range(100):
        g.command("p0", {"eat": k % 6})
        if k % 3 == 0:
            _hold(p)
            g.step(DT)
    assert p.inv == 0 and len(p.act) == 2 and p.alive and p.score == 2 * EAT_POINTS


def test_inventory_and_timers_go_only_in_your_own_entry():
    g = _game(3)
    p = g.players["p0"]
    p.inv = 4
    g.command("p0", {"eat": 0})
    g.t += 12.4
    v = g.view("p0")
    mine = next(e for e in v["pl"] if e["id"] == "p0")
    others = [e for e in v["pl"] if e["id"] != "p0"]
    assert mine["inv"] == 3 and mine["act"] == [48] and mine["su"] == 1
    assert all("inv" not in e and "act" not in e for e in others)
    seen = next(e for e in g.view("p1")["pl"] if e["id"] == "p0")
    assert "inv" not in seen and "act" not in seen and seen["su"] == 1  # others see the active count only
    watcher = g.view(None)
    assert all("inv" not in e for e in watcher["pl"])


def test_the_snapshot_grows_under_100_bytes_a_player():
    g = _game(8)
    base = len(json.dumps(g.view("p0"), separators=(",", ":")))
    for p in g.players.values():
        p.inv = INV_SLOTS
        g.command(p.pid, {"eat": 0})
        g.command(p.pid, {"eat": 0})
    after = len(json.dumps(g.view("p0"), separators=(",", ":")))
    assert after - base < 100 * 8, after - base


def test_no_trip_death_constant_or_sugar_meter_left():
    src = pathlib.Path(escape.__file__).read_text()
    assert "TRIP_DEATH" not in src and "p.sugar" not in src
