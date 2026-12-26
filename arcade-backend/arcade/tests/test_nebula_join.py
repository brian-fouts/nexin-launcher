"""Who flies what in Nexin Nebula: teams, seats, leaving and coming back, through the game, the Room and the real SDK
GameServer (docs/tech/nexin-nebula.md J1, J6-J13); and the life records (L1-L5)."""
import collections
import json
import math
import random

import pytest
from nexin_game import GameServer, SeatError
from prometheus_client import REGISTRY

from arcade import catalog, metrics, room as room_mod
from arcade.games import nebula, nebula_data as D
from arcade.games.nebula import DEAD, DOCKED, FLYING
from arcade.room import Room
from arcade.tests.conftest import Clock, Sock, lineup, make_room, seat
from arcade.tests.nebula_kit import DT, OFF, ON, game, put, run, team

SLUG = "nexin-nebula"
teams_ = pytest.mark.parametrize("teams", D.TEAM_COUNTS)


def here(g) -> list:
    return [sum(s.here for s in team(g, t)) for t in range(g.nteams)]


def twelve(g) -> None:
    assert len(g.ships) == 12 and sorted(s.i for s in g.ships) == list(range(12))
    assert [len(team(g, t)) for t in range(g.nteams)] == [g.per_team] * g.nteams
    pids = [s.pid for s in g.ships if s.pid]
    assert len(pids) == len(set(pids)) and set(g.names) == set(pids)
    assert len(g.bots) == sum(s.bot for s in g.ships)


# ================================================================================================ which team, which ship
@teams_
def test_lobby_people_spread_evenly_and_bots_fill_the_rest(teams):
    for people in (1, 5, 12):
        g = game(teams, begin=False)
        for i in range(people):
            assert g.add_player(f"p{i}", f"N{i}")
        g.begin()
        twelve(g)
        assert max(here(g)) - min(here(g)) <= 1 and sum(here(g)) == people and len(g.bots) == 12 - people


def test_ties_go_to_fewest_people_then_kills_then_chance():
    g = game(3)
    g.score = [5, 2, 9]
    for i, want in enumerate((1, 0, 2, 1, 0, 2)):
        g.add_player(f"p{i}", "x")
        assert g.ship_of(f"p{i}").team == want
    picked = collections.Counter()
    for seed in range(60):
        g = game(4, seed=seed)
        g.add_player("a", "x")
        picked[g.ship_of("a").team] += 1
    assert len(picked) == 4 and min(picked.values()) >= 5


def test_two_seats_left_seconds_ago_never_outrank_the_kills():
    for seed in range(40):
        g = game(2, begin=False, seed=seed)
        for i in range(12):
            g.add_player(f"p{i}", "x")
        g.begin()
        g.score = [3, 50]
        g.set_connected(team(g, 1)[0].pid, False)
        run(g, 4, 1.0)
        g.set_connected(team(g, 0)[0].pid, False)
        run(g, 3, 1.0)
        g.add_player("new", "y")
        assert g.ship_of("new").team == 0


def test_a_joiner_takes_a_bots_seat_and_only_without_one_the_seat_left_longest_ago():
    g = game(begin=False)
    for i in range(11):
        g.add_player(f"p{i}", "x")
    g.begin()
    a, b, c = [s.pid for s in team(g, 0) if s.pid][:3]
    for pid in (b, a, c):
        g.set_connected(pid, False)
        run(g, 2)
    slot = {p: g.ship_of(p) for p in (a, b, c)}
    bot = next(s for s in g.ships if s.bot)
    g.add_player("first", "y")
    assert g.ship_of("first") is bot and all(g.ship_of(p) is slot[p] for p in slot)
    for i, pid in enumerate((b, a, c)):
        g.add_player(f"new{i}", "y")
        assert g.ship_of(f"new{i}") is slot[pid] and g.ship_of(pid) is None and pid in g.saved
    assert not g.add_player("late", "z")  # full
    twelve(g)


def rich(g, pid, **more):
    """In flight, with everything a person can lose."""
    s = put(g, g.ship_of(pid), 3000, 1000)
    s.owned.add("gunship")
    s.cls, s.gold, s.kills, s.deaths, s.streak, s.survived = "gunship", 640.0, 7, 2, 4, 90.0
    s.parts["engine"], s.paid = 2, {"frigate": 410}
    s.refit()
    for k, v in more.items():
        setattr(s, k, v)
    return s


