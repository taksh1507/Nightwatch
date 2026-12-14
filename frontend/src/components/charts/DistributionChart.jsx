import { useMemo } from "react";
import { fmt } from "../../api";
import { C } from "../../theme";
import { EChart } from "./ChartContainer";
import { axisText, tooltipBase } from "./echarts";

/** Donut chart. data: [{ name, value, color }]; centre shows the total (or `centre`). */
export default function DistributionChart({ data, centre, centreLabel = "total", onClick, height = 220, valueFmt = (v) => fmt(v) }) {
  const total = data.reduce((a, d) => a + d.value, 0);
  const option = useMemo(() => ({
    animation: false,
    tooltip: { ...tooltipBase, trigger: "item", formatter: (p) => `${p.marker}${p.name}: <b>${valueFmt(p.value)}</b> (${fmt(p.percent, 1)} %)` },
    legend: { bottom: 0, left: "center", textStyle: axisText, itemWidth: 10, itemHeight: 10, icon: "roundRect", selectedMode: false },
    series: [{
      type: "pie", radius: ["54%", "76%"], center: ["50%", "44%"], avoidLabelOverlap: true, label: { show: false }, emphasis: { scale: true, scaleSize: 5 },
      itemStyle: { borderColor: "#fff", borderWidth: 2 },
      data: data.map((d) => ({ name: d.name, value: d.value, itemStyle: { color: d.color } })),
    }],
    graphic: [{ type: "text", left: "center", top: "33%", style: { text: centre ?? valueFmt(total), fill: C.text, fontSize: 24, fontWeight: 700, textAlign: "center" } },
      { type: "text", left: "center", top: "47%", style: { text: centreLabel, fill: C.muted, fontSize: 11, textAlign: "center" } }],
  }), [data, centre, centreLabel, total, valueFmt]);
  const events = useMemo(() => ({ click: (p) => onClick && onClick(p.name) }), [onClick]);
  return <EChart option={option} onEvents={events} height={height} />;
}
