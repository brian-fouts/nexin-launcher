"""Bling My Grunt: free-for-all base wars (docs/games/bling-my-grunt.md). Your Garage pumps out grunts; you never
micro them, you point them (rally) and you BLING them: every upgrade (sword, helmet, shield, boots, wings, gold chain)
shows up on every grunt you own, live. Kills pay for more bling; pimped grunts are worth more when they die. Smash
enemy Garages; last Garage standing wins. A big neutral Bouncer in the middle pays a fortune to whoever drops him."""
import math

from gamekit.base import BaseGame, clamp, dist, num, r1

TICK = 20
SIZE = 1800
C = SIZE / 2
RING = 690
GARAGE_HP, GARAGE_R = 2500, 46
TURRET = dict(dmg=18, range=210, cd=1.0)
GRUNT = dict(hp=100, dmg=10, speed=70, range=22, cd=1.0)
AGGRO = 150
START_GOLD = 120
GEAR = {  # slot: (base cost, label, what one level does)
    "weapon": (40, "Sword", "+5 damage"),
    "helm": (35, "Helmet", "+20 health"),
    "shield": (45, "Shield", "-8% damage taken"),
    "boots": (30, "Boots", "+10 speed"),
    "wings": (60, "Wings", "+12% attack speed"),
    "bling": (50, "Gold Chain", "+30% bounty, +5% crits"),
    "food": (50, "Garage: More Grunts", "+3 max grunts"),
    "rate": (55, "Garage: Faster Spawns", "-0.5 s per grunt"),
}
MAX_LEVEL = 5
FOOD0, RATE0 = 8, 4.0
BOSS = dict(hp=3200, dmg=45, range=60, cd=1.4, regen=8, bounty=300, respawn=60)


def cost(slot, level):
    return int(GEAR[slot][0] * 1.6 ** level)


