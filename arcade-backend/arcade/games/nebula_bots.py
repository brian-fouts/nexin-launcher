"""The bots of Nexin Nebula. A bot knows what a person in its seat would: the enemies on its own screen, where it last saw
the others (Sightings), the station as its seat last saw it, its own ship, and where its teammates are (every player's
minimap shows them). It flies and shoots through the same controls as a person, with human-like aim (BOT_SKILL).

How a team of them plays, without anyone giving orders:
- an open station: race for the deck, stay on it, clear out whoever else is on it, sit out the capture;
- an enemy station: gather out of its guns' reach until most of the team is there, then go in together, break the nearest
  arm first, all four, then the orb, then dive for the deck;
- the own station: half sit on it, where it takes the hits; the others wait on the enemies' way to it;
- a fight: at most two on one ship while there are others to shoot; nobody flies into a lost fight alone, it regroups;
- badly hurt: break off and repair, on the own quiet station if there is one, else at home; outnumbered: fall back to
  the others.

`think` decides, 5 times a second (T5); `drive` steers and aims every tick from what `think` left in the Brain. Both run
inside Game._bot. A docked bot buys the first thing on its own list that it can pay (`shop`). With the other hulls on, it
pays in towards the one its team needs at every visit and flies home with what is left to pay (`_garage`; Balance v1, "Bots
and hulls")."""
import math

from . import nebula_data as D
from . import nebula_math as M
from .base import Sightings
from .nebula_station import AXES
from .nebula_wrap import diff, norm

SX, SY = D.STATION_X, D.STATION_Y
OPEN_RALLY = 900.0  # px from it: where a team gathers before it goes for an open station
# what a bot buys, in its order; three tastes, so a team doesn't look and fly all the same
TASTES = (("needle", "shield1", "engine1", "repair1", "shield2", "engine2", "repair2", "shield3", "engine3", "repair3"),
          ("engine1", "shield1", "needle", "engine2", "repair1", "shield2", "engine3", "repair2", "shield3", "repair3"),
          ("shield1", "repair1", "engine1", "needle", "shield2", "repair2", "engine2", "shield3", "repair3", "engine3"))
FIRST_PARTS = ("engine1", "shield1")  # they move along to the hull it saves for
NEAR_STATION = 620.0  # px from the station's center: at the fight
CROWDED = 150.0  # px a target counts as farther away for each teammate on it beyond the first


def _middle(value) -> dict:
    """Of every class with its base and its upgraded gun: how far above the average of all, as a logarithm."""
    v = {(c, up): math.log(value(c, up)) for c in D.CLASSES for up in (0, 1)}
    mean = sum(v.values()) / len(v)
    return {k: x - mean for k, x in v.items()}


BREAKING = _middle(lambda c, up: M.station_dps(M.gun(c, up)))  # against the station
HOLDING = _middle(lambda c, up: D.CLASSES[c]["hull"] / (1 - D.CLASSES[c]["armor"]))  # on it
# How well one hull with its gun does against another, both with the same few parts: Balance v1's model, above 0 = better.
# Worked out here, when the server starts: it costs tens of milliseconds, which no step of a match may (T2).
DUELS = {(c, up, o, other): math.log(M.duel((c, up, 1, 1), (o, other, 1, 1)))
         for c in D.CLASSES for up in (0, 1) for o in D.CLASSES for other in (0, 1)}


class Brain:
    __slots__ = ("memory", "goal", "stop", "foe", "aim_at", "err", "home", "spotted", "side", "turn_at", "push", "wait",
                 "spot", "spot_at", "job", "rest", "commit", "held", "shop_at", "foes", "hull", "since", "saves", "swapped")

    def __init__(self):
        self.memory = Sightings(D.BOT_FORGET)
        self.goal: tuple | None = None  # where to fly
        self.stop = False  # slow down there, instead of passing through
        self.foe: int | None = None  # the enemy ship it shoots at
        self.aim_at: tuple | None = None  # or a spot: a part of the station
        self.err = 0.0
        self.home = False  # breaking off to repair
        self.spotted = 0.0  # when it first saw `foe`
        self.side = 1.0  # which way round it dodges, until `turn_at`
        self.turn_at = 0.0
        self.push = False  # attacking an enemy station, not gathering any more
        self.wait: float | None = None  # gathering since
        self.spot: tuple = (SX, SY)  # where on the deck it is heading, until `spot_at`
        self.spot_at = 0.0
        self.rest = 0.0  # beaten back: with more teams about, it lets the others have a go until then
        self.commit = 0.0  # it just helped break the station: in, whatever waits there, until then
        self.held: int | None = None  # who held the station when it last looked (None: it never has)
        self.shop_at = 0.0
        # with the other hulls on
        self.foes: dict = {}  # enemy ship -> (class, upgraded gun), as it last saw it
        self.hull: str | None = None  # the hull it chose, bought or not
        self.since = 0.0  # when it bought it (or chose one it had)
        self.saves: str | None = None  # the hull or gun it pays in for
        self.swapped = -1  # the life it last changed hulls in
        self.job = ""  # what it is doing (tests and tools/nebula_life.py only)


