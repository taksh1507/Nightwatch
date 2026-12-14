import { useMemo, useState } from "react";

/**
 * Sortable table. columns: [{ key, label, render?(row), sort?(row) => comparable, align?, nosort? }].
 * rowClass(row) adds a class; onRow(row) makes rows clickable. Large tables scroll inside the component.
 */
export default function DataTable({ columns, rows, onRow, rowKey, selected, empty = "No records", maxHeight, initialSort }) {
  const [sort, setSort] = useState(initialSort || null);   // { key, dir }
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    const get = col.sort || ((r) => r[col.key]);
    return [...rows].sort((a, b) => {
      const x = get(a), y = get(b);
      return (x > y ? 1 : x < y ? -1 : 0) * (sort.dir === "asc" ? 1 : -1);
    });
  }, [rows, sort, columns]);
  const toggle = (c) => !c.nosort && setSort((s) => (s?.key === c.key ? { key: c.key, dir: s.dir === "asc" ? "desc" : "asc" } : { key: c.key, dir: "asc" }));
  return (
    <div className="tbl-scroll" style={maxHeight ? { maxHeight } : undefined}>
      <table>
        <thead>
          <tr>{columns.map((c) => (
            <th key={c.key} className={c.nosort ? "" : "sortable"} style={{ textAlign: c.align }} onClick={() => toggle(c)}
              aria-sort={sort?.key === c.key ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}>
              {c.label}{sort?.key === c.key ? (sort.dir === "asc" ? " ▲" : " ▼") : ""}
            </th>))}</tr>
        </thead>
        <tbody>
          {sorted.length ? sorted.map((r) => (
            <tr key={rowKey(r)} className={`${onRow ? "click" : ""} ${selected && selected(r) ? "sel" : ""}`} onClick={onRow ? () => onRow(r) : undefined}>
              {columns.map((c) => <td key={c.key} style={{ textAlign: c.align }}>{c.render ? c.render(r) : r[c.key]}</td>)}
            </tr>
          )) : <tr><td colSpan={columns.length} className="muted">{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
