"""FastAPI REST API + static operations console. All values come from the calculated SQLite results."""
import base64
import json
import sqlite3
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from . import config


def create_app(db_path=None):
    db_path = str(db_path or config.DB_PATH)
    app = FastAPI(title="Nightwatch", docs_url="/api/docs", redoc_url=None)

    def get_conn():
        """Per-request read-only connection, always closed after the response (dependency with yield)."""
        if not Path(db_path).exists():
            raise HTTPException(503, "database not built: run `python run.py all`")
        # FastAPI runs the dependency and the endpoint in different worker threads; each connection is private to one request.
        c = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True, check_same_thread=False)
        c.row_factory = sqlite3.Row
        try:
            yield c
        finally:
            c.close()

    def meta(c, key):
        r = c.execute("SELECT v FROM meta WHERE k=?", (key,)).fetchone()
        if not r:
            raise HTTPException(503, f"'{key}' not available: run `python run.py all`")
        return json.loads(r[0])

    @app.get("/api/health")
    def health(c=Depends(get_conn)):
        ready = c.execute("SELECT 1 FROM meta WHERE k='summary'").fetchone() is not None
        return {"status": "ok", "analytics_ready": ready, "clean_rows": c.execute("SELECT count(*) FROM readings").fetchone()[0]}

    @app.get("/api/summary")
    def summary(c=Depends(get_conn)):
        s = meta(c, "summary")
        s["ingest"] = meta(c, "ingest")
        return s

    @app.get("/api/answers")
    def answers(c=Depends(get_conn)):
        return meta(c, "answers")

    @app.get("/api/incidents")
    def incidents(site: str | None = None, classification: str | None = Query(None, pattern="^(planned|unplanned)$"),
                  start: int | None = None, end: int | None = None, limit: int = Query(500, le=2000),
                  c=Depends(get_conn)):
        sql, args = "SELECT * FROM incidents WHERE 1=1", []
        for col, val, op in (("site_id", site, "="), ("classification", classification, "="),
                             ("end_ts", start, ">"), ("start_ts", end, "<")):
            if val is not None:
                sql += f" AND {col} {op} ?"
                args.append(val)
        rows = [dict(r) for r in c.execute(sql + " ORDER BY start_ts, incident_id LIMIT ?", args + [limit])]
        for r in rows:
            r["affected_cells"] = json.loads(r["affected_cells"])
        return {"count": len(rows), "incidents": rows}

    @app.get("/api/sleeping-cells")
    def sleeping(confidence: str | None = Query(None, pattern="^(high|low)$"), c=Depends(get_conn)):
        sql, args = "SELECT * FROM sleeping_cells", []
        if confidence:
            sql += " WHERE confidence=?"
            args.append(confidence)
        rows = [dict(r) for r in c.execute(sql + " ORDER BY confidence DESC, duration_seconds DESC", args)]
        for r in rows:
            r["evidence"] = json.loads(r.pop("evidence_json"))
        return {"count": len(rows), "sleeping_cells": rows, "criteria": {**config.SLEEP, "slot_seconds": config.SLOT_SEC}}

    @app.get("/api/cell-incidents")
    def cell_incidents(site: str | None = None, limit: int = Query(2000, le=5000), c=Depends(get_conn)):
        rows = c.execute(
            "SELECT id, cell_id, site_id, start_ts, end_ts, n_intervals, planned, maintenance_ticket, incident_id "
            "FROM cell_incidents WHERE (? IS NULL OR site_id = ?) ORDER BY start_ts, id LIMIT ?", (site, site, limit))
        out = [dict(r) | {"classification": "planned" if r["planned"] else "unplanned"} for r in rows]
        return {"count": len(out), "cell_incidents": out}

    @app.get("/api/incidents/{incident_id}")
    def incident_detail(incident_id: int, c=Depends(get_conn)):
        inc = c.execute("SELECT * FROM incidents WHERE incident_id=?", (incident_id,)).fetchone()
        if not inc:
            raise HTTPException(404, "unknown incident")
        inc = dict(inc)
        inc["affected_cells"] = json.loads(inc["affected_cells"])
        return {
            "incident": inc,
            "cell_incidents": [dict(r) for r in c.execute(
                "SELECT id, cell_id, start_ts, end_ts, n_intervals, planned, maintenance_ticket FROM cell_incidents "
                "WHERE incident_id=? ORDER BY start_ts, cell_id", (incident_id,))],
            "maintenance": [dict(r) for r in c.execute(
                "SELECT ticket, activity, start_utc, end_utc FROM maintenance WHERE site_id=? ORDER BY start_utc",
                (inc["site_id"],))],
        }

    @app.get("/api/timeseries")
    def timeseries(bucket: int = Query(3600, ge=300, le=86400), site: str | None = None, cell_id: str | None = None,
                   vendor: str | None = None, cluster: str | None = None, c=Depends(get_conn)):
        """Aggregated readings per time bucket (read-only). Filters are bound parameters."""
        if bucket % config.SLOT_SEC:
            raise HTTPException(422, "bucket must be a multiple of 300 seconds")
        t0 = meta(c, "summary")["t0"]
        conds, args = [], []
        for col, val in (("c.site_id", site), ("r.cell_id", cell_id), ("c.vendor", vendor and vendor.upper()),
                         ("c.cluster", cluster)):
            if val:
                conds.append(col + " = ?")
                args.append(val)
        where = (" WHERE " + " AND ".join(conds)) if conds else ""
        rows = c.execute(
            "SELECT (r.ts - ?) / ? AS b, c.vendor, sum(r.traffic_bytes), sum(r.rrc_conn), count(r.rrc_conn), sum(r.prb_pct), "  # nosec B608
            "count(r.prb_pct), sum(r.avail_sec = 0), sum(r.avail_sec > 0 AND r.avail_sec < ?), sum(r.is_reset) "
            "FROM readings r JOIN cells c ON c.cell_id = r.cell_id" + where + " GROUP BY b, c.vendor ORDER BY b",
            [t0, bucket, config.SLOT_SEC] + args).fetchall()
        n = (max((r[0] for r in rows), default=-1)) + 1
        out = {k: [0] * n for k in ("traffic_bytes", "rrc_sum", "rrc_n", "down", "partial", "resets")}
        psum, pcnt, vend = [0.0] * n, [0] * n, {}
        for b, v, tr, rrc, cnt, ps, pc, dn, pt, rs in rows:
            out["traffic_bytes"][b] += tr or 0
            out["rrc_sum"][b] += rrc or 0
            out["rrc_n"][b] += cnt
            out["down"][b] += dn or 0
            out["partial"][b] += pt or 0
            out["resets"][b] += rs or 0
            psum[b] += ps or 0.0
            pcnt[b] += pc
            vs = vend.setdefault(v, [[0.0, 0] for _ in range(n)])
            vs[b] = [vs[b][0] + (ps or 0.0), vs[b][1] + pc]
        return {"t0": t0, "bucket": bucket, "ts": [t0 + i * bucket for i in range(n)], **out,
                "prb_mean": [psum[i] / pcnt[i] if pcnt[i] else None for i in range(n)],
                "prb_by_vendor": {v: [s / k if k else None for s, k in arr] for v, arr in vend.items()},
                "filter": {"site": site, "cell_id": cell_id, "vendor": vendor, "cluster": cluster}}

    @app.get("/api/counter-resets")
    def counter_resets(site: str | None = None, cell_id: str | None = None, limit: int = Query(1000, le=5000),
                       c=Depends(get_conn)):
        rows = c.execute(
            "SELECT x.cell_id, x.ts, x.prev, x.dl_bytes_total FROM (SELECT cell_id, ts, dl_bytes_total, is_reset, "
            "lag(dl_bytes_total) OVER (PARTITION BY cell_id ORDER BY ts) AS prev FROM readings) x "
            "JOIN cells c ON c.cell_id = x.cell_id WHERE x.is_reset = 1 AND (? IS NULL OR c.site_id = ?) "
            "AND (? IS NULL OR x.cell_id = ?) ORDER BY x.ts LIMIT ?", (site, site, cell_id, cell_id, limit)).fetchall()
        return {"count": len(rows), "resets": [{"cell_id": r[0], "ts": r[1], "previous_counter": r[2],
                                                "current_counter": r[3]} for r in rows]}

    @app.get("/api/heatmap")
    def heatmap(c=Depends(get_conn)):
        s = meta(c, "summary")
        order = meta(c, "heatmap_order")
        cl = dict(c.execute("SELECT cell_id, cluster FROM cells").fetchall())
        blob = c.execute("SELECT v FROM blobs WHERE k='states'").fetchone()[0]
        return {
            "t0": s["t0"], "step": config.SLOT_SEC, "n_slots": s["n_slots"],
            "legend": {"0": "missing", "1": "available", "2": "partially available", "3": "down", "4": "decommissioned"},
            "cells": [{"id": a, "site": b, "vendor": v, "cluster": cl.get(a), "decommissioned_at": d} for a, b, v, d in order],
            "states": base64.b64encode(blob).decode("ascii"),
            "maintenance": [dict(r) for r in c.execute(
                "SELECT ticket, site_id, activity, start_utc, end_utc FROM maintenance")],
            "incidents": [dict(r) for r in c.execute(
                "SELECT incident_id, site_id, start_ts, end_ts, classification FROM incidents")],
            "sleeping": [dict(r) for r in c.execute(
                "SELECT cell_id, start_ts, end_ts, confidence FROM sleeping_cells")],
        }

    @app.get("/api/cells/{cell_id}")
    def cell(cell_id: str, c=Depends(get_conn)):
        info = c.execute("SELECT * FROM cells WHERE cell_id=?", (cell_id,)).fetchone()
        if not info:
            raise HTTPException(404, "unknown cell")
        rows = c.execute("SELECT ts, dl_bytes_total, traffic_bytes, prb_raw, prb_pct, rrc_conn, avail_sec, is_reset "
                         "FROM readings WHERE cell_id=? ORDER BY ts", (cell_id,)).fetchall()
        s = meta(c, "summary")
        have = {r["ts"] for r in rows}
        return {
            "cell": dict(info), "readings": [list(r) for r in rows],
            "columns": ["ts", "dl_bytes_total", "traffic_bytes", "prb_raw", "prb_pct", "rrc_conn", "avail_sec", "is_reset"],
            "missing_intervals": sum(1 for t in range(s["t0"], s["t1"] + 1, config.SLOT_SEC)
                                     if t not in have and (info["decom_ts"] is None or t < info["decom_ts"])),
            "counter_resets": sum(1 for r in rows if r["is_reset"]),
            "incidents": [dict(r) for r in c.execute(
                "SELECT * FROM cell_incidents WHERE cell_id=? ORDER BY start_ts", (cell_id,))],
            "sleeping": [dict(r) for r in c.execute("SELECT * FROM sleeping_cells WHERE cell_id=?", (cell_id,))],
        }

    @app.get("/api/traffic")
    def traffic(site: str | None = None, cell_id: str | None = None, c=Depends(get_conn)):
        where, args = "", []
        if cell_id:
            where, args = "WHERE r.cell_id=?", [cell_id]
        elif site:
            where, args = "WHERE c.site_id=?", [site]
        base = "FROM readings r JOIN cells c USING(cell_id) " + where
        s = meta(c, "summary")
        day2_start = s["t0"] + config.DAY_SLOTS * config.SLOT_SEC
        # totals are computed for the SAME filter as the series below (not the network-wide summary)
        total, d1, resets, n = c.execute(
            f"SELECT coalesce(sum(r.traffic_bytes),0), coalesce(sum(CASE WHEN r.ts < ? THEN r.traffic_bytes END),0), "
            f"coalesce(sum(r.is_reset),0), count(*) {base}", [day2_start] + args).fetchone()
        hourly = [dict(r) for r in c.execute(
            f"SELECT (r.ts-?)/3600 AS hour, sum(r.traffic_bytes) AS bytes {base} GROUP BY hour ORDER BY hour", [s["t0"]] + args)]
        top = [dict(r) for r in c.execute(
            f"SELECT r.cell_id, sum(r.traffic_bytes) AS bytes {base} GROUP BY r.cell_id ORDER BY bytes DESC LIMIT 15", args)]
        return {"total_bytes": total, "day1_bytes": d1, "day2_bytes": total - d1,
                "total_gb": total / config.BYTES_PER_GB, "day1_gb": d1 / config.BYTES_PER_GB,
                "day2_gb": (total - d1) / config.BYTES_PER_GB, "counter_resets": resets, "readings": n,
                "hourly": hourly, "top_cells": top, "t0": s["t0"], "filter": {"site": site, "cell_id": cell_id}}

    @app.get("/api/benchmark")
    def benchmark():
        if not config.BENCH_PATH.exists():
            raise HTTPException(404, "no benchmark yet: run `python run.py benchmark`")
        return json.loads(config.BENCH_PATH.read_text(encoding="utf-8"))

    @app.get("/")
    def index():
        if not (config.STATIC_DIR / "index.html").exists():
            raise HTTPException(503, "console not built: run `cd frontend && npm install && npm run build`")
        return FileResponse(config.STATIC_DIR / "index.html")

    config.STATIC_DIR.mkdir(exist_ok=True)
    app.mount("/static", StaticFiles(directory=str(config.STATIC_DIR)), name="static")
    return app