def think(g, s) -> None:
    b, t = s.brain, g.t
    skill = D.BOT_SKILL[g.skill]
    b.err = s.rng.gauss(0.0, math.radians(skill["err"]))
    if t >= b.turn_at:  # dodging: another way round every now and then, at no fixed beat
        b.side = -b.side if s.rng.random() < 0.7 else b.side
        b.turn_at = t + s.rng.uniform(0.5, 1.3)
    if s.state == "dead":
        if b.push:
            _beaten(g, s, b)
        b.foe = b.goal = b.aim_at = b.wait = None
        b.push = b.home = False
        return
    if t >= b.shop_at and g.can_shop(s) and g.bot_may_spend(s):
        b.shop_at = t + D.BOT_SHOPS_EVERY
        shop(g, s)
    seen, mates = _look(g, s, b), _mates(g, s)
    look = s.station
    held = look["o"] if look and look["b"] else -1
    ours, open_ = held == s.team, held == -1
    if held != b.held:
        was, b.held = b.held, held
        if was is not None and not ours and not open_:  # others took it: repair and gather, the next attack needs everybody
            b.push, b.wait, b.rest = False, None, max(b.rest, t + s.rng.uniform(12.0, 20.0))
        elif was == s.team and open_:  # its own orb just broke: back to the others first, then in again together
            b.push, b.wait, b.rest = False, None, max(b.rest, t + s.rng.uniform(6.0, 11.0))
    here = _off(s, SX, SY)
    on_deck = here <= D.DECK_R
    _retreat(g, s, b, ours, on_deck, sum(d < 480 for d, _ in seen))
    reach = D.WEAPONS[s.gun]["range"]
    _pick_foe(g, s, b, seen, reach, ours, open_)
    b.aim_at, b.stop = None, True
    near = 1 + sum(_off(m, SX, SY) < NEAR_STATION for m in mates)
    if b.home:
        if b.push:
            _beaten(g, s, b)
        b.job, b.push, b.wait = "home", False, None
        if ours and g.station.on_deck(s.x, s.y) and not _skirmishes(g, s):
            b.goal = _on_deck(s, b, t)
        else:
            b.goal = g.docks[s.team]
    elif b.saves is not None and not seen and s.gold >= _left(s, b.saves) and g.bot_may_spend(s) and not _capturing(s, on_deck):
        b.job, b.push, b.wait = "shop", False, None  # no more fights with what is left to pay aboard
        dock = g.docks[s.team]
        b.goal = _on_deck(s, b, t) if ours and here < _off(s, *dock) else dock
    elif t > 12.0 and (ours or open_) and _outnumbered(g, s, b, near):
        b.job, b.push, b.goal = "regroup", False, _rally(g, s, OPEN_RALLY)  # not in one by one: with the others
    elif (ours or open_) and near > 1 and b.foe is not None and _skirmishes(g, s) and not _capturing(s, on_deck):
        b.job, b.push, b.wait, b.goal = "hunt", False, None, _circle(g, s, b, reach)  # a blast on the deck would be its end
    elif ours:
        b.push, b.wait = False, None
        if sum(m.place < s.place for m in _crew(g, s)) >= max(2, math.ceil(len(_crew(g, s)) / 2)):  # the others go out to meet whoever comes
            b.job, b.goal = "hunt", _circle(g, s, b, reach) if b.foe is not None else _outpost(g, s)
        else:
            b.job, b.goal = "hold", _on_deck(s, b, t)
    elif open_:
        _take(g, s, b, mates, reach)
    elif s.cls == "interceptor" and sum(a > 0 for a in look["a"]) >= 2:  # the arm guns outreach its beam: it hunts ships
        b.job, b.push, b.wait = "hunt", False, None
        b.goal = _circle(g, s, b, reach) if b.foe is not None else None
        if b.goal is None or math.hypot(diff(SX, b.goal[0]), diff(SY, b.goal[1])) < D.STATION_R + D.ARM_GUN["range"]:
            b.goal = _rally(g, s)
    else:
        _attack(g, s, b, look, mates, near, reach)


