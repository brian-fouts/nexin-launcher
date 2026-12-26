"""Een rules engine and bots (docs/een-design.md Plan v1 step 4; requirements docs/tech/een.md H1-H5, S1-S5, B1-B3,
R2). Pure Game tests, plus the Room for the hidden-information sends. Formula tests only, no balance simulation."""
import asyncio
import copy
import json
import random
import time

import pytest

from arcade import catalog
from arcade.games import een
from arcade.games.een import Game, bot_decide

from .conftest import BOT, Clock, Sock, lineup, make_room, seat


def game(n=4, humans=0, seed=1, settings=None):
    """n seats: `humans` humans (h1, h2...) then bots, dealt."""
    g = Game(settings or {}, random.Random(seed))
    for i in range(humans):
        g.add_player(f"h{i + 1}", f"H{i + 1}")
        g.set_connected(f"h{i + 1}", True)
    for _ in range(n - humans):
        g.add_bot()
    g.begin()
    g.fx.clear()
    return g


def setup(g, hands, top="g5", color=None, turn=0, stack=0, pile=None):
    """Fix the table: hands per seat (in order), the top card, whose turn."""
    for p, h in zip(g.order, hands):
        g.seats[p]["hand"] = list(h)
        g.seats[p]["called"] = False
    g.discard = [top]
    g.color = color or top[0]
    g.stack = stack
    if pile is not None:
        g._pile = list(pile)
    g.dir = 1
    g._set_turn(turn)
    g.fx.clear()


def run(g, seconds):
    for _ in range(int(seconds * g.TICK)):
        g.step(1 / g.TICK)


def hand(g, i):
    return g.seats[g.order[i]]["hand"]


# ------------------------------------------------------------------------------------------------ deck and deal
def test_deck_is_104_with_no_wild_draw_four():
    d = een.deck()
    assert len(d) == 104 and d.count("w") == 4
    for c in een.COLORS:
        assert d.count(c + "0") == 1
        for r in [str(i) for i in range(1, 10)] + ["S", "R", "D2"]:
            assert d.count(c + r) == 2
    assert not any("4" in c and c.startswith("w") for c in d)


def test_deal_seven_each_and_first_card_is_a_number():
    for seed in range(30):
        g = game(4, seed=seed)
        assert all(len(g.seats[p]["hand"]) == 7 for p in g.order)
        assert g.discard[-1] != "w" and een.rank(g.discard[-1]) not in ("S", "R", "D2")
        assert len(g._pile) + 28 + 1 == 104


def test_card_codes_match_the_atlas_keys():
    """Art brief keys: <c><n>, <c>S, <c>R, <c>D2, w, w_<c> with c in g a j m."""
    assert een.COLORS == ("g", "a", "j", "m")
    assert set(een.deck()) <= {c + r for c in "gajm" for r in [str(i) for i in range(10)] + ["S", "R", "D2"]} | {"w"}


def test_solo_start_gets_a_bot_and_late_arrivals_watch():
    g = Game({}, random.Random(1))
    g.add_player("h1", "H")
    g.begin()
    assert len(g.order) == 2 and g.order[1] in g.bots
    assert g.add_player("h2", "Late") is False


def test_max_four_seats():
    g = Game({}, random.Random(1))
    assert all(g.add_player(f"p{i}", "x") for i in range(4))
    assert g.add_player("p5", "x") is False


