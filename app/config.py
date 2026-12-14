"""Paths and every tunable business threshold. The locked change request should only need edits here or in
the isolated rule functions (incidents.py / analytics.py)."""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
OUTPUT_DIR = ROOT / "output"
DB_PATH = OUTPUT_DIR / "nightwatch.db"
ANSWERS_PATH = OUTPUT_DIR / "answers.json"
BENCH_PATH = OUTPUT_DIR / "benchmark.json"
STATIC_DIR = ROOT / "static"

# SQLite durability (WAL mode is always on). Default NORMAL: in WAL mode a crash cannot corrupt the DB; at worst the
# most recent commits are lost. OFF skips fsync entirely (a crash can corrupt the file); FULL fsyncs every commit.
# Measured here (interleaved, 5 runs, 1 worker): OFF 4.160 s, NORMAL 4.235 s, FULL 4.112 s median - differences are
# within run-to-run noise, so the safer NORMAL is the default. Override: NIGHTWATCH_SQLITE_SYNC=OFF|NORMAL|FULL.
SQLITE_SYNCHRONOUS = os.environ.get("NIGHTWATCH_SQLITE_SYNC", "NORMAL").upper()   # OFF | NORMAL | FULL
if SQLITE_SYNCHRONOUS not in ("OFF", "NORMAL", "FULL"):
    raise ValueError("NIGHTWATCH_SQLITE_SYNC must be OFF, NORMAL or FULL")

# pipeline
DEFAULT_BATCH_SIZE = 2000
DEFAULT_WORKERS = 4
MAX_IN_FLIGHT_MULTIPLIER = 2
COMMIT_EVERY_BATCHES = 25

# rules
SLOT_SEC = 300
DAY_SLOTS = 288
IST_OFFSET_SEC = 5 * 3600 + 30 * 60          # maintenance is IST, KPI is UTC
BYTES_PER_GB = 1_000_000_000                 # R3: 1 GB = 1e9 bytes
MIN_INCIDENT_INTERVALS = 2                   # R5 (original rule)
CHANGE_MIN_INCIDENT_INTERVALS = 3            # R5 after the change request: 3 consecutive down intervals
PRB_SCALE = {"ALPHA": 1.0, "BRAVO": 1.0, "CHARLIE": 100.0}   # verified from data, see README

# sleeping cells (calibrated from `python run.py profile`, see README)
SLEEP = {
    "low_min_slots": 6,               # 30 min
    "high_min_slots": 12,             # 60 min
    "low_day1_active_frac": 0.50,
    "high_day1_active_frac": 0.80,
    "min_day1_coverage": 0.80,
    # meaningful Day-1 VOLUME (bytes per 5-min interval over the matched window), not just activity frequency.
    # Calibrated from `run.py profile`: real suspects >= 172 MB/interval, weak candidates <= 3.5 MB/interval.
    "low_day1_bytes_per_interval": 1_000_000,
    "high_day1_bytes_per_interval": 50_000_000,
    "high_rrc_ratio": 0.50,
    "high_requires_full_avail": True,
}
