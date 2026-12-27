"""Of Fire and Fang, the vampire claws with its pair ("Numbers (VB4)", points 12 to 15, in docs/arcade/of-fire-and-fang.md)."""
import math
import time

import pytest

from arcade.games import fang, fang_assault as fa, fang_nightgame as ng, fang_plans
from arcade.tests import test_fang_repair as rp
from arcade.tests.test_fang_pair import CYCLE, H, know, run, sent, village
from arcade.tests.timing import perf_scale


def bows_of_the_brief(g, cs, v, b, bows):
    """12.5 damage a second for three bows, as measured: on one at a time, bear, boar, then the vampire; from 2 s before
    the first blow on."""
    t0 = [None]

    def each():
        if t0[0] is None and any(c.target == ("b", b.bid) for c in cs):
            t0[0] = g.t
            cs[0].hp -= 2 * bows * 12.5 / 3
        if t0[0] is None or b.bid not in g.buildings:
            return
        c = next((c for c in (*cs, v) if c.alive), None)
        if c is not None:
            c.hp -= bows * 12.5 / 3 * 0.05 / g._f()
            if c.hp <= 0 and c is not v:
                g.kill(c.uid)
    return each


@pytest.mark.parametrize("bows, stone, falls", [(3, False, (9, 13.5)), (4, False, (9, 14.5)), (5, False, (11, 16)), (3, True, None)])
def test_the_three_break_a_wooden_piece_in_9_to_13_s_and_stone_holds(bows, stone, falls):  # Done means 3
    g, v, cs = village()
    g.hero_bot = lambda u, dt: None
    g.hurt = lambda *a, **k: None  # only the brief's bows
    if stone:
        for b in g.buildings.values():
            if b.kind in ("wall", "gate"):
                g._apply_upgrade(b)
        know(g)
    p = sent(g)
    assert p["with"]
    b = g.buildings[p["bid"]]
    each = bows_of_the_brief(g, cs, v, b, bows)
    done = lambda: b.bid not in g.buildings or g.visit_of(v)["stage"] == "out" and not any(c.alive for c in cs)  # noqa: E731
    assert run(g, 90, done, each)
    if falls is None:
        assert b.bid in g.buildings
    else:
        assert falls[0] <= (g.t - p["blow"]) / g._f() <= falls[1]
        assert sum(c.alive for c in cs) == {3: 2, 4: 1, 5: 0}[bows]  # at five the vampire finishes it alone


# ------------------------------------------------------------------------------------------- 12. the start
def waiting(blood, at, **k):
    g, v, cs = village(at=at, **k)
    v.hp = blood * v.max
    g.recover_hunger = g.visit_hunger = g.bot_hunger = lambda u: 0.0
    for a in g.units.values():
        if a.kind in (fang.STAG, fang.HIND):
            a.alive = False
    g.end_t = g.t
    return g, v, cs


@pytest.mark.parametrize("blood, at, goes", [(0.82, 45, True), (0.75, 45, False), (0.7, 102, True), (0.62, 102, False)])
def test_they_start_with_their_vampire_at_80_or_at_65_from_second_100(blood, at, goes):
    g, v, cs = waiting(blood, at)
    got = run(g, 25, lambda: g.pair is not None and g.pair["sent"] is not None)
    assert got is goes
    if goes:
        assert g.pair["with"] and g.visit_of(v)["stage"] == "claw"
    else:
        assert g.pair is not None and all(m["stage"] == "wait" for m in g.pair["of"].values())
        assert g.pair_hunger(v) == (0.8 if at < 100 else 0.65)


def test_at_second_150_the_two_go_without_it():
    g, v, cs = waiting(0.4, 130)
    assert run(g, 40, lambda: g.pair is not None and g.pair["sent"] is not None)
    assert 150 <= g.night_t() / g._f() <= 152 and not g.pair["with"] and g.visit_of(v)["kind"] != "claw"


