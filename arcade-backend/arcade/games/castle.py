"""Castle Squabble: two teams, two castles, one lane (docs/arcade/castle-squabble.md). You never control an army:
you place buildings behind your castle, they spawn units that march and fight on their own. Read the enemy's mix and
build the counter (rock-paper-scissors damage table), grow your income, and save your one Rescue Strike for the
moment their big push reaches your gate. Destroy the enemy castle to win."""
import math

from .base import BaseGame, clamp, dist, num, r1

TICK = 20
# the big map (owner 2026-12-08: "about 4 times as big, so that the screen can only really show 1 castle or the middle
# of the map"): 2x per axis; per-unit numbers, the economy and every "near my castle" radius stay (brief: castle-squabble.md
# "Big map")
# owner 2026-12-09: "the map should not be vertically scrollable" (brief "No vertical scroll"): every screen shows the
# full height H, so H = 840 keeps the widest common view (aspect 3.08) under one castle; the castle gap stays 3040
W, H = 4150, 840
# buildings drawn 1.25x (owner 2026-12-09: "the buildings should be about 25% larger"; art brief castle-buildings.md
# "Size"): the footprint grows with them, 60 -> 75. Owner 2026-12-09: "60 buildings sounds good": 6 x 10 cells =
# 450 x 750 behind each castle (West x 30-480, y 45-795), each castle one cell in front of its area
CELL = 75
COLS, ROWS = 6, 10  # one build area per team, shared by its players: 60 slots
CASTLE_X = (30 + COLS * CELL + CELL, W - 30 - COLS * CELL - CELL)  # (555, 3595)
CASTLE_Y = H / 2
ZONE_Y = CASTLE_Y - ROWS * CELL / 2  # top of the build area: centred on its castle
RECALL_R = 1000  # units closer than this to home turn back to defend it (absolute: doesn't scale with the map)
LANE = 90  # a unit marches up to this far off the castle line (2 * LANE < the 200 minimum aggro: streams always meet)
UNIT_CAP = 200  # per team: a spawner skips its spawn while its team has this many units (bounds the tick cost)
# the most world units a screen shows across (sent as `vw`): the client scales the full height H to the view, and a
# very wide view is pillarboxed at this width, so no screen ever holds both castles (3040 - 2 x 170 pad > 2600)
CAM_VIEW_MAX = 2600
GRID = 40  # spatial grid cell for unit lookups (rebuilt once a tick: lookups don't grow with the map or the army)
CASTLE_HP = 4000
CASTLE_R = 60
INCOME_EVERY = 10.0
BASE_INCOME = 20
STRIKE_R, STRIKE_DMG, STRIKE_DELAY, STRIKE_REACH = 170, 450, 0.8, 420
TIME_LIMIT = 25 * 60