def shop(g, s) -> None:
    """Everything it can pay, the first on its list first. Death takes half of what isn't spent, so for parts it never saves."""
    taste = TASTES[s.place % len(TASTES)]
    if g.on["hulls"]:
        taste = _garage(g, s, taste)
    while any(g.buy(s, item) for item in taste):
        pass


def _garage(g, s, taste: tuple) -> tuple:
    """Hulls and their guns. Back comes what it may buy as soon as it can pay: nothing while it pays in for
    a hull or a gun: what it paid is safe, whatever happens to it."""
    b, left = s.brain, g.minutes * 60 - g.t
    late = left < D.BOT_LATE
    b.saves = None
    _swap(g, s)
    if b.hull is None or b.hull not in s.owned and not _allowed(g, s, b.hull) or \
            b.hull in s.owned and g.t - b.since >= D.BOT_NEXT_GOAL and not _wants_gun(s):
        _choose(g, s, _need(g, s, left))
    if b.hull not in s.owned:  # the first parts, then the hull and nothing else
        for item in FIRST_PARTS:
            g.buy(s, item)
        if any(g.offer(s, item) is not None for item in FIRST_PARTS) and not late:
            return ()
        if not late and not _in_time(s, b.hull, left):
            _settle(g, s, left)
        if not late and s.cls == D.START_CLASS and b.hull in D.BOT_HEAVY and _wants_needle(s) and s.gold < _left(s, b.hull) and \
                not g.buy(s, "needle"):
            return ()  # minutes to go in the Scout: not with its light guns
        if g.buy(s, b.hull):
            b.since, b.swapped = g.t, s.life
        elif b.hull not in s.owned and not late:
            b.saves = b.hull
            g.pay(s, b.hull)
            return ()
    if s.cls == D.START_CLASS:  # as with the Scout alone
        return taste
    gun = M.gun(s.cls, 1)
    parts = tuple(item for item in taste if item[:-1] in D.PARTS)
    if late or not _wants_gun(s):
        return ("repair1", gun) + parts if late else parts
    for item in ("repair1", "shield2") if s.cls == "interceptor" else ("repair1",):
        if not g.buy(s, item) and g.offer(s, item) is not None:
            return ()
    if not g.buy(s, gun) and _in_time(s, gun, left):
        b.saves = gun
        g.pay(s, gun)
        return ()
    return parts


def _swap(g, s) -> None:
    """Into another of its hulls when the team needs that one more, once a life at most."""
    b = s.brain
    if b.swapped == s.life or len(s.owned) < 2:
        return
    best = max((c for c in D.CLASSES if c in s.owned and (c == s.cls or _allowed(g, s, c))), key=lambda c: _worth(g, s, c))
    if _worth(g, s, best) > _worth(g, s, s.cls) + D.BOT_SWAPS and g.swap(s, best):
        b.swapped = s.life
        if b.hull in s.owned:
            b.hull = best


def _choose(g, s, hull: str) -> None:
    b = s.brain
    b.hull = hull
    if hull in s.owned:
        b.since = g.t


def _need(g, s, left: float) -> str:
    """The hull its team needs most now, of those that keep to the rules and that it can still pay in time.
    One that is partly paid for comes first (a bot that takes over a ship goes on with it)."""
    begun = [c for c in D.CLASSES if s.paid.get(c) and _allowed(g, s, c) and _in_time(s, c, left)]
    if begun:
        return max(begun, key=s.paid.get)
    best, score = s.cls, _worth(g, s, s.cls) + D.BOT_SWAPS if s.brain.hull else -math.inf
    for c in D.CLASSES:
        if D.class_on(c, g.on) and _allowed(g, s, c) and (c in s.owned or _in_time(s, c, left)):
            v = _worth(g, s, c)
            if v > score:
                best, score = c, v
    return best


