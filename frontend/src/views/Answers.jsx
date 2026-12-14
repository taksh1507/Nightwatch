import { fmt } from "../api";
import { Fetch, Table } from "../components";

export default function Answers() {
  return (
    <Fetch path="/api/answers">
      {(a) => (
        <>
          <div className="note">
            {a.mapping_verified ? "" : "Question-to-metric mapping is provisional: verify against the assessment platform. "}
            {a.notes}
          </div>
          <Table
            heads={["Answer", "Calculated value"]}
            rows={Object.entries(a.answers).map(([k, v]) => (
              <tr key={k}><td>{k}</td><td>{v == null ? <span className="muted">pending</span> : JSON.stringify(v)}</td></tr>
            ))}
          />
          {a.change_request && (
            <>
              <h2>Change request (late rows + 3-interval incident rule)</h2>
              <Table heads={["Metric", "Value"]} rows={[
                ["Late rows in file", a.change_request.late_rows_in_file],
                ["New readings (gap fills)", a.change_request.new_readings_filling_gaps],
                ["Late rows replacing/duplicating", a.change_request.late_rows_replacing_or_duplicating],
                ["Traffic GB before → after", `${a.change_request.traffic_gb.before.toFixed(2)} → ${a.change_request.traffic_gb.after.toFixed(2)}`],
                ["Unplanned incidents before", a.change_request.site_incidents_unplanned.before],
                ["…after late rows only (2-interval rule)", a.change_request.site_incidents_unplanned.late_rows_only_2_interval_rule],
                ["…after late rows + 3-interval rule", a.change_request.site_incidents_unplanned.after_late_rows_and_3_interval_rule],
              ].map(([k, v]) => <tr key={k}><td>{k}</td><td>{typeof v === "string" ? v : fmt(v)}</td></tr>)} />
            </>
          )}
          <h2>Supporting counts</h2>
          <Table heads={["Metric", "Value"]} rows={Object.entries(a.supporting).map(([k, v]) => <tr key={k}><td>{k}</td><td>{fmt(v)}</td></tr>)} />
        </>
      )}
    </Fetch>
  );
}
