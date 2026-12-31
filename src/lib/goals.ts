import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import type { AppData } from "../App";
import type { GoalStatus, GoalsView, PhaseKind } from "../components/goals/GoalsPage";
import { addDays, dayTotals, targetFor, todayYmd, trendWeights } from "./nutrition";
import { e1rmSeries } from "./blocks";
import { sessionMinutes } from "./calc";
import { draftDates, type PhaseDraft } from "./roadmap";
import type { NutritionPhase } from "./phases";
import type { WaterEntry } from "./hydration";

/* Goals: a year of milestones, each worked out from what's already logged. Goals only track; they never touch
   calorie or macro targets. A milestone can follow a roadmap phase: its due date moves with that phase. */

export type GoalKind = "weight" | "bodyfat" | "lift" | "habit" | "check";
export type Habit = "strength" | "cardio" | "steps" | "protein" | "water";
export interface Goal {
  id: string; year: number; kind: GoalKind; title: string; target: number | null; mode: "hold" | "build" | null;
  exercise_id: string | null; habit: Habit | null; start_on: string; start_value: number | null; due: string;
  anchor_draft: string | null; anchor_edge: "start" | "end" | null; headline: boolean; done_at: string | null;
}
export type GoalInput = Omit<Goal, "id">;

const COLS = "id, year, kind, title, target, mode, exercise_id, habit, start_on, start_value, due, anchor_draft, anchor_edge, headline, done_at";
const numOr = (v: unknown) => (v == null ? null : Number(v));
const toGoal = (r: Record<string, unknown>): Goal => ({
  id: r.id as string, year: Number(r.year), kind: r.kind as GoalKind, title: r.title as string, target: numOr(r.target), mode: (r.mode as Goal["mode"]) ?? null,
  exercise_id: (r.exercise_id as string) ?? null, habit: (r.habit as Habit) ?? null, start_on: r.start_on as string, start_value: numOr(r.start_value),
  due: r.due as string, anchor_draft: (r.anchor_draft as string) ?? null, anchor_edge: (r.anchor_edge as Goal["anchor_edge"]) ?? null,
  headline: Boolean(r.headline), done_at: (r.done_at as string) ?? null,
});

// ---------- store ----------
let goals: Goal[] | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export async function loadGoals(): Promise<void> {
  const { data, error } = await supabase.from("goals").select(COLS).order("due");
  if (error) throw error;
  goals = (data ?? []).map(toGoal);
  emit();
}
export function useGoals(): Goal[] | null {
  const [, set] = useState(0);
  useEffect(() => {
    const f = () => set((n) => n + 1);
    subs.add(f);
    loadGoals().catch(() => { /* offline: keep what we have */ });
    return () => { subs.delete(f); };
  }, []);
  return goals;
}
export async function saveGoal(g: GoalInput, id?: string): Promise<void> {
  const q = id ? supabase.from("goals").update(g).eq("id", id) : supabase.from("goals").insert(g);
  const { error } = await q;
  if (error) throw error;
  await loadGoals();
}
export async function saveGoals(list: GoalInput[]): Promise<void> {
  const { error } = await supabase.from("goals").insert(list);
  if (error) throw error;
  await loadGoals();
}
export async function deleteGoal(id: string): Promise<void> {
  const { error } = await supabase.from("goals").delete().eq("id", id);
  if (error) throw error;
  await loadGoals();
}
export async function setGoalDone(id: string, done: boolean): Promise<void> {
  const { error } = await supabase.from("goals").update({ done_at: done ? todayYmd() : null }).eq("id", id);
  if (error) throw error;
  await loadGoals();
}
/** Milestones that follow a roadmap phase: if the phase moved, move the due date too (saved quietly). */
export async function syncAnchors(list: Goal[], cur: NutritionPhase | null, drafts: PhaseDraft[]): Promise<void> {
  const dates = draftDates(cur, drafts);
  const moves = list.flatMap((g) => {
    if (!g.anchor_draft || !g.anchor_edge) return [];
    const d = dates.find((x) => x.draft.id === g.anchor_draft);
    const due = d ? (g.anchor_edge === "start" ? d.start : d.end) : null;
    return due && due !== g.due ? [{ id: g.id, due }] : [];
  });
  if (!moves.length) return;
  await Promise.all(moves.map((m) => supabase.from("goals").update({ due: m.due }).eq("id", m.id)));
  await loadGoals();
}