KEEPS = ("who", "cls", "owned", "kills", "deaths", "streak", "parts", "paid", "gold", "survived")


def what(s) -> dict:
    return {k: (dict if isinstance(getattr(s, k), dict) else set if isinstance(getattr(s, k), set) else lambda v: v)(getattr(s, k)) for k in KEEPS}


@pytest.mark.parametrize("how", ["the line broke", "they said so"])
def test_really_gone_their_ship_leaves_with_them_and_comes_back_with_them(how):
    g = game(begin=False)
    g.add_player("p", "Ann")
    g.set_connected("p", True)
    g.begin()
    s = rich(g, "p")
    t, had, bounty = s.team, what(s), g.bounty(s)
    g.score = [9, 5]
    others = [(o.gold, o.kills, o.assists) for o in g.ships if o is not s]
    if how == "they said so":
        g.command("p", {"act": "leave"})
        g.set_connected("p", False)
    else:
        g.set_connected("p", False)
        run(g, D.RELOAD - 0.1)
        assert s.pid == "p" and s.state == FLYING and g.name_of(s) == "Ann" and not g._scoreboard()[s.i][2]
        had["gold"] = s.gold  # it was still in the match, and earned like any ship
        had["survived"] = s.survived
        run(g, 0.2)
    assert s.bot and g.ship_of("p") is None and "p" not in g.names and s.state == DOCKED and g.name_of(s) == s.bot_name
    assert (s.cls, s.owned, s.parts["engine"], s.paid, s.kills, s.deaths, s.streak) == ("scout", {"scout"}, 0, {}, 0, 0, 0)
    assert s.who != had["who"] and s.gold <= g._start_gold() + 1 and g.score == [9, 5]
    if how == "they said so":
        assert [(o.gold, o.kills, o.assists) for o in g.ships if o is not s] == others
    run(g, 300)
    g.add_player("p", "Ann")
    s = g.ship_of("p")
    assert s.state == DEAD and g.view("p")["me"]["back"] == D.RESPAWN and "by" not in g.view("p")["me"]  # as after a death
    run(g, D.RESPAWN + 0.1)
    assert s.team == t and s.state == DOCKED and what(s) == {**had, "gold": pytest.approx(had["gold"], abs=60),
                                                              "survived": pytest.approx(had["survived"], abs=0.2)}
    put(g, s, 3000, 1000)
    assert g.bounty(s) >= bounty  # going away lowers no bounty
    twelve(g)


def test_gone_within_seconds_of_a_hit_costs_what_a_death_costs_and_pays_nobody():
    for ago, dead in ((D.KILL_CREDIT - 1, True), (D.KILL_CREDIT + 1, False)):
        g = game(begin=False)
        g.add_player("p", "Ann")
        g.begin()
        g.t = 100.0
        s = rich(g, "p")
        foe = team(g, 1 - s.team)[0]
        g._hurt(s, 1, "light", foe.team, foe)
        s.hit_at = g.t - ago
        g.command("p", {"act": "leave"})
        g.set_connected("p", False)
        rec = g.saved["p"]
        assert (rec["gold"], rec["deaths"], rec["streak"]) == ((320, 3, 0) if dead else (640, 2, 4))
        assert (foe.kills, foe.gold, g.score) == (0, foe.gold, [0, 0]) and rec["paid"] == {"frigate": 410}
        g.add_player("p", "Ann")
        g.command("p", {"act": "leave"})
        g.set_connected("p", False)
        assert g.saved["p"]["gold"] == rec["gold"]  # once


def test_a_death_isnt_paid_twice_by_leaving_while_dead():
    g = game(begin=False)
    g.add_player("p", "Ann")
    g.begin()
    s = rich(g, "p")
    g._hurt(s, 1e5, "light", 1 - s.team, None)
    assert (s.state, s.gold, s.deaths) == (DEAD, 320, 3)
    g.set_connected("p", False)
    g.command("p", {"act": "leave"})
    run(g, D.RELOAD + 0.1)
    assert g.saved["p"]["deaths"] == 3 and g.saved["p"]["survived"] == 0 and g.saved["p"]["gold"] == pytest.approx(320, abs=60)


