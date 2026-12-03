import type { Template, Workout } from "../lib/strength";
import { circuitDensity, circuitHistory, circuitLine, fmtKg } from "../lib/strength";
import { formatDay } from "../lib/dates";

/** A conditioning template's timed results: best, the last few, density and totals. Tracking only. */
export default function CircuitResults({ template, workouts, limit = 5 }: { template: Template; workouts: Workout[]; limit?: number }) {
  const hist = circuitHistory(template.id, workouts);
  if (!hist.length) return null;
  const score = (w: (typeof hist)[number]) => (circuitDensity(w.circuit_result) ?? 0) * (w.circuit_result.bell_kg ?? 1);
  const best = hist.reduce((a, b) => (score(b) > score(a) ? b : a), hist[0]);
  const last = hist[0];
  const totals = new Map<string, number>();
  for (const s of last.sets) totals.set(s.exercise_id, (totals.get(s.exercise_id) ?? 0) + s.reps);
  const d = circuitDensity(last.circuit_result);
  const bars = hist.slice(0, 10).reverse().map((w) => circuitDensity(w.circuit_result) ?? 0);
  const max = Math.max(0.01, ...bars);
  return (
    <div className="circ-res">
      <div className="cr-best small"><span className="muted">Best</span> <strong>{circuitLine(best.circuit_result)}</strong> <span className="muted">· {formatDay(new Date(best.started_at))}</span></div>
      <table className="cr-table small">
        <tbody>
          {hist.slice(0, limit).map((w) => (
            <tr key={w.id}><td className="muted">{formatDay(new Date(w.started_at))}</td><td className="r"><strong>{circuitLine(w.circuit_result)}</strong></td></tr>
          ))}
        </tbody>
      </table>
      {d != null && <p className="small muted" style={{ margin: 0 }}>Last time {d.toFixed(2)} rounds/min{last.circuit_result.bell_kg ? ` at ${fmtKg(last.circuit_result.bell_kg)} kg` : ""}</p>}
      {bars.length > 1 && <div className="cr-bars" role="img" aria-label="Rounds per minute, last sessions">{bars.map((b, i) => <i key={i} style={{ height: `${Math.max(6, (b / max) * 100)}%` }} />)}</div>}
    </div>
  );
}
