import { useMemo } from "react";
import { dur, fmt, fmtTime, gb, useApi } from "../api";
import ChartContainer from "../components/charts/ChartContainer";
import ComparisonChart from "../components/charts/ComparisonChart";
import { AvailabilityBreakdown, IncidentDonut, IncidentFrequency } from "../components/charts/IncidentCharts";
import { DayComparison, PrbDistribution, PrbTrend, TrafficTrend, TrafficVsRrc } from "../components/charts/NetworkCharts";
import DataTable from "../components/common/DataTable";
import MetricPanel from "../components/common/MetricPanel";
import { Gate, PageHead, Panel } from "../components/common/Panel";
import { Pill } from "../components/common/StatusIndicator";
import HeatmapCanvas, { filterRows } from "../components/heatmap/HeatmapCanvas";
import { useHeatmap } from "../hooks/useHeatmap";
import { bucketPoints, useSeries } from "../hooks/useSeries";
import { useApp } from "../state";
import { C, STATE_COLORS, STATE_NAMES } from "../theme";

function Heat() {
  const { filters, ist, openCell, drawerCell, navigate, statusSel, setStatusSel } = useApp();
  const { data, prep, error, loading } = useHeatmap();
  const rows = useMemo(() => (data ? filterRows(data, filters) : []), [data, filters]);
  return (
    <ChartContainer title="Network heatmap" subtitle={data ? `${rows.length} of ${data.cells.length} cells · ${data.n_slots} five-minute intervals · click a row to investigate` : ""} height={400} loading={loading} error={error}
      empty={data && !rows.length} emptyText="No cells match the filters" name="overview-heatmap"
      tools={<><div className="legend">{STATE_NAMES.map((n, i) => (
        <button key={n} className={statusSel === i ? "on" : ""} onClick={() => setStatusSel(statusSel === i ? null : i)} title={`Highlight ${n}`}><i style={{ background: STATE_COLORS[i] }} />{n}</button>))}</div>
        <button className="btn" onClick={() => navigate("heatmap")}>Open full view</button></>}>
      {data && <HeatmapCanvas data={data} prep={prep} rows={rows} compact height={400} ist={ist} statusSel={statusSel} selectedCell={drawerCell}
        onSelect={openCell} />}
    </ChartContainer>
  );
}

function Kpis() {
  const { navigate } = useApp();
  const s = useApi("/api/summary").data;
  const ts = useSeries(3600, { site: "", vendor: "", cluster: "", cell_id: "" });
  const spark = ts.data && bucketPoints(ts.data, ts.data.traffic_bytes).map(([t, v]) => [t * 1000, v]);
  const prbSpark = ts.data && ts.data.prb_mean.map((v, i) => [ts.data.ts[i] * 1000, v]).filter((p) => p[1] != null);
  if (!s) return <div className="kpis">{Array.from({ length: 7 }, (_, i) => <div key={i} className="kpi"><span className="k">Loading…</span></div>)}</div>;
  return (
    <div className="kpis">
      <MetricPanel icon="tower" label="Cells / sites" value={fmt(s.cells)} unit={`/ ${s.sites}`} sub={`${s.decommissioned_cells} decommissioned`} onClick={() => navigate("heatmap")} />
      <MetricPanel icon="database" label="Clean readings" value={fmt(s.clean_rows)} sub={`of ${fmt(s.raw_rows)} raw · ${fmt(s.duplicate_rows)} duplicates`} onClick={() => navigate("pipeline")} />
      <MetricPanel icon="traffic" label="Total traffic" value={fmt(s.total_traffic_gb, 2)} unit="GB" sub="48 h, 1 GB = 10⁹ bytes" spark={spark} onClick={() => navigate("overview")} title="Network-wide traffic (not affected by the filters)" />
      <MetricPanel icon="prb" label="Mean PRB" value={fmt(s.mean_prb_pct, 2)} unit="%" sub={`${fmt(s.prb_readings_used)} readings, normalised`} spark={prbSpark} sparkColor={C.secondary} onClick={() => navigate("overview")} />
      <MetricPanel icon="incidents" tone="danger" label="Unplanned incidents" value={fmt(s.site_incidents_unplanned)} sub={`${s.site_incidents} site incidents in total`} onClick={() => navigate("incidents", { incFilter: { classification: "unplanned", site: "", from: "", to: "" } })} />
      <MetricPanel icon="calendar" label="Planned incidents" value={fmt(s.site_incidents_planned)} sub={`${s.maintenance_windows} maintenance windows`} onClick={() => navigate("incidents", { incFilter: { classification: "planned", site: "", from: "", to: "" } })} />
      <MetricPanel icon="sleeping" tone="amber" label="Sleeping suspects" value={fmt(s.sleeping_high_confidence)} sub={`high confidence · ${s.sleeping_watchlist} on watchlist`} onClick={() => navigate("sleeping")} />
    </div>
  );
}

