import { useMemo } from "react";
import { fmt, useApi } from "../api";
import ChartContainer, { EChart } from "../components/charts/ChartContainer";
import ComparisonChart from "../components/charts/ComparisonChart";
import { DataQualityBars } from "../components/charts/IncidentCharts";
import ResetTimeline from "../components/charts/ResetTimeline";
import { axisLine, axisText, gridBase, splitLine, tooltipBase } from "../components/charts/echarts";
import { Gate, PageHead, Panel } from "../components/common/Panel";
import { Pill } from "../components/common/StatusIndicator";
import { C } from "../theme";

function Flow({ s }) {
  const i = s.ingest;
  const nodes = [
    ["CSV feed", i.source, `${fmt(i.raw_rows)} rows`],
    ["Bounded batches", `${fmt(i.batch_size)} rows each`, `${fmt(Math.ceil(i.raw_rows / i.batch_size))} batches`],
    ["Workers", `${i.workers} process${i.workers === 1 ? "" : "es"}`, `${i.worker_failures} failures · ${i.batch_retries} retries`],
    ["SQLite writer", "single writer, UPSERT", `${fmt(i.clean_rows)} clean · ${fmt(i.duplicate_rows)} dup`],
    ["Analytics", "event-time rules R1–R7", `${s.site_incidents} incidents · ${s.sleeping_high_confidence} sleeping`],
    ["API", "read-only FastAPI", "this console"],
  ];
  return (
    <div className="flow">
      {nodes.map(([t, a, b], k) => (
        <div key={t} style={{ display: "contents" }}>
          <div className="node"><b>{t}</b><span>{a}</span><em>{b}</em></div>
          {k < nodes.length - 1 && <div className="arrow" aria-hidden="true">→</div>}
        </div>))}
    </div>
  );
}

function RunSpread({ b }) {
  const keys = Object.keys(b.results).sort((x, y) => x - y);
  const option = useMemo(() => ({
    animation: false, grid: { ...gridBase, left: 70 },
    tooltip: { ...tooltipBase, formatter: (p) => `${p.data.k} worker${p.data.k === "1" ? "" : "s"}: <b>${p.value[1]} s</b>${p.data.med ? " (median)" : ""}` },
    xAxis: { type: "category", data: keys.map((k) => `${k} worker${k === "1" ? "" : "s"}`), axisLine, axisLabel: axisText },
    yAxis: { type: "value", name: "seconds", min: 0, nameTextStyle: axisText, axisLabel: axisText, splitLine, axisLine: { show: false } },
    series: [
      { type: "scatter", symbolSize: 11, itemStyle: { color: C.secondary, opacity: 0.85 }, data: keys.flatMap((k, xi) => b.results[k].elapsed_seconds.map((v) => ({ value: [xi, v], k }))) },
      { type: "scatter", symbol: "diamond", symbolSize: 16, itemStyle: { color: C.danger }, data: keys.map((k, xi) => ({ value: [xi, b.results[k].median_seconds], k, med: true })) },
    ],
  }), [b]); // eslint-disable-line react-hooks/exhaustive-deps
  return <EChart option={option} height={230} />;
}

