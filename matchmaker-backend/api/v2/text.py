"""Player-written text (feedback, pitches, names): one cleaning rule for every endpoint that stores it.

Everything a player can't mean in plain text is removed: C0 controls but newline, DEL, C1 controls, and the bidi
embeddings, overrides and isolates (plus the LRM/RLM/ALM marks) that make text display in a different order than it
is stored (docs/tech/player-feedback.md F5, feedback 87db9873). Markup such as `<script>` is kept as typed: it is
stored as inert text and the launcher renders it as text, never as HTML (F8).
"""
import re

UNSAFE = re.compile("[\x00-\x09\x0b-\x1f\x7f-\x9f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]")
# Line and paragraph separators break a one-line field just like a newline.
_LINE_BREAKS = re.compile("[\u2028\u2029\u0085]")


def clean_text(value, *, multiline: bool) -> str:
    text = str(value).replace("\r\n", "\n").replace("\r", "\n")
    text = _LINE_BREAKS.sub("\n", text)
    if not multiline:
        text = text.replace("\n", " ")
    return UNSAFE.sub("", text).strip()
