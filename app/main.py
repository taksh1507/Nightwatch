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
        c = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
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
        return {"count": len(rows), "sleeping_cells": rows}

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
