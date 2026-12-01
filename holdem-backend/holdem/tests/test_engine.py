import random
from itertools import combinations

import pytest

from holdem.engine import blinds, evaluator, pots
from holdem.engine.cards import DECK, pretty
from holdem.engine.errors import IllegalAction

from .helpers import deck_for, run_out, shuffled, table


# ------------------------------------------------------------------ evaluator
def v(cards):
    return evaluator.best(cards.split())


def test_categories_rank_in_order():
    hands = ["2c 3d 5h 7s 9c Jd Kh", "Ac Ad 5h 7s 9c Jd Kh", "Ac Ad 5h 5s 9c Jd Kh", "Ac Ad As 5s 9c Jd Kh",
             "Ac 2d 3h 4s 5c Jd Kh", "2h 7h 9h Jh Kh Ac Ad", "Ac Ad As 5s 5c Jd Kh", "Ac Ad As Ah 5c Jd Kh",
             "9h Th Jh Qh Kh 2c 3d"]
    vals = [v(h) for h in hands]
    assert vals == sorted(vals)
    assert [evaluator.name(x) for x in vals] == [
        "High card, king", "Pair of aces", "Two pair, aces and fives", "Three of a kind, aces", "Straight, five high",
        "Flush, king high", "Full house, aces full of fives", "Four of a kind, aces", "Straight flush, king high"]
    assert evaluator.name(v("Th Jh Qh Kh Ah 2c 3d")) == "Royal flush"


def test_kickers_wheel_and_board_plays():
    assert v("Ac Kd 7h 7s 2c 3d 9h") > v("Ac Qd 7h 7s 2c 3d 9h")  # kicker
    assert v("6c 2d 3h 4s 5c Kd Kh") > v("Ac 2d 3h 4s 5c Kd Kh")  # six-high straight beats the wheel
    assert v("2c 3d Ah Kh Qh Jh Th") == v("4c 5d Ah Kh Qh Jh Th")  # board plays: split
    assert v("Ac Ad Kh Ks Qc Qd 2h") == v("Ac Ad Kh Ks Jc Jd Qh")  # two pair uses the best kicker


@pytest.mark.slow
def test_exhaustive_five_card_counts():
    counts = [0] * 9
    for c in combinations(DECK, 5):
        counts[evaluator.eval5(c)[0]] += 1
    assert counts == [1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40]


# ------------------------------------------------------------------ pots
def test_side_pots_with_three_all_ins_and_a_fold():
    p = pots.build({0: 100, 1: 300, 2: 500, 3: 500, 4: 50}, live={0, 1, 2, 3})
    assert p == [{"amount": 450, "eligible": [0, 1, 2, 3]}, {"amount": 600, "eligible": [1, 2, 3]},
                 {"amount": 400, "eligible": [2, 3]}]
    assert sum(x["amount"] for x in p) == 1450


def test_folded_chips_above_every_live_player_stay_in_the_pot():
    p = pots.build({0: 100, 1: 400}, live={0})
    assert p == [{"amount": 500, "eligible": [0]}]


def test_odd_chips_go_to_the_first_winners():
    assert pots.split(101, [3, 1]) == {3: 51, 1: 50}
    assert pots.split(100, [3, 1, 2]) == {3: 34, 1: 33, 2: 33}


# ------------------------------------------------------------------ betting
def test_blinds_order_and_bb_option():
    t = table([1000, 1000, 1000], button=0)
    ev = t.start_hand(shuffled(1))
    h = t.hand
    assert h.order == [1, 2, 0] and h.sb_seat == 1 and h.bb_seat == 2
    assert [e["amount"] for e in ev if e["e"] == "post"] == [10, 20]
    assert h.to_act == 0
    t.act(0, "call")
    t.act(1, "call")
    assert h.to_act == 2 and h.legal(2)["check"] and h.legal(2)["min_raise_to"] == 40  # BB option
    t.act(2, "check")
    assert h.phase == "deal"


