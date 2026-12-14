"""Tiny synthetic dataset builder for tests (never touches the real CSVs)."""
from datetime import datetime, timedelta, timezone

T0 = datetime(2026, 12, 7, tzinfo=timezone.utc)
HEADER = "ingest_seq,ts,cell_id,dl_bytes_total,prb_util,rrc_conn,drop_calls,call_attempts,avail_sec\n"


def iso(slot):
    return (T0 + timedelta(minutes=5 * slot)).strftime("%Y-%m-%dT%H:%M:%SZ")


def row(seq, slot, cell, dl, prb="10.0", rrc=5, avail=300):
    return f"{seq},{iso(slot)},{cell},{dl},{prb},{rrc},0,1,{avail}\n"


def write_dataset(d, kpi_rows, cells=None, maint=None):
    cells = cells or ["cell_id,site_id,cluster,vendor,band_mhz,status,decommissioned_at",
                      "A-1,S1,C1,ALPHA,700,active,", "A-2,S1,C1,CHARLIE,1800,active,"]
    (d / "cells.csv").write_text("\n".join(cells) + "\n")
    (d / "maintenance.csv").write_text("\n".join(maint or ["ticket,site_id,activity,start_ist,end_ist"]) + "\n")
    (d / "kpi_5min.csv").write_text(HEADER + "".join(kpi_rows))
    return d
