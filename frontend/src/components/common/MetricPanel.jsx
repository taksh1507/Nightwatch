import { useMemo } from "react";
import { EChart } from "../charts/ChartContainer";
import Icon from "./Icons";

/** Compact KPI. `spark` is an optional array of real [ts, value] points; it is never fabricated. */
export default function MetricPanel({ label, value, unit, sub, icon, onClick, tone, spark, sparkColor = "#087F8C", title }) {
  const option = useMemo(() => spark && spark.length > 1 ? ({
    animation: false, grid: { left: 0, right: 0, top: 2, bottom: 2 }, xAxis: { type: "time", show: false },
    yAxis: { type: "value", show: false, scale: true },
    series: [{ type: "line", data: spark, showSymbol: false, smooth: 0.3, lineStyle: { width: 1.6, color: sparkColor },
      areaStyle: { color: sparkColor + "22" } }],
  }) : null, [spark, sparkColor]);
  return (
    <button className={`kpi ${tone || ""}`} onClick={onClick} title={title || `Open ${label}`}>
      <span className="k">{icon && <Icon name={icon} size={14} />}{label}</span>
      <span className="v">{value}{unit && <small>{unit}</small>}</span>
      <span className="s">{sub}</span>
      {option && <div className="spark"><EChart option={option} height={30} /></div>}
    </button>
  );
}
