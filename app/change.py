"""Change request: (1) late rows from an offline collector, (2) R5 now needs 3 consecutive down intervals.

Applied incrementally on top of the finished database, so the 278k-row feed is NOT read again:
  1. the answers calculated before the change (A1-A5) are frozen in meta['answers_before_change'];
  2. kpi_late.csv is appended with the same UPSERT (R1: highest ingest_seq wins, R2: late rows kept by event time);
  3. everything is re-analysed with the new R5 threshold; A6 = total traffic, A7 = unplanned incidents.
"""
import json
import sqlite3

from . import config
from .analytics import analyze
from .database import connect
from .pipeline import ingest


def _meta(conn, key):
    r = conn.execute("SELECT v FROM meta WHERE k=?", (key,)).fetchone()
    return json.loads(r[0]) if r else None


def apply_change(data_dir=None, db_path=None, late_file="kpi_late.csv"):
    conn = connect(db_path)
    if _meta(conn, "change_request"):
        conn.close()
        raise SystemExit("change request already applied to this database; rebuild first with `python run.py all`")
    before = _meta(conn, "answers")
    sb = _meta(conn, "summary")
    if not before or not sb:
        conn.close()
        raise SystemExit("run `python run.py all` (the original analysis) before applying the change request")
    conn.execute("INSERT OR REPLACE INTO meta VALUES('answers_before_change', ?)", (json.dumps(before),))
    conn.execute("INSERT OR REPLACE INTO meta VALUES('summary_before_change', ?)", (json.dumps(sb),))
    conn.commit()
    n_before = conn.execute("SELECT count(*) FROM readings").fetchone()[0]
    conn.close()

    st = ingest(data_dir, db_path, workers=0, source=late_file, append=True)
    late_rows = st["raw_rows"] - sb["raw_rows"]
    # step A: late rows only, old R5 threshold -> isolates the effect of each half of the change
    late_only = analyze(db_path, min_incident_intervals=config.MIN_INCIDENT_INTERVALS)["summary"]
    # step B: late rows + new R5 threshold -> the final, post-change results
    after = analyze(db_path, min_incident_intervals=config.CHANGE_MIN_INCIDENT_INTERVALS)["summary"]

    conn = sqlite3.connect(str(db_path or config.DB_PATH))
    n_after = conn.execute("SELECT count(*) FROM readings").fetchone()[0]
    answers = {
        "generated_from": "processed_dataset", "status": "change_applied", "mapping_verified": True,
        "answers": {**before["answers"],                                        # A1-A5: as before the change
                    "A6": round(after["total_traffic_gb"], 2),
                    "A7": after["site_incidents_unplanned"]},
        "notes": "A1-A5 are the pre-change answers (already entered). A6/A7 are after the late rows and the 3-interval rule.",
        "change_request": {
            "late_rows_in_file": late_rows, "new_readings_filling_gaps": n_after - n_before,
            "late_rows_replacing_or_duplicating": late_rows - (n_after - n_before),
            "min_incident_intervals_before": config.MIN_INCIDENT_INTERVALS,
            "min_incident_intervals_after": config.CHANGE_MIN_INCIDENT_INTERVALS,
            "traffic_gb": {"before": sb["total_traffic_gb"], "after": after["total_traffic_gb"]},
            "site_incidents_unplanned": {"before": sb["site_incidents_unplanned"],
                                         "late_rows_only_2_interval_rule": late_only["site_incidents_unplanned"],
                                         "after_late_rows_and_3_interval_rule": after["site_incidents_unplanned"]},
            "site_incidents_planned": {"before": sb["site_incidents_planned"], "after": after["site_incidents_planned"]},
            "cell_incidents": {"before": sb["cell_incidents"], "late_only": late_only["cell_incidents"],
                               "after": after["cell_incidents"]},
            "clean_readings": {"before": sb["clean_rows"], "after": after["clean_rows"]},
            "sleeping_high_cells_after": after["sleeping_high_cells"],
        },
        "supporting": {k: after[k] for k in ("raw_rows", "duplicate_rows", "conflicting_duplicates", "counter_resets",
                                             "empty_prb_readings", "cell_incidents", "site_incidents",
                                             "sleeping_watchlist")},
    }
    conn.execute("INSERT OR REPLACE INTO meta VALUES('answers', ?)", (json.dumps(answers),))
    conn.execute("INSERT OR REPLACE INTO meta VALUES('change_request', ?)", (json.dumps(answers["change_request"]),))
    conn.commit()
    conn.close()
    config.ANSWERS_PATH.write_text(json.dumps(answers, indent=2), encoding="utf-8")
    return answers
