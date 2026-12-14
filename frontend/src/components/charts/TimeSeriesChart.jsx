import { useMemo } from "react";
import { fmt, fmtTime, IST_SEC } from "../../api";
import { C } from "../../theme";
import { EChart } from "./ChartContainer";
import { axisLine, axisText, gradient, gridBase, splitLine, tooltipBase } from "./echarts";

const pad = (n) => String(n).padStart(2, "0");
const label = (ms) => { const d = new Date(ms); return `${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };

/**
 * Time-series line/area/bar chart.
 * series: [{ name, points: [[ts, value]], color, type: "line"|"bar", area, axis: 0|1, stack, step }]
 * axes: [{ name, unit, fmt: (v)=>string }]   areas: [{ from, to, label, color }]   marks: [{ ts, label, color }]
 * onPoint(ts, seriesName) is called when a point or bar is clicked. onZoom([startPct,endPct]) syncs brushing.
 */
export default function TimeSeriesChart({ series, axes = [{}], ist, areas = [], marks = [], onPoint, onZoom, zoom, slider = true,
  height = 250, legend = true, tooltipExtra }) {
  const off = ist ? IST_SEC : 0;
  slider = slider && height >= 200;
  const option = useMemo(() => {
    const two = axes.length > 1;
    return {
      animation: false,
      grid: { ...gridBase, right: two ? 56 : 16, bottom: slider ? 54 : 28, top: (legend && series.length > 1 ? 24 : 0) + (axes.some((a) => a.name) ? 36 : 16) },
      legend: legend && series.length > 1 ? { top: 0, right: 0, textStyle: axisText, itemWidth: 12, itemHeight: 8, icon: "roundRect" } : { show: false },
      tooltip: {
        ...tooltipBase, trigger: "axis", axisPointer: { type: "line", lineStyle: { color: C.secondary } },
        formatter: (ps) => {
          const t = fmtTime(ps[0].value[0] / 1000 - off, ist);
          const rows = ps.map((p) => `${p.marker}${p.seriesName}: <b>${(axes[series[p.seriesIndex]?.axis || 0]?.fmt || fmt)(p.value[1])}</b>`);
          return [t, ...rows, tooltipExtra ? tooltipExtra(ps[0].value[0] / 1000 - off) : ""].filter(Boolean).join("<br/>");
        },
      },
      xAxis: { type: "time", axisLabel: { ...axisText, formatter: (v) => label(v), hideOverlap: true }, axisLine, axisTick: { show: false }, splitLine: { show: false } },
      yAxis: axes.map((a, i) => ({
        type: "value", name: a.name ? `${a.name}${a.unit ? ` (${a.unit})` : ""}` : "", nameTextStyle: { ...axisText, align: i ? "right" : "left" }, position: i ? "right" : "left",
        axisLabel: { ...axisText, formatter: a.fmt || ((v) => fmt(v, v < 10 && v % 1 ? 1 : 0)) }, splitLine: i ? { show: false } : splitLine, axisLine: { show: false },
        min: a.min, max: a.max,
      })),
      dataZoom: slider
        ? [{ type: "inside", filterMode: "none", start: zoom?.[0], end: zoom?.[1] },
          { type: "slider", height: 16, bottom: 6, filterMode: "none", borderColor: C.border, fillerColor: "#087F8C22", handleSize: 12, textStyle: { show: false }, start: zoom?.[0], end: zoom?.[1] }]
        : [],
      series: series.map((s, i) => ({
        name: s.name, type: s.type || "line", yAxisIndex: s.axis || 0, stack: s.stack, step: s.step, smooth: s.type === "bar" ? false : 0.25, showSymbol: false,
        symbolSize: 6, data: s.points.map(([t, v]) => [(t + off) * 1000, v]), connectNulls: false,
        lineStyle: { width: 2, color: s.color }, itemStyle: { color: s.color }, areaStyle: s.area ? { color: gradient(s.color) } : undefined,
        barMaxWidth: 18, large: s.points.length > 400,
        markArea: i === 0 && areas.length ? { silent: true, data: areas.map((a) => [{ xAxis: (a.from + off) * 1000, name: a.label, itemStyle: { color: a.color || "#D9534F22" }, label: { color: C.muted, fontSize: 10 } }, { xAxis: (a.to + off) * 1000 }]) } : undefined,
        markLine: i === 0 && marks.length ? { silent: true, symbol: "none", lineStyle: { color: C.primary, type: "dashed" }, label: { color: C.primary, fontSize: 10, formatter: (p) => p.name },
          data: marks.map((m) => ({ xAxis: (m.ts + off) * 1000, name: m.label })) } : undefined,
      })),
    };
  }, [series, axes, off, ist, areas, marks, slider, legend, zoom, tooltipExtra]);
  const events = useMemo(() => ({
    click: (p) => onPoint && p.value && onPoint(p.value[0] / 1000 - off, p.seriesName),
    datazoom: (e) => onZoom && onZoom([e.start ?? e.batch?.[0]?.start, e.end ?? e.batch?.[0]?.end]),
  }), [onPoint, onZoom, off]);
  return <EChart option={option} onEvents={events} height={height} />;
}
