import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export const VIEWS = [
  ["overview", "Overview"],
  ["heatmap", "Network Heatmap"],
  ["incidents", "Incidents"],
  ["sleeping", "Sleeping Cells"],
  ["pipeline", "Pipeline & Performance"],
  ["answers", "Assessment Answers"],
];
const ALL = [...VIEWS.map((v) => v[0]), "cell"];
const fromHash = () => {
  const [v, id] = location.hash.slice(1).split("/");
  return { view: ALL.includes(v) ? v : "overview", cell: v === "cell" ? decodeURIComponent(id || "") : "" };
};

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

/** One small shared store: route, timezone, global filters and the current drill-down selections. */
export function AppProvider({ children }) {
  const [route, setRoute] = useState(fromHash());
  const [ist, setIst] = useState(false);
  const [filters, setFilters] = useState({ site: "", vendor: "", cluster: "", q: "" });
  const [drawerCell, setDrawerCell] = useState(null);       // cell id shown in the right-hand drawer
  const [drawerTs, setDrawerTs] = useState(null);           // interval clicked on the heatmap, marked on the drawer charts
  const [drawerIncident, setDrawerIncident] = useState(null);
  const [drawerSleep, setDrawerSleep] = useState(null);     // sleeping-cell record
  const [incFilter, setIncFilter] = useState({ classification: "", site: "", from: "", to: "" });
  const [statusSel, setStatusSel] = useState(null);         // heatmap state code highlighted via legend / availability chart
  const [vendorSel, setVendorSel] = useState("");
  const [range, setRange] = useState(null);                 // [fromTs, toTs] selected on a chart, applied to the heatmap

  useEffect(() => {
    const on = () => setRoute(fromHash());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  const navigate = useCallback((view, patch = {}) => {
    if (patch.incFilter) setIncFilter((f) => ({ ...f, ...patch.incFilter }));
    if ("statusSel" in patch) setStatusSel(patch.statusSel);
    if (patch.vendor !== undefined) setFilters((f) => ({ ...f, vendor: patch.vendor }));
    if (patch.range !== undefined) setRange(patch.range);
    location.hash = view === "cell" ? `cell/${encodeURIComponent(patch.cell || "")}` : view;
    window.scrollTo({ top: 0 });
  }, []);

  const value = useMemo(() => ({
    route, view: route.view, ist, setIst, filters, setFilters, drawerCell, setDrawerCell, drawerTs,
    openCell: (id, ts = null) => { setDrawerTs(ts); setDrawerCell(id); }, drawerIncident, setDrawerIncident,
    drawerSleep, setDrawerSleep, incFilter, setIncFilter, statusSel, setStatusSel, vendorSel, setVendorSel, range, setRange, navigate,
  }), [route, ist, filters, drawerCell, drawerTs,drawerIncident, drawerSleep, incFilter, statusSel, vendorSel, range, navigate]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
