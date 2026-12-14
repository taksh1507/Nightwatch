# Progress (context recovery file)

Repo: C:\Users\richa\nightwatch. Python via `py -3` (python/python3 are Store stubs). NEVER git commit/push: user does ALL git.
CSVs: data/*.csv (copied from Desktop\TheJob, gitignored). Layout: app/ static/ tests/ run.py.

Rules to preserve: R1 highest ingest_seq wins per (cell_id, ts); R2 event-time order; R3 traffic = delta, reset -> current,
first = 0, 1GB=1e9; R4 down only avail==0, missing != down; R5 >=2 consecutive 300s-spaced down, half-open, transitive site
merge, touching stays separate; R6 IST->UTC (-5:30), planned only if inside ONE window of the site, no window merging;
R7 CHARLIE prb x100 (ALPHA/BRAVO as-is), nulls excluded. Sleeping: Day2 frozen counter vs Day1 same time-of-day, two tiers.

## Status (all built and verified locally)
- [x] pipeline (workers + single writer UPSERT), analytics, incidents, sleeping, answers.json, benchmark, API, console
- [x] 30 pytest tests pass; console views load without errors; benchmark run (noisy, 4 workers not reliably faster)
- [x] README written (line 1 = RECEIPT placeholder for user)
- [x] UI rewritten in React (Vite) in frontend/, builds to static/ (git-ignored; README requires `npm run build`); remote origin = https://github.com/taksh1507/thejob.git (set, nothing pushed)
- [x] Verification pass: sleeping Day-1 VOLUME check (50MB/interval high, 1MB low), consistent sleeping boundaries,
      worker failures reported (multiprocessing_valid, benchmark aborts on failure), PRB Counter (no per-reading list),
      API connections closed via Depends(yield), /api/traffic totals follow filters, synchronous documented in config.
      34 tests pass; browser-verified (canvas 1152x1440, hover, click, filters, incidents, sleeping).
      Benchmark (5 runs): 1 worker 3.564s median, 4 workers 4.157s (0.86x, slower); identical digests; 0 failures.
- [ ] BLOCKER: A1-A7 question text not available to Claude; A2-A4 mapping still unverified. Need the exact questions.
- [ ] User: verify A1-A7 mapping on platform, locked change request (A7), receipt into README line 1, git commit/push
- Uncommitted work exists: user commits (2 early commits were made by Claude before the instruction).