def test_it_leaves_the_dark_with_the_boar_and_only_the_fall_starts_its_light_clock():
    g, v, (bear, boar) = village()
    g.hurt = lambda *a, **k: None
    p, dark = sent(g), g.light_known().pool
    lit = []
    assert run(g, 20, lambda: p["blow"] is not None, lambda: lit.append(dark(v.x, v.y) >= g.T_DETECT) if p["blow"] is None else None)
    assert not any(lit)
    assert run(g, 10, lambda: v.target == ("b", p["bid"]))
    b = g.buildings[p["bid"]]
    assert 1.5 <= g._rect_dist(b, v.x, v.y) <= 2.0  # behind the beasts
    assert run(g, 40, lambda: g.visit_of(v)["fell"] is not None)
    assert g.visit_of(v)["lit"] <= 0.1


@pytest.mark.parametrize("why", ["blood", "blows"])
def test_it_breaks_off_at_half_blood_and_after_two_blows(why):
    g, v, cs = village()
    g.hurt = lambda *a, **k: None
    p = sent(g)
    assert run(g, 30, lambda: v.target == ("b", p["bid"]))
    run(g, 1)
    assert g.visit_of(v)["stage"] == "claw"
    if why == "blood":
        v.hp = 0.49 * v.max
    else:
        v.blows_taken = 2
    run(g, 0.5)
    vis = g.visit_of(v)
    assert vis["stage"] == "out" and vis["reason"] == why
    assert run(g, 6, lambda: not v.in_pool)


def test_the_longest_way_home_ends_no_claws_only_the_real_one_does():
    g, v, cs = village(at=143.0)
    g.hurt = lambda *a, **k: None
    p = sent(g)
    assert p["with"]
    g.home_need_s = lambda u: 1e9
    assert run(g, 60, lambda: g.visit_of(v)["fell"] is not None) and g.visit_of(v)["kind"] == "claw"


@pytest.mark.parametrize("corner", [(134.9, 48.3), (48.0, 134.0)])
def test_it_comes_to_their_spot_round_the_light_from_every_corner(corner):
    g, v, cs = village(at=42.0)
    assert run(g, 40, lambda: g.pair is not None and all(m["stage"] == "wait" for m in g.pair["of"].values()) or
               g.pair is not None and g.pair["sent"] is not None)
    if g.pair["sent"] is not None:  # it stood there first: a second look with it far off
        g.pair["sent"] = None
        for m in g.pair["of"].values():
            m["stage"] = "wait"
        v.bn = None
    st = g.bn(v)
    st["wait"], st["wait_next"] = None, g.t + 1e6
    v.x, v.y = g._walkable(*corner)
    v.path, v.dest, v.goal, v.target, v.prey = [], None, None, None, None
    g.visit_of(v).update(stage="approach", kind=None)
    lit = []
    assert run(g, 60, lambda: g.pair["sent"] is not None, lambda: lit.append(v.in_pool)) and g.pair["with"] and not any(lit)


# ------------------------------------------------------------------------------------------- 13. whole beasts
@pytest.mark.parametrize("bear, boar, goes", [(170, 110, True), (160, 110, False)])
def test_hurt_ones_wait_one_night_and_then_go_as_they_are(bear, boar, goes):
    g, v, cs = village(at=45.0)
    cs[0].hp, cs[1].hp = bear, boar
    assert run(g, 40, lambda: g.pair is not None and g.pair["sent"] is not None) is goes
    if goes:
        return
    assert g.pair_log == [] and g.pair_hurt == 2
    rp.clock(g, g.t + CYCLE * g._f() - 40)
    g.pair_next = -math.inf
    for c in cs:
        c.x, c.y, c.hp = v.x + 1.0, v.y, 100
    assert g._pair_whole(cs) and g.day == 3


def test_a_free_slot_takes_a_whole_one_of_the_hurt_kind():
    g, v, cs = village()
    v.level = 3
    g.creature_cap = lambda u: 3
    cs[0].hp = 60
    assert not g._pair_whole(cs)
    assert g.held_kinds(v) == {"boar"} and g.wants_batterer(v)
    third = g.spawn(fang.CREATURE, fang.VAMPIRES, *g._walkable(v.x + 4, v.y), owner=v.pid, sub="bear")
    assert not g.wants_batterer(v) and set(g._pair_beasts(v)) == {third, cs[1]} and g._pair_whole(g._pair_beasts(v))


