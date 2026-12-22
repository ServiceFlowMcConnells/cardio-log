import { useMemo, useState } from "react";
import type { AppData } from "../App";
import type { Session } from "../lib/types";
import { MACHINE_LABEL } from "../lib/types";
import type { Workout } from "../lib/strength";
import { PR_LABEL, circuitLine, fmtKg, isWorking, setsByExercise, volume, workoutIntensity, workoutPrs } from "../lib/strength";
import { formatDay, formatTime } from "../lib/dates";
import { sessionMinutes, settingsSummary, zoneFor, zoneStatus } from "../lib/calc";
import DataTable from "./desk/DataTable";

const tonnes = (kg: number) => `${(kg / 1000).toFixed(1)} t`;
import SidePane from "./desk/SidePane";

type Filter = "all" | "lift" | "cardio";
interface Row {
  id: string;
  at: string;
  kind: "lift" | "cardio";
  name: string;
  minutes: number | null;
  load: number | null; // tonnage, lifts
  detail: string;
  intensity: number | null;
  prs: number;
  w?: Workout;
  s?: Session;
}

/** Laptop History: one sortable table of workouts and cardio, the selected one in a side pane. */
export default function DeskHistory({ data, inView, onOpenSession, onOpenWorkout, onTrain }: { data: AppData; inView: (iso: string) => boolean; onOpenSession: (s: Session) => void; onOpenWorkout: (w: Workout) => void; onTrain: () => void }) {
  const { settings, exercises } = data;
  // Rows are the top bar's date range; PRs and intensity still compare against everything before
  const all = data.workouts;
  const workouts = data.workouts.filter((w) => inView(w.started_at));
  const sessions = data.sessions.filter((s) => inView(s.performed_at));
  const [filter, setFilter] = useState<Filter>("all");
  const [selId, setSelId] = useState<string | null>(null);
  const names = useMemo(() => new Map(exercises.map((e) => [e.id, e.name])), [exercises]);
  const rows = useMemo<Row[]>(() => [
    ...workouts.map((w) => {
      const v = volume(w.sets);
      const ex = setsByExercise(w).size;
      return { id: `w${w.id}`, at: w.started_at, kind: "lift" as const, name: w.name, minutes: w.duration_min, load: v || null, detail: w.circuit_result ? circuitLine(w.circuit_result) : `${ex} exercise${ex === 1 ? "" : "s"} · ${w.sets.filter(isWorking).length} sets`, intensity: workoutIntensity(w, all, settings.e1rm_formula), prs: workoutPrs(w, all, settings.e1rm_formula).count, w };
    }),
    ...sessions.map((s) => ({
      id: `s${s.id}`, at: s.performed_at, kind: "cardio" as const,
      name: [...new Set(s.blocks.map((b) => MACHINE_LABEL[b.machine]))].join(" + ") || "Cardio",
      minutes: sessionMinutes(s), load: null,
      detail: s.blocks.map((b) => settingsSummary(b)).filter(Boolean).join(" · "),
      intensity: null, prs: 0, s,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at)), [data.workouts, data.sessions, inView, settings.e1rm_formula]);
  const [q, setQ] = useState("");
  // Search matches the session name, its details, or any exercise in it (e.g. "squat" finds every workout with squats)
  const hay = useMemo(() => new Map(rows.map((r) => [r.id, `${r.name} ${r.detail ?? ""} ${r.w ? [...new Set(r.w.sets.map((x) => names.get(x.exercise_id) ?? ""))].join(" ") : ""}`.toLowerCase()])), [rows, names]);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = rows.filter((r) => (filter === "all" || r.kind === filter) && words.every((w) => hay.get(r.id)!.includes(w)));
  const sel = rows.find((r) => r.id === selId) ?? null;
  const tonnage = shown.reduce((a, r) => a + (r.load ?? 0), 0);
  const cardioMin = shown.filter((r) => r.kind === "cardio").reduce((a, r) => a + (r.minutes ?? 0), 0);

  return (
    <>
      <div className="dh-tabs">
        <div className="seg" role="group" aria-label="Show">
          {(["all", "lift", "cardio"] as Filter[]).map((f) => (
            <button key={f} className={filter === f ? "on" : ""} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f === "all" ? "All" : f === "cardio" ? "Cardio" : "Strength"}
            </button>
          ))}
        </div>
        <input className="input dh-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search sessions or exercises, e.g. squat" aria-label="Search history" />
        <span className="small muted">{q ? `${shown.length} match${shown.length === 1 ? "" : "es"} · ` : `${workouts.length} workouts · ${sessions.length} cardio · `}{tonnes(tonnage)} lifted · {Math.round(cardioMin)} cardio min in this range</span>
      </div>
      {rows.length === 0 ? (
        <div className="empty" style={{ marginTop: 12 }}>
          <p>Nothing logged in this range.</p>
          <button className="btn primary" onClick={onTrain}>Train</button>
        </div>
      ) : (
        <div className={`dsplit${sel ? " with-pane" : ""}`}>
          <div className="panel list-panel">
            <DataTable label="History" rows={shown} rowKey={(r) => r.id} selected={selId} onRow={(r) => setSelId(r.id === selId ? null : r.id)}
              initialSort={{ key: "date", dir: -1 }}
              cols={[
                { key: "date", label: "Date", sort: (r) => r.at, width: "19%", render: (r) => <><strong>{formatDay(new Date(r.at))}</strong> <span className="muted small">{formatTime(new Date(r.at))}</span></> },
                { key: "type", label: "Type", sort: (r) => r.kind, width: "10%", render: (r) => <span className={`kind-tag ${r.kind}`}>{r.kind === "lift" ? "Strength" : "Cardio"}</span> },
                { key: "name", label: "Session", sort: (r) => r.name, render: (r) => <><strong>{r.name}</strong>{r.detail && <span className="small muted" style={{ display: "block" }}>{r.detail}</span>}</> },
                { key: "min", label: "Time", sort: (r) => r.minutes ?? 0, align: "right", width: "9%", render: (r) => (r.minutes != null ? `${Math.round(r.minutes)} min` : "–") },
                { key: "load", label: "Volume", sort: (r) => r.load ?? 0, align: "right", width: "10%", render: (r) => (r.load ? tonnes(r.load) : "–") },
                { key: "int", label: "Intensity", sort: (r) => r.intensity ?? 0, align: "right", width: "10%", render: (r) => (r.intensity != null ? `${Math.round(r.intensity * 100)}%` : "–") },
                { key: "pr", label: "PRs", sort: (r) => r.prs, align: "right", width: "7%", render: (r) => (r.prs ? <span className="pr-count">🏆 {r.prs}</span> : "") },
              ]} />
          </div>
          {sel && (
            <SidePane
              title={sel.name}
              sub={`${formatDay(new Date(sel.at))}, ${formatTime(new Date(sel.at))}${sel.minutes != null ? ` · ${Math.round(sel.minutes)} min` : ""}`}
              onClose={() => setSelId(null)}
              actions={sel.w
                ? <button className="btn ghost" onClick={() => onOpenWorkout(sel.w!)}>Open full workout</button>
                : <button className="btn ghost" onClick={() => onOpenSession(sel.s!)}>Edit session</button>}
            >
              {sel.w ? <WorkoutDetail w={sel.w} names={names} data={data} /> : <CardioDetail s={sel.s!} data={data} />}
            </SidePane>
          )}
        </div>
      )}
    </>
  );
}

function WorkoutDetail({ w, names, data }: { w: Workout; names: Map<string, string>; data: AppData }) {
  const prs = workoutPrs(w, data.workouts, data.settings.e1rm_formula);
  const intensity = workoutIntensity(w, data.workouts, data.settings.e1rm_formula);
  return (
    <>
      {w.circuit_result && <p className="circ-line"><strong>{circuitLine(w.circuit_result)}</strong></p>}
      <div className="sp-stats">
        <span><strong className="num">{tonnes(volume(w.sets))}</strong><span className="small muted">volume</span></span>
        <span><strong className="num">{w.sets.filter(isWorking).length}</strong><span className="small muted">working sets</span></span>
        {intensity != null && <span><strong className="num">{Math.round(intensity * 100)}%</strong><span className="small muted">avg intensity</span></span>}
        <span><strong className="num">{prs.count}</strong><span className="small muted">PRs</span></span>
      </div>
      {[...setsByExercise(w).entries()].map(([id, sets]) => (
        <div key={id} className="sp-ex">
          <div className="sp-ex-head">
            <strong>{names.get(id) ?? "Exercise"}</strong>
            {prs.byExercise.has(id) && <span className="pr-count" title={prs.byExercise.get(id)!.map((k) => PR_LABEL[k]).join(", ")}>🏆 {prs.byExercise.get(id)!.map((k) => PR_LABEL[k]).join(", ")}</span>}
          </div>
          <div className="sp-sets">
            {sets.map((s, i) => (
              <span key={i} className={`sp-set${isWorking(s) ? "" : " warm"}`}>{s.weight_kg > 0 ? `${fmtKg(s.weight_kg)} × ${s.reps}` : `${s.reps} reps`}{s.rpe != null ? <small> @{s.rpe}</small> : null}</span>
            ))}
          </div>
        </div>
      ))}
      {w.notes && <p className="small muted">{w.notes}</p>}
    </>
  );
}

function CardioDetail({ s, data }: { s: Session; data: AppData }) {
  const z = zoneFor(data.settings);
  return (
    <>
      {s.blocks.map((b, i) => {
        const zs = zoneStatus(b.avg_hr, z);
        return (
          <div key={b.id ?? i} className="sp-ex">
            <div className="sp-ex-head"><strong>{MACHINE_LABEL[b.machine]} · {Math.round(b.duration_min)} min</strong>{b.is_benchmark && <span className="chip bench">Benchmark</span>}</div>
            <div className="sp-sets">
              {settingsSummary(b) && <span className="sp-set">{settingsSummary(b)}</span>}
              {b.avg_hr != null && <span className={`sp-set ${zs ?? ""}`}>{b.avg_hr} bpm avg{zs ? `, ${zs === "in" ? "in zone" : zs === "over" ? "above zone" : "below zone"}` : ""}</span>}
              {b.max_hr != null && <span className="sp-set">max {b.max_hr} bpm</span>}
              {b.rpe != null && <span className="sp-set">RPE {b.rpe}</span>}
              {b.distance_km != null && <span className="sp-set">{b.distance_km} km</span>}
              {b.calories != null && <span className="sp-set">{b.calories} kcal</span>}
            </div>
          </div>
        );
      })}
      {s.notes && <p className="small muted">{s.notes}</p>}
    </>
  );
}
