import { useEffect, useMemo, useRef, useState } from "react";
import { fmtShort, fmtTime } from "../../api";
import { STATE_COLORS, STATE_NAMES } from "../../theme";

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const RGB = STATE_COLORS.map(rgb);
const pack = ([r, g, b]) => (255 << 24) | (b << 16) | (g << 8) | r;     // little-endian RGBA
const mixWhite = (c, k) => c.map((v) => Math.round(v + (255 - v) * k));

/** Rows kept by the global filters (search matches cell or site id). */
export function filterRows(data, f) {
  const needle = (f.q || "").trim().toLowerCase();
  return data.cells.map((cell, index) => ({ cell, index })).filter(({ cell }) =>
    (!needle || cell.id.toLowerCase().includes(needle) || cell.site.toLowerCase().includes(needle)) &&
    (!f.site || cell.site === f.site) && (!f.vendor || cell.vendor === f.vendor) && (!f.cluster || cell.cluster === f.cluster));
}

/**
 * Canvas heatmap (one pixel block per cell-interval; never one DOM element per cell).
 * cw/ch: pixels per interval / per cell row. range: [firstSlot, lastSlotExclusive]. compact: fit to the container width.
 */
export default function HeatmapCanvas({ data, prep, rows, cw = 2, ch = 3, range, overlays = { maint: true, inc: true, sleep: true },
  statusSel = null, compact = false, height, ist, onSelect, fullHeight, selectedCell }) {
  const cv = useRef(null);
  const [tip, setTip] = useState(null);
  const n = data.n_slots;
  const [s0, s1] = range || [0, n];
  const width = (s1 - s0) * cw;

  useEffect(() => {
    const c = cv.current;
    c.width = width;
    c.height = Math.max(1, rows.length * ch);
    const g = c.getContext("2d");
    const img = g.createImageData(c.width, c.height);
    const px = new Uint32Array(img.data.buffer);
    const pal = RGB.map((col, i) => pack(statusSel == null || statusSel === i ? col : mixWhite(col, 0.86)));
    const gap = ch >= 3 ? 1 : 0;
    rows.forEach(({ index }, r) => {
      for (let s = s0; s < s1; s++) {
        const color = pal[prep.raw[index * n + s]];
        for (let dy = 0; dy < ch - gap; dy++) {
          const base = (r * ch + dy) * c.width + (s - s0) * cw;
          for (let dx = 0; dx < cw; dx++) px[base + dx] = color;
        }
      }
    });
    g.putImageData(img, 0, 0);
    const X = (ts) => ((ts - data.t0) / data.step - s0) * cw;
    if (s0 < 288 && s1 > 288) { g.fillStyle = "#123C4666"; g.fillRect((288 - s0) * cw, 0, 1, c.height); }
    rows.forEach(({ cell }, r) => {
      if (overlays.maint) (prep.maint[cell.site] || []).forEach((m) => { g.fillStyle = "#648DA044"; g.fillRect(X(m.start_utc), r * ch, X(m.end_utc) - X(m.start_utc), ch); });
      if (overlays.inc) (prep.inc[cell.site] || []).forEach((m) => { g.strokeStyle = "#172528"; g.lineWidth = 1; g.strokeRect(X(m.start_ts) + 0.5, r * ch + 0.5, Math.max(1, X(m.end_ts) - X(m.start_ts) - 1), Math.max(1, ch - 1)); });
      if (overlays.sleep) (prep.sleep[cell.id] || []).forEach((m) => { g.fillStyle = m.confidence === "high" ? "#087F8C" : "#E9A23B"; g.fillRect(X(m.start_ts), r * ch + Math.max(0, ch - 2), Math.max(2, X(m.end_ts) - X(m.start_ts)), Math.min(2, ch)); });
    });
    if (selectedCell) {
      const r = rows.findIndex((x) => x.cell.id === selectedCell);
      if (r >= 0) { g.strokeStyle = "#087F8C"; g.lineWidth = 2; g.strokeRect(1, r * ch, c.width - 2, ch); }
    }
  }, [data, prep, rows, cw, ch, s0, s1, overlays, statusSel, width, n, selectedCell]);

  const locate = (e) => {
    const b = cv.current.getBoundingClientRect();
    const r = Math.floor(((e.clientY - b.top) / b.height) * rows.length);
    const s = s0 + Math.floor(((e.clientX - b.left) / b.width) * (s1 - s0));
    return r >= 0 && r < rows.length && s >= s0 && s < s1 ? { row: rows[r], s } : null;
  };
  const onMove = (e) => {
    const L = locate(e);
    if (!L) return setTip(null);
    const ts = data.t0 + L.s * data.step;
    const cell = L.row.cell;
    const inc = (prep.inc[cell.site] || []).find((m) => ts >= m.start_ts && ts < m.end_ts);
    const mw = (prep.maint[cell.site] || []).find((m) => ts >= m.start_utc && ts < m.end_utc);
    const sl = (prep.sleep[cell.id] || []).find((m) => ts > m.start_ts && ts <= m.end_ts);
    setTip({ x: Math.min(e.clientX + 14, window.innerWidth - 300), y: Math.min(e.clientY + 14, window.innerHeight - 150), cell, ts,
      state: prep.raw[L.row.index * n + L.s], inc, mw, sl });
  };
  const ticks = useMemo(() => { const a = []; for (let k = Math.ceil(s0 / 72) * 72; k < s1; k += 72) a.push(k); return a; }, [s0, s1]);
  const yticks = useMemo(() => { const a = []; for (let i = 0; i < rows.length; i += Math.max(1, Math.round(rows.length / 5 / 10) * 10)) a.push(i); return a; }, [rows.length]);
  const cssH = height || (compact ? undefined : rows.length * ch);
  return (
    <div className={`hm-wrap ${compact ? "compact" : ""} ${fullHeight ? "" : compact ? "" : "tall"}`}>
      <div style={{ width: compact ? "100%" : width + 34, display: "flex" }}>
        <div style={{ width: 34, flex: "none", position: "relative", paddingTop: 22, height: (cssH || rows.length * ch) + 22 }} aria-hidden="true">
          {yticks.map((i) => (
            <span key={i} style={{ position: "absolute", right: 4, top: 22 + (i / Math.max(1, rows.length)) * (cssH || rows.length * ch) - 5, fontSize: 10, color: "#647579" }}>{i + 1}</span>
          ))}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="ruler" style={{ position: "relative" }}>
            {ticks.map((k) => (
              <span key={k} className={k === 288 ? "day" : ""} style={{ left: `${((k - s0) / (s1 - s0)) * 100}%` }}>{fmtShort(data.t0 + k * data.step, ist)}</span>
            ))}
          </div>
          <canvas ref={cv} style={{ width: "100%", height: cssH ? cssH : "auto", cursor: "crosshair" }}
            onMouseMove={onMove} onMouseLeave={() => setTip(null)}
            onClick={(e) => { const L = locate(e); if (L && onSelect) onSelect(L.row.cell.id, data.t0 + L.s * data.step); }} />
        </div>
      </div>
      {tip && (
        <div className="tip" style={{ left: tip.x, top: tip.y }}>
          <b>{tip.cell.id}</b> · site {tip.cell.site} · {tip.cell.vendor} · {tip.cell.cluster}<br />
          {fmtTime(tip.ts, ist)}<br />
          <span style={{ color: ["#B6C1C5", "#6fd1b0", "#f3c26b", "#ff8d89", "#9fb0b8"][tip.state] }}>● {STATE_NAMES[tip.state]}</span>
          {tip.inc && <><br />Site incident #{tip.inc.incident_id} ({tip.inc.classification})</>}
          {tip.mw && <><br />Maintenance window {tip.mw.ticket}</>}
          {tip.sl && <><br />Sleeping-cell period ({tip.sl.confidence})</>}
          <br /><span style={{ opacity: 0.7 }}>Click for traffic, PRB, RRC and availability</span>
        </div>
      )}
    </div>
  );
}
