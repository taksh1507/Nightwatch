import { useEffect, useState } from "react";
import { IstContext } from "./api";
import Answers from "./views/Answers";
import Heatmap from "./views/Heatmap";
import Incidents from "./views/Incidents";
import Overview from "./views/Overview";
import Pipeline from "./views/Pipeline";
import Sleeping from "./views/Sleeping";

const VIEWS = [
  ["overview", "Overview", Overview],
  ["heatmap", "Network Heatmap", Heatmap],
  ["incidents", "Incidents", Incidents],
  ["sleeping", "Sleeping Cells", Sleeping],
  ["pipeline", "Pipeline & Performance", Pipeline],
  ["answers", "Assessment Answers", Answers],
];

const current = () => (VIEWS.some((v) => v[0] === location.hash.slice(1)) ? location.hash.slice(1) : "overview");

export default function App() {
  const [view, setView] = useState(current());
  const [ist, setIst] = useState(false);
  useEffect(() => {
    const on = () => setView(current());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const View = VIEWS.find((v) => v[0] === view)[2];
  return (
    <IstContext.Provider value={ist}>
      <header>
        <div className="brand">NIGHTWATCH <span>Network Intelligence &amp; Incident Monitoring</span></div>
        <nav>
          {VIEWS.map(([id, label]) => (
            <a key={id} href={`#${id}`} className={view === id ? "on" : ""}>{label}</a>
          ))}
        </nav>
        <label className="tz"><input type="checkbox" checked={ist} onChange={(e) => setIst(e.target.checked)} /> Show IST</label>
      </header>
      <main><section className="view on"><View /></section></main>
    </IstContext.Provider>
  );
}
