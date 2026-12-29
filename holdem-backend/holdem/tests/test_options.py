"""The create form's rows (feedback d22db96f): short names, the explanation in the tooltip."""
from holdem.options import SCHEMA


def test_labels_are_short_names_without_parenthesis():
    for f in SCHEMA:
        assert f["label"] and len(f["label"]) <= 20 and not set("():;") & set(f["label"]), f["label"]
        assert not set("()") & set(f.get("help", ""))


def test_a_zero_that_means_never_says_so():
    zero = {f["key"]: f.get("zero") for f in SCHEMA if f.get("min") == 0}
    assert zero == {"blind_minutes": "never", "tease_after_seconds": "never"}
