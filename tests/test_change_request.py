"""Change request: late rows (R1/R2 still apply) and the 3-interval incident rule (R5)."""
import json
import sqlite3

import pytest

from app import config
from app.analytics import analyze
from app.change import apply_change
from app.incidents import find_cell_incidents
from app.pipeline import ingest
from tests.helpers import HEADER, row, write_dataset

S = 300


def reads(spec):
    return [(1000 + s * S, a) for s, a in spec]


# ---- rule: an incident now needs 3 consecutive down intervals ------------------------------------------------
def test_new_rule_two_down_intervals_are_no_longer_an_incident():
    spec = reads([(0, 300), (1, 0), (2, 0), (3, 300)])
    assert len(find_cell_incidents(spec)) == 1                                           # original rule: 2 is enough
    assert find_cell_incidents(spec, min_len=config.CHANGE_MIN_INCIDENT_INTERVALS) == []


def test_new_rule_three_down_intervals_are_an_incident_half_open():
    spec = reads([(0, 300), (1, 0), (2, 0), (3, 0), (4, 300)])
    assert find_cell_incidents(spec, min_len=3) == [(1000 + S, 1000 + 4 * S, 3)]


def test_new_rule_gap_or_partial_still_breaks_the_run():
    assert find_cell_incidents(reads([(1, 0), (2, 0), (4, 0)]), min_len=3) == []        # slot 3 missing
    assert find_cell_incidents(reads([(1, 0), (2, 0), (3, 100), (4, 0)]), min_len=3) == []  # partial is not down


def test_original_rule_is_still_the_default():
    assert config.MIN_INCIDENT_INTERVALS == 2 and config.CHANGE_MIN_INCIDENT_INTERVALS == 3


# ---- late rows: appended with the same R1 UPSERT ---------------------------------------------------------------
def _base(tmp_path):
    # A-1 has slots 0..5, with slots 2 and 3 MISSING; slot 4 is a down interval
    rows = [row(1, 0, "A-1", 100), row(2, 1, "A-1", 200), row(3, 4, "A-1", 500, avail=0), row(4, 5, "A-1", 600)]
    write_dataset(tmp_path, rows)
    ingest(tmp_path, tmp_path / "c.db", workers=0)
    return tmp_path / "c.db"


def _late(tmp_path, rows):
    (tmp_path / "kpi_late.csv").write_text(HEADER + "".join(rows))


def _readings(db):
    c = sqlite3.connect(str(db))
    try:
        return {r[0]: r[1:] for r in c.execute("SELECT ts, ingest_seq, dl_bytes_total, dup_n, conflict FROM readings")}
    finally:
        c.close()


def test_late_rows_fill_gaps_and_higher_seq_replaces(tmp_path):
    db = _base(tmp_path)
    _late(tmp_path, [row(50, 2, "A-1", 300), row(51, 3, "A-1", 400),       # fill the two gaps
                     row(52, 1, "A-1", 250)])                              # replaces slot 1 (seq 52 > 2)
    st = ingest(tmp_path, db, workers=0, source="kpi_late.csv", append=True)
    r = _readings(db)
    assert len(r) == 6 and st["clean_rows"] == 6                           # 4 original + 2 gap fills
    ts1 = [t for t, v in r.items() if v[0] == 52][0]
    assert r[ts1][1] == 250 and r[ts1][2:] == (1, 1)                       # winner kept, 1 duplicate, 1 conflict
    assert st["raw_rows"] == 4 + 3 and st["accounting_ok"] and st["append"] is True


def test_append_keeps_main_ingest_timing_and_records_late_file(tmp_path):
    db = _base(tmp_path)
    c = sqlite3.connect(str(db))
    main = json.loads(c.execute("SELECT v FROM meta WHERE k='ingest'").fetchone()[0])
    c.close()
    _late(tmp_path, [row(50, 2, "A-1", 300)])
    ingest(tmp_path, db, workers=0, source="kpi_late.csv", append=True)
    c = sqlite3.connect(str(db))
    shown = json.loads(c.execute("SELECT v FROM meta WHERE k='ingest'").fetchone()[0])
    c.close()
    assert shown["elapsed_seconds"] == main["elapsed_seconds"] and shown["workers"] == main["workers"]  # not the append's
    assert shown["raw_rows"] == main["raw_rows"] + 1 and shown["accounting_ok"] is True
    assert [f["source"] for f in shown["late_files"]] == ["kpi_late.csv"] and shown["late_files"][0]["rows"] == 1