def _settle(g, s, left: float) -> None:
    """There is no time left for it: the dearest hull it can pay now, else a cheaper goal."""
    b = s.brain
    new = [c for c in D.CLASSES if g.offer(s, c) is not None and _allowed(g, s, c)]
    can = [c for c in new if _left(s, c) <= s.gold]
    if can:
        hull = max(can, key=_price)
    else:
        hull = next((c for c in D.BOT_SETTLES if c in new and _price(c) < _price(b.hull) and _in_time(s, c, left)), s.cls)
    _choose(g, s, hull)


def _price(item: str) -> int:
    return (D.CLASSES.get(item) or D.WEAPONS[item])["price"]


def _left(s, item: str) -> int:
    """What is left to pay for it."""
    return _price(item) - s.paid.get(item, 0)


def _in_time(s, item: str, left: float) -> bool:
    """It could still pay for this hull or gun and then fly it for five minutes."""
    return s.gold + D.BOT_INCOME * max(0.0, left - D.BOT_FLIES) >= _left(s, item)


def _wants_needle(s) -> bool:
    return D.START_CLASS not in s.upgraded


def _wants_gun(s) -> bool:
    return s.cls != D.START_CLASS and s.cls not in s.upgraded


def _capturing(s, on_deck: bool) -> bool:
    c = s.station["c"] if s.station else None
    return bool(on_deck and c and c[0] == s.team and c[1] > 0)


def _allowed(g, s, cls: str) -> bool:
    """Room for one more of this hull in the team: teammates tell each other what they fly and what they save for."""
    first, same, light = s.team * g.per_team, 0, cls in D.BOT_LIGHT
    for m in g.ships[first:first + g.per_team]:
        if m is s:
            continue
        goal = m.brain.hull if m.bot else m.cls
        same += goal == cls or cls != D.START_CLASS and m.cls == cls
        light = light or (goal or m.cls) in D.BOT_LIGHT
    return light and same < (1 if g.per_team >= D.BOT_ONE_OF_EACH else D.BOT_MOST.get(cls, 2))


def _worth(g, s, cls: str) -> float:
    """What a hull is worth to its team now, from what this seat has seen: against the enemy ships it met, against or on the
    station, and less for every teammate with the same one."""
    b, up = s.brain, int(cls in s.upgraded)
    v = sum(DUELS[cls, up, *o] for o in b.foes.values()) / len(b.foes) if b.foes else DUELS[cls, up, D.START_CLASS, 0]
    look = s.station
    if look and look["b"]:
        v += D.BOT_NEEDS * (HOLDING if look["o"] == s.team else BREAKING)[cls, up]
    first = s.team * g.per_team
    return v - D.BOT_SAME_HULL * sum(m is not s and (m.brain.hull if m.bot and m.brain.hull else m.cls) == cls
                                     for m in g.ships[first:first + g.per_team])


def _look(g, s, b) -> list:
    """What is on its screen: (distance, ship) of every enemy it could shoot, and all of them into its memory. (The shared
    table has the view's margin too: that is not for a bot.)"""
    _, _, hw, hh = g.box_of(s)
    out = []
    for i, dx, dy in g.near()[s.i]:
        if abs(dx) <= hw and abs(dy) <= hh:
            o = g.ships[i]
            b.memory.saw((i, o.life), g.t, o.x, o.y, o.vx, o.vy)
            b.foes[i] = o.cls, int(o.cls in o.upgraded)
            if g.target_ok(o, s.team) and not g.protected(o):
                out.append((math.hypot(dx, dy), o))
    b.memory.prune(g.t)
    out.sort(key=lambda e: (e[0], e[1].i))
    return out


def _mates(g, s) -> list:
    first = s.team * g.per_team
    return [m for m in g.ships[first:first + g.per_team] if m is not s and m.state == "flying" and m.ring is None]


def _off(s, x: float, y: float) -> float:
    return math.hypot(diff(s.x, x), diff(s.y, y))


def _level(o) -> int:
    """How damaged a ship looks, 1..4: all a player can see of its health."""
    return math.ceil(4 * o.hull / o.hull_max)


def _nearly_theirs(s) -> bool:
    c = s.station["c"] if s.station else None
    return bool(c and c[0] not in (-1, s.team) and c[1] > D.CAPTURE * 0.6)


