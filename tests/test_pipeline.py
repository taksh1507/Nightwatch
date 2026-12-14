import sqlite3

from app import worker
from app.pipeline import ingest
from tests.helpers import row, write_dataset


def _rows():
    # out-of-order arrival, a late row (slot 1 arrives last), and duplicates (slot 2 twice; slot 3 three times)
    return [row(1, 0, "A-1", 100), row(2, 2, "A-1", 300), row(3, 3, "A-1", 400), row(4, 4, "A-1", 500),
            row(5, 2, "A-1", 310), row(6, 3, "A-1", 410), row(7, 3, "A-1", 405), row(8, 1, "A-1", 200)]


def _read(db):
    c = sqlite3.connect(str(db))
    try:
        return {(r[0], r[1]): r for r in c.execute(
            "SELECT cell_id, ts, ingest_seq, dl_bytes_total, dup_n, conflict FROM readings")}
    finally:
        c.close()


def test_highest_ingest_seq_wins_and_late_rows_kept(tmp_path):
    write_dataset(tmp_path, _rows())
    st = ingest(tmp_path, tmp_path / "x.db", workers=0, batch_size=3)
    got = _read(tmp_path / "x.db")
    by_slot = {(k[1] - 1796601600) // 300: v for k, v in got.items()}
    assert by_slot[2][2:4] == (5, 310)       # seq 5 beat seq 2
    assert by_slot[3][2:4] == (7, 405)       # seq 7 beat 3 and 6 even though 6 arrived before it
    assert by_slot[1][3] == 200              # late arrival is not discarded
    assert st["raw_rows"] == 8 and st["clean_rows"] == 5 and st["duplicate_rows"] == 3
    assert st["accounting_ok"] and by_slot[3][4] == 2 and by_slot[3][5] == 1


def test_worker_counts_give_identical_clean_readings(tmp_path):
    write_dataset(tmp_path, _rows() * 1)
    digests = {w: ingest(tmp_path, tmp_path / f"{w}.db", workers=w, batch_size=2)["digest"] for w in (0, 1, 2)}
    assert len(set(digests.values())) == 1


def test_out_of_order_batch_completion_is_harmless(tmp_path):
    # same batches applied in opposite order -> same winner (commutative max)
    write_dataset(tmp_path, _rows())
    a = ingest(tmp_path, tmp_path / "a.db", workers=0, batch_size=1)["digest"]
    b = ingest(tmp_path, tmp_path / "b.db", workers=0, batch_size=100)["digest"]
    assert a == b


def test_invalid_rows_are_rejected_with_reason(tmp_path):
    bad = ["9,not-a-ts,A-1,1,1,1,0,1,300\n", "10,2026-12-07T00:00:00Z,ZZZ,1,1,1,0,1,300\n",
           "11,2026-12-07T00:00:00Z,A-1,abc,1,1,0,1,300\n", "12,2026-12-07T00:00:00Z,A-1,5,1,1,0,1,999\n"]
    write_dataset(tmp_path, [row(1, 0, "A-1", 100)] + bad)
    st = ingest(tmp_path, tmp_path / "r.db", workers=0)
    assert st["clean_rows"] == 1 and st["rejected_rows"] == 4
    assert set(st["reject_reasons"]) == {"bad_ts", "unknown_cell", "bad_dl_bytes", "bad_avail"}


def test_pool_run_reports_no_failures_and_is_a_valid_multiprocessing_run(tmp_path):
    write_dataset(tmp_path, _rows())
    st = ingest(tmp_path, tmp_path / "m.db", workers=2, batch_size=2)
    assert st["worker_failures"] == 0 and st["batch_retries"] == 0 and st["multiprocessing_valid"] is True
    inline = ingest(tmp_path, tmp_path / "i.db", workers=0)
    assert inline["multiprocessing_valid"] is False          # inline baseline is never reported as a pool run


def test_benchmark_aborts_when_a_worker_failed(tmp_path, monkeypatch):
    from app import benchmark
    bad = {"worker_failures": 1, "batch_retries": 1, "worker_failure_samples": ["BrokenProcessPool"],
           "multiprocessing_valid": False, "elapsed_seconds": 1.0, "rows_per_second": 1.0, "raw_rows": 1,
           "clean_rows": 1, "duplicate_rows": 0, "rejected_rows": 0, "batch_size": 1, "digest": "x"}
    monkeypatch.setattr(benchmark, "ingest", lambda *a, **k: dict(bad))
    import pytest
    with pytest.raises(RuntimeError, match="benchmark invalid"):
        benchmark.run_benchmark(tmp_path, tmp_path / "b.db", [4], 1)


def _apply(db, batches):
    from app.database import connect
    from app.pipeline import UPSERT_SQL
    conn = connect(db, fresh=True)
    for b in batches:
        conn.executemany(UPSERT_SQL, b)
    conn.commit()
    got = conn.execute("SELECT ingest_seq, dl_bytes_total, dup_n, conflict FROM readings").fetchall()
    conn.close()
    return got


def test_reversed_batch_application_lower_seq_never_overwrites_higher(tmp_path):
    # record tuple: cell, ts, seq, dl, prb, rrc, drops, attempts, avail, dup_n, conflict
    high = [("A-1", 0, 105, 110, 1.0, 1, 0, 1, 300, 0, 0)]
    low = [("A-1", 0, 101, 100, 1.0, 1, 0, 1, 300, 0, 0)]
    in_order = _apply(tmp_path / "a.db", [low, high])
    reversed_ = _apply(tmp_path / "b.db", [high, low])        # the higher sequence is applied first
    assert in_order == reversed_ == [(105, 110, 1, 1)]        # winner kept either way; 1 duplicate, 1 conflict


def test_duplicate_and_conflict_counters(tmp_path):
    same = ("A-1", 0, 1, 100, 1.0, 1, 0, 1, 300, 0, 0)
    same2 = ("A-1", 0, 2, 100, 1.0, 1, 0, 1, 300, 0, 0)      # identical values, higher seq: duplicate, no conflict
    assert _apply(tmp_path / "c.db", [[same], [same2]]) == [(2, 100, 1, 0)]
    diff = ("A-1", 0, 3, 999, 1.0, 1, 0, 1, 300, 0, 0)        # differing value: conflict
    assert _apply(tmp_path / "d.db", [[same], [same2], [diff]]) == [(3, 999, 2, 1)]
    folded = ("A-1", 0, 4, 100, 1.0, 1, 0, 1, 300, 2, 1)       # worker already folded 2 duplicates with a conflict
    assert _apply(tmp_path / "e.db", [[same], [folded]]) == [(4, 100, 3, 1)]


def test_one_and_four_workers_produce_identical_data_and_analytics(tmp_path):
    import random

    from app.analytics import analyze
    rnd = random.Random(7)
    rows, seq = [], 0
    for cell in ("A-1", "A-2"):
        c = 0
        for slot in range(600):
            c += rnd.randint(0, 50)
            avail = 0 if 100 <= slot < 104 else 300
            for _ in range(2 if rnd.random() < 0.1 else 1):          # ~10% duplicates (some conflicting)
                seq += 1
                rows.append(row(seq, slot, cell, c + (rnd.randint(1, 5) if _ else 0), avail=avail))
    rnd.shuffle(rows)                                                # arrival order != event order
    write_dataset(tmp_path, rows)
    res = {}
    for w in (1, 4):
        st = ingest(tmp_path, tmp_path / f"w{w}.db", workers=w, batch_size=100)
        assert st["multiprocessing_valid"] and st["worker_failures"] == 0
        a = analyze(tmp_path / f"w{w}.db")["summary"]
        res[w] = (st["digest"], st["clean_rows"], st["duplicate_rows"], st["conflicting_duplicates"], a["total_traffic_bytes"],
                  a["counter_resets"], a["site_incidents"], a["mean_prb_pct"])
    assert res[1] == res[4] and res[1][2] > 0


def test_empty_prb_preserved_as_null():
    worker.init_worker({"A-1"}, tuple(range(9)))
    recs, rej, _ = worker.process_batch([(2, ["1", "2026-12-07T00:00:00Z", "A-1", "5", "", "3", "0", "1", "300"])])
    assert not rej and recs[0][4] is None