# ------------------------------------------------------------------------------------------------ play rules
def test_play_matches_colour_or_symbol_or_wild_only():
    g = game(2, humans=2)
    a, b = g.order
    setup(g, [["g7", "a5", "j9", "w", "mS"], ["g1", "g2"]], top="g5")
    g.command(a, {"play": "j9"})  # neither colour nor number
    assert g.discard[-1] == "g5" and g.cur == a
    g.command(a, {"play": "a5"})  # same number
    assert g.discard[-1] == "a5" and g.color == "a" and g.cur == b
    setup(g, [["g7", "a5", "w"], ["g1", "g2"]], top="g5")
    g.command(a, {"play": "g7"})  # same colour
    assert g.discard[-1] == "g7"
    setup(g, [["j7", "w", "a1"], ["g1", "g2"]], top="g5")
    g.command(a, {"play": "w"})
    assert g.picking and g.cur == a
    g.command(b, {"color": "j"})  # not b's pick
    assert g.picking
    g.command(a, {"color": "jade"})
    assert not g.picking and g.color == "j" and g.cur == b and g.discard[-1] == "w_j"
    assert g.view(b)["top"] == "w_j"


def test_on_a_coloured_wild_only_colour_or_another_wild_fits():
    assert een.fits("j3", "w_j", "j", 0) and not een.fits("g3", "w_j", "j", 0) and een.fits("w", "w_j", "j", 0)


def test_skip_and_reverse():
    g = game(4, humans=4)
    p = g.order
    setup(g, [["gS", "g1"], ["a1", "a2"], ["a1", "a2"], ["a1", "a2"]], top="g5")
    g.command(p[0], {"play": "gS"})
    assert g.cur == p[2]
    setup(g, [["gR", "g1"], ["a1", "a2"], ["a1", "a2"], ["a1", "a2"]], top="g5")
    g.command(p[0], {"play": "gR"})
    assert g.dir == -1 and g.cur == p[3]


def test_reverse_is_a_skip_with_two_players():
    g = game(2, humans=2)
    a, b = g.order
    setup(g, [["gR", "g1", "g2"], ["a1", "a2"]], top="g5")
    g.command(a, {"play": "gR"})
    assert g.cur == a


def test_stack_two_plus_two_plus_two_then_draw_six():
    g = game(4, humans=4)
    p = g.order
    setup(g, [["gD2", "g1"], ["aD2", "a2"], ["jD2", "j2"], ["m1", "m2", "g3"]], top="g5",
          pile=[f"m{i}" for i in range(1, 10)] * 2)
    g.command(p[0], {"play": "gD2"})
    g.command(p[1], {"play": "aD2"})
    g.command(p[2], {"play": "jD2"})
    assert g.stack == 6 and g.cur == p[3]
    g.command(p[3], {"draw": True})
    assert len(hand(g, 3)) == 9 and g.stack == 0 and g.cur == p[0]  # drew 6 and lost the turn
    assert g.seats[p[3]]["stack"] == 6


def test_only_a_draw_two_answers_a_stack():
    g = game(2, humans=2)
    a, b = g.order
    setup(g, [["gD2", "g1", "g2"], ["w", "gS", "gR", "g7", "mD2"]], top="g5")
    g.command(a, {"play": "gD2"})
    for c in ("w", "gS", "gR", "g7"):
        g.command(b, {"play": c})
        assert g.discard[-1] == "gD2" and g.cur == b
    g.command(b, {"play": "mD2"})  # any colour's Draw Two
    assert g.stack == 4 and g.cur == a


def test_draw_one_and_play_it_if_it_fits_else_the_turn_passes():
    g = game(2, humans=2)
    a, b = g.order
    setup(g, [["a1", "a2"], ["j1", "j2"]], top="g5", pile=["g9"])
    g.command(a, {"draw": True})
    assert g.cur == a and g.drawn == "g9" and g.view(a)["me"]["can"] == ["g9"]
    g.command(a, {"play": "a1"})  # only the drawn card may be played
    assert g.discard[-1] == "g5"
    g.command(a, {"play": "g9"})
    assert g.discard[-1] == "g9" and g.cur == b
    setup(g, [["a1", "a2"], ["j1", "j2"]], top="g5", pile=["m3"])
    g.command(a, {"draw": True})
    assert g.cur == b and "m3" in hand(g, 0)
    setup(g, [["a1", "a2"], ["j1", "j2"]], top="g5", pile=["g9"])
    g.command(a, {"draw": True})
    g.command(a, {"draw": True})  # keep it: the turn passes
    assert g.cur == b and "g9" in hand(g, 0)