// ---------- which year ----------
/** From mid-December the page looks ahead to the new year. */
export const goalsYear = (today = todayYmd()) => { const [y, m, d] = today.split("-").map(Number); return m === 12 && d >= 15 ? y + 1 : y; };

// ---------- weeks ----------
const mondayOf = (day: string) => { const dt = new Date(`${day}T12:00:00`); return addDays(day, -((dt.getDay() + 6) % 7)); };
export function yearWeeks(year: number): string[] {
  const out: string[] = [];
  for (let w = mondayOf(`${year}-01-01`); w <= `${year}-12-31`; w = addDays(w, 7)) out.push(w);
  return out;
}

// ---------- the numbers behind everything ----------
export interface Inputs {
  data: AppData; water: WaterEntry[] | null; drafts: PhaseDraft[]; phase: NutritionPhase | null; today?: string;
}
interface Ctx {
  today: string; trend: (day: string) => number | null; trendNow: number | null; scans: { day: string; pct: number }[];
  liftNow: (id: string, day?: string) => number | null; liftRate: (id: string) => number | null; habitWeek: (h: Habit, monday: string, threshold?: number | null) => boolean | null;
  habitTarget: (h: Habit, threshold?: number | null) => string;
}
function context({ data, water, today = todayYmd() }: Inputs): Ctx {
  const tw = trendWeights(data.nutrition.weights, today);
  const tmap = new Map(tw.map((p) => [p.day, p.trend]));
  const trend = (day: string) => tmap.get(day) ?? (tw.length && day > tw[tw.length - 1].day ? tw[tw.length - 1].trend : null);
  const scans = [...data.nutrition.bodyFats].sort((a, b) => a.measured_on.localeCompare(b.measured_on)).map((b) => ({ day: b.measured_on, pct: b.body_fat_pct }));
  const series = new Map<string, ReturnType<typeof e1rmSeries>>();
  const ser = (id: string) => { if (!series.has(id)) series.set(id, e1rmSeries(id, data.workouts, data.settings.e1rm_formula)); return series.get(id)!; };
  const liftNow = (id: string, day = today) => { const from = addDays(day, -28); const xs = ser(id).filter((p) => p.day <= day && p.day >= from).map((p) => p.e1rm); return xs.length ? Math.max(...xs) : null; };
  const liftRate = (id: string) => {
    const pts = ser(id).filter((p) => p.day >= addDays(today, -56));
    if (pts.length < 3) return null;
    const t = pts.map((p) => (new Date(`${p.day}T12:00:00`).getTime() - new Date(`${pts[0].day}T12:00:00`).getTime()) / 6048e5), y = pts.map((p) => p.e1rm);
    const mt = t.reduce((a, b) => a + b, 0) / t.length, my = y.reduce((a, b) => a + b, 0) / y.length;
    const den = t.reduce((a, x) => a + (x - mt) ** 2, 0);
    return den ? t.reduce((a, x, i) => a + (x - mt) * (y[i] - my), 0) / den : null;
  };
  const totals = dayTotals(data.nutrition);
  const steps = new Map(data.activity.filter((a) => a.steps != null).map((a) => [a.day, a.steps!]));
  const waterBy = new Map<string, number>();
  for (const w of water ?? []) waterBy.set(w.local_date, (waterBy.get(w.local_date) ?? 0) + w.ml);
  const ymdOf = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const stepGoal = (t?: number | null) => t ?? data.settings.step_target ?? 12000;
  const waterGoal = (t?: number | null) => t ?? data.settings.water_target_ml ?? 3000;
  const habitWeek = (h: Habit, monday: string, threshold?: number | null): boolean | null => {
    if (monday > today) return null;
    const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
    const done = days[6] < today; // a finished week; the current one only counts once it's already hit
    let hit = false;
    if (h === "strength") hit = data.workouts.filter((w) => days.includes(ymdOf(w.started_at))).length >= (threshold ?? 2);
    else if (h === "cardio") hit = data.sessions.filter((s) => days.includes(ymdOf(s.performed_at))).reduce((a, s) => a + sessionMinutes(s), 0) >= (threshold ?? data.settings.weekly_target_min);
    else if (h === "steps") { const xs = days.map((d) => steps.get(d)).filter((x): x is number => x != null); if (!xs.length) return done ? false : null; hit = xs.reduce((a, b) => a + b, 0) / xs.length >= stepGoal(threshold); if (!done) return hit ? true : null; }
    else if (h === "protein") hit = days.filter((d) => { const t = targetFor(data.nutrition.targets, d)?.protein; const p = totals.get(d)?.protein; return t != null && p != null && p >= t - 5; }).length >= (threshold ?? 6);
    else if (h === "water") { const xs = days.map((d) => waterBy.get(d)).filter((x): x is number => x != null && x > 0); if (!xs.length) return done ? false : null; hit = xs.reduce((a, b) => a + b, 0) / xs.length >= waterGoal(threshold); if (!done) return hit ? true : null; }
    return hit ? true : done ? false : null;
  };
  const habitTarget = (h: Habit, t?: number | null) => ({
    strength: `${t ?? 2}+ sessions`, cardio: `${t ?? data.settings.weekly_target_min} min`, steps: `${Math.round(stepGoal(t) / 1000)}k a day`,
    protein: `protein target, ${t ?? 6}+ days`, water: `${(waterGoal(t) / 1000).toFixed(1)} L average`,
  })[h];
  return { today, trend, trendNow: trend(today), scans, liftNow, liftRate, habitWeek, habitTarget };
}

