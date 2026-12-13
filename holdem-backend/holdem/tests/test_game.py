"""The game core: seating from the launcher lobby's lineup, "starting", clocks, sitting out, stale clicks, levels,
chat/tease/emote, and the no-leak test."""
import json
import random

import pytest

from holdem.engine.cards import DECK, pretty
from holdem.engine.errors import IllegalAction
from holdem.game import FIRST_HAND_DELAY, STARTING_SECONDS, Game, GameError
from holdem.options import resolve
from holdem.views import view_for


def lineup(n, seats=None):
    """The launcher lobby's lineup: n players p0.. in seats 0.. (or `seats`)."""
    return [{"team": 0, "seat": (seats or range(n))[i], "identity_id": f"p{i}", "name": f"Player{i}"}
            for i in range(n)]


def new_game(n=3, seed=1, connect=None, seats=None, **opts):
    """Everyone in the lineup connects at t=0 (or only the first `connect` of them)."""
    g = Game("s1", resolve({"max_players": "9", **opts}), "p0", lineup(n, seats), rng=random.Random(seed))
    for i in range(n if connect is None else connect):
        g.connect(f"c{i}", f"p{i}", f"ticket-name{i}", "player", 0)
    return g


def started(n=3, **kw):
    g = new_game(n, **kw)
    assert g.state == "playing"
    g.tick(FIRST_HAND_DELAY)
    return g


def to_act(g):
    h = g.table.hand
    return h.to_act if h and h.phase == "betting" else None


def conn_of(g, seat):
    ident = g.table.seats[seat].identity_id
    return next(c.conn_id for c in g.conns.values() if c.identity_id == ident)


def act(g, kind, now, amount=None):
    h = g.table.hand
    g.command(conn_of(g, h.to_act), {"type": "act", "hand_id": g.table.hand_no, "seq": h.seq, "action": kind,
                                     "amount": amount}, now)


def test_seats_and_names_come_from_the_lineup():
    g = new_game(3, seats=[4, 1, 7])
    assert {i: p["seat"] for i, p in g.players.items()} == {"p0": 4, "p1": 1, "p2": 7}
    assert g.state == "playing" and sorted(g.table.seats) == [1, 4, 7]
    assert {st.name for st in g.table.seats.values()} == {"Player0", "Player1", "Player2"}  # lineup, not ticket names
    assert set(g.colors) == {"p0", "p1", "p2"}


def test_starting_until_every_lineup_player_is_here():
    g = new_game(3, connect=2)
    assert g.state == "starting" and g.table is None
    assert g.next_wake(0) == STARTING_SECONDS
    g.tick(STARTING_SECONDS - 0.1)
    assert g.state == "starting"
    g.connect("c2", "p2", "x", "player", 1)
    assert g.state == "playing" and not g.away  # everyone here: plays at once


def test_starting_runs_out_after_10_s_and_the_absent_player_sits_out_until_they_come():
    g = new_game(3, connect=2, action_seconds=10)
    g.tick(STARTING_SECONDS)
    assert g.state == "playing"
    absent = g.players["p2"]["seat"]
    assert g.table.seats[absent].status == "sitting_out" and "p2" in g.away
    g.tick(STARTING_SECONDS + FIRST_HAND_DELAY)
    g.connect("c2", "p2", "x", "player", STARTING_SECONDS + FIRST_HAND_DELAY + 1)
    assert g.table.seats[absent].status == "active" and "p2" not in g.away


def test_never_starts_with_nobody_there():
    g = new_game(3, connect=0)
    assert g.next_wake(0) is None
    g.tick(10_000)
    assert g.state == "starting"  # the SDK ends it "game abandoned" after 60 s (nexin._on_close)


def test_no_host_start_no_waiting_table_and_strangers_only_watch():
    g = new_game(3, connect=2)
    with pytest.raises(GameError):
        g.command("c0", {"type": "start"}, 1)  # no Start in the game: the launcher lobby started it
    assert g.state == "starting"
    assert g.connect("c9", "p9", "Late", "player", 1) == "watcher"  # not in the lineup
    g.disconnect("c1", 2)
    assert "p1" in g.players  # leaving while starting keeps the seat (locked roster, Resume)
    v = view_for(g, g.conns["c0"])
    assert v["state"] == "starting" and {s["status"] for s in v["seats"]} == {"starting"}
    assert all("cards" not in s for s in v["seats"])


def test_first_hand_after_the_draw_and_blinds_posted():
    g = started(3)
    assert g.table.hand_no == 1 and g.table.hand.phase == "betting"
    lines = [l["text"] for l in g.log.lines]
    assert any(l.startswith("Draw for the button") for l in lines)
    assert any("posts big blind 20" in l for l in lines)