def test_heads_up_button_posts_small_blind_and_acts_first_preflop_last_after():
    t = table([1000, 1000], button=0)
    t.start_hand(shuffled(2))
    h = t.hand
    assert h.sb_seat == 0 and h.bb_seat == 1 and h.to_act == 0
    t.act(0, "call")
    t.act(1, "check")
    t.step()
    assert h.street == "flop" and h.to_act == 1


def test_min_bet_and_min_raise():
    t = table([1000, 1000, 1000])
    t.start_hand(shuffled(3))
    h = t.hand
    with pytest.raises(IllegalAction):
        t.act(0, "raise", 30)  # min raise to 40
    t.act(0, "raise", 60)  # raise of 40
    assert h.legal(1)["min_raise_to"] == 100
    with pytest.raises(IllegalAction):
        t.act(1, "raise", 99)
    t.act(1, "raise", 100)
    assert h.legal(2)["min_raise_to"] == 140
    t.act(2, "fold")
    t.act(0, "call")
    t.step()
    lg = h.legal(h.to_act)
    assert lg["bet"] and lg["check"] and lg["min_raise_to"] == 20  # min bet = big blind


def test_short_all_in_does_not_reopen_for_players_who_acted():
    t = table([1000, 1000, 130], button=2)  # order 0,1,2: sb 0, bb 1, seat 2 first
    t.start_hand(shuffled(4))
    h = t.hand
    assert h.to_act == 2
    t.act(2, "call")  # 20
    t.act(0, "raise", 100)  # raise of 80
    t.act(1, "call")
    t.act(2, "all_in")  # to 130: +30, short of a full raise (80)
    assert h.legal(0)["min_raise_to"] is None and h.legal(0)["call"] == 30  # acted already: call or fold only
    t.act(0, "call")
    assert h.legal(1)["min_raise_to"] is None
    t.act(1, "call")
    assert h.phase == "deal"




def test_cumulative_short_all_ins_reopen():
    t = table([1000, 1000, 1000, 150, 190], button=4)  # order 0 sb, 1 bb, 2, 3, 4
    t.start_hand(shuffled(6))
    h = t.hand
    t.act(2, "raise", 100)  # full raise of 80
    t.act(3, "all_in")  # 150: +50, short
    assert h.legal(4)["min_raise_to"] == 190  # min raise 230 is more than they have: all in only
    t.act(4, "all_in")  # 190: +40; 190 - 100 = 90 >= 80: together a full raise
    t.act(0, "fold")
    t.act(1, "call")
    assert h.to_act == 2 and h.legal(2)["min_raise_to"] == 280  # reopened; the raise counted is 100 -> 190


def test_uncalled_bet_is_returned():
    t = table([1000, 1000])
    t.start_hand(shuffled(7))
    t.act(0, "raise", 300)
    ev = t.act(1, "fold")
    assert {"e": "uncalled", "seat": 0, "amount": 280} in ev
    assert t.seats[0].stack == 1020 and t.seats[1].stack == 980


def test_everyone_all_in_runs_the_board_out_and_shows_hands():
    t = table([500, 500, 500], button=0)
    order = [1, 2, 0]
    deck = deck_for(order, {0: ["As", "Ah"], 1: ["Ks", "Kh"], 2: ["2c", "7d"]}, ["Ac", "Kd", "3h", "9s", "Jc"])
    t.start_hand(deck)
    for s in (0, 1, 2):
        t.act(t.hand.to_act, "all_in")
    shows = [e for e in t.hand.events]  # already taken
    assert t.hand.runout and t.hand.shown == {0, 1, 2} and not shows
    run_out(t)
    assert t.seats[0].stack == 1500 and t.seats[1].stack == 0 and t.seats[2].stack == 0
    assert t.seats[1].place == 2 and t.seats[2].place == 3  # ties on starting stack: order from the button's left
    assert t.over() and t.winner().seat == 0