def test_leaving_saves_no_time():
    """Hull 5 and the last hit 11 s ago, or a respawn just begun: gone and back isn't quicker than staying."""
    def match():
        g = game(begin=False)
        g.add_player("p", "Ann")
        g.set_connected("p", True)
        g.begin()
        return g, rich(g, "p")

    def there_and_back(g):
        g.command("p", {"act": "leave"})
        g.set_connected("p", False)
        run(g, 60)
        g.add_player("p", "Ann")
        g.set_connected("p", True)
        return g.ship_of("p")
    g, s = match()
    g._hurt(s, 1e5, "light", 1 - s.team, None)
    run(g, 1)
    s = there_and_back(g)
    assert s.state == DEAD and s.respawn_at - g.t == pytest.approx(D.RESPAWN - 1, abs=0.05) and s.deaths == 3
    run(g, 2)
    s = there_and_back(g)  # again: it goes on where it was
    assert s.state == DEAD and s.respawn_at - g.t == pytest.approx(D.RESPAWN - 3, abs=0.05) and s.deaths == 3
    run(g, D.RESPAWN - 2.9)
    assert s.state == DOCKED and s.hull == s.hull_max
    s = there_and_back(g)
    assert s.state == DOCKED  # left in the dock: nothing to wait for

    g, s = match()
    s.hull = 5.0
    s = there_and_back(g)
    g.command("p", {"seq": 1, "mx": 0, "my": 0, "life": s.life})
    for i in range(round((D.RESPAWN - 0.1) / DT)):
        g.command("p", {"seq": 2 + i, "mx": 1, "my": 0, "life": s.life})
        assert s.state == DEAD and not g.can_shop(s)
        g.step(DT)

    g, s = match()
    s.hull = 5.0
    g.set_connected("p", False)  # a reload: the same ship, as it was
    run(g, D.RELOAD - 1)
    g.set_connected("p", True)
    assert s.state == FLYING and s.hull < 20 and g.ship_of("p") is s


def test_staying_after_all_forgets_the_goodbye():
    g = game(begin=False)
    g.add_player("p", "Ann")
    g.set_connected("p", True)
    g.begin()
    g.command("p", {"act": "leave"})
    g.command("p", {"seq": 1, "mx": 0, "my": 0})
    g.set_connected("p", False)
    assert g.ship_of("p") is not None


def test_a_joiner_never_gets_the_bots_ship():
    g = game()
    for s in g.ships:
        s.gold, s.kills, s.cls = 9000.0, 5, "gunship"
        s.owned.add("gunship")
        s.parts["engine"] = 3
        s.refit()
        put(g, s, 3000, 1000)
    g.add_player("p", "x")
    s = g.ship_of("p")
    assert (s.state, s.cls, s.owned, s.parts["engine"], s.kills, s.gold) == (DOCKED, "scout", {"scout"}, 0, 0, g._start_gold())


def test_a_page_reload_keeps_the_ship():
    g = game(begin=False)
    for i in range(10):
        g.add_player(f"p{i}", "x")
    g.begin()
    s = g.ship_of("p3")
    put(g, s, 3000, 1000)
    s.gold, s.kills = 777, 4
    g.set_connected("p3", False)
    run(g, 5)
    g.add_player("new", "y")  # another ship is free: this one waits for its person
    assert g.ship_of("p3") is s
    g.set_connected("p3", True)
    assert s.kills == 4 and s.here and g.ship_of("p3") is s


@pytest.mark.parametrize("seconds", [1, 5, 9])
def test_back_in_the_dock_the_ship_faces_the_station_again(seconds):
    """A reload: the new page's mouse hasn't said anything yet."""
    for teams in (2, 3, 4):
        g = game(teams, begin=False, idle_bots=False)
        g.add_player("p", "x")
        g.begin()
        s = g.ship_of("p")
        start = s.aim
        g.set_connected("p", False)
        run(g, seconds)
        s.aim = start + 0.5  # wherever the mouse was
        g.set_connected("p", True)
        assert s.state == DOCKED and s.aim == start and g._me(s)["aim"] == round(start, 4)
        g.command("p", {"seq": 1, "mx": 0, "my": 0})
        g.step(DT)
        g.command("p", {"seq": 2, "mx": 1, "my": 0, "life": s.life})
        g.step(DT)
        assert s.state == FLYING and math.atan2(s.vy, s.vx) == pytest.approx(start)


