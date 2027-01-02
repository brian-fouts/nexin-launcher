"""No bot shoots sooner after first sight than a good player online can (owner 2026-12-29: "the bots shouldn't have an
advantage over players"). Better bots are better through aim and decisions, not reaction."""
import pytest

from arcade.games import flintlock, nebula_data, siege_data, skimmer

HUMAN = 0.3  # s: ~0.2-0.25 to react plus the internet's delay


@pytest.mark.parametrize("game", [flintlock, skimmer, nebula_data, siege_data], ids=["capture-the-flag", "skimmer", "nebula", "siege"])
def test_no_bot_reacts_faster_than_a_person(game):
    react = {k: row["react"] for k, row in game.BOT_SKILL.items()}
    assert min(react.values()) >= HUMAN, react
    assert react["easy"] > react["normal"] >= react["hard"], react
