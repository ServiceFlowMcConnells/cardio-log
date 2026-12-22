import type { ReactNode } from "react";
import type { AppData } from "../../App";
import type { Workout } from "../../lib/strength";
import type { Session } from "../../lib/types";
import { MACHINE_LABEL } from "../../lib/types";
import { STATUS_LABEL, STATUS_TONE, coachExercise, deloadActive } from "../../lib/coach";
import { adjustmentFor, latestPhase, lowReadinessCount, todaysCheckin } from "../../lib/readiness";
import { plannedTemplate, ymd } from "../../lib/schedule";
import { applyTweaks, estimateMinutes, loadTweaks } from "../../lib/tweaks";
import { addDays, dayTotals, targetFor, todayYmd } from "../../lib/nutrition";
import DataTable from "../desk/DataTable";
import type { HeroSession } from "./Home";

const kg = (n: number) => (Math.round(n * 100) / 100).toString();
const reps = (a: number, b: number) => (a === b ? `${a}` : `${a}–${b}`);
const shortDay = (iso: string) => new Date(iso).toLocaleDateString("en-IE", { weekday: "short", day: "numeric" });

/** Protein and calories for today, as stat-strip tiles beside readiness, steps, water and cardio. */
export function FoodStats({ data, onOpen }: { data: AppData; onOpen: () => void }) {
  const day = todayYmd();
  const tot = dayTotals(data.nutrition).get(day);
  const tgt = targetFor(data.nutrition.targets, day);
  const p = tot?.protein ?? 0, k = tot?.kcal ?? 0;
  const pT = tgt?.protein ?? null;
  return (
    <>
      <button className="tile dstat" onClick={onOpen}>
        <span className="kicker">Protein</span>
        <span className="dstat-v num">{Math.round(p)}<small>{pT != null ? ` / ${pT} g` : " g"}</small></span>
        {pT != null && <span className="dstat-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, (p / pT) * 100)}%`, background: "var(--m-p)" }} /></span>}
        <span className="small muted">{pT != null ? (p >= pT ? "Target hit" : `${Math.round(pT - p)} g to go`) : "No target set"}</span>
      </button>
      <button className="tile dstat" onClick={onOpen}>
        <span className="kicker">Calories</span>
        <span className="dstat-v num">{Math.round(k).toLocaleString()}<small>{tgt ? ` / ${tgt.kcal.toLocaleString()}` : ""}</small></span>
        {tgt && <span className="dstat-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, (k / tgt.kcal) * 100)}%`, background: "var(--m-k)" }} /></span>}
        <span className="small muted">{tgt ? (k <= tgt.kcal ? `${Math.round(tgt.kcal - k).toLocaleString()} kcal left` : `${Math.round(k - tgt.kcal).toLocaleString()} over`) : "No target set"}</span>
      </button>
    </>
  );
}

interface ExRow { id: string; name: string; sets: string; last: string; target: ReactNode; status: string | null }

/** The next session as a table: each exercise, what you did last time and the coach's target for this one. */
export function SessionTable({ data, hero, onOpen, tag }: { data: AppData; hero: HeroSession; onOpen: () => void; tag?: string | null }) {
  const base = plannedTemplate(hero.template, data.planned, hero.date);
  const t = applyTweaks(base, loadTweaks(hero.date, hero.template.id));
  const { exercises, workouts, templates, settings, checkins } = data;
  const exMap = new Map(exercises.map((e) => [e.id, e]));
  const isToday = hero.date === ymd(new Date());
  const scan = todaysCheckin(checkins);
  const opts = { formula: settings.e1rm_formula, inc: settings.weight_increment, adj: isToday && scan ? adjustmentFor(scan) : null, deload: deloadActive(settings.deload_until), phase: latestPhase(checkins), lowRun: lowReadinessCount(checkins) };
  const nowIso = new Date().toISOString();
  const rows: ExRow[] = t.exercises.map((te, i) => {
    const ex = exMap.get(te.exercise_id);
    const pr = coachExercise(ex, te.exercise_id,
      { sets: te.sets, rep_min: te.rep_min, rep_max: te.rep_max, target_rpe: te.target_rpe, progression: te.progression, on_stall: te.on_stall, increment_kg: te.increment_kg },
      workouts, templates, nowIso, opts);
    const hs = pr?.history.sessions ?? [];
    const lastS = hs.length ? hs[hs.length - 1] : undefined;
    const work = lastS?.sets.filter((s) => s.set_type !== "warmup") ?? [];
    const top = work.reduce((b, s) => (s.weight_kg > (b?.weight_kg ?? -1) ? s : b), work[0]);
    return {
      id: `${i}-${te.exercise_id}`,
      name: ex?.name ?? "Exercise",
      sets: `${te.sets} × ${reps(te.rep_min, te.rep_max)}`,
      last: top ? `${kg(top.weight_kg)} kg × ${top.reps}` : "–",
      target: pr?.weight != null ? pr.headline.replace(/ @ RPE.*/, "") : <span className="muted">{te.target_rpe != null ? `RPE ${te.target_rpe}` : "Find your weight"}</span>,
      status: pr?.weight != null && pr.status !== "build_reps" && pr.status !== "new" ? pr.status : null,
    };
  });
  // When every lift shares one coach status (e.g. all held for readiness), say it once above the table
  const sts = rows.map((r) => r.status);
  const shared = rows.length > 1 && sts[0] && sts.every((x) => x === sts[0]) ? sts[0] : null;
  for (const r of rows) if (r.status && !shared) r.target = <>{r.target}<span className={`coach-chip tone-${STATUS_TONE[r.status as keyof typeof STATUS_TONE]}`} style={{ marginLeft: 6 }}>{STATUS_LABEL[r.status as keyof typeof STATUS_LABEL]}</span></>;
  const mins = estimateMinutes(t, settings.default_rest_sec);
  const sets = t.exercises.reduce((a, te) => a + te.sets, 0);
  return (
    <section className="panel dsess" aria-label={`${t.name}, ${hero.label}`}>
      <button className="dsess-head" onClick={onOpen}>
        <span style={{ minWidth: 0 }}>
          <span className="kicker">{hero.label}{hero.sub ? ` · ${hero.sub}` : ""}</span>
          <span className="dsess-name">{t.name}</span>
        </span>
        <span className="small muted">≈ {mins} min · {t.exercises.length} exercises · {sets} sets</span>
        <span className="dsess-open">Open session ›</span>
      </button>
      {(shared || tag) && (
        <p className="dsess-note small">
          {shared && <><span className={`coach-chip tone-${STATUS_TONE[shared as keyof typeof STATUS_TONE]}`}>{STATUS_LABEL[shared as keyof typeof STATUS_LABEL]}</span> All lifts today{scan && shared === "readiness_hold" ? `, readiness ${scan.score}` : ""}</>}
          {shared && tag ? " · " : ""}{tag}
        </p>
      )}
      <DataTable label="Exercises in this session" rows={rows} rowKey={(r) => r.id} cols={[
        { key: "name", label: "Exercise", render: (r) => <strong>{r.name}</strong> },
        { key: "sets", label: "Sets", render: (r) => r.sets, width: "16%" },
        { key: "last", label: "Last time", render: (r) => r.last, width: "18%", align: "right" },
        { key: "target", label: "Target today", render: (r) => r.target, width: "32%", align: "right" },
      ]} />
    </section>
  );
}

/** Small bar chart for the dashboard trends. */
function Bars({ values, labels, unit, color = "var(--ink)" }: { values: (number | null)[]; labels: string[]; unit: string; color?: string }) {
  const nums = values.filter((v): v is number => v != null);
  const max = Math.max(1, ...nums);
  const min = unit === "kg" && nums.length ? Math.min(...nums) - 1 : 0;
  return (
    <div className="dbars" role="img" aria-label={values.map((v, i) => `${labels[i]}: ${v == null ? "none" : `${v} ${unit}`}`).join(", ")}>
      {values.map((v, i) => (
        <span key={i} title={`${labels[i]}: ${v == null ? "–" : `${v} ${unit}`}`}>
          <i style={{ height: v == null ? 0 : `${Math.max(4, ((v - min) / (max - min || 1)) * 100)}%`, background: color }} />
        </span>
      ))}
    </div>
  );
}

/** Three small trends: weekly training volume, weekly average weight, nightly sleep. Each opens its Progress tab. */
export function Trends({ data, onOpen }: { data: AppData; onOpen: (m: "strength" | "weight" | "body") => void }) {
  const today = todayYmd();
  const weekStarts = Array.from({ length: 12 }, (_, i) => addDays(today, -7 * (11 - i) - 6));
  const inWeek = (d: string, s: string) => d >= s && d <= addDays(s, 6);
  const vol = weekStarts.map((s) => {
    const v = data.workouts.filter((w) => inWeek(ymd(new Date(w.started_at)), s))
      .reduce((a, w) => a + w.sets.filter((x) => x.set_type !== "warmup").reduce((b, x) => b + x.weight_kg * x.reps, 0), 0);
    return v ? Math.round(v / 100) / 10 : null;
  });
  const wt = weekStarts.map((s) => {
    const ws = data.nutrition.weights.filter((w) => inWeek(w.measured_on, s));
    return ws.length ? Math.round((ws.reduce((a, w) => a + w.weight_kg, 0) / ws.length) * 10) / 10 : null;
  });
  const nights = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const sl = nights.map((d) => { const a = data.activity.find((x) => x.day === d); return a?.sleep_minutes ? Math.round((a.sleep_minutes / 60) * 10) / 10 : null; });
  const lastOf = (a: (number | null)[]) => [...a].reverse().find((v) => v != null) ?? null;
  const wkLabels = weekStarts.map((s) => `Week of ${new Date(s + "T12:00:00").toLocaleDateString("en-IE", { day: "numeric", month: "short" })}`);
  const nLabels = nights.map((d) => new Date(d + "T12:00:00").toLocaleDateString("en-IE", { weekday: "short", day: "numeric" }));
  const lv = lastOf(vol), lw = lastOf(wt), ls = lastOf(sl);
  return (
    <div className="dtrends">
      <button className="panel dtrend" onClick={() => onOpen("strength")}>
        <span className="kicker">Volume · 12 weeks</span>
        <span className="dtrend-v num">{lv != null ? `${lv} t` : "–"}<small> latest week</small></span>
        <Bars values={vol} labels={wkLabels} unit="t" />
      </button>
      <button className="panel dtrend" onClick={() => onOpen("weight")}>
        <span className="kicker">Weight · 12 weeks</span>
        <span className="dtrend-v num">{lw != null ? `${lw} kg` : "–"}<small> weekly average</small></span>
        <Bars values={wt} labels={wkLabels} unit="kg" color="var(--lift)" />
      </button>
      <button className="panel dtrend" onClick={() => onOpen("body")}>
        <span className="kicker">Sleep · 14 nights</span>
        <span className="dtrend-v num">{ls != null ? `${ls} h` : "–"}<small> last night</small></span>
        <Bars values={sl} labels={nLabels} unit="h" color="var(--deload)" />
      </button>
    </div>
  );
}

/** Today's food so far, one row per item. */
export function FoodToday({ data, onOpen }: { data: AppData; onOpen: () => void }) {
  const day = todayYmd();
  const items = data.nutrition.log.filter((e) => e.eaten_on === day).sort((a, b) => a.eaten_time.localeCompare(b.eaten_time));
  return (
    <section className="panel dlist" aria-label="Food today">
      <div className="dlist-head"><h2>Food today</h2><button className="link small" onClick={onOpen}>Open food ›</button></div>
      <DataTable label="Food today" rows={items} rowKey={(e) => e.id} onRow={onOpen}
        empty={<span className="muted">Nothing logged yet</span>}
        cols={[
          { key: "t", label: "Time", render: (e) => e.eaten_time.slice(0, 5), width: "16%" },
          { key: "n", label: "Food", render: (e) => e.name },
          { key: "k", label: "kcal", render: (e) => Math.round(e.kcal), align: "right", width: "14%" },
          { key: "p", label: "P", render: (e) => Math.round(e.protein), align: "right", width: "11%" },
        ]} />
    </section>
  );
}

type Recent = { id: string; at: string; name: string; detail: string; open: () => void };

/** The last week or so of workouts and cardio, newest first. */
export function RecentActivity({ data, onWorkout, onSession }: { data: AppData; onWorkout: (w: Workout) => void; onSession: (s: Session) => void }) {
  const since = Date.now() - 10 * 864e5;
  const rows: Recent[] = [
    ...data.workouts.filter((w) => new Date(w.started_at).getTime() >= since).map((w) => {
      const v = w.sets.filter((x) => x.set_type !== "warmup").reduce((a, x) => a + x.weight_kg * x.reps, 0);
      return { id: `w${w.id}`, at: w.started_at, name: w.name, detail: [w.duration_min != null ? `${Math.round(w.duration_min)} min` : null, v ? `${(v / 1000).toFixed(1)} t` : null].filter(Boolean).join(" · "), open: () => onWorkout(w) };
    }),
    ...data.sessions.filter((s) => new Date(s.performed_at).getTime() >= since).map((s) => {
      const mins = s.blocks.reduce((a, b) => a + b.duration_min, 0);
      const names = [...new Set(s.blocks.map((b) => MACHINE_LABEL[b.machine]))].join(" + ");
      return { id: `s${s.id}`, at: s.performed_at, name: names || "Cardio", detail: `${Math.round(mins)} min`, open: () => onSession(s) };
    }),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);
  return (
    <section className="panel dlist" aria-label="Recent activity">
      <div className="dlist-head"><h2>Recent</h2></div>
      <DataTable label="Recent activity" rows={rows} rowKey={(r) => r.id} onRow={(r) => r.open()}
        empty={<span className="muted">No sessions in the last 10 days</span>}
        cols={[
          { key: "d", label: "Day", render: (r) => shortDay(r.at), width: "22%" },
          { key: "n", label: "Session", render: (r) => r.name },
          { key: "x", label: "", render: (r) => r.detail, align: "right", width: "30%" },
        ]} />
    </section>
  );
}
