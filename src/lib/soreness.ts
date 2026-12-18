// Pre-workout muscle check: rate each muscle today's session trains (Fresh / Normal / Sore / Very sore) on the
// workout preview, and the plan adjusts per exercise.
//
// Rules, by the exercise's main muscle (a very sore secondary mover counts as "sore"; others are ignored):
//   Fresh      take any increase you've earned (unless readiness is low); +1 set on that muscle's first
//              exercise only off a deficit (maintenance, surplus or a high-calorie day) and not after under-eating
//   Normal     as planned
//   Sore       −1 set, no increase today, stop at target RPE; when cautious (deficit or under-ate yesterday)
//              the load also eases 2.5%
//   Very sore  −1 set (−2 from 4+ planned), −5% load, target RPE −1; the preview offers a lower-stretch swap
// Combined with readiness without stacking: the larger set cut wins, load never below −15% overall, never
// under 2 sets. Once you rate any muscle today, the morning scan's whole-body soreness no longer trims sets.
//
// Evidence: soreness (DOMS) peaks around 24–48 h and higher soreness goes with short-term performance dips;
// lifters ease off by cutting volume first, then load and effort (reps in reserve). It's fine to train a
// mildly sore muscle; soreness also fades as you repeat a routine (repeated bout effect), so a muscle that's
// very sore before the same session again and again is flagged in the workout review.
import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import type { Exercise, Muscle } from "./strength";
import { MUSCLE_LABEL, secondaryOf } from "./strength";
import type { Adjustment, Band, Phase } from "./readiness";
import { adjustmentFor } from "./readiness";
import type { NutritionData } from "./nutrition";
import { addDays, dayTotals, targetFor } from "./nutrition";

export type SoreLevel = "fresh" | "normal" | "sore" | "very_sore";
export const SORE_LABEL: Record<SoreLevel, string> = { fresh: "Fresh", normal: "Normal", sore: "Sore", very_sore: "Very sore" };
export const SORE_LEVELS: SoreLevel[] = ["fresh", "normal", "sore", "very_sore"];
const RANK: Record<SoreLevel, number> = { fresh: 0, normal: 1, sore: 2, very_sore: 3 };

export interface SoreRow { day: string; muscle: Muscle; level: SoreLevel; template_id: string | null }

let rows: SoreRow[] = [];
let loaded = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export async function loadSoreness(): Promise<void> {
  const since = new Date(Date.now() - 120 * 86400000).toISOString().slice(0, 10);
  const { data, error } = await supabase.from("muscle_soreness").select("day, muscle, level, template_id").gte("day", since).order("day", { ascending: false });
  if (error) throw error;
  rows = (data ?? []) as SoreRow[];
  loaded = true;
  emit();
}
export function useSoreness(): SoreRow[] {
  const [, set] = useState(0);
  useEffect(() => {
    const f = () => set((n) => n + 1);
    subs.add(f);
    if (!loaded) loadSoreness().catch(() => { /* offline: no ratings */ });
    return () => { subs.delete(f); };
  }, []);
  return rows;
}

/** Ratings for one day, by muscle. */
export function ratingsOn(day: string): Map<Muscle, SoreLevel> {
  return new Map(rows.filter((r) => r.day === day).map((r) => [r.muscle, r.level]));
}

export async function rateMuscle(day: string, muscle: Muscle, level: SoreLevel, templateId: string | null): Promise<void> {
  const prev = rows;
  rows = [{ day, muscle, level, template_id: templateId }, ...rows.filter((r) => !(r.day === day && r.muscle === muscle))];
  emit();
  const { error } = await supabase.from("muscle_soreness").upsert({ day, muscle, level, template_id: templateId, updated_at: new Date().toISOString() }, { onConflict: "user_id,day,muscle" });
  if (error) { rows = prev; emit(); throw error; }
}

/** The level that applies to an exercise: its main muscle's rating; a very sore secondary mover counts as sore. */
export function levelFor(ex: Pick<Exercise, "name" | "muscle" | "secondary"> | undefined, ratings: Map<Muscle, SoreLevel>): { level: SoreLevel; muscle: Muscle } | null {
  if (!ex || !ratings.size) return null;
  const main = ratings.get(ex.muscle) ?? "normal";
  const fromSecondary = secondaryOf(ex).find((m) => ratings.get(m) === "very_sore");
  if (fromSecondary && RANK[main] < RANK.sore) return { level: "sore", muscle: fromSecondary };
  return { level: main, muscle: ex.muscle };
}

export interface SoreContext { cautious: boolean; extraOk: boolean; why: string }

/** How phase and calories shape the rules: a deficit or under-eating yesterday makes soreness count for more;
 *  maintenance, a surplus or a high-calorie day lets a fresh muscle take an extra set. */
export function soreContext(phase: Phase | null, todayKcal: number | null, baseKcal: number | null, yesterday: { ate: number; target: number } | null): SoreContext {
  const underAte = yesterday != null && yesterday.target - yesterday.ate > 300;
  const highDay = todayKcal != null && baseKcal != null && todayKcal > baseKcal + 150;
  const cautious = phase === "deficit" || underAte;
  const extraOk = !cautious && (phase === "maintenance" || phase === "surplus" || highDay);
  const why = phase === "deficit"
    ? "In a deficit, sore muscles are treated a step more cautiously and Fresh adds no sets."
    : underAte ? "You ate well under target yesterday, so sore muscles are treated a step more cautiously."
      : highDay ? "Higher-calorie day: a fresh muscle can take an extra set on its first exercise."
        : phase === "surplus" ? "In a surplus, a fresh muscle can take an extra set on its first exercise."
          : phase === "maintenance" ? "At maintenance, a fresh muscle can take an extra set on its first exercise." : "";
  return { cautious, extraOk, why };
}

