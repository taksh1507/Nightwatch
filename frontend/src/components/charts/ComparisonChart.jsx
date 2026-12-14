import { useMemo } from "react";
import { fmt } from "../../api";
import { C } from "../../theme";
import { EChart } from "./ChartContainer";
import { axisLine, axisText, gridBase, splitLine, tooltipBase } from "./echarts";

/**
 * Grouped / stacked bars (vertical or horizontal).
 * categories: string[]   series: [{ name, data: number[], color }]   valueFmt formats tooltips and axis labels.
 */
export default function ComparisonChart({ categories, series, horizontal, stack, unit, valueFmt = (v) => fmt(v, v % 1 ? 2 : 0), onClick,
  height = 240, legend = true, rotate = 0 }) {
  const option = useMemo(() => {
    const cat = { type: "category", data: categories, axisLabel: { ...axisText, rotate, interval: categories.length > 20 ? "auto" : 0, hideOverlap: categories.length > 8, width: horizontal ? 88 : undefined, overflow: "truncate" }, axisLine, axisTick: { show: false }, inverse: !!horizontal };
    const val = { type: "value", name: unit || "", nameTextStyle: axisText, axisLabel: { ...axisText, formatter: (v) => valueFmt(v), hideOverlap: true }, splitNumber: 4, splitLine, axisLine: { show: false } };
    return {
      animation: false,
      grid: { ...gridBase, left: horizontal ? 96 : 52, top: legend && series.length > 1 ? 34 : 22, bottom: rotate ? 52 : 28 },
      legend: legend && series.length > 1 ? { top: 0, right: 0, textStyle: axisText, itemWidth: 12, itemHeight: 8, icon: "roundRect" } : { show: false },
      tooltip: { ...tooltipBase, trigger: "axis", axisPointer: { type: "shadow" },
        formatter: (ps) => [ps[0].axisValueLabel, ...ps.map((p) => `${p.marker}${p.seriesName}: <b>${valueFmt(p.value)}${unit ? ` ${unit}` : ""}</b>`)].join("<br/>") },
      xAxis: horizontal ? val : cat, yAxis: horizontal ? cat : val,
      series: series.map((s) => ({ name: s.name, type: "bar", stack: stack ? "t" : undefined, data: s.data, barMaxWidth: 22, itemStyle: { color: s.color || C.accent, borderRadius: stack ? 0 : 3 } })),
    };
  }, [categories, series, horizontal, stack, unit, valueFmt, legend, rotate]);
  const events = useMemo(() => ({ click: (p) => onClick && onClick(p.name, p.seriesName, p.dataIndex) }), [onClick]);
  return <EChart option={option} onEvents={events} height={height} />;
}
