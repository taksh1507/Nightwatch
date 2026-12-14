import { useMemo, useState } from "react";
import { dur, fmt, fmtTime, gb, useApi } from "../../api";
import { useApp } from "../../state";
import { C } from "../../theme";
import ChartContainer from "../charts/ChartContainer";
import IncidentTimeline from "../charts/IncidentTimeline";
import TimeSeriesChart from "../charts/TimeSeriesChart";
import { Pill, Segmented } from "../common/StatusIndicator";

const TABS = [["traffic", "Traffic"], ["cum", "Counter"], ["prb", "PRB"], ["rrc", "RRC"], ["avail", "Availability"]];

/** Cell investigation content, shared by the drawer and the full-width workspace. `focusTs` centres the zoom window. */
export default function CellDetail({ cellId, focusTs, height = 220, setIncident }) {
  const { ist } = useApp();
  const { data, error, loading } = useApi(`/api/cells/${encodeURIComponent(cellId)}`);
  const [tab, setTab] = useState("traffic");
  const col = useMemo(() => (data ? Object.fromEntries(data.columns.map((c, i) => [c, i])) : {}), [data]);
  const pts = (key, f = (v) => v) => (data ? data.readings.map((r) => [r[col.ts], f(r[col[key]])]) : []);
  const resets = useMemo(() => (data ? data.readings.filter((r) => r[col.is_reset]) : []), [data, col]);
  const marks = useMemo(() => (focusTs ? [{ ts: focusTs, label: "selected" }] : []), [focusTs]);
  const areas = useMemo(() => (data ? data.sleeping.map((s) => ({ from: s.start_ts, to: s.end_ts, label: "sleeping", color: "#E9A23B22" })) : []), [data]);
  const resetAreas = useMemo(() => [], []);
  const series = useMemo(() => {
    if (!data) return [];
    if (tab === "traffic") return [{ name: "Traffic", points: pts("traffic_bytes", (v) => v / 1e6), color: C.accent, type: "bar" }];
    if (tab === "cum") return [{ name: "Cumulative counter", points: pts("dl_bytes_total", (v) => v / 1e9), color: C.primary, area: true }];
    if (tab === "prb") return [{ name: "PRB utilisation", points: pts("prb_pct"), color: C.secondary, area: true }];
    if (tab === "rrc") return [{ name: "RRC connections", points: pts("rrc_conn"), color: C.accent, area: true }];
    return [{ name: "Available seconds", points: pts("avail_sec"), color: C.success, type: "bar" }];
  }, [data, tab]); // eslint-disable-line react-hooks/exhaustive-deps
  const axis = { traffic: { name: "Traffic", unit: "MB / 5 min" }, cum: { name: "Counter", unit: "GB" }, prb: { name: "PRB", unit: "%", max: 100 },
    rrc: { name: "RRC", unit: "connections" }, avail: { name: "Available", unit: "s of 300", max: 300 } }[tab];
  if (loading) return <div className="state">Loading cell…</div>;
  if (error) return <div className="state err">{error}</div>;
  const c = data.cell;
  const total = data.readings.reduce((a, r) => a + r[col.traffic_bytes], 0);
  const down = data.readings.filter((r) => r[col.avail_sec] === 0).length;
  const lanes = ["Cell outage", "Sleeping"];
  const bars = [
    ...data.incidents.map((i) => ({ lane: lanes[0], start: i.start_ts, end: i.end_ts, color: i.planned ? C.accent : C.danger, name: `${i.planned ? "Planned" : "Unplanned"} outage`, detail: `${i.n_intervals} intervals · site incident #${i.incident_id}` })),
    ...data.sleeping.map((s) => ({ lane: lanes[1], start: s.start_ts, end: s.end_ts, color: s.confidence === "high" ? C.accent : C.warning, name: `Sleeping (${s.confidence})`, detail: dur(s.duration_seconds) })),
  ];
  return (
    <>
      <div className="facts">
        <div className="fact"><b>{c.site_id}</b><span>Site</span></div>
        <div className="fact"><b>{c.vendor}</b><span>Vendor</span></div>
        <div className="fact"><b>{c.cluster}</b><span>Cluster</span></div>
        <div className="fact"><b>{gb(total)}</b><span>Traffic (48 h)</span></div>
        <div className="fact"><b>{fmt(data.readings.length)}</b><span>Readings · {fmt(data.missing_intervals)} missing</span></div>
        <div className="fact"><b>{fmt(data.counter_resets)}</b><span>Counter resets · {fmt(down)} down intervals</span></div>
      </div>
      {c.decom_ts && <div className="note">Decommissioned from {fmtTime(c.decom_ts, ist)}; later intervals are not counted as missing.</div>}
      <div className="tabs" role="tablist">
        {TABS.map(([k, t]) => <button key={k} role="tab" className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{t}</button>)}
      </div>
      <ChartContainer title={`${TABS.find((t) => t[0] === tab)[1]} · ${cellId}`} subtitle="Orange bands are sleeping-cell periods; dashed line is the clicked interval" height={height} name={`${cellId}-${tab}`}
        csv={() => ({ header: ["ts_utc", axis.name], rows: series[0].points })}>
        <TimeSeriesChart series={series} axes={[axis]} ist={ist} areas={areas} marks={marks} height={height} legend={false} />
      </ChartContainer>
      <h2 style={{ margin: "14px 0 6px" }}>Outage and sleeping timeline</h2>
      {bars.length ? <IncidentTimeline lanes={lanes} bars={bars} ist={ist} height={120} /> : <div className="muted">No outages or sleeping periods for this cell.</div>}
      <h2 style={{ margin: "14px 0 6px" }}>Cell incidents ({data.incidents.length})</h2>
      {data.incidents.length ? data.incidents.map((i) => (
        <div className="check" key={i.id}>
          <div style={{ flex: 1 }}><Pill kind={i.planned ? "planned" : "unplanned"} /> <b>{fmtTime(i.start_ts, ist)}</b> · {dur(i.end_ts - i.start_ts)} · {i.n_intervals} intervals
            <small>{i.maintenance_ticket ? `Inside maintenance ${i.maintenance_ticket}` : "No maintenance window fully covers it"}</small></div>
          {setIncident && i.incident_id && <button className="btn" onClick={() => setIncident(i.incident_id)}>Site incident #{i.incident_id}</button>}
        </div>)) : <div className="muted">None.</div>}
      <h2 style={{ margin: "14px 0 6px" }}>Counter resets ({resets.length})</h2>
      {resets.length ? resets.map((r) => (
        <div className="check" key={r[col.ts]}><div>{fmtTime(r[col.ts], ist)}<small>Counter fell; traffic for the interval = new counter value ({fmt(r[col.dl_bytes_total])} bytes)</small></div></div>
      )) : <div className="muted">None.</div>}
      {data.sleeping.length > 0 && (
        <>
          <h2 style={{ margin: "14px 0 6px" }}>Sleeping evidence</h2>
          {data.sleeping.map((s) => <div className="check" key={s.id}><div><Pill kind={s.confidence} /> {fmtTime(s.start_ts, ist)} → {fmtTime(s.end_ts, ist)} ({dur(s.duration_seconds)})
            <small>Day 1 {gb(s.day1_traffic_bytes)} · Day 2 {gb(s.day2_traffic_bytes)} in the same window</small></div></div>)}
        </>
      )}
    </>
  );
}
export { Segmented };
