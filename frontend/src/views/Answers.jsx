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
          <h2>Supporting counts</h2>
          <Table heads={["Metric", "Value"]} rows={Object.entries(a.supporting).map(([k, v]) => <tr key={k}><td>{k}</td><td>{fmt(v)}</td></tr>)} />
        </>
      )}
    </Fetch>
  );
}