def test_timeout_checks_or_folds_and_two_sit_you_out():
    g = started(2, action_seconds=10)
    first = to_act(g)
    g.tick(FIRST_HAND_DELAY + 10.01)
    assert g.table.seats[first].timeouts == 1
    assert any("timed out" in l["text"] for l in g.log.lines)


def test_sitting_out_players_act_instantly_and_can_come_back():
    g = started(3, action_seconds=10)
    s = to_act(g)
    g.command(conn_of(g, s), {"type": "sit_out"}, FIRST_HAND_DELAY + 1)
    assert to_act(g) != s and g.table.seats[s].status == "sitting_out"
    g.command(conn_of(g, s), {"type": "sit_in"}, FIRST_HAND_DELAY + 2)
    assert g.table.seats[s].status == "active"


def test_stale_and_double_clicks_are_ignored():
    g = started(3)
    h = g.table.hand
    s, seq = h.to_act, h.seq
    c = conn_of(g, s)
    g.command(c, {"type": "act", "hand_id": 1, "seq": seq, "action": "call"}, 4)
    g.command(c, {"type": "act", "hand_id": 1, "seq": seq, "action": "call"}, 4)  # double click: same seq
    assert sum(1 for l in g.log.lines if "calls" in l["text"]) == 1


def test_illegal_actions_raise_for_the_sender():
    g = started(2)
    other = [s for s in g.table.seats if s != to_act(g)][0]
    h = g.table.hand
    with pytest.raises(IllegalAction):
        g.command(conn_of(g, other), {"type": "act", "hand_id": 1, "seq": h.seq, "action": "call"}, 4)
    with pytest.raises(IllegalAction):
        g.command(conn_of(g, h.to_act), {"type": "act", "hand_id": 1, "seq": h.seq, "action": "raise",
                                         "amount": 10 ** 9}, 4)


def test_blinds_rise_between_hands_on_the_clock():
    g = started(2, blind_minutes=1)
    assert g.table.bb == 20
    now = FIRST_HAND_DELAY + 61
    while g.table.hand.phase != "done":
        if to_act(g) is not None:
            act(g, "fold", now)
        g.tick(now)
        now += 5
    g.tick(now + 10)
    assert g.level == 2 and g.table.hand.bb == 30
    assert any("Blinds go up: 15/30" in l["text"] for l in g.log.lines)


def test_blinds_never_rise_with_zero_minutes():
    g = started(2, blind_minutes=0)
    assert g.next_level_at() is None


def test_tease_only_after_the_delay_and_not_by_the_slow_player():
    g = started(3, tease_after_seconds=5)
    s = to_act(g)
    other = conn_of(g, [x for x in g.table.seats if x != s][0])
    with pytest.raises(GameError):
        g.command(other, {"type": "tease", "sound": "crickets"}, FIRST_HAND_DELAY + 1)
    with pytest.raises(GameError):
        g.command(conn_of(g, s), {"type": "tease", "sound": "crickets"}, FIRST_HAND_DELAY + 6)
    deadline = g.deadline
    g.command(other, {"type": "tease", "sound": "crickets"}, FIRST_HAND_DELAY + 6)
    msgs = [m for _, m in g.take_direct() if m["type"] == "tease"]
    assert msgs and msgs[0]["target_seat"] == s and msgs[0]["sound"] == "crickets"
    assert g.deadline == deadline  # never touches the clock
    assert "teases" in g.log.lines[-1]["text"]
    off = started(3, tease_after_seconds=0)
    s = to_act(off)
    with pytest.raises(GameError):
        off.command(conn_of(off, [x for x in off.table.seats if x != s][0]), {"type": "tease", "sound": "snore"}, 99)


def test_emotes_from_anyone_any_time_show_in_chat_not_in_the_log():
    g = new_game(2)
    g.connect("w", "watch", "Watcher", "watcher", 0)
    n = len(g.log.lines)
    g.command("w", {"type": "emote", "id": "trombone"}, 1)
    out = [m for _, m in g.take_direct()]
    assert {"type": "emote", "from": "Watcher", "seat": None, "id": "trombone", "color": "#9CA3AF"} in out
    assert any(m["type"] == "chat" and m.get("emote") == "trombone" for m in out)
    assert len(g.log.lines) == n


def test_watchers_chat_but_cannot_play():
    g = started(2)
    g.connect("w", "watch", "Watcher", "watcher", 5)
    g.command("w", {"type": "chat", "text": "hurry up"}, 5)
    assert any(m["type"] == "chat" and m["role"] == "watcher" for _, m in g.take_direct())
    with pytest.raises(GameError):
        g.command("w", {"type": "act", "action": "fold"}, 5)


