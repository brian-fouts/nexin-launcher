"""Een: a colour-and-number shedding card game (docs/een-design.md "Plan v1", tech docs/tech/een.md).

Owner rules: 2-4 seats with bots in empty ones, stacking Draw Twos, the "Een!" call, one round (first empty hand wins).
Defaults from the plan: draw one (a drawn card that fits may be played at once), no jump-in, no Wild Draw Four.

Card ids are face codes (tech H4, atlas keys in docs/art/een.md): a colour letter (g garnet, a amber, j jade,
m amethyst) then 0-9, S (skip), R (reverse) or D2 (draw two), e.g. g7, aS, jR, mD2; a Wild is `w`, and the discard
shows a played Wild as `w_<colour>` once its colour is picked. Never deck positions.

Hidden information (H1-H3): a view holds only its own player's hand; the draw pile, the RNG and the seed are in no
view, static or fx. A drawn card's face goes only in an fx with "to": that player; everyone else gets {who, n}.

Bots (B1-B3): one pure `bot_decide(view, rng)` fed only `view(bot_id)`, for bots only. Think and reaction times are
`self.t` timestamps checked in `step()`; a stale decision is dropped.

People (owner's hard rule 2026-12-25: a bot never decides for a person): when the turn clock runs out, or AWAY_SECONDS
into the turn of someone who is disconnected, the table's clock rule passes the turn (`_time_up`): they draw what they
must (1, or the pending stack) and nothing is played, picked, called or caught for them.
"""
import math

from .base import BaseGame

COLORS = ("g", "a", "j", "m")  # fixed order everywhere: HUD tiles 1-4, Wild quadrants (art brief)
COLOR_NAMES = {"g": "garnet", "a": "amber", "j": "jade", "m": "amethyst"}
ACTIONS = ("S", "R", "D2")
WILD = "w"
HAND = 7
MAX_SEATS, MIN_SEATS = 4, 2

# timers (plan v1, owner can override): seconds per turn with one human seated (solo vs bots) / with 2+ humans
TURN_SOLO, TURN_MULTI, PICK_SECONDS = 60.0, 25.0, 10.0
AWAY_SECONDS = 5.0  # a disconnected person's turn passes this long into it (a page reload fits inside)
NO_PLAY_SECONDS = 300.0  # no card played by anyone for this long: the match ends with no winner (nobody is really there)
CATCH_WINDOW = 3.0  # s after someone drops to 1 card without calling: their own Een! saves them, a Catch costs them 2
CATCH_DRAW = 2
THINK = (1.2, 2.0)  # bot think time per action (>= 1.2 s so a kid can follow three quick bot plays)
EEN_THINK = 0.4  # after a bot calls Een!, it plays this much later
REACT = (1.5, 2.5)  # a bot's Catch reaction time (inside the 3 s window)
CALL_RATE = 0.9  # bots call Een! this often
TARGET_CATCH = 0.5  # P(a missed call is caught), whoever sits next (kid-friendly odds)
MSG_SECONDS = 5.0  # a private HUD status line stays in the view this long
HIST = 6  # discards in the view (the public discard history)
TEACH = "Press Een! (E) before you play your second-to-last card."

# round-length formula (plan "Numbers"): cards shed per turn from a 7-card hand; seconds per human turn and per bot
# turn (mean think time plus about 15% for the odd second action: draw then play, Een!)
SHED_PER_TURN = 0.67
HUMAN_TURN = 4.0
BOT_TURN = (THINK[0] + THINK[1]) / 2 * 1.15


def deck() -> list:
    """104 cards: per colour 0 x1, 1-9 x2, Skip/Reverse/Draw Two x2; plus 4 Wilds."""
    out = []
    for c in COLORS:
        out.append(c + "0")
        for r in [str(n) for n in range(1, 10)] + list(ACTIONS):
            out += [c + r, c + r]
    return out + [WILD] * 4


def rank(code: str) -> str:
    return WILD if code == WILD else code[1:]


def fits(code: str, top: str, color: str, stack: int) -> bool:
    """May `code` go on `top` (current colour `color`, `stack` cards pending)? Only a Draw Two answers a stack."""
    if stack:
        return code != WILD and rank(code) == "D2"
    if code == WILD:
        return True
    return code[0] == color or (not top.startswith(WILD) and rank(code) == rank(top))


