"""Streaming ingestion: csv iterator -> bounded batches -> worker processes -> single SQLite writer (R1, R2).

Dedup is a commutative max(ingest_seq) per (cell_id, ts), so worker completion order cannot change the result.
No traffic/incident logic runs here; those are computed later in event-time order from the clean table.
"""
import csv
import json
import time
from collections import Counter
from concurrent.futures import FIRST_COMPLETED, ProcessPoolExecutor, wait
from pathlib import Path

from . import config
from .database import connect, load_reference, readings_digest
from .worker import init_worker, process_batch

EXPECTED_COLS = ("ingest_seq", "ts", "cell_id", "dl_bytes_total", "prb_util",
                 "rrc_conn", "drop_calls", "call_attempts", "avail_sec")
_VALUE_COLS = ("dl_bytes_total", "prb_raw", "rrc_conn", "drop_calls", "call_attempts", "avail_sec")
_ALL_COLS = ("cell_id", "ts", "ingest_seq") + _VALUE_COLS + ("dup_n", "conflict")

# Stored values are replaced only when excluded.ingest_seq > readings.ingest_seq (CASE keeps the old value otherwise,
# so losing duplicates are still counted and compared for conflicts).
_SETS = ["ingest_seq = CASE WHEN excluded.ingest_seq > readings.ingest_seq THEN excluded.ingest_seq ELSE readings.ingest_seq END"]
_SETS += [f"{c} = CASE WHEN excluded.ingest_seq > readings.ingest_seq THEN excluded.{c} ELSE readings.{c} END"
          for c in _VALUE_COLS]
_DIFF = " OR ".join(f"readings.{c} IS NOT excluded.{c}" for c in _VALUE_COLS)
_SETS.append("dup_n = readings.dup_n + excluded.dup_n + 1")
_SETS.append(f"conflict = CASE WHEN readings.conflict = 1 OR excluded.conflict = 1 OR {_DIFF} THEN 1 ELSE 0 END")
# nosec B608: every interpolated part is a module-level constant (column names / CASE expressions); row values are
# always bound as ? parameters, so no external input reaches this SQL text.
UPSERT_SQL = (f"INSERT INTO readings({','.join(_ALL_COLS)}) VALUES({','.join('?' * len(_ALL_COLS))}) "  # nosec B608
              f"ON CONFLICT(cell_id, ts) DO UPDATE SET {', '.join(_SETS)}")


def _batches(reader, batch_size):
    batch = []
    for line_no, row in enumerate(reader, start=2):
        batch.append((line_no, row))
        if len(batch) >= batch_size:
            yield batch
            batch = []
    if batch:
        yield batch


