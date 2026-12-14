"""SQLite schema, connections, reference-data loading and helpers."""
import csv
import hashlib
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

from . import config

SCHEMA = """
CREATE TABLE IF NOT EXISTS cells(
  cell_id TEXT PRIMARY KEY, site_id TEXT, cluster TEXT, vendor TEXT, band_mhz INTEGER,
  status TEXT, decommissioned_at TEXT, decom_ts INTEGER);
CREATE TABLE IF NOT EXISTS maintenance(
  ticket TEXT PRIMARY KEY, site_id TEXT, activity TEXT, start_ist TEXT, end_ist TEXT,
  start_utc INTEGER, end_utc INTEGER);
CREATE TABLE IF NOT EXISTS readings(
  cell_id TEXT NOT NULL, ts INTEGER NOT NULL, ingest_seq INTEGER NOT NULL,
  dl_bytes_total INTEGER NOT NULL, prb_raw REAL, rrc_conn INTEGER, drop_calls INTEGER, call_attempts INTEGER,
  avail_sec INTEGER NOT NULL, dup_n INTEGER NOT NULL DEFAULT 0, conflict INTEGER NOT NULL DEFAULT 0,
  traffic_bytes INTEGER, prb_pct REAL, is_reset INTEGER,
  PRIMARY KEY(cell_id, ts)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS rejects(line_no INTEGER, reason TEXT, sample TEXT);
CREATE TABLE IF NOT EXISTS pipeline_runs(
  run_id INTEGER PRIMARY KEY AUTOINCREMENT, worker_count INTEGER, raw_rows INTEGER, clean_rows INTEGER,
  duplicate_rows INTEGER, rejected_rows INTEGER, elapsed_seconds REAL, rows_per_second REAL, detail TEXT);
CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);
"""

ANALYSIS_SCHEMA = """
DROP TABLE IF EXISTS cell_incidents; DROP TABLE IF EXISTS incidents;
DROP TABLE IF EXISTS sleeping_cells; DROP TABLE IF EXISTS blobs;
CREATE TABLE cell_incidents(id INTEGER PRIMARY KEY, cell_id TEXT, site_id TEXT, start_ts INTEGER, end_ts INTEGER,
  n_intervals INTEGER, planned INTEGER, maintenance_ticket TEXT, incident_id INTEGER);
CREATE TABLE incidents(incident_id INTEGER PRIMARY KEY, site_id TEXT, start_ts INTEGER, end_ts INTEGER,
  duration_seconds INTEGER, classification TEXT, maintenance_ticket TEXT, reason TEXT, affected_cells TEXT);
CREATE TABLE sleeping_cells(id INTEGER PRIMARY KEY, cell_id TEXT, site_id TEXT, start_ts INTEGER, end_ts INTEGER,
  duration_seconds INTEGER, confidence TEXT, day1_traffic_bytes INTEGER, day2_traffic_bytes INTEGER,
  day1_rrc REAL, day2_rrc REAL, availability REAL, evidence_json TEXT);
CREATE TABLE blobs(k TEXT PRIMARY KEY, v BLOB);
CREATE INDEX idx_inc_class ON incidents(classification, start_ts);
"""


def connect(db_path=None, fresh=False):
    db_path = Path(db_path or config.DB_PATH)
    db_path.parent.mkdir(parents=True, exist_ok=True)
    if fresh:
        for suffix in ("", "-wal", "-shm"):
            p = Path(str(db_path) + suffix)
            if p.exists():
                p.unlink()
    conn = sqlite3.connect(str(db_path))
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute(f"PRAGMA synchronous={config.SQLITE_SYNCHRONOUS}")
    conn.executescript(SCHEMA)
    return conn


def parse_ts(s):
    """'2026-12-07T00:00:00Z' -> UTC epoch seconds; ValueError('bad_ts') otherwise."""
    if len(s) != 20 or s[10] != "T" or s[19] != "Z":
        raise ValueError("bad_ts")
    try:
        dt = datetime(int(s[0:4]), int(s[5:7]), int(s[8:10]), int(s[11:13]), int(s[14:16]), int(s[17:19]),
                      tzinfo=timezone.utc)
    except ValueError:
        raise ValueError("bad_ts") from None
    return int(dt.timestamp())


def ist_to_utc(s):
    """Explicit IST -> UTC: 'YYYY-MM-DD HH:MM' (IST) minus 05:30."""
    dt = datetime.strptime(s.strip(), "%Y-%m-%d %H:%M").replace(tzinfo=timezone.utc)
    return int(dt.timestamp()) - config.IST_OFFSET_SEC


def load_reference(conn, data_dir):
    data_dir = Path(data_dir)
    with open(data_dir / "cells.csv", newline="", encoding="utf-8") as f:
        rows = []
        for r in csv.DictReader(f):
            dec = (r["decommissioned_at"] or "").strip() or None
            rows.append((r["cell_id"].strip(), r["site_id"].strip(), r["cluster"], r["vendor"].strip().upper(),
                         int(r["band_mhz"]), r["status"], dec, parse_ts(dec) if dec else None))
    conn.executemany("INSERT OR REPLACE INTO cells VALUES(?,?,?,?,?,?,?,?)", rows)
    with open(data_dir / "maintenance.csv", newline="", encoding="utf-8") as f:
        rows = [(r["ticket"], r["site_id"].strip(), r["activity"], r["start_ist"], r["end_ist"],
                 ist_to_utc(r["start_ist"]), ist_to_utc(r["end_ist"])) for r in csv.DictReader(f)]
    conn.executemany("INSERT OR REPLACE INTO maintenance VALUES(?,?,?,?,?,?,?)", rows)
    conn.commit()
    return {r[0] for r in conn.execute("SELECT cell_id FROM cells")}


def readings_digest(conn):
    """Fingerprint of the clean original readings (proves 1 vs 4 workers produce identical data)."""
    h = hashlib.sha256()
    for row in conn.execute("SELECT cell_id,ts,ingest_seq,dl_bytes_total,prb_raw,rrc_conn,drop_calls,"
                            "call_attempts,avail_sec FROM readings ORDER BY cell_id, ts"):
        h.update(repr(row).encode())
    return h.hexdigest()
