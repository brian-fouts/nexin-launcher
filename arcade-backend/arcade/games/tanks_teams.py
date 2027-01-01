"""Nexin Tanks: a city's people (docs/arcade/nexin-tanks.md "Roles"): who is mayor, who asks to join, who may not ask again.
Only the rules: the game tells it who is in a tank, and does what it answers."""
from . import tanks_data as D


class Member:
    """What the mayor rules need to know of somebody: `since` = their place in the order of joining."""
    __slots__ = ("n", "bot", "since", "in_tank", "here", "orb")

    def __init__(self, n, bot, since, in_tank, here, orb=False):
        self.n, self.bot, self.since, self.in_tank, self.here, self.orb = n, bot, since, in_tank, here, orb


def next_mayor(members, mayor, successor):
    """Who is mayor now, or None: nobody is in a tank, so the team has lost. People come before bots, connected people before
    those whose page is gone, a bot with the orb last (it is on its way out); the mayor stays unless somebody of a better kind is there; then the named successor, then
    whoever joined first."""
    can = [m for m in members if m.in_tank]
    if not can:
        return None
    kind = {m.n: (3 if m.orb else 2) if m.bot else 0 if m.here else 1 for m in can}
    best = min(kind.values())
    first = [m for m in can if kind[m.n] == best]
    for n in (mayor, successor):
        if any(m.n == n for m in first):
            return n
    return min(first, key=lambda m: m.since).n


class Team:
    def __init__(self, team, mayor):
        self.team, self.mayor = team, mayor
        self.successor = None
        self.bots_ok = True  # the mayor's "Bots may join"
        self.asks: list = []  # [n, since when], oldest first
        self.no: dict = {}  # n -> until when they can't ask

    # ---------------------------------------------------------------- the mayor
    def settle(self, members):
        """Looks again who is mayor. True: it changed. The team has lost when `mayor` is None afterwards."""
        if self.successor is not None and not any(m.n == self.successor for m in members):
            self.successor = None
        was, self.mayor = self.mayor, next_mayor(members, self.mayor, self.successor)
        if self.mayor != was:
            self.successor = None
            if self.mayor is not None and next(m for m in members if m.n == self.mayor).bot:
                self.name_person(members)
            return True
        if self.mayor is not None and next(m for m in members if m.n == self.mayor).bot:
            self.name_person(members)
        return False

    def name_person(self, members):
        """A bot mayor names the person who has been here longest, whenever there is one."""
        people = [m for m in members if not m.bot]
        if people and self.successor is None:
            self.successor = min(people, key=lambda m: m.since).n

    def name(self, by, n, members):
        """The mayor names a successor (None: nobody). Only a person on the team, not themselves."""
        if by != self.mayor or n is not None and not any(m.n == n and not m.bot and n != by for m in members):
            return False
        self.successor = n
        return True

    def may_fire(self, by, n, members):
        return by == self.mayor and n != by and any(m.n == n for m in members)

    # ---------------------------------------------------------------- joining
    def ask(self, n, now, size):
        """Somebody in the main menu asks to join: why not, or None when it is on its way."""
        if size >= D.PER_CITY:
            return "full"
        if self.no.get(n, 0) > now:
            return "wait"
        if not any(a[0] == n for a in self.asks):
            self.asks.append([n, now])
        return None

    def forget(self, n):
        self.asks = [a for a in self.asks if a[0] != n]

    def refuse(self, n, now):
        """Declined or fired: they can't ask here again for a while."""
        self.forget(n)
        self.no[n] = now + D.ASK_AGAIN

    def answer(self, by, n, yes, now, size):
        """The mayor answers a request. True: they join."""
        if by != self.mayor or not any(a[0] == n for a in self.asks):
            return False
        if not yes:
            self.refuse(n, now)
            return False
        if size >= D.PER_CITY:
            return False
        self.forget(n)
        return True

    def tidy(self, now):
        """Requests nobody answered end by themselves; they were never a yes. Who asked: a list of n."""
        old = [a[0] for a in self.asks if now - a[1] >= D.REQUEST_SECONDS]
        for n in old:
            self.forget(n)
        self.no = {n: t for n, t in self.no.items() if t > now}
        return old
