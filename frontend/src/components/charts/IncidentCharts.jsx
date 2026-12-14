import { useMemo, useState } from "react";
import { dur, fmt, fmtShort, useApi } from "../../api";
import { useHeatmap } from "../../hooks/useHeatmap";
import { useApp } from "../../state";
import { C, STATE_COLORS, STATE_NAMES } from "../../theme";
import { filterRows } from "../heatmap/HeatmapCanvas";
import { Segmented } from "../common/StatusIndicator";
import ChartContainer from "./ChartContainer";
import ComparisonChart from "./ComparisonChart";
import DistributionChart from "./DistributionChart";

const H = 3600;
const KIND = { planned: C.accent, unplanned: C.danger };

function useIncidents(level) {
  const site = useApi("/api/incidents?limit=2000");
  const cell = useApi(level === "cell" ? "/api/cell-incidents" : null);
  const { data: s } = useApi("/api/summary");
  const list = level === "cell" ? cell.data?.cell_incidents : site.data?.incidents;
  return { list, s, error: site.error || cell.error, loading: site.loading || (level === "cell" && cell.loading) };
}

/** Chart 4: incident frequency, stacked planned / unplanned per hour (site or cell level). */
export function IncidentFrequency({ height = 230 }) {
  const { ist, navigate } = useApp();
  const [level, setLevel] = useState("site");
  const { list, s, error, loading } = useIncidents(level);
  const view = useMemo(() => {
    if (!list || !s) return null;
    const n = 48;
    const p = Array(n).fill(0), u = Array(n).fill(0);
    list.forEach((i) => { const h = Math.min(n - 1, Math.floor((i.start_ts - s.t0) / H)); (i.classification === "planned" ? p : u)[h]++; });
    return { labels: p.map((_, h) => fmtShort(s.t0 + h * H, ist)), p, u };
  }, [list, s, ist]);
  return (
    <ChartContainer title="Incident frequency" subtitle="Incidents starting in each hour. Click a bar to list them." height={height} loading={loading} error={error} empty={view && !view.p.some(Boolean) && !view.u.some(Boolean)} name="incident-frequency"
      tools={<Segmented label="Level" value={level} onChange={setLevel} options={[["site", "Site"], ["cell", "Cell"]]} />}
      csv={() => ({ header: ["hour", "planned", "unplanned"], rows: view.labels.map((l, i) => [l, view.p[i], view.u[i]]) })}>
      {view && <ComparisonChart categories={view.labels} stack rotate={40} height={height} valueFmt={(v) => fmt(v)}
        series={[{ name: "Unplanned", data: view.u, color: C.danger }, { name: "Planned", data: view.p, color: C.accent }]}
        onClick={(_, __, idx) => navigate("incidents", { incFilter: { from: s.t0 + idx * H, to: s.t0 + (idx + 1) * H, classification: "", site: "" } })} />}
    </ChartContainer>
  );
}

/** Chart 5: planned vs unplanned donut. */
export function IncidentDonut({ height = 230 }) {
  const { navigate } = useApp();
  const { list, error, loading } = useIncidents("site");
  const data = useMemo(() => list && [
    { name: "Unplanned", value: list.filter((i) => i.classification === "unplanned").length, color: C.danger },
    { name: "Planned", value: list.filter((i) => i.classification === "planned").length, color: C.accent }], [list]);
  return (
    <ChartContainer title="Planned vs unplanned" subtitle="Merged site incidents. Click a slice to filter the list." height={height} loading={loading} error={error} name="incident-split" empty={data && !data[0].value && !data[1].value}>
      {data && <DistributionChart data={data} centreLabel="site incidents" height={height} onClick={(n) => navigate("incidents", { incFilter: { classification: n.toLowerCase(), from: "", to: "", site: "" } })} />}
    </ChartContainer>
  );
}

/** Incident duration histogram (5-min intervals). */
export function DurationDistribution({ height = 230 }) {
  const { list, error, loading } = useIncidents("site");
  const view = useMemo(() => {
    if (!list) return null;
    const edges = [[3, 3, "15 min"], [4, 6, "20–30 min"], [7, 12, "35–60 min"], [13, 36, "1–3 h"], [37, 9999, "> 3 h"]];
    const mk = (cls) => edges.map(([a, b]) => list.filter((i) => i.classification === cls && i.duration_seconds / 300 >= a && i.duration_seconds / 300 <= b).length);
    return { labels: edges.map((e) => e[2]), p: mk("planned"), u: mk("unplanned") };
  }, [list]);
  return (
    <ChartContainer title="Incident duration" subtitle="Number of site incidents by length" height={height} loading={loading} error={error} name="incident-duration">
      {view && <ComparisonChart categories={view.labels} stack height={height}
        series={[{ name: "Unplanned", data: view.u, color: C.danger }, { name: "Planned", data: view.p, color: C.accent }]} />}
    </ChartContainer>
  );
}

