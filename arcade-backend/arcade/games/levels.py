"""Level packs for the escape games. Each level: name, map (rows of tiles; see escape.py), enemies, hint.
Enemy coordinates are tile columns/rows. patrol: path of points (walks back and forth); spin: center, radius
(tiles), arms, balls per arm, dir; chase: zone (c0, r0, c1, r1), follows the nearest player inside it."""

from . import polarmaps, shroomgen
from .icegen import GENTLE, generate, knobs

# ------------------------------------------------------------------------------------------ Ice Shenanigans
# owner: every maze is big (about 20 screens, 3-5 minutes, 30-100 turns) and the camera follows you across it;
# brief 2026-12-17 (docs/arcade/ice-shenanigans.md "Brief: tps feedback 2026-12-17"; tps 446dbf94): 9 levels, one new
# thing each, the new surface first met in a lake; lanes narrow as the campaign goes, 3-tile mirror lanes only on L9.
_W, _WP, _WPC = ("wolf",), ("wolf", "pack"), ("wolf", "pack", "centaur")
_ALL = ("wolf", "pack", "centaur", "troll")
# L2-L3 (5-tile lanes): wolves pace the whole lane like Bunny Slope's, so W hard >= 1.5 s (brief: "- / 1.5")
_WIDE = {**GENTLE["wolves"], "count": (3, 5)}
ICE_LEVELS = [  # (seed, name, hint, hard, first, knobs)
    # generated from fixed seeds (icegen.py). `first` is the attempt each seed is accepted on (tech S6a, R2): each level
    # takes one attempt at import. Seeds/first come from the offline search `icegen.search` (tech I8). Plan step 16
    # (level-designer, 2026-12-17) picked these with a <= 1 min offline search per level: the brief's lanes/margins/lake/cap, special-ice share
    # climbing L2 -> L9 (.15 .21 .25 .29 .33 .37 .42 .43), every kind met so far present, the first two of a new
    # monster kind W hard >= 1.5 s (pack, centaur); table: test_ice_levels_brief.py -s.
    # Bunny Slope (plan 2026-12-11 step 4): GENTLE knobs (5-tile lanes, plain ice only, 3-5 slow wolves pacing across
    # the whole lane).
    (7, "Bunny Slope", "On ice you never stop: click (or WASD) to choose where you face. Wolves pace across the lane: circle to wait, then slide behind them. Violet portals carry you on.", 0.0, 4, GENTLE),
    (1, "Mirror Lake", "New: grab the ⛸️ skates on the pad. Purple MIRROR ice flips your steering: try it on the lake.", 0.05, 3,
     knobs(5, surfaces="m", lake="m", kinds=_W, cap=5, special_max=0.25, wolves=_WIDE)),
    (1, "Zig and Zag", "New: blue FAST ice. Same steering, much faster: turn early.", 0.1, 0,
     knobs(5, surfaces="mf", lake="f", kinds=_W, cap=6, special_max=0.30, wolves=_WIDE)),
    (15, "Frostbite Run", "New: goblin packs trot in single file. Wait for the whole file to pass.", 0.2, 30,
     knobs(4, surfaces="mf", kinds=_WP, cap=8, special_max=0.35, need={"pack": 2}, new="pack", w_hard=(1.5, 1.2))),
    (3, "Black Ice Bend", "New: black ice can't be steered, even on skates. Line up before you reach it.", 0.3, 13,
     knobs(4, lanes={"u": 5}, surfaces="mfu", lake="u", kinds=_WP, cap=9, special_max=0.40, w_hard=(None, 1.2))),
    (4, "Glacier Maze", "New: centaurs gallop down long straights. Cross behind them.", 0.4, 13,
     knobs(4, surfaces="mfu", kinds=_WPC, cap=10, special_max=0.45, need={"centaur": 2}, new="centaur", w_hard=(1.5, 1.0))),
    (1, "Teleport Tundra", "New: trolls guard the walking paths. They wind up, then lunge where you were.", 0.55, 13,
     knobs(3, lanes={"m": 4}, surfaces="mfu", kinds=_ALL, cap=11, special_max=0.50, need={"troll": 1}, new="troll", w_hard=(1.5, 0.8))),
    (8, "Ripple Rink", "New: rippled ice. It steers the same, it just looks wild.", 0.7, 5,
     knobs(3, lanes={"m": 4}, surfaces="mfu", kinds=_ALL, cap=12, ripples=True, special_max=0.55, w_hard=(None, 0.8))),
    (12, "The Long Freeze", "Everything at once. Revive each other and don't give up.", 0.85, 16, knobs(3, ripples=True, need={"troll": 1}, w_hard=(None, 0.6))),
]
ICE = [generate(seed, name, hint, hard, first=first, knobs=kn)[0] for seed, name, hint, hard, first, kn in ICE_LEVELS]

# ------------------------------------------------------------------------------------------ Polar Pickup
# Brief (docs/arcade/polar-pickup.md, plan step 11 design brief): about half on foot (packed snow and rock
# mazes), half on ice; one new thing per level; painted in polarmaps.py, measured in polarmath.py.
POLAR = polarmaps.build()

# ------------------------------------------------------------------------------------------ Shroom World (was Sugar Rush Funhouse)
# Brief (docs/arcade/escape-games.md "Shroom World brief: linear maps + race checkpoints"): one linear road per level,
# brick bands right across it as race checkpoints, and one new hazard per level; each hint names only what's new.
SHROOM_LEVELS = [  # (seed, name, hint, level, first)
    # `first`: the attempt each seed is accepted on (tech R2: one attempt each at import), from the offline
    # `shroomgen.search`; plan step 16 (level-designer) picks the final seeds. L1 hint: brief v2 S7.
    (5, "The Come-Up", "Stay on the road. Mutants cross it: wait for your window. Bands across the road are "
                       "checkpoints: safe, no way back, and crossing one brings fallen friends back. Past the middle, a "
                       "risky side path hides this level's one shroom: 1-6 eats it (+10).", 1, 0),
    (9, "Jester Alley", "New: archers. Their ring fills while they aim, then the arrows land. Go right after a volley.", 2, 0),
    (7, "Spiral Garden", "New: trolls swing flails over the narrow road. Let the ball pass, then go.", 3, 1),
    (21, "The Melting Room", "New: a necromancer haunts some stretches and comes after you. Keep moving.", 4, 0),
    (10, "Peak Experience", "New: the fire dragon. Big blasts, short windows. Breathe on the bricks.", 5, 2),
]
SUGAR = [shroomgen.generate(seed, name, hint, level, first=first)[0] for seed, name, hint, level, first in SHROOM_LEVELS]
