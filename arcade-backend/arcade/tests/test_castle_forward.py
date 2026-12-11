"""Castle Squabble units never go backwards (owner 2026-12-11: "under no circumstances can monsters in castle fight go
backwards. ever. they move towards the enemy castle, and engage in combat with obstacles between them and the
castle")."""
import random

from arcade.games import castle as C

from .test_castle_roster import game, tick, unit


def test_no_unit_ever_steps_back_in_a_bot_game():
    """Every unit of a 4-bot match, every tick, for 6 minutes: its x never moves toward its own side."""
    for seed in (1, 2):
        g = C.Game({"starting_gold": 600}, random.Random(seed))
        g.add_player("h", "H")
        g.begin()
        last, moves = {}, 0
        for _ in range(6 * 60 * C.TICK):
            g.step(1 / C.TICK)
            for uid, u in g.units.items():
                if uid in last:
                    back = (last[uid] - u["x"]) * C.fwd(u["team"])
                    assert back <= 1e-9, (seed, g.t, u["kind"], u["team"], back)
                    moves += last[uid] != u["x"]
                last[uid] = u["x"]
            if g.result:
                break
        assert moves > 1000, seed  # units did march


def test_an_enemy_behind_is_never_a_target():
    for team, ahead in ((0, 1), (1, -1)):
        g = game()
        x = C.W / 2
        g.units = {1: unit(1, "footman", team, x, C.CASTLE_Y), 2: unit(2, "raider", 1 - team, x - ahead * 60, C.CASTLE_Y)}
        g._index()
        assert g._find_target(g.units[1]) is None, team  # 60 behind, well inside its aggro: ignored
        g.units[2]["x"] = x + ahead * 60  # in front of it: the obstacle it fights
        g._index()
        assert g._find_target(g.units[1]) == ("u", 2), team


def test_an_engaged_unit_walks_on_when_its_foe_slips_behind():
    for team, ahead in ((0, 1), (1, -1)):
        g = game()
        x = C.W / 2
        g.units = {1: unit(1, "footman", team, x, C.CASTLE_Y), 2: unit(2, "raider", 1 - team, x - ahead * 40, C.CASTLE_Y + 30)}
        g.units[2]["hp"] = 10 ** 9  # the raider can't die: only where the footman goes matters
        for _ in range(2 * C.TICK):
            before = g.units[1]["x"]
            tick(g, buildings=False)
            assert (g.units[1]["x"] - before) * ahead >= 0, team
        assert (g.units[1]["x"] - x) * ahead > 50, team  # it marched on toward the enemy castle


def test_an_archer_past_the_front_line_waits_instead_of_backing_up():
    for team, ahead in ((0, 1), (1, -1)):
        g = game()
        gx = C.W / 2
        g.units = {1: unit(1, "footman", team, gx, C.CASTLE_Y), 2: unit(2, "bowman", team, gx + ahead * 50, C.CASTLE_Y)}
        start = g.units[2]["x"]
        for _ in range(C.TICK):
            before = g.units[2]["x"]
            tick(g, buildings=False)
            assert (g.units[2]["x"] - before) * ahead >= 0, team
        assert (g.units[2]["x"] - start) * ahead >= 0
