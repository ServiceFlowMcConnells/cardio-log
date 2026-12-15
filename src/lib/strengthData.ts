import { supabase } from "./supabase";
import { saveWeight, ymd } from "./nutrition";
import type { CircuitFormat, CircuitResult, Exercise, Template, TemplateExercise, WSet, Workout } from "./strength";
import type { Checkin } from "./readiness";

const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v));
type Row = Record<string, unknown>;

const EX_COLS = "id, name, muscle, equipment, notes, archived, increment_kg, secondary, progress_stat";
const exRow = (r: Row): Exercise => ({ ...(r as unknown as Exercise), increment_kg: num(r.increment_kg), secondary: (r.secondary as Exercise["secondary"]) ?? null });

export async function loadExercises(): Promise<Exercise[]> {
  const { data, error } = await supabase.from("exercises").select(EX_COLS).order("name");
  if (error) throw error;
  return (data ?? []).map(exRow);
}

export async function saveExercise(e: Partial<Exercise> & { name: string }): Promise<Exercise> {
  const row = { name: e.name.trim(), muscle: e.muscle ?? "other", equipment: e.equipment ?? "barbell", notes: e.notes?.trim() || null, archived: e.archived ?? false, increment_kg: e.increment_kg ?? null, secondary: e.secondary ?? null, ...(e.progress_stat ? { progress_stat: e.progress_stat } : {}) };
  const q = e.id ? supabase.from("exercises").update(row).eq("id", e.id) : supabase.from("exercises").insert(row);
  const { data, error } = await q.select(EX_COLS).single();
  if (error) {
    if (error.code === "23505") throw new Error(`You already have an exercise called "${row.name}".`);
    throw error;
  }
  return exRow(data as Row);
}

export async function addExercises(list: { name: string; muscle: string; equipment: string }[]): Promise<void> {
  if (!list.length) return;
  const { error } = await supabase.from("exercises").insert(list);
  if (error) throw error;
}

function teRow(r: Row): TemplateExercise {
  return {
    id: r.id as string,
    exercise_id: r.exercise_id as string,
    position: Number(r.position ?? 0),
    sets: Number(r.sets),
    rep_min: Number(r.rep_min),
    rep_max: Number(r.rep_max),
    target_rpe: num(r.target_rpe),
    rest_sec: num(r.rest_sec),
    notes: (r.notes as string) ?? null,
    progression: (r.progression as TemplateExercise["progression"]) ?? "rep_range",
    on_stall: (r.on_stall as TemplateExercise["on_stall"]) ?? "preserve",
    increment_kg: num(r.increment_kg),
    per_side: Boolean(r.per_side),
  };
}

export async function loadTemplates(): Promise<Template[]> {
  const { data, error } = await supabase
    .from("workout_templates")
    .select("id, name, notes, position, created_at, kind, rounds, round_rest_sec, format, time_cap_min, interval_sec, alternate_sides, bell_kg, template_exercises(*)")
    .order("position")
    .order("created_at");
  if (error) throw error;
  return (data ?? []).map((t: Row) => ({
    id: t.id as string,
    name: t.name as string,
    notes: (t.notes as string) ?? null,
    position: Number(t.position ?? 0),
    kind: t.kind === "conditioning" ? "conditioning" : "strength",
    rounds: num(t.rounds),
    round_rest_sec: num(t.round_rest_sec),
    format: t.format === "emom" || t.format === "amrap" ? t.format : "rounds",
    time_cap_min: num(t.time_cap_min),
    interval_sec: num(t.interval_sec),
    alternate_sides: Boolean(t.alternate_sides),
    bell_kg: num(t.bell_kg),
    exercises: ((t.template_exercises as Row[]) ?? []).map(teRow).sort((a, b) => a.position - b.position),
  }));
}

