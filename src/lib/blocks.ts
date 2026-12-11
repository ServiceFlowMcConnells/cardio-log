// Training blocks: a planned run of weeks (e.g. 5 training weeks + a deload) laid over your program rotation.
// Each training week has a target RPE the coach uses for that week; main lifts can get one extra set from a
// chosen week, and can be prescribed by %1RM of a training max (90% of e1RM by default). The deload week is
// also written to deload_weeks, so the coach's normal deload handling applies. The coach still picks each
// RPE lift's load from your actual performance: the block sets the shape, not the numbers.
import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { setDeloadWeek, isDeloadAt } from "./deload";
import type { E1rmFormula, Exercise, Template, Workout } from "./strength";
import { e1rm, isWorking, muscleCredit, pctOf1rm, rirFromRpe, roundTo, sessionE1rm, trainingE1rm, type Muscle } from "./strength";
import type { Program } from "./programs";

export interface PctWeek { sets: number; reps: number; pct: number }
export interface MainLift {
  exercise_id: string;
  mode: "rpe" | "pct";
  /** Training max the percentages are taken from (pct mode) */
  tm_kg?: number | null;
  /** One entry per training week, then the deload week if the block has one (pct mode) */
  plan?: PctWeek[];
}
export interface TrainingBlock {
  id: string; name: string; started_on: string; weeks: number; deload: boolean; program_id: string | null;
  rpe: number[]; extra_set_from: number | null; lifts: MainLift[]; skipped: string[]; ended_on: string | null;
}
export type BlockInput = Omit<TrainingBlock, "id" | "skipped" | "ended_on"> & { skipped?: string[] };

// ---------- dates ----------
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const plusDays = (day: string, n: number) => { const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() + n); return ymd(d); };
export const mondayOf = (day: string) => { const d = new Date(`${day}T12:00:00`); const k = (d.getDay() + 6) % 7; return plusDays(day, -k); };
const dayOf = (at: string) => (at.length > 10 ? ymd(new Date(at)) : at);
export const todayStr = () => ymd(new Date());

// ---------- cache ----------
let blocks: TrainingBlock[] = [];
let loaded = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

const rowToBlock = (r: Record<string, unknown>): TrainingBlock => ({
  id: r.id as string, name: r.name as string, started_on: r.started_on as string, weeks: Number(r.weeks), deload: !!r.deload,
  program_id: (r.program_id as string) ?? null, rpe: ((r.rpe as unknown[]) ?? []).map(Number), extra_set_from: r.extra_set_from == null ? null : Number(r.extra_set_from),
  lifts: ((r.lifts as MainLift[]) ?? []).map((l) => ({ ...l, tm_kg: l.tm_kg == null ? null : Number(l.tm_kg) })),
  skipped: (r.skipped as string[]) ?? [], ended_on: (r.ended_on as string) ?? null,
});

export async function loadBlocks(): Promise<void> {
  const { data, error } = await supabase.from("training_blocks").select("id, name, started_on, weeks, deload, program_id, rpe, extra_set_from, lifts, skipped, ended_on").order("started_on");
  if (error) throw error;
  blocks = (data ?? []).map(rowToBlock);
  loaded = true;
  emit();
}
export function useBlocks(): TrainingBlock[] {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return blocks;
}
export const allBlocks = () => blocks;
export const blocksLoaded = () => loaded;

// ---------- weeks ----------
/** Monday of each week in the block: training weeks, then the deload week. Skipped (pushed-back) weeks are jumped. */
export function weekStarts(b: TrainingBlock): string[] {
  const out: string[] = [];
  const total = b.weeks + (b.deload ? 1 : 0);
  let w = mondayOf(b.started_on);
  for (let guard = 0; out.length < total && guard < 60; guard++, w = plusDays(w, 7)) if (!b.skipped.includes(w)) out.push(w);
  return out;
}
export const blockEnd = (b: TrainingBlock) => { const ws = weekStarts(b); return plusDays(ws[ws.length - 1], 6); };
/** Last day of the final training week (before the deload). */
export const trainingEnd = (b: TrainingBlock) => plusDays(weekStarts(b)[b.weeks - 1], 6);
export const stoppedOn = (b: TrainingBlock) => (b.ended_on && b.ended_on < blockEnd(b) ? b.ended_on : blockEnd(b));