def test_they_gather_in_the_dark_out_of_the_reach_of_every_tower_they_know():
    g, v, cs = village(at=42.0)
    vx, vy = rp.centre(g)
    t = g.place_building("tower", *g._walkable(vx + 7.0, vy + 7.0), done=True)
    know(g)
    assert t.bid in g.vknown
    lit = []
    each = lambda: lit.extend(1 for c in cs if g.pair is not None and g.pair["sent"] is None  # noqa: E731
                              and g.light_known().pool(c.x, c.y) >= g.T_DETECT)
    assert run(g, 60, lambda: g.pair is not None and g.pair["sent"] is not None, each) and not lit
    assert math.dist(g.pair["spot"], (t.cx, t.cy)) > 30.0
    assert all(math.dist((c.x, c.y), (t.cx, t.cy)) > 27.0 for c in cs)


def test_after_20_s_at_the_wall_both_still_go_in_when_it_falls():
    """The tick it falls its side doesn't know yet: whoever stands before it sees it, and doesn't turn back."""
    g, v, cs = village()
    g.hero_bot = lambda u, dt: None
    g.hurt = lambda *a, **k: None
    p = sent(g)
    b = g.buildings[p["bid"]]
    assert run(g, 40, lambda: all(c.target == ("b", b.bid) for c in cs))
    b.max = b.hp = 900
    run(g, 25)
    b.hp = 5
    was = []
    assert run(g, 10, lambda: b.bid not in g.buildings)
    run(g, 1, each=lambda: was.extend(m["stage"] for m in g.pair["of"].values()))
    assert "back" not in was and [m["stage"] for m in g.pair["of"].values()] == ["in", "in"]


# ------------------------------------------------------------------------------------------- 14. the piece
def walls(g):
    return {b.bid: (b.cx, b.cy) for b in g.buildings.values() if b.kind in ("wall", "gate")}


def test_the_piece_nearest_to_people_it_saw_in_the_last_minute_else_to_the_middle():
    g, v, _ = village(held=())
    vx, vy = rp.centre(g)
    seen, at = g.knowledge(v.pid).seen, walls(g)
    seen.clear()
    mid = g._pair_piece(v)
    least = min(math.dist(q, (vx, vy)) for q in at.values())
    assert math.dist(at[mid], (vx, vy)) <= least + 2.0
    far = max(at, key=lambda q: at[q][1] - at[q][0])  # some corner
    d = math.dist(at[far], (vx, vy))
    x, y = (at[far][i] + ((vx, vy)[i] - at[far][i]) * 4.0 / d for i in range(2))
    for i in range(3):
        seen[9000 + i] = {"kind": fang.VILLAGER, "t": g.t - 50.0 * g._f(), "x": x + i, "y": y, "c": 0}
    seen[9100] = {"kind": fang.VILLAGER, "t": g.t, "x": vx, "y": vy, "c": 0}  # one alone in the middle
    got = g._pair_piece(v)
    assert math.dist(at[got], (x, y)) <= 7.0 and got != mid
    for i in range(3):
        seen[9000 + i]["t"] = g.t - 61.0 * g._f()  # too long ago
    assert math.dist(at[g._pair_piece(v)], (vx, vy)) <= least + 2.0
    seen[9000]["t"], seen[9000]["up"] = g.t, 1  # an archer on his tower is nobody they reach
    assert math.dist(at[g._pair_piece(v)], (vx, vy)) <= least + 2.0


def test_the_piece_goes_by_the_bots_own_eyes_not_by_another_bots():
    g, v, _ = village(held=(), vampires=2)
    o = next(u for u in g.units.values() if u.kind == fang.VAMPIRE and u is not v)
    g.knowledge(v.pid).seen.clear()
    before, at = g._pair_piece(v), walls(g)
    far = max(at, key=lambda q: math.dist(at[q], at[before]))
    vx, vy = rp.centre(g)
    for i in range(3):
        g.knowledge(o.pid).seen[9000 + i] = {"kind": fang.VILLAGER, "t": g.t, "x": at[far][0] * 0.8 + vx * 0.2, "y": at[far][1] * 0.8 + vy * 0.2, "c": 0}
    assert g._pair_piece(v) == before


