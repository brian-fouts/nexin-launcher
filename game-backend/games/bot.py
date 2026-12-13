"""
Checkers bot: one strength, rules-based (docs/checkers-design.md §1 step 2, docs/tech/checkers-lobby.md B2/B3/B6).

Pure: no I/O, no logging, no module-level random state. `choose_move` runs an iterative-deepening alpha-beta
(negamax) search and returns a whole turn as a list of hops, so a multi-jump is searched and played as one move.
Bounded per call by a node cap and a wall-clock deadline; it returns the best move of the last completed depth.
Terminal = the move generator found nothing (no `game_result` per node): no pieces left loses, pieces but no move is
the owner's stalemate (scored as a draw). Ties between equally good moves are broken by the injected rng.
"""
import time

from .checkers import (BLACK, BLACK_KING, BOARD_SIZE, EMPTY, RED, RED_KING, apply_move, get_owner, get_valid_jumps,
                       get_valid_moves)

MAN, KING = 100, 160  # material
WIN = 100_000
MAX_DEPTH = 12  # iterative deepening stops here even with budget left (quiet endgames)


class _OutOfBudget(Exception):
    pass


def other(color: str) -> str:
    return "red" if color == "black" else "black"


def _pieces(board, color):
    return [(r, c) for r in range(BOARD_SIZE) for c in range(BOARD_SIZE)
            if board[r][c] != EMPTY and get_owner(board[r][c]) == color]


def _extend(board, path, r, c, out):
    """Follow a jump chain from (r, c) to its end (the server's rule: continue while the piece can jump again)."""
    jumps = get_valid_jumps(board, r, c)
    if not jumps:
        out.append((path, board))
        return
    for jr, jc, _, _ in jumps:
        nb, _ = apply_move(board, r, c, jr, jc)
        _extend(nb, path + [(r, c, jr, jc)], jr, jc, out)


def turns(board, color, must_continue=None):
    """Every legal whole turn for `color`: [(hops, board_after)], jumps mandatory, multi-jumps followed to the end.
    `must_continue` (row, col): the turn is the rest of a multi-jump from that square."""
    out = []
    if must_continue:
        r, c = must_continue
        for jr, jc, _, _ in get_valid_jumps(board, r, c):
            nb, _ = apply_move(board, r, c, jr, jc)
            _extend(nb, [(r, c, jr, jc)], jr, jc, out)
        return out
    mine = _pieces(board, color)
    for r, c in mine:  # captures first (and only: jumps are mandatory)
        for jr, jc, _, _ in get_valid_jumps(board, r, c):
            nb, _ = apply_move(board, r, c, jr, jc)
            _extend(nb, [(r, c, jr, jc)], jr, jc, out)
    if out:
        out.sort(key=lambda t: -len(t[0]))  # longer chains first: better cut-offs
        return out
    for r, c in mine:
        for nr, nc in get_valid_moves(board, r, c):
            nb, _ = apply_move(board, r, c, nr, nc)
            out.append(([(r, c, nr, nc)], nb))
    return out


def evaluate(board, color) -> int:
    """Material + a little advancement for men, from `color`'s point of view."""
    score = 0
    for r in range(BOARD_SIZE):
        row = board[r]
        for c in range(BOARD_SIZE):
            p = row[c]
            if p == EMPTY:
                continue
            if p == BLACK:
                v = MAN + 3 * r
            elif p == RED:
                v = -(MAN + 3 * (BOARD_SIZE - 1 - r))
            elif p == BLACK_KING:
                v = KING
            else:
                v = -KING
            if 2 <= c <= 5 and 2 <= r <= 5:  # centre
                v += 4 if v > 0 else -4
            score += v
    return score if color == "black" else -score


def choose_move(board, color, must_continue, rng, node_cap=20000, deadline_ms=250, clock=time.perf_counter,
                stats=None):
    """Best whole turn for `color` as a list of hops [(fr, fc, tr, tc), ...], or None if it has no move.
    Stops at `node_cap` nodes or `deadline_ms`; `stats` (a dict), if given, gets nodes and depth reached."""
    root = turns(board, color, tuple(must_continue) if must_continue else None)
    if stats is not None:
        stats.update(nodes=0, depth=0)
    if not root:
        return None
    rng.shuffle(root)  # random tie-break: the first of equally good moves wins, and the order is the rng's
    root.sort(key=lambda t: -len(t[0]))  # stable: captures/longer chains first, ties stay shuffled
    if len(root) == 1:
        return list(root[0][0])
    deadline = clock() + deadline_ms / 1000.0
    nodes = 0
    opp = other(color)

    def search(b, side, depth, alpha, beta, ply):
        nonlocal nodes
        nodes += 1
        if nodes > node_cap or clock() > deadline:
            raise _OutOfBudget
        moves = turns(b, side)
        if not moves:
            # no pieces: lost; pieces but no move: stalemate (owner's rules), a draw
            return -(WIN - ply) if not _pieces(b, side) else 0
        if depth == 0:
            return evaluate(b, side)
        nxt = other(side)
        best = -WIN * 2
        for _, nb in moves:
            v = -search(nb, nxt, depth - 1, -beta, -alpha, ply + 1)
            if v > best:
                best = v
                if v > alpha:
                    alpha = v
                    if alpha >= beta:
                        break
        return best

    best_path, depth_done = root[0][0], 0
    try:
        for depth in range(1, MAX_DEPTH + 1):
            alpha, best_i = -WIN * 2, 0
            for i, (_, nb) in enumerate(root):
                v = -search(nb, opp, depth - 1, -WIN * 2, -alpha, 1)
                if v > alpha:
                    alpha, best_i = v, i
            best_path, depth_done = root[best_i][0], depth
            root.insert(0, root.pop(best_i))  # search the last best first next time
            if abs(alpha) >= WIN - MAX_DEPTH - 1:
                break  # a forced win or loss is already seen
    except _OutOfBudget:
        pass
    if stats is not None:
        stats.update(nodes=min(nodes, node_cap), depth=depth_done)
    return list(best_path)
