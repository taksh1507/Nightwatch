import { useMemo } from "react";
import { dur, fmt, fmtTime, useApi } from "../../api";
import { useApp } from "../../state";
import { C } from "../../theme";
import ChartContainer from "../charts/ChartContainer";
import IncidentTimeline from "../charts/IncidentTimeline";
import { Pill } from "../common/StatusIndicator";
import Drawer from "./Drawer";

export default function IncidentDrawer({ id, onClose }) {
  const { ist, setDrawerCell, setDrawerIncident } = useApp();
  const { data, error, loading } = useApi(`/api/incidents/${id}`);
  const parts = useMemo(() => {
    if (!data) return null;
    const { incident: inc, cell_incidents: ci, maintenance: m } = data;
    const lanes = ["Site incident", ...[...new Set(ci.map((x) => x.cell_id))]];
    const win = m.filter((w) => w.start_utc < inc.end_ts + 6 * 3600 && w.end_utc > inc.start_ts - 6 * 3600);
    const bars = [
      { lane: lanes[0], start: inc.start_ts, end: inc.end_ts, color: inc.classification === "planned" ? C.accent : C.danger, name: `Site incident #${inc.incident_id}`, detail: `${inc.classification} · ${dur(inc.duration_seconds)}` },
      ...ci.map((x) => ({ lane: x.cell_id, start: x.start_ts, end: x.end_ts, color: x.planned ? C.accent : C.danger, name: x.cell_id, detail: `${x.n_intervals} intervals` })),
      ...win.map((w) => ({ lane: lanes[0], start: w.start_utc, end: w.end_utc, color: C.secondary, kind: "window", name: `Maintenance ${w.ticket}`, detail: w.activity })),
    ];
    return { lanes, bars, win };
  }, [data]);
  if (loading) return <Drawer title={`Incident #${id}`} onClose={onClose}><div className="state">Loading…</div></Drawer>;
  if (error) return <Drawer title={`Incident #${id}`} onClose={onClose}><div className="state err">{error}</div></Drawer>;
  const { incident: inc, cell_incidents: ci } = data;
  const ticket = inc.maintenance_ticket;
  return (
    <Drawer title={`Site incident #${inc.incident_id}`} subtitle={`Site ${inc.site_id}`} wide onClose={onClose}>
      <p style={{ margin: "0 0 8px" }}><Pill kind={inc.classification} /> <b>{dur(inc.duration_seconds)}</b> · {inc.affected_cells.length} cell{inc.affected_cells.length === 1 ? "" : "s"}</p>
      <div className="facts">
        <div className="fact"><b style={{ fontSize: 13 }}>{fmtTime(inc.start_ts, ist)}</b><span>Start (inclusive)</span></div>
        <div className="fact"><b style={{ fontSize: 13 }}>{fmtTime(inc.end_ts, ist)}</b><span>End (exclusive)</span></div>
        <div className="fact"><b>{fmt(inc.duration_seconds / 300)}</b><span>5-min intervals</span></div>
      </div>
      <div className={`note ${inc.classification === "planned" ? "info" : ""}`}><b>Why {inc.classification}?</b> {inc.reason}
        {ticket && <> Maintenance ticket <b>{ticket}</b>.</>}</div>
      <ChartContainer title="Outage and maintenance overlap" subtitle="Intervals are half-open [start, end). Dashed band = maintenance window for this site (converted IST → UTC)" height={parts.lanes.length * 34 + 70}>
        <IncidentTimeline lanes={parts.lanes} bars={parts.bars} ist={ist} />
      </ChartContainer>
      <h2 style={{ margin: "14px 0 6px" }}>Affected cells</h2>
      {ci.map((x) => (
        <div className="check" key={x.id}>
          <div style={{ flex: 1 }}><b>{x.cell_id}</b> · {fmtTime(x.start_ts, ist)} → {fmtTime(x.end_ts, ist)}<small>{x.n_intervals} consecutive down intervals · {x.planned ? `inside ${x.maintenance_ticket}` : "not fully inside a maintenance window"}</small></div>
          <button className="btn" onClick={() => { setDrawerIncident(null); setDrawerCell(x.cell_id); }}>Investigate</button>
        </div>))}
      <h2 style={{ margin: "14px 0 6px" }}>Maintenance windows at {inc.site_id}</h2>
      {parts.win.length ? parts.win.map((w) => (
        <div className="check" key={w.ticket}><div><b>{w.ticket}</b> {w.activity}<small>{fmtTime(w.start_utc, ist)} → {fmtTime(w.end_utc, ist)}
          {inc.start_ts >= w.start_utc && inc.end_ts <= w.end_utc ? " · fully contains this incident" : " · does not fully contain this incident"}</small></div></div>
      )) : <div className="muted">No maintenance window near this incident.</div>}
    </Drawer>
  );
}
