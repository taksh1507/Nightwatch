import { useCallback, useEffect, useState } from "react";

const cache = new Map();      // resolved GET responses (the database is read-only here)
const inflight = new Map();   // identical simultaneous requests share one fetch

export function api(path) {
  if (cache.has(path)) return Promise.resolve(cache.get(path));
  if (inflight.has(path)) return inflight.get(path);
  const p = fetch(path).then(async (r) => {
    if (!r.ok) {
      const body = await r.json().catch(() => ({}));
      throw new Error(body.detail || r.statusText);
    }
    const data = await r.json();
    cache.set(path, data);
    return data;
  }).finally(() => inflight.delete(path));
  inflight.set(path, p);
  return p;
}

/** Fetch a JSON endpoint and expose {data, error, loading}. A null path means "idle". */
export function useApi(path) {
  const [state, setState] = useState({ data: null, error: null, loading: !!path });
  const load = useCallback(() => {
    if (!path) return setState({ data: null, error: null, loading: false });
    setState((s) => (s.loading && !s.data ? s : { data: cache.get(path) ?? null, error: null, loading: !cache.has(path) }));
    let live = true;
    api(path).then(
      (data) => live && setState({ data, error: null, loading: false }),
      (e) => live && setState({ data: null, error: e.message, loading: false })
    );
    return () => { live = false; };
  }, [path]);
  useEffect(load, [load]);
  return state;
}

export const qs = (o) => {
  const p = Object.entries(o).filter(([, v]) => v !== "" && v != null).map(([k, v]) => `${k}=${encodeURIComponent(v)}`);
  return p.length ? "?" + p.join("&") : "";
};

export const fmt = (n, d = 0) =>
  n == null || Number.isNaN(Number(n)) ? "–" : Number(n).toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
export const gb = (bytes, d = 2) => fmt(bytes / 1e9, d) + " GB";
export const dur = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.round((s % 3600) / 60)}m` : `${Math.round(s / 60)}m`);
export const IST_SEC = 19800;
export const shift = (ts, ist) => ts + (ist ? IST_SEC : 0);
export const fmtTime = (ts, ist) =>
  new Date(shift(ts, ist) * 1000).toISOString().replace("T", " ").slice(0, 16) + (ist ? " IST" : " UTC");
export const fmtShort = (ts, ist) => new Date(shift(ts, ist) * 1000).toISOString().slice(5, 16).replace("T", " ");
export const pct = (a, b, d = 1) => (b ? fmt((100 * a) / b, d) + " %" : "–");

export function download(name, text, type = "text/csv") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
export const toCsv = (header, rows) =>
  [header, ...rows].map((r) => r.map((v) => (v == null ? "" : `"${String(v).replaceAll('"', '""')}"`)).join(",")).join("\n");