# ------------------------------------------------------------------------------------------- 15. the vampire inside
def through(hp=30):
    """The piece just fell, the pair and the vampire at it, one worker 7 m in."""
    g, v, cs = village()
    g.hero_bot = lambda u, dt: None
    real, g.hurt = g.hurt, lambda *a, **k: None
    p = sent(g)
    assert run(g, 40, lambda: v.target == ("b", p["bid"]))
    vx, vy = rp.centre(g)
    for u in list(g.units.values()):
        if u.side == H:
            u.x, u.y, u.job = 5.0, 5.0, ("hold", 5.0, 5.0)
    gx, gy = p["gap"]
    d = math.dist((gx, gy), (vx, vy))
    w = g._unit(fang.VILLAGER, H, *g._walkable(gx + 7 * (vx - gx) / d, gy + 7 * (vy - gy) / d), hp, 3.0)
    w.job = ("hold", w.x, w.y)
    g.hurt = lambda t, dmg, by, ranged=False: real(t, dmg, by, ranged) if by is not None and by.side == fang.VAMPIRES else None
    return g, v, cs, w, p


def test_it_follows_in_the_same_go_for_one_blow_and_out():
    g, v, cs, w, p = through()
    for c in cs:
        c.hp = 1e9
        g.pair_of(c)["skip"].add(w.uid)  # the beasts leave him to it
    b = g.buildings[p["bid"]]
    b.hp = 5.0
    dark = []
    assert run(g, 15, lambda: not w.alive, lambda: dark.append(not v.in_pool) if b.bid not in g.buildings else None)
    vis = g.visit_of(v)
    assert not any(dark[3:]) and vis["blows"] == 1 and g.night_kills[2] == 1  # never back in the dark in between
    assert run(g, 8, lambda: not v.in_pool)


def test_half_the_bows_count_while_a_beast_of_its_own_lives_inside():
    g, v, cs, w, p = through()
    g.bows_near = lambda u, x, y: 5
    v.hp = 0.35 * v.max + 8.0 + 6.4 * 3 * 3 + 1.0  # three volleys of half of five bows, rounded up
    assert not g.deep_affords(v, w, w.x, w.y, [], 5.0)
    g.pair_of(cs[0])["stage"] = "in"
    assert g.beasts_inside(v) and g.deep_affords(v, w, w.x, w.y, [], 5.0)
    g.kill(cs[0].uid)
    assert not g.beasts_inside(v)


def test_a_persons_vampire_never_claws_by_itself():
    g, v, cs = village()
    p = sent(g)
    g.bots.discard(v.pid)
    x, y = v.x, v.y
    v.mx = v.my = 0.0
    v.path, v.target = [], None
    run(g, 15)
    assert v.target is None and p["blow"] is None and math.dist((v.x, v.y), (x, y)) < 1.0


def test_an_easy_or_an_all_bot_match_has_none_of_it():
    for k in ({"skill": "easy", "night": 5}, {"person": False}):
        g, v, cs = village(**k)
        run(g, 30)
        assert g.pair_log == [] and g.pair_hunger(v) == 0.0 and g.visit_of(v)["kind"] != "claw" and not g.beasts_inside(v)


# ------------------------------------------------------------------------------------------- cost
def test_the_follow_costs_no_think_more_than_a_bots_look():
    worst = []
    for _ in range(3):
        g, v, cs, w, p = through()
        g.buildings[p["bid"]].hp = 5.0
        assert run(g, 10, lambda: g.visit_of(v)["fell"] is not None)
        vis = g.visit_of(v)
        g.thinks, ms = (lambda u: True), []
        for _k in range(5):
            if vis["stage"] != "claw":
                break
            t = time.perf_counter()
            g._follow_tick(v, vis)
            ms.append(1000 * (time.perf_counter() - t))
        worst.append(max(ms, default=0.0))
    print("\nfollow, a think:", round(min(worst), 3), "ms")
    assert min(worst) <= 0.3 * perf_scale()


