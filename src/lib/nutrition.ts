// Nutrition: foods, recipes, the daily log, coach targets and bodyweight trend.
// Food values are per 100 g (or 100 ml). Log entries store their own totals, so editing or
// deleting a food later never rewrites what you've already logged.
import { supabase } from "./supabase";

/** Calories and macros. `kcal` is what the app shows and adds up; with "calories from macros" on (the default) it is
 *  4 × protein + 4 × carbs + 9 × fat + 7 × alcohol. `label` keeps the label's (or typed) figure, which is what's stored,
 *  so switching to "calories from labels" brings it back exactly. `manual` marks calories typed in by hand (a quick
 *  add with a known total): those are never recalculated. */
export interface Macros { kcal: number; protein: number; carbs: number; fat: number; alcohol?: number; label?: number; manual?: boolean }

// ---------- calories: from macros or from labels ----------
export type KcalFrom = "macros" | "labels";
const KCAL_KEY = "rlntls:kcal-from";
let kcalFrom: KcalFrom = (() => { try { return localStorage.getItem(KCAL_KEY) === "labels" ? "labels" : "macros"; } catch { return "macros"; } })();
export const getKcalFrom = () => kcalFrom;
/** Atwater energy: protein and carbs 4 kcal/g, fat 9, alcohol 7. */
export const energyOf = (m: { protein: number; carbs: number; fat: number; alcohol?: number | null }) => m.protein * 4 + m.carbs * 4 + m.fat * 9 + (m.alcohol ?? 0) * 7;
/** Shown calories for a food, entry or day under the current setting (keeps the stored figure in `label`). */
export function deriveKcal<T extends Macros>(m: T): T {
  const label = m.label ?? m.kcal;
  const hasMacros = m.protein + m.carbs + m.fat + (m.alcohol ?? 0) > 0;
  const kcal = kcalFrom === "macros" && !m.manual && hasMacros ? energyOf(m) : label;
  return { ...m, label, kcal };
}
/** Switch the setting (remembered on this device so the next start reads correctly before settings arrive). */
export function setKcalFrom(v: KcalFrom) {
  kcalFrom = v;
  try { localStorage.setItem(KCAL_KEY, v); } catch { /* next start uses the default */ }
  if (dbCache) dbCache = dbCache.map(deriveKcal);
}
/** Re-work every loaded food, entry and day after the setting changes. */
export const rederiveNutrition = (n: NutritionData): NutritionData => ({ ...n, foods: n.foods.map(deriveKcal), log: n.log.map(deriveKcal), daily: n.daily.map(deriveKcal) });

export interface Food extends Macros {
  id: string;
  name: string;
  brand: string | null;
  source: "custom" | "cofid" | "off";
  source_ref: string | null;
  barcode: string | null;
  fibre: number | null;
  serving_g: number | null;
  serving_label: string | null;
  /** Values are per 100 ml: log it in ml, tbsp, fl oz… */
  liquid: boolean;
  favorite: boolean;
  archived: boolean;
}

export interface RecipeItem { id?: string; food_id: string; grams: number; position: number }
export interface Recipe { id: string; name: string; servings: number; notes: string | null; favorite: boolean; items: RecipeItem[] }

export type MealIndex = 0 | 1 | 2 | 3;
export const MEALS = ["Breakfast", "Lunch", "Dinner", "Snacks"] as const;

export interface LogEntry extends Macros {
  id: string;
  eaten_on: string; // YYYY-MM-DD
  eaten_time: string; // HH:MM
  meal: MealIndex; // derived from the time (kept for older screens)
  kind: "food" | "recipe" | "quick" | "import";
  food_id: string | null;
  recipe_id: string | null;
  name: string;
  amount: number;
  unit: Unit;
  created_at: string;
}

export interface Target { id: string; effective_from: string; kcal: number; protein: number | null; carbs: number | null; fat: number | null;
  /** A one-off target for this single day (a refeed, say): replaces the plan's target that day only. */
  day_only?: boolean; note?: string | null }
export interface BodyWeight { id: string; measured_on: string; weight_kg: number }
export interface BodyFat { id: string; measured_on: string; body_fat_pct: number }

/** A reference food from the database or Open Food Facts, not yet in your foods. */
export interface DbFood extends Macros { ref: string; source: "cofid" | "off"; name: string; brand: string | null; fibre: number | null; serving_g: number | null; serving_label: string | null; barcode: string | null; liquid?: boolean }

/** One day's totals (from the food_log_daily view, for history older than the loaded log). */
export interface DayTotal extends Macros { day: string; entries: number }

