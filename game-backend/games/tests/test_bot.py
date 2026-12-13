"""The checkers bot (games/bot.py): legal, takes forced and winning jumps, finishes multi-jumps, deterministic with a
seeded rng, bounded by its node cap and deadline. docs/checkers-design.md §1 step 2, docs/tech/checkers-lobby.md B2-B6,
T5."""
import random
import time

from games import bot
from games.checkers import (BLACK, BLACK_KING, EMPTY, RED, RED_KING, apply_move, game_result, get_all_moves,
                            get_valid_jumps, initial_board)


def empty():
    return [[EMPTY] * 8 for _ in range(8)]


def play_path(board, color, path, must_continue=None):
    """Apply a bot turn hop by hop with the server's rules (consumers.play_hop); fail on any illegal hop."""
    assert path, "bot returned no move"
    for i, (fr, fc, tr, tc) in enumerate(path):
        if must_continue:
            assert (fr, fc) == tuple(must_continue)
        assert (fr, fc, tr, tc) in [tuple(m[:4]) for m in get_all_moves(board, color)], (path, i)
        board, jumped = apply_move(board, fr, fc, tr, tc)
        must_continue = (tr, tc) if jumped and get_valid_jumps(board, tr, tc) else None
        assert bool(must_continue) == (i + 1 < len(path)), "a multi-jump must be finished, and not over-run"
    return board


def selfplay_positions(n, seed=7, skip=6):
    """Mid-game positions from quick random-ish play (fast bot, tiny budget)."""
    rng = random.Random(seed)
    out, board, color, ply = [], initial_board(), "black", 0
    while len(out) < n:
        if ply >= skip and ply % 2 == 0:
            out.append((board, color))
        path = bot.choose_move(board, color, None, rng, node_cap=300)
        if path is None or game_result(board, color):
            board, color, ply = initial_board(), "black", 0
            continue
        board = play_path(board, color, path)
        color, ply = bot.other(color), ply + 1
    return out


def test_always_legal_over_whole_games():
    rng = random.Random(1)
    for _ in range(3):
        board, color = initial_board(), "black"
        for _ in range(150):
            if game_result(board, color):
                break
            board = play_path(board, color, bot.choose_move(board, color, None, rng, node_cap=400))
            color = bot.other(color)


def test_forced_jump_is_taken():
    b = empty()
    b[5][2] = RED
    b[4][3] = BLACK  # red must jump it
    b[6][7] = RED
    path = bot.choose_move(b, "red", None, random.Random(0))
    assert path == [(5, 2, 3, 4)]


def test_finishes_multi_jump_and_continues_one():
    b = empty()
    b[0][1] = BLACK
    b[1][2] = RED
    b[3][4] = RED
    b[7][0] = RED
    path = bot.choose_move(b, "black", None, random.Random(0))
    assert path == [(0, 1, 2, 3), (2, 3, 4, 5)]
    # mid-chain (must_continue): only the rest of the chain from that square
    b2, _ = apply_move(b, 0, 1, 2, 3)
    assert bot.choose_move(b2, "black", (2, 3), random.Random(0)) == [(2, 3, 4, 5)]


def test_takes_the_winning_capture():
    b = empty()
    b[5][2] = BLACK
    b[3][4] = BLACK
    b[6][1] = RED  # double jump takes both black pieces: wins
    b[6][3] = RED  # single jump (6,3)->(4,1) takes one
    for seed in range(5):
        path = bot.choose_move(b, "red", None, random.Random(seed))
        assert game_result(play_path(b, "red", path), "black") == ("won", "red")


def test_no_move_returns_none():
    b = empty()
    b[0][1] = RED_KING
    assert bot.choose_move(b, "black", None, random.Random(0)) is None


def test_seeded_rng_is_deterministic_and_matters():
    board = initial_board()
    runs = [bot.choose_move(board, "black", None, random.Random(5), node_cap=2000, deadline_ms=60_000)
            for _ in range(3)]
    assert runs[0] == runs[1] == runs[2]
    # equally good moves (here: all of them, no budget to tell them apart) are picked by the rng
    picks = {tuple(bot.choose_move(board, "black", None, random.Random(s), node_cap=1)) for s in range(12)}
    assert len(picks) > 1


def test_node_cap_respected():
    for board, color in selfplay_positions(5):
        stats = {}
        bot.choose_move(board, color, None, random.Random(0), node_cap=500, deadline_ms=60_000, stats=stats)
        assert stats["nodes"] <= 500
    stats = {}
    bot.choose_move(initial_board(), "black", None, random.Random(0), node_cap=20000, deadline_ms=60_000,
                    stats=stats)
    assert 0 < stats["nodes"] <= 20000


def test_t5_wide_many_kings_position_returns_within_deadline():
    b = empty()
    for r, c in ((0, 1), (0, 5), (1, 2), (2, 1), (2, 5), (3, 6)):
        b[r][c] = BLACK_KING
    for r, c in ((7, 0), (7, 4), (6, 7), (5, 0), (5, 4), (4, 7)):
        b[r][c] = RED_KING
    for deadline_ms in (250, 50):
        t = time.perf_counter()
        path = bot.choose_move(b, "black", None, random.Random(0), node_cap=10**9, deadline_ms=deadline_ms)
        took = (time.perf_counter() - t) * 1000
        assert path and took <= deadline_ms + 50, took
        play_path(b, "black", path)


def test_mid_game_p95_time():
    # Target 150 ms p95 on the Mac (B2); the bound here is 2x that so a busy test machine doesn't flake (CTO).
    times = []
    for board, color in selfplay_positions(20):
        t = time.perf_counter()
        bot.choose_move(board, color, None, random.Random(0))
        times.append(time.perf_counter() - t)
    times.sort()
    assert times[18] <= 0.300, times