# attack type -> armor type -> multiplier
MATRIX = {
    "normal": {"light": 1.0, "medium": 1.5, "heavy": 1.0, "fort": 0.6},
    "pierce": {"light": 1.5, "medium": 0.75, "heavy": 1.0, "fort": 0.35},
    "magic": {"light": 1.25, "medium": 0.75, "heavy": 2.0, "fort": 0.35},
    "siege": {"light": 0.5, "medium": 0.6, "heavy": 1.0, "fort": 2.0},
}
# the units are monsters from the art package (owner: "castle fight needs real towers and real monsters"); the keys stay
UNITS = {
    "footman": dict(name="Orc Grunt", hp=260, dmg=16, range=28, speed=62, cd=1.0, atk="normal", armor="heavy", bounty=6, splash=0),
    # owner: centaurs "are supposed to kick, so they are melee" (they had a 165 javelin range: the "lasers")
    "archer": dict(name="Centaur", hp=220, dmg=18, range=30, speed=80, cd=1.1, atk="pierce", armor="light", bounty=6, splash=0),
    "knight": dict(name="Minotaur", hp=480, dmg=26, range=30, speed=92, cd=1.1, atk="normal", armor="medium", bounty=12, splash=0),
    "wizard": dict(name="Dark Shaman", hp=140, dmg=30, range=150, speed=58, cd=1.6, atk="magic", armor="light", bounty=9, splash=50),
    "catapult": dict(name="Troll Boulder-Hurler", hp=260, dmg=70, range=260, speed=45, cd=3.0, atk="siege", armor="medium", bounty=12, splash=40),
    "raider": dict(name="Goblin Raider", hp=160, dmg=12, range=26, speed=115, cd=0.8, atk="normal", armor="light", bounty=4, splash=0),
    # owner: "2 types of flying characters with different kinds of attacks. one will be optimized to kill ground (splash),
    # one will be optimized to kill air. melee ground units cant attack air units but ranged ground units can"
    # vs_air / vs_ground multiply the damage on top of the armour matrix
    "drake": dict(name="Fire Dragon", hp=520, dmg=26, range=120, speed=70, cd=2.2, atk="magic", armor="medium", bounty=14,
                  splash=70, fly=True, vs_air=0.35, vs_ground=1.0),
    # owner 2026-12-09: the anti-air flier should be a "melee air unit ... that attacks things in the air", not a dragon:
    # the Gargoyle (brief "Gargoyle replaces the Frost Dragon"; the key stays). Claws only: it never attacks ground units,
    # buildings or the castle
    "wyrm": dict(name="Gargoyle", hp=420, dmg=20, range=30, speed=95, cd=1.2, atk="normal", armor="medium", bounty=10,
                 splash=0, fly=True, vs_air=1.3, vs_ground=0, air_only=True),
}
MELEE = 60  # a unit with a reach up to this fights hand to hand: it can't reach a flier
DEFEND_R = 520  # enemies this close to your castle draw every unit still on your half
# an air-only unit (the Gargoyle) with no flier to fight escorts its army: ESCORT_BEHIND behind its frontmost ground unit,
# never closer to the enemy castle than KEEP_OUT; ESCORT_HOME in front of its own castle when it has no ground units
ESCORT_BEHIND, KEEP_OUT, ESCORT_HOME = 60, DEFEND_R + 100, 150


def can_hit(spec, target_kind):
    """Melee ground units can't attack fliers; ranged ground units and fliers can. Air-only units hit fliers only."""
    if spec.get("air_only"):
        return bool(UNITS[target_kind].get("fly"))
    return not UNITS[target_kind].get("fly") or spec.get("fly") or spec["range"] > MELEE


def air_mult(spec, target_kind):
    return spec.get("vs_air", 1.0) if UNITS[target_kind].get("fly") else spec.get("vs_ground", 1.0)
BUILDINGS = {
    "barracks": dict(cost=100, unit="footman", every=14, hp=500, income=2, label="Orc War Camp"),
    "range": dict(cost=110, unit="archer", every=14, hp=450, income=2, label="Centaur Grove"),
    "kennel": dict(cost=90, unit="raider", every=9, hp=400, income=2, label="Goblin Den"),
    "stable": dict(cost=200, unit="knight", every=22, hp=600, income=4, label="Minotaur Pen"),
    "mage": dict(cost=180, unit="wizard", every=20, hp=450, income=3, label="Shaman Hut"),
    "workshop": dict(cost=220, unit="catapult", every=26, hp=550, income=4, label="Troll Quarry"),
    "roost": dict(cost=260, unit="drake", every=26, hp=550, income=4, label="Dragon Roost"),
    "aerie": dict(cost=200, unit="wyrm", every=20, hp=500, income=3, label="Gargoyle Spire"),
    "tower": dict(cost=150, unit=None, every=0, hp=700, income=1, label="Arrow Tower"),
    "shrine": dict(cost=160, unit=None, every=0, hp=450, income=1, label="Healing Shrine"),
    "bank": dict(cost=150, unit=None, every=0, hp=400, income=10, label="Bank"),
}
TOWER = dict(dmg=22, range=230, cd=1.0, atk="pierce")
SHRINE = dict(range=150, heal=10)
CASTLE_GUN = dict(dmg=30, range=270, cd=1.2, atk="normal")


def zone_x0(team):
    return 30 if team == 0 else W - 30 - COLS * CELL  # behind the castle: West left of it, East right of it


def cell_center(team, cx, cy):
    """Legacy clients still send a column/row: the centre of that spot."""
    return zone_x0(team) + cx * CELL + CELL / 2, ZONE_Y + cy * CELL + CELL / 2


# owner: "none of the games should be on a grid system": a building stands at any point of your build area (its
# square footprint, CELL wide, inside the area) as long as it doesn't overlap another of your buildings
FOOT = CELL / 2


def in_zone(team, x, y):
    x0 = zone_x0(team)
    return x0 + FOOT <= x <= x0 + COLS * CELL - FOOT and ZONE_Y + FOOT <= y <= ZONE_Y + ROWS * CELL - FOOT