export interface NutritionData { foods: Food[]; recipes: Recipe[]; log: LogEntry[]; logSince: string; daily: DayTotal[]; targets: Target[]; weights: BodyWeight[]; bodyFats: BodyFat[] }
export const EMPTY_NUTRITION: NutritionData = { foods: [], recipes: [], log: [], logSince: "9999-12-31", daily: [], targets: [], weights: [], bodyFats: [] };

// ---------- dates ----------
export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const fromYmd = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const addDays = (s: string, n: number) => { const d = fromYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
export const todayYmd = () => ymd(new Date());

/** Breakfast before 11, lunch before 3, dinner before 9, else snacks. */
export function mealForNow(d = new Date()): MealIndex {
  const h = d.getHours();
  return h < 11 ? 0 : h < 15 ? 1 : h < 21 ? 2 : 3;
}
export function mealForTime(t: string): MealIndex {
  const h = Number(t.slice(0, 2));
  return h < 11 ? 0 : h < 15 ? 1 : h < 21 ? 2 : 3;
}
const pad = (n: number) => String(n).padStart(2, "0");
/** Food is logged to the hour, like MacroFactor: "20:00". */
export const hourTime = (h: number) => `${pad(Math.max(0, Math.min(23, h)))}:00`;
export const nowHour = (d = new Date()) => hourTime(d.getHours());
export const hourOf = (t: string) => Number(t.slice(0, 2));
export const isTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

// ---------- maths ----------
const r1 = (n: number) => Math.round(n * 10) / 10;
export const ZERO: Macros = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
export const addMacros = (a: Macros, b: Macros): Macros => ({
  kcal: a.kcal + b.kcal, protein: a.protein + b.protein, carbs: a.carbs + b.carbs, fat: a.fat + b.fat,
  ...(a.alcohol || b.alcohol ? { alcohol: (a.alcohol ?? 0) + (b.alcohol ?? 0) } : {}),
  label: (a.label ?? a.kcal) + (b.label ?? b.kcal),
});
export const scaleMacros = (m: Macros, f: number): Macros => ({
  kcal: m.kcal * f, protein: m.protein * f, carbs: m.carbs * f, fat: m.fat * f,
  ...(m.alcohol ? { alcohol: m.alcohol * f } : {}), label: (m.label ?? m.kcal) * f, ...(m.manual ? { manual: true } : {}),
});
export const sumMacros = (xs: Macros[]) => xs.reduce(addMacros, ZERO);
export const roundMacros = (m: Macros): Macros => ({
  kcal: Math.round(m.kcal), protein: r1(m.protein), carbs: r1(m.carbs), fat: r1(m.fat),
  ...(m.alcohol ? { alcohol: r1(m.alcohol) } : {}), ...(m.label != null ? { label: Math.round(m.label) } : {}), ...(m.manual ? { manual: true } : {}),
});

// ---------- units ----------
// Weights convert exactly; volumes assume 1 ml weighs 1 g (food values are per 100 g, or per 100 ml for liquids).
export type Unit = "g" | "oz" | "lb" | "ml" | "tsp" | "tbsp" | "floz" | "cup" | "serving";
export type MeasureUnit = Exclude<Unit, "serving">;
export const UNIT_GRAMS: Record<MeasureUnit, number> = { g: 1, oz: 28.3495, lb: 453.592, ml: 1, tsp: 4.92892, tbsp: 14.7868, floz: 29.5735, cup: 240 };
export const UNIT_LABEL: Record<Unit, string> = { g: "g", oz: "oz", lb: "lb", ml: "ml", tsp: "tsp", tbsp: "tbsp", floz: "fl oz", cup: "cup", serving: "serving" };
export const WEIGHT_UNITS: MeasureUnit[] = ["g", "oz", "lb"];
export const VOLUME_UNITS: MeasureUnit[] = ["ml", "tbsp", "tsp", "floz", "cup"];
export const isVolume = (u: Unit) => (VOLUME_UNITS as Unit[]).includes(u);
/** The plain unit for a food: ml for liquids, else g. */
export const baseUnit = (f: { liquid?: boolean } | null | undefined): MeasureUnit => (f?.liquid ? "ml" : "g");

export function gramsOf(food: Pick<Food, "serving_g">, amount: number, unit: Unit): number {
  if (unit === "serving") return food.serving_g ? amount * food.serving_g : amount;
  return amount * (UNIT_GRAMS[unit] ?? 1);
}
/** The same quantity in another unit, rounded sensibly. */
export function convertAmount(food: Pick<Food, "serving_g">, amount: number, from: Unit, to: Unit): number {
  if (from === to) return amount;
  const g = gramsOf(food, amount, from);
  const v = to === "serving" ? (food.serving_g ? g / food.serving_g : g) : g / UNIT_GRAMS[to];
  return to === "g" || to === "ml" ? Math.round(v) : Math.round(v * 100) / 100;
}
export function macrosFor(food: Macros & Pick<Food, "serving_g">, amount: number, unit: Unit): Macros {
  return scaleMacros(food, gramsOf(food, amount, unit) / 100);
}

/** Whole-recipe totals and grams (foods missing from the list are skipped). */
export function recipeTotals(r: Pick<Recipe, "items">, foods: Food[]): Macros & { grams: number } {
  const byId = new Map(foods.map((f) => [f.id, f]));
  let m = ZERO, grams = 0;
  for (const it of r.items) {
    const f = byId.get(it.food_id);
    if (!f) continue;
    m = addMacros(m, scaleMacros(f, it.grams / 100));
    grams += it.grams;
  }
  return { ...m, grams };
}
export const perServing = (r: Recipe, foods: Food[]): Macros => scaleMacros(recipeTotals(r, foods), 1 / r.servings);

/** The coach target in force on a day (latest effective_from on or before it). */
export function targetFor(targets: Target[], day: string): Target | null {
  let best: Target | null = null;
  for (const t of targets) {
    if (t.day_only) { if (t.effective_from === day) return t; continue; } // a one-off day wins; it never carries forward
    if (t.effective_from <= day && (!best || t.effective_from > best.effective_from)) best = t;
  }
  return best;
}
/** The plan's own targets, without one-off days. */
export const planTargets = (targets: Target[]) => targets.filter((t) => !t.day_only);
export const dayOnlyTargets = (targets: Target[]) => targets.filter((t) => t.day_only).sort((a, b) => a.effective_from.localeCompare(b.effective_from));

/** Protein/carbs/fat calories, for a target's macro split. */
export const macroKcal = (p: number, c: number, f: number) => p * 4 + c * 4 + f * 9;

export interface RecentItem { key: string; kind: "food" | "recipe" | "quick"; id: string | null; name: string; amount: number; unit: Unit; macros: Macros; lastUsed: string; uses: number }

/** Foods and recipes you've logged, most recent first, with the amount you used last time.
 *  Quick adds repeat by name and calories. */
export function recentItems(log: LogEntry[], foods: Food[], recipes: Recipe[], limit = 40): RecentItem[] {
  const foodIds = new Set(foods.filter((f) => !f.archived).map((f) => f.id));
  const recipeIds = new Set(recipes.map((r) => r.id));
  const seen = new Map<string, RecentItem>();
  const sorted = [...log].sort((a, b) => (b.eaten_on + b.eaten_time + b.created_at).localeCompare(a.eaten_on + a.eaten_time + a.created_at));
  for (const e of sorted) {
    let key: string | null = null;
    if (e.kind === "food" && e.food_id && foodIds.has(e.food_id)) key = "f:" + e.food_id;
    else if (e.kind === "recipe" && e.recipe_id && recipeIds.has(e.recipe_id)) key = "r:" + e.recipe_id;
    else if (e.kind === "quick") key = `q:${e.name.toLowerCase()}:${Math.round(e.kcal / (e.amount > 0 ? e.amount : 1))}`;
    if (!key) continue;
    const had = seen.get(key);
    if (had) { had.uses++; continue; }
    seen.set(key, { key, kind: e.kind as RecentItem["kind"], id: e.kind === "food" ? e.food_id : e.kind === "recipe" ? e.recipe_id : null, name: e.name, amount: e.amount, unit: e.unit,
      // Quick adds: macros for one portion (the entry holds amount × that)
      macros: e.kind === "quick" && e.amount > 0 && e.amount !== 1 ? scaleMacros(e, 1 / e.amount) : { kcal: e.kcal, protein: e.protein, carbs: e.carbs, fat: e.fat }, lastUsed: e.eaten_on, uses: 1 });
  }
  return [...seen.values()].slice(0, limit);
}

/** How often each of your foods was logged (in the loaded history) and when last, to tell look-alikes apart. */
export function foodUsage(log: LogEntry[]): Map<string, { uses: number; last: string }> {
  const m = new Map<string, { uses: number; last: string }>();
  for (const e of log) {
    if (e.kind !== "food" || !e.food_id) continue;
    const u = m.get(e.food_id);
    if (!u) m.set(e.food_id, { uses: 1, last: e.eaten_on });
    else { u.uses++; if (e.eaten_on > u.last) u.last = e.eaten_on; }
  }
  return m;
}

/** Simple word-prefix search score: every query word must start a word in the name. Higher is better. */
export function matchScore(name: string, q: string): number {
  const words = q.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (!words.length) return 0;
  const n = name.toLowerCase();
  const nw = n.split(/[^a-z0-9]+/).filter(Boolean);
  let score = 0;
  for (const w of words) {
    const i = nw.findIndex((x) => x.startsWith(w));
    if (i < 0) return -1;
    score += i === 0 ? 3 : 1;
    if (nw[i] === w) score += 1;
  }
  return score - nw.length * 0.05; // shorter names (plain foods) first
}

// ---------- bodyweight trend ----------
export interface TrendPoint { day: string; scale: number | null; trend: number }

/** Exponentially smoothed trend weight, matching MacroFactor's: each day the trend moves 10% of the way to that
 *  day's weight. Days without a weigh-in use a straight line between the weigh-ins either side; after your last
 *  weigh-in it keeps using that weight. It starts from the average of the first three days. Checked against a
 *  MacroFactor export: within 0.01 kg once settled. */
export function trendWeights(weights: BodyWeight[], until = todayYmd(), alpha = 0.1): TrendPoint[] {
  const ws = [...weights].sort((a, b) => a.measured_on.localeCompare(b.measured_on));
  if (!ws.length) return [];
  const last = ws[ws.length - 1].measured_on > until ? ws[ws.length - 1].measured_on : until;
  // Each day's input: the weigh-in, or interpolated between weigh-ins, or the last weigh-in carried forward
  const days: { day: string; scale: number | null; input: number }[] = [];
  let i = 0;
  for (let day = ws[0].measured_on; day <= last; day = addDays(day, 1)) {
    while (i < ws.length - 1 && ws[i + 1].measured_on <= day) i++;
    const cur = ws[i];
    if (cur.measured_on === day) { days.push({ day, scale: cur.weight_kg, input: cur.weight_kg }); continue; }
    if (i < ws.length - 1) {
      const nxt = ws[i + 1];
      const span = (fromYmd(nxt.measured_on).getTime() - fromYmd(cur.measured_on).getTime()) / 86400000;
      const k = (fromYmd(day).getTime() - fromYmd(cur.measured_on).getTime()) / 86400000 / span;
      days.push({ day, scale: null, input: cur.weight_kg + (nxt.weight_kg - cur.weight_kg) * k });
    } else days.push({ day, scale: null, input: cur.weight_kg });
  }
  const seed = days.slice(0, 3);
  let trend = seed.reduce((a, d) => a + d.input, 0) / seed.length;
  return days.map((d, j) => {
    if (j > 0) trend = trend + alpha * (d.input - trend);
    return { day: d.day, scale: d.scale, trend };
  });
}

/** Body fat readings are weeks or months apart, so there's no smoothing: a straight line between readings, ending
 *  at the last one. scale is the reading on days you measured. */
export function bodyFatSeries(readings: BodyFat[]): TrendPoint[] {
  const rs = [...readings].sort((a, b) => a.measured_on.localeCompare(b.measured_on));
  if (!rs.length) return [];
  const last = rs[rs.length - 1].measured_on;
  const out: TrendPoint[] = [];
  let i = 0;
  for (let day = rs[0].measured_on; day <= last; day = addDays(day, 1)) {
    while (i < rs.length - 1 && rs[i + 1].measured_on <= day) i++;
    const cur = rs[i];
    if (cur.measured_on === day) { out.push({ day, scale: cur.body_fat_pct, trend: cur.body_fat_pct }); continue; }
    if (i < rs.length - 1) {
      const nxt = rs[i + 1];
      const k = (fromYmd(day).getTime() - fromYmd(cur.measured_on).getTime()) / (fromYmd(nxt.measured_on).getTime() - fromYmd(cur.measured_on).getTime());
      out.push({ day, scale: null, trend: cur.body_fat_pct + (nxt.body_fat_pct - cur.body_fat_pct) * k });
    } else out.push({ day, scale: null, trend: cur.body_fat_pct });
  }
  return out;
}

/** Trend change per week over the last `days` (default 21, as MacroFactor), as kg and % of bodyweight. */
export function weeklyRate(points: TrendPoint[], days = 21): { kg: number; pct: number; over: number } | null {
  if (points.length < 8) return null;
  const end = points[points.length - 1];
  const span = Math.min(days, points.length - 1);
  const start = points[points.length - 1 - span];
  const kg = ((end.trend - start.trend) / span) * 7;
  return { kg, pct: (kg / end.trend) * 100, over: span };
}

// ---------- data ----------
type Row = Record<string, unknown>;
const n = (v: unknown) => (v == null ? 0 : Number(v));
const nn = (v: unknown) => (v == null ? null : Number(v));

const FOOD_COLS = "id, name, brand, source, source_ref, barcode, kcal, protein, carbs, fat, fibre, alcohol, serving_g, serving_label, liquid, favorite, archived";
const toFood = (r: Row): Food => deriveKcal({
  id: r.id as string, name: r.name as string, brand: (r.brand as string) ?? null, source: r.source as Food["source"], source_ref: (r.source_ref as string) ?? null,
  barcode: (r.barcode as string) ?? null, kcal: n(r.kcal), protein: n(r.protein), carbs: n(r.carbs), fat: n(r.fat), fibre: nn(r.fibre),
  serving_g: nn(r.serving_g), serving_label: (r.serving_label as string) ?? null, liquid: Boolean(r.liquid), favorite: Boolean(r.favorite), archived: Boolean(r.archived),
  ...(nn(r.alcohol) ? { alcohol: n(r.alcohol) } : {}),
});
const toEntry = (r: Row): LogEntry => deriveKcal({
  id: r.id as string, eaten_on: r.eaten_on as string, eaten_time: String(r.eaten_time ?? "12:00").slice(0, 5), meal: n(r.meal) as MealIndex, kind: r.kind as LogEntry["kind"], food_id: (r.food_id as string) ?? null,
  recipe_id: (r.recipe_id as string) ?? null, name: r.name as string, amount: n(r.amount), unit: r.unit as LogEntry["unit"],
  kcal: n(r.kcal), protein: n(r.protein), carbs: n(r.carbs), fat: n(r.fat), created_at: r.created_at as string,
  ...(nn(r.alcohol) ? { alcohol: n(r.alcohol) } : {}), ...(r.kcal_manual ? { manual: true } : {}),
});

/** Every row of a query, 1,000 at a time (the API's page limit). */
async function pageAll(q: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await q(from, from + 999);
    if (error) throw error;
    out.push(...((data ?? []) as Row[]));
    if ((data ?? []).length < 1000) return out;
  }
}

