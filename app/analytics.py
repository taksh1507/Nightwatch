"""Event-time analytics over the deduplicated `readings` table (R3 traffic, R7 PRB) + orchestration of
incidents and sleeping-cell detection, summary and answers. Reads ORDER BY (cell_id, ts), never arrival order."""
import itertools
import json
import math
from collections import Counter, defaultdict

from . import config
from .database import ANALYSIS_SCHEMA, connect
from .incidents import classify, find_cell_incidents, merge_site_incidents
from .sleeping import detect_cell

MISSING, UP, PARTIAL, DOWN, DECOM = 0, 1, 2, 3, 4


def traffic_deltas(counters):
    """R3. Cumulative counters in chronological order -> [(delta_bytes, is_reset)]. Integer arithmetic only.
    First reading = 0; increase = cur - prev; decrease = reset -> cur."""
    out, prev = [], None
    for v in counters:
        if prev is None:
            out.append((0, False))
        elif v >= prev:
            out.append((v - prev, False))
        else:
            out.append((v, True))
        prev = v
    return out


def _pick(counter, p):
    """Percentile (same index rule as sorted(list)[int(p*n)]) from a value->count Counter."""
    n = sum(counter.values())
    target = min(n - 1, int(p * n))
    seen = 0
    for value in sorted(counter):
        seen += counter[value]
        if seen > target:
            return value


def normalise_prb(value, vendor):
    """R7. Vendor scale to percent; None (empty) stays None."""
    if value is None:
        return None
    return round(value * config.PRB_SCALE.get(vendor, 1.0), 6)


