import { useState } from "react";
import { dur, fmt, fmtTime, gb, useApi } from "../api";
import DataTable from "../components/common/DataTable";
import FilterBar from "../components/common/FilterBar";
import { Gate, PageHead, Panel } from "../components/common/Panel";
import { Pill } from "../components/common/StatusIndicator";
import MetricPanel from "../components/common/MetricPanel";
import { useApp } from "../state";

export default function Sleeping() {
  const { ist, setDrawerSleep } = useApp();
  const [tier, setTier] = useState("");
  const [q, setQ] = useState("");
  const r = useApi("/api/sleeping-cells");
  return (
    <>
      <PageHead title="Sleeping cells">Cells whose cumulative counter froze on Day 2 while they still reported availability, compared with the same time of day on Day 1. Tiers are rule-based.</PageHead>
      <Gate r={r}>{(d) => {
        const all = d.sleeping_cells, c = d.criteria;
        const rows = all.filter((x) => (!tier || x.confidence === tier) && (!q || x.cell_id.toLowerCase().includes(q.toLowerCase()) || x.site_id.toLowerCase().includes(q.toLowerCase())));
        const hi = all.filter((x) => x.confidence === "high");
        return (
          <>
            <div className="kpis" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
              <MetricPanel icon="sleeping" tone="amber" label="High-confidence suspects" value={hi.length} sub={[...new Set(hi.map((x) => x.cell_id))].join(", ")} onClick={() => setTier("high")} />
              <MetricPanel icon="alert" label="Watchlist periods" value={all.length - hi.length} sub="Relaxed thresholds, for follow-up" onClick={() => setTier("low")} />
              <MetricPanel icon="tower" label="Candidate periods" value={all.length} sub="Click to show all" onClick={() => setTier("")} />
            </div>
            <div className="grid">
              <div className="s12"><Panel title="Detection criteria" tint subtitle="A period is a run of Day-2 intervals with zero traffic delta and availability > 0 (counter frozen, cell not down).">
                <div className="facts" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))" }}>
                  <div className="fact"><b>≥ {(c.high_min_slots * 300) / 60} min</b><span>Frozen, high (watchlist ≥ {(c.low_min_slots * 300) / 60} min)</span></div>
                  <div className="fact"><b>≥ {fmt(c.high_day1_bytes_per_interval / 1e6)} MB</b><span>Day 1 volume per interval (watchlist ≥ {fmt(c.low_day1_bytes_per_interval / 1e6)})</span></div>
                  <div className="fact"><b>≥ {c.high_day1_active_frac}</b><span>Day 1 active fraction (watchlist ≥ {c.low_day1_active_frac})</span></div>
                  <div className="fact"><b>≥ {c.min_day1_coverage}</b><span>Day 1 baseline coverage</span></div>
                  <div className="fact"><b>Full 300 s</b><span>Availability every frozen interval (high)</span></div>
                  <div className="fact"><b>≤ {c.high_rrc_ratio * 100} %</b><span>Day 2 RRC vs Day 1 (high)</span></div>
                </div>
              </Panel></div>
            </div>
            <Panel title={`Candidates (${rows.length})`} subtitle="Click a row for the traffic, counter, RRC and availability evidence.">
              <FilterBar search={q} onSearch={setQ} searchPlaceholder="Search cell or site" fields={[{ label: "Tier", value: tier, onChange: setTier, options: [["", "All"], ["high", "High confidence"], ["low", "Watchlist"]] }]} />
              <DataTable rows={rows} rowKey={(x) => x.id} onRow={setDrawerSleep} initialSort={{ key: "confidence", dir: "asc" }}
                columns={[
                  { key: "cell_id", label: "Cell" }, { key: "site_id", label: "Site" },
                  { key: "start_ts", label: "Frozen from", render: (x) => fmtTime(x.start_ts, ist) },
                  { key: "end_ts", label: "To", render: (x) => fmtTime(x.end_ts, ist) },
                  { key: "duration_seconds", label: "Frozen", render: (x) => dur(x.duration_seconds) },
                  { key: "day1_traffic_bytes", label: "Day 1", align: "right", render: (x) => gb(x.day1_traffic_bytes, 1) },
                  { key: "day2_traffic_bytes", label: "Day 2", align: "right", render: (x) => gb(x.day2_traffic_bytes, 1) },
                  { key: "rrc", label: "RRC D2 / D1", sort: (x) => x.day2_rrc ?? -1, render: (x) => (x.day1_rrc == null ? "–" : `${fmt(x.day2_rrc, 1)} / ${fmt(x.day1_rrc, 1)}`) },
                  { key: "availability", label: "Avail.", render: (x) => (x.availability == null ? "–" : `${fmt(x.availability, 0)} s`) },
                  { key: "confidence", label: "Tier", render: (x) => <Pill kind={x.confidence}>{x.confidence === "high" ? "High" : "Watchlist"}</Pill> },
                ]} />
            </Panel>
          </>);
      }}</Gate>
    </>
  );
}
