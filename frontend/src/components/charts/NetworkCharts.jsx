import { useMemo, useState } from "react";
import { fmt, fmtTime, useApi } from "../../api";
import { bucketPoints, useSeries } from "../../hooks/useSeries";
import { useApp } from "../../state";
import { C, VENDOR_COLORS } from "../../theme";
import { Segmented } from "../common/StatusIndicator";
import ChartContainer from "./ChartContainer";
import ComparisonChart from "./ComparisonChart";
import TimeSeriesChart from "./TimeSeriesChart";

const BUCKETS = [[300, "5 min"], [3600, "Hourly"], [86400, "Daily"]];
const DAY = 86400;

/** Chart 1: traffic trend with bucket size, unit and Day 1 vs Day 2 overlay. */
export function TrafficTrend({ height = 230, defaultBucket = 3600 }) {
  const { ist, setRange } = useApp();
  const [bucket, setBucket] = useState(defaultBucket);
  const [mode, setMode] = useState("timeline");
  const [unit, setUnit] = useState("GB");
  const { data, error, loading, filterText } = useSeries(bucket);
  const div = unit === "GB" ? 1e9 : 1e6;
  const pts = useMemo(() => (data ? bucketPoints(data, data.traffic_bytes.map((v) => v / div)) : []), [data, div]);
  const split = useMemo(() => {
    if (!data) return null;
    const d1 = pts.filter((p) => p[0] < data.t0 + DAY);
    const d2 = pts.filter((p) => p[0] >= data.t0 + DAY).map(([t, v]) => [t - DAY, v]);
    return { d1, d2 };
  }, [data, pts]);
  const series = mode === "timeline"
    ? [{ name: "Traffic", points: pts, color: C.accent, type: bucket === 86400 ? "bar" : "line", area: bucket !== 86400 }]
    : [{ name: "Day 1", points: split?.d1 || [], color: C.secondary, area: true }, { name: "Day 2", points: split?.d2 || [], color: C.accent }];
  const axes = useMemo(() => [{ name: "Traffic", unit: `${unit} per ${bucket === 300 ? "5 min" : bucket === 3600 ? "hour" : "day"}` }], [unit, bucket]);
  const diff = useMemo(() => {
    if (mode !== "compare" || !split) return null;
    const m2 = new Map(split.d2.map(([t, v]) => [t, v]));
    return (ts) => { const a = split.d1.find((p) => p[0] === ts)?.[1]; const b = m2.get(ts); return a != null && b != null ? `Day 2 − Day 1: <b>${fmt(b - a, 2)} ${unit}</b> (${a ? fmt((100 * (b - a)) / a, 1) : "–"} %)` : ""; };
  }, [mode, split, unit]);
  const onPoint = (ts) => mode === "timeline" && setRange([ts, ts + bucket]);
  return (
    <ChartContainer title="Traffic trend" subtitle={`Downlink volume · ${filterText}${mode === "compare" ? " · x axis = time of day, Day 2 overlaid on Day 1" : ""}`} height={height} loading={loading} error={error}
      csv={() => ({ header: ["ts_utc", `traffic_${unit}`], rows: pts })} name="traffic-trend"
      tools={<><Segmented label="Mode" value={mode} onChange={setMode} options={[["timeline", "Timeline"], ["compare", "Day 1 vs 2"]]} />
        <Segmented label="Bucket" value={bucket} onChange={setBucket} options={BUCKETS} />
        <Segmented label="Unit" value={unit} onChange={setUnit} options={[["GB", "GB"], ["MB", "MB"]]} /></>}>
      <TimeSeriesChart series={series} axes={axes} ist={mode === "compare" ? false : ist} height={height} onPoint={onPoint} tooltipExtra={diff} legend={mode === "compare"} />
    </ChartContainer>
  );
}

/** Chart 2: mean normalised PRB per vendor. */
export function PrbTrend({ height = 230 }) {
  const { ist } = useApp();
  const [bucket, setBucket] = useState(3600);
  const { data, error, loading, filterText } = useSeries(bucket);
  const series = useMemo(() => data ? [
    ...Object.entries(data.prb_by_vendor).sort().map(([v, a]) => ({ name: v, points: bucketPoints(data, a), color: VENDOR_COLORS[v] })),
    { name: "All", points: bucketPoints(data, data.prb_mean), color: C.text },
  ] : [], [data]);
  const axes = useMemo(() => [{ name: "Mean PRB", unit: "%", min: 0, max: 100 }], []);
  return (
    <ChartContainer title="PRB utilisation by vendor" subtitle={`Mean of normalised PRB % per ${bucket === 300 ? "5 min" : "hour"} (CHARLIE ratio × 100) · ${filterText}`} height={height} loading={loading} error={error}
      csv={() => ({ header: ["ts_utc", "mean_prb_pct"], rows: bucketPoints(data, data.prb_mean) })} name="prb-trend"
      tools={<Segmented label="Bucket" value={bucket} onChange={setBucket} options={BUCKETS.slice(0, 2)} />}>
      <TimeSeriesChart series={series} axes={axes} ist={ist} height={height} />
    </ChartContainer>
  );
}

