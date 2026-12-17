// Phase roadmap: what-if phases planned after the current one, and the weight path they'd lead to.
// Drafts only: nothing here changes your phases, macros or the coach. Starting a draft opens the normal new-phase
// form (with your coach's macros), and the draft is removed once that phase is saved.
//
// The projection uses each phase's target rate (% of bodyweight a week), compounding week to week, as a range:
// one path at each end of the rate band and one through the middle. It starts from today's trend weight; the rest
// of the current phase (to its planned end) uses its own band, then each draft follows in order.
import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { PHASE_RATE, type Phase } from "./readiness";
import { addDays, fromYmd, todayYmd, type TrendPoint } from "./nutrition";
import { rateBand, type NutritionPhase } from "./phases";

/** A planned phase. Phases run back to back: each starts the day after the one before ends (the first, the day
 *  after the current phase's planned end), and lasts `days`. */
export interface PhaseDraft { id: string; position: number; kind: Phase; days: number; rate_lo: number | null; rate_hi: number | null; note: string | null }
export interface DraftInput { kind: Phase; days: number; rate_lo: number | null; rate_hi: number | null; note?: string | null }

let drafts: PhaseDraft[] = [];
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const num = (v: unknown) => (v == null ? null : Number(v));

export async function loadDrafts(): Promise<void> {
  const { data, error } = await supabase.from("phase_drafts").select("id, position, kind, days, weeks, rate_lo, rate_hi, note").order("position").order("created_at");
  if (error) throw error;
  drafts = (data ?? []).map((r) => ({ id: r.id, kind: r.kind, note: r.note, days: Number(r.days ?? Number(r.weeks ?? 1) * 7), position: Number(r.position), rate_lo: num(r.rate_lo), rate_hi: num(r.rate_hi) })) as PhaseDraft[];
  emit();
}
export function useDrafts(): PhaseDraft[] {
  const [, set] = useState(0);
  useEffect(() => {
    const f = () => set((n) => n + 1);
    subs.add(f);
    loadDrafts().catch(() => { /* offline: keep what we have */ });
    return () => { subs.delete(f); };
  }, []);
  return drafts;
}

const row = (x: Partial<DraftInput>) => (x.days != null ? { ...x, weeks: Math.max(1, Math.min(52, Math.round(x.days / 7))) } : x);
export async function saveDraft(x: DraftInput, id?: string): Promise<void> {
  if (id) {
    const { error } = await supabase.from("phase_drafts").update(row(x)).eq("id", id);
    if (error) throw error;
  } else {
    const position = drafts.length ? Math.max(...drafts.map((d) => d.position)) + 1 : 0;
    const { error } = await supabase.from("phase_drafts").insert({ ...row(x), position });
    if (error) throw error;
  }
  await loadDrafts();
}
/** Change a planned phase's length only (used when the next phase's start date moves). */
export async function setDraftDays(id: string, days: number): Promise<void> {
  const { error } = await supabase.from("phase_drafts").update(row({ days })).eq("id", id);
  if (error) throw error;
}
export async function deleteDraft(id: string): Promise<void> {
  const { error } = await supabase.from("phase_drafts").delete().eq("id", id);
  if (error) throw error;
  await loadDrafts();
}
/** Move a draft one place earlier (-1) or later (+1). */
export async function moveDraft(id: string, dir: -1 | 1): Promise<void> {
  const i = drafts.findIndex((d) => d.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= drafts.length) return;
  const order = [...drafts];
  [order[i], order[j]] = [order[j], order[i]];
  for (let k = 0; k < order.length; k++) {
    if (order[k].position === k) continue;
    const { error } = await supabase.from("phase_drafts").update({ position: k }).eq("id", order[k].id);
    if (error) throw error;
  }
  await loadDrafts();
}

export const draftBand = (d: Pick<PhaseDraft, "kind" | "rate_lo" | "rate_hi">) => ({ lo: d.rate_lo ?? PHASE_RATE[d.kind].lo, hi: d.rate_hi ?? PHASE_RATE[d.kind].hi });