def test_someone_evicted_comes_back_to_their_team_with_their_record():
    g = game(begin=False)
    for i in range(12):
        g.add_player(f"p{i}", "x")
    g.begin()
    s = g.ship_of("p0")
    s.gold, s.kills, s.streak = 640, 7, 3
    s.parts["engine"] = 2
    s.paid = {"gunship": 410}
    t, who = s.team, s.who
    g.set_connected("p0", False)
    g.add_player("new", "y")
    fresh = g.ship_of("new")
    assert fresh is s and (s.kills, s.parts["engine"], s.cls, s.paid) == (0, 0, "scout", {}) and s.who != who and s.state == DOCKED
    assert g.ship_of("p0") is None and "p0" not in g.names
    other = next(x for x in team(g, t) if x.pid != "new")
    g.set_connected(other.pid, False)
    g.add_player("p0", "x")
    back = g.ship_of("p0")
    assert back.team == t and (back.gold, back.kills, back.streak, back.parts["engine"], back.who, back.paid) == (640, 7, 3, 2, who, {"gunship": 410})
    twelve(g)


def test_saved_ships_are_bounded():
    g = game(begin=False)
    for i in range(12):
        g.add_player(f"p{i}", "x")
    g.begin()
    for i in range(200):
        pid = g.ships[i % 12].pid
        g.set_connected(pid, False)
        assert g.add_player(f"q{i}", "x")
    assert len(g.saved) == D.SAVED_MAX and len(g.names) == len(g.connected) == 12
    twelve(g)


def test_late_joiners_start_with_the_average_income():
    g = game()
    g.t = 600.0
    g.add_player("p", "x")
    from arcade.games import nebula_math as M
    assert g.ship_of("p").gold == M.catch_up(600) > 1000


def test_a_newcomer_waits_in_the_dock_and_can_shop_before_the_first_launch():
    """A bare Scout has a third of an even chance against a full one: their catch-up gold must be spendable at once."""
    g = game(on={"garage": True, "hulls": False})
    g.t = 600.0
    g.add_player("p", "x")
    g.set_connected("p", True)
    s = g.ship_of("p")
    run(g, 10)  # they load, and look around
    me = g.view("p")["me"]
    assert (me["st"], me["shop"], me.get("auto")) == ("docked", True, None) and me["gold"] > 1000
    for item in ("needle", "engine1", "shield1"):
        g.command("p", {"act": "buy", "item": item})
    assert s.gun == "needle" and s.parts == {"engine": 1, "shield": 1, "repair": 0} and s.state == "docked"
    off = game(on=OFF)
    off.t = 600.0
    off.add_player("p", "x")
    assert off.ship_of("p").gold == 0


def test_a_ship_left_in_flight_is_yours_all_the_time():
    g = game(begin=False)
    g.add_player("p", "x")
    g.begin()
    s = g.ship_of("p")
    put(g, s, 3000, 1000)
    s.fire = True
    s.mx, s.charge = 1.0, 0.5
    g.set_connected("p", False)
    assert not s.bot and (s.mx, s.fire, s.charge) == (0, False, 0)  # nothing stays held
    g.set_connected("p", True)
    assert not s.bot and "auto" not in g.view("p")["me"]
    g.command("p", {"seq": 1, "mx": 0, "my": 1, "aim": 0, "dist": 9, "fire": False, "press": 0})
    assert s.my == 1


def test_a_new_page_starts_its_numbers_again():
    g = game(begin=False)
    g.add_player("p", "x")
    g.begin()
    s = g.ship_of("p")
    g.command("p", {"seq": 900, "press": 40, "mx": 1})
    g.set_connected("p", False)
    g.set_connected("p", True)
    g.command("p", {"seq": 0, "press": 1, "mx": 0.5})
    assert s.seq == 0 and s.mx == 0.5 and s.click_at == g.t


# ================================================================================================ through the Room and SDK
class Matchmaker:
    """Answers the ticket checks: a ticket is "session:identity"."""

    def __init__(self):
        self.posts = []

    def post(self, path, body):
        self.posts.append((path, body))
        if path == "tickets/validate":
            sid, who = body["ticket"].split(":")
            return {"session_id": sid, "identity_id": who, "name": who.upper(), "role": "player", "kind": "alias"}
        return {}


