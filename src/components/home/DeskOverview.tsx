import { useEffect, useRef, useState, type ReactNode } from "react";
import type { AppData } from "../../App";
import type { Workout } from "../../lib/strength";
import type { Session } from "../../lib/types";
import { MACHINE_LABEL } from "../../lib/types";
import type { Checkin } from "../../lib/readiness";
import { BAND_LABEL, adjustmentFor, todaysCheckin } from "../../lib/readiness";
import { addDays, startOfWeek, weekKey } from "../../lib/dates";
import { doneEarly, ymd } from "../../lib/schedule";
import { emptyWeek, groupByWeek, sessionMinutes, zoneFor } from "../../lib/calc";
import { addDays as addYmd, dayTotals, targetFor, todayYmd } from "../../lib/nutrition";
import { WATER_AMOUNTS, addWater, deleteWater, litres, totalOn, useWater, type WaterEntry } from "../../lib/hydration";
import { writeWaterToHealth } from "../../lib/health";
import { quoteCredit, quoteFor } from "../../lib/quotes";
import type { QuoteStyle } from "../../lib/types";
import { PLAN_MACHINE_LABEL } from "../../lib/cardioPlan";

/* Desktop dashboard: a page header, one strip of key numbers with 7-day trends, and the week at a glance. */

const avg = (xs: (number | null | undefined)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const lastDays = (n: number, end = todayYmd()) => Array.from({ length: n }, (_, i) => addYmd(end, i - n + 1));
const fmtInt = (n: number) => Math.round(n).toLocaleString("en-IE");

/** Change of this week's daily average against the week before, as "▲ 6%" / "▼ 3%" (null when either week is empty). */
function delta(series: (number | null)[], prev: (number | null)[]): { text: string; dir: "up" | "down" | "flat" } | null {
  const a = avg(series), b = avg(prev);
  if (a == null || b == null || b === 0) return null;
  const pct = ((a - b) / b) * 100;
  if (Math.abs(pct) < 1) return { text: "Level with last week", dir: "flat" };
  return { text: `${pct > 0 ? "▲" : "▼"} ${Math.abs(Math.round(pct))}% vs last wk`, dir: pct > 0 ? "up" : "down" };
}

/** A 7-point trend line with the latest point marked; gaps (no data) are skipped. */
function Trend({ values, color, target }: { values: (number | null)[]; color: string; target?: number | null }) {
  const W = 132, H = 30;
  const nums = values.filter((v): v is number => v != null);
  if (nums.length < 2) return <svg className="dk-spark" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" />;
  let lo = Math.min(...nums, target ?? Infinity), hi = Math.max(...nums, target ?? -Infinity);
  if (hi - lo < 1e-6) { lo -= 1; hi += 1; }
  const x = (i: number) => 3 + (i / (values.length - 1)) * (W - 6);
  const y = (v: number) => H - 4 - ((v - lo) / (hi - lo)) * (H - 8);
  const pts = values.map((v, i) => (v == null ? null : [x(i), y(v)] as const)).filter(Boolean) as (readonly [number, number])[];
  const d = pts.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`).join(" ");
  const [ex, ey] = pts[pts.length - 1];
  return (
    <svg className="dk-spark" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" preserveAspectRatio="none">
      {target != null && <line x1="0" x2={W} y1={y(target)} y2={y(target)} className="dk-target" />}
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      <circle cx={ex} cy={ey} r="2.8" fill={color} />
    </svg>
  );
}

function Kpi({ label, value, unit, sub, trend, onOpen, action, tone }: { label: string; value: ReactNode; unit?: ReactNode; sub: ReactNode; trend: ReactNode; onOpen: () => void; action?: ReactNode; tone?: string }) {
  return (
    <div className={`dk${tone ? ` ${tone}` : ""}`} role="button" tabIndex={0} onClick={onOpen} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) onOpen(); }}>
      <span className="dk-l">{label}{action}</span>
      <span className="dk-v num">{value}{unit && <small>{unit}</small>}</span>
      {trend}
      <span className="dk-s">{sub}</span>
    </div>
  );
}

function Delta({ d, fallback }: { d: ReturnType<typeof delta>; fallback?: ReactNode }) {
  if (!d) return <>{fallback}</>;
  return <span className={`dk-d ${d.dir}`}>{d.text}</span>;
}

export function DeskKpis({ data, onScan, onFood, onSteps, onCardio }: { data: AppData; onScan: (c: Checkin | null) => void; onFood: () => void; onSteps: () => void; onCardio: () => void }) {
  const today = todayYmd();
  const week = lastDays(7), prevWeek = lastDays(7, addYmd(today, -7));
  // Readiness: the day's latest scan
  const byDay = new Map<string, number>();
  for (const c of [...data.checkins].sort((a, b) => a.checked_at.localeCompare(b.checked_at))) byDay.set(ymd(new Date(c.checked_at)), c.score);
  const scan = todaysCheckin(data.checkins);
  const band = scan ? adjustmentFor(scan).band : null;
  // Food
  const totals = dayTotals(data.nutrition);
  const tgt = targetFor(data.nutrition.targets, today);
  const tot = totals.get(today);
  const food = (k: "protein" | "kcal", days: string[]) => days.map((d) => totals.get(d)?.[k] ?? null);
  // Steps
  const steps = new Map(data.activity.filter((a) => a.steps != null).map((a) => [a.day, a.steps!]));
  const stepTarget = data.settings.step_target || 15000;
  // Water
  const water = useWater();
  const wOn = (d: string) => (water ? totalOn(water, d) || null : null);
  const wTarget = data.settings.water_target_ml || 3000;
  const inc = data.settings.water_increment_ml || WATER_AMOUNTS[0] || 250;
  const [undo, setUndo] = useState<WaterEntry | null>(null);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // Cardio: minutes a week for 8 weeks
  const ws = startOfWeek(new Date());
  const weeks = groupByWeek(data.sessions, zoneFor(data.settings));
  const cardioWeeks = Array.from({ length: 8 }, (_, i) => { const s = addDays(ws, (i - 7) * 7); return (weeks.get(weekKey(s)) ?? emptyWeek(s)).minutes; });
  const cardioNow = cardioWeeks[7];

  const pT = tgt?.protein ?? null, kT = tgt?.kcal ?? null;
  const p = tot?.protein ?? 0, k = tot?.kcal ?? 0;
  const wNow = wOn(today) ?? 0;
  const sNow = steps.get(today) ?? null;
  return (
    <section className="panel dkpis" aria-label="Today at a glance">
      <Kpi label="Readiness" tone={band ? `band-${band}` : undefined} value={scan ? scan.score : "–"} onOpen={() => onScan(scan ?? null)}
        sub={scan ? <><b>{BAND_LABEL[band!]}</b> · <Delta d={delta(week.map((d) => byDay.get(d) ?? null), prevWeek.map((d) => byDay.get(d) ?? null))} /></> : <span className="dk-cta">Scan now ›</span>}
        trend={<Trend values={week.map((d) => byDay.get(d) ?? null)} color={band ? "var(--band)" : "var(--muted)"} />} />
      <Kpi label="Protein" value={fmtInt(p)} unit={pT != null ? ` / ${pT} g` : " g"} onOpen={onFood}
        sub={pT != null ? (p >= pT ? <b className="dk-ok">Target hit</b> : <>{fmtInt(pT - p)} g to go · 7-day avg {fmtInt(avg(food("protein", lastDays(7, addYmd(today, -1)))) ?? 0)}</>) : "No target set"}
        trend={<Trend values={food("protein", week)} color="var(--m-p)" target={pT} />} />
      <Kpi label="Calories" value={fmtInt(k)} unit={kT != null ? ` / ${fmtInt(kT)}` : ""} onOpen={onFood}
        sub={kT != null ? <>{k <= kT ? `${fmtInt(kT - k)} left` : `${fmtInt(k - kT)} over`} · 7-day avg {fmtInt(avg(food("kcal", lastDays(7, addYmd(today, -1)))) ?? 0)}</> : "No target set"}
        trend={<Trend values={food("kcal", week)} color="var(--m-k)" target={kT} />} />
      <Kpi label="Steps" value={sNow != null ? fmtInt(sNow) : "–"} onOpen={onSteps}
        sub={<Delta d={delta(week.map((d) => steps.get(d) ?? null), prevWeek.map((d) => steps.get(d) ?? null))} fallback={`of ${fmtInt(stepTarget)}`} />}
        trend={<Trend values={week.map((d) => steps.get(d) ?? null)} color="var(--tread)" target={stepTarget} />} />
      <Kpi label="Water" value={litres(wNow)} unit={` / ${litres(wTarget)} L`} onOpen={onSteps}
        action={<button className="dk-add" aria-label={`Add ${inc} ml`} onClick={async (e) => {
          e.stopPropagation();
          const x = await addWater(inc, "web"); void writeWaterToHealth(x.ml, x.logged_at);
          setUndo(x); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setUndo(null), 8000);
        }}>+{inc} ml</button>}
        sub={undo ? <button className="link small" onClick={async (e) => { e.stopPropagation(); const id = undo.client_id; setUndo(null); try { await deleteWater(id); } catch { /* next refresh */ } }}>Undo {undo.ml} ml</button>
          : <>7-day avg {litres(avg(lastDays(7, addYmd(today, -1)).map(wOn)) ?? 0)} L</>}
        trend={<Trend values={week.map(wOn)} color="var(--water, #2d9cdb)" target={wTarget} />} />
      <Kpi label="Cardio" value={Math.round(cardioNow)} unit={` / ${data.settings.weekly_target_min} min`} onOpen={onCardio}
        sub={cardioNow >= data.settings.weekly_target_min ? <b className="dk-ok">Weekly target hit</b> : <>8-wk avg {fmtInt(avg(cardioWeeks.slice(0, 7)) ?? 0)}</>}
        trend={<Bars8 values={cardioWeeks} target={data.settings.weekly_target_min} />} />
    </section>
  );
}

function Bars8({ values, target }: { values: number[]; target: number }) {
  const W = 132, H = 30, max = Math.max(target, ...values, 1), bw = W / values.length;
  return (
    <svg className="dk-spark" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" preserveAspectRatio="none">
      <line x1="0" x2={W} y1={H - (target / max) * (H - 2)} y2={H - (target / max) * (H - 2)} className="dk-target" />
      {values.map((v, i) => <rect key={i} x={i * bw + 2} width={bw - 4} y={H - Math.max(1.5, (v / max) * (H - 2))} height={Math.max(1.5, (v / max) * (H - 2))} rx="1.5" fill="var(--bike)" opacity={i === values.length - 1 ? 1 : 0.45} />)}
    </svg>
  );
}

/** The week Monday to Sunday: what was done each day (strength and cardio) and what's still planned. */
export function WeekStrip({ data, onWorkout, onSession, onPlan, flag }: { data: AppData; onWorkout: (w: Workout) => void; onSession: (s: Session) => void; onPlan: () => void; flag?: ReactNode }) {
  const today = todayYmd();
  const start = startOfWeek(new Date());
  const days = Array.from({ length: 7 }, (_, i) => ymd(addDays(start, i)));
  const tpl = (id: string) => data.templates.find((t) => t.id === id);
  const doneW = data.workouts.filter((w) => days.includes(ymd(new Date(w.started_at))));
  const doneC = data.sessions.filter((s) => days.includes(ymd(new Date(s.performed_at))));
  const strength = doneW.length;
  const cardio = doneC.reduce((a, s) => a + sessionMinutes(s), 0);
  return (
    <section className="panel dwk" aria-label="This week">
      <div className="dwk-head">
        <h2>This week</h2>
        <span className="muted small">{strength} strength session{strength === 1 ? "" : "s"} · {Math.round(cardio)} of {data.settings.weekly_target_min} min cardio</span>
        {flag}
        <button className="link small dwk-plan" onClick={onPlan}>Plan my week ›</button>
      </div>
      <div className="dwk-days">
        {days.map((d) => {
          const dt = new Date(`${d}T12:00:00`);
          const ws = doneW.filter((w) => ymd(new Date(w.started_at)) === d);
          const cs = doneC.filter((s) => ymd(new Date(s.performed_at)) === d);
          const pw = data.planned.filter((p) => p.planned_on === d && tpl(p.template_id) && !doneEarly(p, data.workouts, data.planned) && !ws.length && d >= today);
          const pc = data.plannedCardio.filter((p) => p.planned_on === d && !cs.length && d >= today);
          const empty = !ws.length && !cs.length && !pw.length && !pc.length;
          return (
            <div key={d} className={`dwk-day${d === today ? " today" : ""}${d < today ? " past" : ""}`}>
              <span className="dwk-date"><b>{dt.toLocaleDateString("en-IE", { weekday: "short" })}</b> {dt.getDate()}</span>
              {ws.map((w) => <button key={w.id} className="dwk-item done lift" onClick={() => onWorkout(w)} title="Open workout"><Tick />{w.name}</button>)}
              {cs.map((s) => <button key={s.id} className="dwk-item done run" onClick={() => onSession(s)} title="Open session"><Tick />{[...new Set(s.blocks.map((b) => MACHINE_LABEL[b.machine]))].join(" + ") || "Cardio"} · {Math.round(sessionMinutes(s))} min</button>)}
              {pw.map((p, i) => <span key={`p${i}`} className="dwk-item plan lift">{tpl(p.template_id)!.name}</span>)}
              {pc.map((p, i) => <span key={`c${i}`} className="dwk-item plan run">{PLAN_MACHINE_LABEL[p.machine] ?? "Cardio"} · {p.minutes} min</span>)}
              {empty && <span className="dwk-rest">{d < today ? "Rest" : "–"}</span>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

const Tick = () => <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;

/** Greeting, date and the day's quote, as the page header. */
export function DeskHead({ greet, style }: { greet: string; style?: QuoteStyle }) {
  const q = quoteFor(undefined, style);
  return (
    <header className="dov-head">
      <div>
        <h1>{greet}</h1>
        <p className="muted">{new Date().toLocaleDateString("en-IE", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
      </div>
      <figure className="dov-quote">
        {q.jp && <div className="dq-jp"><span lang="ja">{q.jp.kanji}</span> <b>{q.jp.romaji}</b> · {q.jp.meaning}</div>}
        <blockquote>“{q.text}”</blockquote>
        <figcaption>{quoteCredit(q)}</figcaption>
      </figure>
    </header>
  );
}