def catch_chance(n_bots: int) -> float:
    """Each of n other bots tries a catch with this chance, so P(caught) = 1 - (1 - p)^n = TARGET_CATCH."""
    return 0.0 if n_bots <= 0 else 1.0 - (1.0 - TARGET_CATCH) ** (1.0 / n_bots)


def p_caught(n_bots: int) -> float:
    return 1.0 - (1.0 - catch_chance(n_bots)) ** n_bots


def round_minutes(seats: int, humans: int = 1) -> float:
    """Estimated round length: turns each to shed a 7-card hand, times one lap of the table (humans + bots)."""
    return HAND / SHED_PER_TURN * (humans * HUMAN_TURN + (seats - humans) * BOT_TURN) / 60.0


# ------------------------------------------------------------------------------------------------- the bot brain
def bot_decide(view: dict, rng, mode: str = "turn") -> dict | None:
    """What the seat whose `view` this is does now (pure: reads only the view, B1). mode "turn": its turn or colour
    pick; "catch": a reaction to an open Een! window. Returns a command dict
    (the same ones a human sends) or None. O(hand), no search."""
    me = view.get("me")
    if not me:
        return None
    if mode == "catch":
        for w in view.get("win", []):
            if w["who"] != me["id"]:
                return {"catch": w["who"]}
        return None
    if view.get("turn") != me["id"] or view.get("over"):
        return None
    hand = me["hand"]
    if me.get("pick"):
        counts = {c: 0 for c in COLORS}
        for code in hand:
            if code != WILD:
                counts[code[0]] += 1
        best = max(COLORS, key=lambda c: counts[c])  # ties: the first in the fixed order
        return {"color": best if counts[best] else rng.choice(COLORS)}
    top, color, stack = view["top"], view["color"], view["stack"]
    if me.get("drawn"):
        play = me["drawn"]
    else:
        legal = [c for c in hand if fits(c, top, color, stack)]
        same = [c for c in legal if c != WILD and c[0] == color]  # colour before symbol
        symbol = [c for c in legal if c != WILD and c[0] != color]
        wilds = [c for c in legal if c == WILD]  # saved for last
        play = (same or symbol or wilds or [None])[0]
    if play is None:
        return {"draw": True}
    if len(hand) == 2 and not me["called"] and rng.random() < CALL_RATE:
        return {"een": True}
    return {"play": play}


