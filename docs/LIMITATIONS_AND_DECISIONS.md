# Limitations and Decisions

## Decisions and why
| Decision | Reason |
|---|---|
| FastAPI + SQLite + vanilla pytest | small, dependency-light, runs from a README with no services |
| Process pool with one SQLite writer | CPU work (parse/validate) parallelised; no write contention; bounded memory |
| Dedupe as `max(ingest_seq)` in the UPSERT | commutative, so worker completion order cannot change results |
| Analytics after ingestion, from the clean table | event-time correctness; makes late rows and re-runs trivial |
| PRB scale derived from data | the assignment's dictionary is wrong for the vendor units; see BUSINESS_RULES.md |
| Rule-based, thresholded sleeping detector | explainable evidence per cell; calibrated by `run.py profile` |
| React console (frontend rewritten from vanilla JS) | the company's frontend standard; canvas heatmap keeps 276,480 cells fast |
| `static/` not committed | build output; reproducible with `npm ci && npm run build` |
| `synchronous=NORMAL` default | no corruption risk in WAL mode; measured cost about 2 % (within noise) |
| 4 workers kept despite no measured speed-up | scales with volume; benchmark reports what was measured |
| Change request applied incrementally | avoids re-reading the feed; verified equal to a full rebuild |

## Known limitations
* **Multiprocessing speed-up is not demonstrated** at 278k rows (see PIPELINE_AND_BENCHMARK.md); run times on the
  test machine were bimodal and the cause was not identified.
* **Not a continuously finalising stream processor:** ingestion streams, but analytics run after ingestion completes.
* **Sleeping-cell thresholds** are calibrated on this dataset's two days and are not a general model; suspects are
  not confirmed faults.
* **Maintenance approval:** `maintenance.csv` has no status column, so all 9 windows are treated as approved.
* **A reading gap** makes the next traffic difference span the gap (literal R3); it is not interpolated.
* **A3 and A7 are site-level counts** (R5 merges per site); cell-level counts (48 before, 47 after) are also stored.
* **Heatmap** shows availability states with maintenance, incident and sleeping overlays; traffic and PRB are shown
  per cell in the detail panel only. No geographic map (the data has no coordinates).
* **Not implemented, by design:** authentication, ORM, machine learning, external services.
* **CI not yet run on GitHub;** gitleaks has not been run locally.
* **Receipt:** produced on the assessment platform and pasted on README line 1 by the owner; this project does not
  generate it.
* **Durability:** with `NIGHTWATCH_SQLITE_SYNC=OFF` a power loss could corrupt the database file. It is rebuildable from
  the CSVs with `run.py all`.
* **Platform notes:** developed and measured on Windows (Python 3.14.5, Node 24.16.0); other platforms were not tested
  locally (CI runs on Ubuntu once pushed).
