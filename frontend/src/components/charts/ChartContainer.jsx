import { createContext, useContext, useEffect, useRef, useState } from "react";
import { download, toCsv } from "../../api";
import Icon from "../common/Icons";
import echarts from "./echarts";

const ChartCtx = createContext({ register: () => {}, expanded: false });
export const useChartCtx = () => useContext(ChartCtx);

/** Shared ECharts wrapper: sizes to its parent, re-renders on option change, reports clicks. */
export function EChart({ option, onEvents, height }) {
  const el = useRef(null);
  const inst = useRef(null);
  const { register, expanded } = useChartCtx();
  useEffect(() => {
    inst.current = echarts.init(el.current, null, { renderer: "canvas" });
    register(inst.current);
    const ro = new ResizeObserver(() => inst.current && inst.current.resize());
    ro.observe(el.current);
    return () => { ro.disconnect(); inst.current.dispose(); inst.current = null; register(null); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { inst.current && inst.current.setOption(option, true); }, [option]);
  useEffect(() => {
    const c = inst.current;
    if (!c || !onEvents) return undefined;
    Object.entries(onEvents).forEach(([k, f]) => c.on(k, f));
    return () => Object.entries(onEvents).forEach(([k, f]) => c.off(k, f));
  }, [onEvents]);
  useEffect(() => { inst.current && inst.current.resize(); }, [expanded]);
  return <div ref={el} style={{ width: "100%", height: expanded ? "100%" : height }} />;
}

/**
 * Panel for any chart: title, filters slot, fullscreen, PNG/CSV export and loading / empty / error states.
 * csv: () => ({ header: [...], rows: [[...]] }) enables CSV export.
 */
export default function ChartContainer({ title, subtitle, loading, error, empty, emptyText = "No data for this selection",
  tools, height = 250, csv, name, className = "", tint, children }) {
  const [expanded, setExpanded] = useState(false);
  const [menu, setMenu] = useState(false);
  const chart = useRef(null);
  useEffect(() => {
    if (!expanded) return undefined;
    const on = (e) => e.key === "Escape" && setExpanded(false);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [expanded]);
  const file = (name || title).toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const exportPng = () => {
    if (!chart.current) return;
    const a = document.createElement("a");
    a.href = chart.current.getDataURL({ pixelRatio: 2, backgroundColor: "#fff" });
    a.download = `${file}.png`;
    a.click();
    setMenu(false);
  };
  const exportCsv = () => { const d = csv(); download(`${file}.csv`, toCsv(d.header, d.rows)); setMenu(false); };
  let body;
  if (loading) body = <div className="state" style={{ height }}>Loading…</div>;
  else if (error) body = <div className="state err" style={{ height }}>Could not load: {error}</div>;
  else if (empty) body = <div className="state" style={{ height }}>{emptyText}</div>;
  else body = children;
  return (
    <ChartCtx.Provider value={{ register: (c) => { chart.current = c; }, expanded }}>
      <section className={`panel chart-card ${tint ? "tint" : ""} ${expanded ? "full" : ""} ${className}`}>
        <div className="panel-head">
          <div><h2>{title}</h2>{subtitle && <div className="sub">{subtitle}</div>}</div>
          <div className="panel-tools">
            {tools}
            <div style={{ position: "relative" }}>
              <button className="ibtn" title="Export" aria-label="Export" onClick={() => setMenu(!menu)}><Icon name="download" size={15} /></button>
              {menu && (
                <div className="menu">
                  <button onClick={exportPng}>PNG image</button>
                  {csv && <button onClick={exportCsv}>CSV data</button>}
                </div>
              )}
            </div>
            <button className="ibtn" title={expanded ? "Close fullscreen (Esc)" : "Fullscreen"} aria-label="Toggle fullscreen"
              onClick={() => setExpanded(!expanded)}><Icon name={expanded ? "close" : "expand"} size={15} /></button>
          </div>
        </div>
        <div className="chart-body" style={expanded ? undefined : { minHeight: height }}>{body}</div>
      </section>
    </ChartCtx.Provider>
  );
}
