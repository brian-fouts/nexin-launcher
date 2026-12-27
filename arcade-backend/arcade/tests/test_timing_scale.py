import pytest

from arcade.tests import timing
from arcade.tests.timing import best_of, perf_scale, tickwise_min


class Machine:
    """A clock on which the probe takes QUIET_MS and our work what it says, all of it `slow` times longer."""

    def __init__(self, monkeypatch, slow=1.0):
        self.now, self.slow, self.probes = 0.0, slow, 0
        monkeypatch.setattr(timing.time, "thread_time", lambda: self.now)
        monkeypatch.setattr(timing, "probe", self.probe)
        monkeypatch.setitem(timing._probes, "test", None)

    def spend(self, ms):
        self.now += ms * self.slow / 1000

    def probe(self):
        self.probes += 1
        self.spend(timing.QUIET_MS)


def test_perf_scale_reads_the_ci_env_and_never_tightens(monkeypatch):
    Machine(monkeypatch)
    monkeypatch.delenv("NEXIN_PERF_SCALE", raising=False)
    assert perf_scale() == pytest.approx(1.0)
    monkeypatch.setenv("NEXIN_PERF_SCALE", "4")
    assert perf_scale() == 4.0
    monkeypatch.setenv("NEXIN_PERF_SCALE", "0.5")
    assert perf_scale() == pytest.approx(1.0)
    monkeypatch.setenv("NEXIN_PERF_SCALE", "fast")
    assert perf_scale() == pytest.approx(1.0)


@pytest.mark.parametrize("slow,scale", [(0.5, 1.0), (1.0, 1.0), (1.7, 1.7), (2.5, 2.5), (6.0, 2.5)])
def test_a_slow_machine_stretches_a_limit_up_to_two_and_a_half_times(monkeypatch, capsys, slow, scale):
    monkeypatch.delenv("NEXIN_PERF_SCALE", raising=False)
    Machine(monkeypatch, slow)
    assert perf_scale() == pytest.approx(scale)
    assert f"machine slowness {scale:.2f}" in capsys.readouterr().out


@pytest.mark.parametrize("slow,env,scale", [(2.0, "4", 4.0), (2.0, "1.5", 2.0), (6.0, "2", 2.5)])
def test_the_larger_of_the_two_counts_never_both(monkeypatch, slow, env, scale):
    monkeypatch.setenv("NEXIN_PERF_SCALE", env)
    Machine(monkeypatch, slow)
    assert perf_scale() == pytest.approx(scale)


@pytest.mark.parametrize("measure", [best_of, lambda work: tickwise_min(lambda: [timing.cpu_ms(work)])[0]])
@pytest.mark.parametrize("slow", [1.0, 1.7, 2.5, 6.0])
def test_work_twice_as_slow_fails_on_any_machine(monkeypatch, slow, measure):
    monkeypatch.delenv("NEXIN_PERF_SCALE", raising=False)
    m = Machine(monkeypatch, slow)
    limit = 3.0
    assert measure(lambda: m.spend(2 * limit)) > 1.9 * limit * min(slow, timing.SLOWEST)
    assert measure(lambda: m.spend(2 * limit)) > limit * perf_scale()
    if slow <= timing.SLOWEST:  # the same work as ever stays green
        assert measure(lambda: m.spend(0.99 * limit)) <= limit * perf_scale()


def test_five_runs_with_a_probe_before_and_after_each(monkeypatch):
    m, order = Machine(monkeypatch), []
    monkeypatch.setattr(timing, "probe", lambda: order.append("p"))
    tickwise_min(lambda: order.append("run") or [1.0])
    assert "".join(o[0] for o in order) == "prprprprprp"
    order.clear()
    best_of(lambda: order.append("run"), 2)
    assert "".join(o[0] for o in order) == "prprp" and m.probes == 0


def test_the_best_probe_counts_and_only_the_running_tests_own(monkeypatch):
    monkeypatch.delenv("NEXIN_PERF_SCALE", raising=False)
    m = Machine(monkeypatch)
    monkeypatch.setenv("PYTEST_CURRENT_TEST", "a.py::one (call)")
    best_of(lambda: None)
    m.slow = 2.0  # slow only after the runs: a quiet moment was there, so the limit stays
    assert perf_scale() == pytest.approx(1.0)
    monkeypatch.setenv("PYTEST_CURRENT_TEST", "a.py::two (call)")
    assert perf_scale() == pytest.approx(2.0)


def test_the_probe_is_always_the_same_work():
    assert timing.probe() == timing.probe() > 0