const HABIT_NAME: Record<Habit, string> = { strength: "Strength", cardio: "Cardio", steps: "Steps", protein: "Protein", water: "Water" };
const HABIT_TONE: Record<Habit, string> = { strength: "var(--lift, #0e7f86)", cardio: "var(--bike)", steps: "var(--tread)", protein: "var(--m-p)", water: "#2d9cdb" };
const kg = (x: number) => `${x.toFixed(1)} kg`;

/** Where one goal stands today. */
export function evaluate(g: Goal, c: Ctx, exName: (id: string) => string): GoalsView["milestones"][number] {
  const base = { id: g.id, title: g.title, due: g.due };
  const past = c.today > g.due;
  const notYet = c.today < g.start_on;
  if (g.kind === "check") {
    return { ...base, status: g.done_at ? "done" : past ? "behind" : "upcoming", now: g.done_at ? "✓" : undefined, target: "tick when done", how: "Tick-box" };
  }
  if (g.kind === "weight") {
    const now = c.trendNow, target = g.target ?? 0;
    const start = g.start_value ?? c.trend(g.start_on) ?? now;
    const losing = start == null || target <= start;
    const reached = now != null && (losing ? now <= target : now >= target);
    let status: GoalStatus = "upcoming"; let detail: string | undefined; let pct: number | undefined;
    if (reached) status = "done";
    else if (past) status = "missed";
    else if (!notYet && now != null && start != null) {
      const total = (new Date(`${g.due}T12:00:00`).getTime() - new Date(`${g.start_on}T12:00:00`).getTime()) || 1;
      const frac = Math.min(1, Math.max(0, (new Date(`${c.today}T12:00:00`).getTime() - new Date(`${g.start_on}T12:00:00`).getTime()) / total));
      const path = start + (target - start) * frac;
      const ahead = losing ? now <= path + 0.3 : now >= path - 0.3;
      status = ahead ? "on" : "behind";
      const so = Math.abs(start - now), all = Math.abs(start - target);
      pct = all ? (so / all) * 100 : 0;
      detail = `${ahead ? "On path" : "Off path"} (${kg(path)} today) · ${so.toFixed(1)} of ${all.toFixed(1)} kg so far`;
    }
    return { ...base, status, now: now != null ? kg(now) : undefined, target: kg(target), how: "Trend weight", detail, pct };
  }
  if (g.kind === "bodyfat") {
    const last = c.scans[c.scans.length - 1];
    const hit = c.scans.some((s) => s.day >= g.start_on && s.day <= g.due && s.pct <= (g.target ?? 0));
    const status: GoalStatus = hit ? "done" : past ? "missed" : "upcoming";
    return { ...base, status, now: last ? `${last.pct}%` : undefined, target: `≤ ${g.target}%`, how: last ? `Scan (last ${new Date(`${last.day}T12:00:00`).toLocaleDateString("en-IE", { day: "numeric", month: "short" })})` : "Scan" };
  }
  if (g.kind === "lift") {
    const id = g.exercise_id ?? "";
    const now = id ? c.liftNow(id) : null, target = g.target ?? 0;
    let status: GoalStatus = "upcoming"; let detail: string | undefined; let pct: number | undefined;
    if (g.mode === "hold") {
      if (past) { const atDue = c.liftNow(id, g.due); status = atDue != null && atDue >= target ? "done" : "missed"; }
      else if (!notYet && now != null) status = now >= target ? "on" : "behind";
      if (now != null && now < target && !past) detail = `${(target - now).toFixed(1)} kg below. Keep the heavy sets heavy.`;
    } else {
      if (now != null && now >= target) status = "done";
      else if (past) status = "missed";
      else if (!notYet && now != null) {
        const rate = c.liftRate(id), wks = (new Date(`${g.due}T12:00:00`).getTime() - new Date(`${c.today}T12:00:00`).getTime()) / 6048e5;
        status = rate != null && now + rate * wks >= target ? "on" : "behind";
      }
      if (now != null) pct = (now / target) * 100;
    }
    return { ...base, status, now: now != null ? now.toFixed(1) : undefined, target: `${g.mode === "hold" ? "≥ " : ""}${target} kg`, how: `${exName(id)} · best e1RM, last 4 weeks`, detail, pct };
  }
  // habit
  const h = g.habit ?? "water";
  const weeks = yearWeeks(g.year).filter((w) => w >= mondayOf(g.start_on) && addDays(w, 6) <= g.due);
  const vals = weeks.map((w) => c.habitWeek(h, w, g.target)).filter((x): x is boolean => x != null);
  const hit = vals.filter(Boolean).length;
  const rate = vals.length ? hit / vals.length : 0;
  const status: GoalStatus = past ? (rate >= 0.8 ? "done" : "missed") : vals.length < 2 ? "upcoming" : rate >= 0.8 ? "on" : "behind";
  const tip: Record<Habit, string> = { water: "One extra 500 ml bottle at lunch closes most of the gap.", steps: "A 15-minute walk after dinner adds about 1,800 steps.", cardio: "Two extra 15-minute sessions get you there.", protein: "A Kvarg or Fage pot adds an easy 15–20 g.", strength: "Even a 30-minute top-up counts." };
  return { ...base, status, now: vals.length ? `${hit}/${vals.length} wks` : undefined, target: c.habitTarget(h, g.target), how: `${HABIT_NAME[h]} habit · weekly`, detail: vals.length ? `${hit} of ${vals.length} weeks hit.${status === "behind" ? ` ${tip[h]}` : ""}` : undefined };
}

