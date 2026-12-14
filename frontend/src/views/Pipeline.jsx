import { fmt } from "../api";
import { Card, Fetch, Table } from "../components";

export default function Pipeline() {
  return (
    <Fetch path="/api/summary">
      {(s) => {
        const i = s.ingest;
        return (
          <>
            <div className="cards">
              <Card k="Last ingest workers" v={i.workers} s={`batch size ${i.batch_size}`} />
              <Card k="Elapsed" v={`${i.elapsed_seconds} s`} s={`${fmt(i.rows_per_second)} rows/s`} />
              <Card k="Raw → clean" v={`${fmt(i.raw_rows)} → ${fmt(i.clean_rows)}`} s={`${fmt(i.duplicate_rows)} duplicates, ${fmt(i.rejected_rows)} rejected`} />
              <Card k="Accounting check" v={i.accounting_ok ? "OK" : "FAIL"} s="raw = rejected + clean + duplicates" cls={i.accounting_ok ? "good" : "bad"} />
            </div>
            <h2>Worker benchmark</h2>
            <Fetch path="/api/benchmark" optional>
              {(b) =>
                !b ? (
                  <div className="note">No benchmark recorded yet. Run <code>py -3 run.py benchmark</code>.</div>
                ) : (
                  <>
                    <Table
                      heads={["Workers", "Median runtime", "Runs (s)", "Rows processed", "Rows/sec (median)", "Speedup"]}
                      rows={Object.entries(b.results).map(([w, r]) => (
                        <tr key={w}><td>{w}</td><td>{r.median_seconds}s</td><td>{r.elapsed_seconds.join(", ")}</td><td>{fmt(r.raw_rows)}</td><td>{fmt(r.median_rows_per_second)}</td><td>{b.speedup_vs_first[w]}×</td></tr>
                      ))}
                    />
                    <p className={b.identical_outputs ? "good" : "bad"}>
                      Determinism check: {b.identical_outputs ? "identical clean readings and analytics for all worker counts" : "OUTPUTS DIFFER"}
                    </p>
                    <p className="muted">{b.note}</p>
                  </>
                )
              }
            </Fetch>
          </>
        );
      }}
    </Fetch>
  );
}
