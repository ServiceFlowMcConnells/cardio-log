// Evening scan: four 1–5 taps on how the day went (energy, stress, day rating, hunger), plus an optional good
// thing and note. One per day; never changes training or targets. Older check-ins (stress, day rating, screens)
// stay and are charted with the new ones.
import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { addDays } from "./nutrition";
import type { Checkin } from "./readiness";
import type { DayActivity } from "./health";

export interface EveningScan {
  day: string;
  energy: number | null; stress: number | null; day_rating: number | null; hunger: number | null;
  gratitude: string[]; note: string | null;
  completed_at: string | null;
}
export type EveningKey = "energy" | "stress" | "day_rating" | "hunger";
export const EVENING_Q: { key: EveningKey; label: string; lo: string; hi: string }[] = [
  { key: "energy", label: "Energy today", lo: "Drained", hi: "Full of it" },
  { key: "stress", label: "Stress", lo: "Calm", hi: "Very stressed" },
  { key: "day_rating", label: "How was the day?", lo: "Rough", hi: "Great" },
  { key: "hunger", label: "Hunger", lo: "Not hungry", hi: "Starving" },
];
export const EVENING_LABEL: Record<EveningKey, string> = { energy: "Energy", stress: "Stress", day_rating: "Day rating", hunger: "Hunger" };

let cache: EveningScan[] | null = null;
const subs = new Set<(s: EveningScan[]) => void>();
const emit = () => subs.forEach((f) => f(cache ?? []));

export async function loadEvenings(): Promise<EveningScan[]> {
  const { data, error } = await supabase.from("evening_checkins").select("day, energy, stress, day_rating, hunger, gratitude, note, completed_at").order("day", { ascending: true });
  if (error) throw error;
  cache = ((data ?? []) as EveningScan[]).filter((e) => e.completed_at).map((e) => ({ ...e, gratitude: e.gratitude ?? [] }));
  emit();
  return cache;
}
export function useEvenings(): EveningScan[] | null {
  const [s, setS] = useState<EveningScan[] | null>(cache);
  useEffect(() => {
    subs.add(setS);
    if (!cache) loadEvenings().catch(() => setS((x) => x ?? []));
    return () => { subs.delete(setS); };
  }, []);
  return s;
}

export async function saveEveningScan(e: Omit<EveningScan, "completed_at">): Promise<void> {
  const now = new Date().toISOString();
  const row = { ...e, gratitude: e.gratitude.map((g) => g.trim()).filter(Boolean).slice(0, 1), note: e.note?.trim() || null, completed_at: now, updated_at: now };
  const { error } = await supabase.from("evening_checkins").upsert(row, { onConflict: "user_id,day" });
  if (error) throw error;
  await loadEvenings();
}

