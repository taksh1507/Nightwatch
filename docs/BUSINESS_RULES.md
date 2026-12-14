# Business Rules R1 to R7 and the Data Dictionary Discrepancy

How each rule is implemented, where, and how it is tested.

| Rule | Behaviour | Code | Tests |
|---|---|---|---|
| R1 | Per `(cell_id, ts)` the row with the highest `ingest_seq` wins; every field comes from that one row. Lower-sequence rows are counted as duplicates. | `pipeline.UPSERT_SQL`, `worker.process_batch` | `test_pipeline.py` (winner, reversed batches, counters) |
| R2 | Event-time ordering; arrival position is never used. Late rows are kept. | analytics reads `ORDER BY cell_id, ts` | `test_pipeline.py`, `test_change_request.py` |
| R3 | Traffic per cell in time order: first reading 0; increase = difference; decrease = counter reset, so traffic = the current value. Integer bytes; 1 GB = 1e9 bytes. | `analytics.traffic_deltas` | `test_analytics.py` |
| R4 | A cell is down only when `avail_sec == 0`. Partial availability (1 to 299) is not down; a missing row is not down. | `incidents.find_cell_incidents` | `test_incidents.py` |
| R5 | Consecutive down intervals exactly 300 s apart, half-open `[start, end)`. A missing or non-down interval ends the run. Site incidents merge transitively overlapping cell incidents of one site; incidents that only touch stay separate. **Minimum length: 2 originally, 3 after the change request.** | `incidents.py`, `config.MIN_INCIDENT_INTERVALS`, `config.CHANGE_MIN_INCIDENT_INTERVALS` | `test_incidents.py`, `test_change_request.py` |
| R6 | Maintenance times are IST; subtract 05:30 to get UTC. An incident is planned only if fully contained in ONE maintenance window of its site (inclusive boundaries). Windows are never combined. `maintenance.csv` has no status column, so all 9 windows are treated as approved. | `database.ist_to_utc`, `incidents.classify` | `test_incidents.py` |
| R7 | PRB is converted to percent per vendor (see below). Empty values stay null and are excluded from the mean, which covers all clean readings. | `analytics.normalise_prb`, `config.PRB_SCALE` | `test_analytics.py` |

Additional handling:

* **Decommissioned cells:** readings before `decommissioned_at` are kept; readings at or after it are excluded
  (none exist in this data). Slots after decommissioning show as state 4 in the heatmap, not as missing.
* **A gap in readings:** the traffic difference spans the gap (the literal reading of R3).
* **Rejects:** a row that fails validation is not dropped silently;
  it goes to the `rejects` table with a reason (`field_count`, `unknown_cell`, `bad_ingest_seq`, `off_grid_ts`, `bad_dl_bytes`, `bad_prb`, `bad_avail`). This dataset produced 0 rejects.

## PRB data dictionary discrepancy
The assignment's data dictionary describes the PRB unit per vendor incorrectly: it says BRAVO reports a ratio and
CHARLIE a percentage. Profiling the actual `prb_util` values shows the opposite for CHARLIE:

| Vendor | Readings | Raw median | Raw p99 | Raw max | Conclusion |
|---|---|---|---|---|---|
| ALPHA | 119,588 | 49.22 | 86.67 | 99.5 | percentage |
| BRAVO | 105,504 | 49.11 | 86.38 | 99.5 | percentage |
| CHARLIE | 46,101 | 0.4916 | 0.8672 | 0.995 | ratio (0 to 1), multiplied by 100 |

After scaling CHARLIE by 100 its median (49.16) and p99 (86.72) match ALPHA and BRAVO. The scale factors live in
`app/config.py` (`PRB_SCALE`) and were derived from the data, not from the dictionary. CHARLIE is 46,101 of the
271,193 PRB readings (17 %), so skipping the correction would visibly understate the mean.

Result with the correction: mean PRB **42.06 %** over 271,193 non-empty clean readings (1,310 readings have an empty
PRB and are excluded).