const NEUTRAL: Omit<Adjustment, "score"> = { band: "ready" as Band, loadFactor: 1, rpeOffset: 0, rpeCap: null, setDelta: 0, allowProgression: true, headline: "Train as planned", reasons: [] };

/** Today's adjustment for one exercise: readiness combined with its muscle's rating.
 *  `rated` = you rated muscles today (then the scan's whole-body soreness stops trimming sets). */
export function soreAdjust(base: Adjustment | null, ex: Pick<Exercise, "name" | "muscle" | "secondary"> | undefined, ratings: Map<Muscle, SoreLevel>, plannedSets: number, ctx: SoreContext, firstForMuscle: boolean): Adjustment | null {
  const hit = levelFor(ex, ratings);
  if (!hit) return base;
  // Per-muscle ratings replace the scan's whole-body soreness question
  const r: Adjustment = base ? { ...adjustmentFor({ score: base.score, soreness: 5 }) } : { ...NEUTRAL, score: 0 };
  const m = MUSCLE_LABEL[hit.muscle].toLowerCase();
  const low = r.band === "low" || r.band === "very_low";
  let setDelta = 0, factor = 1, rpeOffset = 0, hold = false, note = "";
  if (hit.level === "fresh") {
    if (!low) r.allowProgression = true;
    if (ctx.extraOk && firstForMuscle && r.setDelta === 0) { setDelta = 1; note = `Fresh ${m}: one extra set today.`; }
  } else if (hit.level === "sore") {
    setDelta = -1; hold = true;
    if (ctx.cautious) factor = 0.975;
    note = `Sore ${m}: one set fewer (never under 2), no increase today${factor < 1 ? ", load eased 2.5% where the weight steps allow" : ""}, stop at your target RPE.`;
  } else if (hit.level === "very_sore") {
    setDelta = plannedSets >= 4 ? -2 : -1; hold = true; factor = 0.95; rpeOffset = -1;
    note = `Very sore ${m}: ${setDelta === -2 ? "two sets" : "one set"} fewer (never under 2), 5% lighter where the weight steps allow, RPE 1 lower. Training through soreness is fine; it usually eases once you're warm.`;
  }
  if (hit.level === "normal") return base ? r : null;
  if (hit.level === "fresh" && !setDelta) return base ? r : null;
  return {
    ...r,
    setDelta: setDelta < 0 ? Math.min(r.setDelta, setDelta) : r.setDelta + setDelta,
    loadFactor: Math.max(0.85, r.loadFactor * factor),
    rpeOffset: Math.min(r.rpeOffset, rpeOffset),
    allowProgression: hold ? false : r.allowProgression,
    soreHold: hold && r.allowProgression,
    note,
  };
}

/** Muscles a session trains (main muscles, in order of first appearance). */
export function sessionMuscles(exs: (Pick<Exercise, "muscle"> | undefined)[]): Muscle[] {
  const out: Muscle[] = [];
  for (const e of exs) if (e && !out.includes(e.muscle)) out.push(e.muscle);
  return out;
}

/** A lower-stretch option for a very sore muscle: a machine or cable lift for the same muscle not already in
 *  the session, favouring ones you've done most recently. */
export function lowStretchSwap(ex: Exercise | undefined, exercises: Exercise[], inSession: string[], lastDone: (id: string) => string): Exercise | null {
  if (!ex) return null;
  const stretchy = /incline|fly|flye|deficit|stretch|romanian|rdl|stiff|sissy|nordic|pullover|overhead/i;
  const c = exercises.filter((e) => e.muscle === ex.muscle && !e.archived && e.id !== ex.id && !inSession.includes(e.id) && (e.equipment === "machine" || e.equipment === "cable" || e.equipment === "smith") && !stretchy.test(e.name));
  if (!c.length) return null;
  return c.sort((a, b) => lastDone(b.id).localeCompare(lastDone(a.id)))[0];
}

/** Very sore before most recent sessions of this template: { muscle, times, of }. */
export function sorePatterns(templateId: string | null, sessionDays: string[]): { muscle: Muscle; times: number; of: number }[] {
  if (!templateId) return [];
  const days = sessionDays.slice(0, 4);
  if (days.length < 3) return [];
  const byMuscle = new Map<Muscle, number>();
  for (const r of rows) if (r.template_id === templateId && r.level === "very_sore" && days.includes(r.day)) byMuscle.set(r.muscle, (byMuscle.get(r.muscle) ?? 0) + 1);
  return [...byMuscle.entries()].filter(([, n]) => n >= 3).map(([muscle, times]) => ({ muscle, times, of: days.length }));
}

/** The phase and calorie context for today from your nutrition data. */
export function soreContextFor(nutri: NutritionData, phase: Phase | null, today: string): SoreContext {
  const todayT = targetFor(nutri.targets, today);
  const baseT = targetFor(nutri.targets.filter((t) => !t.day_only), today);
  const y = addDays(today, -1);
  const ate = dayTotals(nutri).get(y);
  const yt = targetFor(nutri.targets, y);
  return soreContext(phase, todayT?.kcal ?? null, baseT?.kcal ?? null, ate && ate.entries > 0 && yt ? { ate: ate.kcal, target: yt.kcal } : null);
}
