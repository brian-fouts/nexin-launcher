"""Ice Shenanigans levels. Each level: name, map (rows of tiles; see gamekit/escape.py), enemies, hint.
Enemy coordinates are tile columns/rows. patrol: path of points (walks back and forth); spin: center, radius
(tiles), arms, balls per arm, dir; chase: zone (c0, r0, c1, r1), follows the nearest player inside it."""

from .icegen import generate

ICE = [  # owner: every maze is big (about 20 screens, 3-5 minutes, 30-100 turns) and the camera follows you across it;
    # generated from fixed seeds (icegen.py); the first two are the gentle ones that teach the ice
    generate(seed, name, hint, hard)[0] for seed, name, hint, hard in [
        (1, "Bunny Slope", "On ice you never stop: click (or WASD) to choose where you face. Grab the ⛸️ skates on the start pad.", 0.0),
        (2, "Zig and Zag", "Skates let you steer on purple MIRROR ice (reversed!) and blue FAST ice. Violet portals carry you on.", 0.1),
        (3, "Frostbite Run", "A long way out. Blue streaks are FAST ice, purple is MIRROR; violet portals carry you on.", 0.2),
        (11, "Glacier Maze", "Brick pads with a stone post are MILESTONES: your team regroups there. Black ice can't be steered.", 0.45),
        (23, "Teleport Tundra", "Walking paths of brick, grass and festive snow: no sliding there. Boost (Space) on long straights.", 0.65),
        (37, "The Long Freeze", "Everything at once. Revive each other and don't give up.", 0.85),
    ]
]
