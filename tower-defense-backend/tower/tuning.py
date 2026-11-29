"""Tuning signatures (owner, 2026-11-29): every tuning pass gets a signature and its exact configuration is stored, so
play analytics always say which tuning they were played on and can be read against it later.

signature = first 16 hex of sha256 over the whole game.json, map.json and tower/sim.py (any change = a new signature).
Records: tower/data/tunings/<signature>.json = {signature, recorded, meta (pass, levels, git commit, note), curve,
config, map_sha256}; maps by content in tower/data/tunings/maps/<sha256>.json. Written by every strategy search
(tower/tools/strategies.py) and by hand edits: `python -m tower.tuning record "what changed"`. A test refuses a
game.json/map.json without a record. The backend also stores the config in the database (models.Tuning) the first time a
game is saved with it, so production data carries its own config.
"""
from __future__ import annotations

import datetime
import hashlib
import json
import subprocess
import sys
from pathlib import Path

DATA = Path(__file__).resolve().parent / "data"
TUNINGS = DATA / "tunings"


def _canon(obj) -> bytes:
    return json.dumps(obj, sort_keys=True, separators=(",", ":")).encode()


def sim_hash() -> str:
    """The game rules' code (tower/sim.py): a change to how towers or monsters behave is a new tuning too."""
    return hashlib.sha256((Path(__file__).resolve().parent / "sim.py").read_bytes()).hexdigest()[:16]


def signature(cfg: dict, game_map: dict) -> str:
    return hashlib.sha256(_canon({"config": cfg, "map": game_map, "sim": sim_hash()})).hexdigest()[:16]


def map_sha(game_map: dict) -> str:
    return hashlib.sha256(_canon(game_map)).hexdigest()


def path_for(sig: str, root: Path = TUNINGS) -> Path:
    return root / f"{sig}.json"


def load(sig: str, root: Path = TUNINGS) -> dict | None:
    p = path_for(sig, root)
    return json.loads(p.read_text()) if p.exists() else None


def _git_commit() -> str | None:
    try:
        return subprocess.run(["git", "rev-parse", "--short=12", "HEAD"], capture_output=True, text=True,
                              cwd=DATA, check=True).stdout.strip() or None
    except Exception:  # noqa: BLE001 - not a git checkout (the image): fine
        return None


def record(cfg: dict, game_map: dict, meta: dict, curve: dict | None = None, root: Path = TUNINGS) -> str:
    """Store this configuration under its signature (kept if it exists: the first record of a config wins)."""
    sig = signature(cfg, game_map)
    p = path_for(sig, root)
    if p.exists():
        return sig
    root.mkdir(parents=True, exist_ok=True)
    (root / "maps").mkdir(exist_ok=True)
    m = root / "maps" / f"{map_sha(game_map)}.json"
    if not m.exists():
        m.write_text(json.dumps(game_map, indent=1) + "\n")
    p.write_text(json.dumps({
        "signature": sig,
        "recorded": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        "meta": {"git_parent": _git_commit(), **meta},
        "curve": curve,
        "map_sha256": map_sha(game_map),
        "sim_sha256": sim_hash(),
        "config": cfg,
    }, indent=1) + "\n")
    return sig


def record_current(meta: dict) -> str:
    curve_file = DATA / "curve.json"
    curve = json.loads(curve_file.read_text()) if curve_file.exists() else None
    return record(json.loads((DATA / "game.json").read_text()), json.loads((DATA / "map.json").read_text()),
                  meta, curve)


if __name__ == "__main__":
    if len(sys.argv) < 3 or sys.argv[1] != "record":
        sys.exit('usage: python -m tower.tuning record "what changed"')
    print(record_current({"pass": "manual", "note": " ".join(sys.argv[2:])}))
