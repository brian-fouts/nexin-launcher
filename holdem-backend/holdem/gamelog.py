"""Engine events -> short public lines for the action log (owner, R7). Only public information: hole cards appear
only in "show" lines. Every client shows the same words because the text is built here."""
from .engine.cards import pretty

ORDINAL = {1: "1st", 2: "2nd", 3: "3rd"}


def place(n: int) -> str:
    return ORDINAL.get(n, f"{n}th")


def cards(cs) -> str:
    return " ".join(pretty(c) for c in cs)


class GameLog:
    KEEP = 500

    def __init__(self):
        self.lines: list = []
        self.n = 0
        self._timed_out: set = set()

    def add(self, kind: str, text: str, now: float, hand_no=None, seat=None) -> dict:
        self.n += 1
        line = {"n": self.n, "t": now, "hand_no": hand_no, "kind": kind, "seat": seat, "text": text}
        self.lines.append(line)
        if len(self.lines) > self.KEEP:
            del self.lines[: len(self.lines) - self.KEEP]
        return line

    def since(self, n: int) -> list:
        return [l for l in self.lines if l["n"] > n]

    def events(self, events: list, names: dict, now: float, hand_no=None) -> list:
        """Lines for engine events. names: seat -> name."""
        out = []
        for e in events:
            k = e["e"]
            nm = names.get(e.get("seat"), "?")
            add = lambda kind, text: out.append(self.add(kind, text, now, hand_no, e.get("seat")))  # noqa: E731
            if k == "hand_start":
                hand_no = e["hand_no"]
                ante = f" · Ante {e['ante']}" if e.get("ante") else ""
                add("street", f"— Hand #{e['hand_no']} · Blinds {e['sb']}/{e['bb']}{ante} · Button: "
                              f"{names.get(e['button'], '?')}")
            elif k == "post":
                add("post", f"{nm} posts {e['what']} {e['amount']}")
            elif k == "timeout":
                self._timed_out.add(e["seat"])
                add("timeout", f"{nm} timed out: {'checks' if e['action'] == 'check' else 'folds'}")
            elif k == "action":
                if e["seat"] in self._timed_out:
                    self._timed_out.discard(e["seat"])
                    continue
                a = e["action"]
                allin = " (all in)" if e.get("all_in") else ""
                if a == "fold":
                    add("fold", f"{nm} folds")
                elif a == "check":
                    add("check", f"{nm} checks")
                elif a == "call":
                    add("all_in" if allin else "call", f"{nm} calls {e['amount']}{allin}")
                elif a == "bet":
                    add("all_in" if allin else "bet", f"{nm} bets {e['to']}{allin}")
                else:
                    add("all_in" if allin else "raise", f"{nm} raises to {e['to']}{allin}")
            elif k == "street":
                label = e["street"].capitalize()
                shown = cards(e["board"]) if e["street"] == "flop" else f"{cards(e['board'][:-1])} [{cards(e['cards'])}]"
                add("street", f"— {label}: {shown} (pot {e['pot']})")
            elif k == "uncalled":
                add("win", f"Uncalled bet of {e['amount']} returned to {nm}")
            elif k == "show":
                hand = f" ({e['hand']})" if e.get("hand") else ""
                add("show", f"{nm} shows {cards(e['cards'])}{hand}")
            elif k == "win":
                pot = "the side pot" if e.get("pot") else "the pot"
                verb = "splits" if e.get("split") else "wins"
                hand = f" with {e['hand'][0].lower()}{e['hand'][1:]}" if e.get("hand") else ""
                add("win", f"{nm} {verb} {pot}: {e['amount']}{hand}")
            elif k == "sit_out":
                add("sit_out", f"{nm} is in check-fold mode")
            elif k == "sit_in":
                add("sit_out", f"{nm} is back")
            elif k == "out":
                add("out", f"{nm} is out in {place(e['place'])} place")
            elif k == "game_over":
                add("end", f"🏆 {nm} wins the game!")
        return out
