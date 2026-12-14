import { qs, useApi } from "../api";
import { useApp } from "../state";
import { useHeatmap } from "./useHeatmap";

/** Aggregated time series for the global filters. An exact cell id in the search box becomes a cell filter. */
export function useSeries(bucket = 3600, extra = {}) {
  const { filters } = useApp();
  const { prep } = useHeatmap();
  const q = filters.q.trim().toUpperCase();
  const cell = prep && prep.cellIndex[q] != null ? q : "";
  const path = `/api/timeseries${qs({ bucket, site: filters.site, vendor: filters.vendor, cluster: filters.cluster, cell_id: cell, ...extra })}`;
  const r = useApi(path);
  return { ...r, filterText: [cell && `cell ${cell}`, filters.site && `site ${filters.site}`, filters.vendor, filters.cluster].filter(Boolean).join(" · ") || "all cells" };
}

export const bucketPoints = (s, values) => s.ts.map((t, i) => [t, values[i]]);