/** Everything the page shows. */
export function buildView(list: Goal[], inp: Inputs, year: number): GoalsView {
  const c = context(inp);
  const exName = (id: string) => inp.data.exercises.find((e) => e.id === id)?.name ?? "Lift";
  const mine = list; // every goal, whatever year it's due
  // The big one: your nearest body-fat goal still to reach (or the last one, once they're all past)
  const fats = mine.filter((g) => g.kind === "bodyfat").sort((a, b) => a.due.localeCompare(b.due));
  const hg = fats.find((g) => g.due >= c.today && evaluate(g, c, () => "").status !== "done") ?? fats[fats.length - 1];
  const milestones = mine.filter((g) => g.id !== hg?.id).map((g) => evaluate(g, c, exName)).sort((a, b) => a.due.localeCompare(b.due));
  const last = c.scans[c.scans.length - 1], first = c.scans[0];
  const lean = last && c.trend(last.day) ? c.trend(last.day)! * (1 - last.pct / 100) : null;
  const dates = draftDates(inp.phase, inp.drafts);
  const lastDeficit = [...dates].reverse().find((d) => d.draft.kind === "deficit");
  const hm = hg ? evaluate(hg, c, exName) : null;
  const weightStatuses = milestones.filter((m) => mine.find((g) => g.id === m.id)?.kind === "weight" && (m.status === "on" || m.status === "behind")).map((m) => m.status);
  const headline = hg && last ? {
    label: hg.title, start: hg.start_value ?? first.pct, startOn: hg.start_value != null ? hg.start_on : first.day, now: last.pct, target: hg.target ?? 15, unit: "%", scanOn: last.day,
    trendKg: Math.round((c.trendNow ?? 0) * 10) / 10, targetKg: lean ? Math.round((lean / (1 - (hg.target ?? 15) / 100)) * 10) / 10 : 0,
    projection: projectText(c.trendNow, lean ? lean / (1 - (hg.target ?? 15) / 100) : null, dates),
    status: (hm?.status === "done" ? "done" : hm?.status === "missed" ? "missed" : weightStatuses.includes("behind") ? "behind" : weightStatuses.length ? "on" : "upcoming") as GoalStatus,
  } : null;
  // Phases across the year: past and current from the phase log, then the roadmap's planned ones
  const phases: GoalsView["phases"] = [];
  // The timeline: from the start of this month for a year, or further if a goal is due later
  const ys = `${c.today.slice(0, 7)}-01`;
  const yearOn = addDays(`${String(Number(ys.slice(0, 4)) + 1)}${ys.slice(4)}`, -1);
  const lastDue = mine.reduce((m, g) => (g.due > m ? g.due : m), yearOn);
  const ye = (() => { const [yy, mm] = lastDue.split("-").map(Number); const d = new Date(yy, mm, 0); return `${yy}-${String(mm).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();
  const clip = (kind: PhaseKind, s: string, e: string) => { const a = s < ys ? ys : s, b = e > ye ? ye : e; if (a <= b) phases.push({ kind, start: a, end: b, label: "" }); };
  if (inp.phase) clip(inp.phase.kind as PhaseKind, inp.phase.started_on, inp.phase.ended_on ?? inp.phase.planned_end ?? c.today);
  for (const d of dates) clip(d.draft.kind as PhaseKind, d.start, d.end);
  // Strength: your five most-trained lifts lately, with any lift goal's target
  const counts = new Map<string, number>();
  for (const w of inp.data.workouts) if (w.started_at.slice(0, 10) >= addDays(c.today, -56)) for (const s of w.sets) if (s.set_type !== "warmup") counts.set(s.exercise_id, (counts.get(s.exercise_id) ?? 0) + 1);
  const withGoal = new Set(mine.filter((g) => g.kind === "lift" && g.exercise_id && c.today <= g.due).map((g) => g.exercise_id!));
  const top = [...counts.entries()].sort((a, b) => Number(withGoal.has(b[0])) - Number(withGoal.has(a[0])) || b[1] - a[1]).slice(0, 5).map(([id]) => id);
  const lifts = top.flatMap((id) => {
    const now = c.liftNow(id);
    if (now == null) return [];
    const lg = mine.filter((g) => g.kind === "lift" && g.exercise_id === id && c.today <= g.due).sort((a, b) => a.due.localeCompare(b.due))[0];
    const spark = Array.from({ length: 8 }, (_, i) => c.liftNow(id, addDays(c.today, -7 * (7 - i))) ?? now);
    return [{ name: exName(id), now, target: lg?.target ?? null, mode: lg?.mode ?? null, spark }];
  });
  // Habits: every week of the year
  const weeks = yearWeeks(year);
  const habits = (["strength", "cardio", "steps", "protein", "water"] as Habit[]).map((h) => {
    const g = mine.find((x) => x.kind === "habit" && x.habit === h);
    return { name: HABIT_NAME[h], target: c.habitTarget(h, g?.target), weeks: weeks.map((w) => c.habitWeek(h, w, g?.target)), tone: HABIT_TONE[h] };
  });
  return { year, today: c.today, rangeStart: ys, rangeEnd: ye, headline, phases, milestones, lifts, habits };
}

/** Where the planned roadmap takes your trend weight (each phase at the middle of its rate), against the goal weight. */
function projectText(now: number | null, goalKg: number | null, dates: ReturnType<typeof draftDates>): string {
  const fmt = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString("en-IE", { day: "numeric", month: "short" });
  if (now == null || goalKg == null) return "";
  const def = dates.filter((d) => d.draft.kind === "deficit");
  if (!def.length) return "Add your next phases on the Phase page to see where they take you.";
  let w = now;
  for (const d of dates) {
    const lo = d.draft.rate_lo ?? (d.draft.kind === "deficit" ? -0.5 : 0), hi = d.draft.rate_hi ?? (d.draft.kind === "deficit" ? -0.3 : 0);
    const rate = d.draft.kind === "maintenance" ? 0 : (lo + hi) / 2;
    const after = w + (rate * d.draft.days) / 7;
    if (after <= goalKg && rate < 0) {
      const daysIn = Math.ceil(((w - goalKg) / -rate) * 7);
      return `On your planned phases you'd reach it around ${fmt(addDays(d.start, daysIn))}.`;
    }
    w = after;
  }
  return `Your planned phases take you to about ${w.toFixed(1)} kg by ${fmt(def[def.length - 1].end)}. Add the later blocks on the Phase page to project the rest.`;
}

