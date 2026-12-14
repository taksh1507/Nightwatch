import { createContext, useCallback, useEffect, useState } from "react";

export const IstContext = createContext(false);

export async function api(path) {
  const r = await fetch(path);
  if (!r.ok) {
    const body = await r.json().catch(() => ({}));
    throw new Error(body.detail || r.statusText);
  }
  return r.json();
}

/** Fetch a JSON endpoint once and expose {data, error, loading}. */
export function useApi(path) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const load = useCallback(() => {
    setState({ data: null, error: null, loading: true });
    api(path).then(
      (data) => setState({ data, error: null, loading: false }),
      (e) => setState({ data: null, error: e.message, loading: false })
    );
  }, [path]);
  useEffect(load, [load]);
  return state;
}

export const fmt = (n, d = 0) =>
  n == null ? "–" : Number(n).toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d });
export const gb = (bytes) => fmt(bytes / 1e9, 2) + " GB";
export const dur = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.round((s % 3600) / 60)}m` : `${Math.round(s / 60)}m`);
export const fmtTime = (ts, ist) =>
  new Date((ts + (ist ? 19800 : 0)) * 1000).toISOString().replace("T", " ").slice(0, 16) + (ist ? " IST" : " UTC");

export const STATE_COLORS = ["#4a5362", "#1f8a54", "#d9a21b", "#e5484d", "#6a4c93"];
export const STATE_NAMES = ["Missing", "Available", "Partially available", "Down", "Decommissioned"];