def test_finishing_on_an_action_card_or_a_wild_wins():
    for last in ("gS", "gR", "w"):
        g = game(3, humans=3)
        setup(g, [[last], ["a1"], ["a2"]], top="g5")
        g.seats[g.order[0]]["called"] = True
        g.command(g.order[0], {"play": last})
        assert g.result == "H1 won" and g.winner == g.order[0] and not g.picking


def test_a_winning_draw_two_ends_the_game_and_nobody_draws():
    g = game(2, humans=2)
    a, b = g.order
    setup(g, [["gD2"], ["a1", "a2"]], top="g5")
    g.seats[a]["called"] = True
    g.command(a, {"play": "gD2"})
    assert g.result and len(hand(g, 1)) == 2
    run(g, 5)
    assert len(hand(g, 1)) == 2


def test_reshuffle_keeps_the_top_card_and_wilds_lose_their_colour():
    g = game(2, humans=2)
    a, b = g.order
    setup(g, [["a1", "a2"], ["j1", "j2"]], top="g5", pile=[])
    g.discard = ["w_j", "j3", "m3", "g3", "g5"]
    g.command(a, {"draw": True})
    assert g.discard == ["g5"]
    assert sorted(g._pile + [c for c in hand(g, 0) if c not in ("a1", "a2")]) == sorted(["w", "j3", "m3", "g3"])


# ------------------------------------------------------------------------------------------------ Een! and Catch
def test_a_missed_call_opens_a_3s_window_and_the_first_catch_wins():
    g = game(3, humans=3)
    p = g.order
    setup(g, [["g1", "g2"], ["a1", "a2"], ["a3", "a4"]], top="g5", pile=["m5"] * 10)
    g.command(p[0], {"play": "g1"})
    assert g.windows and p[0] in g.windows
    assert g.view(p[1])["me"]["catch_ok"] and not g.view(p[0])["me"]["catch_ok"]
    g.command(p[0], {"catch": p[0]})  # can't catch yourself
    g.command(p[2], {"catch": True})
    assert len(hand(g, 0)) == 3 and g.seats[p[0]]["catch"] == 2
    g.command(p[1], {"catch": True})  # a second Catch: no-op
    assert len(hand(g, 0)) == 3
    assert g.view(p[0])["me"]["msg"] == f"H3 caught you: +2. {een.TEACH}"
    assert "Press Een! (E) before you play your second-to-last card." in g.view(p[0])["me"]["msg"]


def test_own_een_inside_the_window_is_safe():
    g = game(3, humans=3)
    p = g.order
    setup(g, [["g1", "g2"], ["a1", "a2"], ["a3", "a4"]], top="g5")
    g.command(p[0], {"play": "g1"})
    run(g, 1)
    g.command(p[0], {"een": True})
    assert not g.windows and g.seats[p[0]]["called"]
    g.command(p[1], {"catch": True})
    assert len(hand(g, 0)) == 1


def test_window_closes_on_time_regardless_of_the_next_player():
    g = game(3, humans=3)
    p = g.order
    setup(g, [["g1", "g2"], ["a1", "a2"], ["a3", "a4"]], top="g5")
    g.command(p[0], {"play": "g1"})
    run(g, 2.9)
    assert g.windows
    run(g, 0.2)
    assert not g.windows  # p[1] hasn't moved, the window closed anyway
    g.command(p[1], {"catch": True})
    assert len(hand(g, 0)) == 1


def test_calling_before_playing_needs_no_window():
    g = game(3, humans=3)
    p = g.order
    setup(g, [["g1", "g2"], ["a1", "a2"], ["a3", "a4"]], top="g5")
    assert g.view(p[0])["me"]["een_ok"]
    g.command(p[0], {"een": True})
    g.command(p[0], {"play": "g1"})
    assert not g.windows and g.seats[p[0]]["called"]


