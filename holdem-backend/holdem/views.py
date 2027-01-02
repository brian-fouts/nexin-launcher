"""view_for(game, conn): THE only place game state becomes output (the security core). A hole card reaches a viewer
only if it is theirs or it has been shown; the undealt deck and folded hands never leave the server."""
from .engine import evaluator, pots
from .engine.cards import rank, rank_name


def hand_name(hole: list, board: list) -> str | None:
    if not hole:
        return None
    if len(board) >= 3:
        return evaluator.name(evaluator.best(hole + board))
    a, b = sorted((rank(c) for c in hole), reverse=True)
    if a == b:
        return f"Pair of {rank_name(a, True)}"
    return f"{rank_name(a).capitalize()}-{rank_name(b)}{' suited' if hole[0][1] == hole[1][1] else ''}"


def _pots(h) -> dict:
    """The middle of the table: chips from finished streets (this street's bets are shown at each seat)."""
    if h.phase == "done":
        return {"pot": h.pot_total(), "pots": []}
    collected = {s: h.total[s] - h.bet[s] for s in h.order}
    ps = pots.build(collected, set(h.live()))
    return {"pot": sum(collected.values()), "pots": ps}


def view_for(game, conn) -> dict:
    t = game.table
    h = t.hand if t else None
    me = game.seat_of(conn.identity_id) if conn.role == "player" else None
    connected = {c.identity_id for c in game.conns.values() if c.role == "player"}
    seats = []
    if t is None:
        for ident, p in sorted(game.players.items(), key=lambda kv: kv[1]["seat"]):
            seats.append({"seat": p["seat"], "name": p["name"], "color": game.color_of(ident),
                          "stack": game.opts.starting_chips, "status": "starting", "connected": ident in connected,
                          "host": ident == game.host_id, "you": p["seat"] == me})
    else:
        live_hand = h is not None
        for s, st in sorted(t.seats.items()):
            in_hand = live_hand and s in h.order
            cards = None
            if in_hand and s not in h.folded and (s == me or s in h.shown):
                cards = list(h.hole[s])
            elif in_hand and s == me:  # your own folded cards stay visible to you
                cards = list(h.hole[s])
            seats.append({
                "seat": s, "name": st.name, "color": game.color_of(st.identity_id), "stack": t.stack(s),
                "status": st.status, "place": st.place, "connected": st.identity_id in connected,
                "host": st.identity_id == game.host_id, "you": s == me,
                "bet": h.bet[s] if in_hand and h.phase != "done" else 0,
                "folded": in_hand and s in h.folded, "all_in": in_hand and s in h.allin,
                "in_hand": in_hand, "cards": cards, "shown": in_hand and s in h.shown,
            })
    view = {
        "state": game.state,
        "now": None,
        "host": game.host_id,
        "max_players": game.opts.max_players,
        "seats": seats,
        "you": {"seat": me, "role": conn.role, "identity": conn.identity_id, "name": conn.name,
                "color": game.color_of(conn.identity_id), "host": conn.identity_id == game.host_id},
        "watchers": sorted({c.name for c in game.conns.values() if c.role == "watcher"}),
        "rematch": game.rematch and {k: game.rematch[k] for k in ("from", "expires_at", "accepted_names")},
        "result": game.result,
        "idle": game.idle if game.state != "ended" else None,  # minutes until an idle table closes
    }
    if t is None:
        return view
    L = game.schedule[game.level - 1]
    nxt = game.schedule[game.level] if game.level < len(game.schedule) else None
    view["game"] = {"hand_no": t.hand_no, "button": t.button, "level": game.level, "blinds": [L["sb"], L["bb"]],
                    "ante": L["ante"], "next_level_at": game.next_level_at(),
                    "next_blinds": [nxt["sb"], nxt["bb"]] if nxt and game.next_level_at() else None,
                    "next_hand_at": game.next_hand_at}
    if h is None:
        view["draw"] = getattr(game, "draw", None) and {str(s): c for s, c in game.draw.items()}
        return view
    view["hand"] = {
        "hand_no": t.hand_no, "street": h.street, "phase": h.phase, "board": list(h.board), **_pots(h), "seq": h.seq,
        "sb_seat": h.sb_seat, "bb_seat": h.bb_seat,
        "winners": h.winners if h.phase == "done" else [],
    }
    if h.phase == "betting" and h.to_act is not None:
        view["to_act"] = {"seat": h.to_act, "deadline": game.deadline, "tease_at": game.tease_at}
    if me is not None and me in h.order:
        view["you"]["hand_name"] = hand_name(h.hole[me], h.board) if me not in h.folded else None
        view["you"]["legal"] = h.legal(me)
        view["you"]["can_show"] = h.phase == "done" and me not in h.folded and me not in h.shown
        view["you"]["sitting_out"] = t.seats[me].status == "sitting_out"
    elif me is not None:
        view["you"]["sitting_out"] = t.seats[me].status == "sitting_out"
    return view
