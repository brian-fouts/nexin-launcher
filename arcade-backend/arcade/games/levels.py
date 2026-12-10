"""Level packs for the escape games. Each level: name, map (rows of tiles; see escape.py), enemies, hint.
Enemy coordinates are tile columns/rows. patrol: path of points (walks back and forth); spin: center, radius
(tiles), arms, balls per arm, dir; chase: zone (c0, r0, c1, r1), follows the nearest player inside it."""

from . import shroomgen
from .icegen import generate

# ------------------------------------------------------------------------------------------ Ice Shenanigans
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

# ------------------------------------------------------------------------------------------ Polar Pickup
POLAR = [
    {"name": "Boot Camp", "hint": "Grab the BOOTS (B) or you can't steer on ice. Pick up the penguin on the way!",
     "death": "crashed into a snowbank", "map": [
        "########################################",
        "#_____..............................####",
        "#_S_B_..............................####",
        "#_____..............................####",
        "##########...##################.....####",
        "##########___##################.....####",
        "##########_p_##################.....####",
        "##########___##################.....####",
        "###############################.....####",
        "#####..................................#",
        "#####..................................#",
        "#####..................................#",
        "#####...############################____",
        "#####___############################_E__",
        "#####_C_############################____",
        "#####___################################",
        "########################################",
     ], "enemies": []},
    {"name": "Bootless", "hint": "No boots at the start: walk onto the ice aimed right. You'll slide straight.",
     "death": "crashed into a snowbank", "map": [
        "########################################",
        "########################################",
        "#___.......................___##########",
        "#_S_......................._B_##########",
        "#___.......................___##########",
        "##########################.....#########",
        "##########################.....#########",
        "##########___..........................#",
        "##########_p_..........................#",
        "##########___..........................#",
        "##########################.........___##",
        "##########################........._E_##",
        "##########################.........___##",
        "########################################",
     ], "enemies": [
        {"type": "patrol", "path": [[20, 7], [20, 9]], "speed": 1.0, "what": "a hungry polar bear"},
     ]},
    {"name": "Penguin Parade", "hint": "Three penguins wait in side pockets. Bring them all to the exit.",
     "death": "crashed into a snowbank", "map": [
        "########################################",
        "####___####___####___###################",
        "####_p_####_p_####_p_###################",
        "####...####...####...###################",
        "#___............................____####",
        "#_S_B...........................__C_####",
        "#___............................____####",
        "##########################.........#####",
        "##########################.........#####",
        "#####...............................####",
        "#####...............................####",
        "#####...............................####",
        "#####___################################",
        "#####_E_################################",
        "#####___################################",
        "########################################",
     ], "enemies": [
        {"type": "patrol", "path": [[9, 4], [9, 6]], "speed": 1.0, "what": "a hungry polar bear"},
        {"type": "patrol", "path": [[16, 6], [16, 4]], "speed": 1.0, "what": "a hungry polar bear"},
        {"type": "patrol", "path": [[22, 9], [22, 11]], "speed": 1.2, "what": "a hungry polar bear"},
     ]},
    {"name": "Seal Patrol", "hint": "Reach a checkpoint and fallen teammates come back there.",
     "death": "crashed into a snowbank", "map": [
        "########################################",
        "#___..........___..........____#########",
        "#_SB.........._C_.........._p__#########",
        "#___..........___..........____#########",
        "###########################.....########",
        "###########################.....########",
        "#####......................___..########",
        "#####......................._C_.########",
        "#####......................___..########",
        "#####...################################",
        "#####___################################",
        "#####_E_################################",
        "#####___################################",
        "########################################",
     ], "enemies": [
        {"type": "patrol", "path": [[7, 1], [7, 3]], "speed": 1.3, "what": "a hungry polar bear"},
        {"type": "patrol", "path": [[21, 3], [21, 1]], "speed": 1.3, "what": "a hungry polar bear"},
        {"type": "spin", "c": [15, 7], "radius": 1.4, "arms": 2, "balls": 1, "speed": 1.0, "what": "a spinning orca"},
     ]},
    {"name": "The Big Thaw", "hint": "Fast ice, mirror ice, two penguins. Good luck, captain.",
     "death": "crashed into a snowbank", "map": [
        "########################################",
        "#___fffffffffffffffffffffff____#########",
        "#_SBfffffffffffffffffffffff__C_#########",
        "#___fffffffffffffffffffffff____#########",
        "###########################....#########",
        "####___####################....#########",
        "####_p_mmmmmmmmmmmmmmmmmmmmm...#########",
        "####___mmmmmmmmmmmmmmmmmmmmm...#########",
        "#######mmmmmmmmmmmmmmmmmmmmm...#########",
        "#######...##############################",
        "#######.........................___#####",
        "#######........................._p_#####",
        "#######.........................___#####",
        "#######...##############################",
        "#######___##############################",
        "#######_E_##############################",
        "########################################",
     ], "enemies": [
        {"type": "patrol", "path": [[14, 1], [14, 3]], "speed": 1.4, "what": "a hungry polar bear"},
        {"type": "spin", "c": [20, 11], "radius": 1.3, "arms": 2, "balls": 1, "speed": 1.1, "what": "a spinning orca"},
     ]},
]

# ------------------------------------------------------------------------------------------ Shroom World (was Sugar Rush Funhouse)
# Brief (docs/arcade/escape-games.md "Shroom World brief: linear maps + race checkpoints"): one linear road per level,
# brick bands right across it as race checkpoints, and one new hazard per level; each hint names only what's new.
SHROOM_LEVELS = [  # (seed, name, hint, level)
    (5, "The Come-Up", "Stay on the road. Mutants cross it: wait for your window. Brick bands across the road are "
                       "checkpoints: safe, and they save your place.", 1),
    (8, "Jester Alley", "New: archers. Their ring fills while they aim, then the arrows land. Go right after a volley.", 2),
    (13, "Spiral Garden", "New: trolls swing flails over the narrow road. Let the ball pass, then go.", 3),
    (21, "The Melting Room", "New: a necromancer haunts some stretches and comes after you. Keep moving.", 4),
    (34, "Peak Experience", "New: the fire dragon. Big blasts, short windows. Breathe on the bricks.", 5),
]
SUGAR = [shroomgen.generate(seed, name, hint, level)[0] for seed, name, hint, level in SHROOM_LEVELS]