def test_een_at_the_wrong_time_costs_nothing():
    g = game(3, humans=3)
    p = g.order
    setup(g, [["g1", "g2", "g3"], ["a1", "a2"], ["a3", "a4"]], top="g5")
    before = copy.deepcopy(g.seats)
    g.command(p[0], {"een": True})  # 3 cards
    g.command(p[1], {"een": True})  # 2 cards but not their turn
    assert g.seats == before and not any(e["k"] == "een" for e in g.fx)


def test_een_then_draw_keeps_the_call():
    g = game(2, humans=2)
    a, b = g.order
    setup(g, [["a1", "a2"], ["j1", "j2"]], top="g5", pile=["m7"])
    g.command(a, {"een": True})
    g.command(a, {"draw": True})
    assert len(hand(g, 0)) == 3 and g.seats[a]["called"] and g.view(b)["seats"][0]["een"]


def test_a_penalty_draw_clears_the_call():
    g = game(2, humans=2)
    a, b = g.order
    setup(g, [["gD2", "g1", "g2"], ["a1"]], top="g5", pile=["m1"] * 5)
    g.seats[b]["called"] = True
    g.command(a, {"play": "gD2"})
    g.command(b, {"draw": True})
    assert len(hand(g, 1)) == 3 and not g.seats[b]["called"]


# ------------------------------------------------------------------------------------------------ timers (S3)
def test_turn_timer_60s_solo_25s_with_two_humans():
    assert game(4, humans=1).turn_seconds() == 60.0
    assert game(4, humans=2).turn_seconds() == 25.0
    g = game(2, humans=2)
    assert g.view(g.order[0])["left"] == 25.0
    run(g, 1.04)
    assert g.view(g.order[0])["left"] == 24.0


def test_out_of_time_draws_one_card_and_passes_whatever_you_hold():
    """Owner's hard rule 2026-12-25: nothing is chosen for a person. A card that fits stays in the hand, also the drawn
    one, and the HUD line says plainly what happened."""
    g = game(2, humans=2)
    a, b = g.order
    setup(g, [["g1", "a3", "j4"], ["a1", "a2"]], top="g5", pile=["j1", "g9"])
    run(g, 24.9)
    assert g.cur == a
    run(g, 0.2)
    assert g.cur == b and g.discard == ["g5"] and hand(g, 0) == ["g1", "a3", "j4", "g9"]
    assert g.view(a)["me"]["msg"] == "Time's up: you drew a card"
    assert {"k": "msg", "to": a, "text": "Time's up: you drew a card"} in g.fx


def test_out_of_time_takes_the_pending_stack_and_passes():
    g = game(2, humans=2)
    a, b = g.order
    setup(g, [["gD2", "a3"], ["a1", "a2"]], top="aD2", stack=4)
    run(g, 25.1)
    assert g.cur == b and g.stack == 0 and g.discard == ["aD2"] and len(hand(g, 0)) == 6 and "gD2" in hand(g, 0)
    assert g.seats[a]["stack"] == 4 and g.view(a)["me"]["msg"] == "Time's up: you drew 4 cards"


def test_out_of_time_after_drawing_keeps_the_card_and_draws_no_second_one():
    g = game(2, humans=2)
    a, b = g.order
    setup(g, [["a3", "j4"], ["a1", "a2"]], top="g5", pile=["j1", "g9"])
    g.command(a, {"draw": True})
    assert g.drawn == "g9" and g.cur == a
    run(g, 25.1)
    assert g.cur == b and g.discard == ["g5"] and hand(g, 0) == ["a3", "j4", "g9"]
    assert g.view(a)["me"]["msg"] == "Time's up: you kept the card you drew"


