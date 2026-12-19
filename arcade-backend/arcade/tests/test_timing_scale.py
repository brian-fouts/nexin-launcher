from arcade.tests.timing import perf_scale


def test_perf_scale_reads_the_ci_env_and_never_tightens(monkeypatch):
    monkeypatch.delenv("NEXIN_PERF_SCALE", raising=False)
    assert perf_scale() == 1.0
    monkeypatch.setenv("NEXIN_PERF_SCALE", "4")
    assert perf_scale() == 4.0
    monkeypatch.setenv("NEXIN_PERF_SCALE", "0.5")
    assert perf_scale() == 1.0
    monkeypatch.setenv("NEXIN_PERF_SCALE", "fast")
    assert perf_scale() == 1.0
