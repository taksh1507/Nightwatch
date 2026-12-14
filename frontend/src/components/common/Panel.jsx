export function PageHead({ title, children, right }) {
  return (
    <div className="page-head">
      <div><h1>{title}</h1>{children && <p>{children}</p>}</div>
      {right}
    </div>
  );
}

export function Panel({ title, subtitle, tools, className = "", children, tint }) {
  return (
    <section className={`panel ${tint ? "tint" : ""} ${className}`}>
      {(title || tools) && (
        <div className="panel-head">
          <div>{title && <h2>{title}</h2>}{subtitle && <div className="sub">{subtitle}</div>}</div>
          <div className="panel-tools">{tools}</div>
        </div>
      )}
      {children}
    </section>
  );
}

/** Loading / error gate for a page-level fetch result. */
export function Gate({ r, children }) {
  if (r.loading) return <div className="state">Loading…</div>;
  if (r.error) return <div className="state err">Could not load data: {r.error}</div>;
  return children(r.data);
}