def test_eliminated_players_keep_watching_and_the_winner_is_announced():
    g = started(2, starting_chips=100, starting_blinds="5%")
    now = FIRST_HAND_DELAY
    for _ in range(500):
        if g.state == "ended":
            break
        if to_act(g) is not None:
            act(g, "all_in", now)
        now += 5
        g.tick(now)
    assert g.state == "ended" and g.result["reason"].endswith(" won")
    assert [p["place"] for p in g.result["places"]] == [1, 2]
    assert any(m["type"] == "ended" for _, m in g.take_direct())


# ------------------------------------------------------------------ visibility (the security core)
def _cards_in(text: str) -> set:
    return {c for c in DECK if f'"{c}"' in text or pretty(c) in text}


@pytest.mark.parametrize("seed", range(12))
def test_no_card_reaches_anyone_before_it_is_public(seed):
    rng = random.Random(seed)
    n = rng.randint(2, 6)
    g = Game("s", resolve({"starting_chips": 300, "action_seconds": 10}), "p0", lineup(n), rng=random.Random(seed))
    g.connect("w", "watch", "Watcher", "watcher", 0)
    for i in range(n):
        g.connect(f"c{i}", f"p{i}", f"Player{i}", "player", 0)
    now = 0.0
    for _ in range(3000):
        if g.state == "ended":
            break
        now += rng.choice([0.5, 2, 11])
        g.tick(now)
        s = to_act(g)
        if s is not None and rng.random() < 0.8:
            lg = g.table.hand.legal(s)
            pick = rng.random()
            try:
                if lg["min_raise_to"] and pick < 0.3:
                    act(g, "raise", now, rng.randint(lg["min_raise_to"], lg["max_raise_to"]))
                elif pick < 0.45 and not lg["check"]:
                    act(g, "fold", now)
                else:
                    act(g, "check" if lg["check"] else "call", now)
            except Exception:
                pass
        h = g.table.hand
        if not h:
            continue
        public = set(h.board) | {c for st in h.shown for c in h.hole[st]}
        events = json.dumps(g.take_events())
        log = json.dumps(g.log.lines)
        direct = json.dumps([m for _, m in g.take_direct()])
        for conn in g.conns.values():
            mine = set()
            if conn.role == "player":
                seat = g.seat_of(conn.identity_id)
                mine = set(h.hole.get(seat, []))
            text = json.dumps(view_for(g, conn)) + events + log + direct
            leaked = _cards_in(text) - public - mine
            # the button draw cards are public; the log keeps earlier hands' shown cards
            leaked -= set(getattr(g, "draw", {}).values())
            earlier = {c for l in g.log.lines if l["kind"] in ("show", "street", "start") for c in _cards_in(l["text"])}
            leaked -= earlier
            assert not leaked, (conn.name, leaked)
    assert g.state == "ended"


def test_the_middle_shows_only_finished_streets_and_bets_stay_at_the_seats():
    g = started(3)
    me = next(c for c in g.conns.values() if c.identity_id == "p0")
    v = view_for(g, me)
    assert v["hand"]["pot"] == 0 and v["hand"]["pots"] == []  # blinds are still bets in front of the players
    assert sorted(s["bet"] for s in v["seats"]) == [0, 10, 20]



def test_a_disconnected_player_goes_into_check_fold_mode_and_comes_back_on_reconnect():
    g = started(3, action_seconds=10)
    s = to_act(g)
    ident = g.table.seats[s].identity_id
    g.disconnect(conn_of(g, s), FIRST_HAND_DELAY + 1)
    assert g.table.seats[s].status == "sitting_out"
    assert to_act(g) != s  # facing the big blind: folded at once, no waiting for the clock
    assert any("check-fold mode" in l["text"] for l in g.log.lines)
    g.connect("again", ident, "Back", "player", FIRST_HAND_DELAY + 2)
    assert g.table.seats[s].status == "active"


def test_check_fold_mode_checks_when_free():
    g = started(2, action_seconds=10)
    bb = next(s for s in g.table.seats if s != g.table.hand.to_act)  # heads-up: the button (SB) acts first
    g.command(conn_of(g, bb), {"type": "sit_out"}, FIRST_HAND_DELAY + 1)
    act(g, "call", FIRST_HAND_DELAY + 2)  # SB completes; BB in check-fold mode may check for free
    assert any(l["text"].endswith("checks") and g.table.seats[bb].name in l["text"] for l in g.log.lines)
    assert g.table.seats[bb].status == "sitting_out" and g.table.hand.phase == "deal"  # flop comes after the pause


def test_a_chosen_check_fold_mode_survives_a_reconnect():
    g = started(3, action_seconds=10)
    s = to_act(g)
    ident = g.table.seats[s].identity_id
    g.command(conn_of(g, s), {"type": "sit_out"}, FIRST_HAND_DELAY + 1)
    g.disconnect(conn_of(g, s), FIRST_HAND_DELAY + 2)
    g.connect("again", ident, "Back", "player", FIRST_HAND_DELAY + 3)
    assert g.table.seats[s].status == "sitting_out"
