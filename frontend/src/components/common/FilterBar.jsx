import Icon from "./Icons";

/** Row of local filter controls for a panel or page. fields: [{ label, value, options: [[v, text]], onChange }] */
export default function FilterBar({ fields, search, onSearch, searchPlaceholder = "Search…", children }) {
  return (
    <div className="toolbar">
      {onSearch && (
        <label className="field"><Icon name="search" size={15} />
          <input value={search} onChange={(e) => onSearch(e.target.value)} placeholder={searchPlaceholder} aria-label={searchPlaceholder} /></label>
      )}
      {fields.map((f) => (
        <label className="field" key={f.label}>{f.label}
          <select value={f.value} onChange={(e) => f.onChange(e.target.value)} aria-label={f.label}>
            {f.options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select></label>
      ))}
      {children}
    </div>
  );
}