class Game(BaseGame):
    TICK = TICK
    SEND_EVERY = 2  # 10 Hz
    MAX_BOTS = 0  # the seats decide the bots (team_size): no separate bot count in the lobby
    TEAM_SIZE = 5

    def __init__(self, settings, rng=None):
        super().__init__(settings, rng)
        self.start_gold = int(self.settings.get("starting_gold", 300) or 300)
        seats = int(num(self.settings.get("seats"), 4, 2, 2 * self.TEAM_SIZE))
        self.side_seats = [(seats + 1) // 2, seats // 2]  # West takes an odd seat
        self.per_side = self.side_seats[0]
        self._seat_team = None  # set while begin() seats a bot on a given side
        self.players: dict = {}  # pid -> {team, gold, strike, color, kills, built}
        self.castle = [CASTLE_HP, CASTLE_HP]
        self.castle_cd = [0.0, 0.0]
        self.buildings: dict = {}  # id -> dict
        self.units: dict = {}
        self.strikes: list = []
        self.income_t = INCOME_EVERY
        self.nid = 0
        self.ai_t: dict = {}
        self.grid: dict = {}  # (cx, cy) -> units in that GRID cell, rebuilt at the start of each tick
        self.threats: list = [[], []]  # per team: enemy units within DEFEND_R of its castle (this tick)
        self.team_units = [0, 0]
        self.front: list = [None, None]  # per team: the x of its frontmost ground unit (this tick), for escorts

    def add_player(self, pid, name):
        if pid in self.players:
            return True
        sizes = [sum(1 for p in self.players.values() if p["team"] == t) for t in (0, 1)]
        if self._seat_team is not None:  # begin() filling an empty seat, or the side the player picked in the lobby
            team = self._seat_team
            if sizes[team] >= self.TEAM_SIZE:
                return False
        else:
            if min(sizes) >= self.TEAM_SIZE:
                return False
            team = 0 if sizes[0] <= sizes[1] else 1
        self.players[pid] = {"team": team, "gold": self.start_gold, "strike": True, "color": len(self.players),
                             "kills": 0, "built": 0, "dmg": 0.0, "castle_dmg": 0.0, "spent": 0, "spawned": 0, "lost": 0,
                             "razed": 0}
        self.names[pid] = name
        return True

    SIDES = 2  # the lobby lets players pick a side (room.py)

    def summary(self):
        """The game-over screen (owner: "should show a summary. the players on the winning team, the players on the
        losing team. how much damage they did, basic stats"): each team, winners first, every seat's stats."""
        if not self.result:
            return None
        won = 0 if self.result.startswith("West") else 1
        teams = []
        for t in (won, 1 - won):
            rows = [{"n": self.names.get(q, "?"), "bot": q in self.bots, "dmg": round(p["dmg"]), "castle": round(p["castle_dmg"]),
                     "kills": p["kills"], "built": p["built"], "spent": p["spent"], "spawned": p["spawned"], "lost": p["lost"],
                     "razed": p["razed"]} for q, p in self.players.items() if p["team"] == t]
            rows.sort(key=lambda r: -r["dmg"])
            teams.append({"name": "West" if t == 0 else "East", "won": t == won, "castle": round(self.castle[t]), "players": rows})
        return {"teams": teams,
                "cols": [["dmg", "Damage"], ["castle", "To castle"], ["kills", "Kills"], ["lost", "Units lost"],
                         ["spawned", "Units"], ["built", "Built"], ["razed", "Razed"], ["spent", "Gold spent"]]}

    def match_log(self):
        """One record per finished match for the big-map live review (brief "Big map", Done means 8/10: median length
        12-20 min, <= 20% on time). The room logs it as one JSON line (`MATCHLOG {...}`); no names, no ids."""
        return {"game": "castle-squabble", "result": self.result, "duration": round(self.t, 1),
                "win": "time" if self.result and "on time" in self.result else "castle" if self.result else None,
                "castle": [round(c) for c in self.castle], "limit": TIME_LIMIT,
                "teams": [{"humans": sum(1 for q, p in self.players.items() if p["team"] == t and q not in self.bots),
                           "bots": sum(1 for q, p in self.players.items() if p["team"] == t and q in self.bots)} for t in (0, 1)],
                "players": [{"bot": q in self.bots, "team": p["team"], "spent": p["spent"], "built": p["built"],
                             "spawned": p["spawned"], "lost": p["lost"], "kills": p["kills"], "razed": p["razed"]}
                            for q, p in self.players.items()]}

    def lobby_sides(self) -> list:
        """Seats on each side, for the lobby."""
        return list(self.side_seats)

    def seat(self, pid, name, side) -> bool:
        """Add a player on the side they picked in the lobby."""
        self._seat_team = side if side in (0, 1) else None
        try:
            return self.add_player(pid, name)
        finally:
            self._seat_team = None

    def begin(self):
        """Seat everyone (owner: "all players sit down, and then the remainder of the seats are filled with bots"): each
        team has `team_size` seats (more if more players came than fit); players sit (all West in players vs bots,
        balanced otherwise); every empty seat on both sides becomes a bot."""
        super().begin()
        for q in list(self.bots):  # any bots the lobby added: the seats decide instead
            self.bots.discard(q)
            self.players.pop(q, None)
            self.names.pop(q, None)
        for t in (0, 1):  # every empty seat on each side is a bot (a side that took more players keeps them)
            self._seat_team = t
            while sum(1 for p in self.players.values() if p["team"] == t) < self.side_seats[t] and self.add_bot():
                pass
        self._seat_team = None

    def _id(self):
        self.nid += 1
        return self.nid

    # ---------------------------------------------------------------- input
    def command(self, pid, msg):
        p = self.players.get(pid)
        if not p or self.result:
            return
        act = msg.get("act")
        if act == "build":
            if "x" in msg:
                self.build(pid, str(msg.get("kind")), num(msg.get("x"), -1, -1, W), num(msg.get("y"), -1, -1, H))
            else:  # an old client: column/row
                team = p["team"]
                cx, cy = int(num(msg.get("cx"), -1)), int(num(msg.get("cy"), -1))
                if 0 <= cx < COLS and 0 <= cy < ROWS:
                    self.build(pid, str(msg.get("kind")), *cell_center(team, cx, cy))
        elif act == "strike":
            self.strike(pid, num(msg.get("x"), 0, 0, W), num(msg.get("y"), 0, 0, H))
        elif act == "sell":
            b = self.buildings.get(int(num(msg.get("id"), -1)))
            if b and b["owner"] == pid:
                p["gold"] += BUILDINGS[b["kind"]]["cost"] // 2
                del self.buildings[b["id"]]
                self.emit("sell", x=b["x"], y=b["y"])

    def occupied(self, team, x, y):
        """True when a building at (x, y) would overlap one of the team's buildings (touching is fine)."""
        return any(b["team"] == team and abs(b["x"] - x) < CELL - 1e-6 and abs(b["y"] - y) < CELL - 1e-6
                   for b in self.buildings.values())

    def build(self, pid, kind, x, y) -> bool:
        p = self.players[pid]
        spec = BUILDINGS.get(kind)
        if not spec or not in_zone(p["team"], x, y) or self.occupied(p["team"], x, y):
            return False
        if p["gold"] < spec["cost"]:
            return False
        p["gold"] -= spec["cost"]
        p["built"] += 1
        p["spent"] += spec["cost"]
        x, y = round(x, 1), round(y, 1)
        bid = self._id()
        self.buildings[bid] = {"id": bid, "kind": kind, "team": p["team"], "owner": pid,
                               "x": x, "y": y, "hp": spec["hp"], "max": spec["hp"],
                               "spawn": spec["every"] * 0.5, "cd": 0.0}
        self.emit("build", x=x, y=y, kind=kind)
        return True

    def strike(self, pid, x, y) -> bool:
        p = self.players[pid]
        if not p["strike"] or dist(x, y, CASTLE_X[p["team"]], CASTLE_Y) > STRIKE_REACH:
            return False
        p["strike"] = False
        self.strikes.append({"x": x, "y": y, "t": STRIKE_DELAY, "team": p["team"], "owner": pid})
        self.emit("strike_call", x=x, y=y, who=self.names[pid])
        return True

    # ---------------------------------------------------------------- simulation
    def step(self, dt):
        if self.result:
            return
        self.t += dt
        self._index()
        for pid in self.bots:
            self._bot(pid, dt)
        self.income_t -= dt
        if self.income_t <= 0:
            self.income_t += INCOME_EVERY
            for pid, p in self.players.items():
                p["gold"] += self.income(pid)
        self._buildings(dt)
        self._units(dt)
        self._castles(dt)
        for s in list(self.strikes):
            s["t"] -= dt
            if s["t"] <= 0:
                self.strikes.remove(s)
                self.emit("strike", x=s["x"], y=s["y"], r=STRIKE_R)
                for u in self._near(s["x"], s["y"], STRIKE_R):
                    if u["team"] != s["team"] and dist(u["x"], u["y"], s["x"], s["y"]) <= STRIKE_R:
                        self._hurt_unit(u, STRIKE_DMG, s["owner"])
        for t in (0, 1):
            if self.castle[t] <= 0:
                self.result = f"{'West' if t == 1 else 'East'} team won (castle destroyed)"
                self.emit("castle_fall", team=t)
                return
        if self.t >= TIME_LIMIT:
            w = 0 if self.castle[0] >= self.castle[1] else 1
            self.result = f"{'West' if w == 0 else 'East'} team won on time"

    # ---------------------------------------------------------------- spatial index (tech S1/S5)
    def _index(self):
        """Once a tick: the units by GRID cell, each team's unit count and the enemies at each castle. Positions are
        the tick's start (a unit moves < 6 units a tick); dead units are skipped by _near."""
        grid: dict = {}
        counts = [0, 0]
        threats: list = [[], []]
        front: list = [None, None]
        for u in self.units.values():
            grid.setdefault((int(u["x"] // GRID), int(u["y"] // GRID)), []).append(u)
            t = u["team"]
            counts[t] += 1
            if not UNITS[u["kind"]].get("fly") and (front[t] is None or (u["x"] > front[t] if t == 0 else u["x"] < front[t])):
                front[t] = u["x"]
            home = 1 - t
            if dist(u["x"], u["y"], CASTLE_X[home], CASTLE_Y) < DEFEND_R:
                threats[home].append(u)
        self.grid, self.team_units, self.threats, self.front = grid, counts, threats, front

    def _near(self, x, y, r):
        """Live units in the GRID cells that touch the square of half-width r around (x, y) (callers check distance)."""
        out = []
        units, grid = self.units, self.grid
        for cx in range(int((x - r) // GRID), int((x + r) // GRID) + 1):
            for cy in range(int((y - r) // GRID), int((y + r) // GRID) + 1):
                for u in grid.get((cx, cy), ()):
                    if u["id"] in units:
                        out.append(u)
        return out

    def income(self, pid):
        return BASE_INCOME + sum(BUILDINGS[b["kind"]]["income"] for b in self.buildings.values() if b["owner"] == pid)

    def _buildings(self, dt):
        for b in list(self.buildings.values()):
            spec = BUILDINGS[b["kind"]]
            if spec["unit"]:
                b["spawn"] -= dt
                if b["spawn"] <= 0:
                    b["spawn"] += spec["every"]
                    self._spawn_unit(b)
            elif b["kind"] == "tower":
                b["cd"] -= dt
                if b["cd"] <= 0:
                    tgt = self._nearest_unit(b["team"], b["x"], b["y"], TOWER["range"])
                    if tgt:
                        b["cd"] = TOWER["cd"]
                        self.emit("shot", x=b["x"], y=b["y"], x2=tgt["x"], y2=tgt["y"], a="pierce")
                        self._hurt_unit(tgt, TOWER["dmg"] * MATRIX["pierce"][UNITS[tgt["kind"]]["armor"]], b["owner"])
            elif b["kind"] == "shrine":
                for u in self._near(b["x"], b["y"], SHRINE["range"]):
                    if u["team"] == b["team"] and dist(u["x"], u["y"], b["x"], b["y"]) <= SHRINE["range"]:
                        u["hp"] = min(u["max"], u["hp"] + SHRINE["heal"] * dt)

    def _spawn_unit(self, b):
        if self.team_units[b["team"]] >= UNIT_CAP:  # the timer fired, but the team is at its cap: no unit this time
            return
        self.team_units[b["team"]] += 1
        kind = BUILDINGS[b["kind"]]["unit"]
        spec = UNITS[kind]
        uid = self._id()
        if b["owner"] in self.players:
            self.players[b["owner"]]["spawned"] += 1
        self.units[uid] = {"id": uid, "kind": kind, "team": b["team"], "owner": b["owner"],
                           "x": b["x"] + (CELL / 2 if b["team"] == 0 else -CELL / 2), "y": b["y"],
                           "hp": spec["hp"], "max": spec["hp"], "cd": 0.0, "tgt": None, "retarget": 0.0,
                           "lane": self.rng.uniform(-LANE, LANE)}

    def _nearest_unit(self, team, x, y, rng):
        best, bd = None, rng
        for u in self._near(x, y, rng):
            if u["team"] != team:
                d = dist(x, y, u["x"], u["y"])
                if d <= bd:
                    best, bd = u, d
        return best

    def _find_target(self, u):
        spec = UNITS[u["kind"]]
        # owner: "the monsters should walk to defend your castle before they go on to the other side": while enemies
        # are near your castle, units still on your half go and fight them first
        home = CASTLE_X[u["team"]]
        if abs(u["x"] - home) < RECALL_R:
            threats = [v for v in self.threats[u["team"]] if v["id"] in self.units and can_hit(spec, v["kind"])]
            if threats:
                v = min(threats, key=lambda v: dist(u["x"], u["y"], v["x"], v["y"]))
                return ("u", v["id"])
        aggro = max(200, spec["range"] + 60)
        best, bd = None, aggro
        prefer_buildings = spec["atk"] == "siege"
        for v in self._near(u["x"], u["y"], aggro):
            if v["team"] != u["team"] and can_hit(spec, v["kind"]):
                d = dist(u["x"], u["y"], v["x"], v["y"]) * (1.6 if prefer_buildings else 1.0)
                if spec.get("vs_air", 1.0) > 1.0 and UNITS[v["kind"]].get("fly"):
                    d *= 0.5  # an anti-air flier goes for fliers first
                if d < bd:
                    best, bd = ("u", v["id"]), d
        if spec.get("air_only"):  # never buildings or the castle
            return best
        for b in self.buildings.values():
            if b["team"] != u["team"]:
                d = dist(u["x"], u["y"], b["x"], b["y"]) - CELL / 2
                if d < bd:
                    best, bd = ("b", b["id"]), d
        ex = CASTLE_X[1 - u["team"]]
        if dist(u["x"], u["y"], ex, CASTLE_Y) - CASTLE_R < bd:
            best = ("c", 1 - u["team"])
        return best

    def _target_pos(self, tgt):
        kind, ref = tgt
        if kind == "u":
            v = self.units.get(ref)
            return (v["x"], v["y"], 10) if v else None
        if kind == "b":
            b = self.buildings.get(ref)
            return (b["x"], b["y"], CELL / 2) if b else None
        return (CASTLE_X[ref], CASTLE_Y, CASTLE_R) if self.castle[ref] > 0 else None

    def _units(self, dt):
        for u in list(self.units.values()):
            if u["id"] not in self.units:
                continue
            spec = UNITS[u["kind"]]
            u["cd"] = max(0.0, u["cd"] - dt)
            u["retarget"] -= dt
            if u["retarget"] <= 0 or u["tgt"] is None or self._target_pos(u["tgt"]) is None:
                u["tgt"] = self._find_target(u)
                u["retarget"] = 0.5 + self.rng.random() * 0.3
            pos = self._target_pos(u["tgt"]) if u["tgt"] else None
            if pos is None and spec.get("air_only"):  # nothing in the air to fight: escort the army
                tx, ty, rad = self._escort(u), CASTLE_Y + u["lane"], 0
            elif pos is None:  # march down the lane
                ex = CASTLE_X[1 - u["team"]]
                tx, ty, rad = ex, CASTLE_Y + u["lane"], 0
            else:
                tx, ty, rad = pos
            d = dist(u["x"], u["y"], tx, ty)
            u["fight"] = pos is not None and d - rad <= spec["range"]
            if u["fight"]:
                if u["cd"] <= 0:
                    u["cd"] = spec["cd"]
                    self._attack(u, spec, pos)
                continue
            if pos is None and d <= spec["speed"] * dt:  # at its escort spot: hover there
                u["x"], u["y"] = tx, ty
                continue
            # move, with a little push away from friends so they don't stack
            mx, my = (tx - u["x"]) / (d or 1), (ty - u["y"]) / (d or 1)
            sx = sy = 0.0
            for v in self._near(u["x"], u["y"], 18):
                if v is not u and v["team"] == u["team"] and bool(UNITS[v["kind"]].get("fly")) == bool(spec.get("fly")):
                    dd = abs(v["x"] - u["x"]) + abs(v["y"] - u["y"])
                    if dd < 18:
                        sx += (u["x"] - v["x"]) or self.rng.uniform(-1, 1)
                        sy += (u["y"] - v["y"]) or self.rng.uniform(-1, 1)
            u["x"] = clamp(u["x"] + (mx + sx * 0.05) * spec["speed"] * dt, 10, W - 10)
            u["y"] = clamp(u["y"] + (my + sy * 0.05) * spec["speed"] * dt, 20, H - 20)

    def _escort(self, u):
        """Where an air-only unit with no flier to fight goes (brief "Gargoyle"): ESCORT_BEHIND behind its team's
        frontmost ground unit, never within KEEP_OUT of the enemy castle; ESCORT_HOME in front of its own castle when
        the team has no ground units. (Without it, it flies to the enemy gate and dies doing nothing.)"""
        t = u["team"]
        ahead = 1 if t == 0 else -1
        f = self.front[t]
        x = CASTLE_X[t] + ahead * ESCORT_HOME if f is None else f - ahead * ESCORT_BEHIND
        limit = CASTLE_X[1 - t] - ahead * KEEP_OUT
        return min(x, limit) if t == 0 else max(x, limit)

    def _attack(self, u, spec, pos):
        kind, ref = u["tgt"]
        if spec["range"] > MELEE:  # ranged: a shot (the Fire Dragon breathes); melee, the Gargoyle's claws too, swings
            self.emit("shot", x=u["x"], y=u["y"], x2=pos[0], y2=pos[1], a="fire" if u["kind"] == "drake" else spec["atk"])
        else:
            self.emit("swing", x=u["x"], y=u["y"])
        if spec["splash"] and kind == "u":
            tx, ty = pos[0], pos[1]
            for v in self._near(tx, ty, spec["splash"]):
                if v["team"] != u["team"] and dist(v["x"], v["y"], tx, ty) <= spec["splash"] and can_hit(spec, v["kind"]):
                    self._hurt_unit(v, spec["dmg"] * MATRIX[spec["atk"]][UNITS[v["kind"]]["armor"]] * air_mult(spec, v["kind"]),
                                    u["owner"])
            return
        if kind == "u":
            v = self.units.get(ref)
            if v:
                self._hurt_unit(v, spec["dmg"] * MATRIX[spec["atk"]][UNITS[v["kind"]]["armor"]] * air_mult(spec, v["kind"]),
                                u["owner"])
        elif kind == "b":
            b = self.buildings.get(ref)
            if b:
                hit = min(b["hp"], spec["dmg"] * MATRIX[spec["atk"]]["fort"])
                b["hp"] -= hit
                self._credit(u["owner"], "dmg", hit)
                if b["hp"] <= 0:
                    del self.buildings[ref]
                    self.emit("rubble", x=b["x"], y=b["y"])
                    if u["owner"] in self.players:
                        self.players[u["owner"]]["gold"] += BUILDINGS[b["kind"]]["cost"] // 4
                        self.players[u["owner"]]["razed"] += 1
        else:
            hit = min(self.castle[ref], spec["dmg"] * MATRIX[spec["atk"]]["fort"])
            self.castle[ref] -= hit
            self._credit(u["owner"], "dmg", hit)
            self._credit(u["owner"], "castle_dmg", hit)
            self.emit("castle_hit", team=ref)

    def _credit(self, pid, stat, amount):
        if pid in self.players:
            self.players[pid][stat] += amount

    def _hurt_unit(self, v, dmg, by):
        self._credit(by, "dmg", min(max(v["hp"], 0), dmg))
        v["hp"] -= dmg
        if v["hp"] <= 0 and v["id"] in self.units:
            del self.units[v["id"]]
            self._credit(v["owner"], "lost", 1)
            self.emit("die", id=v["id"], x=v["x"], y=v["y"], kind=v["kind"])
            if by in self.players:
                self.players[by]["gold"] += UNITS[v["kind"]]["bounty"]
                self.players[by]["kills"] += 1

    def _castles(self, dt):
        for t in (0, 1):
            self.castle_cd[t] -= dt
            if self.castle_cd[t] <= 0:
                tgt = self._nearest_unit(t, CASTLE_X[t], CASTLE_Y, CASTLE_GUN["range"])
                if tgt:
                    self.castle_cd[t] = CASTLE_GUN["cd"]
                    self.emit("shot", x=CASTLE_X[t], y=CASTLE_Y, x2=tgt["x"], y2=tgt["y"], a="normal")
                    self._hurt_unit(tgt, CASTLE_GUN["dmg"] * MATRIX["normal"][UNITS[tgt["kind"]]["armor"]], None)

    # ---------------------------------------------------------------- bots
    def _bot(self, pid, dt):
        self.ai_t[pid] = self.ai_t.get(pid, self.rng.uniform(0.5, 2.0)) - dt
        p = self.players[pid]
        team = p["team"]
        # Rescue Strike on a big push at the gate
        if p["strike"]:
            near = [u for u in self._near(CASTLE_X[team], CASTLE_Y, 330) if u["team"] != team
                    and dist(u["x"], u["y"], CASTLE_X[team], CASTLE_Y) < 330]
            if len(near) >= 6:
                cx = sum(u["x"] for u in near) / len(near)
                cy = sum(u["y"] for u in near) / len(near)
                self.strike(pid, cx, cy)
        if self.ai_t[pid] > 0:
            return
        self.ai_t[pid] = self.rng.uniform(2.0, 4.0)
        mine = [b["kind"] for b in self.buildings.values() if b["owner"] == pid]
        # counter what the enemy fields most
        armor = {"light": 0, "medium": 0, "heavy": 0}
        for u in self.units.values():
            if u["team"] != team:
                armor[UNITS[u["kind"]]["armor"]] += 1
        counter = {"light": ["range", "kennel"], "medium": ["barracks", "kennel"], "heavy": ["mage", "range"]}
        top = max(armor, key=armor.get)
        if len(mine) < 2:
            choice = self.rng.choice(["barracks", "range", "kennel"])
        elif mine.count("bank") < 1 and len(mine) >= 3 and self.rng.random() < 0.5:
            choice = "bank"
        elif armor[top] >= 3 and self.rng.random() < 0.7:
            choice = self.rng.choice(counter[top])
        else:
            choice = self.rng.choice(["barracks", "range", "kennel", "stable", "mage", "workshop", "tower",
                                      "shrine", "stable", "mage"])
        if p["gold"] < BUILDINGS[choice]["cost"]:
            return
        # any free point of the build area (no grid): towers and shrines toward the castle, spawners anywhere
        x0 = zone_x0(team)
        free = [(x, y) for x, y in ((self.rng.uniform(x0 + FOOT, x0 + COLS * CELL - FOOT),
                                     self.rng.uniform(ZONE_Y + FOOT, ZONE_Y + ROWS * CELL - FOOT)) for _ in range(60))
                if not self.occupied(team, x, y)]
        if not free:
            return
        if choice in ("tower", "shrine"):
            spot = max(free, key=lambda c: c[0] if team == 0 else -c[0])
        else:
            spot = self.rng.choice(free)
        self.build(pid, choice, *spot)

    # ---------------------------------------------------------------- view
    def view(self, pid):
        me = self.players.get(pid)
        out = {
            "w": W, "h": H, "vw": CAM_VIEW_MAX, "cell": CELL, "cols": COLS, "rows": ROWS, "zy": ZONE_Y, "zx": [zone_x0(0), zone_x0(1)],
            "cx": CASTLE_X, "cyy": CASTLE_Y, "cr": CASTLE_R, "castle": [round(c) for c in self.castle],
            "cmax": CASTLE_HP, "t": round(self.t), "tl": TIME_LIMIT, "income_in": round(self.income_t, 1),
            "b": [[b["id"], b["kind"], b["team"], self.players.get(b["owner"], {}).get("color", 0), b["x"], b["y"],
                   round(b["hp"] / b["max"], 2), b["owner"] == pid] for b in self.buildings.values()],
            "u": [[u["id"], u["kind"], u["team"], r1(u["x"]), r1(u["y"]), round(u["hp"] / u["max"], 2),
                   1 if u.get("fight") else 0]
                  for u in self.units.values()],
            "strikes": [[r1(s["x"]), r1(s["y"]), round(s["t"], 2)] for s in self.strikes],
            "board": [{"id": q, "n": self.names[q], "tm": p["team"], "c": p["color"], "k": p["kills"],
                       "inc": self.income(q), "rs": p["strike"]} for q, p in self.players.items()],
        }
        if me:
            out["me"] = {"id": pid, "tm": me["team"], "gold": me["gold"], "inc": self.income(pid),
                         "strike": me["strike"], "reach": STRIKE_REACH}
        return out

    def static(self):
        return {"buildings": BUILDINGS, "units": UNITS, "matrix": MATRIX}
