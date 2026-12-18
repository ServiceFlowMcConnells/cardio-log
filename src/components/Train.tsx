import { BlockLine } from "./BlockPages";
import CircuitResults from "./CircuitResults";
import type { AppData } from "../App";
import type { Template } from "../lib/strength";
import { formatDay } from "../lib/dates";
import { readWorkoutDraft } from "./WorkoutLogger";
import CoachPanel from "./CoachPanel";
import ProgramsSection from "./ProgramsSection";
import { useDesktop } from "../lib/desktop";
import type { Program } from "../lib/programs";

interface Props {
  data: AppData;
  onLogCardio: () => void;
  onStart: (t: Template | null) => void;
  onResume: () => void;
  onEditTemplate: (t: Template | null) => void;
  onChanged: () => void;
  onOpenExercise: (id: string) => void;
  onEditProgram: (p: Program | null) => void;
  onPlan: () => void;
  onExercises: () => void;
  onBlock?: () => void;
  onTopUp?: () => void;
}

/** "Rounds · 20 min · rest as needed · 16 kg", "EMOM 12 × 1:00", "AMRAP 15 min" */
export function formatLine(t: Template): string {
  const kg = t.bell_kg ? ` · ${t.bell_kg} kg` : "";
  if (t.format === "emom") { const iv = t.interval_sec ?? 60; return `EMOM · ${t.rounds ?? 0} × ${Math.floor(iv / 60)}:${String(iv % 60).padStart(2, "0")}${t.alternate_sides ? " · alternate sides" : ""}${kg}`; }
  if (t.format === "amrap") return `AMRAP · ${t.time_cap_min ?? 0} min${kg}`;
  const rest = t.round_rest_sec ? `${Math.floor(t.round_rest_sec / 60)}:${String(t.round_rest_sec % 60).padStart(2, "0")} rest` : "rest as needed";
  return `Conditioning · ${t.time_cap_min ? `as many of ${t.rounds ?? 0} rounds in ${t.time_cap_min} min` : `${t.rounds ?? t.exercises[0]?.sets ?? 0} rounds`} · ${rest}${kg}`;
}

export default function Train({ data, onLogCardio, onStart, onResume, onEditTemplate, onChanged, onOpenExercise, onEditProgram, onPlan, onExercises, onBlock, onTopUp }: Props) {
  const { templates, exercises, workouts } = data;
  const exMap = new Map(exercises.map((e) => [e.id, e]));
  const desktop = useDesktop();
  const draft = desktop ? null : readWorkoutDraft();

  return (
    <>
      <div className="page-head">
        <h1>{desktop ? "Programs & templates" : "Train"}</h1>
        {!desktop && <button className="link small" onClick={onExercises}>Exercise library ›</button>}
      </div>

      <div className="cols">
      <div className="col">
      {draft && (
        <button className="resume" onClick={onResume}>
          <span>
            <strong>Workout in progress: {draft.name}</strong>
            <span className="small" style={{ display: "block" }}>
              Started {new Date(draft.started_at).toLocaleTimeString("en-IE", { hour: "2-digit", minute: "2-digit" })}. Tap to carry on.
            </span>
          </span>
          <span aria-hidden="true">›</span>
        </button>
      )}

      <ProgramsSection data={data} busyDraft={Boolean(draft)} onStart={onStart} onEdit={onEditProgram} onChanged={onChanged} />
      {data.templates.length > 0 && <button className="btn block" style={{ marginTop: 10 }} onClick={onPlan}>Plan my week</button>}
      {onBlock && data.templates.length > 0 && (
        <button className="list-row panel bk-entry" onClick={onBlock}>
          <span><strong>Training block</strong><span className="small muted" style={{ display: "block" }}><BlockLine /></span></span>
          <span aria-hidden="true">›</span>
        </button>
      )}
      {onTopUp && data.exercises.length > 0 && (
        <button className="list-row panel bk-entry" onClick={onTopUp}>
          <span><strong>Build a top-up workout</strong><span className="small muted" style={{ display: "block" }}>One session from what this week is missing</span></span>
          <span aria-hidden="true">›</span>
        </button>
      )}

      {!desktop && <button className="btn ghost block" style={{ marginTop: 14 }} onClick={() => (draft ? onResume() : onStart(null))}>Start an empty workout</button>}

      <section className="section">
        <div className="page-head" style={{ marginBottom: 10 }}>
          <h2>{data.programs.length ? "All templates" : "Templates"}</h2>
          <button className="link small" onClick={() => onEditTemplate(null)}>+ New template</button>
        </div>
        {templates.length === 0 ? (
          <div className="empty">
            <p>Templates are your planned workouts: exercises with sets × reps and a target effort.</p>
            <button className="btn primary" onClick={() => onEditTemplate(null)}>Create a template</button>
          </div>
        ) : (
          <div className="tpl-grid">{templates.map((t) => {
            const last = workouts.find((w) => w.template_id === t.id);
            return (
              <div className="tpl" key={t.id}>
                <div className="tpl-head">
                  <h3>{t.name}</h3>
                  <button className="link small" onClick={() => onEditTemplate(t)}>Edit</button>
                </div>
                {t.kind === "conditioning" && <p className="small muted" style={{ margin: "-2px 0 4px" }}>{formatLine(t)}</p>}
                <ul className="tpl-list">
                  {t.exercises.map((e, i) => (
                    <li key={i}>
                      {t.kind === "conditioning" ? `${e.rep_min}${e.per_side ? "/side" : ""} ×` : `${e.sets} × ${e.rep_min === e.rep_max ? e.rep_min : `${e.rep_min}–${e.rep_max}`}`} {exMap.get(e.exercise_id)?.name ?? "Exercise"}
                      {e.target_rpe ? <span className="muted"> @ RPE {e.target_rpe}</span> : null}
                    </li>
                  ))}
                </ul>
                {t.kind === "conditioning" && <CircuitResults template={t} workouts={workouts} limit={3} />}
                <div className="tpl-foot">
                  <span className="muted small">{last ? `Last done ${formatDay(new Date(last.started_at))}` : "Not done yet"}</span>
                  {desktop ? null : (
                  <span className="tpl-btns">
                    <button className="btn dark" onClick={() => onStart(t)} disabled={Boolean(draft)} title={draft ? "Finish or discard the workout in progress first" : undefined}>
                      Start
                    </button>
                  </span>
                  )}
                </div>
              </div>
            );
          })}</div>
        )}
      </section>

      </div>
      <div className="col">
      <CoachPanel data={data} onOpenExercise={onOpenExercise} onChanged={onChanged} />

      <section className="section">
        <h2 style={{ marginBottom: 10 }}>Cardio</h2>
        <button className="btn block" onClick={onLogCardio}><i className="dot treadmill" /> Log a cardio session</button>
      </section>
      </div>
      </div>
    </>
  );
}