def test_an_unpicked_wild_keeps_the_colour_that_was_in_play():
    g = game(2, humans=2)
    a, b = g.order
    setup(g, [["w", "j3", "j4"], ["g1", "a2"]], top="g5")
    g.command(a, {"play": "w"})
    assert g.view(a)["left"] == 10.0 and g.view(a)["me"]["pick"] and g.view(a)["me"]["msg"] == "Pick a colour"
    run(g, 10.1)
    assert not g.picking and g.cur == b and g.color == "g" and g.discard[-1] == "w_g"  # not jade, their most-held
    assert g.view(b)["me"]["can"] == ["g1"]
    assert g.view(a)["me"]["msg"] == "Time's up: the colour stays garnet"
    assert not [e for e in g.fx if e["k"] == "color"] and {"k": "kept", "who": a, "color": "g"} in g.fx


def test_no_een_call_is_made_when_time_runs_out_on_two_cards():
    g = game(2, humans=2)
    a, _ = g.order
    setup(g, [["g1", "g2"], ["a1", "a2"]], top="g5", pile=["j1"])
    run(g, 25.1)
    assert not g.seats[a]["called"] and not [e for e in g.fx if e["k"] in ("een", "play")]


def test_an_away_players_turn_passes_after_a_short_wait_and_is_theirs_again_at_once():
    g = game(3, humans=3)
    a, b, c = g.order
    setup(g, [["g1", "a3"], ["g2", "a4"], ["a1", "a2"]], top="g5", pile=["j3", "j2", "j1"])
    run(g, 10)
    g.set_connected(a, False)  # in their own turn: the wait starts now, not at the turn's start
    assert g.view(b)["left"] == een.AWAY_SECONDS == 5.0
    run(g, een.AWAY_SECONDS - 0.2)
    assert g.cur == a
    run(g, 0.4)
    assert g.cur == b and g.discard == ["g5"] and len(hand(g, 0)) == 3
    assert g.view(a)["me"]["msg"] == "You were away: you drew a card"
    g.command(b, {"draw": True})
    g.command(c, {"draw": True})
    assert g.cur == a
    run(g, 2)
    g.set_connected(a, True)  # back in time: the whole turn clock again, and the turn is theirs to play
    run(g, een.AWAY_SECONDS + 5)
    assert g.cur == a and g.view(a)["left"] == pytest.approx(13.0, abs=0.2)
    g.command(a, {"play": "g1"})
    assert g.discard == ["g5", "g1"] and g.cur == b


def test_the_brain_only_ever_runs_for_bots(monkeypatch):
    calls = []
    real = een.bot_decide

    def spy(view, rng, mode="turn"):
        calls.append(view["me"]["id"])
        return real(view, rng, mode)
    monkeypatch.setattr(een, "bot_decide", spy)
    g = game(4, humans=2)
    g.set_connected("h2", False)
    run(g, 200)
    assert calls and set(calls) == g.bots


def test_a_table_where_nobody_plays_ends_without_a_winner():
    """Two people who left their browsers open: nobody plays for them, so the match says so and ends (5 minutes)."""
    g = game(2, humans=2)
    a, _ = g.order
    run(g, een.NO_PLAY_SECONDS - 1)
    assert g.result is None
    run(g, 2)
    assert g.result == "Nobody won: no card was played for 5 minutes" and g.winner is None
    assert g.view(a)["over"] and g.view(a)["winner"] is None
    (table,) = g.summary()["teams"]  # one table, headed by why nobody won
    assert table["heading"] == g.result and not table["won"] and len(table["players"]) == 2
    json.dumps(g.view(a))


# ------------------------------------------------------------------------------------------------ input (S1, S2)
@pytest.mark.parametrize("msg", [{}, {"type": "input"}, {"play": 5}, {"play": "zz"}, {"color": []}, {"play": None},
                                 {"catch": 3}, {"catch": {}}, {"een": "yes"}, {"draw": 1}, {"color": "x" * 100000},
                                 {"play": "g" * 100000}, [], "x", None, {"play": ["g1"]}])
