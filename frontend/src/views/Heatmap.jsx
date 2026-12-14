import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { fmtTime, IstContext, STATE_COLORS, STATE_NAMES, useApi } from "../api";
import CellPanel from "./CellPanel";

const CW = 2; // px per 5-minute interval
const CH = 3; // px per cell row
const RGB = STATE_COLORS.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));

function groupBy(list, key) {
  const m = {};
  list.forEach((x) => (m[x[key]] ||= []).push(x));
  return m;
}

export default function Heatmap() {
  const { data, error, loading } = useApi("/api/heatmap");
  const ist = useContext(IstContext);
  const [q, setQ] = useState("");
  const [vendor, setVendor] = useState("");
  const [cluster, setCluster] = useState("");
  const [ov, setOv] = useState({ maint: true, inc: true, sleep: true });
  const [tip, setTip] = useState(null);
  const [selected, setSelected] = useState(null);
  const canvas = useRef(null);

  const prep = useMemo(() => {
    if (!data) return null;
    const raw = Uint8Array.from(atob(data.states), (c) => c.charCodeAt(0)); // 1 byte per cell-interval
    return {
      raw,
      maint: groupBy(data.maintenance, "site_id"),
      inc: groupBy(data.incidents, "site_id"),
      sleep: groupBy(data.sleeping, "cell_id"),
      vendors: [...new Set(data.cells.map((c) => c.vendor))].sort(),
      clusters: [...new Set(data.cells.map((c) => c.cluster))].sort(),
    };
  }, [data]);

  const rows = useMemo(() => {
    if (!data) return [];
    const needle = q.trim().toLowerCase();
    return data.cells
      .map((cell, index) => ({ cell, index }))
      .filter(({ cell }) =>
        (!needle || cell.id.toLowerCase().includes(needle) || cell.site.toLowerCase().includes(needle)) &&
        (!vendor || cell.vendor === vendor) && (!cluster || cell.cluster === cluster));
  }, [data, q, vendor, cluster]);

  useEffect(() => {
    if (!data || !canvas.current) return;
    const n = data.n_slots;
    const cv = canvas.current;
    cv.width = n * CW;
    cv.height = Math.max(1, rows.length * CH);
    const g = cv.getContext("2d");
    const img = g.createImageData(cv.width, cv.height);
    rows.forEach(({ index }, r) => {
      for (let s = 0; s < n; s++) {
        const col = RGB[prep.raw[index * n + s]];
        for (let dy = 0; dy < CH - 1; dy++)
          for (let dx = 0; dx < CW; dx++) {
            const p = ((r * CH + dy) * cv.width + s * CW + dx) * 4;
            img.data[p] = col[0]; img.data[p + 1] = col[1]; img.data[p + 2] = col[2]; img.data[p + 3] = 255;
          }
      }
    });
    g.putImageData(img, 0, 0);
    g.fillStyle = "#ffffff44";                      // Day 1 | Day 2 divider (288 intervals per day)
    g.fillRect(288 * CW, 0, 1, cv.height);
    const X = (ts) => ((ts - data.t0) / data.step) * CW;
    rows.forEach(({ cell }, r) => {
      if (ov.maint) (prep.maint[cell.site] || []).forEach((m) => { g.fillStyle = "#3b9eff55"; g.fillRect(X(m.start_utc), r * CH, X(m.end_utc) - X(m.start_utc), CH); });
      if (ov.inc) (prep.inc[cell.site] || []).forEach((m) => { g.strokeStyle = "#fff"; g.lineWidth = 1; g.strokeRect(X(m.start_ts) + 0.5, r * CH + 0.5, Math.max(1, X(m.end_ts) - X(m.start_ts) - 1), CH - 1); });
      if (ov.sleep) (prep.sleep[cell.id] || []).forEach((m) => { g.fillStyle = m.confidence === "high" ? "#00e5ff" : "#ffd54a"; g.fillRect(X(m.start_ts), r * CH + CH - 1, Math.max(2, X(m.end_ts) - X(m.start_ts)), 1); });
    });
  }, [data, prep, rows, ov]);

  if (loading) return <div className="muted">Loading heatmap…</div>;
  if (error) return <div className="err">Could not load: {error}</div>;

  const locate = (e) => {
    const b = canvas.current.getBoundingClientRect();
    const r = Math.floor(((e.clientY - b.top) * canvas.current.height) / b.height / CH);
    const s = Math.floor(((e.clientX - b.left) * canvas.current.width) / b.width / CW);
    return r >= 0 && r < rows.length && s >= 0 && s < data.n_slots ? { row: rows[r], s } : null;
  };
  const onMove = (e) => {
    const L = locate(e);
    if (!L) return setTip(null);
    const state = prep.raw[L.row.index * data.n_slots + L.s];
    setTip({ x: e.clientX + 14, y: e.clientY + 14, cell: L.row.cell, ts: data.t0 + L.s * data.step, state });
  };
  const toggle = (k) => (e) => setOv({ ...ov, [k]: e.target.checked });

  return (
    <>
      <div className="toolbar">
        <input placeholder="Filter site or cell id…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={vendor} onChange={(e) => setVendor(e.target.value)}>
          <option value="">All vendors</option>{prep.vendors.map((v) => <option key={v}>{v}</option>)}
        </select>
        <select value={cluster} onChange={(e) => setCluster(e.target.value)}>
          <option value="">All clusters</option>{prep.clusters.map((v) => <option key={v}>{v}</option>)}
        </select>
        <label><input type="checkbox" checked={ov.maint} onChange={toggle("maint")} /> Maintenance</label>
        <label><input type="checkbox" checked={ov.inc} onChange={toggle("inc")} /> Incidents</label>
        <label><input type="checkbox" checked={ov.sleep} onChange={toggle("sleep")} /> Sleeping</label>
        <span className="muted">{rows.length} cells × {data.n_slots} intervals</span>
      </div>
      <div className="legend">
        {STATE_NAMES.map((n, i) => <span key={n}><i style={{ background: STATE_COLORS[i] }} />{n}</span>)}
        <span><i style={{ background: "#3b9eff55", border: "1px solid #3b9eff" }} />Maintenance window</span>
        <span><i style={{ border: "2px solid #fff" }} />Site incident</span>
        <span><i style={{ background: "#00e5ff" }} />Sleeping (high)</span>
        <span><i style={{ background: "#ffd54a" }} />Sleeping (watch)</span>
      </div>
      <div className="hm-wrap">
        <div className="ruler" style={{ width: data.n_slots * CW }}>
          {Array.from({ length: Math.ceil(data.n_slots / 72) }, (_, k) => (
            <span key={k} className={k * 72 === 288 ? "day" : ""} style={{ left: k * 72 * CW }}>
              {fmtTime(data.t0 + k * 72 * data.step, ist).slice(5, 16)}
            </span>
          ))}
        </div>
        <canvas ref={canvas} onMouseMove={onMove} onMouseLeave={() => setTip(null)}
          onClick={(e) => { const L = locate(e); if (L) setSelected(L.row.cell.id); }} />
      </div>
      {tip && (
        <div className="tip" style={{ display: "block", left: tip.x, top: tip.y }}>
          <b>{tip.cell.id}</b> · site {tip.cell.site} · {tip.cell.vendor}<br />
          {fmtTime(tip.ts, ist)}<br />{STATE_NAMES[tip.state]}
        </div>
      )}
      {selected && <CellPanel cellId={selected} t0={data.t0} step={data.step} n={data.n_slots} />}
    </>
  );
}