class Game(BaseGame):
    TICK = TICK
    SEND_EVERY = 2
    MAX_BOTS = 7

    def __init__(self, settings, rng=None):
        super().__init__(settings, rng)
        self.time_limit = 60 * float(self.settings.get("time_limit", 20) or 20)
        self.p: dict = {}  # pid -> player
        self.units: dict = {}
        self.nid = 0
        self.boss = {"x": C, "y": C, "hp": BOSS["hp"], "alive": True, "cd": 0.0, "respawn": 0.0, "tgt": None}
        self.started = False

    # ---------------------------------------------------------------- players
    def add_player(self, pid, name):
        if pid in self.p:
            return True
        if len(self.p) >= 8 or self.started:  # bases are placed at the start; late arrivals watch
            return False
        self.p[pid] = {"color": len(self.p), "gold": START_GOLD, "lv": {k: 0 for k in GEAR}, "alive": True,
                       "x": 0.0, "y": 0.0, "hp": GARAGE_HP, "spawn": 1.0, "rally": None, "kills": 0,
                       "cd": 0.0, "ai": 0.0, "place": None}
        self.names[pid] = name
        return True

    def begin(self):
        self.started = True
        n = len(self.p)
        for i, (pid, p) in enumerate(self.p.items()):
            a = -math.pi / 2 + 2 * math.pi * i / max(n, 1)
            p["x"], p["y"] = C + math.cos(a) * RING, C + math.sin(a) * RING
            p["rally"] = (C + math.cos(a) * (RING - 170), C + math.sin(a) * (RING - 170))

    def command(self, pid, msg):
        p = self.p.get(pid)
        if not p or not p["alive"]:
            return
        act = msg.get("act")
        if act == "rally":
            p["rally"] = (num(msg.get("x"), C, 0, SIZE), num(msg.get("y"), C, 0, SIZE))
        elif act == "buy":
            self.buy(pid, str(msg.get("slot")))

    def buy(self, pid, slot) -> bool:
        p = self.p[pid]
        if slot not in GEAR or p["lv"][slot] >= MAX_LEVEL:
            return False
        c = cost(slot, p["lv"][slot])
        if p["gold"] < c:
            return False
        p["gold"] -= c
        p["lv"][slot] += 1
        self.emit("bling", who=self.names[pid], slot=slot, lv=p["lv"][slot], c=p["color"])
        return True

    # ---------------------------------------------------------------- stats from bling
    def stats(self, pid):
        lv = self.p[pid]["lv"]
        return {"hp": GRUNT["hp"] + 20 * lv["helm"], "dmg": GRUNT["dmg"] + 5 * lv["weapon"],
                "speed": GRUNT["speed"] + 10 * lv["boots"], "cd": GRUNT["cd"] / (1 + 0.12 * lv["wings"]),
                "armor": 0.08 * lv["shield"], "crit": 0.05 * lv["bling"]}

    def food(self, pid):
        return FOOD0 + 3 * self.p[pid]["lv"]["food"]

    def rate(self, pid):
        return RATE0 - 0.5 * self.p[pid]["lv"]["rate"]

    def worth(self, pid):
        return sum(v for k, v in self.p[pid]["lv"].items() if k not in ("food", "rate"))

    # ---------------------------------------------------------------- simulation
    def step(self, dt):
        if self.result:
            return
        self.t += dt
        for pid in self.bots:
            if self.p[pid]["alive"]:
                self._bot(pid, dt)
        counts: dict = {}
        for u in self.units.values():
            counts[u["o"]] = counts.get(u["o"], 0) + 1
        for pid, p in self.p.items():
            if not p["alive"]:
                continue
            p["spawn"] -= dt
            if p["spawn"] <= 0:
                p["spawn"] = self.rate(pid)
                if counts.get(pid, 0) < self.food(pid):
                    self._spawn(pid)
            p["cd"] -= dt
            if p["cd"] <= 0:
                tgt = self._nearest(pid, p["x"], p["y"], TURRET["range"])
                if tgt:
                    p["cd"] = TURRET["cd"]
                    self.emit("shot", x=p["x"], y=p["y"], x2=tgt["x"], y2=tgt["y"])
                    self._hurt(tgt, TURRET["dmg"], pid)
        self._units(dt)
        self._boss(dt)
        alive = [q for q, p in self.p.items() if p["alive"]]
        if len(self.p) > 1 and len(alive) == 1:
            self.result = f"{self.names[alive[0]]} won (last Garage standing)"
        elif len(self.p) == 1 and not alive:
            self.result = "the Bouncer won"
        elif self.t >= self.time_limit:
            top = max(alive or list(self.p), key=lambda q: self.p[q]["kills"])
            self.result = f"{self.names[top]} won on time ({self.p[top]['kills']} kills)"

    def _spawn(self, pid):
        p = self.p[pid]
        self.nid += 1
        st = self.stats(pid)
        a = math.atan2(C - p["y"], C - p["x"]) + self.rng.uniform(-0.6, 0.6)
        self.units[self.nid] = {"id": self.nid, "o": pid, "x": p["x"] + math.cos(a) * (GARAGE_R + 10),
                                "y": p["y"] + math.sin(a) * (GARAGE_R + 10), "hp": st["hp"], "cd": 0.0,
                                "tgt": None, "re": 0.0, "f": a}

    def _nearest(self, pid, x, y, rng):
        best, bd = None, rng
        for u in self.units.values():
            if u["o"] != pid:
                d = dist(x, y, u["x"], u["y"])
                if d < bd:
                    best, bd = u, d
        return best

    def _find(self, u):
        """Nearest enemy grunt, Garage or the Bouncer within aggro."""
        best, bd = None, AGGRO
        for v in self.units.values():
            if v["o"] != u["o"]:
                d = abs(v["x"] - u["x"]) + abs(v["y"] - u["y"])
                if d < bd * 1.4 and dist(u["x"], u["y"], v["x"], v["y"]) < bd:
                    best, bd = ("u", v["id"]), dist(u["x"], u["y"], v["x"], v["y"])
        for q, p in self.p.items():
            if q != u["o"] and p["alive"]:
                d = dist(u["x"], u["y"], p["x"], p["y"]) - GARAGE_R
                if d < bd:
                    best, bd = ("g", q), d
        b = self.boss
        if b["alive"] and dist(u["x"], u["y"], b["x"], b["y"]) - 30 < bd:
            best = ("boss", None)
        return best

    def _pos(self, tgt):
        kind, ref = tgt
        if kind == "u":
            v = self.units.get(ref)
            return (v["x"], v["y"], 9) if v else None
        if kind == "g":
            p = self.p.get(ref)
            return (p["x"], p["y"], GARAGE_R) if p and p["alive"] else None
        return (self.boss["x"], self.boss["y"], 30) if self.boss["alive"] else None

    def _units(self, dt):
        cache: dict = {}
        for u in list(self.units.values()):
            if u["id"] not in self.units:
                continue
            o = u["o"]
            st = cache.get(o) or cache.setdefault(o, self.stats(o))
            u["cd"] = max(0.0, u["cd"] - dt)
            u["re"] -= dt
            if u["re"] <= 0 or u["tgt"] is None or self._pos(u["tgt"]) is None:
                u["tgt"] = self._find(u)
                u["re"] = 0.4 + self.rng.random() * 0.3
            pos = self._pos(u["tgt"]) if u["tgt"] else None
            if pos is not None:
                tx, ty, rad = pos
                d = dist(u["x"], u["y"], tx, ty)
                if d - rad <= GRUNT["range"]:
                    u["f"] = math.atan2(ty - u["y"], tx - u["x"])
                    if u["cd"] <= 0:
                        u["cd"] = st["cd"]
                        crit = self.rng.random() < st["crit"]
                        self._strike(u, st["dmg"] * (2 if crit else 1), crit)
                    continue
            else:
                rx, ry = self.p[o]["rally"] or (C, C)
                tx, ty = rx + (u["id"] % 7 - 3) * 12, ry + (u["id"] % 5 - 2) * 12
                d = dist(u["x"], u["y"], tx, ty)
                if d < 6:
                    continue
            u["f"] = math.atan2(ty - u["y"], tx - u["x"])
            sp = st["speed"] * dt
            u["x"] = clamp(u["x"] + math.cos(u["f"]) * sp, 10, SIZE - 10)
            u["y"] = clamp(u["y"] + math.sin(u["f"]) * sp, 10, SIZE - 10)

    def _strike(self, u, dmg, crit):
        kind, ref = u["tgt"]
        if crit:
            self.emit("crit", x=u["x"], y=u["y"])
        if kind == "u":
            v = self.units.get(ref)
            if v:
                self._hurt(v, dmg, u["o"])
        elif kind == "g":
            p = self.p.get(ref)
            if p and p["alive"]:
                p["hp"] -= dmg
                if p["hp"] <= 0:
                    self._eliminate(ref, u["o"])
        else:
            b = self.boss
            b["hp"] -= dmg
            b["tgt"] = u["o"]
            if b["hp"] <= 0 and b["alive"]:
                b["alive"], b["respawn"] = False, BOSS["respawn"]
                self.p[u["o"]]["gold"] += BOSS["bounty"]
                self.p[u["o"]]["kills"] += 5
                self.emit("boss_down", who=self.names[u["o"]])

    def _hurt(self, v, dmg, by):
        st = self.stats(v["o"])
        v["hp"] -= dmg * (1 - st["armor"])
        if v["hp"] <= 0 and v["id"] in self.units:
            del self.units[v["id"]]
            self.emit("die", x=v["x"], y=v["y"])
            if by in self.p:
                bling = self.p[by]["lv"]["bling"]
                self.p[by]["gold"] += int((5 + 2 * self.worth(v["o"])) * (1 + 0.3 * bling))
                self.p[by]["kills"] += 1

    def _eliminate(self, pid, by):
        p = self.p[pid]
        p["alive"], p["hp"] = False, 0
        for u in [u for u in self.units.values() if u["o"] == pid]:
            del self.units[u["id"]]
        if by in self.p:
            self.p[by]["gold"] += 200
        self.emit("garage_down", x=p["x"], y=p["y"], who=self.names[pid], by=self.names.get(by, ""))

    def _boss(self, dt):
        b = self.boss
        if not b["alive"]:
            b["respawn"] -= dt
            if b["respawn"] <= 0:
                b.update(alive=True, hp=BOSS["hp"], tgt=None)
                self.emit("boss_up")
            return
        b["hp"] = min(BOSS["hp"], b["hp"] + BOSS["regen"] * dt)
        b["cd"] -= dt
        if b["cd"] <= 0:
            near = [u for u in self.units.values() if dist(u["x"], u["y"], b["x"], b["y"]) < BOSS["range"] + 20]
            if near:
                b["cd"] = BOSS["cd"]
                self.emit("slam", x=b["x"], y=b["y"])
                for u in near:  # a slam hits everyone around him
                    self._hurt(u, BOSS["dmg"], None)

    # ---------------------------------------------------------------- bots
    def _bot(self, pid, dt):
        p = self.p[pid]
        p["ai"] -= dt
        if p["ai"] > 0:
            return
        p["ai"] = self.rng.uniform(2.0, 4.0)
        # shop: favour weapon/helm, keep growing the army
        prefs = ["weapon", "helm", "food", "shield", "rate", "wings", "boots", "bling", "weapon", "helm"]
        self.rng.shuffle(prefs)
        for slot in prefs:
            if p["lv"][slot] < MAX_LEVEL and p["gold"] >= cost(slot, p["lv"][slot]):
                self.buy(pid, slot)
                break
        mine = sum(1 for u in self.units.values() if u["o"] == pid)
        enemies = [(q, e) for q, e in self.p.items() if q != pid and e["alive"]]
        if not enemies:
            return
        under_attack = any(u["o"] != pid and dist(u["x"], u["y"], p["x"], p["y"]) < 260 for u in self.units.values())
        if under_attack:
            p["rally"] = (p["x"] + (C - p["x"]) * 0.12, p["y"] + (C - p["y"]) * 0.12)
        elif mine >= self.food(pid) * 0.8:
            if self.boss["alive"] and self.worth(pid) >= 8 and self.rng.random() < 0.25:
                p["rally"] = (C, C)
            else:
                q, e = min(enemies, key=lambda qe: dist(p["x"], p["y"], qe[1]["x"], qe[1]["y"]) * (0.5 + qe[1]["hp"] / GARAGE_HP))
                p["rally"] = (e["x"], e["y"])
        elif mine < 4:
            p["rally"] = (p["x"] + (C - p["x"]) * 0.2, p["y"] + (C - p["y"]) * 0.2)

    # ---------------------------------------------------------------- view
    def static(self):
        return {"gear": {k: {"cost": v[0], "label": v[1], "does": v[2]} for k, v in GEAR.items()},
                "max": MAX_LEVEL, "size": SIZE}

    def view(self, pid):
        me = self.p.get(pid)
        b = self.boss
        out = {
            "size": SIZE, "t": round(self.t), "tl": self.time_limit, "gr": GARAGE_R,
            "bases": [{"id": q, "n": self.names[q], "c": p["color"], "x": r1(p["x"]), "y": r1(p["y"]),
                       "hp": round(p["hp"] / GARAGE_HP, 3), "alive": p["alive"], "k": p["kills"], "lv": p["lv"],
                       "n_units": 0} for q, p in self.p.items()],
            "u": [[u["id"], self.p[u["o"]]["color"], r1(u["x"]), r1(u["y"]), round(u["f"], 1),
                   round(u["hp"] / self.stats(u["o"])["hp"], 2)] for u in self.units.values()],
            "boss": {"x": b["x"], "y": b["y"], "hp": round(b["hp"] / BOSS["hp"], 3), "alive": b["alive"],
                     "respawn": round(b["respawn"])},
        }
        counts: dict = {}
        for u in self.units.values():
            counts[u["o"]] = counts.get(u["o"], 0) + 1
        for row in out["bases"]:
            row["n_units"] = counts.get(row["id"], 0)
        if me:
            out["me"] = {"id": pid, "gold": me["gold"], "lv": me["lv"], "alive": me["alive"],
                         "rally": me["rally"] and [r1(me["rally"][0]), r1(me["rally"][1])],
                         "food": self.food(pid), "units": counts.get(pid, 0),
                         "costs": {k: (cost(k, me["lv"][k]) if me["lv"][k] < MAX_LEVEL else None) for k in GEAR},
                         "x": r1(me["x"]), "y": r1(me["y"])}
        return out
