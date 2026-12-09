import { useEffect, useMemo, useState } from "react";
import type { E1rmFormula, Exercise, WSet, Workout } from "../lib/strength";
import { MUSCLE_LABEL, bestE1rm, e1rm, fmtKg, fmtTonnage, volume } from "../lib/strength";
import { muscleColor } from "./liftUi";

/** One exercise's history, opened from the clock button in the workout logger: past sessions, records and the
 *  e1RM trend, with a way to copy the last session into today's sets. */
export default function LiftHistorySheet({ open, exercise, workouts, formula, excludeId, before, onClose, onCopy }: {
  open: boolean;
  exercise: Exercise | null;
  workouts: Workout[];
  formula: E1rmFormula;
  excludeId?: string;
  before: string;
  onClose: () => void;
  onCopy: (sets: WSet[]) => void;
}) {
  const [tab, setTab] = useState<"sessions" | "records" | "chart">("sessions");
  const [all, setAll] = useState(false);
  useEffect(() => { if (open) { setTab("sessions"); setAll(false); } }, [open, exercise?.id]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Newest first: each session's sets for this exercise
  const sessions = useMemo(() => {
    if (!exercise) return [];
    return workouts
      .filter((w) => w.id !== excludeId && w.started_at < before)
      .map((w) => ({ w, sets: w.sets.filter((s) => s.exercise_id === exercise.id).sort((a, b) => a.set_number - b.set_number) }))
      .filter((x) => x.sets.length > 0)
      .sort((a, b) => (a.w.started_at < b.w.started_at ? 1 : -1));
  }, [exercise, workouts, excludeId, before]);

  const rec = useMemo(() => {
    let best: { v: number; s: WSet; at: string } | null = null;
    let heavy: { s: WSet; at: string } | null = null;
    let vol: { v: number; at: string } | null = null;
    for (const { w, sets } of sessions) {
      for (const s of sets) {
        const v = e1rm(s, formula);
        if (v != null && (!best || v > best.v)) best = { v, s, at: w.started_at };
        if (s.set_type !== "warmup" && s.weight_kg > 0 && (!heavy || s.weight_kg > heavy.s.weight_kg || (s.weight_kg === heavy.s.weight_kg && s.reps > heavy.s.reps))) heavy = { s, at: w.started_at };
      }
      const v = volume(sets);
      if (v > 0 && (!vol || v > vol.v)) vol = { v, at: w.started_at };
    }
    return { best, heavy, vol };
  }, [sessions, formula]);

  // e1RM per session, oldest first, for the chart and the 12-week change
  const trend = useMemo(() => sessions.map(({ w, sets }) => ({ at: w.started_at, v: bestE1rm(sets, formula) })).filter((x): x is { at: string; v: number } => x.v != null).reverse(), [sessions, formula]);
  const change12 = useMemo(() => {
    if (trend.length < 2) return null;
    const last = trend[trend.length - 1];
    const cut = new Date(new Date(last.at).getTime() - 84 * 86400000).toISOString();
    const base = trend.find((x) => x.at >= cut) ?? trend[0];
    return base === last ? null : ((last.v - base.v) / base.v) * 100;
  }, [trend]);

  const d = (iso: string) => new Date(iso).toLocaleDateString("en-IE", { weekday: "short", day: "numeric", month: "short" });
  const dShort = (iso: string) => new Date(iso).toLocaleDateString("en-IE", { day: "numeric", month: "short" });
  const setTxt = (s: WSet) => `${s.set_type === "warmup" ? "W " : s.set_type === "drop" ? "D " : s.set_type === "failure" ? "F " : ""}${fmtKg(s.weight_kg)} × ${s.reps}${s.rpe != null ? ` @${s.rpe}` : ""}`;
  const shown = all ? sessions.slice(0, 40) : sessions.slice(0, 6);
  const tabBtn = (k: typeof tab, l: string) => <button type="button" className={tab === k ? "on" : ""} aria-pressed={tab === k} onClick={() => setTab(k)} tabIndex={open ? 0 : -1}>{l}</button>;

  return (
    <>
      <div className={`sheet-backdrop${open ? " open" : ""}`} onClick={onClose} aria-hidden="true" />
      <div className={`sheet lh-sheet${open ? " open" : ""}`} role="dialog" aria-modal="true" aria-label={`${exercise?.name ?? "Exercise"} history`} aria-hidden={!open}>
        <span className="sheet-handle" aria-hidden="true" />
        <div className="lh-head">
          {exercise && <span className="mchip" style={{ ["--c" as string]: muscleColor(exercise.muscle) }}><i aria-hidden="true" />{MUSCLE_LABEL[exercise.muscle]}</span>}
          <button type="button" className="link small" onClick={onClose} tabIndex={open ? 0 : -1}>Close</button>
        </div>
        <h2 className="lh-title">{exercise?.name ?? "Exercise"}</h2>
        <div className="lh-tabs" role="group" aria-label="Show">{tabBtn("sessions", "Sessions")}{tabBtn("records", "Records")}{tabBtn("chart", "Chart")}</div>
        <div className="sheet-body lh-body">
          {sessions.length === 0 && <p className="muted small">No sessions with this exercise yet.</p>}

          {tab === "sessions" && sessions.length > 0 && (
            <>
              {shown.map(({ w, sets }) => {
                const top = bestE1rm(sets, formula);
                return (
                  <div key={w.id} className="lh-sess">
                    <div className="lh-sess-top">
                      <span><strong>{d(w.started_at)}</strong> <span className="muted">· {w.name}</span></span>
                      <span className="muted">e1RM <strong className="ink">{top != null ? fmtKg(Math.round(top * 10) / 10) : "–"}</strong></span>
                    </div>
                    <div className="lh-sets">
                      {sets.map((s, i) => {
                        const v = e1rm(s, formula);
                        const pr = rec.best && v != null && rec.best.at === w.started_at && Math.abs(v - rec.best.v) < 1e-6;
                        return <span key={i} className={`${s.set_type === "warmup" ? "w" : ""}${pr ? " pr" : ""}`} title={pr ? "Best e1RM" : undefined}>{setTxt(s)}</span>;
                      })}
                    </div>
                    {w.notes && <p className="lh-note">{w.notes}</p>}
                  </div>
                );
              })}
              {!all && sessions.length > 6 && <button type="button" className="link small" style={{ marginTop: 8 }} onClick={() => setAll(true)} tabIndex={open ? 0 : -1}>Show more</button>}
            </>
          )}

          {tab === "records" && sessions.length > 0 && (
            <div className="lh-recs">
              <div><span className="small muted">Best e1RM</span><strong>{rec.best ? `${fmtKg(Math.round(rec.best.v * 10) / 10)} kg` : "–"}</strong><span className="small muted">{rec.best ? `${setTxt(rec.best.s)}, ${dShort(rec.best.at)}` : ""}</span></div>
              <div><span className="small muted">Heaviest set</span><strong>{rec.heavy ? `${fmtKg(rec.heavy.s.weight_kg)} × ${rec.heavy.s.reps}` : "–"}</strong><span className="small muted">{rec.heavy ? dShort(rec.heavy.at) : ""}</span></div>
              <div><span className="small muted">Best session volume</span><strong>{rec.vol ? fmtTonnage(rec.vol.v) : "–"}</strong><span className="small muted">{rec.vol ? dShort(rec.vol.at) : ""}</span></div>
              <div><span className="small muted">Sessions</span><strong>{sessions.length}</strong><span className="small muted">since {dShort(sessions[sessions.length - 1].w.started_at)}</span></div>
            </div>
          )}

          {tab === "chart" && trend.length > 0 && <E1rmChart points={trend} change={change12} />}

          {sessions.length > 0 && (
            <button type="button" className="btn ghost block" style={{ marginTop: 14 }} onClick={() => onCopy(sessions[0].sets)} tabIndex={open ? 0 : -1}>
              Copy last session into today
            </button>
          )}
        </div>
      </div>
    </>
  );
}

function E1rmChart({ points, change }: { points: { at: string; v: number }[]; change: number | null }) {
  const pts = points.slice(-24);
  const W = 320, H = 150, pad = 8;
  const lo = Math.min(...pts.map((p) => p.v)), hi = Math.max(...pts.map((p) => p.v));
  const span = Math.max(1, hi - lo);
  const x = (i: number) => (pts.length === 1 ? W / 2 : pad + (i * (W - 2 * pad)) / (pts.length - 1));
  const y = (v: number) => H - 22 - ((v - lo) / span) * (H - 40);
  const d = (iso: string) => new Date(iso).toLocaleDateString("en-IE", { day: "numeric", month: "short" });
  const last = pts[pts.length - 1];
  return (
    <div className="lh-chart">
      <p className="small muted" style={{ margin: "0 0 6px" }}>
        Best e1RM per session · now <strong className="ink">{fmtKg(Math.round(last.v * 10) / 10)} kg</strong>
        {change != null && <> · <span style={{ color: change >= 0 ? "var(--in)" : "var(--over)" }}>{change >= 0 ? "+" : ""}{change.toFixed(1)}%</span> in 12 weeks</>}
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Best estimated 1RM per session">
        <text x={0} y={y(hi) - 4} fontSize="10" fill="var(--muted)">{fmtKg(Math.round(hi))}</text>
        <text x={0} y={y(lo) + 12} fontSize="10" fill="var(--muted)">{fmtKg(Math.round(lo))}</text>
        <polyline points={pts.map((p, i) => `${x(i)},${y(p.v)}`).join(" ")} fill="none" stroke="var(--lift)" strokeWidth="2.2" strokeLinejoin="round" />
        {pts.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.v)} r={i === pts.length - 1 ? 3.5 : 2.2} fill="var(--lift)" />)}
        <text x={pad} y={H - 4} fontSize="10" fill="var(--muted)">{d(pts[0].at)}</text>
        <text x={W - pad} y={H - 4} fontSize="10" fill="var(--muted)" textAnchor="end">{d(last.at)}</text>
      </svg>
    </div>
  );
}