# ------------------------------------------------------------------------------------------------- the game
class Game(BaseGame):
    TICK = 10  # turn-based: 10 steps a second, a view each step (R2: <= 10 Hz)
    SEND_EVERY = 1
    MAX_BOTS = 3
    LATE_JOIN = False  # roster locked: late arrivals watch

    def __init__(self, settings, rng=None):
        super().__init__(settings, rng)
        self.order: list = []  # seat order (pids)
        self.seats: dict = {}  # pid -> {"hand", "called", "stack", "catch", "drew"}
        self.started = False
        self._pile: list = []  # face down (hidden: never in a view, H2)
        self.discard: list = []
        self.color = ""
        self.turn = 0
        self.dir = 1
        self.stack = 0
        self.picking = False
        self.drawn = None  # the card the current player just drew and may still play
        self.deadline = 0.0
        self.turn_t = 0.0  # when this turn started
        self.gone_t: dict = {}  # pid -> when they last disconnected
        self.play_t = 0.0  # when a card was last played
        self.turn_seq = 0  # bumps every time the turn moves (stale-decision guard)
        self.due = None  # (t, turn_seq): when the bot brain acts for the current seat
        self.windows: dict = {}  # target pid -> window end (self.t)
        self.reacts: list = []  # [t, bot pid, target pid, window end] scheduled Catch tries
        self.msgs: dict = {}  # pid -> (text, until)
        self.winner = None

    # ------------------------------------------------------------ seats
    def add_player(self, pid, name):
        if pid in self.seats:
            return True
        if self.started or len(self.order) >= MAX_SEATS:
            return False
        self.names[pid] = name
        self.order.append(pid)
        self.seats[pid] = {"hand": [], "called": False, "stack": 0, "catch": 0, "drew": 0}
        return True

    def humans(self) -> list:
        return [p for p in self.order if p not in self.bots]

    def turn_seconds(self) -> float:
        return TURN_SOLO if len(self.humans()) <= 1 else TURN_MULTI

    def let_go(self, pid):
        self.gone_t[pid] = self.t

    def away(self, pid) -> bool:
        return pid not in self.bots and not self.connected.get(pid, True)

    def passes_at(self) -> float:
        """When the current turn passes by itself: the turn clock, or sooner while its player is away."""
        pid = self.cur
        if not self.away(pid):
            return self.deadline
        return min(self.deadline, max(self.turn_t, self.gone_t.get(pid, 0.0)) + AWAY_SECONDS)

    @property
    def cur(self) -> str:
        return self.order[self.turn]

    # ------------------------------------------------------------ the deal
    def begin(self):
        while len(self.order) < MIN_SEATS and self.add_bot():  # a solo start still has someone to play
            pass
        self.started = True
        self._pile = deck()
        self.rng.shuffle(self._pile)
        for _ in range(HAND):
            for p in self.order:
                self.seats[p]["hand"].append(self._pile.pop())
        while True:  # flip until the first card is a number card; the others go to the bottom
            c = self._pile.pop()
            if c != WILD and rank(c) not in ACTIONS:
                break
            self._pile.insert(0, c)
        self.discard = [c]
        self.color = c[0]
        dealer = self.rng.randrange(len(self.order))
        self.emit("deal", dealer=self.order[dealer])
        for p in self.order:
            self.emit("got", to=p, cards=list(self.seats[p]["hand"]))
        self._set_turn((dealer + 1) % len(self.order))

    # ------------------------------------------------------------ turn plumbing
    def _set_turn(self, i):
        self.turn = i % len(self.order)
        self.drawn = None
        self.picking = False
        self.turn_seq += 1
        self.turn_t = self.t
        self.deadline = self.t + self.turn_seconds()
        self.due = None
        s = self.seats[self.cur]
        if len(s["hand"]) >= 3:  # an old call (Een! then draw keeps it for that turn) lapses
            s["called"] = False
        self.emit("turn", who=self.cur)

    def _advance(self, k=1):
        self._set_turn(self.turn + self.dir * k)

    def _draw(self, pid, n, why) -> list:
        got = []
        for _ in range(n):
            if not self._pile:
                if len(self.discard) <= 1:
                    break  # every card is in a hand: draw what there is
                self._pile = [WILD if c.startswith(WILD) else c for c in self.discard[:-1]]  # a Wild loses its colour
                self.discard = self.discard[-1:]
                self.rng.shuffle(self._pile)
                self.emit("shuffle")
            got.append(self._pile.pop())
        s = self.seats[pid]
        s["hand"] += got
        if why == "stack":
            s["stack"] += len(got)
        elif why == "catch":
            s["catch"] += len(got)
        else:
            s["drew"] += len(got)
        if why != "draw":
            s["called"] = False  # a penalty draw clears an old call
        if len(s["hand"]) != 1:
            self.windows.pop(pid, None)
        self.emit("drew", who=pid, n=len(got), why=why)  # public: how many (H3)
        if got:
            self.emit("got", to=pid, cards=got)  # private: which
        return got

    def _say(self, pid, text):
        self.msgs[pid] = (text, self.t + MSG_SECONDS)
        self.emit("msg", to=pid, text=text)

    # ------------------------------------------------------------ input (S1, S2: never raises, never trusts)
    def command(self, pid, msg):
        try:
            self._command(pid, msg)
        except Exception:  # noqa: BLE001 - garbage input is ignored, never fatal
            pass

    def _command(self, pid, msg):
        if not isinstance(msg, dict) or pid not in self.seats or not self.started or self.result:
            return
        if msg.get("een") is True:
            self._een(pid)
        elif "catch" in msg:
            self._catch(pid, msg["catch"])
        elif "color" in msg:
            self._color(pid, msg["color"])
        elif "play" in msg:
            self._play(pid, msg["play"])
        elif msg.get("draw") is True:
            self._draw_cmd(pid)

    def _een(self, pid):
        s = self.seats[pid]
        n = len(s["hand"])
        mine = pid == self.cur and not self.picking
        if not ((mine and n == 2) or (n == 1 and not s["called"])) or s["called"]:
            return  # the wrong time costs nothing
        s["called"] = True
        self.windows.pop(pid, None)  # inside the window: safe
        self.emit("een", who=pid)

    def _catch(self, pid, target):
        open_ = [p for p in sorted(self.windows, key=lambda q: self.windows[q]) if p != pid]
        if target is True:
            target = open_[0] if open_ else None
        if not isinstance(target, str) or target not in open_:
            return  # nothing to catch (or already caught: first Catch wins)
        self.windows.pop(target)
        self._draw(target, CATCH_DRAW, "catch")
        self.emit("caught", who=target, by=pid, n=CATCH_DRAW)
        self._say(target, f"{self.names[pid]} caught you: +{CATCH_DRAW}. {TEACH}")

    def _color(self, pid, color):
        if not (self.picking and pid == self.cur) or not isinstance(color, str):
            return
        color = {v: k for k, v in COLOR_NAMES.items()}.get(color, color)
        if color not in COLORS:
            return
        self.color = color
        self.discard[-1] = f"{WILD}_{color}"  # the discard shows the Wild in its picked colour
        self.emit("color", who=pid, color=color)
        self._advance(1)

    def _draw_cmd(self, pid):
        if pid != self.cur or self.picking:
            return
        if self.drawn:  # drew a card that fits and keeps it: the turn passes
            self._advance(1)
            return
        if self.stack:
            n, self.stack = self.stack, 0
            self._draw(pid, n, "stack")
            self._advance(1)
            return
        got = self._draw(pid, 1, "draw")
        if got and fits(got[0], self.discard[-1], self.color, 0):
            self.drawn = got[0]
            self.deadline = max(self.deadline, self.t + 5.0)  # time to decide on the drawn card
        else:
            self._advance(1)

    def _play(self, pid, code):
        if pid != self.cur or self.picking or not isinstance(code, str):
            return
        s = self.seats[pid]
        if code not in s["hand"] or (self.drawn and code != self.drawn):
            return
        if not fits(code, self.discard[-1], self.color, self.stack):
            return
        s["hand"].remove(code)
        self.discard.append(code)
        if code != WILD:
            self.color = code[0]
        self.play_t = self.t
        self.emit("play", who=pid, card=code)
        n = len(s["hand"])
        if n == 0:  # an empty hand wins at once (a winning Draw Two makes nobody draw)
            self.winner = pid
            self.result = f"{self.names[pid]} won"
            self.windows.clear()
            self.reacts.clear()
            self.emit("win", who=pid)
            return
        if n == 1 and not s["called"]:
            self._open_window(pid)
        r = rank(code)
        if code == WILD:
            self.picking = True
            self.drawn = None
            self.deadline = self.t + PICK_SECONDS
            self.due = None
            if pid not in self.bots:
                self._say(pid, "Pick a colour")
        elif r == "S":
            self.emit("skip", who=self.order[(self.turn + self.dir) % len(self.order)])
            self._advance(2)
        elif r == "R":
            self.dir = -self.dir
            self.emit("reverse", dir=self.dir)
            self._advance(2 if len(self.order) == 2 else 1)  # with 2 players a Reverse is a Skip
        elif r == "D2":
            self.stack += 2
            self._advance(1)
        else:
            self._advance(1)

    def _open_window(self, pid):
        end = self.t + CATCH_WINDOW
        self.windows[pid] = end
        others = [b for b in self.order if b in self.bots and b != pid]
        p = catch_chance(len(others))
        for b in others:
            if self.rng.random() < p:
                self.reacts.append([self.t + self.rng.uniform(*REACT), b, pid, end])

    # ------------------------------------------------------------ the clock
    def _brain(self, pid, mode="turn"):
        """The one bot function (B1) on `pid`'s own view; applied through the same checks as a human's input."""
        act = bot_decide(self.view(pid), self.rng, mode)
        if act:
            self._command(pid, act)
        return act

    def step(self, dt):
        self.t += dt
        if not self.started or self.result:
            return
        for pid in [p for p, end in self.windows.items() if self.t >= end]:
            del self.windows[pid]  # closes on time, whoever is playing
        if self.reacts:
            keep = []
            for r in self.reacts:
                if self.t < r[0]:
                    keep.append(r)
                elif self.windows.get(r[2]) == r[3]:  # same window still open; else stale: dropped
                    self._brain(r[1], "catch")
            self.reacts = keep
        if self.t - self.play_t >= NO_PLAY_SECONDS:
            self.result = "Nobody won: no card was played for 5 minutes"
            self.windows.clear()
            self.reacts.clear()
            return
        pid = self.cur
        if pid in self.bots:
            if self.due is None or self.due[1] != self.turn_seq:
                self.due = (self.t + self.rng.uniform(*THINK), self.turn_seq)
            elif self.t >= self.due[0]:
                seq = self.turn_seq
                act = self._brain(pid)
                if self.result:
                    return
                if self.turn_seq == seq:  # same seat goes on (Een! then play, draw then play, pick)
                    wait = EEN_THINK if act and "een" in act else self.rng.uniform(*THINK)
                    self.due = (self.t + wait, seq)
                    if not act:
                        self._command(pid, {"draw": True})
        elif self.t >= self.passes_at():
            self._time_up(pid)

    def _time_up(self, pid):
        """The table's clock rule for a person who is out of time or away. It chooses nothing: they draw what they must
        (the pending stack, else 1; nothing more if they drew already) and the turn passes. An unpicked Wild keeps the
        colour that was in play before it."""
        if self.picking:
            self.discard[-1] = f"{WILD}_{self.color}"
            self.emit("kept", who=pid, color=self.color)
            did = f"the colour stays {COLOR_NAMES[self.color]}"
        elif self.drawn:
            did = "you kept the card you drew"
        else:
            n, why = (self.stack, "stack") if self.stack else (1, "draw")
            self.stack = 0
            got = len(self._draw(pid, n, why))
            did = "your turn passed" if not got else "you drew a card" if got == 1 else f"you drew {got} cards"
        self._say(pid, ("You were away: " if self.away(pid) else "Time's up: ") + did)
        self._advance(1)

    # ------------------------------------------------------------ what each player may see (H1-H4)
    def static(self):
        return {"colors": [[c, COLOR_NAMES[c]] for c in COLORS], "catch_s": CATCH_WINDOW, "pick_s": PICK_SECONDS}

    def view(self, pid):
        hist = self.discard[-HIST:]
        out = {
            "turn": self.cur if self.order and self.started else None,
            "left": round(max(0.0, self.passes_at() - self.t), 1) if self.order and self.started else 0.0,
            "dir": self.dir, "color": self.color, "stack": self.stack, "pick": self.picking,
            "top": hist[-1] if hist else "back", "hist": hist, "pile": len(self._pile),
            "seats": [{"id": p, "n": self.names[p], "c": len(self.seats[p]["hand"]), "een": self.seats[p]["called"],
                       "bot": p in self.bots} for p in self.order],
            "win": [{"who": p, "left": round(max(0.0, end - self.t), 1)} for p, end in self.windows.items()],
            "over": bool(self.result), "winner": self.winner,
        }
        s = self.seats.get(pid)
        if s is not None:
            msg = self.msgs.get(pid)
            mine = pid == out["turn"] and not self.result
            hand = s["hand"]
            out["me"] = {
                "id": pid, "hand": list(hand), "called": s["called"],
                "drawn": self.drawn if mine else None,
                "pick": mine and self.picking,
                "can": sorted({c for c in hand if (not self.drawn or c == self.drawn)
                               and fits(c, self.discard[-1], self.color, self.stack)}) if mine and not self.picking
                else [],
                "een_ok": not s["called"] and ((mine and not self.picking and len(hand) == 2) or len(hand) == 1),
                "catch_ok": any(p != pid for p in self.windows),
                "msg": msg[0] if msg and self.t < msg[1] else None,
            }
        return out

    def summary(self):
        """Results panel: per player the hand size left and the cards drawn from stacks and from catches."""
        if not self.result:
            return None
        rows = [{"id": p, "n": self.names[p], "bot": p in self.bots, "left": len(self.seats[p]["hand"]),
                 "stack": self.seats[p]["stack"], "catch": self.seats[p]["catch"]} for p in self.order]
        cols = [["left", "Cards left"], ["stack", "Stack draws"], ["catch", "Caught draws"]]
        win = [r for r in rows if r["id"] == self.winner]
        rest = sorted([r for r in rows if r["id"] != self.winner], key=lambda r: r["left"])
        if not win:
            return {"teams": [{"name": "Nobody", "won": False, "heading": self.result, "note": "", "players": rest}], "cols": cols}
        teams = [{"name": win[0]["n"], "won": True, "note": "emptied their hand",
                  "players": win}]
        if rest:
            teams.append({"name": "The rest", "won": False, "note": "", "players": rest})
        return {"teams": teams, "cols": cols}