export interface BlockWeek { block: TrainingBlock; index: number; deload: boolean; rpe: number | null; extraSet: boolean; start: string }
/** The block week covering a day (or ISO time), if any. */
export function blockWeekAt(at: string, list = blocks): BlockWeek | null {
  const day = dayOf(at);
  const mon = mondayOf(day);
  for (const b of list) {
    if (day < b.started_on || (b.ended_on && day > b.ended_on)) continue;
    const ws = weekStarts(b);
    const i = ws.indexOf(mon);
    if (i < 0) continue;
    const deload = b.deload && i === b.weeks;
    return { block: b, index: i, deload, rpe: deload ? null : b.rpe[i] ?? null, extraSet: !deload && b.extra_set_from != null && i + 1 >= b.extra_set_from, start: ws[i] };
  }
  return null;
}
export const currentBlockWeek = () => blockWeekAt(todayStr());
/** The block running now (including a pushed-back week inside it), or the next one coming up. */
export function currentBlock(list = blocks): TrainingBlock | null {
  const t = todayStr();
  return list.find((b) => !b.ended_on && b.started_on <= t && blockEnd(b) >= t) ?? null;
}
export const upcomingBlock = (list = blocks) => list.find((b) => b.started_on > todayStr()) ?? null;
export const mainLift = (b: TrainingBlock, exerciseId: string) => b.lifts.find((l) => l.exercise_id === exerciseId) ?? null;

// ---------- %1RM ----------
export const TM_FACTOR = 0.9;
export function pctWeek(l: MainLift, index: number): PctWeek | null { return l.mode === "pct" ? l.plan?.[index] ?? null : null; }
export const pctLoad = (tm: number, pct: number, inc: number) => roundTo(tm * pct / 100, inc, "nearest");
/** RPE you'd expect at `kg` for `reps`, from an e1RM (6–10, in halves). */
export function expectedRpe(oneRm: number | null, kg: number, reps: number, formula: E1rmFormula): number | null {
  if (!oneRm) return null;
  for (let rpe = 6; rpe <= 10; rpe += 0.5) {
    const p = pctOf1rm(reps, rirFromRpe(rpe), formula);
    if (p && oneRm * p >= kg) return rpe;
  }
  return 10;
}
/** Default %1RM plan for a block: a steady climb in % as reps come down, then a light deload. */
export function defaultPctPlan(weeks: number, deload: boolean): PctWeek[] {
  const out: PctWeek[] = [];
  for (let i = 0; i < weeks; i++) {
    const t = weeks === 1 ? 1 : i / (weeks - 1);
    const reps = t < 0.4 ? 5 : t < 0.7 ? 4 : t < 0.9 ? 3 : 2;
    out.push({ sets: 3, reps, pct: Math.round(78 + t * 14) });
  }
  if (deload) out.push({ sets: 2, reps: 5, pct: 65 });
  return out;
}