def test_side_pot_goes_to_the_best_hand_that_is_eligible():
    t = table([100, 1000, 1000], button=2)  # order 0 sb, 1 bb, 2
    deck = deck_for([0, 1, 2], {0: ["As", "Ah"], 1: ["Ks", "Kh"], 2: ["Qs", "Qh"]}, ["2c", "5d", "8h", "9s", "Jc"])
    t.start_hand(deck)
    t.act(2, "raise", 400)
    t.act(0, "all_in")
    t.act(1, "call")
    run_out(t) if t.hand.phase != "betting" else None
    while t.hand.phase == "betting":
        t.act(t.hand.to_act, "check")
        run_out(t)
    assert t.seats[0].stack == 300  # main pot: 100 x 3
    assert t.seats[1].stack == 1000 - 400 + 600  # side pot 300 + 300
    assert t.seats[2].stack == 600


def test_split_pot_odd_chip_to_first_left_of_button():
    t = table([1000, 1000, 1000], button=0, sb=5, bb=10)
    order = [1, 2, 0]  # sb 1, bb 2, button 0
    deck = deck_for(order, {0: ["2c", "3d"], 1: ["4c", "4d"], 2: ["2h", "3s"]}, ["Ac", "Kc", "Qd", "Jh", "9s"])
    t.start_hand(deck)
    t.act(0, "call")
    t.act(1, "fold")  # 5 dead: pot 25
    t.act(2, "check")
    while t.hand.phase != "done":
        t.act(t.hand.to_act, "check") if t.hand.phase == "betting" else t.step()
    assert t.seats[2].stack == 1003 and t.seats[0].stack == 1002  # the odd chip: first winner left of the button


def test_illegal_actions():
    t = table([1000, 1000])
    t.start_hand(shuffled(8))
    with pytest.raises(IllegalAction):
        t.act(1, "call")  # not your turn
    with pytest.raises(IllegalAction):
        t.act(0, "check")  # facing the big blind
    with pytest.raises(IllegalAction):
        t.act(0, "raise", 5000)
    with pytest.raises(IllegalAction):
        t.act(0, "dance")


# ------------------------------------------------------------------ table
def test_button_moves_and_skips_busted_seats():
    t = table([1000, 1000, 1000, 1000], button=0)
    t.start_hand(shuffled(9))
    while t.hand.phase != "done":
        t.act(t.hand.to_act, "fold") if t.hand.phase == "betting" else t.step()
    assert t.button == 0
    t.seats[1].status = "out"
    t.start_hand(shuffled(10))
    assert t.button == 2


def test_three_to_two_switches_to_heads_up_rules():
    t = table([1000, 1000, 0 + 20], button=0)
    order = [1, 2, 0]
    deck = deck_for(order, {2: ["2c", "7d"], 1: ["As", "Ah"]}, ["Kc", "Qd", "9h", "4s", "3c"])
    t.start_hand(deck)
    t.act(0, "fold")
    t.act(1, "call")
    run_out(t)
    assert t.seats[2].status == "out" and t.seats[2].place == 3
    t.start_hand(shuffled(11))
    assert len(t.hand.order) == 2 and t.hand.sb_seat == t.button


def test_two_timeouts_in_a_row_sit_a_player_out_and_acting_resets():
    t = table([1000, 1000, 1000], button=0)  # order 1, 2, 0: seat 0 acts first
    t.start_hand(shuffled(12))
    ev = t.timeout(0)
    assert ev[0] == {"e": "timeout", "seat": 0, "action": "fold"} and t.seats[0].timeouts == 1
    while t.hand.phase != "done":
        t.act(t.hand.to_act, "fold") if t.hand.phase == "betting" else t.step()
    t.start_hand(shuffled(13))  # button 1: order 2 (sb), 0 (bb), 1
    t.act(1, "fold")
    t.act(2, "call")
    ev = t.timeout(0)  # big blind: checking is free
    assert ev[0]["action"] == "check"
    assert t.seats[0].status == "sitting_out" and {"e": "sit_out", "seat": 0} in ev
    t.sit_in(0)
    assert t.seats[0].status == "active" and t.seats[0].timeouts == 0
    t.seats[2].timeouts = 1
    t.act(t.hand.to_act, "check") if t.hand.phase == "betting" else None
    while t.hand.phase != "done":
        if t.hand.phase == "betting":
            t.act(t.hand.to_act, "check")
        else:
            t.step()
    assert t.seats[2].timeouts == 0  # acting resets the count


