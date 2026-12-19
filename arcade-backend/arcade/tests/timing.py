"""Load-robust cost measurements for the tick/generation budget tests.

The deploy gate runs the suites on a Mac shared with other sessions' Docker jobs. Wall time there measures the other
jobs; even this thread's CPU time grows when the VM's vCPU is preempted or the thread lands on an efficiency core.
Noise only ever makes a run slower, never faster, so the budgets are checked against the best of several runs:
- cpu_ms: this thread's CPU time of one call, in ms;
- best_of: the cheapest of n calls (a one-off cost: a level generation, a map load);
- tickwise_min: a deterministic scenario replayed n times, each tick's cheapest run, so a real per-tick spike (it
  happens on every replay) still counts while a spike from load (on one replay) does not.
A real slowdown in our code is in every run, so the best run still shows it: the budgets are unchanged.
"""
import os
import time


def perf_scale() -> float:
    """CI on the Pis exports NEXIN_PERF_SCALE (~3-4x slower per core than the Mac the budgets were set on)."""
    try:
        return max(1.0, float(os.environ.get("NEXIN_PERF_SCALE", "1")))
    except ValueError:
        return 1.0


def cpu_ms(fn) -> float:
    t0 = time.thread_time()
    fn()
    return (time.thread_time() - t0) * 1000


def best_of(fn, n=5) -> float:
    return min(cpu_ms(fn) for _ in range(n))


def tickwise_min(run, n=3) -> list[float]:
    """`run()` builds the scenario afresh and returns its per-tick costs (cpu_ms); returns each tick's cheapest."""
    runs = [run() for _ in range(n)]
    assert len({len(r) for r in runs}) == 1, "the scenario must replay the same ticks every time"
    return [min(col) for col in zip(*runs)]
