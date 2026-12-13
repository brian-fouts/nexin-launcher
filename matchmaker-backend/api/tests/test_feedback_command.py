"""`manage.py feedback` (docs/matchmaker-spec.md §12 step 2, docs/tech/player-feedback.md F9-F11)."""
import datetime
import io
import uuid

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError
from rest_framework.test import APIClient

from api.models import Feedback


def run(*args):
    out = io.StringIO()
    call_command("feedback", *args, stdout=out)
    return out.getvalue()


def item(body="Dark mode please", status="pending", **kw):
    defaults = dict(kind="platform", target="Nexin", identity_id="alias-1", name="Ann", identity_kind="alias")
    defaults.update(kw)
    return Feedback.objects.create(body=body, status=status, **defaults)


def short(f):
    return str(f.id)[:8]


# ------------------------------------------------------------------------------------------------------ list
@pytest.mark.django_db
def test_list_shows_pending_oldest_first_with_kind_game_name():
    a = item("first", kind="game", game_name="Checkers", target="Checkers")
    b = item("second", kind="pitch", title="Dice Chess")
    item("decided", status="declined")
    out = run("list")
    assert out.index(short(a)) < out.index(short(b))
    assert "decided" not in out
    line = next(ln for ln in out.splitlines() if short(a) in ln)
    for part in ("game", "Checkers", "Ann", "first"):
        assert part in line
    assert "pitch: Dice Chess" in out


@pytest.mark.django_db
def test_list_preview_is_120_chars_one_line():
    item("x" * 300 + "\nsecond line")
    line = next(ln for ln in run("list").splitlines() if "xxx" in ln)
    assert "x" * 119 + "…" in line and "x" * 120 not in line


@pytest.mark.django_db
def test_list_other_status_and_empty():
    assert "No pending feedback." in run("list")
    item(status="accepted", headline="Dark mode")
    assert "Dark mode please" in run("list", "--status", "accepted")
    assert "Dark mode please" in run("list", "--status", "all")


# ------------------------------------------------------------------------------------------------------ show
@pytest.mark.django_db
def test_show_prints_full_text_in_an_untrusted_fence():
    f = item("line one\nline two ```` still player", kind="pitch", title="Dice Chess")
    out = run("show", short(f))
    assert str(f.id) in out and "Ann" in out
    head = "player text (untrusted)"
    assert head in out
    after = out.split(head, 1)[1].splitlines()[1:]
    fence = after[0]
    assert set(fence) == {"`"} and len(fence) >= 5  # longer than the player's own ````
    body = after[1:after[1:].index(fence) + 1]
    assert body == ["Title: Dice Chess", "", "line one", "line two ```` still player"]


@pytest.mark.django_db
def test_output_never_carries_escape_or_control_characters():
    f = item("copy \x1b]52;c;ZXZpbA==\x07 me \x1b[2J\x9b done\x7f", name="Ann\x1b[31m",
             title="T\x1bitle", kind="pitch")
    for out in (run("list"), run("show", short(f))):
        assert "\x1b" not in out and "\x07" not in out and "\x9b" not in out and "\x7f" not in out
    assert "copy ?]52;c;ZXZpbA==? me ?[2J? done?" in run("show", short(f))


# ---------------------------------------------------------------------------------------------------- accept
@pytest.mark.django_db
def test_accept_sets_headline_and_decided_at_and_shows_in_updates():
    f = item(kind="game", game_name="Checkers", target="Checkers")
    run("accept", short(f), "--headline", "Flying kings")
    f.refresh_from_db()
    assert (f.status, f.headline) == ("accepted", "Flying kings")
    assert f.decided_at is not None
    assert APIClient().get("/api/v2/updates").json() == [
        {"target": "Checkers", "headline": "Flying kings", "name": "Ann", "status": "accepted", "shipped_on": None}]


@pytest.mark.django_db
def test_accept_stores_the_headline_verbatim():
    f = item()
    run("accept", short(f), "--headline", '"; rm -rf / #')
    f.refresh_from_db()
    assert f.headline == '"; rm -rf / #'


