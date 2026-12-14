import { useMemo, useRef, useState } from "react";
import { fmt, fmtTime } from "../api";
import { Gate, PageHead } from "../components/common/Panel";
import Icon from "../components/common/Icons";
import HeatmapCanvas, { filterRows } from "../components/heatmap/HeatmapCanvas";
import { useHeatmap } from "../hooks/useHeatmap";
import { useApp } from "../state";
import { STATE_COLORS, STATE_NAMES } from "../theme";

export default function Heatmap() {
  const { filters, ist, range, setRange, statusSel, setStatusSel, openCell, drawerCell } = useApp();
  const hm = useHeatmap();
  const [zoom, setZoom] = useState(2);
  const [ov, setOv] = useState({ maint: true, inc: true, sleep: true });
  const box = useRef(null);
  const { data, prep } = hm;
  const rows = useMemo(() => (data ? filterRows(data, filters) : []), [data, filters]);
  const slots = useMemo(() => {
    if (!data) return null;
    if (!range) return [0, data.n_slots];
    const a = Math.max(0, Math.floor((range[0] - data.t0) / data.step));
    const b = Math.min(data.n_slots, Math.max(a + 12, Math.ceil((range[1] - data.t0) / data.step)));
    return [a, b];
  }, [data, range]);
  const preset = !range ? "all" : slots[0] === 0 && slots[1] === 288 ? "d1" : slots[0] === 288 && slots[1] === 576 ? "d2" : "custom";
  const pick = (p) => { if (p === "all") setRange(null); else if (p === "d1") setRange([data.t0, data.t0 + 86400]); else setRange([data.t0 + 86400, data.t0 + 172800]); };
  const fs = () => (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen());
  const scrollBy = (dx) => { const el = box.current?.querySelector(".hm-wrap"); if (el) el.scrollBy({ left: dx, behavior: "smooth" }); };
  return (
    <>
      <PageHead title="Network heatmap">Each row is a cell, each column a 5-minute interval. Hover for details, click an interval to open the cell investigation drawer.</PageHead>
      <Gate r={hm}>{() => (
        <div className="panel" ref={box} style={{ background: "var(--surface)" }}>
          <div className="toolbar">
            <div className="seg" role="group" aria-label="Time range">
              {[["all", "48 h"], ["d1", "Day 1"], ["d2", "Day 2"]].map(([k, t]) => <button key={k} className={preset === k ? "on" : ""} onClick={() => pick(k)}>{t}</button>)}
              {preset === "custom" && <button className="on">Selection</button>}
            </div>
            <div className="seg" role="group" aria-label="Zoom">
              {[[1, "1×"], [2, "2×"], [4, "4×"], [8, "8×"]].map(([k, t]) => <button key={k} className={zoom === k ? "on" : ""} onClick={() => setZoom(k)}>{t}</button>)}
            </div>
            <button className="ibtn" onClick={() => scrollBy(-400)} aria-label="Scroll left"><span style={{ transform: "rotate(180deg)", display: "inline-flex" }}><Icon name="chevron" size={15} /></span></button>
            <button className="ibtn" onClick={() => scrollBy(400)} aria-label="Scroll right"><Icon name="chevron" size={15} /></button>
            {[["maint", "Maintenance"], ["inc", "Incidents"], ["sleep", "Sleeping"]].map(([k, t]) => (
              <button key={k} className={`chip ${ov[k] ? "on" : ""}`} onClick={() => setOv({ ...ov, [k]: !ov[k] })} aria-pressed={ov[k]}>{t}</button>))}
            <div className="grow" style={{ flex: 1 }} />
            <span className="muted small">{rows.length} cells · {fmtTime(data.t0 + slots[0] * data.step, ist)} → {fmtTime(data.t0 + slots[1] * data.step, ist)}</span>
            <button className="ibtn" onClick={fs} title="Fullscreen" aria-label="Fullscreen"><Icon name="expand" size={15} /></button>
          </div>
          <div className="legend" style={{ marginBottom: 10 }}>
            {STATE_NAMES.map((n, i) => (
              <button key={n} className={statusSel === i ? "on" : ""} onClick={() => setStatusSel(statusSel === i ? null : i)} aria-pressed={statusSel === i}><i style={{ background: STATE_COLORS[i] }} />{n}</button>))}
            {statusSel != null && <button onClick={() => setStatusSel(null)}>Clear highlight</button>}
            <span className="muted small" style={{ alignSelf: "center" }}>Overlays: grey-blue band = maintenance window · dark outline = site incident · teal / amber underline = sleeping (high / watchlist)</span>
          </div>
          {rows.length ? (
            <HeatmapCanvas key={`${zoom}-${slots}`} data={data} prep={prep} rows={rows} cw={zoom} ch={3} range={slots} overlays={ov} statusSel={statusSel} ist={ist}
              selectedCell={drawerCell} onSelect={openCell} />
          ) : <div className="state">No cells match the filters.</div>}
          <p className="muted small" style={{ marginBottom: 0 }}>Showing {fmt(rows.length * (slots[1] - slots[0]))} cell-intervals. A time range chosen on a chart (for example by clicking a traffic point) is applied here as “Selection”.</p>
        </div>)}</Gate>
    </>
  );
}