def real_room(people=("a",), clock=None):
    spec = catalog.GAMES[SLUG]
    gs = GameServer(Matchmaker(), name=spec.name, frontend_url="https://x", control_url="https://x/", players=spec.players,
                    watchers_max=5, roster=spec.roster, connect_path="", settings_schema=spec.schema, lobby=spec.lobby,
                    roster_locked=spec.roster_locked, clock=clock or Clock())
    body = {"settings": {}, "watchers_allowed": True, "creator": {"identity_id": people[0]}, "lineup": lineup(list(people))}
    status, made = gs.handle_control({"Authorization": f"Bearer {gs.control_token}"}, body)
    assert status == 201, made
    s = gs.sessions[made["session_id"]]
    return gs, s, Room(spec, s, gs, rng=random.Random(1), load_gate=False, clock=clock or Clock())


async def come(gs, s, r, who):
    st, sock = gs.join(f"{s.session_id}:{who}"), Sock()
    assert await r.connect(sock, st) == "player"
    return sock, st


async def go(gs, r, sock, st):
    await r.disconnect(sock)
    gs.disconnect(st)


@pytest.mark.asyncio
async def test_thirty_people_in_turn_through_one_match():
    gs, s, r = real_room()
    inside = [await come(gs, s, r, "a")]
    assert r.phase == "playing"
    for i in range(29):
        while len(inside) > 11 - i % 3:
            await go(gs, r, *inside.pop(0))
        inside.append(await come(gs, s, r, f"p{i}"))
        for _ in range(3):
            r.tick(DT)
        await r.broadcast()
        g = r.game
        assert len(g.ships) == 12 and sum(g.connected[p] for p in g.names) == len(inside) == len(r.order)
        assert len(r.room_view()["players"]) <= 12
        assert "me" in inside[-1][0].states()[-1]["g"]
        twelve(g)
    assert len(r.ever) == 30
    for sock, st in inside[:]:
        await go(gs, r, sock, st)
    assert r.order == [] and s.connected_players() == []
    for _ in range(round(D.RELOAD / DT) + 40):
        r.game.step(DT)
    assert len(r.game.bots) == 12 and not r.game.names


@pytest.mark.asyncio
async def test_two_people_race_for_the_last_seat():
    gs, s, r = real_room()
    for who in ["a"] + [f"p{i}" for i in range(10)]:
        await come(gs, s, r, who)
    x, y = f"{s.session_id}:x", f"{s.session_id}:y"  # both hold a good ticket
    first = gs.join(x)
    with pytest.raises(SeatError, match="full"):
        gs.join(y)
    sock = Sock()
    assert await r.connect(sock, first) == "player" and sum(here(r.game)) == 12
    await go(gs, r, sock, first)
    sock, _ = await come(gs, s, r, "y")  # free again
    assert "me" in sock.states()[-1]["g"] or r.game.ship_of(r.ords["y"])


@pytest.mark.asyncio
async def test_a_lobby_player_who_never_came_is_a_bot_and_can_still_come():
    clock = Clock()
    gs, s, r = real_room(("a", "b", "c"), clock)
    await come(gs, s, r, "a")
    assert r.phase == "starting"
    clock.t += room_mod.STARTING_SECONDS + 0.1
    r.housekeep()
    assert r.phase == "playing" and len(r.order) == 1 and sum(here(r.game)) == 1 and len(r.game.names) == 1
    await come(gs, s, r, "c")
    assert sorted(here(r.game)) == [1, 1] and len(r.order) == 2


@pytest.mark.asyncio
async def test_the_rooms_list_follows_who_is_here_and_stays_after_the_end():
    r = make_room(SLUG, {}, lineup(["a", "b"]))
    a, b, b2 = Sock(), Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    pb = r.ords["b"]
    await r.connect(b2, seat("b"))
    await r.disconnect(b)
    assert pb in r.order  # their other tab is still open
    await r.disconnect(b2)
    assert pb not in r.order and pb in r.game.names
    await r.connect(b, seat("b"))
    assert r.order.count(pb) == 1
    r.game.result = "Blue won"
    r.tick(DT)
    await r.disconnect(b)
    assert pb in r.order