def test_late_row_with_lower_seq_cannot_replace_existing(tmp_path):
    db = _base(tmp_path)
    _late(tmp_path, [row(1, 1, "A-1", 999)])                               # seq 1 < existing seq 2 for that slot
    ingest(tmp_path, db, workers=0, source="kpi_late.csv", append=True)
    kept = [v for v in _readings(db).values() if v[0] == 2][0]
    assert kept[1] == 200 and kept[2] == 1 and kept[3] == 1                # original survives, still counted as conflict


def test_append_requires_an_existing_database(tmp_path):
    write_dataset(tmp_path, [row(1, 0, "A-1", 1)])
    _late(tmp_path, [row(9, 1, "A-1", 2)])
    with pytest.raises(SystemExit):
        ingest(tmp_path, tmp_path / "none.db", workers=0, source="kpi_late.csv", append=True)


# ---- end to end: A6/A7 are computed after both changes, A1-A5 stay frozen ---------------------------------------
def test_apply_change_end_to_end(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "OUTPUT_DIR", tmp_path / "out")
    monkeypatch.setattr(config, "ANSWERS_PATH", tmp_path / "out" / "answers.json")
    (tmp_path / "out").mkdir()
    # A-2 is down for slots 3,4 only (2 intervals): incident under the old rule, not under the new one.
    # A-1 is down for slots 3,4 with slot 5 MISSING until the late file fills it with a third down interval.
    rows = []
    seq = 0
    for cell in ("A-1", "A-2"):
        for slot in range(0, 8):
            if cell == "A-1" and slot == 5:
                continue
            seq += 1
            rows.append(row(seq, slot, cell, slot * 1000, avail=0 if slot in (3, 4) else 300))
    write_dataset(tmp_path, rows)
    ingest(tmp_path, tmp_path / "c.db", workers=0)
    before = analyze(tmp_path / "c.db")["answers"]["answers"]
    assert before["A3"] == 1 and before["A6"] is None and before["A7"] is None     # one site incident (S1), unplanned

    _late(tmp_path, [row(900, 5, "A-1", 5000, avail=0)])
    res = apply_change(tmp_path, tmp_path / "c.db")
    a = res["answers"]
    assert all(a[k] == before[k] for k in ("A1", "A2", "A3", "A4", "A5"))          # pre-change answers frozen
    assert a["A7"] == 1 and a["A6"] is not None                                    # A-1 now has 3 down intervals
    ch = res["change_request"]
    assert ch["new_readings_filling_gaps"] == 1 and ch["late_rows_in_file"] == 1
    assert ch["site_incidents_unplanned"]["after_late_rows_and_3_interval_rule"] == 1
    assert json.loads((tmp_path / "out" / "answers.json").read_text())["answers"]["A7"] == 1
    with pytest.raises(SystemExit):                                                # not applied twice
        apply_change(tmp_path, tmp_path / "c.db")


def test_apply_change_new_rule_removes_two_interval_incidents(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "OUTPUT_DIR", tmp_path / "out")
    monkeypatch.setattr(config, "ANSWERS_PATH", tmp_path / "out" / "answers.json")
    (tmp_path / "out").mkdir()
    rows = [row(i + 1, s, "A-1", s * 100, avail=0 if s in (2, 3) else 300) for i, s in enumerate(range(6))]
    write_dataset(tmp_path, rows)
    ingest(tmp_path, tmp_path / "c.db", workers=0)
    assert analyze(tmp_path / "c.db")["summary"]["site_incidents_unplanned"] == 1
    _late(tmp_path, [row(500, 8, "A-1", 800)])                                     # unrelated late row
    assert apply_change(tmp_path, tmp_path / "c.db")["answers"]["A7"] == 0         # 2 down intervals: no longer an incident
