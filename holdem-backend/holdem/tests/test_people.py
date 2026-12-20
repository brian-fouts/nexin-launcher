"""Player colours (pink rule, R12), chat (R6, R8, R9) and reactions (R10, R11)."""
import pytest

from holdem import colors
from holdem.chat import Chat, ChatError
from holdem.reactions import EMOTES, TEASES, ReactionError, Reactions

PINK = ["aadam", "Aadam", "madam", "Madam", "FDBelly", "fdbelly", "fat dad belly", "Fat-Dad Belly!!", "belly",
        "Belly", "fat dad", "FatDad", "FatDad99", "TheBelly", "aadam_x", "FD_Bellie", "fatdabelly", "fatdbelly",
        "Fatdaddy", "fat daddy belly", "FDBELY"]
NOT_PINK = ["Brian", "Sam", "Bella", "Ada", "Belinda", "Father", "Kimberly", "Shelby", "Dad", "Fat", "Bell",
            "Matthew", "Fred", "Debbie", "Freddy", "Bradley", "Fabled", ""]


@pytest.mark.parametrize("name", PINK)
def test_his_names_are_pink(name):
    assert colors.is_pink(name)


@pytest.mark.parametrize("name", NOT_PINK)
def test_other_names_are_not(name):
    assert not colors.is_pink(name)


def test_pink_is_never_in_the_palette_and_only_one_player_gets_it():
    assert colors.PINK not in colors.PALETTE and len(colors.PALETTE) == 9
    out = colors.assign([("a", "Brian"), ("b", "FD_Bellie"), ("c", "FDBelly"), ("d", "Sam")])
    assert out["c"] == colors.PINK  # exact key beats a near miss
    assert list(out.values()).count(colors.PINK) == 1
    nine = colors.assign([(str(i), f"Player{i}") for i in range(9)])
    assert colors.PINK not in nine.values() and len(set(nine.values())) == 9
    with_him = colors.assign([(str(i), f"Player{i}") for i in range(9)] + [("x", "belly")])
    assert with_him["x"] == colors.PINK and len(set(with_him.values())) == 10


def test_colours_are_stable_for_the_same_seating():
    seating = [("a", "Brian"), ("b", "Sam"), ("c", "Jo")]
    assert colors.assign(seating) == colors.assign(seating)


def test_chat_passes_text_through_unchanged_with_only_technical_limits():
    c = Chat()
    rude = "what the f*** is this shit hand, you absolute donkey"
    assert c.say("c1", "Sam", "player", "#fff", rude, 0)["text"] == rude
    with pytest.raises(ChatError):
        c.say("c1", "Sam", "player", "#fff", "x" * 501, 1)
    assert c.say("c1", "Sam", "player", "#fff", "x" * 500, 1)
    for i in range(3):
        c.say("c1", "Sam", "player", "#fff", f"m{i}", 2)
    with pytest.raises(ChatError):
        c.say("c1", "Sam", "player", "#fff", "one too many", 3)
    assert c.say("c2", "Jo", "watcher", "#999", "others are fine", 3)
    assert c.say("c1", "Sam", "player", "#fff", "later is fine", 10)
    for i in range(300):
        c.say(f"x{i}", "X", "watcher", "#999", "hi", 20)
    assert len(c.recent()) == 200


def test_emotes_any_time_with_a_cooldown():
    r = Reactions()
    assert set(EMOTES) >= {"cheer", "clap", "trombone"} and len(EMOTES) >= 11  # gasp removed (owner 2026-12-20)
    assert "gasp" not in EMOTES  # owner e762df8a: "i never want to hear it again"
    assert r.emote("a", "clap", 0) == "clap"
    with pytest.raises(ReactionError):
        r.emote("a", "cheer", 1)
    assert r.emote("b", "cheer", 1)
    assert r.emote("a", "cheer", 2.1)
    with pytest.raises(ReactionError):
        r.emote("a", "<script>", 10)


def test_tease_rules():
    r = Reactions()
    assert len(TEASES) >= 10
    kw = {"to_act_identity": "slow", "tease_at": 5.0}
    with pytest.raises(ReactionError):
        r.tease("a", "crickets", 4.9, **kw)  # too early
    with pytest.raises(ReactionError):
        r.tease("slow", "crickets", 6, **kw)  # not yourself
    with pytest.raises(ReactionError):
        r.tease("a", "airhorn.mp3", 6, **kw)  # only menu sounds
    assert r.tease("a", "crickets", 6, **kw) == "crickets"
    with pytest.raises(ReactionError):
        r.tease("a", "snore", 7, **kw)  # 3 s per person
    assert r.tease("a", "snore", 9.1, **kw)
    with pytest.raises(ReactionError):
        r.tease("a", "snore", 20, to_act_identity=None, tease_at=None)