// ---------- e1RM history and projections ----------
export interface E1rmPoint { day: string; e1rm: number }
/** Best e1RM per session (deload sessions left out), oldest first. */
export function e1rmSeries(exerciseId: string, workouts: Workout[], formula: E1rmFormula): E1rmPoint[] {
  const out: E1rmPoint[] = [];
  for (const w of workouts) {
    if (isDeloadAt(w.started_at)) continue;
    const sets = w.sets.filter((s) => s.exercise_id === exerciseId && isWorking(s));
    const v = sets.length ? sessionE1rm(sets, formula) : null;
    if (v != null) out.push({ day: dayOf(w.started_at), e1rm: v });
  }
  return out.sort((a, b) => a.day.localeCompare(b.day));
}
/** Smoothed e1RM on a day: the best of the sessions in the 3 weeks up to it (one bad day doesn't drag it down). */
export function e1rmAt(series: E1rmPoint[], day: string): number | null {
  const from = plusDays(day, -21);
  const xs = series.filter((p) => p.day <= day && p.day >= from).map((p) => p.e1rm);
  return xs.length ? Math.max(...xs) : null;
}
/** Rate of change (kg a week) from a least-squares line through the last 8 weeks of sessions. */
export function e1rmRate(series: E1rmPoint[], day: string): number | null {
  const from = plusDays(day, -56);
  const pts = series.filter((p) => p.day <= day && p.day >= from);
  if (pts.length < 3) return null;
  const t0 = new Date(`${pts[0].day}T12:00:00`).getTime();
  const xs = pts.map((p) => (new Date(`${p.day}T12:00:00`).getTime() - t0) / (7 * 86400000));
  if (xs[xs.length - 1] < 2) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = pts.reduce((a, p) => a + p.e1rm, 0) / pts.length;
  let num = 0, den = 0;
  pts.forEach((p, i) => { num += (xs[i] - mx) * (p.e1rm - my); den += (xs[i] - mx) ** 2; });
  return den ? num / den : null;
}

export interface Projection {
  exerciseId: string; mode: "rpe" | "pct";
  start: number | null; now: number | null; mid: number | null; lo: number | null; hi: number | null;
  status: "ahead" | "on_track" | "behind" | null; basis: string;
  /** Projected line from today to the end of training, one point a week */
  path: { day: string; mid: number; lo: number; hi: number }[];
}
const weeksBetween = (a: string, b: string) => Math.max(0, (new Date(`${b}T12:00:00`).getTime() - new Date(`${a}T12:00:00`).getTime()) / (7 * 86400000));

/** Where a main lift's e1RM should land by the end of the block's training weeks if it goes to plan. */
export function projectLift(b: TrainingBlock, l: MainLift, workouts: Workout[], formula: E1rmFormula, inc: number, deficit: boolean, today = todayStr()): Projection {
  const series = e1rmSeries(l.exercise_id, workouts, formula);
  const end = trainingEnd(b);
  const at = today < b.started_on ? b.started_on : today > end ? end : today;
  const start = e1rmAt(series, plusDays(b.started_on, -1)) ?? trainingE1rm(l.exercise_id, workouts, `${b.started_on}T00:00:00`, formula);
  const now = e1rmAt(series, at) ?? start;
  const left = weeksBetween(at, end);
  let mid: number | null = null, lo: number | null = null, hi: number | null = null, basis = "";
  if (now != null) {
    const last = l.mode === "pct" ? l.plan?.[b.weeks - 1] : null;
    if (last && l.tm_kg) {
      // %1RM: the planned final sets, done at about RPE 8, imply this e1RM
      const kg = pctLoad(l.tm_kg, last.pct, inc);
      const implied = e1rm({ weight_kg: kg, reps: last.reps, rpe: 8, set_type: "working" }, formula) ?? now;
      mid = Math.max(now, implied);
      lo = now + (mid - now) * 0.5;
      hi = mid * 1.015;
      basis = `If the week ${b.weeks} sets (${last.sets}×${last.reps} at ${last.pct}% = ${kg} kg) go at about RPE 8.`;
    } else {
      // RPE: your own recent rate on this lift, toned down in a deficit, kept within ±8% over a block
      let r = e1rmRate(series, at) ?? 0;
      if (deficit && r > 0) r *= 0.7;
      const cap = now * 0.08;
      const ch = (x: number) => Math.max(-cap, Math.min(cap, x));
      mid = now + ch(r * left);
      lo = now + ch(Math.min(r * 0.4, r * 1.6) * left);
      hi = now + ch(Math.max(r * 1.6, r * 0.4, deficit ? 0 : r) * left);
      if (deficit && hi < now) hi = now;
      basis = r === 0 && e1rmRate(series, at) == null
        ? "Not enough recent sessions for a trend yet, so this assumes holding steady."
        : `From your last 8 weeks on this lift (${r >= 0 ? "+" : "−"}${Math.abs(r).toFixed(2)} kg a week${deficit ? ", toned down for the deficit" : ""}).`;
    }
  }
  // Ahead / on track / behind: today's e1RM against a straight line from the block's start to the estimate
  let status: Projection["status"] = null;
  if (start != null && now != null && mid != null && today >= b.started_on && weeksBetween(b.started_on, at) >= 1) {
    const span = weeksBetween(b.started_on, end) || 1;
    const expect = start + (mid - start) * Math.min(1, weeksBetween(b.started_on, at) / span);
    status = now > expect * 1.015 ? "ahead" : now < expect * 0.985 ? "behind" : "on_track";
  }
  const path: Projection["path"] = [];
  if (now != null && mid != null && lo != null && hi != null && left > 0) {
    const n = Math.max(1, Math.ceil(left));
    for (let i = 1; i <= n; i++) {
      const f = Math.min(1, i / left);
      path.push({ day: i === n ? end : plusDays(at, i * 7), mid: now + (mid - now) * f, lo: now + (lo - now) * f, hi: now + (hi - now) * f });
    }
  }
  return { exerciseId: l.exercise_id, mode: l.mode, start, now, mid, lo, hi, status, basis, path };
}