/** Sites with the most / longest incidents. */
export function AffectedSites({ height = 230 }) {
  const { navigate } = useApp();
  const { list, error, loading } = useIncidents("site");
  const rows = useMemo(() => {
    if (!list) return null;
    const m = {};
    list.forEach((i) => { const r = (m[i.site_id] ||= { n: 0, sec: 0 }); r.n++; r.sec += i.duration_seconds; });
    return Object.entries(m).sort((a, b) => b[1].sec - a[1].sec).slice(0, 8);
  }, [list]);
  return (
    <ChartContainer title="Most affected sites" subtitle="Total incident minutes per site. Click to filter." height={height} loading={loading} error={error} name="affected-sites">
      {rows && <ComparisonChart horizontal categories={rows.map((r) => r[0])} height={height} unit="min" valueFmt={(v) => fmt(v)} legend={false}
        series={[{ name: "Incident minutes", data: rows.map((r) => r[1].sec / 60), color: C.primary }]}
        onClick={(site) => navigate("incidents", { incFilter: { site, classification: "", from: "", to: "" } })} />}
    </ChartContainer>
  );
}

/** Chart 7: interval-state breakdown for the filtered cells. Completeness and availability use different denominators. */
export function AvailabilityBreakdown({ height = 230 }) {
  const { filters, navigate } = useApp();
  const { data, prep, error, loading } = useHeatmap();
  const view = useMemo(() => {
    if (!data) return null;
    const rows = filterRows(data, filters);
    const cnt = [0, 0, 0, 0, 0];
    const n = data.n_slots;
    rows.forEach(({ index }) => { for (let s = 0; s < n; s++) cnt[prep.raw[index * n + s]]++; });
    const grid = rows.length * n, expected = grid - cnt[4], present = expected - cnt[0];
    return { cnt, grid, expected, present, order: [1, 2, 3, 0, 4] };
  }, [data, prep, filters]);
  return (
    <ChartContainer title="Availability breakdown" subtitle={view ? `Share of ${fmt(view.grid)} cell-intervals. Completeness ${fmt((100 * view.present) / view.expected, 2)} % of expected · availability ${fmt((100 * view.cnt[1]) / view.present, 2)} % of received` : ""}
      height={height} loading={loading} error={error} name="availability-breakdown" empty={view && !view.grid} emptyText="No cells match the filters"
      csv={() => ({ header: ["state", "intervals"], rows: view.order.map((k) => [STATE_NAMES[k], view.cnt[k]]) })}>
      {view && <ComparisonChart horizontal legend={false} height={height} unit="% of grid" valueFmt={(v) => fmt(v, v < 1 ? 2 : 1)} categories={view.order.map((k) => STATE_NAMES[k])}
        series={[{ name: "Share", data: view.order.map((k) => ({ value: (100 * view.cnt[k]) / view.grid, itemStyle: { color: STATE_COLORS[k], borderRadius: 3 } })) }]}
        onClick={(name) => navigate("heatmap", { statusSel: STATE_NAMES.indexOf(name) })} />}
    </ChartContainer>
  );
}

/** Chart 10: data-quality counts. Bars, not a pie, because the categories overlap. */
export function DataQualityBars({ height = 240 }) {
  const { data: s, error, loading } = useApi("/api/summary");
  const rows = s && [
    ["Duplicate rows", s.duplicate_rows], ["Conflicting duplicates", s.conflicting_duplicates], ["Missing intervals", s.missing_excluding_decommissioned],
    ["Empty PRB", s.empty_prb_readings], ["Rejected rows", s.rejected_rows], ["Counter resets", s.counter_resets],
  ];
  return (
    <ChartContainer title="Data quality" subtitle="Counts overlap (a conflicting duplicate is also a duplicate), so they are bars, not shares" height={height} loading={loading} error={error} name="data-quality"
      csv={() => ({ header: ["measure", "count"], rows })}>
      {rows && <ComparisonChart horizontal legend={false} height={height} categories={rows.map((r) => r[0])} valueFmt={(v) => fmt(v)}
        series={[{ name: "Count", data: rows.map((r) => r[1]), color: C.secondary }]} />}
    </ChartContainer>
  );
}
export { dur };
