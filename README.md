DGP1.eyJ2IjoxLCJyIjoiMjMxMDQwIiwibiI6IlRha3NoIEFzaGlzaCBHYW5kaGkiLCJzIjoxNzk3MjI3NjU2MjA0LCJhIjp7ImExIjoiMjcyLDUwMyIsImEyIjoiNjM2OTUuNTUiLCJhMyI6IjIwIiwiYTQiOiI0Mi4wNiIsImE1IjoiTUgzMjM4LTIsIE1INTgyMy0zLCBNSDYyNTYtMSwgTUg4NDk2LTMiLCJhNiI6IjYzNzAyLjUzIiwiYTciOiIxNyJ9LCJ0Ijp7ImExIjpbMjgzNDk0OCwyODQ5MjE0XSwiYTIiOlszNjk0ODU3LDM2OTQ4NTddLCJhMyI6WzU3NDYyMTEsNTc0NjIxMV0sImE0IjpbNTc1MzgwMyw1NzUzODAzXSwiYTUiOls1NzYwNDM2LDU3NjA0MzZdLCJhNiI6WzYwOTY0MzIsNjA5NjQzMl0sImE3IjpbNjExMDcyMCw2MTExMTY3XX0sImNyIjo1Nzk1MDk4LCJnIjo3NjkwMDY0fQ.1jwx7mg
<div align="center">

# NIGHTWATCH

### NOC Intelligence & Analytics Platform

**Network Monitoring · Incident Detection · Performance Analytics**

