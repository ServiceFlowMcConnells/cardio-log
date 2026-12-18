// Top-up workout: one session that fills what this week is missing so far.
//
// 1. Hard sets this week (Monday to now, completed workouts only): each working set counts 1 for the main muscle
//    and ½ for each assisting muscle (the same counting as the block analysis).
// 2. Targets: the bottom of your phase's weekly range (setTarget: 10–16 for big muscles in a deficit, etc.).
// 3. Fill the biggest gaps first, one exercise at a time, within the time you have (30/45/60 min ≈ 10/14/18
//    working sets), at most 8 sets for one muscle in the session. Credits from assisting muscles count as you go.
// 4. Exercises come from your library: ones you've done recently first (the coach knows your weights), big
//    lifts before isolation; your usual rep range for that lift when a template has one, otherwise 8–10 for big
//    barbell lifts, 8–12 for other compounds, 10–15 for isolation, all at RPE 8.
// 5. Muscles rated very sore today are left out; a muscle trained in the last 48 hours gets a note.
import type { Exercise, Muscle, Template, TemplateExercise, Workout } from "./strength";
import { muscleCredit } from "./strength";
import type { Phase } from "./readiness";
import { setTarget } from "./schedule";
import { planVariants } from "./coach";
import type { SoreLevel } from "./soreness";

export const TOPUP_MUSCLES: Muscle[] = ["back", "hamstrings", "chest", "quads", "shoulders", "glutes", "biceps", "triceps", "calves"];
export const BUDGET: Record<number, number> = { 30: 10, 45: 14, 60: 18 };
const PER_MUSCLE_CAP = 8;
const ISOLATION = /curl|raise|fly|flye|extension|kickback|pushdown|push-down|shrug|calf|pullover|crunch|abductor|adductor/i;
const BIG = /squat|deadlift|rdl|romanian|bench press|overhead press|shoulder press|row|hip thrust|pull-?up|chin/i;

export const isIsolation = (e: Pick<Exercise, "name">) => ISOLATION.test(e.name) && !/romanian|stiff|split squat/i.test(e.name);

