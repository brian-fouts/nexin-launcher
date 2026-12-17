#!/usr/bin/env python3
"""Of Fire and Fang (cto N2 + the owner's sun rule 2026-12-17): writes the client's copy of the static map and the sun
samples from the server's sources, so the two never drift.

  arcade-frontend/src/games/fangMap.json         fang_maps.export_json(MAPS[DEFAULT_MAP]), byte for byte (the view's
                                                 map_hash is the first 16 hex of its sha256: vitest fangMap.test.ts)
  arcade-frontend/src/games/fangSunSamples.json  fang_sun.samples() + fang.clock_at at the
                                                 same times (vitest fangSun.test.ts checks fangSun.ts)
  arcade-frontend/src/games/fangCrownSamples.json  fang_crowns.samples(): crown-proxy ray hits, misses and grazes
                                                 (vitest fangCrowns.test.ts checks fangCrowns.ts)

Usage: scripts/fang-map-export.py [--check]   (--check: exit 1 if either file is out of date; test_shared_art.sh)"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "arcade-backend"))
sys.path.insert(0, str(ROOT / "sdk" / "python"))
from arcade.games import fang, fang_crowns, fang_maps, fang_sun  # noqa: E402

OUT = ROOT / "arcade-frontend" / "src" / "games"


def files():
    m = fang_maps.MAPS[fang_maps.DEFAULT_MAP]
    sun = {"el_min": fang_sun.EL_MIN, "el_max": fang_sun.EL_MAX, "night_el": fang_sun.NIGHT_EL, "moon_el_max": fang_sun.MOON_EL_MAX,
           "samples": fang_sun.samples(), "edge_s": fang.EDGE_S,
           "clock": [{"t": s["t"], "speed": s["speed"], "phase": c[0], "left": round(c[1], 6), "day": c[2]}
                     for s in fang_sun.samples() for c in [fang.clock_at(s["t"], s["speed"])]]}
    return {OUT / "fangMap.json": fang_maps.export_json(m),
            OUT / "fangSunSamples.json": (json.dumps(sun, indent=1) + "\n").encode(),
            OUT / "fangCrownSamples.json": (json.dumps(fang_crowns.samples(), separators=(",", ":")) + "\n").encode()}


def main(argv):
    stale = []
    for path, data in files().items():
        if "--check" in argv:
            if not path.exists() or path.read_bytes() != data:
                stale.append(path.name)
        else:
            path.write_bytes(data)
            print(f"wrote {path.relative_to(ROOT)} ({len(data)} bytes)")
    if stale:
        print("out of date (run scripts/fang-map-export.py): " + ", ".join(stale))
        return 1
    print(f"map hash {fang_maps.map_hash(fang_maps.MAPS[fang_maps.DEFAULT_MAP])}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
