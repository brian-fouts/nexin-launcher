"""Castle Squabble feedback 2026-12-19 step 4 (docs/arcade/castle-squabble.md "Feedback 2026-12-19"): sell for half,
Banks excluded (owner 73499033), the CTO's sell checks (CQ6), and the game-designer's spending check for the
walking-pace trench (920d762a). Single interactions, plus one seeded 2 min bot run."""
import itertools
import random

from arcade.games import castle as C
from arcade.tests.castle_seats import seat_bots

from .test_castle_roster import game
from .test_castle_troll import fill


def spot(g, pid, i=0):
    """The i-th free slot centre of pid's area."""
    team = g.players[pid]["team"]
    return [p for p in g.lattice(team, True) if not g.occupied(team, *p)][i]


def built(g, pid, kind, i=0):
    assert g.build(pid, kind, *spot(g, pid, i))
    return max(b for b in g.buildings if g.buildings[b]["owner"] == pid)


def test_a_bank_cant_be_sold_and_the_reason_goes_to_the_seller_only():
    g = game()
    bid = built(g, "a", "bank")
    gold = g.players["a"]["gold"]
    g.fx = []
    g.command("a", {"act": "sell", "id": bid})
    assert bid in g.buildings and g.players["a"]["gold"] == gold
    assert g.fx == [{"k": "nosell", "to": "a", "why": "Banks can't be sold."}]  # the room sends `to` fx to "a" alone


def test_every_other_kind_sells_for_half_of_everything_paid_at_every_level():
    for kind in C.BUILDINGS:
        if kind == "bank":
            continue
        for lvl in range(1, C.MAX_LEVEL + 1):
            g = game()
            start = g.players["a"]["gold"]
            bid = built(g, "a", kind)
            for _ in range(lvl - 1):
                assert g.upgrade("a", bid)
            paid = start - g.players["a"]["gold"]
            assert g.buildings[bid]["paid"] == paid
            assert g.sell("a", bid)
            assert g.players["a"]["gold"] - (start - paid) == paid // 2
            assert g.players["a"]["gold"] <= start  # build + upgrades + sell never raises gold


def test_three_towers_sold_in_any_order_never_raise_gold():
    for order in itertools.permutations(range(3)):
        g = game()
        start = g.players["a"]["gold"]
        ids = [built(g, "a", "tower", 0) for _ in range(3)]
        for i in order:
            assert g.sell("a", ids[i])
        assert g.players["a"]["gold"] < start
        assert g.players["a"]["towers"] == 0


def test_two_sells_in_one_tick_refund_once():
    g = game()
    bid = built(g, "a", "barracks")
    gold = g.players["a"]["gold"]
    g.command("a", {"act": "sell", "id": bid})
    g.command("a", {"act": "sell", "id": bid})
    g.step(1 / C.TICK)
    assert g.players["a"]["gold"] == gold + C.BUILDINGS["barracks"]["cost"] // 2


def test_only_the_owner_sells():
    g = game()
    g.add_player("c", "C")  # a's teammate
    assert g.players["c"]["team"] == g.players["a"]["team"]
    bid = built(g, "a", "barracks")
    gold = {q: p["gold"] for q, p in g.players.items()}
    g.fx = []
    for who in ("c", "b"):
        g.command(who, {"act": "sell", "id": bid})
    assert bid in g.buildings and {q: p["gold"] for q, p in g.players.items()} == gold and g.fx == []


def test_your_sellable_rows_carry_the_sell_value_and_only_yours():
    g = game()
    bar, bank = built(g, "a", "barracks"), built(g, "a", "bank", 1)
    assert g.upgrade("a", bar)
    rows = {r[0]: r for r in g.view("a")["b"]}
    paid = g.buildings[bar]["paid"]
    assert rows[bar][7:] == [1, 2, paid // 2]  # mine, level, what Sell pays
    assert rows[bank][7:] == [1]  # a Bank: nothing to sell, level 1 not sent
    assert {r[0]: r for r in g.view("b")["b"]}[bar][7:] == [0, 2]  # someone else's: level only


# ---------------------------------------------------------------- the trench: gold that piles up is spent (920d762a)
def test_a_rich_full_bot_upgrades_on_every_decision_so_its_gold_falls():
    g = game()
    g.bots.add("a")
    fill(g, "a")
    g.players["a"]["gold"] = 1000
    seen = [1000]
    for _ in range(5):
        g.ai_t["a"] = 0
        g._bot("a", 1 / C.TICK)
        seen.append(g.players["a"]["gold"])
    assert all(b < a for a, b in zip(seen, seen[1:]))  # every decision spent gold
    assert sum(b.get("lvl", 1) - 1 for b in g.buildings.values()) == 5


def test_no_bot_sits_on_1500_gold_for_30_s_while_it_can_upgrade():
    g = seat_bots(C.Game({"starting_gold": 600}, random.Random(3)), 1, 1)
    since = {q: None for q in g.bots}
    for i in range(2 * 60 * C.TICK):  # 2 min at 20 Hz
        g.step(1 / C.TICK)
        t = i / C.TICK
        for q in g.bots:
            can = any(b["owner"] == q and b.get("lvl", 1) < C.MAX_LEVEL for b in g.buildings.values())
            if g.players[q]["gold"] > 1500 and can:
                since[q] = t if since[q] is None else since[q]
                assert t - since[q] < 30, (q, t, g.players[q]["gold"])
            else:
                since[q] = None