def test_command_never_raises_and_ignores_garbage(msg):
    g = game(2, humans=2)
    before = (copy.deepcopy(g.seats), list(g.discard), g.turn)
    g.command(g.order[0], msg)
    g.command("nobody", msg)
    assert (g.seats, g.discard, g.turn) == before
    assert not any("x" * 100 in json.dumps(e) for e in g.fx)


def test_out_of_turn_and_cards_not_held_are_ignored():
    g = game(2, humans=2)
    a, b = g.order
    setup(g, [["g1", "a3"], ["g2", "a2"]], top="g5")
    g.command(b, {"play": "g2"})
    g.command(a, {"play": "g9"})
    g.command(b, {"draw": True})
    g.command(a, {"color": "g"})  # not picking
    assert g.discard == ["g5"] and g.cur == a and len(hand(g, 1)) == 2


# ------------------------------------------------------------------------------------------------ hidden info (H1-H5)
def _strings(o, path=()):
    if isinstance(o, dict):
        for k, v in o.items():
            yield from _strings(v, path + (k,))
    elif isinstance(o, list):
        for v in o:
            yield from _strings(v, path)
    elif isinstance(o, str):
        yield path, o


def _keys(o):
    if isinstance(o, dict):
        for k, v in o.items():
            yield k
            yield from _keys(v)
    elif isinstance(o, list):
        for v in o:
            yield from _keys(v)


def _leaks(msg, private, me):
    """Strings in `msg` that are one of `private` outside the public card fields and the viewer's own cards."""
    msg = copy.deepcopy(msg)
    g = msg.get("g") or {}
    g.pop("top", None)
    g.pop("hist", None)
    for k in ("hand", "drawn", "can"):
        (g.get("me") or {}).pop(k, None)
    msg["fx"] = [e for e in msg.get("fx", []) if e.get("to") != me and e.get("k") != "play"]
    return [s for _, s in _strings(msg) if s in private]


def test_card_ids_are_face_codes_not_positions():
    g = game(4)
    for p in g.order:
        for c in g.view(p)["me"]["hand"]:
            assert c in set(een.deck())


@pytest.mark.asyncio
async def test_no_send_to_b_or_a_watcher_holds_a_hand_codes():
    """H5: a seeded 4-seat room (A, B, 2 bots) + a watcher, played to the end."""
    clock = Clock()
    r = make_room("een", {"bots": 2}, lineup(["a", "b", BOT, BOT]), clock=clock, seed=7)
    socks = {}
    for who, role in (("a", "player"), ("b", "player"), ("w", "watcher")):
        socks[who] = Sock()
        await r.connect(socks[who], seat(who, role))
    assert r.phase == "playing"
    g = r.game
    A, B = r.ords["a"], r.ords["b"]
    dealt = set(g.seats[A]["hand"])
    for who in ("b", "w"):  # the deal and the first full state
        for m in socks[who].sent:
            assert not _leaks(m, dealt, B if who == "b" else None)
    rng = random.Random(5)
    for _ in range(20000):
        if g.result:
            break
        for h in (A, B):  # the humans play promptly with the same simple strategy
            if g.cur == h:
                act = bot_decide(g.view(h), rng)
                g.command(h, act or {"draw": True})
        private = set(g.seats[A]["hand"])
        before = {k: len(s.sent) for k, s in socks.items()}
        r.tick(1 / g.TICK)
        clock.t += 1 / g.TICK
        await r.broadcast()
        for who in ("b", "w"):
            for m in socks[who].sent[before[who]:]:
                bad = set(_keys(m)) & {"deck", "draw_pile", "hands", "seed", "pile_cards", "rng"}
                assert not bad, bad
                assert not _leaks(m, private, B if who == "b" else None), (who, m)
    assert g.result
    assert any(e["k"] == "got" for m in socks["b"].states() for e in m.get("fx", []))  # B got its own cards
    assert not any(e["k"] == "got" for m in socks["w"].states() for e in m.get("fx", []))
    drew = [e for m in socks["b"].states() for e in m.get("fx", []) if e["k"] == "drew" and e["who"] == A]
    assert drew and all(set(e) == {"k", "who", "n", "why"} for e in drew)  # {who, n}, never the faces


