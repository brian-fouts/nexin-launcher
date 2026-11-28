"""Owner's checkers end rules: no pieces = loss; side to move with no legal move = stalemate."""
from games.checkers import BLACK, EMPTY, RED, game_result, initial_board


def empty():
    return [[EMPTY] * 8 for _ in range(8)]


def test_opening_position_is_not_over():
    assert game_result(initial_board(), "black") is None


def test_no_red_pieces_black_wins():
    b = empty()
    b[5][0] = BLACK
    assert game_result(b, "red") == ("won", "black")


def test_no_black_pieces_red_wins():
    b = empty()
    b[2][1] = RED
    assert game_result(b, "black") == ("won", "red")


def test_side_to_move_blocked_is_stalemate():
    b = empty()
    b[7][0] = BLACK  # black moves down (row increases): no squares left from row 7
    b[0][1] = RED  # red moves up from row 0: also blocked, but it isn't red's turn
    assert game_result(b, "black") == ("stalemate", None)


def test_stalemate_depends_on_whose_turn():
    b = empty()
    b[7][0] = BLACK
    b[4][3] = RED  # red can still move
    assert game_result(b, "red") is None
