import { useContext } from "react";
import { fmtTime, IstContext, useApi } from "./api";

export const Card = ({ k, v, s, cls = "" }) => (
  <div className="card">
    <div className="k">{k}</div>
    <div className={`v ${cls}`}>{v}</div>
    <div className="s">{s}</div>
  </div>
);

export function Table({ heads, rows, className = "" }) {
  return (
    <div className="tbl-scroll">
      <table className={className}>
        <thead><tr>{heads.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.length ? rows : <tr><td colSpan={heads.length} className="muted">No records</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

export const Pill = ({ kind, children }) => <span className={`pill ${kind}`}>{children}</span>;

export const Time = ({ ts }) => fmtTime(ts, useContext(IstContext));

/** Shared loading / error wrapper for views that fetch one endpoint. */
export function Fetch({ path, children, optional }) {
  const { data, error, loading } = useApi(path);
  if (loading) return <div className="muted">Loading…</div>;
  if (error) return optional ? children(null) : <div className="err">Could not load: {error}</div>;
  return children(data);
}
