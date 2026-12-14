export const Pill = ({ kind, children }) => <span className={`pill ${kind}`}>{children ?? kind}</span>;

/** Small segmented control used inside chart panels. */
export function Segmented({ value, options, onChange, label }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} className={value === v ? "on" : ""} onClick={() => onChange(v)}>{text}</button>
      ))}
    </div>
  );
}
