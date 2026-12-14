"""End-to-end: build a small DB, then hit the real REST endpoints and the static console."""
from fastapi.testclient import TestClient

from app.analytics import analyze
from app.main import create_app
from app.pipeline import ingest
from tests.helpers import row, write_dataset


def _client(tmp_path):
    rows = [row(i + 1, i, "A-1", 100 * i, avail=0 if i in (3, 4) else 300) for i in range(8)]
    rows += [row(100 + i, i, "A-2", 10 * i, prb="0.5") for i in range(8)]
    write_dataset(tmp_path, rows, maint=["ticket,site_id,activity,start_ist,end_ist",
                                         "T1,S1,Upgrade,2026-12-07 05:30,2026-12-07 06:30"])
    ingest(tmp_path, tmp_path / "t.db", workers=2, batch_size=4)
    analyze(tmp_path / "t.db")
    return TestClient(create_app(tmp_path / "t.db"))


def test_endpoints(tmp_path):
    c = _client(tmp_path)
    assert c.get("/api/health").json()["clean_rows"] == 16
    s = c.get("/api/summary").json()
    assert s["clean_rows"] == 16 and s["site_incidents"] == 1
    inc = c.get("/api/incidents?classification=planned").json()
    assert inc["count"] == 1 and inc["incidents"][0]["maintenance_ticket"] == "T1"   # 05:30 IST == 00:00 UTC
    assert c.get("/api/incidents?classification=bogus").status_code == 422
    assert c.get("/api/answers").json()["answers"]["A1"] == 16
    h = c.get("/api/heatmap").json()
    assert len(h["cells"]) == 2 and h["n_slots"] == 8 and len(h["states"]) > 0
    d = c.get("/api/cells/A-1").json()
    assert d["cell"]["site_id"] == "S1" and len(d["readings"]) == 8 and d["incidents"][0]["planned"] == 1
    assert c.get("/api/cells/NOPE").status_code == 404
    allt = c.get("/api/traffic").json()
    assert allt["total_bytes"] == 700 + 70 and allt["counter_resets"] == 0         # A-1: 0..700 step 100; A-2: 0..70 step 10
    one = c.get("/api/traffic?cell_id=A-2").json()                                 # filtered totals follow the filter
    assert one["total_bytes"] == 70 and one["readings"] == 8 and sum(h["bytes"] for h in one["hourly"]) == 70
    assert c.get("/api/traffic?site=S1").json()["total_bytes"] == 770
    assert c.get("/api/sleeping-cells").status_code == 200
    page = c.get("/").text
    assert "Nightwatch" in page and 'id="root"' in page                      # React mount point
    asset = page.split('src="')[1].split('"')[0]                             # built bundle referenced by index.html
    assert c.get(asset).status_code == 200


def test_missing_frontend_build_gives_actionable_message(tmp_path, monkeypatch):
    from app import config
    monkeypatch.setattr(config, "STATIC_DIR", tmp_path / "no_static")
    c = TestClient(create_app(tmp_path / "x.db"))
    r = c.get("/")
    assert r.status_code == 503 and "npm run build" in r.text


def test_missing_db_gives_503_not_stack_trace(tmp_path):
    c = TestClient(create_app(tmp_path / "none.db"))
    r = c.get("/api/summary")
    assert r.status_code == 503 and "Traceback" not in r.text
