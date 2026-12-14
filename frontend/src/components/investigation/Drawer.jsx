import { useEffect } from "react";
import Icon from "../common/Icons";

/** Right-hand investigation drawer shell (Esc or backdrop closes it). */
export default function Drawer({ title, subtitle, onClose, wide, actions, children }) {
  useEffect(() => {
    const on = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [onClose]);
  return (
    <>
      <div className="drawer-bg" onClick={onClose} />
      <aside className={`drawer ${wide ? "wide" : ""}`} role="dialog" aria-label={title}>
        <header>
          <div><h2>{title}</h2>{subtitle && <div className="muted small">{subtitle}</div>}</div>
          <div className="panel-tools">{actions}
            <button className="ibtn" onClick={onClose} aria-label="Close drawer"><Icon name="close" size={15} /></button></div>
        </header>
        <div className="body">{children}</div>
      </aside>
    </>
  );
}
