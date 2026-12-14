"""Level packs for the escape games. Each level: name, map (rows of tiles; see escape.py), enemies, hint.
Enemy coordinates are tile columns/rows. patrol: path of points (walks back and forth); spin: center, radius
(tiles), arms, balls per arm, dir; chase: zone (c0, r0, c1, r1), follows the nearest player inside it."""

from . import polarmaps, shroomgen
from .icegen import DEFAULT, GENTLE, generate

# ------------------------------------------------------------------------------------------ Ice Shenanigans
# owner: every maze is big (about 20 screens, 3-5 minutes, 30-100 turns) and the camera follows you across it;
ICE_LEVELS = [  # (seed, name, hint, hard, first, knobs)
    # generated from fixed seeds (icegen.py); the first two are the gentle ones that teach the ice.
    # `first` is the attempt each seed is accepted on (tech S6a): the maps stay the same and each takes one attempt.
    # Bunny Slope (plan 2026-12-11 step 4): GENTLE knobs (5-tile lanes, plain ice only, 3-5 slow wolves pacing across
    # the whole lane); its seed/first come from the offline search `python -m arcade.games.icegen` (tech I8).
    (7, "Bunny Slope", "On ice you never stop: click (or WASD) to choose where you face. Wolves pace across the lane: circle to wait, then slide behind them. Violet portals carry you on.", 0.0, 4, GENTLE),
    (2, "Zig and Zag", "Grab the ⛸️ skates on the start pad: with them you steer on purple MIRROR ice (reversed!) and blue FAST ice.", 0.1, 6, DEFAULT),
    (3, "Frostbite Run", "A long way out. Blue streaks are FAST ice, purple is MIRROR; violet portals carry you on.", 0.2, 35, DEFAULT),
    (11, "Glacier Maze", "Brick pads with a stone post are MILESTONES: your team regroups there. Black ice can't be steered.", 0.45, 3, DEFAULT),
    (23, "Teleport Tundra", "Walking paths of brick, grass and festive snow: no sliding there. Boost (Space) on long straights.", 0.65, 0, DEFAULT),
    (37, "The Long Freeze", "Everything at once. Revive each other and don't give up.", 0.85, 12, DEFAULT),
]
ICE = [generate(seed, name, hint, hard, first=first, knobs=kn)[0] for seed, name, hint, hard, first, kn in ICE_LEVELS]

# ------------------------------------------------------------------------------------------ Polar Pickup
# Brief (docs/arcade/polar-pickup.md, plan step 11 design brief): about half on foot (packed snow and rock
# mazes), half on ice; one new thing per level; painted in polarmaps.py, measured in polarmath.py.
POLAR = polarmaps.build()

# ------------------------------------------------------------------------------------------ Shroom World (was Sugar Rush Funhouse)
# Brief (docs/arcade/escape-games.md "Shroom World brief: linear maps + race checkpoints"): one linear road per level,
# brick bands right across it as race checkpoints, and one new hazard per level; each hint names only what's new.
SHROOM_LEVELS = [  # (seed, name, hint, level)
    (5, "The Come-Up", "Stay on the road. Mutants cross it: wait for your window. Bands across the road are "
                       "checkpoints: safe, no way back, and crossing one brings fallen friends back. Shrooms go to your bag: 1-6 eats one, three active at once is a "
                       "bad trip.", 1),
    (9, "Jester Alley", "New: archers. Their ring fills while they aim, then the arrows land. Go right after a volley.", 2),
    (7, "Spiral Garden", "New: trolls swing flails over the narrow road. Let the ball pass, then go.", 3),
    (21, "The Melting Room", "New: a necromancer haunts some stretches and comes after you. Keep moving.", 4),
    (10, "Peak Experience", "New: the fire dragon. Big blasts, short windows. Breathe on the bricks.", 5),
]
SUGAR = [shroomgen.generate(seed, name, hint, level)[0] for seed, name, hint, level in SHROOM_LEVELS]
