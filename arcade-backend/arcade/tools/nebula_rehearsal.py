"""The arcade backend for Nexin Nebula's browser scripts (arcade-frontend/scripts/nebula-stack.mjs), on this machine only:
`daphne arcade.tools.nebula_rehearsal:application`. The real server, plus

    NEBULA_LEDGER      a file with what each person's ship should hold (`Ledger`), written a few times a second
    NEBULA_HULLS       the hulls that are on, e.g. "dreadnought"; "all"; empty = as released
    NEBULA_RICH        so many times the gold a second, so a script needn't wait ten minutes for a hull
    NEBULA_ENDS        a match to 20 kills is won after this many seconds, for rematches (others go on)
    EEN_NO_PLAY        Een ends without a winner after this many seconds without a card
    NEBULA_PAY_TWICE   breaks it on purpose: coming back pays your gold again (the script must fail then)

Nothing the live server loads imports this."""
import json
import os

from arcade.games import een, nebula, nebula_data as D, nebula_math as M


class Ledger:
    """What every ship should hold, kept apart from the game's own purse: its income, each payment, half gone at a death,
    what it spent. And how many payments its kills, assists, captures and broken parts were worth, against how many came:
    gold given twice shows in one or the other."""

    def __init__(self, g):
        self.g, self.gold, self.paid, self.breaks, self.start = g, {}, {}, {}, {}
        self._wrap()

    def _done(self, s) -> int:
        return s.kills + s.assists + s.captures + self.breaks.get(s.who, 0)

    def meet(self) -> None:
        for s in self.g.ships:
            if s.who not in self.gold:
                self.gold[s.who], self.paid[s.who], self.start[s.who] = s.gold, 0, self._done(s)

    def of(self, s) -> dict:
        self.meet()
        return {"gold": s.gold, "should": self.gold[s.who], "payments": self.paid[s.who], "earned": self._done(s) - self.start[s.who],
                "ship": s.i, "cls": s.cls, "gun": s.gun, "st": s.state, "deaths": s.deaths, "in": dict(s.paid), "t": self.g.t,
                "x": s.x, "y": s.y, "vx": s.vx, "vy": s.vy, "aim": s.aim, "life": s.life}

    def _wrap(self) -> None:
        g, step, pay, die, buy, part, damage, leave = self.g, self.g.step, self.g._pay, self.g._die, self.g.buy, self.g.pay, self.g.station.damage, self.g._leave

        def _step(dt):
            self.meet()
            over = bool(g.result)
            step(dt)
            if g.garage and g.opened and not over:  # no pay while the docks are shut
                for s in g.ships:
                    hold = D.HOLD_INCOME if g.station.holder == s.team else 0.0
                    self.gold[s.who] += (D.INCOME + hold + M.behind_gold(g.score, s.team, g.on["hulls"])) * dt

        def _pay(s, gold):
            self.meet()
            pay(s, gold)
            self.gold[s.who] += gold
            self.paid[s.who] += 1

        def _die(s):
            self.meet()
            die(s)
            self.gold[s.who] *= D.DEATH_KEEP

        def _leave(s):
            self.meet()
            rec, deaths, state, hit = s.who, s.deaths, s.state, s.left_at - s.hit_at
            pid = s.pid
            leave(s)
            died = g.saved[pid]["deaths"] - deaths
            assert died == (state == "flying" and hit <= D.KILL_CREDIT)
            self.gold[rec] *= D.DEATH_KEEP ** died  # gone within seconds of a hit
            self.meet()

        def spends(act):
            def inner(s, item):
                self.meet()
                had, ok = s.gold, act(s, item)
                self.gold[s.who] -= had - s.gold
                return ok
            return inner

        def _damage(*a):
            broke = damage(*a)
            for who in broke or ():
                self.breaks[who] = self.breaks.get(who, 0) + 1
            return broke

        inside = []  # paying in the last of it buys the item: count that once

        def once(act):
            def inner(s, item):
                if inside:
                    return act(s, item)
                inside.append(1)
                try:
                    return spends(act)(s, item)
                finally:
                    inside.pop()
            return inner

        g.step, g._pay, g._die, g.buy, g.pay, g.station.damage, g._leave = \
            _step, _pay, _die, once(buy), once(part), _damage, _leave


def hulls_from(text: str):
    return True if text == "all" else tuple(c for c in text.split(",") if c in D.CLASSES)


def install(env=os.environ) -> None:
    if env.get("NEBULA_HULLS"):
        D.SWITCHES["hulls"] = hulls_from(env["NEBULA_HULLS"])
    D.INCOME *= float(env.get("NEBULA_RICH") or 1)
    een.NO_PLAY_SECONDS = float(env.get("EEN_NO_PLAY") or een.NO_PLAY_SECONDS)
    ends = float(env.get("NEBULA_ENDS") or 0)
    path, init, back = env.get("NEBULA_LEDGER"), nebula.Game.__init__, nebula.Game._sit

    def _init(g, *a, **k):
        init(g, *a, **k)
        book, step = Ledger(g), g.step

        def _step(dt):
            step(dt)
            if ends and g.t >= ends and g.kill_limit == 20:
                g.score[0] = 20
            if path and g.tick % 6 == 0:
                with open(path + ".new", "w") as f:
                    json.dump({"fleet": [s.cls for s in g.ships], **{g.names.get(s.pid, s.pid): book.of(s) for s in g.ships if s.pid}}, f)
                os.replace(path + ".new", path)
        g.step = _step

    def _back(g, s, pid, rec=None):
        back(g, s, pid, rec)
        if rec:
            s.gold *= 2

    nebula.Game.__init__ = _init
    if env.get("NEBULA_PAY_TWICE"):
        nebula.Game._sit = _back


if os.environ.get("NEBULA_REHEARSAL"):
    from config.asgi import application  # noqa: F401

    install()