export async function saveTemplate(t: { id?: string; name: string; notes: string; exercises: TemplateExercise[]; kind?: "strength" | "conditioning"; rounds?: number | null; round_rest_sec?: number | null; format?: CircuitFormat; time_cap_min?: number | null; interval_sec?: number | null; alternate_sides?: boolean; bell_kg?: number | null }): Promise<string> {
  const head = {
    name: t.name.trim(), notes: t.notes.trim() || null, updated_at: new Date().toISOString(),
    ...(t.kind ? { kind: t.kind, rounds: t.rounds ?? null, round_rest_sec: t.round_rest_sec ?? null } : {}),
    ...(t.kind === "conditioning" ? { format: t.format ?? "rounds", time_cap_min: t.time_cap_min ?? null, interval_sec: t.interval_sec ?? null, alternate_sides: t.alternate_sides ?? false, bell_kg: t.bell_kg ?? null } : {}),
  };
  let id = t.id;
  if (id) {
    const { error } = await supabase.from("workout_templates").update(head).eq("id", id);
    if (error) throw error;
  } else {
    const { data, error } = await supabase.from("workout_templates").insert(head).select("id").single();
    if (error) throw error;
    id = data.id as string;
  }
  const tid = id as string;
  const { data: old, error: oldErr } = await supabase.from("template_exercises").select("id").eq("template_id", tid);
  if (oldErr) throw oldErr;
  if (t.exercises.length) {
    const rows = t.exercises.map((e, i) => ({
      template_id: tid, exercise_id: e.exercise_id, position: i, sets: e.sets, rep_min: e.rep_min, rep_max: e.rep_max,
      target_rpe: e.target_rpe, rest_sec: e.rest_sec, notes: e.notes?.trim() || null,
      progression: e.progression ?? "rep_range", on_stall: e.on_stall ?? "preserve", increment_kg: e.increment_kg ?? null, per_side: e.per_side ?? false,
    }));
    const { error } = await supabase.from("template_exercises").insert(rows);
    if (error) throw error;
  }
  const oldIds = (old ?? []).map((r) => r.id as string);
  if (oldIds.length) {
    const { error } = await supabase.from("template_exercises").delete().in("id", oldIds);
    if (error) throw error;
  }
  return tid;
}

export async function deleteTemplate(id: string): Promise<void> {
  const { error } = await supabase.from("workout_templates").delete().eq("id", id);
  if (error) throw error;
}

function setRow(r: Row): WSet {
  return {
    id: r.id as string,
    exercise_id: r.exercise_id as string,
    exercise_position: Number(r.exercise_position ?? 0),
    set_number: Number(r.set_number ?? 1),
    set_type: (r.set_type as WSet["set_type"]) ?? "working",
    weight_kg: Number(r.weight_kg ?? 0),
    reps: Number(r.reps ?? 0),
    rpe: num(r.rpe),
  };
}

export async function loadWorkouts(): Promise<Workout[]> {
  const { data, error } = await supabase
    .from("workouts")
    .select("id, template_id, checkin_id, load_factor, program_id, program_step, name, started_at, duration_min, notes, circuit_result, workout_sets(*)")
    .order("started_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((w: Row) => ({
    id: w.id as string,
    template_id: (w.template_id as string) ?? null,
    checkin_id: (w.checkin_id as string) ?? null,
    load_factor: w.load_factor == null ? 1 : Number(w.load_factor),
    program_id: (w.program_id as string) ?? null,
    program_step: num(w.program_step),
    name: w.name as string,
    started_at: w.started_at as string,
    duration_min: num(w.duration_min),
    notes: (w.notes as string) ?? null,
    circuit_result: (w.circuit_result as CircuitResult | null) ?? null,
    sets: ((w.workout_sets as Row[]) ?? []).map(setRow).sort((a, b) => a.exercise_position - b.exercise_position || a.set_number - b.set_number),
  }));
}