# ------------------------------------------------------------------------------------------- a wall round a building
def bends(sides, kind="tower", dy=0.0):
    """The closed line with a person's building in the place of a wall in the middle of each of these sides, the bots' wall
    round it: (game, vampire, {side: the pieces of that bend}, {side: the bid of the piece that stood there}, the rows)."""
    g, v, _ = village(held=())
    vx, vy = rp.centre(g)
    out, fell, rows = {}, {}, {}
    walls = [b for b in g.buildings.values() if b.kind == "wall"]
    box = min(b.cx for b in walls), min(b.cy for b in walls), max(b.cx for b in walls), max(b.cy for b in walls)
    for side in sides:
        across = side in ("west", "east")
        edge = {"west": box[0], "north": box[1], "east": box[2], "south": box[3]}[side]
        on = [b for b in walls if abs((b.cx if across else b.cy) - edge) < 1.0 and (b.y1 - b.y0 > b.x1 - b.x0) == across]
        for b in sorted(on, key=lambda b: abs(b.cy - vy) if across else abs(b.cx - vx)):
            at = (b.cx, b.cy)
            row = g.vrows[b.bid][0]
            run_ = (g._plan_ident(row),)
            g.destroy_building(b.bid)
            del g.vrows[b.bid]
            t = g.place_building(kind, at[0], at[1] + dy, f=0, owner="h0", done=True)
            know(g)
            g.hknown_ver += 1
            chain = t is not None and g.bend_for(run_)
            if chain:
                break
            if t is not None:
                g.destroy_building(t.bid)
            g.place_building("wall", *at, f=row[9], done=True)
            know(g)
        assert chain, side
        fell[side], rows[side] = b.bid, row
        out[side] = [g.place_building("wall", *fang_plans.spot(g, p), f=p[3], done=True) for p in chain]
        assert all(out[side])
        know(g)
    return g, v, out, fell, rows


def test_every_piece_the_pair_may_take_is_struck_from_a_face_reached_from_outside():
    g, v, new, _, _ = bends(["north", "east", "south", "west"])
    far = g._walkable(g.play[0] + 4, g.play[1] + 4)
    ours = {b.bid for bend in new.values() for b in bend}
    skipped, turned = 0, 0
    for bid in sorted(g.vknown):
        if g._known_segment(bid) is None:
            continue
        face = g._piece_face(bid)
        if face is None:
            skipped += 1
            assert g._pair_piece(v, [b for b in g.vknown if b != bid]) is None  # the pair never goes for it
            continue
        cx, cy = g._known_segment(bid)
        turned += face[0] * (cx - rp.centre(g)[0]) + face[1] * (cy - rp.centre(g)[1]) < 0
        g.pair = {"face": face}
        spots = [g._claw_front(bid, face)] + [g._pair_front(v, {"bid": bid, "then": "in", "k": k}) for k in (0, 1)]
        for x, y in spots:
            assert g.nav.cell_of(x, y) not in g._known_built()
        g.pair = None
        if bid in ours:  # and by the search the beasts walk by
            for x, y in spots:
                q = g.paths.request(g.nav.cell_of(*far), g.nav.cell_of(x, y), "o")
                assert run(g, 20, lambda: q.done) and q.path, (bid, x, y)
    print("skipped", skipped, "turned", turned)
    assert skipped + turned  # the sides of the bends: as built they were struck from between tower and wall
    for bend in new.values():
        assert any(g._piece_face(b.bid) is not None for b in bend)


def test_a_gap_a_wall_goes_round_is_none_any_more_until_that_wall_falls():
    g, v, new, fell, rows = bends(["east"], kind="torch", dy=1.0)
    g.vgaps.clear()
    for b in new["east"]:
        del g.vrows[b.bid]
    g.vknown, g.vknown_ver = set(g.vrows), g.vknown_ver + 1
    row = rows["east"]
    g.gap_seen(row)
    at = (row[2] + row[4]) / 2, (row[3] + row[5]) / 2
    assert list(g.known_gaps()) == [at]  # nobody of its side saw the new wall yet
    know(g)
    assert g.nav.cell_of(*at) not in g._known_built()  # the new wall stands round the place, not in it
    assert list(g.known_gaps()) == [] and not g.vgaps
    b = new["east"][len(new["east"]) // 2]
    g.destroy_building(b.bid)
    g.gap_seen(g.vrows.pop(b.bid)[0])
    g.vknown, g.vknown_ver = set(g.vrows), g.vknown_ver + 1
    assert list(g.known_gaps()) == [(b.cx, b.cy)]


def test_the_known_outside_is_worked_out_once_a_change_and_cheap():
    g, *_ = bends(["south"])

    def once():
        g.vknown_ver += 1
        g._known_built()
        t = time.thread_time()
        g._known_outside()
        return 1000 * (time.thread_time() - t)
    ms, scale = min(once() for _ in range(9)), perf_scale()
    print(f"known outside: {ms:.3f} ms")
    assert g._known_outside() is g._known_outside() and ms < 0.6 * scale
