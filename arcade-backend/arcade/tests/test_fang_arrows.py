"""Of Fire and Fang, feedback 2026-12-19 step 14: edge arrows to the village and your allies (owner; cto FE2).
Reproduced first: a human player had no way to find the fort or another human hero off screen; allies out of sight
were not in the view at all (K1). The owner made one exception: ally heroes' positions, nothing they see."""
from arcade.games import fang
from arcade.tests.test_fang_village import game, unit


def test_human_views_carry_the_other_human_heroes_ids_and_positions_only():
    g = game(humans=3, vampires=2)
    h0, h1, h2 = unit(g, "h0"), unit(g, "h1"), unit(g, "h2")
    h2.x, h2.y = h0.x + 200, h0.y + 150  # far out of anyone's sight
    v = g.view("h0")
    assert sorted(v["al"]) == sorted([[h1.uid, round(h1.x * 10), round(h1.y * 10)], [h2.uid, round(h2.x * 10), round(h2.y * 10)]])
    assert all(len(r) == 3 and all(type(x) is int for x in r) for r in v["al"])
    assert h0.uid not in [r[0] for r in v["al"]]
    vampires = {unit(g, p).uid for p in ("v0", "v1")}
    assert not vampires & {r[0] for r in v["al"]}


def test_vampire_and_watcher_views_never_carry_it():
    g = game(humans=3, vampires=2)
    for pid in ("v0", "v1"):
        assert "al" not in g.view(pid)
    assert "al" not in g.view("watcher-1")


def test_a_fallen_ally_drops_out():
    g = game(humans=2, vampires=1)
    h1 = unit(g, "h1")
    h1.alive = False
    assert g.view("h0")["al"] == []
    assert unit(g, "h0").kind == fang.HERO


def test_a_player_whose_unit_is_gone_is_skipped():
    g = game(humans=3, vampires=1)
    del g.units[unit(g, "h2").uid]
    assert [r[0] for r in g.view("h0")["al"]] == [unit(g, "h1").uid]