export default function Pipeline() {
  const sum = useApi("/api/summary");
  const ben = useApi("/api/benchmark");
  return (
    <>
      <PageHead title="Pipeline & performance">Streaming ingest of the feed through bounded batches and worker processes into a single SQLite writer, then event-time analytics.</PageHead>
      <Gate r={sum}>{(s) => {
        const i = s.ingest;
        return (
          <>
            <Panel title="Data flow" subtitle={`Main ingest: ${i.elapsed_seconds} s, ${fmt(i.rows_per_second)} rows/s (${i.elapsed_scope})`}><Flow s={s} /></Panel>
            {i.late_files?.length > 0 && <div className="note info" style={{ marginTop: 14 }}>Late file{i.late_files.length > 1 ? "s" : ""} appended afterwards: {i.late_files.map((f) => `${f.source} (${f.rows} rows, ${f.elapsed_seconds} s)`).join("; ")}. These do not change the main-ingest timing above.</div>}
            <div className="grid" style={{ marginTop: 14 }}>
              <div className="s4"><Panel title="Run statistics">
                <div className="facts" style={{ gridTemplateColumns: "1fr 1fr" }}>
                  <div className="fact"><b>{i.workers}</b><span>Workers</span></div>
                  <div className="fact"><b>{fmt(i.batch_size)}</b><span>Batch size</span></div>
                  <div className="fact"><b>{fmt(i.elapsed_seconds, 2)} s</b><span>Runtime</span></div>
                  <div className="fact"><b>{fmt(i.rows_per_second)}</b><span>Rows / s</span></div>
                  <div className="fact"><b>{i.worker_failures}</b><span>Worker failures</span></div>
                  <div className="fact"><b>{i.batch_retries}</b><span>Batch retries</span></div>
                </div>
                <p style={{ margin: "6px 0 0" }}>Accounting <Pill kind={i.accounting_ok ? "verified" : "fail"}>{i.accounting_ok ? "raw = rejected + clean + duplicates" : "mismatch"}</Pill></p>
                <p className="muted small" style={{ wordBreak: "break-all" }}>Data digest (SHA-256): {i.digest}</p>
              </Panel></div>
              <div className="s4"><DataQualityBars height={250} /></div>
              <div className="s4"><ResetTimeline height={250} /></div>
            </div>
          </>);
      }}</Gate>
      <Gate r={ben}>{(b) => {
        const keys = Object.keys(b.results).sort((x, y) => x - y);
        const best = Math.min(...keys.map((k) => b.results[k].median_seconds));
        return (
          <div className="grid">
            <div className="s4"><ChartContainer title="Runtime by worker count" subtitle="Median of repeated runs; runs overlap, see variability →" height={230} name="runtime-by-workers">
              <ComparisonChart categories={keys.map((k) => `${k} worker${k === "1" ? "" : "s"}`)} height={230} unit="s" legend={false} valueFmt={(v) => fmt(v, 2)}
                series={[{ name: "Median runtime", data: keys.map((k) => b.results[k].median_seconds), color: C.primary }]} /></ChartContainer></div>
            <div className="s4"><ChartContainer title="Throughput" subtitle="Median rows per second" height={230} name="throughput">
              <ComparisonChart categories={keys.map((k) => `${k} worker${k === "1" ? "" : "s"}`)} height={230} unit="rows/s" legend={false}
                series={[{ name: "Rows / s", data: keys.map((k) => b.results[k].median_rows_per_second), color: C.accent }]} /></ChartContainer></div>
            <div className="s4"><ChartContainer title="Run-to-run variability" subtitle="Every timed run (dots) and the median (diamond)" height={230} name="run-variability">
              <RunSpread b={b} /></ChartContainer></div>
            <div className="s12"><Panel title="Benchmark reading" tint>
              <p style={{ margin: 0 }}>Medians: {keys.map((k) => `${k} worker${k === "1" ? "" : "s"} ${b.results[k].median_seconds} s`).join(" · ")}; measured ratio {keys.map((k) => `${k}×: ${b.speedup_vs_first[k]}`).join(", ")}.
                Individual runs overlap heavily (see the dots above, the single-worker minimum is {Math.min(...b.results[keys[0]].elapsed_seconds)} s against {Math.min(...b.results[keys[keys.length - 1]].elapsed_seconds)} s), so these timings do not establish a reliable speedup from extra workers on this machine.
                {" "}Output is {b.identical_outputs ? "identical" : "NOT identical"} across worker counts; worker failures: {b.worker_failures_total}; best median {best} s on {b.cpu_count} logical CPUs.</p>
              <p className="muted small" style={{ marginBottom: 0 }}>{b.note}</p>
            </Panel></div>
          </div>);
      }}</Gate>
    </>
  );
}
