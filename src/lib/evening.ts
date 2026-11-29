// The evening check-in: what you did today (supplements, meditation), how the day went (stress, day rating,
// screens before bed) and three good things. One per day. Supplements are saved as a snapshot of that day's
// list, so later edits to the list never change past days. Never changes training.
import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { activeItems, type SupplementItem } from "./supplements";
import { todayYmd } from "./nutrition";

export interface StackEntry { id: string; name: string; dose: string; slot: string; taken: boolean }
export interface EveningCheckin {
  id: string; day: string; stack: StackEntry[];
  stress: number | null; day_rating: number | null; screens_before_bed: boolean | null;
  gratitude: string[]; note: string | null;
  /** Set when the evening check-in is saved. Daytime supplement ticks create the row without it. */
  completed_at: string | null;
}

let cache: EveningCheckin[] | null = null;
let loading: Promise<EveningCheckin[]> | null = null;
const subs = new Set<(s: EveningCheckin[]) => void>();
const emit = () => subs.forEach((f) => f(cache ?? []));

export async function loadEvenings(force = false): Promise<EveningCheckin[]> {
  if (cache && !force) return cache;
  if (loading && !force) return loading;
  loading = (async () => {
    const { data, error } = await supabase.from("evening_checkins").select("id, day, stack, stress, day_rating, screens_before_bed, gratitude, note, completed_at").order("day", { ascending: false });
    if (error) throw error;
    cache = ((data ?? []) as EveningCheckin[]).map((e) => ({ ...e, stack: Array.isArray(e.stack) ? e.stack : [], gratitude: e.gratitude ?? [] }));
    emit();
    return cache;
  })().finally(() => { loading = null; });
  return loading;
}
export function useEvenings(): EveningCheckin[] | null {
  const [s, setS] = useState<EveningCheckin[] | null>(cache);
  useEffect(() => {
    subs.add(setS);
    loadEvenings().catch(() => setS((x) => x ?? []));
    return () => { subs.delete(setS); };
  }, []);
  return s;
}

export async function saveEvening(e: Omit<EveningCheckin, "id" | "completed_at">) {
  const row = { ...e, completed_at: new Date().toISOString(), gratitude: e.gratitude.map((g) => g.trim()).filter(Boolean).slice(0, 3), note: e.note?.trim() || null, updated_at: new Date().toISOString() };
  const { error } = await supabase.from("evening_checkins").upsert(row, { onConflict: "user_id,day" });
  if (error) throw error;
  await loadEvenings(true);
}

/** The list as it stands now, as a snapshot to tick against (a saved day keeps its own snapshot). */
export const snapshotOf = (items: SupplementItem[]): StackEntry[] => items.filter((i) => !i.retired_at).map((i) => ({ id: i.id, name: i.name, dose: i.dose, slot: i.slot, taken: false }));
/** Full stack that day, judged against that day's own list. */
export const fullStack = (e: EveningCheckin) => e.stack.length > 0 && e.stack.every((s) => s.taken);
export const showEveningCard = (now = new Date()) => now.getHours() >= 20;

/** Finished evening check-ins only (not days that just have supplement ticks so far). */
export const isCompleted = (e: EveningCheckin | null | undefined): e is EveningCheckin => Boolean(e?.completed_at);

/** The list to tick for a day: that day's saved snapshot. For today, anything added to your list since the
 *  first tick joins it, and anything removed since drops off unless it was already ticked. */
export function dayStack(day: string, items: SupplementItem[], e: EveningCheckin | null | undefined): StackEntry[] {
  const base = e?.stack ?? [];
  if (base.length && day !== todayYmd()) return base;
  if (!base.length) return snapshotOf(activeItems(items));
  const live = new Set(activeItems(items).map((i) => i.id));
  const kept = base.filter((s) => s.taken || live.has(s.id));
  const have = new Set(kept.map((s) => s.id));
  return [...kept, ...snapshotOf(activeItems(items)).filter((s) => !have.has(s.id))];
}

let chain: Promise<void> = Promise.resolve();
/** Saves supplement ticks for a day straight away (from the Supplements page or the check-in). Creates the
 *  day's row if needed without marking the check-in finished. Updates the shared cache first so every screen
 *  agrees instantly; saves run one after another so fast taps land in order. */
export function saveTicks(day: string, stack: StackEntry[]): Promise<void> {
  const c = cache ?? [];
  cache = c.some((e) => e.day === day)
    ? c.map((e) => (e.day === day ? { ...e, stack } : e))
    : [{ id: `pending-${day}`, day, stack, stress: null, day_rating: null, screens_before_bed: null, gratitude: [], note: null, completed_at: null }, ...c].sort((a, b) => (a.day < b.day ? 1 : -1));
  emit();
  const run = chain.then(async () => {
    const { error } = await supabase.from("evening_checkins").upsert({ day, stack, updated_at: new Date().toISOString() }, { onConflict: "user_id,day" });
    if (error) throw error;
  });
  chain = run.catch(() => {});
  return run;
}
