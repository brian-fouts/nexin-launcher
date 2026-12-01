"""Emotes (any time, any one at the table) and teases (aimed at the player to act, after a while). Both are sound
effects (owner); clients play local files, so the server accepts only ids from these menus."""
TEASES = {
    "clock": "ticking clock", "crickets": "crickets", "snore": "snore", "drumroll": "drum roll",
    "foghorn": "foghorn", "rooster": "rooster", "kazoo": "kazoo", "yawn": "yawn", "musicbox": "music box",
    "oogah": "oogah horn",
}
EMOTES = {
    "cheer": "cheer", "clap": "clap", "trombone": "sad trombone", "laugh": "laugh", "gasp": "gasp",
    "boing": "boing", "rimshot": "rimshot", "kiss": "kiss", "burp": "burp", "fart": "fart",
    "moneyrain": "money rain", "gg": "GG (ding ding)",
}
EMOTE_COOLDOWN = 2.0
TEASE_COOLDOWN = 3.0


class ReactionError(Exception):
    pass


class Reactions:
    def __init__(self):
        self._last: dict = {}  # (kind, identity) -> time

    def _cool(self, kind, who, now, seconds):
        last = self._last.get((kind, who))
        if last is not None and now - last < seconds:
            raise ReactionError("Wait a moment.")
        self._last[(kind, who)] = now

    def emote(self, who: str, emote_id, now: float) -> str:
        if emote_id not in EMOTES:
            raise ReactionError("Unknown emote.")
        self._cool("emote", who, now, EMOTE_COOLDOWN)
        return emote_id

    def tease(self, who: str, sound, now: float, *, to_act_identity: str | None, tease_at: float | None) -> str:
        if sound not in TEASES:
            raise ReactionError("Unknown sound.")
        if to_act_identity is None or tease_at is None:
            raise ReactionError("Nobody to tease right now.")
        if who == to_act_identity:
            raise ReactionError("You can't tease yourself. Act!")
        if now < tease_at:
            raise ReactionError("Give them a few seconds.")
        self._cool("tease", who, now, TEASE_COOLDOWN)
        return sound