// ---------- plan analysis ----------
/** Strength sessions a week: your average over the last 4 full weeks before `day` (at least 1). */
export function sessionsPerWeek(workouts: Workout[], day = todayStr()): number {
  const mon = mondayOf(day);
  const from = plusDays(mon, -28);
  const n = workouts.filter((w) => { const d = dayOf(w.started_at); return d >= from && d < mon && w.sets.some(isWorking); }).length;
  return Math.max(1, Math.round(n / 4));
}
/** Templates in the block's rotation, in order (the program's, or every strength template). */
export function rotation(b: TrainingBlock, programs: Program[], templates: Template[]): Template[] {
  const p = programs.find((x) => x.id === b.program_id);
  const ids = p ? p.steps : templates.filter((t) => t.kind !== "conditioning").map((t) => t.id);
  return ids.map((id) => templates.find((t) => t.id === id)).filter((t): t is Template => !!t && t.kind !== "conditioning");
}
/** Planned working sets in a training week, per muscle (secondary movers count half). */
export function plannedMuscleSets(b: TrainingBlock, index: number, rot: Template[], exercises: Exercise[], perWeek: number): Map<Muscle, number> {
  const out = new Map<Muscle, number>();
  if (!rot.length) return out;
  const extra = b.extra_set_from != null && index + 1 >= b.extra_set_from;
  const share = perWeek / rot.length; // each template's sessions this week, on average
  for (const t of rot) for (const te of t.exercises) {
    const ex = exercises.find((e) => e.id === te.exercise_id);
    if (!ex) continue;
    const l = mainLift(b, te.exercise_id);
    const pw = l ? pctWeek(l, index) : null;
    const sets = (pw ? pw.sets : te.sets + (extra && l ? 1 : 0)) * share;
    for (const [m, n] of muscleCredit(ex, sets)) out.set(m, (out.get(m) ?? 0) + n);
  }
  return out;
}
/** Planned working sets in a week (deload: about half). */
export function plannedSets(b: TrainingBlock, index: number, rot: Template[], perWeek: number): number {
  if (!rot.length) return 0;
  const deload = b.deload && index === b.weeks;
  const extra = !deload && b.extra_set_from != null && index + 1 >= b.extra_set_from;
  const per = rot.map((t) => t.exercises.reduce((a, te) => {
    const l = mainLift(b, te.exercise_id);
    const pw = l ? pctWeek(l, index) : null;
    return a + (pw ? pw.sets : te.sets + (extra && l ? 1 : 0));
  }, 0));
  const avg = per.reduce((a, x) => a + x, 0) / per.length;
  return Math.round(avg * perWeek * (deload ? 0.5 : 1));
}
export interface WeekDone { sessions: number; sets: number; avgRpe: number | null; tonnes: number; rpes: number[] }
/** What you did in a block week. */
export function weekDone(start: string, workouts: Workout[]): WeekDone {
  const end = plusDays(start, 6);
  const ws = workouts.filter((w) => { const d = dayOf(w.started_at); return d >= start && d <= end && w.sets.some(isWorking); });
  const sets = ws.flatMap((w) => w.sets.filter(isWorking));
  const rpes = sets.map((s) => s.rpe).filter((r): r is number => r != null);
  return {
    sessions: ws.length, sets: sets.length, rpes,
    avgRpe: rpes.length ? Math.round((rpes.reduce((a, b) => a + b, 0) / rpes.length) * 10) / 10 : null,
    tonnes: Math.round(sets.reduce((a, s) => a + s.weight_kg * s.reps, 0) / 100) / 10,
  };
}

