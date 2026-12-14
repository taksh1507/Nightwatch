import { useMemo } from "react";
import { dur, fmt, fmtTime, gb, useApi } from "../../api";
import { useApp } from "../../state";
import { C } from "../../theme";
import ChartContainer from "../charts/ChartContainer";
import TimeSeriesChart from "../charts/TimeSeriesChart";
import Icon from "../common/Icons";
import { Pill } from "../common/StatusIndicator";
import Drawer from "./Drawer";

/** Rule-based evidence checklist for one sleeping-cell period. Each row is pass/fail against the detector's thresholds. */
export function evidenceChecks(item, crit) {
  const e = item.evidence || {};
  const high = (item.confidence || item.tier) === "high";
  const T = (k) => crit[k];
  return [
    { label: "Frozen duration", rule: `≥ ${(T("high_min_slots") * 300) / 60} min for high (≥ ${(T("low_min_slots") * 300) / 60} min for watchlist)`, value: dur(item.duration_seconds), pass: item.duration_seconds >= T("high_min_slots") * 300 },
    { label: "Historical volume (Day 1, same window)", rule: `≥ ${fmt(T("high_day1_bytes_per_interval") / 1e6)} MB per interval`, value: `${fmt((e.day1_bytes_per_interval || 0) / 1e6, 1)} MB`, pass: (e.day1_bytes_per_interval || 0) >= T("high_day1_bytes_per_interval") },
    { label: "Day 1 active fraction", rule: `≥ ${T("high_day1_active_frac")}`, value: fmt(e.day1_active_fraction, 3), pass: (e.day1_active_fraction || 0) >= T("high_day1_active_frac") },
    { label: "Baseline coverage", rule: `≥ ${T("min_day1_coverage")} of the Day 1 window has readings`, value: fmt(e.day1_coverage, 3), pass: (e.day1_coverage || 0) >= T("min_day1_coverage") },
    { label: "Availability during freeze", rule: "full 300 s every interval", value: `${fmt(e.avail_mean_sec, 1)} s mean`, pass: !!e.full_availability },
    { label: "RRC reduction", rule: `Day 2 RRC ≤ ${T("high_rrc_ratio") * 100} % of Day 1`, value: e.rrc_day1_mean == null ? "no RRC data" : `${fmt(e.rrc_day2_mean, 2)} vs ${fmt(e.rrc_day1_mean, 2)}`, pass: !!e.rrc_drop },
    { label: "Maintenance exclusion", rule: "freeze is not an outage or planned window", value: "Counter frozen while the cell reported availability > 0", pass: true },
  ].map((c) => ({ ...c, high }));
}

export function CheckList({ checks }) {
  return checks.map((c) => (
    <div className="check" key={c.label}>
      <span className={`ico ${c.pass ? "pass" : "fail"}`}><Icon name={c.pass ? "check" : "close"} size={12} stroke={2.4} /></span>
      <div style={{ flex: 1 }}><b>{c.label}</b> <span className={c.pass ? "good" : "bad"}>{c.value}</span><small>Rule: {c.rule}</small></div>
    </div>
  ));
}

