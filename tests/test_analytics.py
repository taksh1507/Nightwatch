import sqlite3

from app.analytics import analyze, normalise_prb, traffic_deltas
from app.pipeline import ingest
from tests.helpers import row, write_dataset


def test_traffic_example_from_spec():
    d = traffic_deltas([100, 180, 260, 40, 110])
    assert [x[0] for x in d] == [0, 80, 80, 40, 70] and sum(x[0] for x in d) == 270
    assert [x[1] for x in d] == [False, False, False, True, False]


def test_first_reading_zero_and_flat_counter():
    assert traffic_deltas([500]) == [(0, False)]
    assert traffic_deltas([5, 5]) == [(0, False), (0, False)]


def test_missing_interval_does_not_zero_the_counter():
    # readings at slot 0 and slot 3 only: delta spans the gap, never treats missing as a 0 counter
    assert traffic_deltas([100, 400]) == [(0, False), (300, False)]


def test_vendor_prb_normalisation():
    assert normalise_prb(0.1273, "CHARLIE") == 12.73
    assert normalise_prb(49.2, "ALPHA") == 49.2 and normalise_prb(49.2, "BRAVO") == 49.2
    assert normalise_prb(None, "CHARLIE") is None


def test_mean_prb_excludes_empty_and_scales_charlie(tmp_path):
    rows = [row(1, 0, "A-1", 1, prb="20"), row(2, 1, "A-1", 2, prb=""), row(3, 0, "A-2", 1, prb="0.4")]
    write_dataset(tmp_path, rows)
    ingest(tmp_path, tmp_path / "p.db", workers=0)
    s = analyze(tmp_path / "p.db")["summary"]
    assert s["prb_readings_used"] == 2 and abs(s["mean_prb_pct"] - 30.0) < 1e-9 and s["empty_prb_readings"] == 1


def test_decommission_keeps_history_and_excludes_later_readings(tmp_path):
    cells = ["cell_id,site_id,cluster,vendor,band_mhz,status,decommissioned_at",
             "A-1,S1,C1,ALPHA,700,decommissioned,2026-12-07T00:10:00Z"]
    write_dataset(tmp_path, [row(1, 0, "A-1", 10), row(2, 1, "A-1", 20), row(3, 2, "A-1", 30), row(4, 3, "A-1", 40)],
                  cells=cells)
    ingest(tmp_path, tmp_path / "d.db", workers=0)
    s = analyze(tmp_path / "d.db")["summary"]
    assert s["post_decommission_readings_excluded"] == 2     # slots 2,3 are at/after decommission
    assert s["total_traffic_bytes"] == 10                    # pre-decommission history preserved (10 -> 20)
    assert s["decommissioned_cells"] == 1


def test_answer_mapping_follows_assessment_questions():
    from app.analytics import build_answers
    s = {"clean_rows": 272503, "total_traffic_gb": 63695.546290528, "site_incidents_unplanned": 20,
         "site_incidents_planned": 6, "mean_prb_pct": 42.06088228678469, "sleeping_high_cells": ["B-2", "A-1"],
         "raw_rows": 0, "duplicate_rows": 0, "conflicting_duplicates": 0, "counter_resets": 0,
         "empty_prb_readings": 0, "cell_incidents": 0, "site_incidents": 26, "sleeping_watchlist": 0}
    a = build_answers(s)["answers"]
    assert a["A1"] == 272503 and a["A2"] == 63695.55          # A2: two decimals
    assert a["A3"] == 20 and isinstance(a["A3"], int)         # A3: unplanned incidents (not PRB)
    assert a["A4"] == 42.06                                   # A4: mean PRB, two decimals
    assert a["A5"] == "A-1, B-2"                              # A5: comma separated cell ids
    assert a["A6"] is None and a["A7"] is None                # locked until the change request exists


def test_counter_reset_counted(tmp_path):
    write_dataset(tmp_path, [row(1, 0, "A-1", 100), row(2, 1, "A-1", 180), row(3, 2, "A-1", 40)])
    ingest(tmp_path, tmp_path / "r.db", workers=0)
    s = analyze(tmp_path / "r.db")["summary"]
    assert s["counter_resets"] == 1 and s["total_traffic_bytes"] == 120
    c = sqlite3.connect(str(tmp_path / "r.db"))
    try:
        last = c.execute("SELECT is_reset FROM readings WHERE ts=(SELECT max(ts) FROM readings) AND cell_id='A-1'").fetchone()
        assert last[0] == 1
    finally:
        c.close()
