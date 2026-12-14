import { useState } from "react";
import { useApp, VIEWS } from "../../state";
import Icon from "../common/Icons";

const ICONS = { overview: "overview", heatmap: "heatmap", incidents: "incidents", sleeping: "sleeping", pipeline: "pipeline", answers: "answers" };

export default function NavigationRail({ open, setOpen }) {
  const { view, navigate } = useApp();
  const [anim] = useState(0);
  return (
    <nav className={`rail ${open ? "open" : ""}`} aria-label="Main navigation" data-a={anim}>
      <div className="logo"><i><Icon name="logo" size={20} /></i>{open && "NIGHTWATCH"}</div>
      {VIEWS.map(([id, label]) => (
        <a key={id} href={`#${id}`} className={`item ${view === id || (id === "heatmap" && view === "cell") ? "on" : ""}`}
          aria-current={view === id ? "page" : undefined} onClick={(e) => { e.preventDefault(); navigate(id); }}>
          <Icon name={ICONS[id]} size={20} />
          <span>{label}</span>
          {!open && <span className="tip">{label}</span>}
        </a>
      ))}
      <div className="spacer" />
      <button className="toggle" onClick={() => setOpen(!open)} aria-label={open ? "Collapse navigation" : "Expand navigation"}
        title={open ? "Collapse" : "Expand"}>
        <Icon name="menu" size={18} />
      </button>
    </nav>
  );
}
