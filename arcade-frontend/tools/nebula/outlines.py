"""The six hull outlines seen from above (docs/art/nexin-nebula.md "The six ships"), nose = +x, world px: the left half
from nose to tail. The Scout's model is built on its outline; the other five follow the brief for release 3 ("B. Outlines"),
which leaves room up to 1.35 r for longer engines and guns. `holes` are open slots; `r` is the hit radius (Balance v1)."""

HULLS = {
    "scout": dict(r=15, size=(40, 25), half=[(20, 0), (18.6, 1.4), (11, 4.3), (4, 6.7), (-3, 8.5), (-7, 9.1), (-11.6, 12.5),
             (-16.0, 12.5), (-14.0, 7.6), (-16, 5.3), (-19.9, 4.0), (-19.9, 0)], holes=[]),
    "interceptor": dict(r=17, size=(40, 32), half=[(-1, 0), (-1, 3.6), (4, 4.8), (20.2, 4.6), (21, 5.8), (19.5, 8.4), (10, 12.4), (2, 16.2), (-6, 16.2), (-11, 12),
             (-15, 10.6), (-16.5, 6.2), (-19.2, 4.8), (-19.2, 1.2), (-17, 0.9), (-17, 0)], holes=[]),
    "fighter": dict(r=19, size=(45, 41), half=[(23.5, 0), (23.5, 1.8), (15, 2.6), (10, 5.4), (4.5, 6.2), (3.5, 20.5), (-6, 20.5), (-7.5, 8), (-14, 7.6), (-18, 6.6),
             (-21.4, 4.6), (-21.4, 0)], holes=[]),
    "gunship": dict(r=23, size=(49, 48), half=[(25, 0), (25, 4.4), (21, 6.4), (20.5, 14.5), (15, 21.5), (6, 24), (-4.5, 23), (-13, 19.6), (-19, 14.6), (-21, 12.6),
             (-24, 11.4), (-24, 0)], holes=[]),
    "frigate": dict(r=26, size=(62, 38), half=[(32, 0), (32, 4.2), (27, 5.4), (27, 14), (24, 19), (-15, 19), (-20, 17.5), (-25, 16.5), (-28, 12), (-30, 8), (-30, 3),
             (-27, 3), (-27, 0)], holes=[[(21, -5.2), (21, 5.2), (6, 5.2), (6, -5.2)], [(1, -5.2), (1, 5.2), (-15, 5.2), (-15, -5.2)]]),
    "dreadnought": dict(r=32, size=(77, 58), half=[(39.5, 0), (39.5, 5), (35, 5), (34, 15), (30, 23), (17, 25), (12, 13), (0, 12), (-4, 18), (-8, 29), (-22, 29),
             (-26, 23), (-32.7, 19.8), (-35, 12), (-37, 9), (-37, 0)], holes=[]),
}

def closed(name):
    h = HULLS[name]["half"]
    return list(h) + [(x, -y) for x, y in h if y > 1e-6][::-1]
