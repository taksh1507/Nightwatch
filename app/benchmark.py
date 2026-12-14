"""Measured benchmark: same input, same DB config, fresh DB per run; also proves identical outputs."""
import json
import statistics
from pathlib import Path

from . import config
from .analytics import analyze
from .pipeline import ingest


def run_benchmark(data_dir, db_path, workers_list=(1, 4), runs=3):
    results = {}
    digests, analytic = {}, {}
    ingest(data_dir, Path(db_path).with_name("bench_warmup.db"), workers=1)      # warm the OS file cache
    for w in workers_list:
        rs = []
        for i in range(runs):
            st = ingest(data_dir, Path(db_path).with_name(f"bench_w{w}.db"), workers=w)
            if st["worker_failures"] or (w > 0 and not st["multiprocessing_valid"]):
                raise RuntimeError(f"benchmark invalid: workers={w} had {st['worker_failures']} worker failure(s) "
                                   f"and {st['batch_retries']} in-process retries: {st['worker_failure_samples']}")
            rs.append(st)
            print(f"workers={w} run={i + 1}: {st['elapsed_seconds']}s {st['rows_per_second']} rows/s", flush=True)
        el = [r["elapsed_seconds"] for r in rs]
        med = statistics.median(el)
        digests[w] = {r["digest"] for r in rs}
        a = analyze(Path(db_path).with_name(f"bench_w{w}.db"))["summary"]
        analytic[w] = {k: a[k] for k in ("clean_rows", "total_traffic_bytes", "counter_resets", "mean_prb_pct",
                                         "site_incidents_planned", "site_incidents_unplanned",
                                         "sleeping_high_cells", "sleeping_watchlist_cells")}
        results[str(w)] = {"runs": runs, "elapsed_seconds": el, "median_seconds": round(med, 3),
                           "median_rows_per_second": round(rs[0]["raw_rows"] / med, 1), "raw_rows": rs[0]["raw_rows"],
                           "clean_rows": rs[0]["clean_rows"], "duplicate_rows": rs[0]["duplicate_rows"],
                           "rejected_rows": rs[0]["rejected_rows"], "batch_size": rs[0]["batch_size"]}
    ws = list(workers_list)
    identical = (len({frozenset(d) for d in digests.values()}) == 1 and all(len(d) == 1 for d in digests.values())
                 and all(analytic[w] == analytic[ws[0]] for w in ws))
    import os
    out = {"cpu_count": os.cpu_count(), "results": results, "identical_outputs": identical,
           "speedup_vs_first": {str(w): round(results[str(ws[0])]["median_seconds"] / results[str(w)]["median_seconds"], 3)
                                for w in ws},
           "worker_failures_total": 0,                      # any failure aborts the benchmark, so valid output has none
           "note": "median of repeated runs; fresh DB each run after one warm-up run. Timed span = DB creation, "
                   "reference loading, pool start-up, CSV read, parse, SQLite UPSERT writes and final commit; it excludes "
                   "post-run verification queries and the SHA-256 digest. A run with any worker failure aborts the benchmark."}
    config.OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    config.BENCH_PATH.write_text(json.dumps(out, indent=2), encoding="utf-8")
    print(json.dumps(out, indent=2))
    for p in Path(db_path).parent.glob("bench_*.db*"):
        p.unlink()
    return out
