import { useState } from "react";
import { fmt, useApi } from "../api";
import ChartContainer from "../components/charts/ChartContainer";
import ComparisonChart from "../components/charts/ComparisonChart";
import Icon from "../components/common/Icons";
import { Gate, PageHead, Panel } from "../components/common/Panel";
import { Pill } from "../components/common/StatusIndicator";
import { C } from "../theme";

const Q = (a, s, cr) => [
  ["A1", "Clean readings", "Rows kept after de-duplication (highest ingest sequence wins) and validation.", a.A1, "readings", `Before the late rows; ${fmt(cr.clean_readings.after)} after them. ${fmt(s.duplicate_rows)} duplicate rows removed.`, "pre"],
  ["A2", "Total traffic", "Sum of per-interval delta traffic over all cells (reset = current value, first reading 0), in GB (10⁹ bytes).", a.A2, "GB", `${fmt(cr.traffic_gb.before, 2)} GB before the late rows.`, "pre"],
  ["A3", "Unplanned incidents", "Merged site incidents with ≥ 2 consecutive down intervals (original rule) not fully inside a maintenance window.", a.A3, "incidents", "Rules R4, R5, R6.", "pre"],
  ["A4", "Mean PRB utilisation", "Mean of vendor-normalised PRB % (CHARLIE ratio × 100), nulls excluded. A mean, not a median.", a.A4, "%", "Rule R7.", "pre"],
  ["A5", "Sleeping cells", "High-confidence suspects: counter frozen ≥ 60 min with Day 1 baseline, full availability and RRC drop.", a.A5, "cell ids", "Wrong guesses cost marks, so only the high tier is listed.", "pre"],
  ["A6", "Total traffic after change", "Total traffic after the 96 late rows were applied (highest ingest sequence wins).", a.A6, "GB", `${fmt(cr.traffic_gb.before, 2)} → ${fmt(cr.traffic_gb.after, 2)} GB.`, "post"],
  ["A7", "Unplanned incidents after change", "Unplanned site incidents after the late rows and the stricter rule of 3 consecutive down intervals.", a.A7, "incidents", `${cr.site_incidents_unplanned.before} → ${cr.site_incidents_unplanned.after_late_rows_and_3_interval_rule}.`, "post"],
];

function Copy({ text }) {
  const [ok, setOk] = useState(false);
  return (
    <button className="btn" onClick={() => { navigator.clipboard?.writeText(String(text)); setOk(true); setTimeout(() => setOk(false), 1500); }}>
      <Icon name={ok ? "check" : "copy"} size={13} />{ok ? "Copied" : "Copy"}
    </button>
  );
}

export default function Answers() {
  const r = useApi("/api/answers");
  return (
    <>
      <PageHead title="Assessment answers">All values are calculated from the processed database. Submission to the assessment platform is done by hand; this page does not know whether an answer has been submitted.</PageHead>
      <Gate r={r}>{(d) => {
        const sum = d.supporting, cr = d.change_request;
        const list = Q(d.answers, sum, cr || { clean_readings: {}, traffic_gb: {}, site_incidents_unplanned: {} });
        return (
          <>
            {!cr && <div className="note">The change request has not been applied; A6 and A7 are pending.</div>}
            <div className="grid">
              <div className="s8"><Panel title="Answers" subtitle={`Status: ${d.status.replaceAll("_", " ")} · business-rule mapping ${d.mapping_verified ? "verified" : "unverified"}`}>
                {list.map(([id, title, desc, val, unit, extra, phase]) => {
                  const pending = val == null;
                  return (
                    <div className="ans" key={id}>
                      <div className="q">{id}</div>
                      <div><b>{title}</b><div className="muted">{desc}</div></div>
                      <div className="val">{pending ? "pending" : typeof val === "string" ? <span style={{ fontSize: 15 }}>{val}</span> : fmt(val, id === "A2" || id === "A6" || id === "A4" ? 2 : 0)}<div className="muted small" style={{ fontWeight: 500 }}>{unit}</div></div>
                      <div className="meta">
                        <Pill kind={pending ? "pending" : "verified"}>{pending ? "Pending" : "Calculated · mapping verified"}</Pill>
                        <Pill kind="calc">{phase === "pre" ? "Original dataset" : "After change request"}</Pill>
                        <span className="muted small">{extra}</span>
                        {!pending && <Copy text={val} />}
                      </div>
                    </div>);
                })}
              </Panel></div>
              <div className="s4" style={{ display: "grid", gap: 14, alignContent: "start" }}>
                {cr && <ChartContainer title="Before vs after the change" subtitle="Unplanned incidents and cell incidents" height={200} name="answers-change">
                  <ComparisonChart categories={["Unplanned site", "Cell incidents"]} height={200}
                    series={[{ name: "Before", data: [cr.site_incidents_unplanned.before, cr.cell_incidents.before], color: C.missing }, { name: "After", data: [cr.site_incidents_unplanned.after_late_rows_and_3_interval_rule, cr.cell_incidents.after], color: C.accent }]} /></ChartContainer>}
                {cr && <Panel title="Change impact">
                  <table><tbody>
                    <tr><td>Late rows</td><td className="num">{cr.late_rows_in_file}</td></tr>
                    <tr><td>New readings filling gaps</td><td className="num">{cr.new_readings_filling_gaps}</td></tr>
                    <tr><td>Replacing / duplicating</td><td className="num">{cr.late_rows_replacing_or_duplicating}</td></tr>
                    <tr><td>Traffic Δ</td><td className="num">{fmt(cr.traffic_gb.after - cr.traffic_gb.before, 2)} GB ({fmt((100 * (cr.traffic_gb.after - cr.traffic_gb.before)) / cr.traffic_gb.before, 4)} %)</td></tr>
                    <tr><td>Unplanned incidents (late rows only, 2-interval rule)</td><td className="num">{cr.site_incidents_unplanned.late_rows_only_2_interval_rule}</td></tr>
                    <tr><td>Rule</td><td className="num">{cr.min_incident_intervals_before} → {cr.min_incident_intervals_after} intervals</td></tr>
                    <tr><td>Clean readings</td><td className="num">{fmt(cr.clean_readings.before)} → {fmt(cr.clean_readings.after)}</td></tr>
                  </tbody></table>
                </Panel>}
              </div>
            </div>
          </>);
      }}</Gate>
    </>
  );
}