export async function loadNutrition(days = 120): Promise<NutritionData> {
  const since = addDays(todayYmd(), -days);
  const [f, r, logRows, dailyRows, t, w, bf, od] = await Promise.all([
    supabase.from("foods").select(FOOD_COLS).order("name"),
    supabase.from("recipes").select("id, name, servings, notes, favorite, recipe_items(id, food_id, grams, position)").order("name"),
    pageAll((a, b) => supabase.from("food_log").select("*").gte("eaten_on", since).order("eaten_on").order("eaten_time").order("created_at").order("id").range(a, b)),
    pageAll((a, b) => supabase.from("food_log_daily").select("eaten_on, entries, kcal, protein, carbs, fat").lt("eaten_on", since).order("eaten_on").range(a, b)),
    supabase.from("nutrition_targets").select("id, effective_from, kcal, protein, carbs, fat").order("effective_from"),
    pageAll((a, b) => supabase.from("body_weights").select("id, measured_on, weight_kg").order("measured_on").range(a, b)),
    supabase.from("body_fats").select("id, measured_on, body_fat_pct").order("measured_on"),
    supabase.from("nutrition_day_targets").select("id, day, kcal, protein, carbs, fat, note").order("day"),
  ]);
  for (const x of [f, r, t]) if (x.error) throw x.error;
  const l = { data: logRows };
  return {
    logSince: since,
    daily: dailyRows.map((x) => deriveKcal({ day: x.eaten_on as string, entries: n(x.entries), kcal: n(x.kcal), protein: n(x.protein), carbs: n(x.carbs), fat: n(x.fat) })),
    foods: (f.data ?? []).map(toFood),
    recipes: (r.data ?? []).map((x: Row) => ({
      id: x.id as string, name: x.name as string, servings: n(x.servings) || 1, notes: (x.notes as string) ?? null, favorite: Boolean(x.favorite),
      items: ((x.recipe_items as Row[]) ?? []).map((i) => ({ id: i.id as string, food_id: i.food_id as string, grams: n(i.grams), position: n(i.position) })).sort((a, b) => a.position - b.position),
    })),
    log: (l.data ?? []).map(toEntry),
    targets: [
      ...(t.data ?? []).map((x: Row) => ({ id: x.id as string, effective_from: x.effective_from as string, kcal: n(x.kcal), protein: nn(x.protein), carbs: nn(x.carbs), fat: nn(x.fat) })),
      // One-off days (optional: if the table can't load, the plan still works)
      ...(od.error ? [] : od.data ?? []).map((x: Row) => ({ id: x.id as string, effective_from: x.day as string, kcal: n(x.kcal), protein: nn(x.protein), carbs: nn(x.carbs), fat: nn(x.fat), day_only: true, note: (x.note as string) ?? null })),
    ],
    weights: w.map((x: Row) => ({ id: x.id as string, measured_on: x.measured_on as string, weight_kg: n(x.weight_kg) })),
    // Body fat is optional extra: if it can't load, the rest of nutrition still works
    bodyFats: (bf.error ? [] : bf.data ?? []).map((x: Row) => ({ id: x.id as string, measured_on: x.measured_on as string, body_fat_pct: n(x.body_fat_pct) })),
  };
}