/** Chart 6: traffic vs RRC on two axes. */
export function TrafficVsRrc({ height = 230 }) {
  const { ist } = useApp();
  const { data, error, loading, filterText } = useSeries(3600);
  const series = useMemo(() => data ? [
    { name: "Traffic", points: bucketPoints(data, data.traffic_bytes.map((v) => v / 1e9)), color: C.accent, type: "bar", axis: 0 },
    { name: "Mean RRC", points: bucketPoints(data, data.rrc_sum.map((s, i) => (data.rrc_n[i] ? s / data.rrc_n[i] : null))), color: C.secondary, axis: 1 },
  ] : [], [data]);
  const axes = useMemo(() => [{ name: "Traffic", unit: "GB / h" }, { name: "RRC", unit: "mean / reading" }], []);
  return (
    <ChartContainer title="Traffic vs RRC connections" subtitle={`Hourly · ${filterText}`} height={height} loading={loading} error={error} name="traffic-vs-rrc"
      csv={() => ({ header: ["ts_utc", "traffic_gb", "mean_rrc"], rows: series[0].points.map((p, i) => [p[0], p[1], series[1].points[i][1]]) })}>
      <TimeSeriesChart series={series} axes={axes} ist={ist} height={height} />
    </ChartContainer>
  );
}

/** Chart 8: Day 1 vs Day 2 hourly traffic, absolute and percentage difference. */
export function DayComparison({ height = 240 }) {
  const { data, error, loading, filterText } = useSeries(3600);
  const view = useMemo(() => {
    if (!data) return null;
    const g = data.traffic_bytes.map((v) => v / 1e9);
    const d1 = g.slice(0, 24), d2 = g.slice(24, 48);
    return { hours: d1.map((_, h) => `${String(h).padStart(2, "0")}:00`), d1, d2, diff: d2.map((v, i) => v - d1[i]), pct: d2.map((v, i) => (d1[i] ? (100 * (v - d1[i])) / d1[i] : 0)) };
  }, [data]);
  const totals = view ? [view.d1.reduce((a, b) => a + b, 0), view.d2.reduce((a, b) => a + b, 0)] : [0, 0];
  return (
    <ChartContainer title="Day 1 vs Day 2 traffic" height={height} loading={loading} error={error} name="day1-vs-day2"
      subtitle={view ? `Day 1 ${fmt(totals[0], 1)} GB · Day 2 ${fmt(totals[1], 1)} GB · ${fmt(totals[1] - totals[0], 1)} GB (${fmt((100 * (totals[1] - totals[0])) / totals[0], 2)} %) · ${filterText}` : ""}
      csv={() => ({ header: ["hour_utc", "day1_gb", "day2_gb", "diff_gb", "diff_pct"], rows: view.hours.map((h, i) => [h, view.d1[i], view.d2[i], view.diff[i], view.pct[i]]) })}>
      {view && <ComparisonChart categories={view.hours} unit="GB / h" height={height} valueFmt={(v) => fmt(v, 1)} rotate={0}
        series={[{ name: "Day 1", data: view.d1, color: C.secondary }, { name: "Day 2", data: view.d2, color: C.accent }]} />}
    </ChartContainer>
  );
}

/** Chart 3: PRB distribution by vendor with the normalisation explained on click. */
export function PrbDistribution({ height = 240 }) {
  const { data: s, error, loading } = useApi("/api/summary");
  const [sel, setSel] = useState(null);
  const vendors = s ? Object.keys(s.prb_by_vendor).sort() : [];
  const v = (k) => vendors.map((x) => s.prb_by_vendor[x][k]);
  return (
    <ChartContainer title="PRB distribution by vendor" subtitle="Raw median vs normalised median / p99 / max. Click a vendor for the normalisation detail." height={height} loading={loading} error={error} name="prb-distribution"
      csv={() => ({ header: ["vendor", "raw_median", "scale", "normalised_median", "normalised_max"], rows: vendors.map((x) => [x, s.prb_by_vendor[x].raw_median, s.prb_by_vendor[x].scale_applied, s.prb_by_vendor[x].normalised_median, s.prb_by_vendor[x].normalised_max]) })}>
      {s && <>
        <ComparisonChart categories={vendors} unit="PRB (raw units / %)" height={height - 56} onClick={(name) => setSel(name)}
          series={[{ name: "Raw median", data: v("raw_median"), color: C.missing }, { name: "Normalised median (%)", data: v("normalised_median"), color: C.accent }, { name: "Normalised max (%)", data: v("normalised_max"), color: C.primary }]} />
        <div className="note info" style={{ margin: "6px 0 0" }}>
          {sel ? <><b>{sel}</b>: raw median {s.prb_by_vendor[sel].raw_median}, max {s.prb_by_vendor[sel].raw_max} → scale ×{s.prb_by_vendor[sel].scale_applied} → normalised median {s.prb_by_vendor[sel].normalised_median} %, max {s.prb_by_vendor[sel].normalised_max} %.
            {" "}{s.prb_by_vendor[sel].scale_applied === 100 ? "This vendor reports a 0–1 ratio, so it is multiplied by 100 before averaging (rule R7)." : "Already a percentage; used as reported."} Nulls excluded ({fmt(s.prb_by_vendor[sel].n)} readings used).</>
            : "Scale factor: ALPHA ×1, BRAVO ×1, CHARLIE ×100. Mean PRB overall = mean of normalised values (not a median)."}
        </div></>}
    </ChartContainer>
  );
}
export { fmtTime };
