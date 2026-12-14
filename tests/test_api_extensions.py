"""New read-only analytical endpoints used by the redesigned console."""
from fastapi.testclient import TestClient

from app.analytics import analyze
from app.main import create_app
from app.pipeline import ingest
from tests.helpers import row, write_dataset


def _client(tmp_path):
    rows = [row(i + 1, i, "A-1", 100 * i if i != 6 else 50, avail=0 if i in (2, 3, 4) else 300) for i in range(8)]
    rows += [row(100 + i, i, "A-2", 10 * i, prb="0.5", rrc=4) for i in range(8)]
    write_dataset(tmp_path, rows)
    ingest(tmp_path, tmp_path / "t.db", workers=0)
    analyze(tmp_path / "t.db")
    return TestClient(create_app(tmp_path / "t.db"))


def test_timeseries_totals_match_traffic_endpoint_and_filters_apply(tmp_path):
    c = _client(tmp_path)
    ts = c.get("/api/timeseries?bucket=300").json()
    tr = c.get("/api/traffic").json()
    assert sum(ts["traffic_bytes"]) == tr["total_bytes"] and sum(ts["rrc_n"]) == 16 and len(ts["ts"]) == 8
    assert sum(ts["down"]) == 3 and sum(ts["resets"]) == 1
    one = c.get("/api/timeseries?bucket=900&cell_id=A-2").json()
    assert sum(one["traffic_bytes"]) == 70 and sum(one["rrc_n"]) == 8 and one["filter"]["cell_id"] == "A-2"
    assert set(c.get("/api/timeseries").json()["prb_by_vendor"]) == {"ALPHA", "CHARLIE"}
    assert abs(one["prb_mean"][0] - 50.0) < 1e-9                      # CHARLIE 0.5 ratio -> 50 %


def test_concurrent_requests_all_succeed(tmp_path):
    """Regression: the UI fires a dozen requests at once; the per-request connection must work across worker threads."""
    from concurrent.futures import ThreadPoolExecutor
    c = _client(tmp_path)
    paths = ["/api/summary", "/api/heatmap", "/api/timeseries?bucket=900", "/api/incidents", "/api/sleeping-cells",
             "/api/counter-resets"] * 8
    with ThreadPoolExecutor(16) as ex:
        codes = list(ex.map(lambda p: c.get(p).status_code, paths))
    assert codes == [200] * len(paths)


def test_timeseries_rejects_bucket_not_multiple_of_five_minutes(tmp_path):
    assert _client(tmp_path).get("/api/timeseries?bucket=400").status_code == 422


def test_counter_resets_report_previous_and_current_counter(tmp_path):
    r = _client(tmp_path).get("/api/counter-resets").json()
    assert r["count"] == 1
    x = r["resets"][0]
    assert x["cell_id"] == "A-1" and x["previous_counter"] == 500 and x["current_counter"] == 50


def test_incident_detail_returns_cell_incidents_and_maintenance(tmp_path):
    c = _client(tmp_path)
    listed = c.get("/api/incidents").json()["incidents"][0]
    d = c.get(f"/api/incidents/{listed['incident_id']}").json()
    assert d["incident"]["site_id"] == "S1" and d["cell_incidents"][0]["cell_id"] == "A-1"
    assert d["cell_incidents"][0]["n_intervals"] == 3 and d["maintenance"] == []
    assert c.get("/api/incidents/9999").status_code == 404


def test_cell_incident_list_with_classification_and_site_filter(tmp_path):
    c = _client(tmp_path)
    r = c.get("/api/cell-incidents").json()
    assert r["count"] == 1 and r["cell_incidents"][0]["classification"] == "unplanned"
    assert c.get("/api/cell-incidents?site=NOPE").json()["count"] == 0


def test_sleeping_endpoint_exposes_detector_criteria(tmp_path):
    crit = _client(tmp_path).get("/api/sleeping-cells").json()["criteria"]
    assert crit["high_min_slots"] == 12 and crit["slot_seconds"] == 300
