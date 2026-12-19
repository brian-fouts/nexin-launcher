"""sim_tests.txt: CI skips these; scripts/test-sims.sh runs them before a merge. A stale line (a renamed test) is
harmless: the test just runs in CI until someone re-lists it, so it never fails a build."""
from arcade.tests.conftest import SIM_TESTS


def test_the_list_is_not_empty_and_has_no_test_of_this_file():
    assert len(SIM_TESTS) > 100
    assert not any("test_sim_list" in n for n in SIM_TESTS)
