import { useState } from "react";
import type { AppData } from "../../App";
import type { Template } from "../../lib/strength";
import { MUSCLE_LABEL, fmtKg } from "../../lib/strength";
import type { Prescription } from "../../lib/coach";
import { STATUS_LABEL, STATUS_TONE, coachExercise, deloadActive } from "../../lib/coach";
import { adjustmentFor, latestPhase, lowReadinessCount, todaysCheckin } from "../../lib/readiness";
import { plannedTemplate, ymd } from "../../lib/schedule";
import { useDesktop } from "../../lib/desktop";
import type { Tweaks } from "../../lib/tweaks";
import { NO_TWEAKS, applyTweaks, estimateMinutes, hasTweaks, loadTweaks, saveTweaks } from "../../lib/tweaks";
import ExercisePicker from "../ExercisePicker";
import { SORE_LABEL, SORE_LEVELS, levelFor, lowStretchSwap, rateMuscle, ratingsOn, sessionMuscles, soreAdjust, soreContextFor, useSoreness, type SoreLevel } from "../../lib/soreness";
import type { HeroSession } from "./Home";

/** The session before you start it: each exercise with the coach's target, and tweaks for this day only. */
export default function SessionPreview({ data, hero, onStart, onClose, onCreatedExercise }: {
  data: AppData; hero: HeroSession; onStart: (t: Template) => void; onClose: () => void; onCreatedExercise: () => void;
}) {
  const desktop = useDesktop();
  const base = plannedTemplate(hero.template, data.planned, hero.date);
  const [tw, setTw] = useState<Tweaks>(() => loadTweaks(hero.date, hero.template.id));
  const [swapFor, setSwapFor] = useState<string | null>(null);
  const update = (f: (t: Tweaks) => Tweaks) => setTw((cur) => { const n = f(cur); saveTweaks(hero.date, hero.template.id, n); return n; });
  const t = applyTweaks(base, tw);
  const { exercises, workouts, templates, settings, checkins } = data;
  const exMap = new Map(exercises.map((e) => [e.id, e]));
  const isToday = hero.date === ymd(new Date());
  const scan = todaysCheckin(checkins);
  const opts = { formula: settings.e1rm_formula, inc: settings.weight_increment, adj: isToday && scan ? adjustmentFor(scan) : null, deload: deloadActive(settings.deload_until), phase: latestPhase(checkins), lowRun: lowReadinessCount(checkins), library: exercises };
  const nowIso = new Date().toISOString();
  // Pre-workout muscle check (today's session only)
  useSoreness();
  const today = ymd(new Date());
  const ratings = isToday ? ratingsOn(today) : new Map();
  const muscles = sessionMuscles(t.exercises.map((x) => exMap.get(x.exercise_id)));
  const soreCtx = soreContextFor(data.nutrition, opts.phase, today);
  const [rateErr, setRateErr] = useState<string | null>(null);
  const rate = (m: (typeof muscles)[number], level: SoreLevel) => { setRateErr(null); rateMuscle(today, m, level, hero.template.id).catch(() => setRateErr("Couldn't save that rating. Check your connection.")); };
  const lastDone = (id: string) => workouts.find((w) => w.sets.some((x) => x.exercise_id === id))?.started_at ?? "";
  const anySore = [...ratings.values()].some((l) => l !== "normal");
  const reps = (a: number, b: number) => (a === b ? `${a}` : `${a}–${b}`);
  const rest = (s: number | null) => { const v = s ?? settings.default_rest_sec; return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`; };

  if (swapFor) {
    return (
      <ExercisePicker
        exercises={exercises}
        title="Swap for"
        swapFor={exercises.find((e) => e.id === swapFor)}
        onClose={() => setSwapFor(null)}
        onCreated={onCreatedExercise}
        onPick={(ids) => {
          const id = ids[0];
          if (id) update((c) => {
            const swaps = { ...c.swaps };
            if (id === swapFor) delete swaps[swapFor]; else swaps[swapFor] = id;
            return { ...c, swaps };
          });
          setSwapFor(null);
        }}
      />
    );
  }

  return (
    <div className="preview">
      <div className="preview-head">
        <button className="icon-btn" onClick={onClose} aria-label={desktop ? "Close" : "Back"}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{desktop ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M15 5l-7 7 7 7" />}</svg>
        </button>
        <div style={{ minWidth: 0 }}>
          <span className="kicker">{hero.label}{hero.sub ? ` · ${hero.sub}` : ""}</span>
          <h1 className="preview-name">{t.name.toUpperCase()}</h1>
          <span className="small muted">≈ {estimateMinutes(t, settings.default_rest_sec)} min · {t.exercises.length} exercises · {t.exercises.reduce((a, x) => a + x.sets, 0)} sets</span>
        </div>
      </div>

      {isToday && !desktop && muscles.length > 0 && (
        <section className="sc" aria-label="How do these muscles feel?">
          <h2>How do these muscles feel?</h2>
          <p className="sc-sub">Only what today's session trains. Leave as Normal if unsure.</p>
          {muscles.map((m) => {
            const cur = (ratings.get(m) as SoreLevel | undefined) ?? "normal";
            return (
              <div key={m} className="sc-row">
                <b>{MUSCLE_LABEL[m]}</b>
                <div className="sc-opts" role="radiogroup" aria-label={MUSCLE_LABEL[m]}>
                  {SORE_LEVELS.map((l) => <button key={l} type="button" role="radio" aria-checked={cur === l} className={`${l}${cur === l ? " on" : ""}`} onClick={() => rate(m, l)}>{SORE_LABEL[l]}</button>)}
                </div>
              </div>
            );
          })}
          {soreCtx.why && <p className="sc-phase">{soreCtx.why}</p>}
          {rateErr && <p className="small error" style={{ margin: 0 }}>{rateErr}</p>}
        </section>
      )}

      <ol className="preview-list">
        {t.exercises.map((te, i) => {
          const orig = base.exercises[i];
          const swapped = tw.swaps[orig.exercise_id];
          const ex = exMap.get(te.exercise_id);
          const first = ex ? t.exercises.findIndex((x) => exMap.get(x.exercise_id)?.muscle === ex.muscle) === i : false;
          const exAdj = soreAdjust(opts.adj, ex, ratings, te.sets, soreCtx, first);
          const exOpts = { ...opts, adj: exAdj };
          const pr = coachExercise(ex, te.exercise_id,
            { sets: te.sets, rep_min: te.rep_min, rep_max: te.rep_max, target_rpe: te.target_rpe, progression: te.progression, on_stall: te.on_stall, increment_kg: te.increment_kg },
            workouts, templates, nowIso, swapped ? { ...exOpts, swapFrom: { id: orig.exercise_id, exercise: exMap.get(orig.exercise_id) } } : exOpts);
          const sore = levelFor(ex, ratings);
          // The same exercise without the muscle rating, to say exactly what the rating changed
          const prBase = sore && sore.level !== "normal" ? coachExercise(ex, te.exercise_id,
            { sets: te.sets, rep_min: te.rep_min, rep_max: te.rep_max, target_rpe: te.target_rpe, progression: te.progression, on_stall: te.on_stall, increment_kg: te.increment_kg },
            workouts, templates, nowIso, swapped ? { ...opts, swapFrom: { id: orig.exercise_id, exercise: exMap.get(orig.exercise_id) } } : opts) : null;
          const soreChip = sore && sore.level !== "normal" ? sore : null;
          const alt = soreChip?.level === "very_sore" && !swapped ? lowStretchSwap(ex, exercises, t.exercises.map((x) => x.exercise_id), lastDone) : null;
          const delta = tw.sets[orig.exercise_id] ?? 0;
          const setDelta = (d: number) => update((c) => {
            const v = (c.sets[orig.exercise_id] ?? 0) + d;
            const sets = { ...c.sets };
            if (v === 0) delete sets[orig.exercise_id]; else sets[orig.exercise_id] = v;
            return { ...c, sets };
          });
          return (
            <li key={i} className="pv-row">
              <div className="pv-row-main">
                <span><strong>{ex?.name ?? "Exercise"}</strong>{ex && <span className="small muted"> · {MUSCLE_LABEL[ex.muscle]}</span>}</span>
                {swapped && <span className="small pv-swapped">Swapped from {exMap.get(orig.exercise_id)?.name ?? "the plan"}</span>}
                <span className="pv-target">
                  {pr?.weight != null ? targetLine(pr) : `${te.sets} sets · ${reps(te.rep_min, te.rep_max)} reps${te.target_rpe != null ? ` @ RPE ${te.target_rpe}` : ""}`}
                  {soreChip
                    ? <span className={`chip-s ${soreChip.level}`}>{MUSCLE_LABEL[soreChip.muscle]} {SORE_LABEL[soreChip.level].toLowerCase()}</span>
                    : pr && pr.status !== "build_reps" && pr.status !== "new" && pr.status !== "swap" && <span className={`coach-chip tone-${STATUS_TONE[pr.status]}`} style={{ marginLeft: 6 }}>{STATUS_LABEL[pr.status]}</span>}
                </span>
                {soreChip && pr && prBase && <span className="pv-why">{soreChange(soreChip.level, MUSCLE_LABEL[soreChip.muscle], prBase, pr)}</span>}
                {alt && !desktop && (
                  <span className="pv-alt"><span>Less stretch on the {MUSCLE_LABEL[alt.muscle].toLowerCase()}: <b>{alt.name}</b></span><button className="link small" onClick={() => update((c) => ({ ...c, swaps: { ...c.swaps, [orig.exercise_id]: alt.id } }))}>Swap</button></span>
                )}
                <span className="small muted">Reps {reps(te.rep_min, te.rep_max)} · RPE {te.target_rpe ?? "–"} · rest {rest(te.rest_sec)}</span>
              </div>
              {!desktop && <div className="pv-row-ctl">
                <span className="bd-sets">
                  <button className="icon-btn" disabled={te.sets <= 1} aria-label={`One set fewer of ${ex?.name ?? "this exercise"} today`} onClick={() => setDelta(-1)}>−</button>
                  <span className="num">{pr?.sets ?? te.sets}</span>
                  <button className="icon-btn" disabled={te.sets >= 10} aria-label={`One more set of ${ex?.name ?? "this exercise"} today`} onClick={() => setDelta(1)}>+</button>
                </span>
                {pr && prBase && pr.sets !== prBase.sets && <span className="small muted">of {prBase.sets} without the rating</span>}
                {delta !== 0 && <span className="small pv-delta">{delta > 0 ? `+${delta}` : delta} set{Math.abs(delta) === 1 ? "" : "s"}</span>}
                <button className="link small" onClick={() => setSwapFor(orig.exercise_id)}>{swapped ? "Change swap" : "Swap"}</button>
                {swapped && <button className="link small" onClick={() => update((c) => { const swaps = { ...c.swaps }; delete swaps[orig.exercise_id]; return { ...c, swaps }; })}>Undo swap</button>}
              </div>}
            </li>
          );
        })}
      </ol>

      {hasTweaks(tw) && (
        <p className="small muted preview-note">
          Tweaked for {isToday ? "today" : "that day"} only. Your template and week plan stay as they are. <button className="link small" onClick={() => update(() => NO_TWEAKS)}>Reset</button>
        </p>
      )}

      <div className="preview-foot">
        {desktop ? (
          <p className="small muted" style={{ margin: 0 }}>Tweak and start it from your phone.</p>
        ) : isToday ? (
          <>
            <span className="small muted">{anySore ? `Adjusted for how your muscles feel${scan ? " and today's readiness" : ""}` : scan ? "Loads adjusted for today's readiness" : "A readiness scan runs first"}</span>
            <button className="btn primary block" onClick={() => onStart(t)}>Start</button>
          </>
        ) : (
          <p className="small muted" style={{ margin: 0 }}>Planned for {new Date(hero.date + "T12:00:00").toLocaleDateString("en-IE", { weekday: "long", day: "numeric", month: "short" })}. You can start it on the day.</p>
        )}
      </div>
    </div>
  );
}

/** One format for every exercise: "3 sets · 80 kg × 10, 9, 8 @ RPE 8" or "2 sets · 45 kg × 10 each @ RPE 7". */
function targetLine(pr: Prescription): string {
  const rpe = pr.rpe != null ? ` @ RPE ${pr.rpe}` : "";
  const n = `${pr.sets} set${pr.sets === 1 ? "" : "s"}`;
  if (pr.weights && new Set(pr.weights).size > 1) return `${n} · ${pr.headline}`;
  const same = pr.reps.length > 0 && pr.reps.every((x) => x === pr.reps[0]);
  const reps = same ? `${pr.reps[0]}${pr.reps.length > 1 ? " each" : ""}` : pr.reps.join(", ");
  return `${n} · ${pr.weight != null ? `${fmtKg(pr.weight)} kg × ` : ""}${reps}${rpe}`;
}

/** What a muscle rating actually changed, e.g. "Very sore chest: 3 → 2 sets, 85 → 80 kg, RPE 8 → 7." */
function soreChange(level: SoreLevel, muscle: string, base: Prescription, now: Prescription): string {
  const what = `${SORE_LABEL[level]} ${muscle.toLowerCase()}`;
  const bits: string[] = [];
  if (now.sets !== base.sets) bits.push(`${base.sets} → ${now.sets} sets`);
  if (base.weight != null && now.weight != null && now.weight !== base.weight) bits.push(`${fmtKg(base.weight)} → ${fmtKg(now.weight)} kg`);
  else if ((level === "very_sore") && base.weight != null && now.weight === base.weight) bits.push("same weight (5% is less than one weight step here)");
  if (base.rpe != null && now.rpe != null && now.rpe !== base.rpe) bits.push(`RPE ${base.rpe} → ${now.rpe}`);
  if (level === "fresh") return bits.length ? `${what}: ${bits.join(", ")}.` : `${what}: nothing held back today.`;
  if (base.sets <= 2 && now.sets === base.sets) bits.unshift(`stays at ${now.sets} sets (the minimum)`);
  const tail = level === "very_sore" ? " Training through soreness is fine; it usually eases once you're warm." : level === "sore" ? " No increase today." : "";
  return `${what}: ${bits.length ? bits.join(", ") : "no change needed"}.${tail}`;
}