def analyze(db_path=None, min_incident_intervals=config.MIN_INCIDENT_INTERVALS):
    """Compute all results from the readings in the DB. min_incident_intervals is the R5 threshold (consecutive down
    intervals needed for an incident): 2 originally, 3 after the change request."""
    conn = connect(db_path)                      # reader
    wconn = connect(db_path)                     # writer for derived columns (WAL allows both)
    conn.executescript(ANALYSIS_SCHEMA)
    cells = {r[0]: {"site": r[1], "vendor": r[2], "decom": r[3], "decom_at": r[4]} for r in conn.execute(
        "SELECT cell_id, site_id, vendor, decom_ts, decommissioned_at FROM cells")}
    order = sorted(cells, key=lambda c: (cells[c]["site"], c))
    row_of = {c: i for i, c in enumerate(order)}
    windows = defaultdict(list)
    for t, s, ws, we in conn.execute("SELECT ticket, site_id, start_utc, end_utc FROM maintenance"):
        windows[s].append((t, ws, we))
    t0, t1 = conn.execute("SELECT min(ts), max(ts) FROM readings").fetchone()
    n_slots = (t1 - t0) // config.SLOT_SEC + 1
    step = config.SLOT_SEC
    states = bytearray(len(order) * n_slots)
    day = [0, 0]
    resets = post_decom = 0
    prb_parts, prb_n = [], 0
    v_raw, v_norm = defaultdict(Counter), defaultdict(Counter)   # value -> count (small), not one float per reading
    by_site = defaultdict(list)
    cell_incs, sleeping, upd = [], [], []
    seen = set()

    cur = conn.execute("SELECT cell_id, ts, dl_bytes_total, prb_raw, rrc_conn, avail_sec FROM readings "
                       "ORDER BY cell_id, ts")
    for cell_id, grp in itertools.groupby(cur, key=lambda r: r[0]):
        info, seen = cells[cell_id], seen | {cell_id}
        rows = []
        for r in grp:
            if info["decom"] is not None and r[1] >= info["decom"]:
                post_decom += 1                  # not valid history
                continue
            rows.append(r)
        deltas = traffic_deltas([r[2] for r in rows])
        dl, av, rrc = [None] * n_slots, [None] * n_slots, [None] * n_slots
        base, psum = row_of[cell_id] * n_slots, []
        for r, (d, is_reset) in zip(rows, deltas, strict=True):
            i = (r[1] - t0) // step
            dl[i], av[i], rrc[i] = r[2], r[5], r[4]
            day[0 if i < config.DAY_SLOTS else 1] += d
            resets += is_reset
            states[base + i] = DOWN if r[5] == 0 else (UP if r[5] >= step else PARTIAL)
            pct = normalise_prb(r[3], info["vendor"])
            if pct is not None:
                v_raw[info["vendor"]][r[3]] += 1
                v_norm[info["vendor"]][pct] += 1
                psum.append(pct)
            upd.append((d, pct, 1 if is_reset else 0, cell_id, r[1]))
        if len(upd) >= 20000:
            wconn.executemany("UPDATE readings SET traffic_bytes=?, prb_pct=?, is_reset=? WHERE cell_id=? AND ts=?", upd)
            upd = []
        if psum:
            prb_parts.append(math.fsum(psum))
            prb_n += len(psum)
        if info["decom"] is not None:
            for i in range(max(0, -(-(info["decom"] - t0) // step)), n_slots):
                if states[base + i] == MISSING:
                    states[base + i] = DECOM
        for s, e, n in find_cell_incidents([(r[1], r[5]) for r in rows], min_len=min_incident_intervals):
            cell_incs.append((cell_id, info["site"], s, e, n))
            by_site[info["site"]].append((cell_id, s, e))
        maint = [False] * n_slots
        for _, ws, we in windows.get(info["site"], []):
            for i in range(max(0, -(-(ws - t0) // step)), min(n_slots, -(-(we - t0) // step))):
                maint[i] = True
        for ev in detect_cell(dl, av, rrc, maint, t0=t0):
            sleeping.append((cell_id, info["site"], ev))
    if upd:
        wconn.executemany("UPDATE readings SET traffic_bytes=?, prb_pct=?, is_reset=? WHERE cell_id=? AND ts=?", upd)
    wconn.commit()
    wconn.close()
    for c in order:                              # decommissioned cells with no valid readings at all
        if c not in seen and cells[c]["decom"] is not None:
            states[row_of[c] * n_slots:(row_of[c] + 1) * n_slots] = bytes([DECOM]) * n_slots

    # site incidents + planned/unplanned (R5/R6)
    site_rows, planned = [], 0
    for site in sorted(by_site):
        for g in merge_site_incidents(by_site[site]):
            cls, ticket, reason = classify(g["start"], g["end"], windows.get(site, []))
            planned += cls == "planned"
            site_rows.append((len(site_rows) + 1, site, g["start"], g["end"], g["end"] - g["start"], cls, ticket,
                              reason, json.dumps(sorted(g["cells"]))))
    by_site_rows = defaultdict(list)
    for r in site_rows:
        by_site_rows[r[1]].append(r)
    cell_rows, cell_planned = [], 0
    for i, (c, site, s, e, n) in enumerate(sorted(cell_incs, key=lambda x: (x[1], x[2], x[0])), 1):
        cls, ticket, _ = classify(s, e, windows.get(site, []))
        cell_planned += cls == "planned"
        parent = next(r[0] for r in by_site_rows[site] if r[2] <= s and e <= r[3])
        cell_rows.append((i, c, site, s, e, n, 1 if cls == "planned" else 0, ticket, parent))
    conn.executemany("INSERT INTO incidents VALUES(?,?,?,?,?,?,?,?,?)", site_rows)
    conn.executemany("INSERT INTO cell_incidents VALUES(?,?,?,?,?,?,?,?,?)", cell_rows)
    conn.executemany(
        "INSERT INTO sleeping_cells(cell_id,site_id,start_ts,end_ts,duration_seconds,confidence,day1_traffic_bytes,"
        "day2_traffic_bytes,day1_rrc,day2_rrc,availability,evidence_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
        [(c, s, e["start_ts"], e["end_ts"], e["duration_seconds"], e["tier"], e["day1_traffic_bytes"], 0,
          e["rrc_day1_mean"], e["rrc_day2_mean"], e["avail_mean_sec"], json.dumps(e)) for c, s, e in sleeping])

    def q(sql):
        return conn.execute(sql).fetchone()
    clean, empty_prb, dup_n, conflicts = q("SELECT count(*), sum(prb_raw IS NULL), sum(dup_n), sum(conflict) FROM readings")
    ing = json.loads((q("SELECT v FROM meta WHERE k='ingest'") or ["{}"])[0])
    cnt = defaultdict(int)
    for b in states:
        cnt[b] += 1
    total_slots = len(order) * n_slots
    vend = {}
    for v in sorted(v_raw):
        raw, nrm = v_raw[v], v_norm[v]
        vend[v] = {"n": sum(raw.values()), "raw_min": min(raw), "raw_median": _pick(raw, .5), "raw_p99": _pick(raw, .99),
                   "raw_max": max(raw), "scale_applied": config.PRB_SCALE.get(v, 1.0),
                   "normalised_median": _pick(nrm, .5), "normalised_max": max(nrm)}
    high = sorted({c for c, _, e in sleeping if e["tier"] == "high"})
    watch = sorted({c for c, _, e in sleeping if e["tier"] == "low"} - set(high))
    total_bytes = day[0] + day[1]
    summary = {
        "raw_rows": ing.get("raw_rows"), "clean_rows": clean, "duplicate_rows": dup_n,
        "conflicting_duplicates": conflicts, "rejected_rows": ing.get("rejected_rows"),
        "cells": len(order), "sites": len({c["site"] for c in cells.values()}),
        "decommissioned_cells": sum(c["decom"] is not None for c in cells.values()),
        "maintenance_windows": q("SELECT count(*) FROM maintenance")[0],
        "grid_slots": total_slots, "absent_grid_slots": total_slots - clean,
        "missing_excluding_decommissioned": cnt[MISSING], "decommissioned_slots": cnt[DECOM],
        "partial_availability_readings": cnt[PARTIAL], "down_readings": cnt[DOWN],
        "counter_resets": resets, "empty_prb_readings": empty_prb, "post_decommission_readings_excluded": post_decom,
        "total_traffic_bytes": total_bytes, "total_traffic_gb": total_bytes / config.BYTES_PER_GB,
        "day1_traffic_gb": day[0] / config.BYTES_PER_GB, "day2_traffic_gb": day[1] / config.BYTES_PER_GB,
        "mean_prb_pct": math.fsum(prb_parts) / prb_n if prb_n else None, "prb_readings_used": prb_n,
        "prb_by_vendor": vend, "cell_incidents": len(cell_rows), "cell_incidents_planned": cell_planned,
        "cell_incidents_unplanned": len(cell_rows) - cell_planned, "site_incidents": len(site_rows),
        "site_incidents_planned": planned, "site_incidents_unplanned": len(site_rows) - planned,
        "sleeping_high_confidence": len(high), "sleeping_high_cells": high,
        "sleeping_watchlist": len(watch), "sleeping_watchlist_cells": watch,
        "t0": t0, "t1": t1, "n_slots": n_slots, "min_incident_intervals": min_incident_intervals,
    }
    answers = build_answers(summary)
    conn.execute("INSERT OR REPLACE INTO meta VALUES('summary', ?)", (json.dumps(summary),))
    conn.execute("INSERT OR REPLACE INTO meta VALUES('answers', ?)", (json.dumps(answers),))
    conn.execute("INSERT OR REPLACE INTO meta VALUES('heatmap_order', ?)", (json.dumps(
        [[c, cells[c]["site"], cells[c]["vendor"], cells[c]["decom_at"]] for c in order]),))
    conn.execute("INSERT OR REPLACE INTO blobs VALUES('states', ?)", (bytes(states),))
    conn.commit()
    conn.close()
    config.OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    config.ANSWERS_PATH.write_text(json.dumps(answers, indent=2), encoding="utf-8")
    return {"summary": summary, "answers": answers}


def build_answers(s):
    """Single place that assembles assessment answers from calculated results. A1-A5 follow the assessment
    platform's Answers page; A6/A7 belong to the locked change request and stay null until it is provided."""
    mean_prb = s["mean_prb_pct"]
    return {
        "generated_from": "processed_dataset", "status": "in_progress", "mapping_verified": True,
        "answers": {
            "A1": s["clean_rows"],                                   # clean readings left after R1
            "A2": round(s["total_traffic_gb"], 2),                   # total traffic, all cells, 48 h, R3; 2 decimals
            "A3": s["site_incidents_unplanned"],                     # unplanned incidents by R4, R5, R6 (site level)
            "A4": round(mean_prb, 2) if mean_prb is not None else None,   # mean PRB %, all clean readings, R7; 2 dp
            "A5": ", ".join(sorted(s["sleeping_high_cells"])),       # cell ids, comma separated
            "A6": None,                                              # total traffic after the change (locked)
            "A7": None,                                              # unplanned incidents after the change (locked)
        },
        "notes": "A1-A5 mapped from the platform's Answers page. A6/A7 pending: they depend on the locked change request.",
        "supporting": {k: s[k] for k in ("raw_rows", "duplicate_rows", "conflicting_duplicates", "counter_resets",
                                         "empty_prb_readings", "cell_incidents", "site_incidents",
                                         "sleeping_watchlist")},
    }