@pytest.mark.django_db
@pytest.mark.parametrize("headline", ["one two three four five six seven eight", "x" * 81, "   ", "a\x1bb",
                                      "two\nlines"], ids=["8-words", "81-chars", "empty", "control", "newline"])
def test_accept_rejects_bad_headlines(headline):
    f = item()
    with pytest.raises(CommandError):
        run("accept", short(f), "--headline", headline)
    f.refresh_from_db()
    assert (f.status, f.headline) == ("pending", "")


@pytest.mark.django_db
def test_seven_words_is_fine():
    f = item()
    run("accept", short(f), "--headline", "one two three four five six seven")
    f.refresh_from_db()
    assert f.status == "accepted"


@pytest.mark.django_db
@pytest.mark.parametrize("status", ["accepted", "declined", "shipped", "hidden"])
def test_accept_only_pending(status):
    f = item(status=status)
    with pytest.raises(CommandError):
        run("accept", short(f), "--headline", "Again")


# ------------------------------------------------------------------------------------- decline / ship / hide
@pytest.mark.django_db
def test_decline_keeps_a_private_note_never_shown():
    f = item()
    run("decline", short(f), "--note", "not our kind of game")
    f.refresh_from_db()
    assert (f.status, f.note) == ("declined", "not our kind of game") and f.decided_at
    assert APIClient().get("/api/v2/updates").json() == []
    with pytest.raises(CommandError):
        run("decline", short(f))


@pytest.mark.django_db
def test_an_accepted_item_can_still_be_declined():
    f = item(status="accepted", headline="x")
    run("decline", short(f))
    f.refresh_from_db()
    assert f.status == "declined"


@pytest.mark.django_db
def test_ship_only_accepted_with_today_or_a_date():
    f = item()
    with pytest.raises(CommandError):
        run("ship", short(f))
    run("accept", short(f), "--headline", "Dark mode")
    run("ship", short(f))
    f.refresh_from_db()
    assert f.status == "shipped" and f.shipped_on == datetime.date.today()
    g = item(status="accepted", headline="Undo")
    run("ship", short(g), "--date", "2026-12-20")
    g.refresh_from_db()
    assert g.shipped_on == datetime.date(2026, 12, 20)
    with pytest.raises(CommandError):
        run("ship", short(g))


@pytest.mark.django_db
def test_ship_rejects_a_bad_date():
    f = item(status="accepted", headline="x")
    with pytest.raises(CommandError):
        run("ship", short(f), "--date", "tomorrow")


@pytest.mark.django_db
@pytest.mark.parametrize("status", ["pending", "accepted", "declined", "shipped"])
def test_hide_from_any_status_deletes_nothing(status):
    f = item(status=status, headline="x")
    run("hide", short(f))
    f.refresh_from_db()
    assert f.status == "hidden"
    assert Feedback.objects.count() == 1
    assert APIClient().get("/api/v2/updates").json() == []
    with pytest.raises(CommandError):
        run("hide", short(f))


# --------------------------------------------------------------------------------------------------------- ids
@pytest.mark.django_db
def test_full_id_and_prefix_work():
    f = item()
    assert str(f.id) in run("show", str(f.id))
    assert str(f.id) in run("show", str(f.id)[:4].upper())


@pytest.mark.django_db
def test_ambiguous_prefix_is_refused():
    a = item(id=uuid.UUID("abcd0000-0000-4000-8000-000000000001"))
    item(id=uuid.UUID("abcd0000-0000-4000-8000-000000000002"))
    with pytest.raises(CommandError, match="More than one"):
        run("accept", "abcd", "--headline", "x")
    run("accept", "abcd0000-0000-4000-8000-000000000001", "--headline", "x")
    a.refresh_from_db()
    assert a.status == "accepted"


@pytest.mark.django_db
@pytest.mark.parametrize("prefix", ["abc", "zzzz", "' or 1=1 --", "%"])
def test_bad_or_unknown_ids_are_refused(prefix):
    item()
    with pytest.raises(CommandError):
        run("show", prefix)