export interface RoadSegment {
  kind: Phase;
  start: string;
  end: string;
  draft: PhaseDraft | null; // null = the rest of the current phase
  band: { lo: number; hi: number };
  /** Projected weight at the end: low and high end of the range, and the middle */
  at: { lo: number; mid: number; hi: number };
}
export interface RoadPoint { day: string; lo: number; mid: number; hi: number }
export interface Roadmap {
  from: { day: string; kg: number };
  segments: RoadSegment[];
  points: RoadPoint[];
  /** The current phase has no planned end, so drafts are shown starting tomorrow */
  openEnded: boolean;
  /** Middle path reaches the current phase's goal weight on this day (null if it doesn't) */
  goalDay: string | null;
}

const days = (a: string, b: string) => Math.round((fromYmd(b).getTime() - fromYmd(a).getTime()) / 86400000);
const grow = (kg: number, pctWeek: number, nDays: number) => kg * Math.pow(1 + pctWeek / 100, nDays / 7);

export function buildRoadmap(cur: NutritionPhase | null, list: PhaseDraft[], trend: TrendPoint[], today = todayYmd()): Roadmap | null {
  const last = trend[trend.length - 1];
  if (!last) return null;
  const w0 = last.trend;
  const parts: { kind: Phase; start: string; end: string; draft: PhaseDraft | null; band: { lo: number; hi: number } }[] = [];
  let next = addDays(today, 1);
  const openEnded = !!cur && !cur.ended_on && (!cur.planned_end || cur.planned_end < today);
  if (cur && !cur.ended_on && cur.planned_end && cur.planned_end > today) {
    parts.push({ kind: cur.kind, start: next, end: cur.planned_end, draft: null, band: rateBand(cur) });
    next = addDays(cur.planned_end, 1);
  }
  for (const d of list) {
    const end = addDays(next, d.days - 1);
    parts.push({ kind: d.kind, start: next, end, draft: d, band: draftBand(d) });
    next = addDays(end, 1);
  }
  const points: RoadPoint[] = [{ day: today, lo: w0, mid: w0, hi: w0 }];
  const segments: RoadSegment[] = [];
  let a = w0, m = w0, b = w0; // paths at the band's low end, middle and high end
  let goalDay: string | null = null;
  const goal = cur?.goal_weight_kg ?? null;
  for (const p of parts) {
    const n = days(p.start, p.end) + 1;
    const mid = (p.band.lo + p.band.hi) / 2;
    const a0 = a, m0 = m, b0 = b;
    for (let k = 7; k < n; k += 7) {
      const day = addDays(p.start, k - 1);
      const pt = { day, lo: grow(a0, p.band.lo, k), mid: grow(m0, mid, k), hi: grow(b0, p.band.hi, k) };
      points.push(pt);
    }
    a = grow(a0, p.band.lo, n); m = grow(m0, mid, n); b = grow(b0, p.band.hi, n);
    points.push({ day: p.end, lo: a, mid: m, hi: b });
    if (goal != null && goalDay == null && !p.draft) {
      const dir = Math.sign(goal - m0);
      if (dir !== 0 && Math.sign(goal - m) !== dir) {
        // Day the middle path crosses the goal
        const weeks = Math.log(goal / m0) / Math.log(1 + mid / 100);
        if (Number.isFinite(weeks) && weeks >= 0) goalDay = addDays(p.start, Math.round(weeks * 7) - 1);
      }
    }
    segments.push({ ...p, at: { lo: Math.min(a, b), mid: m, hi: Math.max(a, b) } });
  }
  // Goal reached before today's projection even starts? Not projected.
  return { from: { day: today, kg: w0 }, segments, points, openEnded, goalDay };
}

/** Where the plan starts: the day after the current phase's planned end, or tomorrow. */
export function planStart(cur: NutritionPhase | null, today = todayYmd()): string {
  return cur && !cur.ended_on && cur.planned_end && cur.planned_end > today ? addDays(cur.planned_end, 1) : addDays(today, 1);
}
/** Start and end dates of each planned phase, in order. */
export function draftDates(cur: NutritionPhase | null, list: PhaseDraft[], today = todayYmd()) {
  let next = planStart(cur, today);
  return list.map((d) => { const start = next; const end = addDays(start, d.days - 1); next = addDays(end, 1); return { draft: d, start, end }; });
}
export const daysBetweenIncl = (a: string, b: string) => days(a, b) + 1;
