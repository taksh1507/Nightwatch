import { fmtTime, useApi } from "../../api";
import { useHeatmap } from "../../hooks/useHeatmap";
import { useApp, VIEWS } from "../../state";
import Icon from "../common/Icons";

export default function Header() {
  const { view, ist, setIst, filters, setFilters, route } = useApp();
  const { data: s } = useApi("/api/summary");
  const { prep } = useHeatmap();
  const title = view === "cell" ? `Cell ${route.cell}` : VIEWS.find((v) => v[0] === view)[1];
  const set = (k) => (e) => setFilters({ ...filters, [k]: e.target.value });
  return (
    <header className="topbar">
      <div className="brand">NIGHTWATCH<small>Network Intelligence &amp; Incident Monitoring</small></div>
      <div className="page">
        <b>{title}</b>
        <span>{s ? `Historical replay · ${fmtTime(s.t0, ist)} → ${fmtTime(s.t1 + 300, ist)}` : "Loading period…"}</span>
      </div>
      <div className="grow" />
      <label className="field"><Icon name="search" size={15} />
        <input placeholder="Search cell (e.g. MH3238-2)" value={filters.q} onChange={set("q")} aria-label="Search cell" /></label>
      <label className="field">Site
        <select value={filters.site} onChange={set("site")} aria-label="Site filter">
          <option value="">All sites</option>{prep?.sites.map((x) => <option key={x}>{x}</option>)}</select></label>
      <label className="field">Vendor
        <select value={filters.vendor} onChange={set("vendor")} aria-label="Vendor filter">
          <option value="">All</option>{prep?.vendors.map((x) => <option key={x}>{x}</option>)}</select></label>
      <label className="field">Cluster
        <select value={filters.cluster} onChange={set("cluster")} aria-label="Cluster filter">
          <option value="">All</option>{prep?.clusters.map((x) => <option key={x}>{x}</option>)}</select></label>
      {(filters.q || filters.site || filters.vendor || filters.cluster) && (
        <button className="btn" onClick={() => setFilters({ site: "", vendor: "", cluster: "", q: "" })}>Clear filters</button>
      )}
      <div className="seg" role="group" aria-label="Timezone">
        <button className={!ist ? "on" : ""} onClick={() => setIst(false)}>UTC</button>
        <button className={ist ? "on" : ""} onClick={() => setIst(true)}>IST</button>
      </div>
    </header>
  );
}