function SleepingEvidence() {
  const { setDrawerSleep, ist } = useApp();
  const r = useApi("/api/sleeping-cells?confidence=high");
  return (
    <Panel title="Sleeping-cell evidence" subtitle="High-confidence suspects. Click for the full evidence checklist.">
      <Gate r={r}>{(d) => (
        <DataTable rows={d.sleeping_cells} rowKey={(x) => x.id} onRow={setDrawerSleep} maxHeight={260}
          columns={[
            { key: "cell_id", label: "Cell" },
            { key: "start_ts", label: "Frozen from", render: (x) => fmtTime(x.start_ts, ist) },
            { key: "duration_seconds", label: "Frozen", render: (x) => dur(x.duration_seconds) },
            { key: "day1_traffic_bytes", label: "Day 1", render: (x) => gb(x.day1_traffic_bytes, 1), align: "right" },
            { key: "day2_traffic_bytes", label: "Day 2", render: (x) => gb(x.day2_traffic_bytes, 1), align: "right" },
            { key: "confidence", label: "Tier", render: (x) => <Pill kind={x.confidence} /> },
          ]} />)}</Gate>
    </Panel>
  );
}

function PipelineGlance() {
  const { navigate } = useApp();
  const { data, error, loading } = useApi("/api/benchmark");
  const keys = data ? Object.keys(data.results).sort((a, b) => a - b) : [];
  return (
    <ChartContainer title="Pipeline: 1 vs 4 workers" subtitle="Median of repeated runs (seconds, lower is faster). See Pipeline & Performance for every run." height={210} loading={loading} error={error} name="pipeline-glance"
      tools={<button className="btn" onClick={() => navigate("pipeline")}>Details</button>}>
      {data && <ComparisonChart categories={keys.map((k) => `${k} worker${k === "1" ? "" : "s"}`)} height={190} unit="s" legend={false} valueFmt={(v) => fmt(v, 2)}
        series={[{ name: "Median runtime", data: keys.map((k) => data.results[k].median_seconds), color: C.primary }]} />}
    </ChartContainer>
  );
}

function ChangeImpact() {
  const { data, error, loading } = useApi("/api/answers");
  const cr = data?.change_request;
  return (
    <ChartContainer title="Change-request impact" subtitle={cr ? `${cr.late_rows_in_file} late rows (${cr.new_readings_filling_gaps} filled gaps, ${cr.late_rows_replacing_or_duplicating} replaced or duplicated) · incident rule ${cr.min_incident_intervals_before} → ${cr.min_incident_intervals_after} intervals` : ""} height={210} loading={loading} error={error} empty={data && !cr} emptyText="Change request not applied yet" name="change-impact">
      {cr && <ComparisonChart categories={["Unplanned site", "Planned site", "Cell incidents"]} height={190} valueFmt={(v) => fmt(v)}
        series={[{ name: "Before", data: [cr.site_incidents_unplanned.before, cr.site_incidents_planned.before, cr.cell_incidents.before], color: C.missing },
          { name: "After", data: [cr.site_incidents_unplanned.after_late_rows_and_3_interval_rule, cr.site_incidents_planned.after, cr.cell_incidents.after], color: C.accent }]} />}
    </ChartContainer>
  );
}

export default function Overview() {
  const { data: s } = useApi("/api/summary");
  const { data: a } = useApi("/api/answers");
  const { ist } = useApp();
  const cr = a?.change_request;
  return (
    <>
      <PageHead title="Network overview">
        {s ? `Historical replay of ${fmt(s.clean_rows)} clean readings from ${fmtTime(s.t0, ist)} to ${fmtTime(s.t1 + 300, ist)}. Filters in the header apply to the charts and heatmap; the KPI strip is network-wide.` : "Loading…"}
      </PageHead>
      {cr && <div className="note info">Figures include the change request: {cr.late_rows_in_file} late rows and the {cr.min_incident_intervals_after}-interval incident rule. Before the change: {fmt(cr.traffic_gb.before, 2)} GB total traffic and {cr.site_incidents_unplanned.before} unplanned incidents.</div>}
      <Kpis />
      <div className="grid">
        <div className="s8"><Heat /></div>
        <div className="s4" style={{ display: "grid", gap: 14, alignContent: "start" }}><TrafficTrend height={150} /><PrbTrend height={150} /></div>
      </div>
      <div className="grid">
        <div className="s3"><IncidentFrequency /></div>
        <div className="s3"><IncidentDonut /></div>
        <div className="s3"><TrafficVsRrc /></div>
        <div className="s3"><AvailabilityBreakdown /></div>
      </div>
      <div className="grid">
        <div className="s6"><PrbDistribution /></div>
        <div className="s6"><DayComparison /></div>
      </div>
      <div className="grid">
        <div className="s5"><SleepingEvidence /></div>
        <div className="s3"><PipelineGlance /></div>
        <div className="s4"><ChangeImpact /></div>
      </div>
    </>
  );
}
