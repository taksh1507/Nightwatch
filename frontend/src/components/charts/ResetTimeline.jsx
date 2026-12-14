import { useMemo } from "react";
import { fmt, fmtTime, qs, useApi } from "../../api";
import { useApp } from "../../state";
import { C } from "../../theme";
import ChartContainer, { EChart } from "./ChartContainer";
import { axisLine, axisText, gridBase, splitLine, tooltipBase } from "./echarts";

const pad = (n) => String(n).padStart(2, "0");
const label = (ms) => { const d = new Date(ms); return `${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };

/** Chart 9: counter resets as a scatter over time. Click a point to read previous / current counter values. */
export default function ResetTimeline({ height = 240 }) {
  const { ist, filters, setDrawerCell } = useApp();
  const { data, error, loading } = useApi(`/api/counter-resets${qs({ site: filters.site })}`);
  const off = ist ? 19800 : 0;
  const cellsList = useMemo(() => (data ? [...new Set(data.resets.map((r) => r.cell_id))].sort() : []), [data]);
  const option = useMemo(() => !data ? {} : ({
    animation: false, grid: { ...gridBase, left: 78 },
    tooltip: { ...tooltipBase, formatter: (p) => `<b>${p.data.r.cell_id}</b><br/>${fmtTime(p.data.r.ts, ist)}<br/>Previous counter: <b>${fmt(p.data.r.previous_counter)}</b><br/>Current counter: <b>${fmt(p.data.r.current_counter)}</b><br/>Interval traffic = ${fmt(p.data.r.current_counter)} bytes` },
    xAxis: { type: "time", axisLabel: { ...axisText, formatter: label, hideOverlap: true }, axisLine, splitLine: { show: false } },
    yAxis: { type: "category", data: cellsList, axisLabel: { ...axisText, fontSize: 9 }, axisLine, splitLine, axisTick: { show: false } },
    dataZoom: [{ type: "inside", yAxisIndex: 0, filterMode: "none" }],
    series: [{ type: "scatter", symbolSize: 9, itemStyle: { color: C.warning, borderColor: "#fff" }, data: data.resets.map((r) => ({ value: [(r.ts + off) * 1000, r.cell_id], r })) }],
  }), [data, cellsList, ist, off]);
  const events = useMemo(() => ({ click: (p) => p.data?.r && setDrawerCell(p.data.r.cell_id) }), [setDrawerCell]);
  return (
    <ChartContainer title="Counter resets" subtitle={`${data ? fmt(data.count) : "–"} resets (counter decreased; interval traffic = new counter value). Click a point to open the cell.`} height={height} loading={loading} error={error} name="counter-resets"
      empty={data && !data.count} emptyText="No counter resets"
      csv={() => ({ header: ["cell_id", "ts_utc", "previous_counter", "current_counter"], rows: data.resets.map((r) => [r.cell_id, r.ts, r.previous_counter, r.current_counter]) })}>
      <EChart option={option} onEvents={events} height={height} />
    </ChartContainer>
  );
}
