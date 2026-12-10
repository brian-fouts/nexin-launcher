"""Polar Pickup's five levels (docs/arcade/polar-pickup.md, plan step 11 design brief), drawn by hand.

Owner, 2026-12-08: "polar pickup is about half land-based mazing and ice shenanigans is almost entirely ice with a few
breaks". Each level is painted onto a snowdrift canvas: 3-wide routes of packed snow (_) or ice (. and fast f), rock
mazes (r walls on packed snow, 1-wide passages), bootless straights (plain rectangles of ice, entered from a snow pad)
and seal crossings (a 3-wide road with ice bays either side; the seal patrols across the road).

Order (one new thing per level): 1 Boot Camp (boots, ice, snow, checkpoint) -> 2 Bootless (aim from the snow) ->
3 Rock Garden (rock maze on foot) -> 4 Seal Patrol (seals) -> 5 The Big Thaw (fast ice). The numbers the brief checks
(ground share, times, launch tolerances, seal margins) are measured in polarmath.py and pinned in
tests/test_polar_levels.py. Painted once, when levels.py is imported (a few ms; S6)."""
from . import polarmath


class Canvas:
    def __init__(self, w, h):
        self.g = [["#"] * w for _ in range(h)]

    def rect(self, c0, r0, c1, r1, ch):
        for r in range(min(r0, r1), max(r0, r1) + 1):
            for c in range(min(c0, c1), max(c0, c1) + 1):
                self.g[r][c] = ch

    def route(self, pts):
        """3-wide legs along a centreline: [(point, surface), ...]; each leg runs to the next point."""
        for (a, ch), (b, _) in zip(pts, pts[1:]):
            self.rect(min(a[0], b[0]) - 1, min(a[1], b[1]) - 1, max(a[0], b[0]) + 1, max(a[1], b[1]) + 1, ch)

    def put(self, c, r, ch):
        self.g[r][c] = ch

    def paste(self, c, r, lines):
        for dr, line in enumerate(lines):
            for dc, ch in enumerate(line):
                self.g[r + dr][c + dc] = ch

    def rows(self):
        return ["".join(r) for r in self.g]


def maze(cw, ch, edges, opens=()):
    """A rock maze, cw x ch cells (cell (i, j) is tile (2i+1, 2j+1)): `edges` are the passages between cells; used cells
    are packed snow, everything else rock. `opens`: (cell, (dx, dy)) passages out through the rock frame."""
    g = [["r"] * (2 * cw + 1) for _ in range(2 * ch + 1)]
    for a, b in edges:
        for i, j in (a, b):
            g[2 * j + 1][2 * i + 1] = "_"
        g[a[1] + b[1] + 1][a[0] + b[0] + 1] = "_"
    for (i, j), (dx, dy) in opens:
        g[2 * j + 1 + dy][2 * i + 1 + dx] = "_"
    return ["".join(r) for r in g]


def chain(*cells):
    return list(zip(cells, cells[1:]))


def mirror(lines):
    return [row[::-1] for row in lines]


def seal(k, c, r, speed, reach=4):
    """A seal crossing on an east-west road centred on row r: ice bays `reach` tiles up and down at column c; the seal
    patrols across the road from bay to bay (patrol length 2 x reach)."""
    k.rect(c - 1, r - reach, c + 1, r + reach, ".")
    return {"type": "patrol", "path": [[c, r - reach], [c, r + reach]], "speed": speed, "what": "a hungry seal"}


def boots(k, c, rows):
    """Boots lie in a row right across the way (every route picks a pair up)."""
    for r in rows:
        k.put(c, r, "B")


def band(k, tiles):
    """A checkpoint right across the way (counts once, in order: "Checkpoint k/n")."""
    for c, r in tiles:
        k.put(c, r, "C")
    return [list(t) for t in tiles]


def boot_camp():
    k = Canvas(50, 25)
    k.route([((2, 2), "_"), ((6, 2), "."), ((30, 2), "_"), ((46, 2), "_"), ((46, 6), "_"), ((40, 6), "."), ((3, 6), "."),
             ((3, 10), "_"), ((22, 10), "_"), ((46, 10), "."), ((46, 14), "."), ((24, 14), "_"), ((3, 14), "_"),
             ((3, 18), "."), ((30, 18), "."), ((46, 18), "."), ((46, 22), "_"), ((20, 22), "_")])
    k.put(2, 2, "S")
    boots(k, 4, (1, 2, 3))  # on the start pad
    c1 = band(k, [(12, r) for r in (13, 14, 15)])
    k.put(20, 22, "E")
    return {"map": k.rows(), "enemies": [], "bands": [c1]}


