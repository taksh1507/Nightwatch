import { Component } from "react";
import DashboardLayout from "./components/layout/DashboardLayout";
import { AppProvider, useApp } from "./state";
import Answers from "./views/Answers";
import CellWorkspace from "./views/CellWorkspace";
import Heatmap from "./views/Heatmap";
import Incidents from "./views/Incidents";
import Overview from "./views/Overview";
import Pipeline from "./views/Pipeline";
import Sleeping from "./views/Sleeping";

const PAGES = { overview: Overview, heatmap: Heatmap, incidents: Incidents, sleeping: Sleeping, pipeline: Pipeline, answers: Answers, cell: CellWorkspace };

class Boundary extends Component {
  state = { err: null };
  static getDerivedStateFromError(err) { return { err }; }
  componentDidUpdate(prev) { if (prev.k !== this.props.k && this.state.err) this.setState({ err: null }); }
  render() { return this.state.err ? <div className="note">This view failed to render: {String(this.state.err.message)}</div> : this.props.children; }
}

function Routes() {
  const { view, route } = useApp();
  const Page = PAGES[view];
  return <Boundary k={view + route.cell}><Page /></Boundary>;
}

export default function App() {
  return (
    <AppProvider>
      <DashboardLayout><Routes /></DashboardLayout>
    </AppProvider>
  );
}
