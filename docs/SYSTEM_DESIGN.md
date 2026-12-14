# Nightwatch: System Design

Night Shift Handover assessment (DigiPlus IT). This is the primary design document. Other reports are indexed in
[README.md](README.md).

## 1. Goal and scope
Rebuild 48 hours (2026-12-07 00:00Z to 2026-12-08 23:55Z) of 5-minute KPI readings for **480 cells on 160 sites**
(about 278k raw rows), calculate seven assessment answers, detect incidents and "sleeping" cells, measure the
multi-process pipeline, and serve a Network Operations Centre (NOC) console.

In scope: ingestion, validation, deduplication, analytics, REST API, React console, tests, CI, benchmark.
Out of scope (by design): authentication, ORM, machine learning, external services, geographic map (the data has no
coordinates), a continuously finalising stream processor.

## 2. Input data
| File | Content |
|---|---|
| `kpi_5min.csv` | `ingest_seq, ts, cell_id, dl_bytes_total, prb_util, rrc_conn, drop_calls, call_attempts, avail_sec` |
| `cells.csv` | `cell_id, site_id, cluster, vendor, band_mhz, status, decommissioned_at` |
| `maintenance.csv` | `ticket, site_id, activity, start_ist, end_ist` (times in IST, UTC+05:30) |
| `kpi_late.csv` | change request: 96 late rows from an offline collector (same columns as the KPI file) |

The CSVs are confidential assessment data: they are git-ignored (`data/*.csv`) and never modified.

Data hazards the design handles: duplicates (some conflicting), rows arriving out of order and up to 2 h late,
missing intervals, cumulative counters that reset, vendor-specific PRB units, decommissioned cells, maintenance
windows given in a different time zone.

## 3. Architecture
```
kpi_5min.csv -> csv.reader (row at a time)
   -> bounded batches (2000 rows; at most 2 x workers batches in flight)
   -> ProcessPoolExecutor workers: parse, validate, reject-with-reason, in-batch dedupe
   -> single SQLite writer: conditional UPSERT on (cell_id, ts), highest ingest_seq wins
   -> readings table (clean rows, original values kept)
   -> analytics in event time (ORDER BY cell_id, ts):
        traffic deltas, PRB normalisation, cell/site incidents, planned/unplanned, sleeping cells, heatmap states
   -> SQLite result tables + output/answers.json
   -> FastAPI (read-only connections) -> React console (canvas heatmap)
```

### Components
| Module | Responsibility |
|---|---|
| `app/config.py` | paths, thresholds, PRB scales, batch settings, SQLite `synchronous` mode |
| `app/database.py` | schema, `connect()` (WAL), timestamp parsing, IST to UTC, reference loading, data digest |
| `app/worker.py` | `process_batch`: validate a batch, reject bad rows with a reason, dedupe inside the batch |
| `app/pipeline.py` | `ingest()`: batching, process pool, UPSERT writer, failure reporting, append mode |
| `app/analytics.py` | `traffic_deltas`, `normalise_prb`, `analyze()`, `build_answers()` |
| `app/incidents.py` | pure functions for R4/R5/R6 (`find_cell_incidents`, `merge_site_incidents`, `classify`) |
| `app/sleeping.py` | explainable rule-based sleeping-cell detector and calibration profile |
| `app/change.py` | change request: append late rows, apply the 3-interval rule, compute A6/A7 |
| `app/benchmark.py` | repeatable 1-vs-N worker benchmark with identical-output checks |
| `app/main.py` | FastAPI app, per-request read-only DB connection, static console |
| `frontend/` | React 19 + Vite 8 console (built into `static/`) |
| `run.py` | CLI: `ingest`, `analyze`, `all`, `benchmark`, `change`, `serve`, `profile` |

### Key design decisions
1. **Dedupe is a commutative `max(ingest_seq)`.** The UPSERT keeps the row with the higher sequence, so the order in
   which workers finish cannot change the result. Losing duplicates are still counted (`dup_n`), and a `conflict`
   flag is set when their values differ.
2. **Event time, not arrival time.** Traffic and incidents are computed from the deduplicated table sorted by
   `(cell_id, ts)`. Late rows are kept and slot into their event time.
3. **Bounded memory.** The CSV is read row by row, at most `2 x workers` batches are in flight, and SQLite is disk
   backed. Python never holds a table of all readings; PRB statistics use value-count tables, not one float per row.
4. **Single writer.** Workers do CPU work only; the main process is the only SQLite writer, which avoids write
   contention (WAL mode allows the API to read concurrently).
5. **Failures are visible.** A worker or pool failure is counted (`worker_failures`, `batch_retries`), the batch is
   retried in-process, and the run is marked `multiprocessing_valid: false`. The benchmark aborts on such a run.
6. **Integer bytes everywhere.** Traffic is integer bytes; GB (1 GB = 1e9 B) is only a display conversion.
7. **Nothing is hardcoded.** Every answer is computed from the CSVs. The sleeping-cell ids in the docs are
   verification expectations only.
8. **Analytics are re-runnable.** `run.py analyze` recomputes everything from the clean readings, which is what makes
   the incremental change request possible without re-reading the 278k-row feed.

## 4. Data model (SQLite, WAL)
| Table | Purpose |
|---|---|
| `cells`, `maintenance` | reference data (maintenance has IST text plus UTC epoch columns) |
| `readings` | clean readings keyed `(cell_id, ts)`: raw values, `ingest_seq`, `dup_n`, `conflict`, plus derived `traffic_bytes`, `prb_pct`, `is_reset` |
| `rejects` | rows rejected at validation (line number, reason, sample) |
| `pipeline_runs` | one row per ingest with throughput and detail JSON |
| `cell_incidents`, `incidents` | cell-level and merged site-level incidents with classification and reason |
| `sleeping_cells` | detected periods with confidence tier and evidence JSON |
| `meta` | key/value JSON: `ingest`, `summary`, `answers`, `answers_before_change`, `change_request`, `heatmap_order` |
| `blobs` | the heatmap state matrix (480 x 576 bytes) |

Heatmap states: 0 missing, 1 available, 2 partially available, 3 down, 4 decommissioned.

## 5. API and console
REST endpoints are listed in [API_REFERENCE.md](API_REFERENCE.md). The console (React single-page app, hash routes)
has five views: Overview, Network Heatmap, Incidents, Sleeping Cells and Pipeline & Performance (answers are served by `/api/answers` and documented in RESULTS_AND_ANSWERS.md).

* **Heatmap:** an HTML5 canvas of 480 cells x 576 intervals (2 x 3 pixels each, 1152 x 1440), not DOM elements.
  Hover shows cell, time and state; click opens a cell detail panel; filters narrow by vendor or site;
  incident, maintenance and sleeping overlays are available.
* **Incidents:** site incidents with planned/unplanned filter and the reason for each classification.
* **Sleeping cells:** high-confidence suspects and a watchlist, each with the supporting evidence.
* **Answers:** the seven answers, the change-request effect and supporting counts.

## 6. Quality and delivery
Tests (56), lint, security scans and CI are described in [TESTING_AND_QA.md](TESTING_AND_QA.md) and
[SECURITY_AND_CI.md](SECURITY_AND_CI.md). Measured performance is in
[PIPELINE_AND_BENCHMARK.md](PIPELINE_AND_BENCHMARK.md).

## 7. Known trade-offs
See [LIMITATIONS_AND_DECISIONS.md](LIMITATIONS_AND_DECISIONS.md).