def test_antes_are_dead_money_from_the_big_blind():
    t = table([1000, 1000, 1000], ante=20, button=0)
    ev = t.start_hand(shuffled(14))
    assert [e["what"] for e in ev if e["e"] == "post"] == ["small blind", "big blind", "ante"]
    assert t.hand.pot_total() == 50 and t.hand.current_bet == 20


def test_blinds_change_only_at_the_next_hand():
    t = table([1000, 1000])
    t.start_hand(shuffled(15))
    t.set_blinds(15, 30, 0)
    assert t.hand.bb == 20
    while t.hand.phase != "done":
        t.act(t.hand.to_act, "fold") if t.hand.phase == "betting" else t.step()
    t.start_hand(shuffled(16))
    assert t.hand.bb == 30 and t.bb == 30


# ------------------------------------------------------------------ blinds
def test_nice_series_and_schedule():
    assert blinds.starting_big_blind(1500) == 20
    sched = blinds.schedule(20)
    assert [(l["sb"], l["bb"]) for l in sched[:6]] == [(10, 20), (15, 30), (25, 50), (40, 80), (60, 120), (100, 200)]
    assert all(b["bb"] > a["bb"] for a, b in zip(sched, sched[1:]))
    assert all(l["ante"] == 0 for l in sched)
    with_antes = blinds.schedule(20, antes=True)
    assert [l["ante"] for l in with_antes[:5]] == [0, 0, 0, 80, 120]
    for chips in (100, 1000, 1500, 5000, 10000, 1000000):
        assert blinds.starting_big_blind(chips) >= 2
    assert blinds.starting_big_blind(1500, "5%") == 80


def test_level_for_time():
    assert blinds.level_for(0, 10) == 1
    assert blinds.level_for(599, 10) == 1
    assert blinds.level_for(600, 10) == 2
    assert blinds.level_for(10 ** 6, 0) == 1  # 0 = never rises


# ------------------------------------------------------------------ property
@pytest.mark.parametrize("seed", range(40))
def test_random_games_conserve_chips_and_end_with_one_winner(seed):
    rng = random.Random(seed)
    n = rng.randint(2, 9)
    t = table([rng.choice([200, 500, 1500]) for _ in range(n)], button=0)
    total = sum(s.stack for s in t.seats.values())
    hands = 0
    while not t.over():
        t.start_hand(shuffled(rng.random()))
        hands += 1
        if hands % 20 == 0:
            t.set_blinds(t.sb * 2, t.bb * 2, 0)
        while t.hand.phase != "done":
            h = t.hand
            assert sum(h.stack.values()) + h.pot_total() + sum(
                t.seats[s].stack for s in t.seats if s not in h.order) == total
            if h.phase != "betting":
                t.step()
                continue
            s = h.to_act
            lg = h.legal(s)
            choice = rng.random()
            if lg["min_raise_to"] and choice < 0.25:
                t.act(s, "raise", rng.randint(lg["min_raise_to"], lg["max_raise_to"]))
            elif lg["min_raise_to"] and choice < 0.3:
                t.act(s, "all_in")
            elif choice < 0.4 and not lg["check"]:
                t.act(s, "fold")
            elif rng.random() < 0.05:
                t.timeout(s)
            else:
                t.act(s, "check" if lg["check"] else "call")
        assert sum(s.stack for s in t.seats.values()) == total
        assert hands < 5000
    assert t.winner().stack == total
    assert sorted(s.place for s in t.seats.values()) == list(range(1, n + 1))


def test_pretty_cards():
    assert pretty("Ah") == "A♥" and pretty("Tc") == "10♣"
