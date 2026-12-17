"""Of Fire and Fang static shade layers (cto SH4): writes arcade/games/fang_shade_<map>.bin for every map, the 72 day
buckets' static shade (trees, occluders, roofed covers) on the 2 m nav cells, bit-packed + zlib with the source hash
(map hash + sun constants). Re-run after any map or sun change; `--check` exits 1 when a file is stale (a pytest does
the same). About 10 s on the Mac (one process per core).

Usage: python -m arcade.tools.fang_shade_layers [--check] [map_id ...]"""
import sys
import time
from concurrent.futures import ProcessPoolExecutor

from arcade.games import fang_maps, fang_shade, fang_sun

_SHADE = {}


def _layer(args):
    map_id, b = args
    s = _SHADE.get(map_id)
    if s is None:
        s = _SHADE[map_id] = fang_shade.Shade(fang_maps.MAPS[map_id], static=False)
    return b, s.static_layer(b)


def build(map_id):
    with ProcessPoolExecutor() as ex:
        out = dict(ex.map(_layer, [(map_id, b) for b in range(fang_sun.BUCKETS)]))
    return [out[b] for b in range(fang_sun.BUCKETS)]


def stale(map_id) -> bool:
    m = fang_maps.MAPS[map_id]
    path = fang_shade.layer_path(map_id)
    if not path.exists():
        return True
    head, _ = fang_shade.read_header(path)
    return head is None or head["src"] != fang_shade.source_hash(m)


def main(argv):
    check = "--check" in argv
    ids = [a for a in argv if not a.startswith("--")] or list(fang_maps.MAPS)
    bad = []
    for map_id in ids:
        if check:
            if stale(map_id):
                bad.append(map_id)
            continue
        t = time.time()
        layers = build(map_id)
        path = fang_shade.write_file(fang_maps.MAPS[map_id], layers)
        print(f"wrote {path.name}: {len(layers)} buckets, {path.stat().st_size} bytes, {time.time() - t:.1f} s")
    if bad:
        print("stale (run python -m arcade.tools.fang_shade_layers): " + ", ".join(bad))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
