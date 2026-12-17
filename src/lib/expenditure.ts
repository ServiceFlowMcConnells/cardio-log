import type { BodyWeight, DayTotal } from "./nutrition";
import { addDays, todayYmd, trendWeights } from "./nutrition";

/** Estimated expenditure (TDEE) from what you log and how your trend weight moves, the energy-balance method
 *  MacroFactor and others use: expenditure = intake − change in stored energy.
 *
 *  For each day, over the 28 days ending that day:
 *    burn = average intake on the days you logged − (trend change in kg × 7,700 kcal) ÷ 28
 *  Days you didn't log are left out of the average, not counted as zero, and today never counts (it isn't over).
 *  A day needs 17 of its 28 days logged (60%) and 4 weigh-ins in the window, else it has no estimate.
 *  The daily figures are then smoothed (each day moves 15% of the way) so one odd week doesn't swing the line.
 *  It's information only: nothing here changes targets. */

export const KCAL_PER_KG = 7700;
const WINDOW = 28;
const MIN_LOGGED = Math.ceil(WINDOW * 0.6);
const MIN_WEIGHINS = 4;
const SMOOTH = 0.15;

export interface BurnPoint { day: string; burn: number }

export function expenditureSeries(totals: Map<string, DayTotal>, weights: BodyWeight[], today = todayYmd()): BurnPoint[] {
  const yesterday = addDays(today, -1);
  const pts = trendWeights(weights, yesterday);
  if (pts.length <= WINDOW) return [];
  const trend = new Map(pts.map((p) => [p.day, p]));
  const out: BurnPoint[] = [];
  let smooth: number | null = null;
  for (let i = WINDOW; i < pts.length; i++) {
    const d = pts[i].day;
    if (d > yesterday) break;
    let sum = 0, n = 0, weighins = 0;
    for (let k = 0; k < WINDOW; k++) {
      const day = addDays(d, -k);
      const t = totals.get(day);
      if (t && t.entries > 0 && t.kcal > 0) { sum += t.kcal; n++; }
      if (trend.get(day)?.scale != null) weighins++;
    }
    if (n < MIN_LOGGED || weighins < MIN_WEIGHINS) { smooth = null; continue; }
    const from = pts[i - WINDOW].trend;
    const raw = sum / n - ((pts[i].trend - from) * KCAL_PER_KG) / WINDOW;
    smooth = smooth == null ? raw : smooth + SMOOTH * (raw - smooth);
    out.push({ day: d, burn: smooth });
  }
  return out;
}

/** Estimated burn on a day: that day's point, or null when there's no estimate for it. */
export function burnOn(series: BurnPoint[], day: string): number | null {
  let lo = 0, hi = series.length - 1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (series[m].day === day) return series[m].burn;
    if (series[m].day < day) lo = m + 1; else hi = m - 1;
  }
  return null;
}

/** Days with food logged in [start, end], before today, with their intake and estimated burn. */
export function balanceDays(series: BurnPoint[], totals: Map<string, DayTotal>, start: string, end: string, today = todayYmd()) {
  const out: { day: string; kcal: number; burn: number | null }[] = [];
  for (let d = start; d <= end && d < today; d = addDays(d, 1)) {
    const t = totals.get(d);
    if (t && t.entries > 0 && t.kcal > 0) out.push({ day: d, kcal: t.kcal, burn: burnOn(series, d) });
  }
  return out;
}

/** kcal a day → kg a week. */
export const kgPerWeek = (kcalPerDay: number) => (kcalPerDay * 7) / KCAL_PER_KG;
