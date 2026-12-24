"""Smoke test for the headshot calibration tool (arcade/tools/chonk_headshot_rate.py): a few seconds of 5v5 bots."""
from arcade.games import chonk as ch
from arcade.tools.chonk_headshot_rate import measure


def test_measure_counts_and_restores_the_game():
    orig, orig_bot = ch.Game._second_hook, ch.Game._bot_second_hook
    r = measure(minutes=0.25, seed=2)
    assert ch.Game._second_hook is orig and ch.Game._bot_second_hook is orig_bot
    assert r["aimed_ally"] == r["aimed_nothing"] == 0  # c895240d: bots never aim a second hook at an ally
    assert r["nothing"] == 0  # case 4: allied hooks fly through a teammate's rescue, so nothing never happens
    assert r["games"] >= 1 and r["kills"] >= r["headshots"] >= 0 and r["ally_second"] == r["denies"] + r["nothing"]
    for k in ("headshot_share", "deny_share", "nothing_share", "aimed_nothing_share"):
        assert 0.0 <= r[k] <= 1.0
