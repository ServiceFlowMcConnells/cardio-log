// End-of-workout review choices: for each exercise, what you picked for next session (the coach's suggestion
// nudged a jump, or declined to repeat today's weight). A choice only applies while the workout it was made
// after is still your latest session with that exercise, so it's used once and then the coach takes over.
import { useEffect, useState } from "react";
import { supabase } from "./supabase";

export interface CoachChoice { exercise_id: string; workout_id: string; weight_kg: number; reps: number[]; kind: "accept" | "decline"; suggested: string | null }

let choices = new Map<string, CoachChoice>();
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export async function loadChoices(): Promise<void> {
  const { data, error } = await supabase.from("coach_choices").select("exercise_id, workout_id, weight_kg, reps, kind, suggested");
  if (error) throw error;
  choices = new Map((data ?? []).map((r) => [r.exercise_id as string, { ...(r as CoachChoice), weight_kg: Number(r.weight_kg), reps: ((r.reps as number[]) ?? []).map(Number) }]));
  emit();
}
export function useChoices(): Map<string, CoachChoice> {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return choices;
}
export const choiceFor = (exerciseId: string) => choices.get(exerciseId) ?? null;

export async function saveChoice(c: CoachChoice): Promise<void> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("You're signed out. Sign in again.");
  const { error } = await supabase.from("coach_choices").upsert({ user_id: u.user.id, ...c, created_at: new Date().toISOString() }, { onConflict: "user_id,exercise_id" });
  if (error) throw error;
  choices = new Map(choices).set(c.exercise_id, c);
  emit();
}
/** Back to the coach's own suggestion. */
export async function clearChoice(exerciseId: string): Promise<void> {
  const { error } = await supabase.from("coach_choices").delete().eq("exercise_id", exerciseId);
  if (error) throw error;
  const m = new Map(choices); m.delete(exerciseId); choices = m;
  emit();
}