export type NewEntry = Omit<LogEntry, "id" | "created_at" | "meal">;
// Stored calories are the label's (or typed) figure; the app works out what to show from the setting when it reads
const entryRow = (e: NewEntry) => {
  const m = roundMacros(e);
  return { eaten_on: e.eaten_on, eaten_time: e.eaten_time, meal: mealForTime(e.eaten_time), kind: e.kind, food_id: e.food_id, recipe_id: e.recipe_id, name: e.name.trim() || "Quick add", amount: e.amount, unit: e.unit,
    kcal: m.label ?? m.kcal, protein: m.protein, carbs: m.carbs, fat: m.fat, alcohol: m.alcohol ?? null, kcal_manual: Boolean(m.manual) };
};

export async function addEntries(es: NewEntry[]): Promise<LogEntry[]> {
  if (!es.length) return [];
  const { data, error } = await supabase.from("food_log").insert(es.map(entryRow)).select("*");
  if (error) throw error;
  return (data ?? []).map(toEntry);
}
export async function updateEntry(id: string, e: NewEntry): Promise<LogEntry> {
  const { data, error } = await supabase.from("food_log").update(entryRow(e)).eq("id", id).select("*").single();
  if (error) throw error;
  return toEntry(data);
}
/** Move entries to another day and hour. */
export async function moveEntries(ids: string[], day: string, time: string): Promise<LogEntry[]> {
  const { data, error } = await supabase.from("food_log").update({ eaten_on: day, eaten_time: time, meal: mealForTime(time) }).in("id", ids).select("*");
  if (error) throw error;
  return (data ?? []).map(toEntry);
}
export async function deleteEntries(ids: string[]): Promise<void> {
  const { error } = await supabase.from("food_log").delete().in("id", ids);
  if (error) throw error;
}
/** Copies of entries at another day and hour. */
export const copyOf = (e: LogEntry, day: string, time: string): NewEntry => ({ eaten_on: day, eaten_time: time, kind: e.kind, food_id: e.food_id, recipe_id: e.recipe_id, name: e.name, amount: e.amount, unit: e.unit,
  kcal: e.kcal, protein: e.protein, carbs: e.carbs, fat: e.fat, label: e.label ?? e.kcal, ...(e.alcohol ? { alcohol: e.alcohol } : {}), ...(e.manual ? { manual: true } : {}) });