/** 7-day rolling average for one rating, over the days that have it. */
export function rolling(list: EveningScan[], key: EveningKey, day: string): number | null {
  const from = addDays(day, -6);
  const v = list.filter((e) => e.day >= from && e.day <= day && e[key] != null).map((e) => e[key]!);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

export interface NextMorning { title: string; metric: string; a: { label: string; value: number; n: number }; b: { label: string; value: number; n: number }; fmt: (x: number) => string }

/** Next-morning comparisons from your own data. Each needs at least 5 evenings on both sides. */
export function nextMorningLinks(list: EveningScan[], checkins: Checkin[], activity: DayActivity[], localDay: (iso: string) => string): NextMorning[] {
  const scoreOn = new Map<string, number>();
  for (const c of checkins) { const d = localDay(c.checked_at); if (!scoreOn.has(d)) scoreOn.set(d, c.score); }
  const sleepOn = new Map(activity.filter((a) => a.sleep_minutes).map((a) => [a.day, a.sleep_minutes!]));
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const hm = (m: number) => { const t = Math.round(m); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };
  const out: NextMorning[] = [];
  const pair = (title: string, test: (e: EveningScan) => boolean | null, aLabel: string, metric: "readiness" | "sleep") => {
    const src = metric === "readiness" ? scoreOn : sleepOn;
    const yes: number[] = [], no: number[] = [];
    for (const e of list) {
      const t = test(e);
      const v = src.get(addDays(e.day, 1));
      if (t == null || v == null) continue;
      (t ? yes : no).push(v);
    }
    if (yes.length < 5 || no.length < 5) return;
    out.push({ title, metric: metric === "readiness" ? "Next readiness" : "Sleep that night", a: { label: aLabel, value: avg(yes), n: yes.length }, b: { label: "Other evenings", value: avg(no), n: no.length }, fmt: metric === "readiness" ? (x) => String(Math.round(x)) : hm });
  };
  pair("High-stress evenings (4–5)", (e) => (e.stress == null ? null : e.stress >= 4), "Next readiness", "readiness");
  pair("Low-energy evenings (1–2)", (e) => (e.energy == null ? null : e.energy <= 2), "Sleep that night", "sleep");
  pair("Rough days (1–2)", (e) => (e.day_rating == null ? null : e.day_rating <= 2), "Next readiness", "readiness");
  pair("High-stress evenings (4–5)", (e) => (e.stress == null ? null : e.stress >= 4), "Sleep that night", "sleep");
  return out;
}

/** Hunger rising over about three weeks of a deficit (with energy flat or falling): an early sign of diet fatigue. */
export function dietFatigue(list: EveningScan[], today: string): { from: number; to: number; energyFrom: number | null; energyTo: number | null } | null {
  const hNow = rolling(list, "hunger", today), hThen = rolling(list, "hunger", addDays(today, -21));
  const n = list.filter((e) => e.day > addDays(today, -28) && e.hunger != null).length;
  if (hNow == null || hThen == null || n < 10) return null;
  if (hNow - hThen < 0.8) return null;
  return { from: hThen, to: hNow, energyFrom: rolling(list, "energy", addDays(today, -21)), energyTo: rolling(list, "energy", today) };
}

/** Fluid (everything you log: water, coffee, soft drinks) against how you felt and recovered. Low days are under
 *  2 L, good days 2.5 L or more; days with nothing logged are left out (likely just not logged). Each comparison
 *  needs at least 5 days on both sides. */
export function hydrationLinks(fluid: Map<string, number>, list: EveningScan[], checkins: Checkin[], activity: DayActivity[], localDay: (iso: string) => string, today: string): NextMorning[] {
  const scoreOn = new Map<string, number>();
  for (const c of checkins) { const d = localDay(c.checked_at); if (!scoreOn.has(d)) scoreOn.set(d, c.score); }
  const sleepOn = new Map(activity.filter((a) => a.sleep_minutes).map((a) => [a.day, a.sleep_minutes!]));
  const eve = new Map(list.map((e) => [e.day, e]));
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const hm = (m: number) => { const t = Math.round(m); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };
  const days = [...fluid.entries()].filter(([d, ml]) => d < today && ml > 0);
  const low = days.filter(([, ml]) => ml < 2000).map(([d]) => d);
  const good = days.filter(([, ml]) => ml >= 2500).map(([d]) => d);
  const title = "Days under 2 L of fluid";
  const out: NextMorning[] = [];
  const add = (metric: string, get: (d: string) => number | null | undefined, fmt: (x: number) => string) => {
    const a = low.map(get).filter((v): v is number => v != null);
    const b = good.map(get).filter((v): v is number => v != null);
    if (a.length < 5 || b.length < 5) return;
    out.push({ title, metric, a: { label: metric, value: avg(a), n: a.length }, b: { label: "Days with 2.5 L+", value: avg(b), n: b.length }, fmt });
  };
  add("Energy that evening", (d) => eve.get(d)?.energy, (x) => x.toFixed(1));
  add("Next readiness", (d) => scoreOn.get(addDays(d, 1)), (x) => String(Math.round(x)));
  add("Sleep that night", (d) => sleepOn.get(addDays(d, 1)), hm);
  return out;
}
