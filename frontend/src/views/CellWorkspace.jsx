import CellDetail from "../components/investigation/CellDetail";
import { PageHead, Panel } from "../components/common/Panel";
import { useApp } from "../state";

export default function CellWorkspace() {
  const { route, navigate, setDrawerIncident } = useApp();
  return (
    <>
      <PageHead title={`Cell ${route.cell}`} right={<button className="btn" onClick={() => navigate("heatmap")}>Back to heatmap</button>}>Full-width cell workspace: traffic, counter, PRB, RRC and availability history with outage and sleeping periods.</PageHead>
      <Panel><CellDetail cellId={route.cell} height={320} setIncident={setDrawerIncident} /></Panel>
    </>
  );
}
