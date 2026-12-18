import { isDeloadAt } from "../lib/deload";
import type { AppData } from "../App";
import type { Workout } from "../lib/strength";
import { SET_TYPE_LABEL, compareWorkout, e1rm, fmtKg, fmtTonnage, pctChange , circuitDensity, circuitLine } from "../lib/strength";
import { formatDay, formatTime } from "../lib/dates";
import { Delta } from "./WorkoutLogger";
import { BAND_LABEL, adjustmentFor, bandFor, latestPhase, lowReadinessCount } from "../lib/readiness";
import { STATUS_LABEL, STATUS_TONE, coachExercise, deloadActive, incrementFor, rangePicker, verdict, type Prescription } from "../lib/coach";
import { clearChoice, saveChoice, useChoices, type CoachChoice } from "../lib/coachChoices";
import { useState } from "react";
import { sorePatterns, useSoreness } from "../lib/soreness";
import { MUSCLE_LABEL } from "../lib/strength";
import { ymd } from "../lib/schedule";

interface Props {
  workoutId: string;
  data: AppData;
  onDone: () => void;
  onEdit: (w: Workout) => void;
}

export default function WorkoutSummary({ workoutId, data, onDone, onEdit }: Props) {
  const { workouts, exercises, settings } = data;
  const w = workouts.find((x) => x.id === workoutId);
  if (!w) {
    return (
      <div className="empty">
        <p>That workout couldn't be found. It may have been deleted.</p>
        <button className="btn primary" onClick={onDone}>Back</button>
      </div>
    );
  }
  const exMap = new Map(exercises.map((e) => [e.id, e]));
  const checkin = w.checkin_id ? data.checkins.find((x) => x.id === w.checkin_id) ?? null : null;
  const c = compareWorkout(w, workouts, settings.e1rm_formula, rangePicker(w, workouts, data.templates));
  const tpl = data.templates.find((t) => t.id === w.template_id);
  const coachOpts = { formula: settings.e1rm_formula, inc: settings.weight_increment };
  const planOf = (id: string) => {
    const te = tpl?.exercises.find((x) => x.exercise_id === id);
    return te ? { sets: te.sets, rep_min: te.rep_min, rep_max: te.rep_max, target_rpe: te.target_rpe, progression: te.progression, on_stall: te.on_stall, increment_kg: te.increment_kg } : null;
  };
  // What the coach asked for going into this workout, and what it wants next time
  const coachFor = (id: string) => {
    // Conditioning circuits are tracked by rounds, not coached set by set
    if (tpl?.kind === "conditioning" || w.circuit_result) return { before: null, next: null };
    const before = coachExercise(exMap.get(id), id, planOf(id), workouts, data.templates, w.started_at,
      { ...coachOpts, adj: checkin ? adjustmentFor(checkin) : null, deload: isDeloadAt(w.started_at), excludeId: w.id, phase: latestPhase(data.checkins.filter((c) => c.checked_at <= w.started_at)), lowRun: lowReadinessCount(data.checkins, new Date(w.started_at).getTime()) });
    const next = coachExercise(exMap.get(id), id, planOf(id), workouts, data.templates, new Date(Date.now() + 1000).toISOString(),
      { ...coachOpts, adj: null, deload: deloadActive(settings.deload_until), phase: latestPhase(data.checkins), lowRun: lowReadinessCount(data.checkins), ignoreChoice: true });
    const isLatest = workouts.filter((x) => x.sets.some((s) => s.exercise_id === id))[0]?.id === w.id;
    return { before, next: isLatest ? next : null };
  };
  const d = new Date(w.started_at);
  const prs = c.exercises.flatMap((e) => e.prs.map((p) => ({ ex: exMap.get(e.exerciseId)?.name ?? "Exercise", p })));
  const intPts = c.intensity != null && c.prevIntensity != null ? (c.intensity - c.prevIntensity) * 100 : null;

  return (
    <>
      <div className="editor-bar">
        <div>
          <h1>{w.name}</h1>
          <p className="muted small">
            {formatDay(d)}, {formatTime(d)}{w.duration_min != null ? `, ${Math.round(w.duration_min)} min` : ""}
          </p>
          {w.circuit_result && <p className="circ-line" style={{ marginTop: 4 }}><strong>{circuitLine(w.circuit_result)}</strong>{circuitDensity(w.circuit_result) != null ? <span className="muted small"> · {circuitDensity(w.circuit_result)!.toFixed(2)} rounds/min</span> : null}</p>}
          {checkin && <p className="small" style={{ marginTop: 4 }}><span className={`ready-score xs band-${bandFor(checkin.score)}`}>{checkin.score}</span> Readiness: {BAND_LABEL[bandFor(checkin.score)].toLowerCase()}</p>}
        </div>
        <button className="btn ghost" onClick={() => onEdit(w)}>Edit</button>
      </div>

      <div className="stats" style={{ gridTemplateColumns: "repeat(2, 1fr)" }}>
        <div className="stat">
          <div className="v">{fmtTonnage(c.volume)}</div>
          <div className="l">volume {c.prevVolume != null && <Delta v={pctChange(c.volume, c.prevVolume)} />}</div>
        </div>
        <div className="stat">
          <div className="v">{c.intensity != null ? `${Math.round(c.intensity * 100)}%` : "–"}</div>
          <div className="l">avg intensity (%1RM) {intPts != null && <Delta v={intPts} unit=" pts" />}</div>
        </div>
        <div className="stat">
          <div className="v">{c.workingSets}</div>
          <div className="l">working sets</div>
        </div>
        <div className="stat">
          <div className="v">{prs.length}</div>
          <div className="l">personal record{prs.length === 1 ? "" : "s"}</div>
        </div>
      </div>
      <p className="muted small" style={{ marginTop: 8 }}>
        {c.previous
          ? `Compared with ${c.previous.name} on ${formatDay(new Date(c.previous.started_at))}. Intensity uses your best estimated 1RM going into this workout, so both sessions are measured the same way.`
          : "First time logging this workout. Next time you'll see volume and intensity against this one."}
      </p>

      <SorePattern w={w} data={data} />

      {!(tpl?.kind === "conditioning" || w.circuit_result) && (
        <NextReview w={w} items={c.exercises.map((e) => {
          const { next } = coachFor(e.exerciseId);
          return { id: e.exerciseId, name: exMap.get(e.exerciseId)?.name ?? "Exercise", next, inc: incrementFor(exMap.get(e.exerciseId), settings.weight_increment), plan: planOf(e.exerciseId) };
        })} />
      )}

      {prs.length > 0 && (
        <section className="section">
          <h2>Personal records</h2>
          <div className="panel">
            {prs.map((x, i) => (
              <div key={i} className="pr-row">
                <span className="chip bench">PR</span> <strong>{x.ex}</strong> <span className="muted">{x.p}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="section">
        <h2>Exercises</h2>
        <div className="stack">
          {c.exercises.map((e) => {
            const info = exMap.get(e.exerciseId);
            return (
              <div className="panel" key={e.exerciseId}>
                <h3>{info?.name ?? "Exercise"}</h3>
                <table className="bench" style={{ marginTop: 6 }}>
                  <thead>
                    <tr><th>Set</th><th>kg × reps</th><th>%1RM</th><th>e1RM</th></tr>
                  </thead>
                  <tbody>
                    {(() => { let n = 0; return e.sets.map((s, i) => {
                      const est = e1rm(s, settings.e1rm_formula);
                      const label = s.set_type === "warmup" ? "W" : `${++n}${s.set_type === "drop" ? " D" : s.set_type === "failure" ? " F" : ""}`;
                      return (
                        <tr key={i} className={s.set_type === "warmup" ? "muted" : undefined}>
                          <td title={SET_TYPE_LABEL[s.set_type]}>{label}</td>
                          <td>{fmtKg(s.weight_kg)} × {s.reps}{s.rpe ? ` @${s.rpe}` : ""}</td>
                          <td>{e.reference && s.weight_kg > 0 && s.set_type !== "warmup" ? `${Math.round((s.weight_kg / e.reference) * 100)}%` : "–"}</td>
                          <td>{est ? fmtKg(Math.round(est * 10) / 10) : "–"}</td>
                        </tr>
                      );
                    }); })()}
                  </tbody>
                </table>
                <div className="lift-stats">
                  <span>Volume <strong>{fmtTonnage(e.volume)}</strong>{e.prevVolume ? <Delta v={pctChange(e.volume, e.prevVolume)} /> : null}</span>
                  {e.topE1rm != null && <span>Top e1RM <strong>{fmtKg(Math.round(e.topE1rm * 10) / 10)} kg</strong>{e.prevTopE1rm ? <Delta v={pctChange(e.topE1rm, e.prevTopE1rm)} /> : null}</span>}
                  {e.intensity != null && (
                    <span>Intensity <strong>{Math.round(e.intensity * 100)}%</strong>
                      {e.prevIntensity != null && <Delta v={(e.intensity - e.prevIntensity) * 100} unit=" pts" />}
                    </span>
                  )}
                </div>
                {e.prs.length > 0 && <p className="small" style={{ marginTop: 6 }}><span className="chip bench">PR</span> {e.prs.join(", ")}</p>}
                {(() => {
                  const { before, next } = coachFor(e.exerciseId);
                  const v = before && before.status !== "new" && before.status !== "swap" ? verdict(before, e.sets) : null;
                  if (!v?.text && !next) return null;
                  return (
                    <div className="coach-verdict">
                      {v?.text && before && (
                        <p className="small"><span className={`coach-chip tone-${v.hit ? "good" : "warn"}`}>{v.hit ? "On target" : "Short"}</span> Coach asked for {before.headline}. {v.text}</p>
                      )}
                      {next && (
                        <p className="small" style={{ marginTop: 4 }}><span className={`coach-chip tone-${STATUS_TONE[next.status]}`}>{STATUS_LABEL[next.status]}</span> Next time: <strong>{next.headline}</strong></p>
                      )}
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </div>
      </section>

      {w.notes && <p className="panel" style={{ marginTop: 14 }}>{w.notes}</p>}

      <button className="btn primary block" style={{ marginTop: 18 }} onClick={onDone}>Done</button>
    </>
  );
}

// ---------- End-of-workout review: accept, nudge or decline each change for next session ----------
interface ReviewItem { id: string; name: string; next: Prescription | null; inc: number; plan: { rep_min: number; rep_max: number } | null }
const NOTABLE = new Set(["retry", "reset", "protect", "add_set", "consolidate"]);

function NextReview({ w, items }: { w: Workout; items: ReviewItem[] }) {
  const choices = useChoices();
  const rows = items.flatMap((it) => {
    if (!it.next || it.next.weight == null) return [];
    const work = w.sets.filter((x) => x.exercise_id === it.id && x.set_type !== "warmup" && x.reps > 0);
    if (!work.length) return [];
    const top = Math.max(...work.map((x) => x.weight_kg));
    const topReps = work.filter((x) => x.weight_kg === top).map((x) => x.reps);
    const changed = it.next.weight !== top || it.next.sets !== work.length || NOTABLE.has(it.next.status);
    return [{ ...it, next: it.next, top, topReps, changed }];
  });
  if (!rows.length) return null;
  const shown = rows.filter((r) => r.changed);
  const same = rows.filter((r) => !r.changed);
  return (
    <section className="section">
      <h2 style={{ marginBottom: 4 }}>Next session</h2>
      <p className="small muted" style={{ margin: "0 0 8px" }}>{shown.length ? "Accept the coach's change, nudge the weight, or decline to repeat today's." : "No changes: every lift carries on as planned."}</p>
      {shown.length > 0 && (
        <div className="panel nr-list">
          {shown.map((r) => <ReviewRow key={r.id} w={w} r={r} choice={choices.get(r.id)?.workout_id === w.id ? choices.get(r.id)! : null} />)}
        </div>
      )}
      {same.length > 0 && <p className="small muted" style={{ marginTop: 8 }}>{same.length === rows.length ? "" : `${same.length} more: `}{same.map((r) => r.name).join(", ")}. Same weight, keep building reps.</p>}
    </section>
  );
}

function ReviewRow({ w, r, choice }: { w: Workout; r: ReviewItem & { next: Prescription; top: number; topReps: number[] }; choice: CoachChoice | null }) {
  const sug = r.next.weight as number;
  const [kg, setKg] = useState(choice?.kind === "accept" ? choice.weight_kg : sug);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const state: "open" | "accepted" | "declined" = choice ? (choice.kind === "decline" ? "declined" : "accepted") : "open";
  const clamp = (n: number) => (r.plan ? Math.min(r.plan.rep_max, Math.max(r.plan.rep_min, n)) : n);
  const run = async (fn: () => Promise<void>) => { setBusy(true); setErr(null); try { await fn(); } catch (e) { setErr(e instanceof Error ? e.message : "Couldn't save."); } finally { setBusy(false); } };
  const accept = () => run(async () => {
    if (kg === sug) await saveChoice({ exercise_id: r.id, workout_id: w.id, weight_kg: sug, reps: r.next.reps, kind: "accept", suggested: null });
    else await saveChoice({ exercise_id: r.id, workout_id: w.id, weight_kg: kg, reps: r.next.reps, kind: "accept", suggested: `${fmtKg(sug)} kg` });
  });
  const decline = () => run(() => saveChoice({ exercise_id: r.id, workout_id: w.id, weight_kg: r.top, reps: r.topReps.map(clamp), kind: "decline", suggested: `${fmtKg(sug)} kg` }));
  const undo = () => run(() => clearChoice(r.id));
  const nextTxt = (kgv: number, reps: number[]) => `${fmtKg(kgv)} kg × ${reps.join(", ")}`;
  return (
    <div className="nr-row">
      <div className="nr-top">
        <strong>{r.name}</strong>
        <span className={`coach-chip tone-${STATUS_TONE[r.next.status]}`}>{STATUS_LABEL[r.next.status]}</span>
      </div>
      <p className="small muted nr-line">Today {fmtKg(r.top)} kg × {r.topReps.join(", ")} → coach: <b>{r.next.headline}</b></p>
      {state === "open" ? (
        <>
          <div className="nr-acts">
            <div className="nr-nudge" role="group" aria-label="Next session's weight">
              <button className="btn ghost" disabled={busy || kg - r.inc <= 0} onClick={() => setKg(Math.round((kg - r.inc) * 100) / 100)} aria-label="One jump lighter">−</button>
              <b className="num">{fmtKg(kg)}</b>
              <button className="btn ghost" disabled={busy} onClick={() => setKg(Math.round((kg + r.inc) * 100) / 100)} aria-label="One jump heavier">+</button>
            </div>
            {r.top !== sug ? <button className="btn ghost" disabled={busy} onClick={decline}>Repeat {fmtKg(r.top)}</button> : <span className="small muted">− for a jump lighter</span>}
            <button className="btn primary" disabled={busy} onClick={accept}>{kg === sug ? "Accept" : `Use ${fmtKg(kg)}`}</button>
          </div>
        </>
      ) : (
        <p className="small nr-done">
          <span className="bk-ok">✓</span> Next session: <b>{state === "declined" ? nextTxt(choice!.weight_kg, choice!.reps) : nextTxt(choice!.weight_kg, choice!.reps)}</b>{state === "declined" ? " (repeat)" : choice!.suggested ? " (your nudge)" : ""}
          <button className="link small" disabled={busy} onClick={undo} style={{ marginLeft: 8 }}>Change</button>
        </p>
      )}
      {err && <p className="small error">{err}</p>}
    </div>
  );
}

/** A muscle rated very sore before most recent sessions of this workout: soreness normally fades as you repeat a
 *  routine, so this points at too much work (often in the session before) for what you're recovering from. */
function SorePattern({ w, data }: { w: Workout; data: AppData }) {
  useSoreness();
  const [hidden, setHidden] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem("rlntls.soreDismiss") ?? "[]") as string[]; } catch { return []; } });
  if (!w.template_id) return null;
  const sessions = data.workouts.filter((x) => x.template_id === w.template_id && x.started_at <= w.started_at).sort((a, b) => b.started_at.localeCompare(a.started_at));
  const days = [...new Set(sessions.map((x) => ymd(new Date(x.started_at))))];
  const pats = sorePatterns(w.template_id, days).filter((p) => !hidden.includes(`${w.template_id}:${p.muscle}:${days[0]}`));
  if (!pats.length) return null;
  const name = w.name;
  // What came before each of those sessions (within 4 days), if it's always the same workout
  const before = sessions.slice(0, 4).map((s) => data.workouts.filter((x) => x.started_at < s.started_at && new Date(s.started_at).getTime() - new Date(x.started_at).getTime() < 4 * 86400000 && x.template_id !== w.template_id).sort((a, b) => b.started_at.localeCompare(a.started_at))[0]).filter(Boolean);
  const prevName = before.length >= 3 && before.every((b) => b!.name === before[0]!.name) ? before[0]!.name : null;
  const dismiss = (key: string) => { const n = [...hidden, key].slice(-40); setHidden(n); try { localStorage.setItem("rlntls.soreDismiss", JSON.stringify(n)); } catch { /* private mode */ } };
  return (
    <>
      {pats.map((p) => {
        const m = MUSCLE_LABEL[p.muscle];
        const key = `${w.template_id}:${p.muscle}:${days[0]}`;
        return (
          <section key={p.muscle} className="section panel grid sp-card">
            <h2>Soreness pattern</h2>
            <p className="sp-flag"><b>{m} has been very sore before {p.times} of your last {p.of} {name} sessions</b>{prevName ? `, each time after ${prevName}` : ""}.</p>
            <p className="small muted" style={{ margin: 0 }}>
              Soreness usually fades as you get used to a routine, so this suggests {prevName ? `${prevName}'s ${m.toLowerCase()} work` : `your ${m.toLowerCase()} work`} is more than you're recovering from right now. Options: one set fewer of the hardest {m.toLowerCase()} exercise, swap it for a machine or cable variation with less stretch, or put more time between the two sessions.
            </p>
            <button className="link small" style={{ justifySelf: "start" }} onClick={() => dismiss(key)}>Dismiss</button>
          </section>
        );
      })}
    </>
  );
}