def bootless():
    k = Canvas(56, 31)
    k.rect(1, 1, 5, 5, "_")
    k.rect(6, 1, 13, 5, ".")      # straight 1: east, 5 wide, 8 long (the easiest)
    k.rect(14, 1, 19, 5, "_")     # pad
    k.rect(15, 6, 18, 15, ".")    # straight 2: south, 4 wide, 10 long
    k.rect(14, 16, 19, 18, "_")   # pad
    k.rect(20, 16, 27, 18, ".")   # straight 3: east, 3 wide, 8 long
    k.route([((33, 17), "."), ((33, 2), "."), ((42, 2), "_"), ((53, 2), "_"), ((53, 6), "."), ((38, 6), "."), ((38, 10), "_"),
             ((53, 10), "_"), ((53, 14), "."), ((38, 14), "."), ((38, 18), "_"), ((53, 18), "_"), ((53, 22), "."),
             ((28, 22), "_"), ((3, 22), "_"), ((3, 26), "_"), ((14, 26), "."), ((40, 26), "."), ((53, 26), "_"),
             ((53, 28), "_"), ((46, 28), "_")])
    k.rect(28, 16, 32, 18, "_")   # the boots pad
    k.put(2, 3, "S")
    boots(k, 30, (16, 17, 18))
    c1 = band(k, [(44, r) for r in (17, 18, 19)])
    k.put(46, 28, "E")
    return {"map": k.rows(), "enemies": [], "bands": [c1]}


# Rock Garden maze 1: 9 x 5 cells; dead ends at (2,3), (4,3), (8,0) (4-6 tiles deep); mirrored: in on the right
RG_1 = mirror(maze(9, 5, chain((0, 0), (1, 0), (1, 1), (1, 2), (2, 2), (3, 2), (3, 1), (3, 0), (4, 0), (5, 0), (5, 1), (6, 1),
                               (7, 1), (7, 2), (7, 3), (6, 3), (5, 3), (5, 4), (6, 4), (7, 4), (8, 4))
                   + chain((1, 2), (1, 3), (2, 3)) + chain((5, 1), (5, 2), (4, 2), (4, 3)) + chain((7, 1), (8, 1), (8, 0)),
                   opens=[((0, 0), (-1, 0)), ((8, 4), (1, 0))]))
# Rock Garden maze 2: 7 x 4 cells, one dead end at (3,0); mirrored: in at the top-left, out at the bottom-right
RG_2 = mirror(maze(7, 4, chain((6, 0), (5, 0), (4, 0), (4, 1), (5, 1), (6, 1), (6, 2), (6, 3), (5, 3), (4, 3), (4, 2), (3, 2),
                               (2, 2), (2, 1), (2, 0), (1, 0), (0, 0), (0, 1), (0, 2), (0, 3)) + chain((2, 1), (3, 1), (3, 0)),
                   opens=[((6, 0), (1, 0)), ((0, 3), (-1, 0))]))