/** Monday 00:00 of this week, local time. */
export function weekStart(now = new Date()): Date {
  const d = new Date(now); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

/** Hard sets per muscle from completed workouts since `from`. */
export function weekSets(workouts: Workout[], exercises: Exercise[], from: Date): Map<Muscle, number> {
  const exMap = new Map(exercises.map((e) => [e.id, e]));
  const out = new Map<Muscle, number>();
  for (const w of workouts) {
    if (new Date(w.started_at) < from) continue;
    const per = new Map<string, number>();
    for (const s of w.sets) if (s.set_type !== "warmup") per.set(s.exercise_id, (per.get(s.exercise_id) ?? 0) + 1);
    for (const [id, n] of per) {
      const ex = exMap.get(id);
      if (!ex) continue;
      for (const [m, c] of muscleCredit(ex, n)) out.set(m, (out.get(m) ?? 0) + c);
    }
  }
  return out;
}

export interface TopUpItem { exercise: Exercise; te: TemplateExercise; muscle: Muscle; why: string; firstTime: boolean }
export interface TopUp {
  items: TopUpItem[];
  done: Map<Muscle, number>;
  adds: Map<Muscle, number>;
  targets: Map<Muscle, number>;
  short: { muscle: Muscle; by: number; reason: "time" | "no_exercise" | "sore" }[];
  sets: number;
}

export function buildTopUp(o: {
  workouts: Workout[]; exercises: Exercise[]; templates: Template[]; phase: Phase | null; minutes: number;
  ratings: Map<Muscle, SoreLevel>; now?: Date; defaultRest: number;
}): TopUp {
  const now = o.now ?? new Date();
  const done = weekSets(o.workouts, o.exercises, weekStart(now));
  const targets = new Map(TOPUP_MUSCLES.map((m) => [m, setTarget(m, o.phase).min]));
  const adds = new Map<Muscle, number>();
  const have = (m: Muscle) => (done.get(m) ?? 0) + (adds.get(m) ?? 0);
  const gap = (m: Muscle) => (targets.get(m) ?? 0) - have(m);
  const sessionSets = new Map<Muscle, number>();
  // Recency of each exercise (last time done) and of each muscle (last time trained)
  const last = new Map<string, string>();
  const lastMuscle = new Map<Muscle, number>();
  const exMap = new Map(o.exercises.map((e) => [e.id, e]));
  for (const w of o.workouts) {
    for (const s of w.sets) {
      if (!last.has(s.exercise_id) || last.get(s.exercise_id)! < w.started_at) last.set(s.exercise_id, w.started_at);
      const e = exMap.get(s.exercise_id);
      if (e && s.set_type !== "warmup") lastMuscle.set(e.muscle, Math.max(lastMuscle.get(e.muscle) ?? 0, new Date(w.started_at).getTime()));
    }
  }
  const sore = new Set(TOPUP_MUSCLES.filter((m) => o.ratings.get(m) === "very_sore"));
  const used = new Set<string>();
  const items: TopUpItem[] = [];
  const noEx = new Set<Muscle>();
  let budget = BUDGET[o.minutes] ?? 14;

  while (budget >= 2) {
    const want = TOPUP_MUSCLES.filter((m) => !sore.has(m) && !noEx.has(m) && gap(m) > 0.5 && (sessionSets.get(m) ?? 0) < PER_MUSCLE_CAP)
      .sort((a, b) => gap(b) - gap(a));
    const m = want[0];
    if (!m) break;
    const cands = o.exercises.filter((e) => e.muscle === m && !e.archived && !used.has(e.id) && (e.equipment !== "bodyweight" || last.has(e.id)));
    if (!cands.length) { noEx.add(m); continue; }
    const firstForMuscle = !items.some((i) => i.muscle === m);
    const score = (e: Exercise) => {
      const recent = last.get(e.id);
      const age = recent ? (now.getTime() - new Date(recent).getTime()) / 86400000 : 999;
      let s = recent ? 100 - Math.min(90, age) : 0; // done recently scores highest
      if (firstForMuscle && !isIsolation(e)) s += 40; // big lift first
      if (!firstForMuscle && isIsolation(e)) s += 15; // then isolation
      if (BIG.test(e.name)) s += 5;
      return s;
    };
    const ex = cands.sort((a, b) => score(b) - score(a))[0];
    const iso = isIsolation(ex);
    const roomMuscle = PER_MUSCLE_CAP - (sessionSets.get(m) ?? 0);
    const sets = Math.max(2, Math.min(3, Math.ceil(gap(m)), roomMuscle, budget));
    const usual = planVariants(ex.id, o.templates)[0];
    const rep = usual ? { rep_min: usual.rep_min, rep_max: usual.rep_max } : iso ? { rep_min: 10, rep_max: 15 } : BIG.test(ex.name) && (ex.equipment === "barbell") ? { rep_min: 8, rep_max: 10 } : { rep_min: 8, rep_max: 12 };
    const before = have(m);
    for (const [mm, c] of muscleCredit(ex, sets)) adds.set(mm, (adds.get(mm) ?? 0) + c);
    sessionSets.set(m, (sessionSets.get(m) ?? 0) + sets);
    used.add(ex.id);
    budget -= sets;
    const tgt = targets.get(m) ?? 0;
    const recentHit = lastMuscle.get(m);
    const hours = recentHit ? (now.getTime() - recentHit) / 3600000 : null;
    const fmt = (x: number) => (Math.round(x * 2) / 2).toString();
    let why = firstForMuscle ? `${cap(m)} ${fmt(before)} of ${tgt} this week.` : `${cap(m)}: brings the week to ${fmt(have(m))}.`;
    const credits = muscleCredit(ex, sets).filter(([mm]) => mm !== m && TOPUP_MUSCLES.includes(mm)).map(([mm]) => mm);
    if (credits.length) why += ` Also counts ½ for ${credits.join(", ")}.`;
    if (hours != null && hours < 48) why += ` Trained ${Math.round(hours)} h ago, so keep it honest at RPE 8.`;
    const firstTime = !last.has(ex.id);
    if (firstTime) why += " First time: the coach estimates a start from a related lift if it can.";
    items.push({
      exercise: ex, muscle: m, why, firstTime,
      te: { exercise_id: ex.id, position: 0, sets, rep_min: rep.rep_min, rep_max: rep.rep_max, target_rpe: usual?.target_rpe ?? 8, rest_sec: iso ? 90 : Math.max(o.defaultRest, 120), notes: null, progression: usual?.progression ?? "rep_range", on_stall: usual?.on_stall ?? "preserve", increment_kg: usual?.increment_kg ?? null },
    });
  }
  // Big lifts first, keeping each muscle's exercises together
  const order = [...new Set(items.map((i) => i.muscle))];
  items.sort((a, b) => Number(isIsolation(a.exercise)) - Number(isIsolation(b.exercise)) || order.indexOf(a.muscle) - order.indexOf(b.muscle));
  items.forEach((it, i) => { it.te.position = i; });
  const short = TOPUP_MUSCLES.filter((m) => gap(m) > 0.5).map((m) => ({ muscle: m, by: Math.ceil(gap(m)), reason: (sore.has(m) ? "sore" : noEx.has(m) ? "no_exercise" : "time") as "time" | "no_exercise" | "sore" }));
  return { items, done, adds, targets, short, sets: items.reduce((a, i) => a + i.te.sets, 0) };
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
