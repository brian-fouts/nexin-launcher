"""One game (= one matchmaker session): seating, the table, the clocks, chat, the action log and reactions.

Every game comes from the launcher lobby's lineup (docs/matchmaker-spec.md §13): the players and their seats are fixed
at creation; there is no waiting table, no host Start and no Invite here. "starting" lasts until every lineup player
has connected, or STARTING_SECONDS after the first one did (an absent player starts sitting out, check-fold), then
the game plays.

Synchronous and deterministic given `now` and the RNG; the async actor (actor.py) feeds it commands and the clock
and sends what it produces. Nothing here does I/O.
"""
import random
from dataclasses import dataclass

from . import colors
from .chat import Chat, ChatError
from .engine import blinds
from .engine.cards import DECK, SUITS, pretty, rank
from .engine.errors import IllegalAction
from .engine.table import Seat, Table
from .gamelog import GameLog
from .options import Options
from .reactions import EMOTES, TEASES, ReactionError, Reactions

STREET_PAUSE = 1.0  # after a betting round, before the next card
RUNOUT_PAUSE = 1.5  # per street when everyone is all in
SHOWDOWN_PAUSE = 4.0  # after a showdown, before the next hand
BETWEEN_HANDS = 2.0  # after a hand won without a showdown
FIRST_HAND_DELAY = 3.0  # shows the draw for the button
STARTING_SECONDS = 10.0  # "Starting..." waits at most this long after the first player for the rest (CTO F3)


class GameError(Exception):
    """Safe to show the sender."""


@dataclass
class Conn:
    conn_id: str
    identity_id: str
    name: str
    role: str  # player | watcher