def ingest(data_dir=None, db_path=None, workers=config.DEFAULT_WORKERS, batch_size=config.DEFAULT_BATCH_SIZE,
           source="kpi_5min.csv", append=False):
    """Stream a KPI CSV into SQLite. workers=0 runs inline (no pool) as a baseline. Returns run statistics.

    append=True adds `source` (e.g. kpi_late.csv) to the EXISTING database instead of rebuilding it: the same
    conditional UPSERT applies, so R1 (highest ingest_seq wins) decides which of two rows for a (cell, ts) survives,
    and late rows are kept by event time (R2). Raw/rejected totals accumulate across files."""
    data_dir = Path(data_dir or config.DATA_DIR)
    t0 = time.perf_counter()
    conn = connect(db_path, fresh=not append)
    known = load_reference(conn, data_dir)
    totals, reasons, kept = Counter(), Counter(), []
    if append:
        prior = conn.execute("SELECT v FROM meta WHERE k='ingest'").fetchone()
        if not prior:
            conn.close()
            raise SystemExit("append needs an existing database: run `python run.py all` first")
        prior = json.loads(prior[0])
        totals["raw"], totals["rejected"] = prior["raw_rows"], prior["rejected_rows"]
    first = [None]
    nb = [0]
    failures = []                                     # every worker/pool failure is recorded, never swallowed

    def handle(records, rejects, raw):
        if first[0] is None:
            first[0] = time.perf_counter() - t0
        conn.executemany(UPSERT_SQL, records)
        totals["raw"] += raw
        totals["rejected"] += len(rejects)
        for line_no, reason, sample in rejects:
            reasons[reason] += 1
            if len(kept) < 1000:
                kept.append((line_no, reason, sample))
        nb[0] += 1
        if nb[0] % config.COMMIT_EVERY_BATCHES == 0:
            conn.commit()

    with open(data_dir / source, newline="", encoding="utf-8") as f:
        reader = csv.reader(f)
        header = [h.strip() for h in next(reader)]
        missing = [c for c in EXPECTED_COLS if c not in header]
        if missing:
            raise SystemExit(f"{source} is missing columns: {missing}")
        idx = tuple(header.index(c) for c in EXPECTED_COLS)
        init_worker(known, idx)                       # inline path and in-process retries
        if workers <= 0:
            for b in _batches(reader, batch_size):
                handle(*process_batch(b))
        else:
            limit = max(1, config.MAX_IN_FLIGHT_MULTIPLIER * workers)
            with ProcessPoolExecutor(max_workers=workers, initializer=init_worker, initargs=(known, idx)) as ex:
                inflight = {}

                def drain(done):
                    for fut in done:
                        b = inflight.pop(fut)
                        try:
                            res = fut.result()
                        except Exception as exc:  # noqa: BLE001 - any worker/pool failure is recorded, reported, then retried
                            totals["batch_retries"] += 1
                            failures.append(f"{type(exc).__name__}: {exc}"[:200])
                            res = process_batch(b)
                        handle(*res)

                for b in _batches(reader, batch_size):
                    while len(inflight) >= limit:
                        drain(wait(list(inflight), return_when=FIRST_COMPLETED)[0])
                    try:
                        inflight[ex.submit(process_batch, b)] = b
                    except Exception as exc:  # noqa: BLE001 - broken pool: recorded, reported, processed in-process
                        totals["batch_retries"] += 1
                        failures.append(f"submit {type(exc).__name__}: {exc}"[:200])
                        handle(*process_batch(b))
                while inflight:
                    drain(wait(list(inflight), return_when=FIRST_COMPLETED)[0])

    conn.executemany("INSERT INTO rejects VALUES(?,?,?)", kept)
    conn.commit()
    elapsed = time.perf_counter() - t0
    clean = conn.execute("SELECT count(*) FROM readings").fetchone()[0]
    dups, conflicts = conn.execute("SELECT coalesce(sum(dup_n),0), coalesce(sum(conflict),0) FROM readings").fetchone()
    stats = {
        "source": source, "append": append, "workers": workers, "batch_size": batch_size,
        "raw_rows": totals["raw"], "rejected_rows": totals["rejected"],
        "reject_reasons": dict(reasons), "clean_rows": clean, "duplicate_rows": dups, "conflicting_duplicates": conflicts,
        "elapsed_seconds": round(elapsed, 3), "rows_per_second": round(totals["raw"] / elapsed, 1),
        "first_result_seconds": round(first[0], 3) if first[0] else None, "batch_retries": totals["batch_retries"],
        "worker_failures": len(failures), "worker_failure_samples": failures[:3],
        # False when any batch had to fall back to the main process: such a run is NOT a valid multiprocessing run
        "multiprocessing_valid": workers > 0 and not failures,
        # elapsed covers: DB create, reference load, pool start, CSV read, parse, UPSERT writes, final commit.
        # It excludes the post-run verification queries and the SHA-256 digest.
        "elapsed_scope": "ingest only (excludes verification queries and digest)",
        "accounting_ok": totals["raw"] == totals["rejected"] + clean + dups, "digest": readings_digest(conn),
    }
    conn.execute("INSERT INTO pipeline_runs(worker_count,raw_rows,clean_rows,duplicate_rows,rejected_rows,"
                 "elapsed_seconds,rows_per_second,detail) VALUES(?,?,?,?,?,?,?,?)",
                 (workers, stats["raw_rows"], clean, dups, stats["rejected_rows"], stats["elapsed_seconds"],
                  stats["rows_per_second"], json.dumps(stats)))
    shown = stats
    if append:
        # keep the full ingest's timing/throughput; the console must not show a 96-row append as "the" ingest run
        shown = dict(prior)
        shown.update({k: stats[k] for k in ("raw_rows", "rejected_rows", "clean_rows", "duplicate_rows",
                                            "conflicting_duplicates", "accounting_ok", "digest")})
        shown["late_files"] = prior.get("late_files", []) + [{
            "source": source, "rows": totals["raw"] - prior["raw_rows"], "elapsed_seconds": stats["elapsed_seconds"],
            "clean_rows_after": clean, "worker_failures": len(failures)}]
    conn.execute("INSERT OR REPLACE INTO meta VALUES('ingest', ?)", (json.dumps(shown),))
    conn.commit()
    conn.close()
    return stats