/** Logged foods (and recipes, broken into their ingredients) as recipe ingredients in grams. Quick adds can't be. */
export function ingredientsFrom(entries: LogEntry[], foods: Food[], recipes: Recipe[]): { items: { food_id: string; grams: number }[]; skipped: number } {
  const fs = new Map(foods.map((f) => [f.id, f]));
  const rs = new Map(recipes.map((r) => [r.id, r]));
  const items: { food_id: string; grams: number }[] = [];
  let skipped = 0;
  for (const e of entries) {
    const f = e.food_id ? fs.get(e.food_id) : undefined;
    const r = e.recipe_id ? rs.get(e.recipe_id) : undefined;
    if (e.kind === "food" && f) items.push({ food_id: f.id, grams: Math.round(gramsOf(f, e.amount, e.unit) * 10) / 10 });
    else if (e.kind === "recipe" && r) for (const it of r.items) items.push({ food_id: it.food_id, grams: Math.round(((it.grams * e.amount) / r.servings) * 10) / 10 });
    else skipped++;
  }
  // Same food twice: one line
  const merged = new Map<string, number>();
  for (const it of items) merged.set(it.food_id, (merged.get(it.food_id) ?? 0) + it.grams);
  return { items: [...merged].map(([food_id, grams]) => ({ food_id, grams })), skipped };
}