/** The dashboard card: the next milestone, plus anything behind. */
export function dashboardGoals(v: GoalsView) {
  const open = v.milestones.filter((m) => m.status !== "done" && m.status !== "missed");
  const next = [...open].sort((a, b) => a.due.localeCompare(b.due))[0] ?? null;
  const behind = open.filter((m) => m.status === "behind" && m.id !== next?.id);
  return { next, behind };
}

// ---------- the suggested starting set ----------
/** Suggestions from your numbers today; nothing is saved until you choose to. */
export function starterGoals(inp: Inputs, year: number): GoalInput[] {
  const c = context(inp);
  const t = c.trendNow ?? 0;
  const dates = draftDates(inp.phase, inp.drafts);
  const block = dates.find((d) => d.draft.kind === "deficit");
  const r1 = (x: number) => Math.round(x * 2) / 2;
  const bench = inp.data.exercises.find((e) => /^bench press$/i.test(e.name)) ?? inp.data.exercises.find((e) => /bench/i.test(e.name));
  const benchNow = bench ? c.liftNow(bench.id) : null;
  const g = (x: Partial<GoalInput> & Pick<GoalInput, "kind" | "title" | "due">): GoalInput => ({
    year, target: null, mode: null, exercise_id: null, habit: null, start_on: c.today, start_value: null, anchor_draft: null, anchor_edge: null, headline: false, done_at: null, ...x,
  });
  const q1End = block?.end ?? `${year}-03-16`;
  const out: GoalInput[] = [
    g({ kind: "bodyfat", title: "Reach 15% body fat", target: 15, due: `${year}-09-30`, headline: true }),
    g({ kind: "weight", title: `Trend weight ${r1(t - 2.7)} kg`, target: r1(t - 2.7), start_on: block?.start ?? c.today, due: q1End, anchor_draft: block?.draft.id ?? null, anchor_edge: block ? "end" : null }),
    g({ kind: "habit", title: "Water averaging 2.5 L", habit: "water", target: 2500, start_on: `${year}-01-01`, due: `${year}-03-31` }),
    g({ kind: "bodyfat", title: "Body fat scan ≤ 19%", target: 19, start_on: `${year}-01-01`, due: `${year}-03-31` }),
    g({ kind: "check", title: "Diet break rescan", due: `${year}-04-30` }),
    g({ kind: "weight", title: `Trend weight ${r1(t - 4.7)} kg`, target: r1(t - 4.7), start_on: `${year}-04-28`, due: `${year}-06-30` }),
    g({ kind: "bodyfat", title: "Body fat scan ≤ 17%", target: 17, start_on: `${year}-04-01`, due: `${year}-06-30` }),
  ];
  if (bench && benchNow) {
    const hold = Math.floor((benchNow * 0.985) / 2.5) * 2.5, build = Math.round((benchNow * 1.08) / 2.5) * 2.5;
    out.push(g({ kind: "lift", title: `Hold ${bench.name.toLowerCase()} ≥ ${hold} kg`, exercise_id: bench.id, mode: "hold", target: hold, start_on: block?.start ?? c.today, due: q1End, anchor_draft: block?.draft.id ?? null, anchor_edge: block ? "end" : null }));
    out.push(g({ kind: "lift", title: `${bench.name} e1RM ${build} kg`, exercise_id: bench.id, mode: "build", target: build, start_on: `${year}-10-01`, due: `${year}-12-15` }));
  }
  return out;
}

/** What the add/edit form needs: your lifts (most-trained first, with today's e1RM), trend weight, last scan, lean mass. */
export function sheetContext(inp: Inputs) {
  const c = context(inp);
  const counts = new Map<string, number>();
  for (const w of inp.data.workouts) for (const st of w.sets) if (st.set_type !== "warmup") counts.set(st.exercise_id, (counts.get(st.exercise_id) ?? 0) + 1);
  const lifts = inp.data.exercises.filter((e) => counts.has(e.id))
    .map((e) => ({ id: e.id, name: e.name, now: c.liftNow(e.id), n: counts.get(e.id) ?? 0 }))
    .sort((a, b) => b.n - a.n)
    .map(({ id, name, now }) => ({ id, name, now }));
  const last = c.scans[c.scans.length - 1] ?? null;
  const lean = last && c.trend(last.day) ? c.trend(last.day)! * (1 - last.pct / 100) : null;
  return { lifts, trend: c.trendNow, lastScan: last ? { pct: last.pct, day: last.day } : null, leanKg: lean, today: c.today };
}
