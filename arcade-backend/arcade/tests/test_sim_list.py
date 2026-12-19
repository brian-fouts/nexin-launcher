"""sim_tests.txt (CI skips these; scripts/test-sims.sh runs them before a merge) names real tests: a stale line
would silently stop a renamed simulation from running anywhere but CI."""
import re
from pathlib import Path

from arcade.tests.conftest import SIM_TESTS

ROOT = Path(__file__).resolve().parents[2]


def test_every_listed_simulation_names_a_test_function_in_its_file():
    missing = []
    for nodeid in SIM_TESTS:
        path, *rest = nodeid.split("::")
        func = re.sub(r"\[.*\]$", "", rest[-1])
        f = ROOT / path
        if not f.exists() or not re.search(rf"def {re.escape(func)}\(", f.read_text()):
            missing.append(nodeid)
    assert not missing, missing


def test_the_list_is_not_empty_and_has_no_test_of_this_file():
    assert len(SIM_TESTS) > 100
    assert not any("test_sim_list" in n for n in SIM_TESTS)
