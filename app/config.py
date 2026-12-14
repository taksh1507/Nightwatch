"""Paths and every tunable business threshold. The locked change request should only need edits here or in
the isolated rule functions (incidents.py / analytics.py)."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
OUTPUT_DIR = ROOT / "output"
DB_PATH = OUTPUT_DIR / "nightwatch.db"
ANSWERS_PATH = OUTPUT_DIR / "answers.json"
BENCH_PATH = OUTPUT_DIR / "benchmark.json"
STATIC_DIR = ROOT / "static"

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
MIN_INCIDENT_INTERVALS = 2                   # R5
PRB_SCALE = {"ALPHA": 1.0, "BRAVO": 1.0, "CHARLIE": 100.0}   # verified from data, see README

# sleeping cells (calibrated from `python run.py profile`, see README)
SLEEP = {
    "low_min_slots": 6,               # 30 min
    "high_min_slots": 12,             # 60 min
    "low_day1_active_frac": 0.50,
    "high_day1_active_frac": 0.80,
    "min_day1_coverage": 0.80,
    "high_rrc_ratio": 0.50,
    "high_requires_full_avail": True,
}