def _retreat(g, s, b, ours: bool, on_deck: bool, foes: int) -> None:
    share = s.hull / s.hull_max
    if b.home:
        b.home = share < 0.9
        return
    careful = _skirmishes(g, s)
    sheltered = ours and on_deck and not careful
    limit = (D.BOT_LIGHT_BREAKS_OFF if careful or s.cls == "interceptor" else 0.66) if foes and not sheltered else 0.4
    c = s.station["c"] if s.station else (-1, 0.0, 0)
    if on_deck and c[0] == s.team and c[1] > 3.0:  # it is coming their way: worth more than one ship
        limit = 0.35 if c[1] < D.CAPTURE * 0.6 else 0.12
    if on_deck and not foes:  # nobody left to fight on it: sit out the capture first, repair after
        limit = 0.0 if ours or s.station and s.station["o"] == -1 else limit
    b.home = share < limit and not (sheltered and foes)  # under the station's cover the way home is the worse place


def _pick_foe(g, s, b, seen: list, reach: float, ours: bool, open_: bool) -> None:
    best, score = None, 1e9
    for d, o in seen:
        if d > reach * 1.35:
            continue
        v = d + 70 * _level(o)  # near and damaged first
        if open_ and _off(o, SX, SY) <= D.DECK_R + 20:
            v -= 150  # whoever sits on the open station
        if b.foe == o.i:
            v -= 60
        v += CROWDED * max(0, _shooting(g, s, o) - 1)  # two on one is enough: the rest take somebody else
        if v < score:
            best, score = o.i, v
    if best != b.foe:
        b.foe, b.spotted = best, g.t


def _shooting(g, s, o) -> int:
    """How many of its bot teammates are on that ship already, of those it has on its own screen."""
    _, _, hw, hh = g.box_of(s)
    first = s.team * g.per_team
    return sum(1 for m in g.ships[first:first + g.per_team] if m is not s and m.state == "flying" and m.brain.foe == o.i
               and abs(diff(s.x, m.x)) <= hw and abs(diff(s.y, m.y)) <= hh)


def _skirmishes(g, s) -> bool:
    """A light ship that has met a big one: their blasts reach whoever sits still, on a deck too."""
    return bool(g.on["hulls"]) and s.cls in D.BOT_LIGHT and any(c in D.BOT_HEAVY for c, _ in s.brain.foes.values())


def _crew(g, s) -> list:
    """Who a bot counts on: its team's bots. Someone who flies for themselves may never come to a meeting place, so nobody waits
    for them. In teams of three everybody counts: two on their own only feed the threes they meet (measured)."""
    return [m for m in g.ships[s.team * g.per_team:(s.team + 1) * g.per_team] if m.bot or g.per_team <= 3]


def _outnumbered(g, s, b, near: int) -> bool:
    """On its way to the station, and it remembers more enemies there than friends, itself included: of all teams, or with
    the other hulls on of the largest one (they fight each other too)."""
    there = [0] * g.nteams
    for (i, _), m in b.memory.seen.items():
        if g.t - m["t"] < 3.0 and math.hypot(diff(m["x"], SX), diff(m["y"], SY)) < NEAR_STATION:
            there[g.ships[i].team] += 1
    foes = max(there) if g.on["hulls"] else sum(there)
    return _off(s, SX, SY) > D.DECK_R + 60 and foes > near


def _on_deck(s, b, t: float) -> tuple:
    """A spot on the deck, a new one all the time: a ship lying still there is an easy target."""
    if t >= b.spot_at:
        a, r = s.rng.random() * math.tau, s.rng.uniform(30, 115)
        b.spot = norm(SX + r * math.cos(a)), norm(SY + r * math.sin(a))
        b.spot_at = t + (s.rng.uniform(0.6, 1.2) if b.foe is not None else s.rng.uniform(2.5, 5.0))
    return b.spot


def _circle(g, s, b, reach: float) -> tuple:
    """Round the ship it fights, at a good distance for its gun. A beam needs no lead: from nearly as far as it reaches."""
    o, w = g.ships[b.foe], D.WEAPONS[s.gun]
    r, part = (min(reach, w["range"]), D.BOT_BEAM_RING) if w["kind"] == "beam" else (reach, 0.62)
    a = math.atan2(diff(o.y, s.y), diff(o.x, s.x)) + 0.7 * b.side
    return norm(o.x + math.cos(a) * r * part), norm(o.y + math.sin(a) * r * part)