export async function deleteEntry(id: string): Promise<void> {
  const { error } = await supabase.from("food_log").delete().eq("id", id);
  if (error) throw error;
}

export type FoodInput = Omit<Food, "id" | "favorite" | "archived"> & { favorite?: boolean };
export async function saveFood(f: FoodInput, id?: string): Promise<Food> {
  const row = { name: f.name.trim(), brand: f.brand?.trim() || null, source: f.source, source_ref: f.source_ref, barcode: f.barcode, kcal: f.label ?? f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat, fibre: f.fibre, alcohol: f.alcohol ?? null, serving_g: f.serving_g, serving_label: f.serving_label?.trim() || null, liquid: Boolean(f.liquid), updated_at: new Date().toISOString(), ...(f.favorite != null ? { favorite: f.favorite } : {}) };
  const q = id ? supabase.from("foods").update(row).eq("id", id) : supabase.from("foods").insert(row);
  const { data, error } = await q.select(FOOD_COLS).single();
  if (error) throw error;
  return toFood(data);
}
export async function setFoodFlags(id: string, flags: { favorite?: boolean; archived?: boolean }): Promise<void> {
  const { error } = await supabase.from("foods").update({ ...flags, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) throw error;
}

/** Your copy of a database food: reuse it if you've used it before, otherwise save it. */
export async function adoptFood(d: DbFood, mine: Food[]): Promise<Food> {
  const had = mine.find((f) => f.source === d.source && f.source_ref === d.ref);
  if (had) {
    if (had.archived) await setFoodFlags(had.id, { archived: false });
    // Picked up from the database as a drink since it was saved: measure it in ml from now on
    if (d.liquid && !had.liquid) { await supabase.from("foods").update({ liquid: true }).eq("id", had.id); }
    return { ...had, archived: false, liquid: had.liquid || Boolean(d.liquid) };
  }
  return saveFood({ name: d.name, brand: d.brand, source: d.source, source_ref: d.ref, barcode: d.barcode, kcal: d.kcal, label: d.label, alcohol: d.alcohol, protein: d.protein, carbs: d.carbs, fat: d.fat, fibre: d.fibre, serving_g: d.serving_g, serving_label: d.serving_label, liquid: Boolean(d.liquid) });
}

export async function saveRecipe(r: { id?: string; name: string; servings: number; notes: string | null; items: RecipeItem[] }): Promise<string> {
  const head = { name: r.name.trim(), servings: r.servings, notes: r.notes?.trim() || null, updated_at: new Date().toISOString() };
  let id = r.id;
  if (id) {
    const { error } = await supabase.from("recipes").update(head).eq("id", id);
    if (error) throw error;
  } else {
    const { data, error } = await supabase.from("recipes").insert(head).select("id").single();
    if (error) throw error;
    id = data.id as string;
  }
  const rid = id as string;
  const { data: old, error: oe } = await supabase.from("recipe_items").select("id").eq("recipe_id", rid);
  if (oe) throw oe;
  if (r.items.length) {
    const { error } = await supabase.from("recipe_items").insert(r.items.map((it, position) => ({ recipe_id: rid, food_id: it.food_id, grams: it.grams, position })));
    if (error) throw error;
  }
  const oldIds = (old ?? []).map((x) => x.id as string);
  if (oldIds.length) {
    const { error } = await supabase.from("recipe_items").delete().in("id", oldIds);
    if (error) throw error;
  }
  return rid;
}
export async function deleteRecipe(id: string): Promise<void> {
  const { error } = await supabase.from("recipes").delete().eq("id", id);
  if (error) throw error;
}
export async function setRecipeFavorite(id: string, favorite: boolean): Promise<void> {
  const { error } = await supabase.from("recipes").update({ favorite }).eq("id", id);
  if (error) throw error;
}

export async function saveTarget(t: Omit<Target, "id">): Promise<void> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("You're signed out. Sign in again.");
  const { error } = await supabase.from("nutrition_targets").upsert({ user_id: u.user.id, ...t }, { onConflict: "user_id,effective_from" });
  if (error) throw error;
}
/** Sets the same one-off target on each of these days (replacing any already there). */
export async function saveDayTargets(days: string[], t: { kcal: number; protein: number | null; carbs: number | null; fat: number | null; note: string | null }) {
  if (!days.length) return;
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("You're signed out. Sign in again.");
  const { error } = await supabase.from("nutrition_day_targets").upsert(days.map((day) => ({ user_id: u.user!.id, day, ...t })), { onConflict: "user_id,day" });
  if (error) throw error;
}
export async function deleteDayTarget(id: string) {
  const { error } = await supabase.from("nutrition_day_targets").delete().eq("id", id);
  if (error) throw error;
}

