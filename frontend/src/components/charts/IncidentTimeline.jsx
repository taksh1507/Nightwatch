import { useMemo } from "react";
import { fmtTime, IST_SEC } from "../../api";
import { C } from "../../theme";
import { EChart } from "./ChartContainer";
import { axisLine, axisText, gridBase, tooltipBase } from "./echarts";

const pad = (n) => String(n).padStart(2, "0");
const label = (ms) => { const d = new Date(ms); return `${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };

/**
 * Gantt-style timeline on a time axis. Half-open intervals [start, end).
 * lanes: string[] (row labels)   bars: [{ lane, start, end, color, name, detail, kind: "incident"|"window" }]
 */
export default function IncidentTimeline({ lanes, bars, ist, height, onBar }) {
  const off = ist ? IST_SEC : 0;
  const h = height || Math.max(150, lanes.length * 34 + 70);
  const option = useMemo(() => {
    const lo = Math.min(...bars.map((b) => b.start));
    const hi = Math.max(...bars.map((b) => b.end));
    const padSec = Math.max(900, (hi - lo) * 0.06);
    return {
      animation: false,
      grid: { ...gridBase, left: 86, right: 20, top: 12, bottom: 32 },
      tooltip: { ...tooltipBase, formatter: (p) => `<b>${p.data.name}</b><br/>${fmtTime(p.data.s, ist)} → ${fmtTime(p.data.e, ist)}<br/>${p.data.detail || ""}` },
      xAxis: { type: "time", min: (lo - padSec + off) * 1000, max: (hi + padSec + off) * 1000, axisLabel: { ...axisText, formatter: (v) => label(v), hideOverlap: true }, axisLine, splitLine: { lineStyle: { color: "#e9efee" } } },
      yAxis: { type: "category", data: lanes, inverse: true, axisLabel: { ...axisText, width: 78, overflow: "truncate" }, axisLine, axisTick: { show: false } },
      series: [{
        type: "custom", z: 3,
        renderItem: (params, api) => {
          const y = api.coord([0, api.value(0)])[1];
          const x0 = api.coord([api.value(1), 0])[0];
          const x1 = api.coord([api.value(2), 0])[0];
          const band = api.size([0, 1])[1];
          const hh = Math.min(22, band * 0.6);
          const win = api.value(3) === 1;
          return {
            type: "rect", shape: { x: x0, y: win ? y - band / 2 + 2 : y - hh / 2, width: Math.max(2, x1 - x0), height: win ? band - 4 : hh, r: win ? 2 : 3 },
            style: { fill: api.visual("color"), opacity: win ? 0.35 : 1, stroke: win ? C.secondary : undefined, lineDash: win ? [4, 3] : undefined },
          };
        },
        encode: { x: [1, 2], y: 0 },
        data: bars.map((b) => ({ value: [lanes.indexOf(b.lane), (b.start + off) * 1000, (b.end + off) * 1000, b.kind === "window" ? 1 : 0], s: b.start, e: b.end, name: b.name, detail: b.detail, bar: b, itemStyle: { color: b.color } })),
      }],
    };
  }, [lanes, bars, off, ist]);
  const events = useMemo(() => ({ click: (p) => onBar && p.data?.bar && onBar(p.data.bar) }), [onBar]);
  return <EChart option={option} onEvents={events} height={h} />;
}
