#!/usr/bin/env bash
# Skimmer Skirmish tech doc T7: the client's physics constants come from the server's SKIMMER_PHYS. The two JSON copies
# (the server's, written from SKIMMER_PHYS and checked by test_skimmer.py, and the client's fixture, checked against
# skimmerLogic.ts PHYS by skimmerLogic.test.ts) must be byte-identical.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
a="$ROOT/arcade-backend/arcade/games/skimmer_phys.json"
b="$ROOT/arcade-frontend/src/games/skimmerPhys.fixture.json"
cmp -s "$a" "$b" || { echo "FAIL: $a and $b differ"; diff "$a" "$b" || true; exit 1; }
echo "ok - skimmer phys copies identical"
