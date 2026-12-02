// "Ease back in": a short ramp back to your working weights after a break or being unwell. Started by hand.
//
// Why: strength is largely kept for a few weeks off (Bosquet et al. 2013 meta-analysis: maximal strength
// trivially changed up to ~4 weeks), but work capacity and recovery drop first, especially after illness.
// Common return guidance: 1–2 weeks off ≈ 80–90% of previous loads, 2–4 weeks ≈ 60–75%, 4+ weeks ≈ 50–60%,
// building back over several sessions, effort kept well short of failure. So each comeback session uses a
// share of your last pre-break working weight and a capped RPE, sets stay as planned, and the sessions are
// left out of progression and stall checks: when it ends, the coach carries on from your pre-break numbers.
import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import type { Workout } from "./strength";

export interface Comeback { id: string; started_at: string; sessions: number; break_days: number | null; reason: string | null; ended_at: string | null }
export interface ComebackStep { index: number; of: number; factor: number; rpe: number; episode: Comeback }

/** The ramp, by length. Each step: share of your last pre-break weight, and the RPE cap. */
export const RAMPS: Record<number, { factor: number; rpe: number }[]> = {
  1: [{ factor: 0.9, rpe: 7 }],
  2: [{ factor: 0.85, rpe: 7 }, { factor: 0.95, rpe: 8 }],
  3: [{ factor: 0.8, rpe: 7 }, { factor: 0.9, rpe: 7 }, { factor: 0.95, rpe: 8 }],
  4: [{ factor: 0.75, rpe: 7 }, { factor: 0.85, rpe: 7 }, { factor: 0.9, rpe: 8 }, { factor: 0.95, rpe: 8 }],
  5: [{ factor: 0.7, rpe: 7 }, { factor: 0.8, rpe: 7 }, { factor: 0.85, rpe: 8 }, { factor: 0.9, rpe: 8 }, { factor: 0.95, rpe: 8 }],
  6: [{ factor: 0.6, rpe: 6 }, { factor: 0.7, rpe: 7 }, { factor: 0.8, rpe: 7 }, { factor: 0.85, rpe: 8 }, { factor: 0.9, rpe: 8 }, { factor: 0.95, rpe: 8 }],
};
/** Suggested length from the break: under 2 weeks → 2 sessions, 2–4 weeks → 4, longer → 6. */
export const lengthFor = (breakDays: number | null) => (breakDays == null || breakDays < 14 ? 2 : breakDays < 28 ? 4 : 6);
const rampOf = (n: number) => RAMPS[Math.min(6, Math.max(1, n))];

let episodes: Comeback[] = [];
let lastWorkouts: Workout[] = [];
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export async function loadComebacks(): Promise<void> {
  const { data, error } = await supabase.from("comebacks").select("id, started_at, sessions, break_days, reason, ended_at").order("started_at");
  if (error) throw error;
  episodes = (data ?? []) as Comeback[];
  emit();
}
export function useComebacks(): Comeback[] {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return episodes;
}
/** Called from the app render with your workouts, so "which session of the comeback is next" stays current. */
export function setComebackWorkouts(ws: Workout[]) { lastWorkouts = ws; }

/** Workouts that fall inside an episode, in order (the first `sessions` after it started, before it was ended). */
function inEpisode(e: Comeback, ws: Workout[]): Workout[] {
  return ws.filter((w) => w.started_at >= e.started_at && (!e.ended_at || w.started_at < e.ended_at))
    .sort((a, b) => a.started_at.localeCompare(b.started_at)).slice(0, e.sessions);
}

/** The comeback step for a session starting at `at` (null when none applies). */
export function comebackStepAt(at: string, excludeId?: string): ComebackStep | null {
  for (let i = episodes.length - 1; i >= 0; i--) {
    const e = episodes[i];
    if (at < e.started_at || (e.ended_at && at >= e.ended_at)) continue;
    const done = inEpisode(e, lastWorkouts.filter((w) => w.id !== excludeId)).filter((w) => w.started_at < at).length;
    if (done >= e.sessions) return null;
    const r = rampOf(e.sessions)[done];
    return { index: done + 1, of: e.sessions, factor: r.factor, rpe: r.rpe, episode: e };
  }
  return null;
}
/** The step for your next session, if a comeback is on. */
export const comebackNow = () => comebackStepAt(new Date().toISOString());
/** Sessions logged as part of a comeback: left out of progression, stalls and trends' "best". */
export function isComebackWorkout(w: Workout): boolean {
  return episodes.some((e) => inEpisode(e, lastWorkouts).some((x) => x.id === w.id));
}

/** Days since your last strength session (the break being come back from). */
export function breakDays(ws: Workout[]): number | null {
  const last = ws.reduce<string | null>((a, w) => (!a || w.started_at > a ? w.started_at : a), null);
  return last ? Math.floor((Date.now() - new Date(last).getTime()) / 864e5) : null;
}

export async function startComeback(sessions: number, breakDaysN: number | null, reason: string | null): Promise<void> {
  // Starting a new one ends any that's still running
  const open = episodes.filter((e) => !e.ended_at);
  if (open.length) await supabase.from("comebacks").update({ ended_at: new Date().toISOString() }).in("id", open.map((e) => e.id));
  const { error } = await supabase.from("comebacks").insert({ sessions, break_days: breakDaysN, reason });
  if (error) throw error;
  await loadComebacks();
}
/** End early ("felt strong") or add sessions. */
export async function endComeback(id: string): Promise<void> {
  const { error } = await supabase.from("comebacks").update({ ended_at: new Date().toISOString() }).eq("id", id);
  if (error) throw error;
  await loadComebacks();
}
export async function extendComeback(e: Comeback): Promise<void> {
  const next = e.sessions >= 6 ? 6 : e.sessions + 1;
  const { error } = await supabase.from("comebacks").update({ sessions: next }).eq("id", e.id);
  if (error) throw error;
  await loadComebacks();
}