def _take(g, s, b, mates: list, reach: float) -> None:
    """An open station: whoever holds the deck alone for 15 s has it. Go in when nobody is there or with enough friends;
    two or three against five only feeds them."""
    there = [0] * g.nteams
    for (i, _), m in b.memory.seen.items():
        if g.t - m["t"] < 3.0 and math.hypot(diff(m["x"], SX), diff(m["y"], SY)) < D.DECK_R + 170:
            there[g.ships[i].team] += 1
    foes = max(there)  # the strongest team there
    crowd = sum(1 for n in there if n) > 1  # others are fighting over it: let them, and take what is left
    c = s.station["c"] if s.station else (-1, 0.0, 0)
    ours = c[0] == s.team and c[1] > 1.5
    if b.job == "break":
        b.commit = g.t + 9.0
    # (friends count where they are now: nobody goes in alone because the others are still on their way)
    here = _off(s, SX, SY)
    friends = 1 + sum(1 for m in mates if _off(m, SX, SY) < max(here + 130, D.DECK_R + 60))
    hurry = _nearly_theirs(s) and friends >= foes
    rx, ry = _rally(g, s, OPEN_RALLY)
    if b.push:
        if (foes > friends or foes == friends and here > D.DECK_R + 90) and g.t > 12.0 and not hurry and not ours and g.t > b.commit:
            _beaten(g, s, b)  # losing it: out, and in again together
            b.push, b.wait = False, None
    else:
        if b.wait is None and _off(s, rx, ry) < 220:
            b.wait = g.t
        gathered = 1 + sum(_off(m, rx, ry) < 330 or _off(m, SX, SY) < OPEN_RALLY for m in mates)
        waited = g.t - b.wait if b.wait is not None else 0.0
        if g.t < 12.0 or ours or hurry or b.wait is not None and gathered >= max(2, math.ceil(0.67 * len(_crew(g, s)))) or \
                waited > 12.0 or here < 520 and friends > foes:
            if g.t < b.rest and not (ours or hurry):
                b.job, b.goal = "regroup", (rx, ry)
                return
            b.push, b.wait = True, None
    if b.push:
        if crowd and not (g.t < b.commit or hurry or ours or g.t < 12.0):
            b.job, b.goal = "clear", _rally(g, s, 560.0) if b.foe is None else _circle(g, s, b, reach * 1.25)
        elif b.foe is not None and foes and not (g.t < b.commit or hurry or ours or friends > foes + 1 or g.t < 12.0):
            b.job, b.goal = "clear", _circle(g, s, b, reach * 1.25)  # shoot them off it from a distance first
        else:
            b.job, b.goal = "sit", _on_deck(s, b, g.t)
        return
    b.job = "regroup"
    b.goal = _circle(g, s, b, reach * 1.3) if b.foe is not None and _off(s, rx, ry) < 260 else (rx, ry)


def _outpost(g, s) -> tuple:
    """On the way from the station to an enemy's dock, one spot each."""
    foes = [d for t, d in enumerate(g.docks) if t != s.team]
    x, y = foes[s.place % len(foes)]
    a = math.atan2(diff(SY, y), diff(SX, x)) + (s.place - g.per_team + 1) * 0.35
    return norm(SX + 520 * math.cos(a)), norm(SY + 520 * math.sin(a))


def _beaten(g, s, b) -> None:
    b.rest = max(b.rest, g.t + s.rng.uniform(6.0, 11.0) * min(2, g.nteams - 1))


def _rally(g, s, r: float = D.STATION_R + D.ARM_GUN["range"] + 40) -> tuple:
    """Where a team gathers: between its dock and the station, out of the arm guns' reach."""
    x, y = g.docks[s.team]
    a = math.atan2(diff(SY, y), diff(SX, x)) + (s.place - (g.per_team - 1) / 2) * 0.13
    return norm(SX + r * math.cos(a)), norm(SY + r * math.sin(a))


