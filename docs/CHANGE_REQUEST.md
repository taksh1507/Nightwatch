# Change Request Report

Two changes, applied **incrementally** on top of the finished database without re-reading the 278k-row feed.

1. **Late rows.** A collector was offline and later sent what it held: `kpi_late.csv`, 96 rows, more than 2 hours
   late. Some fill gaps, some replace readings already held (R1 still applies).
2. **New rule.** An incident now needs **3** consecutive down intervals (was 2).

## Implementation
| Part | Where |
|---|---|
| Append a KPI file to an existing DB with the same UPSERT | `app/pipeline.py` (`ingest(source=..., append=True)`) |
| Configurable R5 threshold | `app/analytics.py` (`analyze(min_incident_intervals=...)`), `app/config.py` |
| Orchestration and A6/A7 | `app/change.py` (`apply_change`), CLI `py -3 run.py change` |

Steps performed by `apply_change`:
1. Freeze the pre-change answers (`meta.answers_before_change`) and summary, so A1 to A5 stay as originally entered.
2. Append `kpi_late.csv`. Late `ingest_seq` values (1062072 and up) are higher than the originals (maximum 1058874), so
   R1 lets them replace readings they overlap; event time (R2) places them correctly.
3. Re-analyse with the old threshold (to isolate the effect of the late rows), then with the new threshold (final).
4. Compute A6 (total traffic, GB) and A7 (unplanned incidents) and write `output/answers.json`.

Only R5's minimum length changed. R4 (down = availability 0), the 300 s spacing, site merging and the R6 planned test
are untouched, and the original rule stays the default for `run.py all`, so original results remain reproducible.
Running the change twice is refused.

## Effect
| | Before | Late rows only (2-interval rule) | After both |
|---|---|---|---|
| Late rows in file | | 96 (72 new gap fills, 24 replacing or duplicating existing readings) | |
| Clean readings | 272,503 | 272,575 | 272,575 |
| Total traffic, GB | 63,695.55 | | **63,702.53 (A6)** |
| Unplanned site incidents | 20 | 21 | **17 (A7)** |
| Planned site incidents | 6 | | 6 |
| Cell incidents | 48 | 51 | 47 |
| High-confidence sleeping cells | 4 | | the same 4 |

The late rows alone add one unplanned incident; the 3-interval rule then removes shorter ones, ending at 17.

## Verification
* Row accounting still balances: raw 278,069 = rejected 0 + clean 272,575 + duplicates 5,494.
* **Independent cross-check:** rebuilding from scratch on one combined file (original plus late rows) gave the same
  data digest and the same A6/A7. A second full rebuild with 4 workers (original feed, then `apply_change`) also matched
  the live answers.
* Regression tests (`tests/test_change_request.py`, 9 tests): threshold behaviour (2 down intervals are no longer an
  incident, 3 are, half-open bounds, gaps and partial availability still break a run, old rule still the default); late
  fills; higher sequence replaces; lower sequence cannot replace; append needs an existing database; end-to-end A6/A7
  with frozen A1 to A5; not applied twice.
* The pre-change database is kept locally as `output/nightwatch_before_change.db` (git-ignored).

## Run
```powershell
py -3 run.py all --workers 4      # original results
py -3 run.py change               # needs data\kpi_late.csv; produces A6/A7
```
