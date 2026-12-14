import { useMemo } from "react";
import { useApi } from "../api";

const groupBy = (list, key) => {
  const m = {};
  list.forEach((x) => (m[x[key]] ||= []).push(x));
  return m;
};

/** Heatmap payload plus decoded state bytes (1 byte per cell-interval) and lookup indexes. Decoded once per payload. */
export function useHeatmap() {
  const { data, error, loading } = useApi("/api/heatmap");
  const prep = useMemo(() => {
    if (!data) return null;
    const raw = Uint8Array.from(atob(data.states), (c) => c.charCodeAt(0));
    return {
      raw,
      maint: groupBy(data.maintenance, "site_id"),
      inc: groupBy(data.incidents, "site_id"),
      sleep: groupBy(data.sleeping, "cell_id"),
      cellIndex: Object.fromEntries(data.cells.map((c, i) => [c.id, i])),
      vendors: [...new Set(data.cells.map((c) => c.vendor))].sort(),
      clusters: [...new Set(data.cells.map((c) => c.cluster))].sort(),
      sites: [...new Set(data.cells.map((c) => c.site))].sort(),
    };
  }, [data]);
  return { data, prep, error, loading };
}

/** Counts per state code over the cells selected by `keep(cell)`. */
export function stateCounts(data, prep, keep = () => true) {
  const n = data.n_slots;
  const out = [0, 0, 0, 0, 0];
  data.cells.forEach((c, i) => {
    if (!keep(c)) return;
    for (let s = 0; s < n; s++) out[prep.raw[i * n + s]]++;
  });
  return out;
}
