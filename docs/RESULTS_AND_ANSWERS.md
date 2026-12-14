# Results and Assessment Answers

All values are calculated from the data by `run.py all` and `run.py change`. Nothing is hardcoded.

## Answers (as entered on the platform)
| Answer | Question | Value | Source |
|---|---|---|---|
| A1 | Clean readings left after R1 | **272503** | before the change request |
| A2 | Total traffic, GB, two decimals (R3) | **63695.55** | before the change request |
| A3 | Unplanned incidents (R4, R5, R6) | **20** | before the change request (2-interval rule) |
| A4 | Mean PRB %, two decimals (R7) | **42.06** | before the change request |
| A5 | Sleeping cells, comma separated | **MH3238-2, MH5823-3, MH6256-1, MH8496-3** | before the change request |
| A6 | Total traffic after the change, GB | **63702.53** | after late rows |
| A7 | Unplanned incidents after the change | **17** | after late rows and the 3-interval rule |

The A1 to A5 mapping was verified against the platform's Answers page text. A3 is a site-level count, because R5
merges cell incidents per site. The receipt must be regenerated on the platform after answers change; it is not
produced by this project.

## Data profile (original feed)
| Metric | Value |
|---|---|
| Raw rows / clean rows | 277,973 / 272,503 |
| Duplicate rows (of which conflicting) | 5,470 (2,163) |
| Rejected rows | 0 |
| Cells / sites / decommissioned cells | 480 / 160 / 6 |
| Maintenance windows | 9 |
| Grid slots (480 x 576) | 276,480 |
| Absent slots | 3,977 = 1,913 missing + 2,064 after decommissioning |
| Down readings / partially available readings | 444 / 823 |
| Counter resets | 84 |
| Readings with empty PRB | 1,310 |
| Total traffic | 63,695,546,290,528 bytes = 63,695.55 GB (Day 1 32,010.92 GB, Day 2 31,684.62 GB) |
| Mean PRB (normalised) | 42.0609 % |
| Cell incidents | 48 (18 planned, 30 unplanned) |
| Site incidents | 26 (6 planned, 20 unplanned) |

Planned site incidents (fully inside one maintenance window): CHG-36732 (MH4977), CHG-12187 (MH8539), CHG-18353
(MH5053), CHG-71929 (MH8276), CHG-26717 (MH7400), CHG-65528 (MH4902).

## After the change request
| Metric | Before | After |
|---|---|---|
| Raw rows | 277,973 | 278,069 |
| Clean readings | 272,503 | 272,575 |
| Duplicates (conflicting) | 5,470 (2,163) | 5,494 (2,187) |
| Total traffic, GB | 63,695.55 | 63,702.53 |
| Unplanned site incidents | 20 | 17 |
| Planned site incidents | 6 | 6 |
| Cell incidents | 48 | 47 |
| High-confidence sleeping cells | the same four | the same four |

Details and method: [CHANGE_REQUEST.md](CHANGE_REQUEST.md).

## Verification
* Live database and a from-scratch rebuild (original feed, then the change request, 4 workers, temp folder) produced
  identical answers and an identical data digest.
* The API agrees with the answers: `/api/incidents?classification=unplanned` returns 17; `/api/traffic` returns
  63702.53 GB; `/api/sleeping-cells?confidence=high` returns the same four cells.
* Row accounting balances: raw = rejected + clean + duplicates (278,069 = 0 + 272,575 + 5,494).