def _attack(g, s, b, look: dict, mates: list, near: int, reach: float) -> None:
    here = _off(s, SX, SY)
    if not b.push:
        rx, ry = _rally(g, s)
        gathered = 1 + sum(_off(m, rx, ry) < 380 or _off(m, SX, SY) < NEAR_STATION for m in mates)
        if b.wait is None and _off(s, rx, ry) < 200:
            b.wait = g.t
        waited = g.t - b.wait if b.wait is not None else 0.0
        enough = max(2, math.ceil(0.8 * len(_crew(g, s))))
        rested = g.t >= b.rest
        weak = sum(1 for a in look["a"] if a) <= 1  # nearly broken: now or never
        if here < NEAR_STATION + 150 and (weak or rested and gathered >= enough) or \
                waited > 9.0 and gathered * 2 >= max(2, len(_crew(g, s))):
            b.push = True
        else:
            b.job = "gather"
            b.goal = _circle(g, s, b, reach) if b.foe is not None and _off(s, rx, ry) < 260 else (rx, ry)
            return
    if near < 2 and here > D.DECK_R + 100 and sum(look["a"]) > 8 and s.hull < 0.7 * s.hull_max:
        b.push, b.wait = False, None  # alone against a strong station: back to the others
    b.job = "break"
    arms = [i for i, a in enumerate(look["a"]) if a]
    spots = [(SX + AXES[i][0] * D.ARM_TO, SY + AXES[i][1] * D.ARM_TO) for i in arms] or [(SX, SY)]
    b.aim_at = ax, ay = min(spots, key=lambda p: _off(s, *p))
    foe = g.ships[b.foe] if b.foe is not None else None
    if foe is not None and (_off(foe, SX, SY) <= D.DECK_R or _off(s, foe.x, foe.y) > 260):
        b.foe = None  # whoever sits under its cover, or is far: the station itself is what counts
    # from the far end of the gun's reach, sideways all the time; the arm guns reach 320
    a = math.atan2(diff(ay, s.y), diff(ax, s.x)) + 0.45 * b.side
    r = min(reach * 0.88, reach - 20)
    b.goal, b.stop = (norm(ax + r * math.cos(a)), norm(ay + r * math.sin(a))), False


def drive(g, s) -> None:
    b = s.brain
    if s.state == "dead" or b.goal is None:
        s.mx = s.my = 0.0
        s.fire = False
        return
    # steer: thrust along the difference between the speed it wants and the speed it has
    gx, gy = diff(s.x, b.goal[0]), diff(s.y, b.goal[1])
    d = math.hypot(gx, gy) or 1.0
    want = min(s.top, math.sqrt(s.thrust * d)) if b.stop else min(s.top, 120 + 2 * d)
    dvx, dvy = gx / d * want - s.vx, gy / d * want - s.vy
    if b.foe is not None and b.job in ("home", "gather", "regroup"):  # in flight past an enemy: weave
        dvx, dvy = dvx - gy / d * 110 * b.side, dvy + gx / d * 110 * b.side
    n = math.hypot(dvx, dvy)
    if n < 25 and s.state != "docked" or s.state == "docked" and s.hull < s.hull_max:
        s.mx = s.my = 0.0
    else:
        s.mx, s.my = dvx / (n or 1.0), dvy / (n or 1.0)
    _aim(g, s, b)


def _aim(g, s, b) -> None:
    w = D.WEAPONS[s.gun]
    s.fire = False
    if s.state == "docked":
        s.aim = math.atan2(diff(s.y, b.goal[1]), diff(s.x, b.goal[0]))
        return
    foe = g.ships[b.foe] if b.foe is not None else None
    if foe is not None and g.target_ok(foe, s.team):
        tx, ty = diff(s.x, foe.x), diff(s.y, foe.y)
        t = M.flight_time(s.gun, math.hypot(tx, ty)) * D.BOT_SKILL[g.skill]["lead"]
        tx, ty = tx + foe.vx * t, ty + foe.vy * t
        size = foe.r
        waiting = g.t - b.spotted < D.BOT_SKILL[g.skill]["react"]
    elif b.aim_at is not None:
        tx, ty = diff(s.x, b.aim_at[0]), diff(s.y, b.aim_at[1])
        size, waiting = D.ARM_HALF, False
    else:
        s.aim = math.atan2(s.vy, s.vx) if s.vx or s.vy else s.aim
        return
    d = math.hypot(tx, ty)
    s.aim, s.dist = math.atan2(ty, tx) + b.err, d
    near = d <= w["range"] + size and not waiting and s.ring is None
    if "charge" in w:  # hold until it is full, let go when something is in reach
        s.fire = not (near and s.charge >= w["charge"] - 1e-9)
        return
    s.fire = near
    if w.get("remote") and foe is not None:  # set it off next to the ship it was meant for
        for shot in g.shots:
            if shot.who == s.who and math.hypot(diff(shot.x, foe.x), diff(shot.y, foe.y)) < w["blast"] * 0.5 + foe.r:
                s.click_at = g.t
                break
