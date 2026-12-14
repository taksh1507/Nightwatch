# Sleeping-Cell Detection

A **sleeping cell** is up (`avail_sec > 0`) but carries no traffic: its cumulative `dl_bytes_total` counter stays
frozen for a sustained stretch of Day 2, while the same cell at the same time of day on Day 1 carried real traffic.
The detector is rule based and explainable (no machine learning); `app/sleeping.py`, thresholds in `app/config.py`
(`SLEEP`).

## Method
1. **Frozen interval:** two real readings exactly 300 s apart with equal counters, availability > 0, not inside a
   maintenance window of the site. A gap, a counter reset or a maintenance slot is never "frozen".
2. **Streak:** consecutive frozen intervals on Day 2.
3. **Baseline:** the same time-of-day span 24 h earlier (Day 1). It must have enough coverage, and resets/gaps are
   excluded from it.
4. **Evidence:** Day 1 active fraction (share of intervals with traffic), Day 1 volume per interval, Day 1 vs Day 2
   mean RRC (connected users), availability.

| Tier | Frozen for | Day 1 active fraction | Day 1 volume per interval | Other |
|---|---|---|---|---|
| **High** (answer A5) | at least 60 min | at least 0.80 | at least 50 MB | full availability, Day 2 RRC at most 50 % of Day 1, Day 1 coverage at least 0.8 |
| **Low** (dashboard watchlist) | at least 30 min | at least 0.50 | at least 1 MB | Day 1 coverage at least 0.8 |

Frequency of activity alone is not enough: a cell that is "active" every interval but moves kilobytes is a naturally
quiet cell, not a sleeping one. The volume threshold closes that gap.

## Calibration (`py -3 run.py profile`)
254 frozen Day-2 streaks of at least 30 min across 136 cells. Most are naturally quiet cells (Day 1 active fraction
below 0.5, RRC near 0). Four cells stand apart: Day 1 active fraction 1.00, RRC 23 to 110 on Day 1 and 0 during the
freeze. Their Day 1 volume was 172 to 962 MB per interval, against at most about 3.5 MB for the weak watchlist
candidates (a gap of roughly 50x), which is why the thresholds are 50 MB and 1 MB.

## High-confidence evidence
| Cell | Frozen (UTC, 2026-12-08) | Duration | Day 1 bytes (per interval) | Day 2 bytes | RRC Day 1 to Day 2 | Availability |
|---|---|---|---|---|---|---|
| MH3238-2 | 12:10 to 15:25 | 195 min | 9,383,892,009 (240.6 MB) | 0 | 35.6 to 0 | 300 s |
| MH5823-3 | 06:30 to 10:25 | 235 min | 8,108,281,539 (172.5 MB) | 0 | 23.4 to 0 | 300 s |
| MH6256-1 | 09:55 to 12:05 | 130 min | 6,661,040,109 (256.2 MB) | 0 | 37.6 to 0 | 300 s |
| MH8496-3 | 10:55 to 15:35 | 280 min | 53,848,057,774 (961.6 MB) | 0 | 110.1 to 0 | 300 s |

All four have Day 1 active fraction 1.00. The Day 1 comparison window is the same span exactly 24 h earlier.
The watchlist holds 30 further cells (35 periods) with weaker evidence; they are not part of the answer.

## Time boundaries
An interval is the 5 minutes ending at a reading. `start_ts` is the last reading before the counter froze and
`end_ts` is the last frozen reading, so `duration = end_ts - start_ts = intervals x 300 s`. The Day 1 window is
`[start_ts - 86400, end_ts - 86400]`.

## What is excluded (and tested)
Naturally quiet cells, outages (availability 0), missing readings breaking a streak, counter resets inside a stretch,
short silences below the threshold, maintenance windows, and cells with 100 % activity but trivial volume
(`tests/test_sleeping.py`).

## Caveat
The thresholds are calibrated on this dataset's Day 1 / Day 2 and are not a general model. Suspects are not confirmed
hardware faults; they are cells worth a field check.