def test_watcher_view_has_counts_only():
    g = game(4)
    v = g.view(None)
    assert "me" not in v and all(set(s) == {"id", "n", "c", "een", "bot"} for s in v["seats"])
    assert v["pile"] == len(g._pile) and isinstance(v["pile"], int)


# ------------------------------------------------------------------------------------------------ bots (B1-B3)
def test_bot_decision_ignores_other_hands_and_the_draw_pile():
    for seed in range(40):
        g = game(4, seed=seed)
        bot = g.cur
        v1 = copy.deepcopy(g.view(bot))
        d1 = bot_decide(copy.deepcopy(v1), random.Random(9))
        rnd = random.Random(seed)
        others = [c for p in g.order if p != bot for c in g.seats[p]["hand"]] + g._pile
        rnd.shuffle(others)
        for p in g.order:
            if p != bot:
                n = len(g.seats[p]["hand"])
                g.seats[p]["hand"], others = others[:n], others[n:]
        g._pile = others
        assert g.view(bot) == v1
        assert bot_decide(copy.deepcopy(v1), random.Random(9)) == d1


def test_bot_strategy_colour_before_symbol_saves_wilds_answers_stacks():
    def v(hand, top="g5", color="g", stack=0, called=False, **me):
        return {"turn": "b", "top": top, "color": color, "stack": stack, "win": [], "over": False,
                "me": {"id": "b", "hand": hand, "called": called, "drawn": None, "pick": False, **me}}
    r = random.Random(1)
    assert bot_decide(v(["a5", "w", "g9", "j1"]), r) == {"play": "g9"}
    assert bot_decide(v(["a5", "w", "j1"]), r) == {"play": "a5"}
    assert bot_decide(v(["w", "j1", "a1"]), r) == {"play": "w"}
    assert bot_decide(v(["j1", "a1"]), r) == {"draw": True}
    assert bot_decide(v(["g1", "aD2", "w"], stack=2), r) == {"play": "aD2"}
    assert bot_decide(v(["g1", "w"], stack=2), r) == {"draw": True}
    assert bot_decide(v(["j1", "j2", "a3", "w"], pick=True), r) == {"color": "j"}
    assert bot_decide(v(["g1", "g2"], called=True), r) == {"play": "g1"}
    calls = sum(bot_decide(v(["g1", "g2"]), random.Random(i)) == {"een": True} for i in range(2000))
    assert 0.87 < calls / 2000 < 0.93
    assert bot_decide({**v(["g1"]), "turn": "x", "win": [{"who": "x", "left": 2.0}]}, r, "catch") == {"catch": "x"}
    assert bot_decide({**v(["g1"]), "win": [{"who": "b", "left": 2.0}]}, r, "catch") is None


def test_bots_think_on_the_clock_and_drop_stale_catches():
    g = game(2, humans=1)
    h, bot = g.order
    setup(g, [["a1", "a2", "a3"], ["g1", "g2", "g3"]], top="g5", turn=1)
    run(g, 0.7)
    assert g.cur == bot  # think time >= 0.8 s
    run(g, 1.0)
    assert g.cur == h
    # a scheduled Catch for a window that already closed is dropped
    setup(g, [["g1", "g2"], ["a1", "a2", "a3"]], top="g5")
    g.reacts = [[g.t + 0.1, bot, h, g.t + 99]]  # its window (end t+99) isn't the open one
    g.command(h, {"play": "g1"})
    run(g, 0.3)
    assert len(hand(g, 0)) == 1


