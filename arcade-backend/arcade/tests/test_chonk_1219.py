"""Chonk Sticks feedback 2026-12-19 (owner 9f9e2e5c; docs/arcade/chonk-sticks.md "Feedback 2026-12-19: smooth hook
chains, mine fixes, no bullseye"; CTO CK1-CK5): steps 15-18."""
import json
import random
from pathlib import Path

from arcade.games import chonk as ch

WORD = "bull" + "seye"  # (spelled apart so this file doesn't count itself)


def game(n=2, seed=1):
    g = ch.Game({}, random.Random(seed))
    for i in range(n):
        g.add_player(f"p{i}", f"P{i}")
    g.begin()
    return g


# ---------------------------------------------------------------- step 15: the centre-hit kill is gone (CK1)
def test_no_centre_hit_kill_left_in_the_server_view_events_or_shop_text():
    src = Path(ch.__file__).read_text().lower()
    assert WORD not in src
    g = game(4)
    for _ in range(30 * 20):  # 20 s of a bot-free 2 v 2 (idle humans): views, static, shop text
        g.step(1 / 30)
    blob = json.dumps([g.static(), g.view("p0"), g.view(None), g.fx]).lower()
    assert WORD not in blob
    assert all(WORD not in ch.stat_text(s, lv).lower() for s in ch.SHOP_STATS for lv in range(ch.SHOP_MAX_LEVEL + 1))
    assert ch.stat_text("armor", 4) == f"-{round(ch.ARMOR_GAIN * 4, 2):g} per hit"


def test_no_test_file_mentions_it_either():
    here = Path(__file__).parent
    assert [p.name for p in here.glob("test_chonk*.py") if p.name != Path(__file__).name
            and WORD in p.read_text().lower()] == []
