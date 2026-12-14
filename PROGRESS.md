# Progress (context recovery file)

Repo: C:\Users\richa\nightwatch. Python via `py -3` (python/python3 are Store stubs). NEVER git push (user pushes manually).
CSVs: data/*.csv (copied from Desktop\TheJob, gitignored). Layout: app/ static/ tests/ run.py.

Rules to preserve: R1 highest ingest_seq wins per (cell_id, ts); R2 event-time order; R3 traffic = delta, reset -> current,
first = 0, 1GB=1e9; R4 down only avail==0, missing != down; R5 >=2 consecutive 300s-spaced down, half-open, transitive site
merge, touching stays separate; R6 IST->UTC (-5:30), planned only if inside ONE window of the site, no window merging;
R7 CHARLIE prb x100 (ALPHA/BRAVO as-is), nulls excluded. Sleeping: Day2 frozen counter vs Day1 same time-of-day, two tiers.
Expected (verify, never hardcode): raw 277973, clean 272503, dups 5470, conflicts 2163, resets 84, empty prb 1310.

## Status
- [x] config, database, worker, pipeline, run.py written
- [ ] ingest verified, A1, commit
- [ ] analytics/incidents/sleeping, answers.json
- [ ] API + console, tests, benchmark, README (receipt line 1 added by user)
