import { Fragment, useState } from "react";
import { dur } from "../api";
import { Fetch, Pill, Table, Time } from "../components";

export default function Incidents() {
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState(null);
  return (
    <Fetch path="/api/incidents">
      {(d) => {
        const list = d.incidents.filter((i) => !filter || i.classification === filter);
        return (
          <>
            <div className="toolbar">
              <select className="sel" value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option value="">All ({d.count})</option>
                <option value="planned">Planned</option>
                <option value="unplanned">Unplanned</option>
              </select>
              <span className="muted">Click a row for the classification reason. Intervals are half-open [start, end).</span>
            </div>
            <Table
              heads={["ID", "Site", "Affected cells", "Start", "End", "Duration", "Class", "Ticket"]}
              rows={list.map((i) => (
                <Fragment key={i.incident_id}>
                  <tr className="click" onClick={() => setOpen(open === i.incident_id ? null : i.incident_id)}>
                    <td>{i.incident_id}</td><td>{i.site_id}</td><td>{i.affected_cells.join(", ")}</td>
                    <td><Time ts={i.start_ts} /></td><td><Time ts={i.end_ts} /></td><td>{dur(i.duration_seconds)}</td>
                    <td><Pill kind={i.classification}>{i.classification}</Pill></td><td>{i.maintenance_ticket || "–"}</td>
                  </tr>
                  {open === i.incident_id && <tr><td colSpan={8} className="muted">Why: {i.reason}</td></tr>}
                </Fragment>
              ))}
            />
          </>
        );
      }}
    </Fetch>
  );
}
