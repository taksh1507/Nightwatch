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


def test_counter_reset_counted(tmp_path):
    write_dataset(tmp_path, [row(1, 0, "A-1", 100), row(2, 1, "A-1", 180), row(3, 2, "A-1", 40)])
    ingest(tmp_path, tmp_path / "r.db", workers=0)
    s = analyze(tmp_path / "r.db")["summary"]
    assert s["counter_resets"] == 1 and s["total_traffic_bytes"] == 120
    c = sqlite3.connect(str(tmp_path / "r.db"))
    assert c.execute("SELECT is_reset FROM readings WHERE ts=(SELECT max(ts) FROM readings) AND cell_id='A-1'").fetchone()[0] == 1
