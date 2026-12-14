import { useEffect, useRef } from "react";
import { Fetch, Pill, Table, Time } from "../components";

const W = 560;
const H = 90;

/** Tiny canvas bar chart. points: [slot, value, flag]; flagged bars are red. */
function Spark({ points, n, max, colour = "#3b9eff", extra }) {
  const ref = useRef(null);
  useEffect(() => {
    const g = ref.current.getContext("2d");
    g.clearRect(0, 0, W, H);
    points.forEach(([s, v, flag]) => {
      const y = Math.max(1, (v / max) * (H - 4));
      g.fillStyle = flag ? "#e5484d" : colour;
      g.fillRect((s / n) * W, H - y, Math.max(1, W / n), y);
    });
    if (extra) extra(g);
  }, [points, n, max, colour, extra]);
  return <canvas ref={ref} width={W} height={H} />;
}

export default function CellPanel({ cellId, t0, step, n }) {
  return (
    <div className="panel" style={{ display: "block" }}>
      <Fetch path={`/api/cells/${encodeURIComponent(cellId)}`}>
        {(d) => {
          const c = d.cell;
          const slot = (r) => (r[0] - t0) / step;
          const traffic = d.readings.map((r) => [slot(r), r[2], r[7]]);
          const prb = d.readings.filter((r) => r[4] != null).map((r) => [slot(r), r[4], 0]);
          const availBar = (g) => {
            g.fillStyle = "#1f8a54aa";
            d.readings.forEach((r) => g.fillRect((slot(r) / n) * W, 0, Math.max(1, W / n), 2 + (1 - r[6] / 300) * 8));
          };
          return (
            <>
              <h2 style={{ marginTop: 0 }}>
                {c.cell_id}{" "}
                <span className="muted">
                  site {c.site_id} · cluster {c.cluster} · {c.vendor} · {c.band_mhz} MHz · {c.status}
                  {c.decommissioned_at ? ` (${c.decommissioned_at})` : ""}
                </span>
              </h2>
              <div className="grid2">
                <div>
                  <Spark points={traffic} n={n} max={Math.max(1, ...traffic.map((p) => p[1]))} />
                  <div className="muted">Traffic per interval (bytes), counter resets in red</div>
                  <Spark points={prb} n={n} max={100} extra={availBar} />
                  <div className="muted">PRB % (blue); green ticks at the top grow with lost availability</div>
                </div>
                <div>
                  <Table className="kv" heads={["Fact", "Value"]} rows={[
                    <tr key="a"><td>Readings</td><td>{d.readings.length}</td></tr>,
                    <tr key="b"><td>Missing intervals</td><td>{d.missing_intervals}</td></tr>,
                    <tr key="c"><td>Counter resets</td><td>{d.counter_resets}</td></tr>,
                  ]} />
                  <h2>Incidents</h2>
                  <Table heads={["Start", "End", "Class"]} rows={d.incidents.map((i) => (
                    <tr key={i.id}><td><Time ts={i.start_ts} /></td><td><Time ts={i.end_ts} /></td>
                      <td><Pill kind={i.planned ? "planned" : "unplanned"}>{i.planned ? "planned" : "unplanned"}</Pill></td></tr>
                  ))} />
                  <h2>Sleeping evidence</h2>
                  <Table heads={["Period", "Confidence"]} rows={d.sleeping.map((s) => (
                    <tr key={s.id}><td><Time ts={s.start_ts} /> → <Time ts={s.end_ts} /></td><td><Pill kind={s.confidence}>{s.confidence}</Pill></td></tr>
                  ))} />
                </div>
              </div>
            </>
          );
        }}
      </Fetch>
    </div>
  );
}