export async function deleteTarget(id: string): Promise<void> {
  const { error } = await supabase.from("nutrition_targets").delete().eq("id", id);
  if (error) throw error;
}

export async function saveWeight(day: string, kg: number): Promise<void> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("You're signed out. Sign in again.");
  const { error } = await supabase.from("body_weights").upsert({ user_id: u.user.id, measured_on: day, weight_kg: kg }, { onConflict: "user_id,measured_on" });
  if (error) throw error;
}
export async function deleteWeight(id: string): Promise<void> {
  const { error } = await supabase.from("body_weights").delete().eq("id", id);
  if (error) throw error;
}

export async function saveBodyFat(day: string, pct: number): Promise<void> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("You're signed out. Sign in again.");
  const { error } = await supabase.from("body_fats").upsert({ user_id: u.user.id, measured_on: day, body_fat_pct: pct }, { onConflict: "user_id,measured_on" });
  if (error) throw error;
}
export async function deleteBodyFat(id: string): Promise<void> {
  const { error } = await supabase.from("body_fats").delete().eq("id", id);
  if (error) throw error;
}

// ---------- reference foods ----------
let dbCache: DbFood[] | null = null;
let dbLoading: Promise<DbFood[]> | null = null;

/** The McCance & Widdowson reference foods (about 2,900), loaded once per session. */
export function loadFoodDb(): Promise<DbFood[]> {
  if (dbCache) return Promise.resolve(dbCache);
  if (dbLoading) return dbLoading;
  dbLoading = (async () => {
    const all: DbFood[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from("food_db").select("id, name, kcal, protein, carbs, fat, fibre, liquid").order("id").range(from, from + 999);
      if (error) throw error;
      for (const r of data ?? []) all.push(deriveKcal({ ref: r.id as string, source: "cofid", name: r.name as string, brand: null, kcal: n(r.kcal), protein: n(r.protein), carbs: n(r.carbs), fat: n(r.fat), fibre: nn(r.fibre), serving_g: null, serving_label: null, barcode: null, liquid: Boolean(r.liquid) }));
      if ((data ?? []).length < 1000) break;
    }
    dbCache = all;
    return all;
  })().finally(() => { dbLoading = null; });
  return dbLoading;
}

