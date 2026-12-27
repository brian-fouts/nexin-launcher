"""Load-robust cost measurements for the tick/generation budget tests.

The deploy gate runs the suites on a Mac shared with other sessions' Docker jobs. Wall time there measures the other
jobs; even this thread's CPU time grows when the VM's vCPU is preempted or the thread lands on an efficiency core.
Noise only ever makes a run slower, never faster, so the budgets are checked against the best of several runs:
- cpu_ms: this thread's CPU time of one call, in ms;
- best_of: the cheapest of n calls (a one-off cost: a level generation, a map load);
- tickwise_min: a deterministic scenario replayed n times, each tick's cheapest run, so a real per-tick spike (it
  happens on every replay) still counts while a spike from load (on one replay) does not.
A real slowdown in our code is in every run, so the best run still shows it: the budgets are unchanged.

When the Mac is busy for the whole of a test even the best run is slow. So a fixed piece of plain Python (`probe`) is timed
before and after every run, and `perf_scale` stretches a limit by how much slower than on a quiet Mac its best time in this
test was: at least 1, at most SLOWEST, and never on top of NEXIN_PERF_SCALE (the larger of the two counts). A change in our
code doesn't touch the probe, so work that became slower still fails.
"""
import math
import os
import time


QUIET_MS = 4.53  # `probe` on a quiet Mac (Apple M2, load 3, in the test container with Python 3.15.3): the best of 900
PROBE_LOOPS = 36000
SLOWEST = 2.5
_probes = {"test": None, "best": math.inf}  # the running test and its best probe, ms


def probe() -> int:
    """Always the same work, some 5 ms: calls, attributes, lists, dicts and floats, as in a tick; it keeps nothing."""
    cells, seen, total = [float(i % 7) for i in range(64)], {}, 0.0
    for i in range(PROBE_LOOPS):
        k = i & 63
        x = cells[k] * 0.5 + 1.0
        if x > 3.0:
            x = min(x, 3.0)
        cells[k] = x
        seen[k] = seen.get(k, 0) + 1
        total += math.hypot(x, k)
    return int(total)


def _take_probe():
    test = os.environ.get("PYTEST_CURRENT_TEST", "").split(" ")[0]
    if _probes["test"] != test:
        _probes.update(test=test, best=math.inf)
    _probes["best"] = min(_probes["best"], cpu_ms(probe))


def slowness() -> float:
    """How much slower this machine was during the running test than a quiet Mac, by the best probe: 1 to SLOWEST."""
    for _ in range(3):  # also for a test that times its runs itself
        _take_probe()
    return min(SLOWEST, max(1.0, _probes["best"] / QUIET_MS))


def perf_scale() -> float:
    """What a time limit is multiplied by: the larger of this machine's slowness now and NEXIN_PERF_SCALE, which CI on the
    Pis exports (~3-4x slower per core than the Mac the budgets were set on)."""
    try:
        fixed = max(1.0, float(os.environ.get("NEXIN_PERF_SCALE", "1")))
    except ValueError:
        fixed = 1.0
    slow = slowness()
    print(f"machine slowness {slow:.2f} (probe {_probes['best']:.2f} ms, quiet {QUIET_MS:.2f} ms), limits x {max(fixed, slow):.2f}")
    return max(fixed, slow)


def _runs(fn, n) -> list:
    """`fn` n times, with a probe before and after each run."""
    out = []
    _take_probe()
    for _ in range(n):
        out.append(fn())
        _take_probe()
    return out


def cpu_ms(fn) -> float:
    t0 = time.thread_time()
    fn()
    return (time.thread_time() - t0) * 1000


def best_of(fn, n=5) -> float:
    return min(_runs(lambda: cpu_ms(fn), n))


def tickwise_min(run, n=5) -> list[float]:
    """`run()` builds the scenario afresh and returns its per-tick costs (cpu_ms); returns each tick's cheapest."""
    runs = _runs(run, n)
    assert len({len(r) for r in runs}) == 1, "the scenario must replay the same ticks every time"
    return [min(col) for col in zip(*runs)]
