"""Nexin Siege: the dropship (docs/arcade/nexin-siege.md "Rules: the dropship", docs/tech/nexin-siege.md "For step 7b"). Everybody starts
there, comes there after death, and can go back up alive. It is a small map of its own with a Field of its own, and a soldier is in exactly one of the
two: moving is taking him out of one and putting him into the other, between two steps, and raises his `area`, which every update and every input
carries. Aboard nobody fights (Field.calm), and a page there is told of the battle only what everybody knows.

The way out is the pit in the middle: who walks in falls for FALL_STEPS, always as long, and lands where siege_land.py says. That is worked out in
the last CHOOSE_STEPS of it, a few a step, and his page hears of it only as he stands there."""
import math

from . import siege_data as D
from . import siege_map
from .siege_bots import keys_toward
from .siege_field import Field
from .siege_view import Views

WALK = D.FWD | D.BACK | D.LEFT | D.RIGHT
OLD_STEPS = 5 * D.TICK  # a page of before 7b is dead aboard: so long it may shop at the start of a match, then the pit takes it


class Ship:
    def __init__(self, game):
        self.game = game
        self.map = siege_map.load(siege_map.SHIP).match()
        self.field = Field(self.map, game.rng, lambda *a, **k: None, game.mode.friends)
        self.field.calm = True
        self.views = Views(self.field)
        self.lands = game.map.lands
        self.teams: dict = {}  # team -> (the step one of it went into the pit last, where he comes down)

    # ---------------------------------------------------------------- from one place to the other
    def _move(self, s, to: Field) -> None:
        """Out of the one field, into the other. What his page sent before he moved counts no more."""
        g = self.game
        for f in (g.field, self.field):
            if f.soldiers.get(s.n) is s:
                f.remove(s)
        s.area += 1
        s.since = g.event_n
        s.queue.clear()
        s.keys = s.owed = s.dry = s.falls = s.rises = 0
        s.shows = s.spot = None
        s.aboard = to is self.field
        if s.aboard:
            g.field.aloft[s.n] = s
        else:
            g.field.aloft.pop(s.n, None)
        to.add(s)

    def take(self, s, life: bool = True, wait: int = 0) -> None:
        """He is aboard. `life`: a new one, with all that comes free; `wait`: steps until the pit takes him."""
        s.left_at = s.x, s.y
        self._move(s, self.field)
        self.field.place(s, None, life)
        s.came = self.game.field.steps
        s.gate = s.came + wait

    def land(self, s, x: float, y: float) -> None:
        """He stands on the map."""
        self._move(s, self.game.field)
        self.game.field.place(s, (x, y), None)
        s.fought = -D.CALM_STEPS

    def leave(self, s) -> None:
        """He is gone from the match."""
        (self.field if s.aboard else self.game.field).remove(s)
        self.game.field.aloft.pop(s.n, None)

    # ---------------------------------------------------------------- going up alive
    def wait(self, s) -> int:
        """Steps until he may go up."""
        return max(0, s.fought + D.CALM_STEPS - self.game.field.steps)

    def up(self, s) -> str:
        """He wants to go up: he has to stand still for RISE_STEPS. "": he does, else why not."""
        if s.aboard or not s.alive:
            return ""
        if s.cap < math.inf:
            return "ship_flag"
        if s.rides:
            return "ship_seat"
        if self.wait(s):
            return "ship_fight"
        if not s.rises:
            s.rises = D.RISE_STEPS
            s.show(2)
        return ""

    def _rise(self, s) -> None:
        if not s.alive or s.rides or s.cap < math.inf or s.keys & WALK or self.wait(s):
            s.rises = 0
            return
        s.show(2)  # nobody goes up unseen
        s.rises -= 1
        if not s.rises:
            s.pack.up()
            self.take(s, False, D.GATE_STEPS)

    # ---------------------------------------------------------------- one step, before the fields make theirs
    def step(self) -> None:
        g = self.game
        now, left = g.field.steps, D.CHOICES
        risen, g.field.risen = g.field.risen, []
        for s in risen:
            if g.field.soldiers.get(s.n) is s and not s.alive:
                self.take(s, True, D.GATE_STEPS - D.LIE_STEPS)
        for s in [s for s in g.field.soldiers.values() if s.rises]:
            self._rise(s)
        x, y, r = self.map.pit
        for s in list(self.field.soldiers.values()):
            if s.falls:
                s.falls -= 1
                if s.falls < D.CHOOSE_STEPS and s.spot is None and left:
                    left -= 1
                    s.spot = self._spot(s)
                if not s.falls:
                    if s.spot is None or not self.lands.fits(g.field, g.field.friends(s.team), *s.spot):
                        s.spot = self._spot(s)
                    self.land(s, *s.spot)
            elif now >= s.gate and (now >= s.came + OLD_STEPS if s.old else (s.x - x) ** 2 + (s.y - y) ** 2 <= r * r):
                self._enter(s)

    def _enter(self, s) -> None:
        """Into the light. What he shoots is filled up now, from the money he has left."""
        s.falls, s.spot, s.vx, s.vy = D.FALL_STEPS, None, 0.0, 0.0
        s.stow()
        s.pack.down()
        s.dress()

    def _spot(self, s) -> tuple:
        """Where he comes down: beside a team-mate who went in a moment before him, or by the rule."""
        g = self.game
        f, went = g.field, g.field.steps - D.FALL_STEPS + s.falls
        falling = [(o.team, *o.spot) for o in self.field.soldiers.values() if o.spot is not None and o is not s]
        at, last = None, self.teams.get(s.team)
        if last is not None and went - last[0] <= D.TOGETHER_STEPS:
            at = self.lands.beside(f, s, *last[1], falling, g.rng)
        if at is None:
            at = self.lands.pick(f, s, g.mode.flags_at(), falling, g.rng)
            last = None
        self.teams[s.team] = went, last[1] if last is not None else at
        return at

    # ---------------------------------------------------------------- what its page is told of this
    def told(self, s) -> str:
        """[area, aboard, steps until the pit takes him, steps he still falls, steps until he is up, steps until he may go up]."""
        now = self.game.field.steps
        return f"[{s.area},{int(s.aboard)},{max(0, s.gate - now) if s.aboard else 0},{s.falls},{s.rises},{0 if s.aboard else self.wait(s)}]"

    def back(self, s) -> int:
        """Steps until a page of before 7b stands on the map again."""
        return s.falls or max(1, max(s.gate, s.came + OLD_STEPS) - self.game.field.steps) + D.FALL_STEPS

    # ---------------------------------------------------------------- bots
    def bot(self, b) -> None:
        """A bot aboard: it shops, walks to the pit, waits a moment for its team, and goes in."""
        s, now = b.s, self.game.field.steps
        s.dry = s.idle = s.keys = 0
        if b.area != s.area:
            b.anew()
            b.shop_at, b.ready = 0.0, None
        self.game._bot_shop(b)
        if b.shop_at is not None or s.falls:
            return
        x, y, r = self.map.pit
        far = math.hypot(s.x - x, s.y - y)
        if far < r + 1.2:
            if now < s.gate:
                return
            b.ready = b.ready if b.ready is not None else now
            mates = [o for o in self.field.soldiers.values() if o.team == s.team and o is not s]
            if now - b.ready < D.BOT_WAITS and not any(o.falls for o in mates) and any(
                    o.gate <= now + D.BOT_WAITS and math.hypot(o.x - x, o.y - y) >= r + 1.2 for o in mates):
                return
        to = (x, y) if far < r + 4 else self.map.toward((int(x), int(y)), s.x, s.y)
        s.a = math.remainder(s.a + max(-0.2, min(0.2, math.remainder(math.atan2(to[1] - s.y, to[0] - s.x) - s.a, math.tau))), math.tau)
        s.keys = keys_toward(to[0] - s.x, to[1] - s.y, s.a)
