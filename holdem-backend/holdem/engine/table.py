"""The table of a single-table tournament: seats, button, blinds, hands, sitting out, eliminations."""
from dataclasses import dataclass

from .errors import IllegalAction
from .hand import Hand

SIT_OUT_AFTER = 2  # timeouts in a row


@dataclass
class Seat:
    seat: int
    identity_id: str
    name: str
    stack: int
    status: str = "active"  # active | sitting_out | out
    timeouts: int = 0
    place: int | None = None


class Table:
    def __init__(self, seats: list, *, sb: int, bb: int, ante: int = 0, button: int | None = None):
        self.seats = {s.seat: s for s in seats}
        self.sb, self.bb, self.ante = sb, bb, ante
        self.pending_blinds = None
        self.button = button
        self.hand: Hand | None = None
        self.hand_no = 0
        self.finished_order: list = []  # seats in the order they went out

    # ------------------------------------------------------------------ queries
    def in_game(self) -> list:
        return sorted(s for s, st in self.seats.items() if st.status != "out")

    def over(self) -> bool:
        return len(self.in_game()) <= 1 and self.hand_no > 0 and (self.hand is None or self.hand.phase == "done")

    def winner(self) -> Seat | None:
        alive = self.in_game()
        return self.seats[alive[0]] if len(alive) == 1 else None

    def stack(self, seat) -> int:
        if self.hand and self.hand.phase != "done" and seat in self.hand.stack:
            return self.hand.stack[seat]
        return self.seats[seat].stack

    def legal(self, seat):
        return self.hand.legal(seat) if self.hand else None

    # ------------------------------------------------------------------ hands
    def set_blinds(self, sb, bb, ante=0):
        """Takes effect at the next hand, never mid-hand."""
        self.pending_blinds = (sb, bb, ante)

    def _next(self, players, after):
        later = [p for p in players if p > after]
        return later[0] if later else players[0]

    def start_hand(self, deck: list) -> list:
        if self.hand and self.hand.phase != "done":
            raise IllegalAction("A hand is still running.")
        players = self.in_game()
        if len(players) < 2:
            raise IllegalAction("Not enough players.")
        if self.pending_blinds:
            self.sb, self.bb, self.ante = self.pending_blinds
            self.pending_blinds = None
        if self.button is None:
            self.button = players[0]
        elif self.hand_no > 0 or self.button not in players:
            self.button = self._next(players, self.button)
        i = players.index(self.button)
        order = players[i + 1:] + players[:i + 1]  # left of the button first, the button last
        if len(order) == 2:
            sb_seat, bb_seat = self.button, order[0]
        else:
            sb_seat, bb_seat = order[0], order[1]
        self.hand_no += 1
        self.hand = Hand(order=order, stacks={s: self.seats[s].stack for s in order}, sb_seat=sb_seat,
                         bb_seat=bb_seat, sb=self.sb, bb=self.bb, ante=self.ante, deck=deck, button=self.button)
        events = [{"e": "hand_start", "hand_no": self.hand_no, "button": self.button, "sb": self.sb, "bb": self.bb,
                   "ante": self.ante}] + self.hand.take_events()
        return events + self._maybe_end()

    def act(self, seat, kind, amount=None) -> list:
        if not self.hand:
            raise IllegalAction("No hand is running.")
        events = self.hand.act(seat, kind, amount)
        st = self.seats[seat]
        st.timeouts = 0
        return events + self._maybe_end()

    def timeout(self, seat) -> list:
        """Time ran out: check if free, else fold. Two in a row: sitting out."""
        lg = self.legal(seat)
        if lg is None:
            return []
        events = self.hand.act(seat, "check" if lg["check"] else "fold")
        st = self.seats[seat]
        st.timeouts += 1
        events.insert(0, {"e": "timeout", "seat": seat, "action": "check" if lg["check"] else "fold"})
        if st.timeouts >= SIT_OUT_AFTER and st.status == "active":
            st.status = "sitting_out"
            events.append({"e": "sit_out", "seat": seat})
        return events + self._maybe_end()

    def auto_act(self, seat) -> list:
        """A sitting-out player acts at once: check if free, else fold."""
        lg = self.legal(seat)
        if lg is None:
            return []
        return self.hand.act(seat, "check" if lg["check"] else "fold") + self._maybe_end()

    def step(self) -> list:
        if not self.hand or self.hand.phase not in ("deal", "showdown"):
            return []
        return self.hand.step() + self._maybe_end()

    def sit_out(self, seat) -> list:
        st = self.seats[seat]
        if st.status != "active":
            return []
        st.status = "sitting_out"
        return [{"e": "sit_out", "seat": seat}]

    def sit_in(self, seat) -> list:
        st = self.seats[seat]
        if st.status != "sitting_out":
            return []
        st.status, st.timeouts = "active", 0
        return [{"e": "sit_in", "seat": seat}]

    def show(self, seat) -> list:
        if not self.hand:
            raise IllegalAction("Nothing to show.")
        return self.hand.show_voluntarily(seat)

    def _maybe_end(self) -> list:
        h = self.hand
        if not h or h.phase != "done" or getattr(h, "settled", False):
            return []
        h.settled = True
        for s in h.order:
            self.seats[s].stack = h.stack[s]
        busted = [s for s in h.order if h.stack[s] == 0 and self.seats[s].status != "out"]
        events = []
        remaining = len(self.in_game()) - len(busted)
        # Two out in one hand: whoever started the hand with more chips places higher.
        for k, s in enumerate(sorted(busted, key=lambda s: (-h.start_stack[s], h.order.index(s)))):
            st = self.seats[s]
            st.status, st.place = "out", remaining + 1 + k
            self.finished_order.append(s)
        for s in sorted(busted, key=lambda s: -self.seats[s].place):
            events.append({"e": "out", "seat": s, "place": self.seats[s].place})
        w = self.winner()
        if w:
            w.place = 1
            events.append({"e": "game_over", "seat": w.seat})
        events.append({"e": "hand_end", "hand_no": self.hand_no})
        return events