@pytest.mark.asyncio
async def test_locked_games_keep_their_list():
    r = make_room("bounty-hunters", {}, lineup(["a", "b"]))
    a, b = Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    await r.disconnect(b)
    assert len(r.order) == 2


# ================================================================================================ life records (L1-L5)
def lives(cls="scout", pilot="bot", part="count") -> float:
    return REGISTRY.get_sample_value(f"arcade_life_seconds_{part}", {"game": SLUG, "ship_class": cls, "pilot": pilot}) or 0.0


def cut(reason) -> float:
    return REGISTRY.get_sample_value("arcade_life_cut_total", {"game": SLUG, "reason": reason}) or 0.0


def test_one_record_per_life_with_the_class_and_the_pilot():
    g = game(begin=False)
    g.add_player("p", "Ann")
    g.begin()
    me = g.ship_of("p")
    foe = team(g, 1 - me.team)[0]
    before = lives(pilot="person"), lives(pilot="person", part="sum"), lives(), cut("pilot_change"), cut("match_end")
    put(g, me, 3000, 1000)
    put(g, foe, 3100, 1000)
    me.clock, foe.clock = 42.0, 7.0
    g._hurt(me, 1e5, "light", foe.team, foe)
    g._hurt(foe, 1e5, "light", me.team, me)
    metrics.observe_lives(SLUG, g)
    metrics.observe_lives(SLUG, g)  # each only once
    assert lives(pilot="person") == before[0] + 1 and lives(pilot="person", part="sum") == before[1] + 42
    assert lives() == before[2] + 1
    run(g, 5.1)
    put(g, me, 3000, 1000)
    g.command("p", {"act": "leave"})
    g.set_connected("p", False)  # their ship left the match: counted apart, once
    g.add_player("p", "Ann")
    me = put(g, g.ship_of("p"), 3000, 1000)
    metrics.observe_lives(SLUG, g)
    assert cut("pilot_change") == before[3] + 1
    g._hurt(me, 1e5, "light", foe.team, foe)
    metrics.observe_lives(SLUG, g)
    assert lives(pilot="person") == before[0] + 2 and lives() == before[2] + 1 and cut("pilot_change") == before[3] + 1
    put(g, foe, 3100, 1000)
    g.score[0] = g.kill_limit
    g.step(DT)
    metrics.observe_lives(SLUG, g)
    assert cut("match_end") == before[4] + 1


def test_the_match_log_is_short_and_names_nobody():
    g = game(begin=False)
    g.add_player("secret-id", "Ann Secret")
    g.begin()
    rng = random.Random(2)
    for cls in D.CLASSES:
        for pilot in ("bot", "person"):
            g.lives[(cls, pilot)] = [rng.uniform(1, 700) for _ in range(100)]
    g.lives[("scout", "bot")] = [10, 29, 30, 60, 180, 181]
    text = json.dumps(g.match_log())
    assert len(text) <= 4096 and "Secret" not in text and "secret" not in text
    one = g.match_log()["lives"]["scout"]["bot"]
    assert one == {"n": 6, "median": 45, "ok": 0.5, "buckets": [1, 0, 2, 0, 1, 0, 0, 1, 1, 0, 0]}


@pytest.mark.asyncio
async def test_an_abandoned_match_is_logged_once_and_only_for_this_game(caplog):
    caplog.set_level("INFO", logger="arcade.matchlog")
    for slug, lines in ((SLUG, 1), ("castle-squabble", 0)):
        caplog.clear()
        clock = Clock()
        r = make_room(slug, {}, lineup(["a"], ["b"]) if slug != SLUG else lineup(["a"]), clock=clock)
        socks = [Sock(), Sock()]
        await r.connect(socks[0], seat("a"))
        if slug != SLUG:
            await r.connect(socks[1], seat("b"))
        assert r.phase == "playing"
        for _ in range(3):
            r.tick(DT)
        for k in socks:
            await r.disconnect(k)
        r.housekeep()
        clock.t += room_mod.ABANDON_SECONDS + 1
        r.housekeep()
        clock.t += 5
        r.housekeep()
        got = [m for m in caplog.messages if "MATCHLOG" in m]
        assert r.phase == "ended" and len(got) == lines, slug
        if lines:
            assert json.loads(got[0].split("MATCHLOG ")[1])["end"] == "abandoned"
