# Pipeline and Benchmark Report

Measured on one machine: 16 logical CPUs, Windows 11, Python 3.14.5, SQLite WAL. Every number below was measured, not
estimated.

## Pipeline behaviour
* CSV read row by row (`csv.reader`); batches of 2000 raw rows; at most `2 x workers` batches in flight (bounded
  memory).
* Workers (`ProcessPoolExecutor`) parse, validate and dedupe inside the batch. The main process is the only SQLite
  writer and applies a conditional UPSERT (highest `ingest_seq` wins).
* `--workers 0` runs inline with no pool (a baseline, never reported as a multiprocessing run).
* **Failure reporting:** any worker or pool failure is recorded (`worker_failures`, `worker_failure_samples`,
  `batch_retries`), the batch is retried in-process, and the run is flagged `multiprocessing_valid: false`.
  `run.py benchmark` aborts rather than report a degraded run.
* **Append mode:** `ingest(..., source="kpi_late.csv", append=True)` adds a file to an existing DB with the same
  UPSERT, which is how the change request avoids re-reading the full feed.
* **Timed span:** DB creation, reference loading, pool start-up, CSV read, parse, UPSERT writes and the final commit.
  It excludes post-run verification queries and the SHA-256 data digest.

## Determinism
Every configuration tested (inline, 1 worker, 4 workers; batch sizes 1000, 2000, 5000, 10000; sync OFF, NORMAL, FULL)
produced the same data digest (`b1cfa972...8dd06`), 272,503 clean rows, 5,470 duplicates and 2,163 conflicting
duplicates, with 0 worker failures and 0 batch retries. Unit tests also prove a lower `ingest_seq` cannot overwrite
a higher one even when batches are applied in reverse order.

## Official benchmark (`py -3 run.py benchmark --runs 5`, batch 2000, `synchronous=NORMAL`, one warm-up)
| Workers | Per-run seconds | Median | Rows/s (median) |
|---|---|---|---|
| 1 | 3.780, 6.563, 6.940, 6.775, 7.759 | 6.775 s | 41,029 |
| 4 | 7.265, 6.504, 4.814, 4.761, 5.013 | 5.013 s | 55,450 |

### Reading the result honestly
Run times on this machine are **bimodal**: the same code takes about 3.5 to 4 s in some runs and 6.5 to 8 s in others,
for inline, 1-worker and 4-worker runs alike. The cause was not identified (likely OS/CPU scheduling or antivirus
scanning). Earlier sets gave 3.564 s (1 worker) vs 4.157 s (4 workers), which is 0.86x, and 6.416 s vs 4.060 s, so the
ordering flips between sets. **No reliable speed-up from 4 workers was demonstrated.** In fast mode the best runs were
3.5 to 3.9 s for inline/1 worker and 3.9 to 4.4 s for 4 workers.

## Where the time goes
cProfile of one inline run (profiler overhead inflates Python-level costs):
| Stage | Cost |
|---|---|
| CSV read alone (`csv.reader`) | about 0.19 s for 277,974 rows |
| Worker computation (`process_batch`: parse, validate, dedupe) | about a third of ingest time |
| SQLite UPSERT writes and batching | most of the rest |
| Data digest (excluded from timing) | about 0.6 s |

Only the parse/validate third can run in parallel. Process start-up, pickling batches to workers and a single writer
cost about as much as they save at 278k rows, so a multiprocessing gain is not expected at this size. The design is
kept because it scales with data volume and keeps memory bounded; the benchmark says what was measured.

## Batch size and SQLite sync experiments
Interleaved round-robin, 5 rounds each, temporary databases (the analytical DB was not touched). Median seconds, best
run in brackets:

| Configuration | Median (best) |
|---|---|
| inline, batch 2000 | 4.49 (3.62) |
| 1 worker, batch 2000 | 4.16 (3.76) |
| 1 worker, batch 10000 | 4.36 (3.51) |
| 4 workers, batch 2000 | 7.74 (4.38) |
| 4 workers, batch 5000 | 4.23 (3.92) |
| 4 workers, batch 10000 | 5.00 (3.86) |
| 1 worker, batch 2000, sync OFF | 4.16 (3.76) |
| 1 worker, batch 2000, sync NORMAL | 4.24 (3.80) |
| 1 worker, batch 2000, sync FULL | 4.11 (3.86) |

No batch size or sync mode was measurably better given the noise. Decisions:
* **Batch size stays 2000.**
* **`synchronous=NORMAL` is the default** (was OFF). In WAL mode a crash cannot corrupt the database under NORMAL; at
  worst the latest commits are lost. Measured cost is about 2 %, within noise. `NIGHTWATCH_SQLITE_SYNC=OFF|NORMAL|FULL`
  overrides it. OFF skips fsync and could corrupt the file on a power loss; the DB is rebuildable from the CSVs.

## Reproduce
```powershell
py -3 run.py benchmark --runs 5            # writes output\benchmark.json
```