class Game:
    def __init__(self, session_id: str, options: Options, host_id: str, lineup: list,
                 rng: random.Random | None = None):
        """`lineup`: the launcher lobby's humans [{team, seat, identity_id, name}] (validated by the SDK)."""
        self.session_id = session_id
        self.opts = options
        self.host_id = host_id
        self.rng = rng or random.SystemRandom()
        self.state = "starting"  # starting | playing | ended
        # identity -> {"seat", "name", "joined"}: the lineup's players in their lobby seats, in lineup order
        self.players: dict = {e["identity_id"]: {"seat": e["seat"], "name": e["name"], "joined": i}
                              for i, e in enumerate(e for e in lineup if not e.get("bot"))}
        self.colors: dict = {}
        self.starting_deadline = None  # set when the first player connects
        self.conns: dict = {}
        self.away: set = set()  # identities put in check-fold mode by a disconnect
        self.table: Table | None = None
        self.log = GameLog()
        self.chat = Chat()
        self.reactions = Reactions()
        self.schedule = options.schedule()
        self.level = 1
        self.started_at = None
        self.next_hand_at = None
        self.step_at = None
        self.deadline = None
        self.tease_at = None
        self._act_key = None
        self.events: list = []  # public engine events since the last flush (for animation and sounds)
        self.direct: list = []  # (conn_id or None = everyone, message)
        self.dirty = True
        self.result = None  # {"reason", "places"} once over
        self.just_started = False  # the actor locks the roster
        self.records: list = []  # finished hands, for the history table
        self.rematch = None
        self.idle = None  # minutes until the table closes because no person does anything (nexin.py)
        self._deck: list = []
        self._stacks_before: dict = {}
        self._recolor()

    # ------------------------------------------------------------------ people
    def player_conns(self, identity) -> list:
        return [c for c in self.conns.values() if c.identity_id == identity and c.role == "player"]

    def seat_of(self, identity) -> int | None:
        p = self.players.get(identity)
        return p["seat"] if p else None

    def color_of(self, identity) -> str:
        return self.colors.get(identity, colors.WATCHER)

    def _recolor(self):
        order = sorted(self.players.items(), key=lambda kv: kv[1]["joined"])
        self.colors = colors.assign([(i, p["name"]) for i, p in order])

    def connect(self, conn_id: str, identity: str, name: str, role: str, now: float) -> str:
        """Returns the role this connection gets (only the lineup's players play; the SDK already refuses others)."""
        if role == "player" and identity not in self.players:
            role = "watcher"
        first = not any(c.identity_id == identity for c in self.conns.values())
        if role == "player" and first and self.state == "starting":
            self.log.add("join", f"{self.players[identity]['name']} sits down", now, seat=self.seat_of(identity))
        self.conns[conn_id] = Conn(conn_id, identity, name, role)
        # Back from a disconnect: leave the check-fold mode the disconnect put them in (not one they chose).
        if role == "player" and identity in self.away and self.table is not None:
            self.away.discard(identity)
            seat = self.seat_of(identity)
            if seat is not None and seat in self.table.seats:
                self._engine_simple(self.table.sit_in(seat), now)
        if role == "watcher" and identity not in self.players and first:
            self.log.add("join", f"{name} is watching", now)
        self.dirty = True
        if self.state == "starting" and role == "player":
            if self.starting_deadline is None:
                self.starting_deadline = now + STARTING_SECONDS
            if all(self.player_conns(i) for i in self.players):
                self.start(now)
        return role

    def disconnect(self, conn_id: str, now: float) -> None:
        """The seat stays the player's (locked roster: the launcher offers Resume)."""
        c = self.conns.pop(conn_id, None)
        if not c:
            return
        self.dirty = True
        # Owner: a disconnected player goes into check-fold mode (stays in until it costs extra chips).
        if c.role == "player" and self.state == "playing" and self.table is not None \
                and not self.player_conns(c.identity_id):
            seat = self.seat_of(c.identity_id)
            if seat is not None and seat in self.table.seats and self.table.seats[seat].status == "active":
                self.away.add(c.identity_id)
                self._engine_simple(self.table.sit_out(seat), now)

    # ------------------------------------------------------------------ start
    def start(self, now: float) -> None:
        """Starting -> playing (everyone is here, or the starting wait ran out). Absent players sit out."""
        if self.state != "starting":
            return
        seated = sorted(self.players.items(), key=lambda kv: kv[1]["seat"])
        deck = self._shuffled()
        draw = {p["seat"]: deck[i] for i, (_, p) in enumerate(seated)}
        button = max(draw, key=lambda s: (rank(draw[s]), SUITS.index(draw[s][1])))
        lvl = self.schedule[0]
        self.table = Table([Seat(p["seat"], i, p["name"], self.opts.starting_chips) for i, p in seated],
                           sb=lvl["sb"], bb=lvl["bb"], ante=lvl["ante"], button=button)
        self.state, self.started_at, self.just_started = "playing", now, True
        self.starting_deadline = None
        for ident, p in seated:  # not here yet: check-fold until they connect (as after a disconnect)
            if not self.player_conns(ident):
                self.away.add(ident)
                self.table.sit_out(p["seat"])
        self.next_hand_at = now + FIRST_HAND_DELAY
        every = f"every {self.opts.blind_minutes:g} min" if self.opts.blind_minutes else "never"
        self.log.add("start", f"— Game on: {len(seated)} players, {self.opts.starting_chips} chips each, "
                              f"blinds {lvl['sb']}/{lvl['bb']} (up {every})", now)
        draws = ", ".join(f"{p['name']} {pretty(draw[p['seat']])}" for _, p in seated)
        self.log.add("start", f"Draw for the button: {draws}. Button: {self.table.seats[button].name}", now)
        self.draw = draw
        self.dirty = True

    def _shuffled(self) -> list:
        d = list(DECK)
        self.rng.shuffle(d)
        return d

    # ------------------------------------------------------------------ clock
    def next_wake(self, now: float) -> float | None:
        if self.state == "starting":
            return None if self.starting_deadline is None else max(0.0, self.starting_deadline - now)
        times = [t for t in (self.next_hand_at, self.deadline, self.step_at) if t is not None]
        return max(0.0, min(times) - now) if times and self.state == "playing" else None

    def tick(self, now: float) -> None:
        if self.state == "starting" and self.starting_deadline is not None and now >= self.starting_deadline:
            self.start(now)  # someone is here (the deadline is set by the first connect): never a game with nobody
        if self.state != "playing":
            return
        t = self.table
        for _ in range(50):
            h = t.hand
            if (h is None or h.phase == "done") and self.next_hand_at is not None and now >= self.next_hand_at:
                self._start_hand(now)
            elif h and h.phase == "betting" and self.deadline is not None and now >= self.deadline:
                self._engine(t.timeout(h.to_act), now)
            elif h and h.phase in ("deal", "showdown") and self.step_at is not None and now >= self.step_at:
                self.step_at = None
                self._engine(t.step(), now)
            else:
                break

    def next_level_at(self) -> float | None:
        if not self.opts.blind_minutes or self.started_at is None or self.level >= len(self.schedule):
            return None
        return self.started_at + self.level * self.opts.blind_minutes * 60

    def _start_hand(self, now: float):
        t = self.table
        lvl = blinds.level_for(now - self.started_at, self.opts.blind_minutes, len(self.schedule))
        if lvl != self.level:
            self.level = lvl
            L = self.schedule[lvl - 1]
            t.set_blinds(L["sb"], L["bb"], L["ante"])
            ante = f", ante {L['ante']}" if L["ante"] else ""
            self.log.add("level", f"— Blinds go up: {L['sb']}/{L['bb']}{ante}", now)
            self.events.append({"e": "level", "level": lvl})
        self.next_hand_at = None
        self._deck = self._shuffled()
        self._stacks_before = {s: st.stack for s, st in t.seats.items() if st.status != "out"}
        self._engine(t.start_hand(list(self._deck)), now)

    def _engine(self, events: list, now: float):
        t = self.table
        self.dirty = True
        names = {s: st.name for s, st in t.seats.items()}
        self.log.events(events, names, now, t.hand_no)
        self.events += [e for e in events if e["e"] != "hole"]  # hole cards travel only in each owner's view
        h = t.hand
        if h.phase == "betting":
            key = (t.hand_no, h.seq)
            if key != self._act_key:
                self._act_key = key
                self.deadline = now + self.opts.action_seconds
                self.tease_at = now + self.opts.tease_after_seconds if self.opts.tease_after_seconds > 0 else None
                if t.seats[h.to_act].status == "sitting_out":
                    self._engine(t.auto_act(h.to_act), now)
        elif h.phase in ("deal", "showdown"):
            self.deadline = self.tease_at = self._act_key = None
            if self.step_at is None:
                self.step_at = now + (RUNOUT_PAUSE if h.runout else STREET_PAUSE)
        elif h.phase == "done" and not getattr(h, "recorded", False):
            h.recorded = True
            self.deadline = self.tease_at = self._act_key = None
            self._record(now)
            if t.winner():
                self._end(now)
            else:
                self.next_hand_at = now + (SHOWDOWN_PAUSE if h.shown else BETWEEN_HANDS)

    def _record(self, now):
        t, h = self.table, self.table.hand
        L = self.schedule[self.level - 1]
        self.records.append({
            "hand_no": t.hand_no, "level": self.level, "blinds": [L["sb"], L["bb"], L["ante"]], "button": h.button,
            "stacks_before": {str(s): v for s, v in self._stacks_before.items()},
            "actions": [l for l in self.log.lines if l["hand_no"] == t.hand_no],
            "board": list(h.board), "shown": {str(s): h.hole[s] for s in sorted(h.shown)},
            "results": h.winners, "deck": list(self._deck), "ended_at": now})

    def _end(self, now):
        t = self.table
        w = t.winner()
        self.state = "ended"
        places = sorted(({"name": st.name, "place": st.place, "seat": s} for s, st in t.seats.items()),
                        key=lambda p: p["place"] or 99)
        self.result = {"reason": f"{w.name} won", "places": places}
        self.next_hand_at = self.step_at = None
        self.direct.append((None, {"type": "ended", "reason": self.result["reason"], "places": places}))

    # ------------------------------------------------------------------ commands
    def command(self, conn_id: str, msg: dict, now: float) -> None:
        """One client message. Raises GameError (or the engine's IllegalAction) with a message for the sender."""
        c = self.conns.get(conn_id)
        if not c or not isinstance(msg, dict):
            return
        kind = msg.get("type")
        if kind == "chat":
            try:
                line = self.chat.say(conn_id, c.name, self._chat_role(c), self.color_of(c.identity_id),
                                     msg.get("text"), now)
            except ChatError as e:
                raise GameError(str(e)) from None
            self.direct.append((None, {"type": "chat", **line}))
            return
        if kind == "emote":
            try:
                eid = self.reactions.emote(c.identity_id, msg.get("id"), now)
            except ReactionError as e:
                raise GameError(str(e)) from None
            seat = self.seat_of(c.identity_id) if c.role == "player" else None
            color = self.color_of(c.identity_id)
            self.direct.append((None, {"type": "emote", "from": c.name, "seat": seat, "id": eid, "color": color}))
            line = self.chat.note({"t": now, "name": c.name, "role": self._chat_role(c), "color": color,
                                   "emote": eid, "text": EMOTES[eid]})
            self.direct.append((None, {"type": "chat", **line}))
            return
        if kind == "tease":
            h = self.table.hand if self.table else None
            target = None
            if self.state == "playing" and h and h.phase == "betting":
                target = self.table.seats[h.to_act]
            try:
                sound = self.reactions.tease(c.identity_id, msg.get("sound"), now,
                                             to_act_identity=target.identity_id if target else None,
                                             tease_at=self.tease_at if target else None)
            except ReactionError as e:
                raise GameError(str(e)) from None
            self.direct.append((None, {"type": "tease", "from": c.name, "color": self.color_of(c.identity_id),
                                       "target_seat": target.seat, "sound": sound}))
            self.log.add("tease", f"{c.name} teases {target.name} ({TEASES[sound]})", now, self.table.hand_no,
                         target.seat)
            self.dirty = True
            return
        if c.role != "player":
            raise GameError("Watchers can chat and react, not play.")
        seat = self.seat_of(c.identity_id)
        t = self.table
        if t is None or seat is None or seat not in t.seats:
            raise GameError("The game hasn't started.")
        if kind == "act":
            h = t.hand
            if not h or msg.get("hand_id") != t.hand_no or msg.get("seq") != h.seq:
                return  # a late or double click: ignore
            self._engine(t.act(seat, str(msg.get("action")), msg.get("amount")), now)
        elif kind == "sit_out":
            self._engine_simple(t.sit_out(seat), now)
        elif kind == "sit_in":
            self.away.discard(c.identity_id)
            self._engine_simple(t.sit_in(seat), now)
        elif kind == "show":
            self._engine_simple(t.show(seat), now)

    def _engine_simple(self, events, now):
        if events:
            names = {s: st.name for s, st in self.table.seats.items()}
            self.log.events(events, names, now, self.table.hand_no)
            self.events += events
            self.dirty = True
        h = self.table.hand
        # Sitting out while it's your turn acts at once.
        if h and h.phase == "betting" and self.table.seats[h.to_act].status == "sitting_out":
            self._engine(self.table.auto_act(h.to_act), now)

    def _chat_role(self, c: Conn) -> str:
        if c.role == "watcher":
            return "watcher"
        st = self.table.seats.get(self.seat_of(c.identity_id)) if self.table else None
        return "out" if st and st.status == "out" else "player"

    def take_events(self) -> list:
        out, self.events = self.events, []
        return out

    def take_direct(self) -> list:
        out, self.direct = self.direct, []
        return out

    def menus(self) -> dict:
        return {"teases": TEASES, "emotes": EMOTES}

