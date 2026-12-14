# Testing and QA Report

## Result
`py -3 -m pytest -q`: **56 passed, 0 failed, 0 skipped.** Coverage (`--cov=app`): **88 %** (673 statements, 84 missed).
Lowest coverage: `benchmark.py` 47 % (timing harness, exercised by the real benchmark runs and one abort test) and
`sleeping.py` 62 % (the calibration `profile` report is untested printing; the detector itself is covered).
Tests use small synthetic fixtures only, so they run without the confidential CSVs (also in CI).

## Tests by area
| File | Tests | What it proves |
|---|---|---|
| `test_pipeline.py` | 10 | highest `ingest_seq` wins; out-of-order and late rows kept; reversed batch application cannot let a lower sequence overwrite a higher one; duplicate and conflicting-duplicate counters; 1-worker and 4-worker runs give identical data and analytics; a pool run reports no failures; a failed run is marked invalid; the benchmark aborts on a degraded run; empty PRB kept as null; invalid rows rejected with a reason |
| `test_analytics.py` | 8 | R3 worked example, first reading and flat counter, missing interval, counter-reset counting; R7 vendor normalisation and mean PRB excluding empties;  decommission history kept and later readings excluded; answer mapping A1 to A7 (A3 unplanned incidents, A4 mean PRB, A5 comma-separated, A6/A7 null before the change) |
| `test_incidents.py` | 9 | R4 down only at availability 0, partial is not down; R5 minimum length, exact 300 s spacing, half-open bounds; transitive site merge; touching incidents stay separate; R6 IST conversion and single-window containment |
| `test_sleeping.py` | 9 | high-confidence detection; naturally quiet cell not flagged; outage is not sleeping; missing readings break a streak; counter reset is not frozen; short silence ignored; maintenance excluded; 100 % active but tiny volume not flagged; boundary consistency (duration, 24 h-earlier Day 1 window) |
| `test_change_request.py` | 9 | 3-interval rule; late-row gap fill; higher sequence replaces, lower cannot; append needs an existing DB; end-to-end A6/A7 with frozen A1 to A5; change not applied twice; an append keeps the main ingest timing and records the late file |
| `test_api.py` | 3 | real FastAPI endpoints on a small built database: health, summary, answers, incident filters (planned ticket match, invalid classification gives 422), heatmap, cell detail (404 for unknown), traffic totals globally and filtered by cell and site, sleeping cells, the React index and its built asset (200); a missing console build gives an actionable 503; a missing database gives 503 instead of a stack trace |

## Manual and runtime verification (final pass)
* `PRAGMA integrity_check` returns ok; 0 orphan readings; 0 null traffic values.
* All 11 API routes return 200 against the live database; unknown cell returns 404.
* API values agree with the answers (17 unplanned incidents, 63702.53 GB, the same four sleeping cells).
* From-scratch rebuild (original feed with 4 workers, then the change request) reproduces the live answers and data
  digest exactly, with 0 worker failures.
* Fresh-copy check: a copy of the repository without data files, then `npm ci`, `npm run build` and `pytest` passed.
* `run.py serve` without a built console stops with an actionable message.

## Browser verification of the console (React, built output)
* Heatmap canvas 1152 x 1440 (576 intervals x 2 px by 480 cells x 3 px).
* Hover shows cell, site, vendor, time and state; click opens the cell panel.
* Filters work: vendor CHARLIE shows 81 cells, site MH8496 shows 3 cells, clearing restores 480.
* Incidents view lists 26 site incidents (before the change) and 6 planned when filtered; each row shows its reason.
* Sleeping view shows the high-confidence tier and the watchlist with evidence; no console errors.
* Answers view shows A1 to A7 and the change-request table (checked after the change was applied).

## Known test gaps
No browser-automation test suite (the UI was checked manually); gitleaks has not been run locally; CI has not yet run
on GitHub. See [SECURITY_AND_CI.md](SECURITY_AND_CI.md).
