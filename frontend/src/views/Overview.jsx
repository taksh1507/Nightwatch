import { fmt, gb } from "../api";
import { Card, Fetch, Table } from "../components";

export default function Overview() {
  return (
    <Fetch path="/api/summary">
      {(s) => (
        <>
          <Fetch path="/api/answers" optional>
            {(a) => {
              const c = a && a.change_request;
              return c ? (
                <div className="note">
                  Figures include the change request: {fmt(c.late_rows_in_file)} late rows (R1 still applies) and incidents now need{" "}
                  {c.min_incident_intervals_after} consecutive down intervals. Before the change: total traffic{" "}
                  {c.traffic_gb.before.toFixed(2)} GB, {c.site_incidents_unplanned.before} unplanned incidents.
                </div>
              ) : null;
            }}
          </Fetch>
          <div className="cards">
            <Card k="Cells / Sites" v={`${s.cells} / ${s.sites}`} s={`${s.decommissioned_cells} decommissioned`} />
            <Card k="Clean readings" v={fmt(s.clean_rows)} s={`of ${fmt(s.raw_rows)} raw`} />
            <Card k="Total traffic" v={gb(s.total_traffic_bytes)} s={`Day 1 ${gb(s.day1_traffic_gb * 1e9)} · Day 2 ${gb(s.day2_traffic_gb * 1e9)}`} />
            <Card k="Mean PRB" v={`${fmt(s.mean_prb_pct, 2)} %`} s={`${fmt(s.prb_readings_used)} non-empty readings`} />
            <Card k="Planned incidents" v={s.site_incidents_planned} s="site incidents" cls="good" />
            <Card k="Unplanned incidents" v={s.site_incidents_unplanned} s="site incidents" cls="bad" />
            <Card k="Sleeping-cell suspects" v={s.sleeping_high_confidence} s={`high confidence · ${s.sleeping_watchlist} on watchlist`} cls="warn" />
          </div>
          <h2>Data quality</h2>
          <div className="cards">
            <Card k="Duplicate readings" v={fmt(s.duplicate_rows)} s={`${fmt(s.conflicting_duplicates)} with conflicting values`} />
            <Card k="Absent grid slots" v={fmt(s.absent_grid_slots)} s={`${fmt(s.missing_excluding_decommissioned)} missing + ${fmt(s.decommissioned_slots)} after decommission`} />
            <Card k="Counter resets" v={fmt(s.counter_resets)} s="handled per R3" />
            <Card k="Rejected rows" v={fmt(s.rejected_rows)} s="malformed / invalid" />
            <Card k="Empty PRB" v={fmt(s.empty_prb_readings)} s="excluded from mean" />
            <Card k="Partial availability" v={fmt(s.partial_availability_readings)} s="not down (R4)" />
          </div>
          <h2>PRB by vendor (dictionary discrepancy)</h2>
          <Table
            heads={["Vendor", "Readings", "Raw median", "Raw max", "Scale applied", "Normalised median", "Normalised max"]}
            rows={Object.entries(s.prb_by_vendor).map(([v, x]) => (
              <tr key={v}><td>{v}</td><td>{fmt(x.n)}</td><td>{x.raw_median}</td><td>{x.raw_max}</td><td>×{x.scale_applied}</td><td>{x.normalised_median}</td><td>{x.normalised_max}</td></tr>
            ))}
          />
        </>
      )}
    </Fetch>
  );
}
