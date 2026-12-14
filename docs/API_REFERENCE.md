# REST API Reference

Base URL `http://127.0.0.1:8000` (`py -3 run.py serve --port 8000`). All endpoints are read-only `GET`. Values come
from the calculated SQLite results. If the database is missing the API returns `503` with the instruction to run
`python run.py all`; if the console is not built, `/` returns `503` with the build instruction. Interactive docs:
`/api/docs`.

| Endpoint | Parameters | Returns |
|---|---|---|
| `/api/health` | | status, whether analytics are ready, clean row count |
| `/api/summary` | | calculated summary (counts, traffic, PRB per vendor, incident and sleeping counts) plus the ingest statistics |
| `/api/answers` | | answers A1 to A7, notes, supporting counts, and (after the change request) the `change_request` block |
| `/api/incidents` | `site`, `classification` (`planned` or `unplanned`), `start`, `end` (epoch seconds, overlap filter), `limit` (max 2000, default 500) | site incidents with times, duration, classification, ticket, reason and affected cells |
| `/api/sleeping-cells` | `confidence` (`high` or `low`) | detected periods with duration, Day 1/Day 2 traffic, RRC, availability and evidence |
| `/api/heatmap` | | start time, step, slot count, legend, cell list (id, site, vendor, cluster, decommission time), base64 state matrix, maintenance windows, incidents, sleeping periods |
| `/api/cells/{cell_id}` | | cell info, every reading (`ts`, counter, traffic, PRB raw and %, RRC, availability, reset flag), missing-interval count, counter resets, incidents, sleeping periods; `404` for an unknown cell |
| `/api/traffic` | `site` or `cell_id` | totals (bytes and GB, Day 1, Day 2, resets, reading count) **for the same filter**, hourly series and the top 15 cells |
| `/api/benchmark` | | the last `run.py benchmark` result; `404` if none |
| `/api/timeseries` | `bucket` (seconds, multiple of 300, 300 to 86400), `site`, `cell_id`, `vendor`, `cluster` | read-only aggregates per time bucket: traffic bytes, RRC sum and count, down / partial / reset counts, mean normalised PRB overall and per vendor |
| `/api/counter-resets` | `site`, `cell_id`, `limit` | every counter reset with the previous and current counter value |
| `/api/cell-incidents` | `site`, `limit` | cell-level incidents with planned / unplanned classification and the parent site incident |
| `/api/incidents/{incident_id}` | | one site incident with its cell incidents and the site's maintenance windows (UTC); `404` if unknown |

`/api/sleeping-cells` also returns a `criteria` object (the detector thresholds from `app/config.py`), which the console uses for its pass / fail evidence checklist. All new endpoints are read-only and use bound SQL parameters.
| `/` and `/static/*` | | the built React console |

## Notes
* Times are UTC epoch seconds; the console renders them as UTC.
* Heatmap state codes: 0 missing, 1 available, 2 partially available, 3 down, 4 decommissioned.
* The state matrix is `n_cells x n_slots` bytes in the order of `cells` (480 x 576), base64 encoded.
* Traffic values are integer bytes; GB fields use 1 GB = 1e9 bytes.
