// Nutrition phases: a block of deficit, maintenance or surplus eating. Each has a start date, an optional planned
// end, an optional goal weight and a target weekly rate (% of bodyweight a week). Macros live in the targets
// table and are matched to a phase by date; the app never changes them. Starting a new phase ends the current one
// the day before.
import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { PHASE_RATE, setPhaseSource, type Phase } from "./readiness";
import { addDays, todayYmd, fromYmd, type TrendPoint } from "./nutrition";

export interface NutritionPhase {
  id: string; kind: Phase; started_on: string; planned_end: string | null; ended_on: string | null;
  goal_weight_kg: number | null; rate_lo: number | null; rate_hi: number | null; note: string | null;
}

let phases: NutritionPhase[] = [];
let loaded = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const num = (v: unknown) => (v == null ? null : Number(v));

export async function loadPhases(): Promise<void> {
  const { data, error } = await supabase.from("phases").select("id, kind, started_on, planned_end, ended_on, goal_weight_kg, rate_lo, rate_hi, note").order("started_on");
  if (error) throw error;
  phases = (data ?? []).map((r) => ({ ...r, goal_weight_kg: num(r.goal_weight_kg), rate_lo: num(r.rate_lo), rate_hi: num(r.rate_hi) })) as NutritionPhase[];
  loaded = true;
  emit();
}
export function usePhases(): NutritionPhase[] {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return phases;
}
export const phasesLoaded = () => loaded;
export const allPhases = () => phases;

/** When a phase stops: the day it was ended, or the day before the next one started, or open (null). */
export function endOf(p: NutritionPhase, list = phases): string | null {
  if (p.ended_on) return p.ended_on;
  const next = list.find((q) => q.started_on > p.started_on);
  return next ? addDays(next.started_on, -1) : null;
}
/** The phase covering a day, if any. */
export function phaseOn(day: string, list = phases): NutritionPhase | null {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    if (p.started_on > day) continue;
    const end = endOf(p, list);
    return end && end < day ? null : p;
  }
  return null;
}
export const currentPhase = () => phaseOn(todayYmd());
// Coach, set targets and the strength report read the phase from here once any phase exists
setPhaseSource(() => (loaded && phases.length ? currentPhase()?.kind ?? null : undefined));

/** Target rate band (% of bodyweight a week), the phase's own or the standard one for its type. */
export function rateBand(p: NutritionPhase): { lo: number; hi: number } {
  const d = PHASE_RATE[p.kind];
  return { lo: p.rate_lo ?? d.lo, hi: p.rate_hi ?? d.hi };
}
export const fmtPct = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x).toFixed(2).replace(/\.?0+$/, "")}`;
export function bandText(b: { lo: number; hi: number }): string {
  if (b.lo < 0 && b.hi < 0) return `lose ${Math.abs(b.hi)}–${Math.abs(b.lo)}% a week`;
  if (b.lo > 0 && b.hi > 0) return `gain ${b.lo}–${b.hi}% a week`;
  if (b.lo === -b.hi) return `stay within ±${b.hi}% a week`;
  return `${fmtPct(b.lo)} to ${fmtPct(b.hi)}% a week`;
}

/** Short form for a stat: "0.5–1%", "±0.25%", "0.25–0.5%". */
export function bandShort(b: { lo: number; hi: number }): string {
  if (b.lo < 0 && b.hi < 0) return `${Math.abs(b.hi)}–${Math.abs(b.lo)}%`;
  if (b.lo > 0 && b.hi > 0) return `${b.lo}–${b.hi}%`;
  if (b.lo === -b.hi) return `±${b.hi}%`;
  return `${fmtPct(b.lo)} to ${fmtPct(b.hi)}%`;
}

/** Week number in the phase (1-based) and, with a planned end, how many weeks it runs. */
export function phaseWeek(p: NutritionPhase, day = todayYmd()): { week: number; of: number | null } {
  const d = (a: string, b: string) => Math.round((fromYmd(b).getTime() - fromYmd(a).getTime()) / 86400000);
  const end = endOf(p);
  const at = end && end < day ? end : day;
  const week = Math.floor(d(p.started_on, at) / 7) + 1;
  const stop = p.planned_end ?? end;
  return { week, of: stop ? Math.ceil((d(p.started_on, stop) + 1) / 7) : null };
}

/** Trend weight on a day (nearest point at or before it). */
export function trendAt(points: TrendPoint[], day: string): number | null {
  let v: number | null = null;
  for (const p of points) { if (p.day > day) break; v = p.trend; }
  return v ?? points[0]?.trend ?? null;
}

/** Projected date to reach the goal at the current rate (kg a week), or null when not heading that way. */
export function projectGoal(now: number, goal: number, kgPerWeek: number, from = todayYmd()): string | null {
  const gap = goal - now;
  if (Math.abs(gap) < 0.05) return from;
  if (kgPerWeek === 0 || Math.sign(gap) !== Math.sign(kgPerWeek)) return null;
  const weeks = gap / kgPerWeek;
  if (weeks > 104) return null;
  return addDays(from, Math.round(weeks * 7));
}

export interface PhaseInput { kind: Phase; started_on: string; planned_end: string | null; goal_weight_kg: number | null; rate_lo: number | null; rate_hi: number | null; note?: string | null }

/** Start a phase. Phases that would still be open on its start day are ended the day before. */
export async function startPhase(x: PhaseInput): Promise<void> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("You're signed out. Sign in again.");
  const before = addDays(x.started_on, -1);
  for (const p of phases) {
    if (p.started_on >= x.started_on) throw new Error("A phase already starts on or after that day. Edit that one instead.");
    if (!p.ended_on || p.ended_on >= x.started_on) {
      const { error } = await supabase.from("phases").update({ ended_on: before < p.started_on ? p.started_on : before }).eq("id", p.id);
      if (error) throw error;
    }
  }
  const { error } = await supabase.from("phases").insert({ user_id: u.user.id, ...x });
  if (error) throw error;
  await loadPhases();
}
export async function updatePhase(id: string, x: Partial<PhaseInput> & { ended_on?: string | null }): Promise<void> {
  const { error } = await supabase.from("phases").update(x).eq("id", id);
  if (error) throw error;
  await loadPhases();
}
export async function deletePhase(id: string): Promise<void> {
  const { error } = await supabase.from("phases").delete().eq("id", id);
  if (error) throw error;
  await loadPhases();
}
