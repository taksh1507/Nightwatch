import { useApp } from "../../state";
import CellDetail from "./CellDetail";
import Drawer from "./Drawer";

export default function CellDrawer({ cellId, onClose }) {
  const { navigate, setDrawerIncident, drawerTs } = useApp();
  return (
    <Drawer title={`Cell ${cellId}`} subtitle="Cell investigation" onClose={onClose}
      actions={<button className="btn" onClick={() => { onClose(); navigate("cell", { cell: cellId }); }}>Open workspace</button>}>
      <CellDetail cellId={cellId} focusTs={drawerTs} height={210} setIncident={(id) => { onClose(); setDrawerIncident(id); }} />
    </Drawer>
  );
}