export async function saveWorkout(w: { id?: string; template_id: string | null; checkin_id: string | null; load_factor?: number; program_id?: string | null; program_step?: number | null; name: string; started_at: string; duration_min: number | null; notes: string; sets: WSet[]; circuit_result?: CircuitResult | null }): Promise<string> {
  const head = { ...(w.circuit_result !== undefined ? { circuit_result: w.circuit_result } : {}), template_id: w.template_id, checkin_id: w.checkin_id, program_id: w.program_id ?? null, program_step: w.program_step ?? null, name: w.name.trim() || "Workout", started_at: w.started_at, duration_min: w.duration_min, notes: w.notes.trim() || null, ...(w.load_factor != null ? { load_factor: w.load_factor } : {}) };
  let id = w.id;
  if (id) {
    const { error } = await supabase.from("workouts").update(head).eq("id", id);
    if (error) throw error;
  } else {
    const { data, error } = await supabase.from("workouts").insert(head).select("id").single();
    if (error) throw error;
    id = data.id as string;
  }
  const wid = id as string;
  const { data: old, error: oldErr } = await supabase.from("workout_sets").select("id").eq("workout_id", wid);
  if (oldErr) throw oldErr;
  const rows = w.sets.map((s) => ({
    workout_id: wid, exercise_id: s.exercise_id, exercise_position: s.exercise_position, set_number: s.set_number,
    set_type: s.set_type, weight_kg: s.weight_kg, reps: s.reps, rpe: s.rpe,
  }));
  if (rows.length) {
    const { error } = await supabase.from("workout_sets").insert(rows);
    if (error) throw error;
  }
  const oldIds = (old ?? []).map((r) => r.id as string);
  if (oldIds.length) {
    const { error } = await supabase.from("workout_sets").delete().in("id", oldIds);
    if (error) throw error;
  }
  return wid;
}

export async function deleteWorkout(id: string): Promise<void> {
  const { error } = await supabase.from("workouts").delete().eq("id", id);
  if (error) throw error;
}

// ---------- Readiness check-ins ----------

export async function loadCheckins(): Promise<Checkin[]> {
  const { data, error } = await supabase
    .from("readiness_checkins")
    .select("id, checked_at, sleep_quality, energy, soreness, sleep_hours, bodyweight_kg, score, notes, calorie_status, calories, sick, symptoms, sick_choice, mood, gad7, gad7_skipped")
    .order("checked_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((c: Row) => ({
    id: c.id as string,
    checked_at: c.checked_at as string,
    sleep_quality: Number(c.sleep_quality),
    energy: Number(c.energy),
    soreness: Number(c.soreness),
    sleep_hours: num(c.sleep_hours),
    bodyweight_kg: num(c.bodyweight_kg),
    score: Number(c.score),
    notes: (c.notes as string) ?? null,
    calorie_status: (c.calorie_status as Checkin["calorie_status"]) ?? null,
    calories: num(c.calories),
    sick: Boolean(c.sick),
    symptoms: (c.symptoms as string[] | null) ?? [],
    sick_choice: (c.sick_choice as Checkin["sick_choice"]) ?? null,
    mood: num(c.mood),
    gad7: Array.isArray(c.gad7) ? (c.gad7 as number[]).map(Number) : null,
    gad7_skipped: Boolean(c.gad7_skipped),
  }));
}

export async function saveCheckin(c: Omit<Checkin, "id"> & { id?: string }): Promise<Checkin> {
  const row = {
    checked_at: c.checked_at, sleep_quality: c.sleep_quality, energy: c.energy, soreness: c.soreness,
    sleep_hours: c.sleep_hours, bodyweight_kg: c.bodyweight_kg, score: c.score, notes: c.notes?.trim() || null,
    calorie_status: c.calorie_status, calories: c.calories,
    sick: c.sick ?? false, symptoms: c.symptoms ?? [], sick_choice: c.sick ? c.sick_choice ?? null : null,
    mood: c.mood ?? null, gad7: c.gad7 ?? null, gad7_skipped: c.gad7_skipped ?? false,
  };
  const q = c.id ? supabase.from("readiness_checkins").update(row).eq("id", c.id) : supabase.from("readiness_checkins").insert(row);
  const { data, error } = await q.select("id").single();
  if (error) throw error;
  // The scan's weigh-in also goes in the bodyweight log (one per day; the latest wins)
  if (c.bodyweight_kg != null) await saveWeight(ymd(new Date(c.checked_at)), c.bodyweight_kg).catch((e) => console.warn("saveWeight failed", e));
  return { ...c, id: data.id as string };
}

export async function deleteCheckin(id: string): Promise<void> {
  const { error } = await supabase.from("readiness_checkins").delete().eq("id", id);
  if (error) throw error;
}
