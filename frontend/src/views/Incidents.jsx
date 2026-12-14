import { useMemo, useState } from "react";
import { dur, fmt, fmtTime, qs, useApi } from "../api";
import { AffectedSites, DurationDistribution, IncidentDonut, IncidentFrequency } from "../components/charts/IncidentCharts";
import DataTable from "../components/common/DataTable";
import FilterBar from "../components/common/FilterBar";
import { Gate, PageHead, Panel } from "../components/common/Panel";
import { Pill } from "../components/common/StatusIndicator";
import { useApp } from "../state";

export default function Incidents() {
  const { ist, incFilter, setIncFilter, setDrawerIncident, setDrawerCell } = useApp();
  const [q, setQ] = useState("");
  const [minDur, setMinDur] = useState("0");
  const r = useApi(`/api/incidents${qs({ classification: incFilter.classification, site: incFilter.site, start: incFilter.from, end: incFilter.to, limit: 2000 })}`);
  const rows = useMemo(() => (r.data?.incidents || []).filter((i) =>
    (!q || i.site_id.toLowerCase().includes(q.toLowerCase()) || i.affected_cells.some((c) => c.toLowerCase().includes(q.toLowerCase())) || (i.maintenance_ticket || "").toLowerCase().includes(q.toLowerCase())) &&
    i.duration_seconds >= Number(minDur) * 60), [r.data, q, minDur]);
  const active = incFilter.classification || incFilter.site || incFilter.from;
  return (
    <>
      <PageHead title="Incidents">Site incidents merge overlapping cell outages (a cell is down only when availability is 0; at least 3 consecutive intervals). Intervals are half-open [start, end).</PageHead>
      <div className="grid">
        <div className="s6"><IncidentFrequency /></div>
        <div className="s3"><IncidentDonut /></div>
        <div className="s3"><DurationDistribution /></div>
        <div className="s12"><AffectedSites height={200} /></div>
      </div>
      <Panel title={`Incident records (${rows.length})`} subtitle="Click a row to open the investigation: cell outage timelines, maintenance overlap and the classification reason.">
        <FilterBar search={q} onSearch={setQ} searchPlaceholder="Search site, cell or ticket"
          fields={[
            { label: "Class", value: incFilter.classification, onChange: (v) => setIncFilter({ ...incFilter, classification: v }), options: [["", "All"], ["unplanned", "Unplanned"], ["planned", "Planned"]] },
            { label: "Min duration", value: minDur, onChange: setMinDur, options: [["0", "Any"], ["15", "≥ 15 min"], ["30", "≥ 30 min"], ["60", "≥ 1 h"], ["180", "≥ 3 h"]] },
          ]}>
          {incFilter.site && <span className="chip on">Site {incFilter.site}</span>}
          {incFilter.from && <span className="chip on">{fmtTime(incFilter.from, ist)} + 1 h</span>}
          {active && <button className="btn" onClick={() => setIncFilter({ classification: "", site: "", from: "", to: "" })}>Clear filters</button>}
        </FilterBar>
        <Gate r={r}>{() => (
          <DataTable rows={rows} rowKey={(i) => i.incident_id} onRow={(i) => setDrawerIncident(i.incident_id)} initialSort={{ key: "start_ts", dir: "asc" }}
            columns={[
              { key: "incident_id", label: "#" },
              { key: "site_id", label: "Site" },
              { key: "start_ts", label: "Start", render: (i) => fmtTime(i.start_ts, ist) },
              { key: "end_ts", label: "End (excl.)", render: (i) => fmtTime(i.end_ts, ist) },
              { key: "duration_seconds", label: "Duration", render: (i) => dur(i.duration_seconds) },
              { key: "classification", label: "Class", render: (i) => <Pill kind={i.classification} /> },
              { key: "affected_cells", label: "Cells", sort: (i) => i.affected_cells.length, render: (i) => (
                <span>{i.affected_cells.map((c) => <button key={c} className="chip" style={{ marginRight: 4 }} onClick={(e) => { e.stopPropagation(); setDrawerCell(c); }}>{c}</button>)}</span>) },
              { key: "maintenance_ticket", label: "Ticket", render: (i) => i.maintenance_ticket || "–" },
            ]} empty="No incidents match" />)}</Gate>
        <p className="muted small">{fmt(rows.length)} shown.</p>
      </Panel>
    </>
  );
}