def test_bots_catch_only_after_reacting_so_a_late_call_still_saves_you():
    caught = 0
    for seed in range(200):
        g = game(4, humans=1, seed=seed)
        h = g.order[0]
        setup(g, [["g1", "g2"], ["a1", "a2", "a3"], ["a1", "a2", "a3"], ["a1", "a2", "a3"]], top="g5")
        g.command(h, {"play": "g1"})
        run(g, 1.4)
        assert len(hand(g, 0)) == 1  # nobody reacts faster than 1.5 s
        caught += len(hand(g, 0)) > 1 or any(r[2] == h for r in g.reacts)
    assert 0.35 < caught / 200 < 0.65


def test_a_seeded_bot_only_game_ends_with_one_winner():
    for seed in range(5):
        g = game(4, seed=seed)
        run(g, 900)
        assert g.result and sum(len(g.seats[p]["hand"]) == 0 for p in g.order) == 1
        s = g.summary()
        assert s["teams"][0]["won"] and len(s["teams"][0]["players"]) == 1
        assert all({"left", "stack", "catch"} <= set(r) for t in s["teams"] for r in t["players"])


# ------------------------------------------------------------------------------------------------ numbers (formulas)
def test_round_length_estimate_is_1_5_to_5_minutes():
    # target (game-designer step 8): 1.5-5 min with 4 seats, at least 1 min with 2-3 seats
    assert een.THINK == (1.2, 2.0)
    assert 1.5 <= een.round_minutes(4, 1) <= 5.0  # ~1.66
    assert 1.0 <= een.round_minutes(3, 1)  # ~1.34
    assert 1.0 <= een.round_minutes(2, 1)  # ~1.02
    assert een.round_minutes(4, 4) <= 5.0  # ~2.8


def test_call_rate_and_catch_odds():
    assert een.CALL_RATE == 0.9
    assert een.CATCH_WINDOW == 3.0 and een.REACT[1] < een.CATCH_WINDOW
    for n, p in ((1, 0.5), (2, 0.29), (3, 0.21)):
        assert abs(een.catch_chance(n) - p) < 0.01
        assert 0.40 <= een.p_caught(n) <= 0.60


# ------------------------------------------------------------------------------------------------ rematch (S4)
def test_a_fresh_game_shuffles_from_os_entropy():
    hands = set()
    for _ in range(5):
        g = Game({})
        g.add_player("h1", "H")
        g.begin()
        hands.add(tuple(g.seats["h1"]["hand"]))
    assert len(hands) > 1


# ------------------------------------------------------------------------------------------------ perf (R2)
def test_tick_rate_and_step_cost():
    assert Game.TICK <= 10 and Game.TICK / Game.SEND_EVERY <= 10
    total, steps, seed = 0.0, 0, 0
    g = game(4, seed=seed)
    while steps < 1000:
        if g.result:
            seed += 1
            g = game(4, seed=seed)
        t0 = time.perf_counter()
        g.step(1 / g.TICK)
        total += time.perf_counter() - t0
        steps += 1
    assert total / steps * 1000 < 0.3


def test_view_under_2kb_with_a_25_card_hand():
    g = game(4)
    p = g.order[0]
    g.seats[p]["hand"] = (een.deck()[:25])
    for q in g.order[1:]:
        g.seats[q]["hand"] = een.deck()[25:50]
    g.discard = ["g1", "w_j", "jD2", "aS", "mR", "g5"]
    assert len(json.dumps(g.view(p))) < 2048


def test_catalog_entry():
    spec = catalog.GAMES["een"]
    assert spec.name == "Een" and spec.players == (1, 4) and spec.roster_locked
    assert spec.lobby == {"teams": ["Players"], "seats": 4, "bots": "count", "bots_max": 3}
    bots = next(f for f in spec.schema if f["key"] == "bots")
    assert bots["default"] == 3 and bots["max"] == 3
