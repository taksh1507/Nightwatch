RECEIPT: <paste the assessment receipt here, replacing this whole line>

# Nightwatch: Network Intelligence and Incident Monitoring

Solution to the DigiPlus IT "Night Shift Handover" assessment. A bounded-memory, multi-process pipeline rebuilds 48 hours
of 5-minute KPI readings for 480 cells across 160 sites (about 278k rows), calculates the assessment answers, detects
incidents and sleeping cells, and serves an operations console built with React.

**Stack:** Python 3.10+, FastAPI, SQLite (WAL), `ProcessPoolExecutor`, React 19, Vite 8, Apache ECharts.

Detailed reports are in [docs/](docs/README.md): system design, business rules, results, sleeping cells, benchmark,
change request, testing, security/CI, API reference, and limitations.

## Contents
1. [Quick start](#quick-start)
2. [Architecture](#architecture)
3. [The console](#the-console)
4. [Results and answers](#results-and-answers)
5. [Business rules](#business-rules)
6. [Sleeping cells](#sleeping-cells)
7. [Change request](#change-request)
8. [Benchmark](#benchmark)
9. [Tests and quality](#tests-and-quality)
10. [Limitations](#limitations)

## Quick start
Requirements: Python 3.10+ (tested on 3.14.5) and Node.js 20.19+ (tested on 24.16; needed only to build the console).
On Windows the commands use the `py -3` launcher; on Linux/macOS use `python3`.

```powershell
py -3 -m pip install -r requirements.txt
# put kpi_5min.csv, cells.csv, maintenance.csv in .\data\ (git-ignored), or pass --data-dir
py -3 run.py all --workers 4          # ingest + analyze -> output\nightwatch.db, output\answers.json
py -3 run.py change                   # change request: append data\kpi_late.csv, 3-interval incident rule
cd frontend ; npm ci ; npm run build ; cd ..      # builds the console into .\static (git-ignored)
py -3 run.py serve --port 8000        # console at http://127.0.0.1:8000
```

| Command | Purpose |
|---|---|
| `run.py ingest --workers N` | ingest only (`--workers 0` is an inline, no-pool baseline) |
| `run.py analyze` | analytics only, from the existing database |
| `run.py benchmark --runs 5` | measured 1 vs 4 workers -> `output\benchmark.json` |
| `run.py profile` | sleeping-cell calibration report |
| `npm run dev` (in `frontend/`) | console with hot reload; needs the API running on :8000 |

`run.py serve` stops with a clear message if the database or the built console is missing.

## Architecture
```
kpi_5min.csv -> csv iterator -> bounded batches (2000 rows, at most 2 x workers in flight)
  -> worker processes (parse, validate, in-batch dedupe) -> single SQLite writer
     (UPSERT on (cell_id, ts); highest ingest_seq wins)  -> readings table
  -> analytics in event time (traffic, PRB, incidents, sleeping cells)
  -> answers.json + SQLite results -> FastAPI (read-only) -> React console
```
* Deduplication is a commutative `max(ingest_seq)`, so worker completion order cannot change the result.
* Traffic and incidents are computed only from the deduplicated table in event-time order, never in arrival order.
* Memory is bounded: the CSV is read row by row and SQLite is disk backed.
* Worker failures are never hidden: a failed batch is retried once in the main process, counted, and the run is flagged
  `multiprocessing_valid: false`. The benchmark aborts in that case.
* Analytics run after ingestion completes (streaming ingest followed by a final calculation, not a continuously
  finalising stream processor).

Layout: `app/` (config, database, worker, pipeline, analytics, incidents, sleeping, change, benchmark, main),
`frontend/` (React source), `static/` (built console, generated), `tests/`, `docs/`, `run.py` (CLI), `output/` (generated).

## The console
A light "operations centre" interface with a left navigation rail and six views:

| View | What it shows |
|---|---|
| Overview | KPI strip, heatmap, traffic and PRB trends, incident charts, availability, PRB normalisation, Day 1 vs Day 2, sleeping evidence, pipeline and change-request summaries |
| Network Heatmap | 480 cells x 576 intervals on an HTML5 canvas: filters, time range, zoom, fullscreen, hover tooltip, clickable intervals, maintenance / incident / sleeping overlays |
| Incidents | frequency, split, duration and most-affected-site charts; sortable, filterable table; drawer with cell outage timelines and maintenance containment |
| Sleeping Cells | detection criteria, candidate table, drawer with a pass/fail evidence checklist and Day 1 vs Day 2 charts |
| Pipeline & Performance | data-flow with real statistics, benchmark runs and variability, data-quality bars, counter-reset scatter |
| Assessment Answers | A1 to A7 with explanation, status and copy button; change-request impact |

Every chart supports tooltips, fullscreen, and PNG/CSV export. Header filters (search, site, vendor, cluster, UTC/IST) are
shared across views, and clicking a chart or KPI drills into the matching view. Every value comes from the API; nothing
is hardcoded. Design tokens live in `frontend/src/styles.css` (`:root`) and `frontend/src/theme.js`.

## Results and answers
Calculated from the data (after the change request is applied):

| Metric | Value |
|---|---|
| Raw / clean rows | 278,069 / 272,575 |
| Duplicates (conflicting) | 5,494 (2,187); 0 rejected |
| Absent grid slots (of 276,480) | 3,905 (1,841 missing + 2,064 after decommissioning) |
| Counter resets / empty PRB readings | 84 / 1,310 |
| Total traffic (1 GB = 10^9 bytes) | 63,702.53 GB (Day 1 32,010.92, Day 2 31,691.60) |
| Mean PRB (normalised, empties excluded) | 42.06 % |
| Site incidents | 6 planned, 17 unplanned (47 cell incidents) |
| Sleeping cells | 4 high confidence, 30 on the watchlist |

| Answer | Question | Value |
|---|---|---|
| A1 | Clean readings (before the change) | 272503 |
| A2 | Total traffic, GB (before the change) | 63695.55 |
| A3 | Unplanned incidents (before the change) | 20 |
| A4 | Mean PRB %, 2 decimals | 42.06 |
| A5 | Sleeping cells | MH3238-2, MH5823-3, MH6256-1, MH8496-3 |
| A6 | Total traffic after the change, GB | 63702.53 |
| A7 | Unplanned incidents after the change | 17 |

A1 to A5 are frozen pre-change values (`meta.answers_before_change`). The receipt is generated on the assessment platform,
not by this project; paste it on line 1 and regenerate it if any answer changes.

**Data dictionary discrepancy.** The assignment says BRAVO reports a ratio and CHARLIE a percentage. The data shows the
opposite: CHARLIE's median is 0.4917 (max 0.995) while ALPHA and BRAVO have medians near 49. CHARLIE is therefore a ratio
and is multiplied by 100 (`PRB_SCALE` in `app/config.py`); afterwards all three vendors match.

## Business rules
* **R1** per `(cell_id, ts)` the row with the highest `ingest_seq` wins, with all fields from that one row.
* **R2** rows are keyed by event time; arrival position is never used for ordering. Late rows are kept.
* **R3** traffic per cell in time order: first reading 0, increase = difference, decrease = counter reset so traffic =
  current value. Integer bytes; GB only for display.
* **R4** a cell is down only when `avail_sec == 0`. Partial availability and missing rows are not down.
* **R5** consecutive down intervals exactly 300 s apart, half-open `[start, end)`; minimum length 2 originally, **3 after
  the change request**. Site incidents merge overlapping cell incidents transitively; incidents that only touch stay separate.
* **R6** maintenance IST to UTC (subtract 05:30). An incident is planned only if fully inside one maintenance window of its
  site; windows are never combined. All 9 listed windows are treated as approved (the file has no approval column).
* **R7** vendor PRB normalised to percent; empties stay null and are excluded from the mean.
* Decommissioned cells: readings before `decommissioned_at` are kept; later intervals are not counted as missing.

## Sleeping cells
A sleeping cell is up (`avail_sec > 0`) while its cumulative `dl_bytes_total` stays frozen on Day 2, although the same cell
carried real traffic at the same time of day on Day 1. Tiers are rule-based; no probability is computed.

| Check | High confidence (answer A5) | Watchlist (dashboard only) |
|---|---|---|
| Frozen duration | at least 60 min | at least 30 min |
| Day 1 active fraction | at least 0.80 | at least 0.50 |
| Day 1 volume per interval | at least 50 MB | at least 1 MB |
| Day 1 baseline coverage | at least 0.80 | at least 0.80 |
| Availability while frozen | full 300 s | greater than 0 |
| Day 2 RRC vs Day 1 | at most 50 % | not required |

Calibration (`run.py profile`) found four cells with Day 1 volume of 172 to 962 MB per interval, while all weaker
candidates stayed below about 3.5 MB. Thresholds are calibrated on this dataset (`app/config.py`). Suspects are not
confirmed hardware faults. See [docs/SLEEPING_CELLS.md](docs/SLEEPING_CELLS.md).

## Change request
Applied incrementally on top of the finished database with `run.py change` (the 278k-row feed is not read again):
1. **Late rows:** `kpi_late.csv` (96 rows, more than 2 h late) goes through the same conditional UPSERT, so R1 still
   decides. 72 rows filled gaps and 24 replaced or duplicated existing readings; clean readings 272,503 to 272,575.
2. **New R5 rule:** an incident now needs 3 consecutive down intervals instead of 2 (`CHANGE_MIN_INCIDENT_INTERVALS`).

| Result | Before | Late rows only (2-interval rule) | After both |
|---|---|---|---|
| Total traffic, GB | 63,695.55 | | **63,702.53 (A6)** |
| Unplanned site incidents | 20 | 21 | **17 (A7)** |
| Planned site incidents | 6 | | 6 |
| Cell incidents | 48 | 51 | 47 |

A from-scratch rebuild on one combined file produced the same data digest and the same A6 and A7. The pre-change
database is kept as `output\nightwatch_before_change.db`. Details: [docs/CHANGE_REQUEST.md](docs/CHANGE_REQUEST.md).

## Benchmark
Measured on this machine (16 logical CPUs, Windows, Python 3.14.5). The timed span covers database creation, pool start-up,
CSV read, parse, SQLite writes and the final commit; it excludes verification queries and the SHA-256 digest. Outputs were
identical for every worker count, with 0 worker failures.

| Workers | Per-run seconds | Median | Rows/s (median) |
|---|---|---|---|
| 1 | 3.780, 6.563, 6.940, 6.775, 7.759 | 6.775 s | 41,029 |
| 4 | 7.265, 6.504, 4.814, 4.761, 5.013 | 5.013 s | 55,450 |

**These timings do not establish a reliable speed-up.** Run times on this machine are bimodal (about 3.5 to 4 s in some
runs and 6.5 to 8 s in others, for every configuration), the single-worker minimum is lower than the 4-worker minimum, and
earlier sets gave the opposite ordering. The main process still reads the CSV and is the only SQLite writer, so only
parsing and validation can run in parallel. The default batch size stays at 2000 and `synchronous=NORMAL` (safer in WAL
mode; `NIGHTWATCH_SQLITE_SYNC=OFF` is available). Details: [docs/PIPELINE_AND_BENCHMARK.md](docs/PIPELINE_AND_BENCHMARK.md).

## Tests and quality
```powershell
py -3 -m pytest -q                                   # 56 tests, synthetic fixtures only
py -3 -m pip install -r requirements-dev.txt         # optional quality and security tools
py -3 -m pytest -q --cov=app                         # 88 % coverage
py -3 -m ruff check . ; py -3 -m bandit -q -r app run.py ; py -3 -m pip_audit -r requirements.txt
```
Tests cover duplicates and late rows, worker-count determinism, resets, gaps, vendor normalisation, decommissioning, down
streaks, site merging, IST conversion, maintenance containment, sleeping-cell false positives, worker-failure reporting, the
change request, and the REST endpoints (including concurrent requests). Test data and the API test do not need the real CSVs,
but the API test needs the built console. CI (`.github/workflows`) builds the console, runs the tests with coverage, and
runs ruff, bandit, pip-audit, npm audit and gitleaks.

## Limitations
* Sleeping-cell thresholds are calibrated on this dataset and are not a general model.
* Analytics run after ingestion completes; there is no continuously finalising stream output.
* Benchmark speed-up is not reliable at this data size (see above).
* The site-level incident count is the headline; cell-level planned/unplanned counts are also stored (18 planned of 47).
* The heatmap shows availability states with overlays; traffic, PRB and RRC are shown per cell in the investigation drawer.
  There is no geographic map because the data has no coordinates.
* The receipt is produced on the assessment platform and pasted on line 1 by hand.
* Not implemented by design: authentication, ORM, machine learning, external services.
* `static/` is not committed; run `npm ci && npm run build` before serving the console.