// ---------- saving ----------
async function syncDeload(before: TrainingBlock | null, after: TrainingBlock | null) {
  const wk = (b: TrainingBlock | null) => (b && b.deload ? weekStarts(b)[b.weeks] : null);
  const a = wk(before), c = wk(after);
  if (a && a !== c) await setDeloadWeek(a, false).catch(() => undefined);
  if (c && c !== a) await setDeloadWeek(c, true);
}
export async function saveBlock(x: BlockInput, id?: string): Promise<string> {
  const row = { name: x.name.trim(), started_on: mondayOf(x.started_on), weeks: x.weeks, deload: x.deload, program_id: x.program_id, rpe: x.rpe, extra_set_from: x.extra_set_from, lifts: x.lifts, ...(x.skipped ? { skipped: x.skipped } : {}) };
  const before = id ? blocks.find((b) => b.id === id) ?? null : null;
  let newId = id;
  if (id) {
    const { error } = await supabase.from("training_blocks").update(row).eq("id", id);
    if (error) throw error;
  } else {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) throw new Error("You're signed out. Sign in again.");
    const { data, error } = await supabase.from("training_blocks").insert({ user_id: u.user.id, ...row }).select("id").single();
    if (error) throw error;
    newId = (data as { id: string }).id;
  }
  await loadBlocks();
  await syncDeload(before, blocks.find((b) => b.id === newId) ?? null);
  return newId!;
}
export async function deleteBlock(id: string): Promise<void> {
  const before = blocks.find((b) => b.id === id) ?? null;
  const { error } = await supabase.from("training_blocks").delete().eq("id", id);
  if (error) throw error;
  await syncDeload(before, null);
  await loadBlocks();
}
export async function endBlock(id: string): Promise<void> {
  const b = blocks.find((x) => x.id === id);
  const { error } = await supabase.from("training_blocks").update({ ended_on: todayStr() }).eq("id", id);
  if (error) throw error;
  // A deload week that hasn't started yet goes with it
  if (b?.deload) { const dw = weekStarts(b)[b.weeks]; if (dw > todayStr()) await setDeloadWeek(dw, false).catch(() => undefined); }
  await loadBlocks();
}
/** Push the rest of the block back a week (ill, away): this week becomes a gap and everything after moves on. */
export async function pushBack(id: string, weekStart = mondayOf(todayStr())): Promise<void> {
  const b = blocks.find((x) => x.id === id);
  if (!b) return;
  const before = { ...b };
  const skipped = [...new Set([...b.skipped, weekStart])].sort();
  const { error } = await supabase.from("training_blocks").update({ skipped }).eq("id", id);
  if (error) throw error;
  await loadBlocks();
  await syncDeload(before, blocks.find((x) => x.id === id) ?? null);
}