/** Branded foods from Open Food Facts (Irish, then UK, then anywhere). `deep` runs the slower classic search, which
 *  matches words differently and finds products the quick one misses. */
export async function searchBranded(q: string, deep = false): Promise<DbFood[]> {
  const { data, error } = await supabase.functions.invoke("food-search", { body: deep ? { q, deep: true } : { q } });
  if (error) throw new Error("Couldn't reach Open Food Facts. Try again in a moment.");
  return ((data as { results?: DbFood[] })?.results ?? []).map((x) => deriveKcal({ ...x, source: "off" as const }));
}

/** One product by barcode from Open Food Facts, or null if it isn't there. */
export async function lookupBarcode(code: string): Promise<DbFood | null> {
  const { data, error } = await supabase.functions.invoke("food-search", { body: { code } });
  if (error) throw new Error("Couldn't reach Open Food Facts. Try again in a moment.");
  const r = (data as { results?: DbFood[] })?.results?.[0];
  return r ? deriveKcal({ ...r, source: "off" as const }) : null;
}

/** Your food with this barcode, if you've saved one. */
export const foodByBarcode = (foods: Food[], code: string) => foods.find((f) => !f.archived && (f.barcode === code || (f.source === "off" && f.source_ref === code)));

/** Day totals for a span: computed live from the loaded log where we have it, older days from the daily view. */
export function dayTotals(n: NutritionData): Map<string, DayTotal> {
  const m = new Map<string, DayTotal>();
  for (const d of n.daily) if (d.day < n.logSince) m.set(d.day, d);
  for (const e of n.log) {
    const t = m.get(e.eaten_on) ?? { day: e.eaten_on, entries: 0, kcal: 0, protein: 0, carbs: 0, fat: 0 };
    m.set(e.eaten_on, { ...t, entries: t.entries + 1, kcal: t.kcal + e.kcal, protein: t.protein + e.protein, carbs: t.carbs + e.carbs, fat: t.fat + e.fat });
  }
  return m;
}
