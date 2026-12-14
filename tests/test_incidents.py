from app.database import ist_to_utc
from app.incidents import classify, find_cell_incidents, merge_site_incidents

S = 300


def reads(spec):  # spec: [(slot, avail)]
    return [(1000 + s * S, a) for s, a in spec]


def test_single_down_interval_is_not_an_incident():
    assert find_cell_incidents(reads([(0, 300), (1, 0), (2, 300)])) == []


def test_two_consecutive_down_intervals_form_half_open_incident():
    r = find_cell_incidents(reads([(0, 300), (1, 0), (2, 0), (3, 0), (4, 300)]))
    assert r == [(1000 + S, 1000 + 4 * S, 3)]


def test_missing_interval_breaks_the_streak():
    assert find_cell_incidents(reads([(1, 0), (3, 0)])) == []          # slot 2 missing: not consecutive
    assert find_cell_incidents(reads([(1, 0), (2, 0), (4, 0)])) == [(1000 + S, 1000 + 3 * S, 2)]


def test_partial_availability_is_not_down():
    assert find_cell_incidents(reads([(1, 0), (2, 150), (3, 0)])) == []


def test_unfinished_incident_at_end_is_closed():
    assert find_cell_incidents(reads([(0, 0), (1, 0)])) == [(1000, 1000 + 2 * S, 2)]


def test_transitive_overlap_merges_and_touching_stays_separate():
    g = merge_site_incidents([("C", 20, 35), ("A", 0, 15), ("B", 10, 25)])
    assert len(g) == 1 and (g[0]["start"], g[0]["end"]) == (0, 35) and sorted(g[0]["cells"]) == ["A", "B", "C"]
    g = merge_site_incidents([("A", 0, 10), ("B", 10, 20)])
    assert len(g) == 2


def test_ist_to_utc_conversion():
    from datetime import datetime, timezone
    assert ist_to_utc("2026-12-08 02:30") == int(datetime(2026, 12, 7, 21, 0, tzinfo=timezone.utc).timestamp())


def test_full_containment_is_planned_partial_is_unplanned():
    w = [("T1", 100, 300)]
    assert classify(150, 250, w)[:2] == ("planned", "T1")
    assert classify(100, 300, w)[0] == "planned"                      # boundaries inclusive for containment
    assert classify(50, 250, w)[0] == "unplanned"
    assert classify(150, 350, w)[0] == "unplanned"
    assert classify(150, 250, [])[0] == "unplanned"


def test_separate_tickets_are_not_combined():
    w = [("T1", 100, 200), ("T2", 200, 300)]                          # adjacent windows
    assert classify(150, 250, w)[0] == "unplanned"