def rock_garden():
    k = Canvas(64, 44)
    k.route([((2, 3), "_"), ((2, 6), "_"), ((19, 6), "_"), ((19, 3), "_")])  # the careful way round, on foot
    k.rect(1, 1, 4, 3, "_")
    k.rect(5, 1, 16, 3, ".")      # the bold way: a bootless straight east, 3 wide, 12 long
    k.route([((18, 2), "_"), ((24, 2), "."), ((60, 2), "."), ((60, 10), "."), ((46, 10), "."), ((46, 14), "."), ((38, 14), "_"),
             ((33, 14), "_")])
    k.paste(13, 13, RG_1)
    k.route([((12, 22), "_"), ((8, 22), "_"), ((8, 31), "."), ((36, 31), "."), ((36, 28), "_"), ((42, 28), "_")])
    k.paste(44, 27, RG_2)
    k.route([((59, 34), "_"), ((60, 34), "_"), ((60, 39), "."), ((26, 39), "_"), ((4, 39), "_")])
    for c in range(8, 24, 3):     # a rock slalom on the way out: boulders to weave round (no dead ends)
        for r in ((38, 40) if (c // 3) % 2 else (39,)):
            k.put(c, r, "r")
    k.put(2, 2, "S")
    boots(k, 21, (1, 2, 3))
    c1 = band(k, [(c, 26) for c in (7, 8, 9)])
    k.put(3, 39, "E")
    return {"map": k.rows(), "enemies": [], "bands": [c1], "mazes": [[13, 13, 31, 23], [44, 27, 58, 35]]}


# Seal Patrol mazes: A 7 x 4 (a loop, one dead end), C 5 x 4 (in and out on the top row), B 6 x 3 (a loop, a dead end)
SP_A = maze(7, 4, chain((6, 0), (5, 0), (4, 0), (4, 1), (3, 1), (2, 1), (2, 2), (2, 3), (1, 3), (0, 3))
            + chain((4, 1), (4, 2), (5, 2), (6, 2), (6, 3)) + chain((2, 1), (1, 1), (1, 0)), opens=[((6, 0), (1, 0)), ((0, 3), (-1, 0))])
SP_C = maze(5, 4, chain((0, 0), (0, 1), (0, 2), (1, 2), (1, 3), (2, 3), (3, 3), (3, 2), (3, 1), (4, 1), (4, 0))
            + chain((1, 2), (2, 2), (2, 1), (1, 1), (1, 0), (2, 0)), opens=[((0, 0), (-1, 0)), ((4, 0), (1, 0))])
SP_B = maze(6, 3, chain((5, 0), (4, 0), (3, 0), (3, 1), (2, 1), (1, 1), (1, 2), (0, 2))
            + chain((4, 0), (4, 1), (4, 2), (3, 2), (2, 2), (1, 2)) + chain((3, 0), (2, 0), (1, 0)), opens=[((5, 0), (1, 0)), ((0, 2), (-1, 0))])


def seal_patrol():
    k = Canvas(92, 57)
    en = []
    k.route([((2, 7), "_"), ((2, 10), "_"), ((19, 10), "_"), ((19, 7), "_")])  # the careful way round, on foot
    k.rect(1, 5, 4, 7, "_")
    k.rect(5, 5, 16, 7, ".")      # the bold way: a bootless straight east, 3 wide, 12 long
    k.route([((18, 6), "_"), ((30, 6), "."), ((88, 6), "."), ((88, 13), "_"), ((88, 17), "_"), ((88, 18), "."), ((70, 18), "_"),
             ((66, 18), "_")])
    en.append(seal(k, 32, 6, 0.85))
    en.append(seal(k, 84, 18, 0.85))
    k.rect(87, 12, 89, 17, "_")   # stand here and time the seal below
    k.paste(51, 17, SP_A)
    k.route([((50, 23), "_"), ((44, 23), "."), ((29, 23), "_"), ((29, 31), "_"), ((32, 32), "."), ((50, 32), "_"), ((53, 32), "_")])
    k.route([((29, 31), "_"), ((29, 32), "_"), ((31, 32), "_")])
    en.append(seal(k, 35, 32, 0.85))
    k.paste(55, 31, SP_C)
    k.route([((66, 32), "_"), ((70, 32), "_"), ((71, 32), "."), ((88, 32), "."), ((88, 40), "_"), ((88, 44), "_"), ((85, 44), "."),
             ((60, 44), "_"), ((54, 44), "_")])
    en.append(seal(k, 73, 32, 0.85))
    en.append(seal(k, 83, 44, 0.85))
    k.paste(40, 43, SP_B)
    k.route([((39, 47), "_"), ((30, 47), "_"), ((30, 53), "_"), ((27, 53), "."), ((10, 53), "_"), ((3, 53), "_")])
    k.put(2, 6, "S")
    boots(k, 21, (5, 6, 7))
    c1 = band(k, [(c, 27) for c in (28, 29, 30)])
    c2 = band(k, [(c, 41) for c in (87, 88, 89)])
    k.put(3, 53, "E")
    return {"map": k.rows(), "enemies": en, "bands": [c1, c2], "mazes": [[51, 17, 65, 25], [55, 31, 65, 39], [40, 43, 52, 49]]}


# The Big Thaw mazes: A 9 x 4 (three junctions, three short dead ends), C 5 x 4 (in and out on the top row)
BT_A = maze(9, 4, chain((8, 0), (7, 0), (6, 0), (6, 1), (7, 1), (8, 1), (8, 2), (8, 3), (7, 3), (6, 3), (5, 3), (5, 2), (4, 2),
                        (3, 2), (3, 1), (4, 1), (4, 0), (3, 0), (2, 0), (1, 0), (1, 1), (1, 2), (1, 3), (0, 3))
            + chain((5, 2), (6, 2), (7, 2)) + chain((3, 2), (3, 3), (2, 3)) + chain((1, 1), (2, 1), (2, 2)),
            opens=[((8, 0), (1, 0)), ((0, 3), (-1, 0))])
BT_C = maze(5, 4, chain((0, 0), (1, 0), (1, 1), (0, 1), (0, 2), (0, 3), (1, 3), (2, 3), (2, 2), (3, 2), (3, 1), (2, 1), (2, 0),
                        (3, 0), (4, 0)) + chain((3, 2), (4, 2), (4, 3)), opens=[((0, 0), (-1, 0)), ((4, 0), (1, 0))])


def big_thaw():
    k = Canvas(96, 70)
    en = []
    k.route([((2, 7), "_"), ((2, 10), "_"), ((20, 10), "_"), ((20, 7), "_")])  # the careful way round, on foot
    k.rect(1, 5, 4, 7, "_")
    k.rect(5, 5, 17, 7, ".")      # the bold way: a bootless straight east, 3 wide, 13 long
    k.route([((19, 6), "_"), ((29, 6), "."), ((92, 6), "."), ((92, 20), "."), ((72, 20), "_"), ((68, 20), "_")])
    k.rect(91, 12, 93, 19, "_")
    en.append(seal(k, 31, 6, 1.0))
    en.append(seal(k, 88, 20, 1.0))
    k.paste(49, 19, BT_A)
    k.route([((48, 26), "_"), ((42, 26), "_"), ((42, 36), "_"), ((44, 36), "."), ((60, 36), "_"), ((64, 36), "_")])
    en.append(seal(k, 45, 36, 1.05))
    k.paste(65, 35, BT_C)
    k.route([((76, 36), "_"), ((79, 36), "_"), ((80, 36), "."), ((92, 36), "."), ((92, 42), "_"), ((92, 50), "."), ((57, 50), "."),
             ((57, 58), "."), ((88, 58), "_"), ((92, 58), "_"), ((92, 66), "_"), ((60, 66), "_")])
    for c in range(64, 88, 3):    # a rock slalom to the exit
        for r in ((65, 67) if (c // 3) % 2 else (66,)):
            k.put(c, r, "r")
    # the finale: fast ice straights (corners stay plain ice) with seals crossing them, one seal per ice run, each
    # launched from packed snow (game-designer review: three seals on one slide was a lottery, not timing)
    k.rect(91, 42, 93, 51, "_")   # stand on the snow and time seal A
    k.rect(74, 49, 80, 51, "f")
    k.rect(61, 49, 66, 51, "f")
    k.rect(63, 57, 72, 59, "f")
    k.rect(80, 57, 85, 59, "f")
    en.append(seal(k, 87, 50, 1.1))   # A: row 50, from the snow at col 91
    en.append(seal(k, 68, 50, 1.1))   # B: row 50, from the pad at cols 71-73
    en.append(seal(k, 78, 58, 1.15))  # C: row 58, from the pad at cols 73-75
    k.rect(71, 49, 73, 51, "_")
    k.rect(73, 57, 75, 59, "_")
    k.put(2, 6, "S")
    boots(k, 22, (5, 6, 7))
    c1 = band(k, [(44, r) for r in (25, 26, 27)])
    c2 = band(k, [(c, 45) for c in (91, 92, 93)])
    k.put(60, 66, "E")
    return {"map": k.rows(), "enemies": en, "bands": [c1, c2], "mazes": [[49, 19, 67, 27], [65, 35, 75, 43]]}


HINTS = [
    "Packed snow is solid ground: walk on it. Grab the BOOTS (B) to steer on ice, then reach the exit.",
    "No boots yet: on ice you slide straight. Line up on the snow and walk off aimed where you want to go.",
    "A maze on foot: rocks block the way. Shift+click queues your steps; dead ends are short.",
    "Seals patrol the ice. Wait on the snow for a gap. Reach a checkpoint and fallen teammates come back.",
    "Blue streaks are FAST ice: you turn wider. Steer early.",
]
NAMES = ["Boot Camp", "Bootless", "Rock Garden", "Seal Patrol", "The Big Thaw"]


def build():
    """The five levels, each with its name, hint, death text and par (1.5 x the estimated time, seconds)."""
    out = []
    for name, hint, make in zip(NAMES, HINTS, (boot_camp, bootless, rock_garden, seal_patrol, big_thaw)):
        L = dict(make(), name=name, hint=hint, death="walked into a snowdrift")
        L["par"] = polarmath.par(L)
        out.append(L)
    return out
