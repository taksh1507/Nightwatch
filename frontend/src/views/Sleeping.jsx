import { dur, gb } from "../api";
import { Fetch, Pill, Table, Time } from "../components";

const HEADS = ["Cell", "Site", "Frozen counter period", "Duration", "Day 1 traffic (same window)", "Day 2 traffic",
  "RRC D1 → D2", "Avail (s/300)", "Day-1 active fraction", "Confidence"];

function Row({ s }) {
  const base = Math.max(s.day1_traffic_bytes, 1);
  return (
    <tr>
      <td>{s.cell_id}</td><td>{s.site_id}</td>
      <td><Time ts={s.start_ts} /> → <Time ts={s.end_ts} /></td><td>{dur(s.duration_seconds)}</td>
      <td>{gb(s.day1_traffic_bytes)}<div className="bar"><b style={{ width: "100%" }} /></div></td>
      <td>{gb(s.day2_traffic_bytes)}<div className="bar"><b style={{ width: `${(s.day2_traffic_bytes / base) * 100}%` }} /></div></td>
      <td>{s.day1_rrc} → {s.day2_rrc}</td><td>{s.availability}s</td><td>{s.evidence.day1_active_fraction}</td>
      <td><Pill kind={s.confidence}>{s.confidence === "high" ? "high" : "watchlist"}</Pill></td>
    </tr>
  );
}

export default function Sleeping() {
  return (
    <Fetch path="/api/sleeping-cells">
      {(d) => {
        const hi = d.sleeping_cells.filter((s) => s.confidence === "high");
        const lo = d.sleeping_cells.filter((s) => s.confidence === "low");
        return (
          <>
            <div className="note">Suspects only: zero traffic while available is evidence of a sleeping cell, not a confirmed hardware fault.</div>
            <h2>High confidence ({hi.length}) – used for the assessment answer</h2>
            <Table heads={HEADS} rows={hi.map((s) => <Row key={s.id} s={s} />)} />
            <h2>Watchlist ({lo.length} periods) – weaker evidence, not in the answer</h2>
            <Table heads={HEADS} rows={lo.map((s) => <Row key={s.id} s={s} />)} />
          </>
        );
      }}
    </Fetch>
  );
}
