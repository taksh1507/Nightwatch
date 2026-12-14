import { useState } from "react";
import CellDrawer from "../investigation/CellDrawer";
import IncidentDrawer from "../investigation/IncidentDrawer";
import SleepingDrawer from "../investigation/SleepingDrawer";
import { useApp } from "../../state";
import Header from "./Header";
import NavigationRail from "./NavigationRail";

export default function DashboardLayout({ children }) {
  const [open, setOpen] = useState(false);
  const { drawerCell, setDrawerCell, drawerIncident, setDrawerIncident, drawerSleep, setDrawerSleep } = useApp();
  return (
    <div className={`shell ${open ? "open" : ""}`}>
      <NavigationRail open={open} setOpen={setOpen} />
      <Header />
      <main className="content">{children}</main>
      {drawerCell && <CellDrawer cellId={drawerCell} onClose={() => setDrawerCell(null)} />}
      {drawerIncident != null && <IncidentDrawer id={drawerIncident} onClose={() => setDrawerIncident(null)} />}
      {drawerSleep && <SleepingDrawer item={drawerSleep} onClose={() => setDrawerSleep(null)} />}
    </div>
  );
}
