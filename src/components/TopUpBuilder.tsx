import { useMemo, useState } from "react";
import type { AppData } from "../App";
import type { Muscle, Template, TemplateExercise } from "../lib/strength";
import { MUSCLE_LABEL, muscleCredit } from "../lib/strength";
import { saveExercise, saveTemplate } from "../lib/strengthData";
import { latestPhase } from "../lib/readiness";
import { setTarget, ymd } from "../lib/schedule";
import { ratingsOn, useSoreness } from "../lib/soreness";
import { BUDGET, TOPUP_MUSCLES, buildTopUp, isNewId, weekStart } from "../lib/topup";
import { useDesktop } from "../lib/desktop";
import ExercisePicker from "./ExercisePicker";

const LENGTHS = [30, 45, 60];
const fmt = (x: number) => String(Math.round(x * 2) / 2);
const dayName = (d: Date) => d.toLocaleDateString("en-IE", { weekday: "short", day: "numeric", month: "short" });

/** Builds one workout from what this week is missing so far; saved as a template, then started like any other. */
export default function TopUpBuilder({ data, onClose, onSaved, onCreatedExercise }: {
  data: AppData; onClose: () => void; onSaved: (t: Template, start: boolean) => void; onCreatedExercise: () => void;
}) {
  const desktop = useDesktop();
  useSoreness();
  const { exercises, workouts, templates, settings } = data;
  const phase = latestPhase(data.checkins);
  const [minutes, setMinutes] = useState(45);
  const ratings = ratingsOn(ymd(new Date()));
  const plan = useMemo(() => buildTopUp({ workouts, exercises, templates, phase, minutes, ratings, defaultRest: settings.default_rest_sec }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workouts, exercises, templates, phase, minutes]);
  const [edits, setEdits] = useState<{ minutes: number; items: TemplateExercise[] } | null>(null);
  const items = edits && edits.minutes === minutes ? edits.items : plan.items.map((i) => i.te);
  const setItems = (f: (x: TemplateExercise[]) => TemplateExercise[]) => setEdits({ minutes, items: f(items) });
  const [swapFor, setSwapFor] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Your library plus any new lifts the builder suggests (created when you save)
  const exMap = new Map([...exercises, ...plan.items.filter((i) => i.isNew).map((i) => i.exercise)].map((e) => [e.id, e]));
  const whyOf = new Map(plan.items.map((i) => [i.exercise.id, i.why]));

  // What the current list adds, per muscle
  const adds = new Map<Muscle, number>();
  for (const te of items) { const ex = exMap.get(te.exercise_id); if (ex) for (const [m, c] of muscleCredit(ex, te.sets)) adds.set(m, (adds.get(m) ?? 0) + c); }
  const total = items.reduce((a, t) => a + t.sets, 0);
  const max = Math.max(20, ...TOPUP_MUSCLES.map((m) => setTarget(m, phase).max));
  const from = weekStart();
  const today = new Date();
  const name = `Top-up · ${dayName(today)}`;
  const short = TOPUP_MUSCLES.map((m) => ({ m, by: Math.ceil((plan.targets.get(m) ?? 0) - (plan.done.get(m) ?? 0) - (adds.get(m) ?? 0)) })).filter((x) => x.by > 0);
  const reasonOf = new Map(plan.short.map((s) => [s.muscle, s.reason]));

  async function save(start: boolean) {
    setBusy(true); setError(null);
    try {
      // Create the new lifts first, then point the template at them
      const exs: TemplateExercise[] = [];
      let created = false;
      for (const [i, te] of items.entries()) {
        let id = te.exercise_id;
        if (isNewId(id)) {
          const ex = exMap.get(id)!;
          const existing = exercises.find((e) => e.name.trim().toLowerCase() === ex.name.toLowerCase());
          id = existing ? existing.id : (await saveExercise({ name: ex.name, muscle: ex.muscle, equipment: ex.equipment })).id;
          created = created || !existing;
        }
        exs.push({ ...te, exercise_id: id, position: i });
      }
      if (created) onCreatedExercise();
      const notes = `Built from this week's gaps (${dayName(from)} – ${dayName(today)}).`;
      const id = await saveTemplate({ name, notes, exercises: exs, kind: "strength" });
      onSaved({ id, name, notes, position: templates.length, exercises: exs, kind: "strength" }, start);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the workout.");
    } finally { setBusy(false); }
  }

  if (swapFor != null) {
    const cur = exMap.get(items[swapFor].exercise_id);
    return (
      <ExercisePicker exercises={exercises} title="Swap for" swapFor={cur} onClose={() => setSwapFor(null)} onCreated={onCreatedExercise}
        onPick={(ids) => {
          const id = ids[0]; const i = swapFor;
          if (id) setItems((xs) => xs.map((x, k) => (k === i ? { ...x, exercise_id: id } : x)));
          setSwapFor(null);
        }} />
    );
  }

  return (
    <div className="tu">
      <div className="editor-bar">
        <div><h1>Top-up workout</h1><p className="muted small">Fills what this week is missing so far</p></div>
        <button className="btn ghost" onClick={onClose}>Cancel</button>
      </div>
      <div className="tu-cols">
        <div className="tu-col">
          <section className="panel">
            <h2>How long have you got?</h2>
            <div className="seg" role="radiogroup" aria-label="Session length">
              {LENGTHS.map((l) => <button key={l} type="button" role="radio" aria-checked={minutes === l} className={minutes === l ? "on" : ""} onClick={() => setMinutes(l)}>{l} min</button>)}
            </div>
            <p className="small muted" style={{ margin: 0 }}>About {BUDGET[minutes]} working sets.</p>
          </section>
          <section className="panel">
            <div className="tu-head"><h2>This week so far</h2><span className="small muted">{dayName(from)} – {dayName(today)}{phase ? ` · ${phase} targets` : ""}</span></div>
            {TOPUP_MUSCLES.map((m) => {
              const d = plan.done.get(m) ?? 0, a = adds.get(m) ?? 0, t = setTarget(m, phase);
              return (
                <div key={m} className="tu-m">
                  <span>{MUSCLE_LABEL[m]}</span>
                  <div className="tu-bar" aria-hidden="true">
                    <span className="band" style={{ left: `${(t.min / max) * 100}%`, width: `${((t.max - t.min) / max) * 100}%` }} />
                    <span className="done" style={{ width: `${(Math.min(d, max) / max) * 100}%` }} />
                    {a > 0 && <span className="add" style={{ left: `${(Math.min(d, max) / max) * 100}%`, width: `${(Math.min(a, max - Math.min(d, max)) / max) * 100}%` }} />}
                  </div>
                  <span className="n num">{fmt(d)}{a > 0 ? <> → <b>{fmt(d + a)}</b></> : null}<span className="muted"> /{t.min}</span></span>
                </div>
              );
            })}
            <div className="tu-leg"><span><i className="d" />Done</span><span><i className="a" />This top-up</span><span><i className="t" />Target range</span></div>
            <p className="small muted" style={{ margin: 0 }}>Hard sets from completed workouts this week; assisting muscles count half. Workouts still planned aren't counted.</p>
          </section>
        </div>

        <div className="tu-col">
          <section className="panel">
            <div className="tu-head"><h2>{name}</h2><span className="small muted">{total} sets</span></div>
            {items.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>Every muscle is already at the bottom of its range this week{short.length ? ", apart from ones you can't fill here" : ""}. More sets now would mostly add fatigue: a cardio session or rest is the better call.</p>
            ) : items.map((te, i) => {
              const ex = exMap.get(te.exercise_id);
              const why = whyOf.get(te.exercise_id) ?? (ex ? `Swapped in · ${MUSCLE_LABEL[ex.muscle]}` : "");
              const first = ex && !isNewId(ex.id) ? !workouts.some((w) => w.sets.some((s) => s.exercise_id === ex.id)) : false;
              return (
                <div key={i} className="tu-ex">
                  <span>
                    <strong>{ex?.name ?? "Exercise"}</strong>{ex && <span className="small muted"> · {MUSCLE_LABEL[ex.muscle]}</span>}{isNewId(te.exercise_id) && <span className="tu-new">New</span>}
                    <br /><span className="small">{te.sets} sets · {te.rep_min}–{te.rep_max} reps @ RPE {te.target_rpe ?? 8}</span>
                  </span>
                  <span className="tu-ctl">
                    <button className="icon-btn" aria-label={`One set fewer of ${ex?.name ?? "this"}`} disabled={te.sets <= 1} onClick={() => setItems((xs) => xs.map((x, k) => (k === i ? { ...x, sets: x.sets - 1 } : x)))}>−</button>
                    <button className="icon-btn" aria-label={`One more set of ${ex?.name ?? "this"}`} disabled={te.sets >= 6} onClick={() => setItems((xs) => xs.map((x, k) => (k === i ? { ...x, sets: x.sets + 1 } : x)))}>+</button>
                    <button className="link small" onClick={() => setSwapFor(i)}>Swap</button>
                    <button className="link small" aria-label={`Remove ${ex?.name ?? "exercise"}`} onClick={() => setItems((xs) => xs.filter((_, k) => k !== i))}>Remove</button>
                  </span>
                  <span className="why">{why}{first && !why.includes("First time") ? " First time: the coach estimates a start from a related lift if it can." : ""}</span>
                </div>
              );
            })}
            {short.length > 0 && (
              <p className="tu-note">
                <b>Still short this week:</b>{" "}
                {short.map((x, k) => {
                  const r = reasonOf.get(x.m);
                  return <span key={x.m}>{k ? "; " : ""}{MUSCLE_LABEL[x.m].toLowerCase()} by {x.by}{r === "sore" ? " (very sore today, left out)" : r === "no_exercise" ? (items.some((te) => exMap.get(te.exercise_id)?.muscle === x.m) ? " (no other movement for it without repeating one)" : " (no exercise for it in your library)") : ""}</span>;
                })}.
                {short.some((x) => (reasonOf.get(x.m) ?? "time") === "time") && minutes < 60 ? " A longer session fits more." : ""}
              </p>
            )}
            <p className="small muted" style={{ margin: 0 }}>Weights come from the coach when you start, with the usual muscle check. Saved as a template; it doesn't change your program's next workout.</p>
          </section>
          {error && <p className="error">{error}</p>}
          {items.length > 0 && (
            <div className="tu-actions">
              {!desktop && <button className="btn primary block" disabled={busy} onClick={() => save(true)}>{busy ? "Saving…" : "Save and start"}</button>}
              <button className={desktop ? "btn primary" : "link small"} disabled={busy} onClick={() => save(false)}>{desktop ? (busy ? "Saving…" : "Save as template") : "Save for later"}</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
