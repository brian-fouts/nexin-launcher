

def test_seats_setting_caps_players_per_session():
    from types import SimpleNamespace
    from nexin_game.server import GameServer
    gs = GameServer.__new__(GameServer)
    gs.players_max = 10
    assert gs.seat_cap(SimpleNamespace(settings={"seats": 2})) == 2
    assert gs.seat_cap(SimpleNamespace(settings={})) == 10