export default function SleepingDrawer({ item, onClose }) {
  const { ist, navigate, setDrawerSleep } = useApp();
  const { data } = useApi(`/api/cells/${encodeURIComponent(item.cell_id)}`);
  const { data: all } = useApi("/api/sleeping-cells");
  const crit = all?.criteria;
  const col = useMemo(() => (data ? Object.fromEntries(data.columns.map((c, i) => [c, i])) : {}), [data]);
  const e = item.evidence || {};
  const day = 86400;
  const view = useMemo(() => {
    if (!data) return null;
    const t = (r) => r[col.ts];
    const w0 = item.start_ts, w1 = item.end_ts;
    const pad = 3 * 3600;
    const inWin = data.readings.filter((r) => t(r) >= w0 - pad && t(r) <= w1 + pad);
    const base = data.readings.filter((r) => t(r) >= w0 - day - pad && t(r) <= w1 - day + pad);
    return {
      day2Traffic: inWin.map((r) => [t(r), r[col.traffic_bytes] / 1e6]),
      day1Traffic: base.map((r) => [t(r) + day, r[col.traffic_bytes] / 1e6]),   // Day 1 shifted by 24 h onto the Day 2 axis
      counter: inWin.map((r) => [t(r), r[col.dl_bytes_total] / 1e9]),
      rrc2: inWin.map((r) => [t(r), r[col.rrc_conn]]),
      rrc1: base.map((r) => [t(r) + day, r[col.rrc_conn]]),
      avail: inWin.map((r) => [t(r), r[col.avail_sec]]),
    };
  }, [data, col, item]);
  const area = useMemo(() => [{ from: item.start_ts, to: item.end_ts, label: "frozen", color: "#E9A23B33" }], [item]);
  const ax = (name, unit, extra) => [{ name, unit, ...extra }];
  return (
    <Drawer title={`Sleeping cell ${item.cell_id}`} wide onClose={onClose}
      subtitle={`Site ${item.site_id} · ${fmtTime(item.start_ts, ist)} → ${fmtTime(item.end_ts, ist)}`}
      actions={<button className="btn" onClick={() => { setDrawerSleep(null); navigate("cell", { cell: item.cell_id }); }}>Open workspace</button>}>
      <p style={{ margin: "0 0 8px" }}><Pill kind={item.confidence}>{item.confidence === "high" ? "High-confidence suspect" : "Watchlist"}</Pill> frozen for <b>{dur(item.duration_seconds)}</b> ({fmt(item.duration_seconds / 300)} intervals) while the cell reported availability.</p>
      <div className="facts">
        <div className="fact"><b>{gb(item.day1_traffic_bytes)}</b><span>Day 1 traffic, same window</span></div>
        <div className="fact"><b>{gb(item.day2_traffic_bytes)}</b><span>Day 2 traffic (frozen)</span></div>
        <div className="fact"><b>{e.rrc_day1_mean == null ? "–" : `${fmt(e.rrc_day2_mean, 1)} / ${fmt(e.rrc_day1_mean, 1)}`}</b><span>RRC Day 2 / Day 1 mean</span></div>
      </div>
      <h2 style={{ margin: "12px 0 6px" }}>Evidence checklist</h2>
      {crit ? <CheckList checks={evidenceChecks(item, crit)} /> : <div className="muted">Loading criteria…</div>}
      <div style={{ display: "grid", gap: 12, marginTop: 14 }}>
        <ChartContainer title="Traffic: Day 2 vs Day 1 (same time of day)" subtitle="Day 1 is shifted forward 24 h to line up" height={190} loading={!view} name={`${item.cell_id}-traffic-compare`}
          csv={() => ({ header: ["ts_utc", "day2_mb"], rows: view.day2Traffic })}>
          {view && <TimeSeriesChart ist={ist} areas={area} height={190} slider={false} axes={ax("Traffic", "MB / 5 min")}
            series={[{ name: "Day 1 (baseline)", points: view.day1Traffic, color: C.secondary, type: "bar" }, { name: "Day 2", points: view.day2Traffic, color: C.danger, type: "bar" }]} />}
        </ChartContainer>
        <ChartContainer title="Cumulative counter" subtitle="A flat line = the counter stopped increasing" height={170} loading={!view}>
          {view && <TimeSeriesChart ist={ist} areas={area} height={170} slider={false} legend={false} axes={ax("Counter", "GB")}
            series={[{ name: "dl_bytes_total", points: view.counter, color: C.primary }]} />}
        </ChartContainer>
        <ChartContainer title="RRC connections: Day 2 vs Day 1" height={170} loading={!view}>
          {view && <TimeSeriesChart ist={ist} areas={area} height={170} slider={false} axes={ax("RRC", "connections")}
            series={[{ name: "Day 1", points: view.rrc1, color: C.secondary }, { name: "Day 2", points: view.rrc2, color: C.accent }]} />}
        </ChartContainer>
        <ChartContainer title="Availability timeline" subtitle="Seconds available in each 300 s interval" height={150} loading={!view}>
          {view && <TimeSeriesChart ist={ist} areas={area} height={150} slider={false} legend={false} axes={ax("Available", "s", { max: 300 })}
            series={[{ name: "Available seconds", points: view.avail, color: C.success, type: "bar" }]} />}
        </ChartContainer>
      </div>
      <p className="muted small">Tiers are rule-based (no probability is computed). The high tier requires every check above to pass; the watchlist applies the relaxed thresholds.</p>
    </Drawer>
  );
}
