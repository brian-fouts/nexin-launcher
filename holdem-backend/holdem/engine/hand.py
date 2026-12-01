"""One hand of No-Limit Hold'em: blinds, four betting rounds, side pots, showdown.

Driven from outside: `act(seat, kind, amount)` while `phase == "betting"`, `step()` while `phase` is "deal" or
"showdown" (the caller paces those, so a run-out can be shown one street at a time). Events are plain dicts.
"""
from . import evaluator, pots
from .errors import IllegalAction

STREETS = ("preflop", "flop", "turn", "river")
ACTIONS = ("fold", "check", "call", "bet", "raise", "all_in")


class Hand:
    def __init__(self, *, order: list, stacks: dict, sb_seat: int, bb_seat: int, sb: int, bb: int, ante: int,
                 deck: list, button: int):
        self.order = list(order)  # seats in the hand, starting left of the button (the button is last)
        self.button = button
        self.stack = {s: stacks[s] for s in self.order}
        self.start_stack = dict(self.stack)
        self.bet = {s: 0 for s in self.order}  # this street
        self.total = {s: 0 for s in self.order}  # this hand
        self.folded: set = set()
        self.allin: set = set()
        self.shown: set = set()
        self.deck = list(deck)
        self.board: list = []
        self.hole: dict = {}
        self.bb = bb
        self.sb_seat, self.bb_seat = sb_seat, bb_seat
        self.street = "preflop"
        self.phase = "betting"  # betting | deal | showdown | done
        self.to_act = None
        self.current_bet = 0
        self.last_raise = bb
        self.last_full_bet = 0
        self.needs: set = set()
        self.can_raise: set = set()
        self.aggressor = None  # last bettor/raiser this street
        self.runout = False
        self.winners: list = []  # [{"seat", "amount", "hand"}]
        self.seq = 0  # bumps on every change of who acts (stale-click guard)
        self.events: list = []

        for _ in range(2):
            for s in self.order:
                self.hole.setdefault(s, []).append(self.deck.pop(0))
        for s in self.order:
            self._ev("hole", seat=s, cards=list(self.hole[s]))
        self._post(sb_seat, sb, "small blind")
        self._post(bb_seat, bb, "big blind")
        if ante:
            x = min(ante, self.stack[bb_seat])
            if x:
                self.stack[bb_seat] -= x
                self.total[bb_seat] += x
                if self.stack[bb_seat] == 0:
                    self.allin.add(bb_seat)
                self._ev("post", seat=bb_seat, what="ante", amount=x)
        self.current_bet = bb
        self.last_full_bet = bb
        actors = self.actors()
        top = max(self.bet.values())
        if len(actors) >= 2:
            self.needs, self.can_raise = set(actors), set(actors)
        else:
            self.needs = {a for a in actors if self.bet[a] < top}
            self.can_raise = set()
        first = self.order[2 % len(self.order)] if len(self.order) > 2 else self.order[1]
        self._next_to_act(first, inclusive=True)
        if not self.needs:  # nobody can act (blinds put players all in)
            self.to_act = None
            self._end_street()
            self._check_runout()
            self.phase = "deal"

    # ------------------------------------------------------------------ helpers
    def _ev(self, kind, **kw):
        self.events.append({"e": kind, **kw})

    def take_events(self) -> list:
        out, self.events = self.events, []
        return out

    def live(self) -> list:
        return [s for s in self.order if s not in self.folded]

    def actors(self) -> list:
        return [s for s in self.order if s not in self.folded and s not in self.allin]

    def pot_total(self) -> int:
        return sum(self.total.values())

    def pots(self) -> list:
        return pots.build(self.total, set(self.live()))

    def _post(self, seat, amount, what):
        x = min(amount, self.stack[seat])
        self.stack[seat] -= x
        self.bet[seat] += x
        self.total[seat] += x
        if self.stack[seat] == 0:
            self.allin.add(seat)
        self._ev("post", seat=seat, what=what, amount=x)

    def _put(self, seat, to):
        """Bring this street's bet up to `to`."""
        x = to - self.bet[seat]
        self.stack[seat] -= x
        self.bet[seat] = to
        self.total[seat] += x
        if self.stack[seat] == 0:
            self.allin.add(seat)
            self.needs.discard(seat)
            self.can_raise.discard(seat)

    def _next_to_act(self, after, inclusive=False):
        n = len(self.order)
        i = self.order.index(after)
        for k in range(0 if inclusive else 1, n + 1):
            s = self.order[(i + k) % n]
            if s in self.needs:
                self.to_act = s
                self.seq += 1
                return
        self.to_act = None

    # ------------------------------------------------------------------ betting
    def legal(self, seat) -> dict | None:
        if self.phase != "betting" or seat != self.to_act:
            return None
        to_call = max(0, self.current_bet - self.bet[seat])
        stack = self.stack[seat]
        others = any(a != seat for a in self.actors())
        max_to = self.bet[seat] + stack
        can = seat in self.can_raise and stack > to_call and others
        return {
            "fold": True,
            "check": to_call == 0,
            "call": min(to_call, stack),
            "bet": self.current_bet == 0,
            "min_raise_to": min(self.current_bet + self.last_raise, max_to) if can else None,
            "max_raise_to": max_to if can else None,
        }

    def act(self, seat, kind, amount=None) -> list:
        lg = self.legal(seat)
        if lg is None:
            raise IllegalAction("It's not your turn.")
        if kind not in ACTIONS:
            raise IllegalAction("Unknown action.")
        to_call = lg["call"]
        if kind == "all_in":
            if lg["max_raise_to"] and lg["max_raise_to"] > self.current_bet:
                kind, amount = ("bet" if lg["bet"] else "raise"), lg["max_raise_to"]
            elif to_call > 0:
                kind = "call"
            else:
                kind = "check"
        if kind == "fold":
            self.folded.add(seat)
            self.needs.discard(seat)
            self.can_raise.discard(seat)
            self._ev("action", seat=seat, action="fold")
        elif kind == "check":
            if not lg["check"]:
                raise IllegalAction("You can't check: there's a bet to call.")
            self.needs.discard(seat)
            self.can_raise.discard(seat)
            self._ev("action", seat=seat, action="check")
        elif kind == "call":
            if to_call <= 0:
                raise IllegalAction("There's nothing to call.")
            self.needs.discard(seat)
            self.can_raise.discard(seat)
            self._put(seat, self.bet[seat] + to_call)
            self._ev("action", seat=seat, action="call", amount=to_call, all_in=seat in self.allin)
        else:  # bet / raise to `amount`
            if lg["min_raise_to"] is None:
                raise IllegalAction("You can't raise now.")
            try:
                to = int(amount)
            except (TypeError, ValueError):
                raise IllegalAction("Say how much.") from None
            if to > lg["max_raise_to"]:
                raise IllegalAction("You don't have that many chips.")
            if to < lg["min_raise_to"]:
                raise IllegalAction(f"The minimum is {lg['min_raise_to']}.")
            inc = to - self.current_bet
            self.needs = set(self.actors()) - {seat}
            if inc >= self.last_raise or to - self.last_full_bet >= self.last_raise:
                self.last_raise = max(inc, to - self.last_full_bet)
                self.last_full_bet = to
                self.can_raise = set(self.actors()) - {seat}
            else:
                self.can_raise.discard(seat)
            was_bet = self.current_bet == 0
            self.current_bet = to
            self.aggressor = seat
            self._put(seat, to)
            self.needs.discard(seat)
            self._ev("action", seat=seat, action="bet" if was_bet else "raise", to=to, all_in=seat in self.allin)
        self._after_action(seat)
        return self.take_events()

    def _after_action(self, seat):
        if len(self.live()) == 1:
            self._end_street()
            self._award_uncontested()
            return
        if self.needs:
            self._next_to_act(seat)
            return
        self.to_act = None
        self.seq += 1
        self._end_street()
        self._check_runout()
        self.phase = "showdown" if self.street == "river" else "deal"

    def _end_street(self):
        bets = sorted(self.bet.items(), key=lambda kv: kv[1], reverse=True)
        if len(bets) >= 2 and bets[0][1] > bets[1][1]:
            s, extra = bets[0][0], bets[0][1] - bets[1][1]
            self.stack[s] += extra
            self.total[s] -= extra
            self.allin.discard(s)
            self._ev("uncalled", seat=s, amount=extra)
        self.bet = {s: 0 for s in self.order}

    def _check_runout(self):
        live = self.live()
        if len(live) >= 2 and len(self.actors()) <= 1 and not self.runout:
            self.runout = True
            for s in live:
                self._show(s)

    def _show(self, seat):
        if seat in self.shown:
            return
        self.shown.add(seat)
        name = evaluator.name(evaluator.best(self.hole[seat] + self.board)) if len(self.board) >= 3 else None
        self._ev("show", seat=seat, cards=list(self.hole[seat]), hand=name)

    def show_voluntarily(self, seat) -> list:
        """A player who won uncontested (or anyone, once the hand is over) shows their cards."""
        if self.phase != "done" or seat not in self.hole or seat in self.folded or seat in self.shown:
            raise IllegalAction("Nothing to show.")
        self._show(seat)
        return self.take_events()

    # ------------------------------------------------------------------ dealing + showdown
    def step(self) -> list:
        if self.phase == "deal":
            nxt = STREETS[STREETS.index(self.street) + 1]
            self.deck.pop(0)  # burn
            n = 3 if nxt == "flop" else 1
            cards = [self.deck.pop(0) for _ in range(n)]
            self.board += cards
            self.street = nxt
            self.current_bet, self.last_raise, self.last_full_bet, self.aggressor = 0, self.bb, 0, None
            self._ev("street", street=nxt, cards=cards, board=list(self.board), pot=self.pot_total())
            actors = self.actors()
            if len(actors) >= 2:
                self.needs, self.can_raise = set(actors), set(actors)
                self.phase = "betting"
                self._next_to_act(self.order[0], inclusive=True)
            else:
                self.phase = "showdown" if nxt == "river" else "deal"
        elif self.phase == "showdown":
            self._showdown()
        return self.take_events()

    def _showdown(self):
        live = self.live()
        start = self.aggressor if self.aggressor in live else live[0]
        i = live.index(start)
        for s in live[i:] + live[:i]:
            self._show(s)
        values = {s: evaluator.best(self.hole[s] + self.board) for s in live}
        won: dict = {}
        for k, pot in enumerate(self.pots()):
            top = max(values[s] for s in pot["eligible"])
            ws = [s for s in self.order if s in pot["eligible"] and values[s] == top]
            for s, amt in pots.split(pot["amount"], ws).items():
                self.stack[s] += amt
                won[s] = won.get(s, 0) + amt
                self._ev("win", seat=s, amount=amt, pot=k, hand=evaluator.name(values[s]), split=len(ws) > 1)
        self.winners = [{"seat": s, "amount": a, "hand": evaluator.name(values[s])} for s, a in won.items()]
        self.phase = "done"
        self.to_act = None

    def _award_uncontested(self):
        (s,) = self.live()
        amt = self.pot_total()
        self.stack[s] += amt
        self._ev("win", seat=s, amount=amt, pot=0, hand=None, split=False)
        self.winners = [{"seat": s, "amount": amt, "hand": None}]
        self.phase = "done"
        self.to_act = None
        self.seq += 1
