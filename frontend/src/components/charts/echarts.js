import { BarChart, CustomChart, LineChart, PieChart, ScatterChart } from "echarts/charts";
import { DataZoomComponent, GridComponent, LegendComponent, MarkAreaComponent, MarkLineComponent, TooltipComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { C, FONT } from "../../theme";

echarts.use([BarChart, CustomChart, LineChart, PieChart, ScatterChart, DataZoomComponent, GridComponent, LegendComponent,
  MarkAreaComponent, MarkLineComponent, TooltipComponent, CanvasRenderer]);

export const axisText = { color: C.muted, fontSize: 11, fontFamily: FONT };
export const tooltipBase = {
  backgroundColor: "#172528f2", borderWidth: 0, padding: [7, 10], textStyle: { color: "#fff", fontSize: 12, fontFamily: FONT },
  extraCssText: "border-radius:8px;box-shadow:0 6px 18px #0f181b44;",
};
export const gridBase = { left: 52, right: 16, top: 30, bottom: 28, containLabel: false };
export const axisLine = { lineStyle: { color: C.border } };
export const splitLine = { lineStyle: { color: "#e9efee" } };
export const gradient = (c) => new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: c + "55" }, { offset: 1, color: c + "05" }]);
export default echarts;
