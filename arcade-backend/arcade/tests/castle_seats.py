"""Seating for Castle tests (feedback 2026-12-19 step 3): seats come only from the lobby's lineup now, so a test that
wants bots seats them per side, as the room's lineup does (room._seat_lineup: game.add_bot(team))."""


def seat_bots(g, west, east):
    """`west` bots on West and `east` on East (TEAM_SIZE a side at most), then begin()."""
    for team, n in ((0, west), (1, east)):
        for _ in range(n):
            assert g.add_bot(team)
    g.begin()
    return g