[![CI](https://github.com/taksh1507/thejob/actions/workflows/ci.yml/badge.svg)](https://github.com/taksh1507/thejob/actions/workflows/ci.yml)
[![Security and quality](https://github.com/taksh1507/thejob/actions/workflows/security.yml/badge.svg)](https://github.com/taksh1507/thejob/actions/workflows/security.yml)
![Python](https://img.shields.io/badge/Python-3.14-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.136-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![SQLite](https://img.shields.io/badge/SQLite-WAL-003B57?logo=sqlite&logoColor=white)
![ECharts](https://img.shields.io/badge/Apache%20ECharts-6-AA344D)
![Tests](https://img.shields.io/badge/tests-56%20passing%20(local%20run)-16876A)
![Coverage](https://img.shields.io/badge/coverage-88%25%20(local%20run)-16876A)

**Live demo:** [nightwatch-deploy.vercel.app](https://nightwatch-deploy.vercel.app) · [API docs](https://nightwatch-deploy.vercel.app/api/docs)

[Documentation](docs/README.md) · [API reference](docs/API_REFERENCE.md)

</div>

Nightwatch reconstructs unreliable telecommunications telemetry (duplicated, late, out-of-order and incomplete) and turns
it into network operations intelligence: verified traffic and PRB figures, incident timelines, planned versus unplanned
outages and sleeping-cell suspects, all explorable in an interactive console.

---

## Table of contents
1. [Project overview](#1-project-overview)
2. [Problem statement](#2-problem-statement)
3. [Key features](#3-key-features)
4. [Dashboard preview](#4-dashboard-preview)
5. [System architecture](#5-system-architecture)
6. [Engineering design decisions](#6-engineering-design-decisions)
7. [Technology stack](#7-technology-stack)
8. [Project structure](#8-project-structure)
9. [Dataset description](#9-dataset-description)
10. [Installation and quick start](#10-installation-and-quick-start)
11. [Business rules](#11-business-rules)
12. [Data dictionary discrepancy](#12-data-dictionary-discrepancy)
13. [Sleeping-cell detection](#13-sleeping-cell-detection)
14. [Assessment results](#14-assessment-results)
15. [Change request](#15-change-request)
16. [Performance benchmark](#16-performance-benchmark)
17. [API reference](#17-api-reference)
18. [Testing and quality assurance](#18-testing-and-quality-assurance)
19. [CI/CD and security](#19-cicd-and-security)
20. [Technical documentation](#20-technical-documentation)
21. [Known limitations and trade-offs](#21-known-limitations-and-trade-offs)
22. [Future improvements](#22-future-improvements)

---

## 1. Project overview
Built for the DigiPlus IT *Night Shift Handover* assessment. A mobile network of **480 cells on 160 sites** reports KPIs
every **5 minutes** for **48 hours** (7 to 8 December 2026), about **278,000 source readings**. The task is to rebuild a
trustworthy picture of that period from a feed that cannot be used as it arrives, then report traffic, PRB utilisation,
incidents and sleeping cells.

Nightwatch is a **historical NOC analytics and investigation system**. It replays a fixed period; it is not a continuously
running live monitoring platform. The headline data-engineering challenges are deterministic de-duplication, event-time
correctness with late data, reset-aware counters, unit normalisation and rule-based incident classification, all within
bounded memory.

## 2. Problem statement
| Raw-data problem | How Nightwatch handles it |
|---|---|
| Duplicate and **conflicting** readings (5,494 duplicates, 2,187 conflicting) | the row with the highest `ingest_seq` wins; all fields come from that one row (R1) |
| **Late** and out-of-order rows (up to 2 h late) | keyed by event time `(cell_id, ts)`; analytics never use arrival order (R2) |
| **Missing** intervals (1,841 excluding decommissioned cells) | reported separately; a missing row is never treated as down |
| Cumulative counter **resets** (84) | a decrease means a reset, so the interval traffic is the new counter value (R3) |
| **Vendor-specific PRB units** | CHARLIE is a 0 to 1 ratio and is scaled by 100; empty values are excluded, not zero (R7) |
| **Decommissioned** cells (6) | later intervals are not counted as missing |
| **Planned maintenance** vs real outages | IST windows converted to UTC; an incident is planned only if fully inside one window (R6) |
| **Sleeping cells** that report "up" but carry no traffic | Day 2 frozen counters compared with the same time on Day 1 |

## 3. Key features
**Data engineering**
* Bounded-memory CSV streaming with configurable multiprocessing (`--workers`, `--batch-size`)
* Deterministic de-duplication, independent of worker completion order
* Late-arrival handling and row validation with reject accounting (raw = rejected + clean + duplicates)
* SQLite (WAL) persistence through a single writer; worker failures counted and never hidden

**Network analytics**
* Reset-aware traffic, vendor-normalised PRB, cell-level incident detection and transitive site-level merging
* Planned / unplanned classification against maintenance windows
* Rule-based sleeping-cell detection with high-confidence and watchlist tiers

**NOC operations console**
* Interactive availability heatmap (480 x 576, HTML5 Canvas) with filters, zoom, overlays and clickable intervals
* Traffic and PRB trends, availability breakdown, traffic vs RRC, Day 1 vs Day 2 comparison, counter-reset scatter
* Incident investigation with outage timelines and maintenance containment; sleeping-cell evidence checklist
* Cross-filtering between views, cell / incident / sleeping investigation drawers and a full-width cell workspace
* Pipeline and benchmark views and change-request before/after comparison

**Engineering quality**
* 56 automated tests, pinned dependencies, `npm ci` builds, GitHub Actions CI and security workflows, a measured benchmark
  and written technical documentation

## 4. Dashboard preview
Captured from the running application at 1440 x 900.

| Network overview | Availability heatmap |
|---|---|
| ![Network overview](docs/assets/overview.png) | ![Availability heatmap](docs/assets/heatmap.png) |
| **Incident investigation** | **Sleeping-cell analysis** |
| ![Incidents](docs/assets/incidents.png) | ![Sleeping cells](docs/assets/sleeping-cells.png) |

![Pipeline and performance](docs/assets/pipeline.png)

## 5. System architecture
```mermaid
flowchart LR
  subgraph IN["Input (data/, git-ignored)"]
    K[kpi_5min.csv]
    C[cells.csv]
    M[maintenance.csv]
    L[kpi_late.csv]
  end
  subgraph ING["Ingestion"]
    R[Streaming CSV reader]
    B[Bounded batch coordinator]
    W["Parallel worker processes<br/>parse, validate, in-batch dedupe"]
    S[Single SQLite writer<br/>UPSERT, highest ingest_seq wins]
  end
  subgraph ST["Storage"]
    DB[("SQLite readings<br/>cells, maintenance, results")]
  end
  subgraph AN["Event-time analytics"]
    T[Reset-aware traffic]
    P[PRB normalisation]
    I[Cell and site incident detection]
    Z[Sleeping-cell detection]
    CR[Change-request processor]
  end
  subgraph PR["Presentation"]
    API[FastAPI read-only API]
    UI[React console<br/>ECharts and Canvas heatmap]
  end
  K --> R --> B --> W --> S --> DB
  C --> DB
  M --> DB
  L --> CR
  CR -->|incremental UPSERT, 3-interval rule| DB
  DB --> T & P & I & Z
  T & P & I & Z --> DB
  DB --> API --> UI
```
The feed is read row by row and cut into bounded batches. Workers parse, validate and de-duplicate within a batch, and one
process writes to SQLite with a conditional UPSERT, so the final table does not depend on completion order. Analytics run
after ingestion in event time from that clean table and store their results. The late file is appended incrementally
through the same UPSERT. FastAPI serves the stored results read-only to the React console.

## 6. Engineering design decisions
| Decision | Reason | Trade-off |
|---|---|---|
| Streaming CSV ingestion | memory stays bounded | extra batch coordination |
| Multiprocessing | parallel parse and validation | process communication overhead |
| Single SQLite writer | no write contention | sequential persistence bottleneck |
| SQLite (WAL) | lightweight, disk-backed, no server | limited concurrent writes |
| Post-ingestion analytics | deterministic event-time results | not continuously finalised |
| Rule-based anomaly detection | explainable Day 1 vs Day 2 comparison | thresholds fit this dataset |
| HTML5 Canvas heatmap | 276,480 cell-intervals render fast | custom hover and click handling |
| React and ECharts | interactive drill-down | requires a frontend build |

Fuller decision log: [docs/LIMITATIONS_AND_DECISIONS.md](docs/LIMITATIONS_AND_DECISIONS.md).

## 7. Technology stack
| Area | Technology (tested version) |
|---|---|
| Language | Python 3.14.5 (3.10+ supported), JavaScript (ES modules) |
| Backend | FastAPI 0.136.1, Starlette 1.3.1, Pydantic 2.13.4, Uvicorn 0.47.0 |
| Frontend | React 19, Vite 8, Inter variable font |
| Database | SQLite (WAL mode, `synchronous=NORMAL`) |
| Multiprocessing | `concurrent.futures.ProcessPoolExecutor` |
| Charts / heatmap | Apache ECharts 6 / HTML5 Canvas |
| Testing | pytest 9.1.1, pytest-cov 7.1.0, httpx 0.28.1 |
| CI and security | GitHub Actions; ruff 0.17.7, Bandit 1.9.4, pip-audit 2.10.1, npm audit, Gitleaks |
| Runtime used | Node.js 24.16.0, npm 11.13 (Node 20.19+ required by Vite 8) |
| Version control | Git, GitHub |

## 8. Project structure
```text
nightwatch/
├── .github/workflows/     ci.yml, security.yml
├── app/
│   ├── config.py          paths, thresholds, PRB scale, SQLite sync mode
│   ├── database.py        schema and connections
│   ├── pipeline.py        streaming ingest, batching, single writer
│   ├── worker.py          per-batch parse, validate, dedupe
│   ├── analytics.py       traffic, PRB, summary and answers
│   ├── incidents.py       cell and site incidents, planned/unplanned
│   ├── sleeping.py        sleeping-cell detector
│   ├── change.py          late rows and the 3-interval rule
│   ├── benchmark.py       1 vs N worker benchmark
│   └── main.py            FastAPI application
├── frontend/              React + Vite source
│   └── src/ components/ (layout, charts, common, heatmap, investigation), views/, hooks/, api.js, state.jsx, theme.js
├── tests/                 56 tests, synthetic fixtures only
├── docs/                  technical documentation, assets/ (screenshots)
├── run.py                 command-line interface
├── requirements.txt, requirements-dev.txt, ruff.toml
├── data/                  input CSVs            (git-ignored)
├── output/                database, answers.json, benchmark.json   (generated, git-ignored)
└── static/                built console         (generated, git-ignored)
```

## 9. Dataset description
Place the files in `data/` (or pass `--data-dir`). They are not committed: they are the assessment's private input and the
database is rebuildable from them.

| File | Purpose | Key fields |
|---|---|---|
| `kpi_5min.csv` | main feed, 5-minute readings in arrival order | `ingest_seq`, `ts` (UTC), `cell_id`, `dl_bytes_total` (cumulative bytes), `prb_util`, `rrc_conn`, `drop_calls`, `call_attempts`, `avail_sec` (0 to 300) |
| `cells.csv` | cell inventory | `cell_id`, `site_id`, `cluster`, `vendor`, `band_mhz`, `status`, `decommissioned_at` |
| `maintenance.csv` | planned windows per site | `ticket`, `site_id`, `activity`, `start_ist`, `end_ist` (India Standard Time, UTC+05:30) |
| `kpi_late.csv` | 96 rows arriving more than 2 h late (change request) | same columns as `kpi_5min.csv`, `ingest_seq` above the main feed |

`ingest_seq` orders arrivals and decides conflicts. `prb_util` is vendor-dependent (see
[section 12](#12-data-dictionary-discrepancy)).

## 10. Installation and quick start
Prerequisites: Git, Python 3.10+ (tested on 3.14.5) and Node.js 20.19+ (tested on 24.16). Node is only needed to build the
console.

**Windows PowerShell** (`py -3` launcher; use `python3` and `.venv/bin/activate` on Linux/macOS):
```powershell
git clone https://github.com/taksh1507/thejob.git nightwatch
cd nightwatch
py -3 -m venv .venv ; .\.venv\Scripts\Activate.ps1
py -3 -m pip install -r requirements.txt
```
**Linux / macOS**
```bash
git clone https://github.com/taksh1507/thejob.git nightwatch && cd nightwatch
python3 -m venv .venv && source .venv/bin/activate
python3 -m pip install -r requirements.txt
```
Copy `kpi_5min.csv`, `cells.csv`, `maintenance.csv` and `kpi_late.csv` into `data/`, then run:
```powershell
py -3 run.py all --workers 4                 # ingest + analytics -> output/nightwatch.db, output/answers.json
py -3 run.py change                          # change request: append kpi_late.csv, 3-interval incident rule
py -3 run.py benchmark --runs 5              # optional: 1 vs 4 workers -> output/benchmark.json
cd frontend ; npm ci ; npm run build ; cd .. # builds the console into static/
py -3 run.py serve --port 8000               # open http://127.0.0.1:8000
```
(On Linux/macOS replace `py -3` with `python3` and `;` with `&&`.) API docs (Swagger) are at
`http://127.0.0.1:8000/api/docs`.

| Command | Purpose |
|---|---|
| `run.py ingest --workers N --batch-size N` | ingest only (`--workers 0` = inline, no pool) |
| `run.py analyze` | analytics only, from the existing database |
| `run.py all` / `change` / `benchmark` / `profile` / `serve` | as above; `profile` prints the sleeping-cell calibration report |
| `npm run dev` (in `frontend/`) | hot-reload console, expects the API on port 8000 |

All commands accept `--db` and `--data-dir`. `serve` stops with a clear message if the database or console build is missing.

## 11. Business rules
| Rule | Implementation |
|---|---|
| R1 | per `(cell_id, ts)` the row with the highest `ingest_seq` wins; all fields from that row |
| R2 | event-time ordering; arrival position is never used; late rows are kept |
| R3 | per cell in time order: first reading 0, increase = difference, decrease = reset so traffic = current value; integer bytes, 1 GB = 10^9 |
| R4 | a cell is down only when `avail_sec == 0`; 1 to 299 is partial; a missing row is not down |
| R5 | consecutive down intervals exactly 300 s apart, half-open `[start, end)`; site incidents merge transitively; touching incidents stay separate |
| R6 | IST to UTC (minus 05:30); planned only if fully inside **one** window of the site; windows are never combined |
| R7 | vendor PRB scaled to percent; empty values excluded from the mean |

**Incident length:** original rule is **2** consecutive down intervals (`MIN_INCIDENT_INTERVALS`); after the change request
it is **3** (`CHANGE_MIN_INCIDENT_INTERVALS`). Both stay reproducible.
**Decommissioned cells:** readings before `decommissioned_at` are kept and later intervals are not counted as missing; no
readings exist after decommissioning in this data. `maintenance.csv` has no approval column, so all 9 windows are treated as
approved. Details: [docs/BUSINESS_RULES.md](docs/BUSINESS_RULES.md).

## 12. Data dictionary discrepancy
The assignment's dictionary says BRAVO reports a ratio and CHARLIE a percentage. Profiling the actual values shows the
opposite for CHARLIE:

| Vendor | Readings | Raw median | Raw p99 | Raw max | Scale | Normalised median |
|---|---|---|---|---|---|---|
| ALPHA | 119,630 | 49.22 | 86.67 | 99.5 | x1 | 49.22 |
| BRAVO | 105,504 | 49.11 | 86.38 | 99.5 | x1 | 49.11 |
| CHARLIE | 46,131 | 0.4917 | 0.8672 | 0.995 | x100 | 49.17 |

After scaling, the three vendors agree. Scale factors are in `PRB_SCALE` (`app/config.py`). Empty `prb_util` values
(1,310 readings) are excluded rather than counted as 0, because treating "no measurement" as 0 % utilisation would pull the
mean down.

## 13. Sleeping-cell detection
A sleeping cell is up (`avail_sec > 0`) but its cumulative `dl_bytes_total` stays **frozen on Day 2**, although the same cell
carried real traffic at the same time of day on **Day 1** (the baseline). A frozen interval needs two real readings exactly
300 s apart with equal counters; resets, gaps and maintenance windows never count as frozen.

| Check | High confidence (answer A5) | Watchlist |
|---|---|---|
| Frozen duration | at least 60 min | at least 30 min |
| Day 1 active fraction | at least 0.80 | at least 0.50 |
| Day 1 volume per interval | at least 50 MB | at least 1 MB |
| Day 1 baseline coverage | at least 0.80 | at least 0.80 |
| Availability while frozen | full 300 s | above 0 |
| Day 2 RRC vs Day 1 | at most 50 % | not required |

Result: 4 high-confidence cells (MH3238-2, MH5823-3, MH6256-1, MH8496-3) and 30 watchlist cells. The four stand clearly
apart (172 to 962 MB per interval on Day 1 versus about 3.5 MB at most for the other candidates).

A rule-based detector was chosen over machine learning because there are no labels, only two days of data, and every flag
must be explainable with visible evidence. Thresholds are calibrated on this dataset (`run.py profile`). Suspects are
**not** confirmed hardware failures. See [docs/SLEEPING_CELLS.md](docs/SLEEPING_CELLS.md).

## 14. Assessment results
| ID | Question | Answer | Unit | Dataset |
|---|---|---|---|---|
| A1 | Clean readings | **272503** | readings | original |
| A2 | Total traffic | **63695.55** | GB | original |
| A3 | Unplanned incidents (R4, R5, R6) | **20** | incidents | original |
| A4 | Mean PRB (R7), two decimals | **42.06** | % | original |
| A5 | Sleeping cells, comma-separated ids | **MH3238-2, MH5823-3, MH6256-1, MH8496-3** | cell ids | original |
| A6 | Total traffic after the change | **63702.53** | GB | after change request |
| A7 | Unplanned incidents after the change | **17** | incidents | after change request |

Values are read from `output/answers.json` (frozen pre-change values in `meta.answers_before_change`) and are calculated,
not hardcoded. The receipt on line 1 of this file was issued by the assessment platform. Full detail:
[docs/RESULTS_AND_ANSWERS.md](docs/RESULTS_AND_ANSWERS.md).

## 15. Change request
The change had two parts, applied **incrementally** on top of the finished database with `run.py change`:
1. **Late rows:** `kpi_late.csv` (96 rows, more than 2 h late) goes through the same conditional UPSERT, so R1 still decides.
   72 rows filled gaps and 24 replaced or duplicated existing readings.
2. **New incident threshold:** an incident needs **3** consecutive down intervals instead of 2.

The pre-change answers and summary are frozen before the update, and the original-rule results remain reproducible. The
change-request tests cover the rule threshold, gap fill, higher- and lower-`ingest_seq` handling, append without a database,
the end-to-end A6/A7 values and refusing to apply the change twice.

| Measure | Before | After |
|---|---|---|
| Raw readings | 277,973 | 278,069 |
| Clean readings | 272,503 | 272,575 |
| Duplicate readings | 5,470 | 5,494 |
| Total traffic (GB) | 63,695.55 | 63,702.53 |
| Cell incidents | 48 | 47 |
| Planned site incidents | 6 | 6 |
| Unplanned site incidents | 20 | 17 (21 with late rows but the old 2-interval rule) |

The existing design absorbs this without re-reading the 278k-row feed: ingestion is an idempotent UPSERT keyed by event
time, and analytics are a function of the clean table. A rebuild from one combined file gave the same data digest and the
same A6 and A7. See [docs/CHANGE_REQUEST.md](docs/CHANGE_REQUEST.md).

## 16. Performance benchmark
Machine: 16 logical CPUs, Windows 11, Python 3.14.5. Batch size 2000, SQLite `synchronous=NORMAL`, 5 timed runs per worker
count after one warm-up, fresh database each run.

**Timed span:** database creation, reference loading, pool start-up, CSV read, parse, SQLite writes and the final commit.
Verification queries and the SHA-256 digest are excluded.

| Workers | Individual runs (s) | Median (s) | Rows/s (median) | Ratio vs 1 worker |
|---|---|---|---|---|
| 1 | 3.780, 6.563, 6.940, 6.775, 7.759 | 6.775 | 41,029 | 1.00 |
| 4 | 7.265, 6.504, 4.814, 4.761, 5.013 | 5.013 | 55,450 | 1.35 |

Worker failures: 0. Output identical across worker counts: yes.

**These numbers do not demonstrate a reliable speed-up.** Run times on this machine are bimodal (about 3.5 to 4 s in some
runs, 6.5 to 8 s in others, for every configuration; cause not identified), the single-worker minimum (3.78 s) is lower than
the 4-worker minimum (4.76 s), and earlier benchmark sets gave the opposite ordering. The main process still reads the CSV,
pickles batches and is the only SQLite writer, so only parsing and validation can run in parallel, and process start-up and
pickling cost about as much as they save at this data size. Details: [docs/PIPELINE_AND_BENCHMARK.md](docs/PIPELINE_AND_BENCHMARK.md).

## 17. API reference
Read-only JSON API; interactive docs at `/api/docs`. Full reference: [docs/API_REFERENCE.md](docs/API_REFERENCE.md).

| Method | Path | Purpose | Main parameters |
|---|---|---|---|
| GET | `/api/health` | status and clean row count | |
| GET | `/api/summary` | totals, PRB per vendor, incident and sleeping counts, ingest stats | |
| GET | `/api/answers` | A1 to A7 and the change-request block | |
| GET | `/api/incidents` | site incidents | `site`, `classification`, `start`, `end`, `limit` |
| GET | `/api/incidents/{id}` | one incident with cell incidents and maintenance windows | |
| GET | `/api/cell-incidents` | cell-level incidents | `site`, `limit` |
| GET | `/api/sleeping-cells` | detected periods, evidence and detector criteria | `confidence` |
| GET | `/api/heatmap` | cells, base64 state matrix, maintenance, incidents, sleeping | |
| GET | `/api/cells/{cell_id}` | readings, resets, incidents, sleeping periods | |
| GET | `/api/traffic` | traffic totals and hourly series | `site` or `cell_id` |
| GET | `/api/timeseries` | bucketed traffic, RRC, PRB (overall and per vendor), down / reset counts | `bucket`, `site`, `cell_id`, `vendor`, `cluster` |
| GET | `/api/counter-resets` | resets with previous and current counter | `site`, `cell_id`, `limit` |
| GET | `/api/benchmark` | stored benchmark result | |

## 18. Testing and quality assurance
Local run: **56 passed, 0 failed, 0 skipped**; coverage **88 %** (`app/`). Tests use synthetic fixtures only, so the real CSVs
are not needed.

| Area | What is covered |
|---|---|
| Unit | duplicates, late rows, resets, gaps, empty PRB, vendor scaling, decommissioning, down streaks, merging, IST, containment |
| Determinism | identical results for different worker counts |
| Integration / API | endpoints, concurrent requests, console serving |
| Change request | threshold, late fill, sequence precedence, end-to-end A6/A7, single application |
| Sleeping cells | detected suspects, naturally quiet cells and false positives |
| Frontend | `npm run build` succeeds (no JavaScript test suite) |

```powershell
py -3 -m pip install -r requirements-dev.txt
py -3 -m pytest -q                                   # all tests (the API test needs the built console)
py -3 -m pytest -q --cov=app --cov-report=term-missing
```

## 19. CI/CD and security
Two workflows run on every push and pull request; the security workflow also runs weekly (Monday 06:00 UTC). These are
**continuous integration** checks only: there is no automated deployment pipeline.

| Workflow | Steps |
|---|---|
| `ci.yml` | Python 3.14 and Node 24 setup with dependency caching, `pip install -r requirements-dev.txt`, `npm ci`, `npm run build`, `pytest --cov=app` |
| `security.yml` | `ruff check`, `bandit -r app run.py`, `pip-audit`, `npm audit --audit-level=moderate`, Gitleaks over full history |

The workflow badges at the top show the live status. Locally, ruff, Bandit, pip-audit and npm audit report no findings;
Gitleaks has not been run locally. Details: [docs/SECURITY_AND_CI.md](docs/SECURITY_AND_CI.md).

## 20. Technical documentation
| Document | Contents |
|---|---|
| [docs/SYSTEM_DESIGN.md](docs/SYSTEM_DESIGN.md) | goals, architecture, components, data model |
| [docs/BUSINESS_RULES.md](docs/BUSINESS_RULES.md) | R1 to R7, decommissioning, PRB discrepancy |
| [docs/API_REFERENCE.md](docs/API_REFERENCE.md) | endpoints and parameters |
| [docs/PIPELINE_AND_BENCHMARK.md](docs/PIPELINE_AND_BENCHMARK.md) | timing boundaries, benchmark, bottlenecks |
| [docs/SLEEPING_CELLS.md](docs/SLEEPING_CELLS.md) | method, thresholds, calibration, evidence |
| [docs/CHANGE_REQUEST.md](docs/CHANGE_REQUEST.md) | late rows and the 3-interval rule |
| [docs/RESULTS_AND_ANSWERS.md](docs/RESULTS_AND_ANSWERS.md) | answers, data profile, before/after |
| [docs/TESTING_AND_QA.md](docs/TESTING_AND_QA.md) | tests, coverage, verification |
| [docs/SECURITY_AND_CI.md](docs/SECURITY_AND_CI.md) | workflows, scans, dependency pinning |
| [docs/LIMITATIONS_AND_DECISIONS.md](docs/LIMITATIONS_AND_DECISIONS.md) | decision log and limitations |

## 21. Known limitations and trade-offs
* Historical replay of a fixed period, not continuous live monitoring; analytics run after ingestion completes.
* Sleeping-cell thresholds are calibrated on this dataset and are not a general model.
* Single-node design with a sequential SQLite write path; multiprocessing speed-up is not reliable at this data size.
* The console needs Node.js and `npm run build` before it can be served (`static/` is not committed).
* The heatmap shows availability states; traffic, PRB and RRC appear per cell in the investigation drawer. There is no
  geographic map because the data has no coordinates.
* No authentication, ORM, machine learning or external services, by design.
* The [live demo](https://nightwatch-deploy.vercel.app) is a read-only deployment on Vercel (FastAPI serverless function plus the
  built console and a copy of the database). It is a snapshot taken at deploy time and does not run ingestion.

## 22. Future improvements
Proposed only; none of these exist today:
* continuous event-time processing with watermarks
* distributed ingestion and a columnar analytical store for larger fleets
* longer historical baselines for anomaly detection
* automated alerting
