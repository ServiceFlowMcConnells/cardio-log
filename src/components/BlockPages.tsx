import { useChartWidth } from "../lib/chartWidth";
import { useMemo, useState } from "react";
import type { Exercise, Template, Workout } from "../lib/strength";
import { MUSCLE_LABEL, fmtKg, type Muscle } from "../lib/strength";
import type { Program } from "../lib/programs";
import type { Settings } from "../lib/types";
import {
  TM_FACTOR, blockEnd, blockWeekAt, currentBlock, defaultPctPlan, deleteBlock, e1rmAt, e1rmSeries, endBlock, expectedRpe, mainLift, mondayOf,
  pctLoad, plannedMuscleSets, plannedSets, plusDays, projectLift, pushBack, rotation, saveBlock, sessionsPerWeek, stoppedOn, todayStr, trainingEnd,
  upcomingBlock, useBlocks, weekDone, weekStarts, type MainLift, type PctWeek, type Projection, type TrainingBlock,
} from "../lib/blocks";
import { currentPhase, phaseOn } from "../lib/phases";
import { PHASE_LABEL } from "../lib/readiness";
import { setTarget } from "../lib/schedule";
import { DateField } from "./food/Pickers";

export interface BlockData { workouts: Workout[]; templates: Template[]; exercises: Exercise[]; programs: Program[]; activeProgramId: string | null; settings: Settings }

const dShort = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-IE", { day: "numeric", month: "short" });
const exName = (data: BlockData, id: string) => data.exercises.find((e) => e.id === id)?.name ?? "Exercise";
const STATUS: Record<NonNullable<Projection["status"]>, [string, string]> = { ahead: ["Ahead", "bk-ok"], on_track: ["On track", "bk-ok"], behind: ["Behind", "bk-warn"] };
const kg1 = (x: number | null) => (x == null ? "–" : x.toFixed(1));
const range = (p: Projection) => (p.lo == null || p.hi == null ? "–" : Math.round(p.lo) === Math.round(p.hi) ? `${Math.round(p.lo)}` : `${Math.round(p.lo)}–${Math.round(p.hi)}`);
const deficitDuring = (b: TrainingBlock) => (phaseOn(b.started_on)?.kind ?? currentPhase()?.kind) === "deficit";

function Bar({ title, sub, back, onBack }: { title: string; sub?: string; back: string; onBack: () => void }) {
  return (
    <div className="editor-bar">
      <div><h1>{title}</h1>{sub && <p className="muted small">{sub}</p>}</div>
      <button className="btn ghost" onClick={onBack}>{back}</button>
    </div>
  );
}

/** e1RM so far (solid), projection to the end of training (dashed), likely range (band). */
function ProjChart({ data, lift, b, p, big }: { data: BlockData; lift: MainLift; b: TrainingBlock; p: Projection; big?: boolean }) {
  const series = useMemo(() => e1rmSeries(lift.exercise_id, data.workouts, data.settings.e1rm_formula), [lift.exercise_id, data.workouts, data.settings.e1rm_formula]);
  const { ref: wRef, W: wideW } = useChartWidth(340);
  const from = plusDays(b.started_on, -56);
  const end = trainingEnd(b);
  const pts = series.filter((x) => x.day >= from && x.day <= todayStr());
  if (!pts.length && !p.path.length) return null;
  const W = big ? wideW : 320, H = big ? 190 : 46, padL = 4, padR = big ? 40 : 6, padT = big ? 12 : 4, padB = big ? 22 : 4;
  const t = (d: string) => new Date(`${d}T12:00:00`).getTime();
  const t0 = t(from), t1 = t(end);
  const vals = [...pts.map((x) => x.e1rm), ...p.path.flatMap((x) => [x.lo, x.hi])];
  const lo = Math.min(...vals) - 1, hi = Math.max(...vals) + 1;
  const x = (d: string) => padL + ((t(d) - t0) / (t1 - t0 || 1)) * (W - padL - padR);
  const y = (v: number) => padT + ((hi - v) / (hi - lo || 1)) * (H - padT - padB);
  const solid = pts.map((q, i) => `${i ? "L" : "M"}${x(q.day).toFixed(1)} ${y(q.e1rm).toFixed(1)}`).join(" ");
  const at = todayStr() < end ? todayStr() : end;
  const now = p.now;
  const head = now != null ? [{ day: at, mid: now, lo: now, hi: now }, ...p.path] : p.path;
  const dash = head.map((q, i) => `${i ? "L" : "M"}${x(q.day).toFixed(1)} ${y(q.mid).toFixed(1)}`).join(" ");
  const band = head.length > 1 ? `${head.map((q, i) => `${i ? "L" : "M"}${x(q.day).toFixed(1)} ${y(q.hi).toFixed(1)}`).join(" ")} ${[...head].reverse().map((q) => `L${x(q.day).toFixed(1)} ${y(q.lo).toFixed(1)}`).join(" ")}Z` : "";
  const ticks: number[] = [];
  if (big) { const step = hi - lo > 20 ? 10 : 5; for (let v = Math.ceil(lo / step) * step; v < hi; v += step) ticks.push(v); }
  const last = head[head.length - 1];
  return (
    <svg ref={big ? wRef : undefined} className={`bk-chart${big ? " big" : ""}`} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="e1RM and projection">
      {ticks.map((v) => <g key={v}><line x1={padL} x2={W - padR} y1={y(v)} y2={y(v)} className="bk-grid" /><text x={W - padR + 5} y={y(v) + 4}>{v}</text></g>)}
      <rect x={x(b.started_on)} y={0} width={Math.max(0, x(end) - x(b.started_on))} height={H - (big ? padB : 0)} className="bk-span" />
      {band && <path d={band} className="bk-band" />}
      {solid && <path d={solid} className="bk-line" />}
      {head.length > 1 && <path d={dash} className="bk-dash" />}
      {now != null && <circle cx={x(at)} cy={y(now)} r={big ? 4 : 3} className="bk-dot" />}
      {head.length > 1 && <circle cx={x(last.day)} cy={y(last.mid)} r={big ? 4 : 3} className="bk-end" />}
      {big && [[from, dShort(from), "start"], [b.started_on, "Start", "middle"], [end, dShort(end), "end"]].map(([d, l, a]) => <text key={l} x={x(d)} y={H - 6} textAnchor={a as "start" | "middle" | "end"}>{l}</text>)}
    </svg>
  );
}

// ---------- tracker ----------
export function BlockTracker({ data, onClose, onLift, onAnalysis, onEdit }: {
  data: BlockData; onClose: () => void; onLift: (b: string, ex: string) => void; onAnalysis: (b: string) => void; onEdit: (b: string | null) => void;
}) {
  const blocks = useBlocks();
  const cur = currentBlock(blocks);
  const next = upcomingBlock(blocks);
  const show = cur ?? next;
  const past = blocks.filter((b) => b !== cur && b !== next && stoppedOn(b) < todayStr()).reverse();
  return (
    <>
      <Bar title="Training block" sub="Planned weeks over your program rotation." back="Done" onBack={onClose} />
      {show ? <BlockCard data={data} b={show} onAnalysis={() => onAnalysis(show.id)} onEdit={() => onEdit(show.id)} /> : (
        <section className="panel">
          <p><strong>No block running.</strong></p>
          <p className="small muted">Plan a run of weeks, e.g. 5 weeks with the effort climbing from RPE 7 to 9, then a deload. Pick your main lifts to see where they should end up, and set any of them by %1RM.</p>
        </section>
      )}
      {show && show.lifts.length > 0 && <LiftList data={data} b={show} onLift={(ex) => onLift(show.id, ex)} />}
      <div className="save-bar bk-start"><button className="btn primary block" onClick={() => onEdit(null)}>{show ? "Plan the next block" : "Plan a block"}</button></div>
      {past.length > 0 && (
        <section className="section">
          <h2 style={{ marginBottom: 8 }}>Past blocks</h2>
          <div className="panel list-panel">{past.map((b) => <PastRow key={b.id} data={data} b={b} onOpen={() => onAnalysis(b.id)} />)}</div>
        </section>
      )}
    </>
  );
}

function BlockCard({ data, b, onAnalysis, onEdit }: { data: BlockData; b: TrainingBlock; onAnalysis: () => void; onEdit: () => void }) {
  const ws = weekStarts(b);
  const t = todayStr();
  const bw = blockWeekAt(t);
  const here = bw?.block.id === b.id ? bw : null;
  const paused = !here && t >= b.started_on && t <= blockEnd(b);
  const rot = rotation(b, data.programs, data.templates);
  const perWeek = sessionsPerWeek(data.workouts, b.started_on > t ? t : b.started_on);
  const ph = phaseOn(b.started_on > t ? b.started_on : t);
  const done = here ? weekDone(here.start, data.workouts) : null;
  const planned = here ? plannedSets(b, here.index, rot, perWeek) : 0;
  const [busy, setBusy] = useState(false);
  const wkLabel = here ? `Week ${here.index + 1} of ${ws.length}` : paused ? "Paused this week" : `Starts ${dShort(ws[0])}`;
  return (
    <section className="panel bk-card">
      <div className="bk-top">
        <div>
          <span className="bk-chip">● {wkLabel}</span>{ph && <span className={`ph-chip ${ph.kind}`} style={{ marginLeft: 6 }}>{PHASE_LABEL[ph.kind]}</span>}
          <div className="bk-title">{b.name}</div>
        </div>
        <span className="small muted bk-dates">{dShort(ws[0])} –<br />{dShort(blockEnd(b))}</span>
      </div>
      <div className="bk-weeks" style={{ gridTemplateColumns: `repeat(${ws.length}, 1fr)` }}>
        {ws.map((w, i) => {
          const dl = b.deload && i === b.weeks;
          const cls = here?.index === i ? "now" : w < (here?.start ?? t) && plusDays(w, 6) < t ? "done" : "";
          return <div key={w} className={`bk-wk ${cls}${dl ? " dl" : ""}`}><span>{dl ? "DL" : `W${i + 1}`}</span><b>{dl ? "DL" : b.rpe[i]}</b><span>{dl ? "deload" : "RPE"}</span></div>;
        })}
      </div>
      {here && (
        <p className="small muted bk-note">
          {here.deload ? "Deload week: about half the sets, lighter, stopping around RPE 6. Then the block's done." :
            `This week: top sets at RPE ${here.rpe}${here.extraSet && b.lifts.length ? ", one extra set on your main lifts" : ""}. The coach sets each load from your last session${b.lifts.some((l) => l.mode === "pct") ? "; %1RM lifts use the plan" : ""}.`}
        </p>
      )}
      {done && (
        <div className="bk-stats">
          <div><span className="small muted">Sessions</span><b className="num">{done.sessions} / {perWeek}</b><span className="small muted">this week</span></div>
          <div><span className="small muted">Sets done</span><b className="num">{done.sets} / {planned}</b><span className="small muted">this week</span></div>
          <div><span className="small muted">Effort</span><b className="num">{done.avgRpe != null ? `RPE ${done.avgRpe}` : "–"}</b>
            <span className={`small ${done.avgRpe == null || here?.rpe == null ? "muted" : Math.abs(done.avgRpe - here.rpe) <= 0.5 ? "bk-ok" : "bk-warn"}`}>{here?.rpe != null ? `target ${here.rpe}` : "deload"}</span></div>
        </div>
      )}
      <div className="ph-btns"><button className="btn ghost" onClick={onAnalysis}>Plan analysis</button><button className="btn ghost" onClick={onEdit}>Edit block</button></div>
      {here && !here.deload && (
        <button className="link small" disabled={busy} style={{ justifySelf: "start" }} onClick={async () => { setBusy(true); try { await pushBack(b.id, here.start); } finally { setBusy(false); } }}>
          Ill or away? Push the rest back a week
        </button>
      )}
    </section>
  );
}

function LiftList({ data, b, onLift }: { data: BlockData; b: TrainingBlock; onLift: (ex: string) => void }) {
  const def = deficitDuring(b);
  return (
    <section className="section">
      <h2 style={{ marginBottom: 4 }}>Main lifts</h2>
      <p className="small muted" style={{ margin: "0 0 8px" }}>e1RM so far (solid) and where it should land by {dShort(trainingEnd(b))} if the block goes to plan (dashed, with a likely range).</p>
      <div className="panel bk-lifts">
        {b.lifts.map((l) => {
          const p = projectLift(b, l, data.workouts, data.settings.e1rm_formula, data.settings.weight_increment, def);
          const st = p.status ? STATUS[p.status] : null;
          return (
            <button key={l.exercise_id} className="bk-lift" onClick={() => onLift(l.exercise_id)}>
              <div>
                <div className="nm">{exName(data, l.exercise_id)}</div>
                <div className={`md${l.mode === "pct" ? " pc" : ""}`}>{l.mode === "pct" ? `%1RM · TM ${fmtKg(l.tm_kg ?? 0)} kg` : "RPE"}{st && <> · <span className={st[1]}>{st[0]}</span></>}</div>
              </div>
              <div className="val">{kg1(p.now)} → {range(p)}<small>e1RM kg now → est. {dShort(trainingEnd(b))}</small></div>
              <ProjChart data={data} lift={l} b={b} p={p} />
            </button>
          );
        })}
      </div>
    </section>
  );
}

function PastRow({ data, b, onOpen }: { data: BlockData; b: TrainingBlock; onOpen: () => void }) {
  const f = data.settings.e1rm_formula;
  const end = stoppedOn(b);
  const changes = b.lifts.map((l) => { const s = e1rmSeries(l.exercise_id, data.workouts, f); const a = e1rmAt(s, plusDays(b.started_on, -1)); const z = e1rmAt(s, trainingEnd(b) < end ? trainingEnd(b) : end); return a && z ? (z - a) / a : null; }).filter((x): x is number => x != null);
  const avg = changes.length ? (changes.reduce((x, y) => x + y, 0) / changes.length) * 100 : null;
  const ws = weekStarts(b).filter((w) => w <= end);
  const rot = rotation(b, data.programs, data.templates);
  const per = sessionsPerWeek(data.workouts, b.started_on);
  const plan = ws.reduce((a, _, i) => a + plannedSets(b, i, rot, per), 0);
  const did = ws.reduce((a, w) => a + weekDone(w, data.workouts).sets, 0);
  const ph = phaseOn(b.started_on);
  return (
    <button className="list-row ph-past" onClick={onOpen}>
      <span><strong>{b.name}</strong><span className="small muted" style={{ display: "block" }}>{dShort(b.started_on)} – {dShort(end)} · {b.weeks}{b.deload ? " + deload" : " weeks"}{ph ? ` · ${PHASE_LABEL[ph.kind]}` : ""}{plan ? ` · ${Math.round((did / plan) * 100)}% of sets done` : ""}</span></span>
      {avg != null && <span className="ph-row-r"><strong className={avg >= 0 ? "bk-ok" : "bk-warn"}>{avg >= 0 ? "+" : "−"}{Math.abs(avg).toFixed(1)}%</strong><span className="small muted" style={{ display: "block" }}>main-lift e1RM</span></span>}
    </button>
  );
}

// ---------- one lift ----------
export function BlockLift({ data, blockId, exerciseId, onBack }: { data: BlockData; blockId: string; exerciseId: string; onBack: () => void }) {
  const blocks = useBlocks();
  const b = blocks.find((x) => x.id === blockId);
  const l = b ? mainLift(b, exerciseId) : null;
  if (!b || !l) return <><Bar title="Lift" back="Back" onBack={onBack} /><p className="muted">That lift isn't in this block any more.</p></>;
  const f = data.settings.e1rm_formula, inc = data.settings.weight_increment;
  const p = projectLift(b, l, data.workouts, f, inc, deficitDuring(b));
  const series = e1rmSeries(exerciseId, data.workouts, f);
  const ws = weekStarts(b);
  const t = todayStr();
  return (
    <>
      <Bar title={exName(data, exerciseId)} sub={`${b.name} · ${l.mode === "pct" ? `%1RM · training max ${fmtKg(l.tm_kg ?? 0)} kg` : "RPE"}`} back="Back" onBack={onBack} />
      <section className="panel bk-card">
        <div className="bk-top">
          <div><div className="small muted">e1RM now</div><div className="bk-big num">{kg1(p.now)} <small className="muted">kg</small></div></div>
          <div style={{ textAlign: "right" }}><div className="small muted">Estimated {dShort(trainingEnd(b))}</div><div className="bk-big num bk-accent">{range(p)}</div></div>
        </div>
        <ProjChart data={data} lift={l} b={b} p={p} big />
        <div className="bk-legend"><span><i />e1RM</span><span><i className="d" />Projected</span><span><i className="b" />Likely range</span></div>
        <p className="small muted">{p.basis}{p.status ? ` Right now: ${STATUS[p.status][0].toLowerCase()}.` : ""}</p>
      </section>
      <section className="section">
        <h2 style={{ marginBottom: 8 }}>Week by week</h2>
        <div className="panel">
          <table className="bk-tbl">
            <thead><tr><th>Week</th><th>Plan</th>{l.mode === "pct" && <th>Load</th>}<th>Done</th><th>e1RM</th></tr></thead>
            <tbody>
              {ws.map((w, i) => {
                const dl = b.deload && i === b.weeks;
                const pw = l.mode === "pct" ? l.plan?.[i] : null;
                const end = plusDays(w, 6);
                const sess = data.workouts.filter((x) => { const d = x.started_at.slice(0, 10); return d >= w && d <= end; }).map((x) => x.sets.filter((s) => s.exercise_id === exerciseId && s.set_type !== "warmup")).filter((s) => s.length);
                const top = sess.flat().sort((a, z) => z.weight_kg - a.weight_kg)[0];
                const e = w <= t ? e1rmAt(series, end < t ? end : t) : null;
                const fut = w > t;
                return (
                  <tr key={w} className={w <= t && t <= end ? "now" : ""}>
                    <td>{dl ? "DL" : `W${i + 1}`}</td>
                    <td>{dl ? "Deload" : pw ? `${pw.sets}×${pw.reps} · ${pw.pct}%` : `RPE ${b.rpe[i]}${b.extra_set_from != null && i + 1 >= b.extra_set_from ? " +1 set" : ""}`}</td>
                    {l.mode === "pct" && <td>{pw && l.tm_kg ? `${fmtKg(pctLoad(l.tm_kg, pw.pct, inc))} kg` : "–"}</td>}
                    <td className={top ? "bk-ok" : "muted"}>{top ? `${fmtKg(top.weight_kg)}×${top.reps}${top.rpe != null ? ` @${top.rpe}` : ""}` : fut ? "–" : w <= t && t <= end ? "this week" : "–"}</td>
                    <td className={fut ? "muted" : ""}>{e != null ? e.toFixed(1) : fut && !dl && i === b.weeks - 1 && p.mid != null ? `≈ ${Math.round(p.mid)}` : ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {l.mode === "pct" && <p className="small muted" style={{ margin: "8px 0 0" }}>Loads are rounded to your {fmtKg(inc)} kg jumps. A low readiness scan still scales the day's load down.</p>}
        </div>
      </section>
    </>
  );
}

// ---------- plan analysis ----------
export function BlockAnalysis({ data, blockId, onBack }: { data: BlockData; blockId: string; onBack: () => void }) {
  const blocks = useBlocks();
  const b = blocks.find((x) => x.id === blockId);
  if (!b) return <><Bar title="Plan analysis" back="Back" onBack={onBack} /><p className="muted">Block not found.</p></>;
  const ws = weekStarts(b);
  const t = todayStr();
  const rot = rotation(b, data.programs, data.templates);
  const per = sessionsPerWeek(data.workouts, b.started_on > t ? t : b.started_on);
  const bw = blockWeekAt(t);
  const idx = bw?.block.id === b.id && !bw.deload ? bw.index : 0;
  const ms = plannedMuscleSets(b, idx, rot, data.exercises, per);
  const phase = phaseOn(b.started_on)?.kind ?? null;
  const rows = [...ms.entries()].filter(([, n]) => n >= 1).sort((a, z) => z[1] - a[1]);
  const scale = Math.max(24, ...rows.map(([, n]) => n));
  const done = ws.map((w) => (w <= t ? weekDone(w, data.workouts) : null));
  const planned = ws.map((_, i) => plannedSets(b, i, rot, per));
  const rpes = done.flatMap((d) => d?.rpes ?? []);
  const bucket = (f: (r: number) => boolean) => (rpes.length ? Math.round((rpes.filter(f).length / rpes.length) * 100) : 0);
  const mix = [["RPE ≤7", bucket((r) => r <= 7), "a"], ["7.5–8", bucket((r) => r > 7 && r <= 8), "b"], ["8.5–9", bucket((r) => r > 8 && r <= 9), "c"], ["9.5+", bucket((r) => r > 9), "d"]] as const;
  const maxSets = Math.max(1, ...planned, ...done.map((d) => d?.sets ?? 0));
  const low = rows.filter(([m, n]) => n < setTarget(m, phase).min).map(([m]) => MUSCLE_LABEL[m].toLowerCase());
  return (
    <>
      <Bar title="Plan analysis" sub={`${b.name} · ${per} session${per === 1 ? "" : "s"} a week over ${rot.length ? rot.map((x) => x.name).join(" ↔ ") : "your templates"}`} back="Back" onBack={onBack} />
      <section className="panel grid">
        <div className="bk-top"><h2>Sets per muscle</h2><span className="small muted">a week · week {idx + 1}</span></div>
        {rows.length ? (
          <div className="bk-bars">
            {rows.map(([m, n]) => {
              const tg = setTarget(m as Muscle, phase);
              return (
                <div key={m} className="bk-bar">
                  <span>{MUSCLE_LABEL[m]}</span>
                  <div className="tr"><div className="zone" style={{ left: `${(tg.min / scale) * 100}%`, width: `${((tg.max - tg.min) / scale) * 100}%` }} /><div className={`f${n < tg.min ? " lo" : ""}`} style={{ width: `${Math.min(100, (n / scale) * 100)}%` }} /></div>
                  <b className="num">{Math.round(n * 10) / 10}</b>
                </div>
              );
            })}
          </div>
        ) : <p className="small muted">Add templates to the block's program to see its volume.</p>}
        <p className="small muted"><span className="bk-ok">Shaded:</span> the usual weekly range for each muscle{phase ? ` in a ${PHASE_LABEL[phase].toLowerCase()}` : ""}. Secondary movers count half a set.{low.length ? ` Under it: ${low.join(", ")}.${phase === "deficit" ? " Fine while cutting if the sets are hard." : " Add a set or two there if you can recover from it."}` : ""}</p>
      </section>
      <section className="panel grid section">
        <div className="bk-top"><h2>Effort mix</h2><span className="small muted">working sets so far</span></div>
        {rpes.length ? (
          <>
            <div className="bk-mix">{mix.map(([l, v, c]) => <span key={l} className={c} style={{ width: `${v}%` }} />)}</div>
            <div className="bk-legend">{mix.map(([l, v, c]) => <span key={l} className={c === "d" ? "bk-hot" : ""}>{l} · {v}%</span>)}</div>
          </>
        ) : <p className="small muted">Shows once you've logged sets with RPE in this block.</p>}
        <p className="small muted">Planned: {b.rpe.map((r) => `RPE ${r}`).join(" → ")}{b.deload ? " → deload" : ""}.</p>
      </section>
      <section className="panel grid section">
        <div className="bk-top"><h2>Weekly sets</h2><span className="small muted">planned · done</span></div>
        <svg className="bk-vol" viewBox="0 0 340 120" role="img" aria-label="Planned and done sets each week">
          {ws.map((w, i) => {
            const n = ws.length, bw2 = Math.min(40, 300 / n - 10), X = 10 + i * (320 / n) + (320 / n - bw2) / 2, h = (v: number) => (v / maxSets) * 84;
            const d = done[i];
            return (
              <g key={w}>
                <rect x={X} y={96 - h(planned[i])} width={bw2} height={h(planned[i])} rx="5" className="bk-plan" />
                {d && <rect x={X} y={96 - h(d.sets)} width={bw2} height={h(d.sets)} rx="5" className="bk-done" />}
                <text x={X + bw2 / 2} y={96 - h(Math.max(planned[i], d?.sets ?? 0)) - 5} textAnchor="middle">{planned[i]}</text>
                <text x={X + bw2 / 2} y={114} textAnchor="middle">{b.deload && i === b.weeks ? "DL" : `W${i + 1}`}</text>
              </g>
            );
          })}
        </svg>
        <div className="bk-legend"><span><i className="b" />Planned</span><span><i className="f" />Done</span></div>
      </section>
      <section className="panel section">
        <div className="bk-top" style={{ marginBottom: 6 }}><h2>Planned vs done</h2></div>
        <table className="bk-tbl">
          <thead><tr><th>Week</th><th>Sessions</th><th>Sets</th><th>RPE</th><th>Target</th><th>Tonnes</th></tr></thead>
          <tbody>
            {ws.map((w, i) => {
              const d = done[i];
              const dl = b.deload && i === b.weeks;
              return (
                <tr key={w} className={w <= t && t <= plusDays(w, 6) ? "now" : ""}>
                  <td>{dl ? "DL" : `W${i + 1}`}</td>
                  <td>{d ? `${d.sessions} / ${per}` : "–"}</td>
                  <td>{d ? `${d.sets} / ${planned[i]}` : planned[i]}</td>
                  <td>{d?.avgRpe ?? "–"}</td>
                  <td>{dl ? "≈6" : b.rpe[i]}</td>
                  <td>{d ? d.tonnes : "–"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </>
  );
}

// ---------- new / edit ----------
export function BlockForm({ data, blockId, onDone, onSaved }: { data: BlockData; blockId: string | null; onDone: () => void; onSaved: (id: string) => void }) {
  const blocks = useBlocks();
  const edit = blockId ? blocks.find((b) => b.id === blockId) ?? null : null;
  const f = data.settings.e1rm_formula, inc = data.settings.weight_increment;
  const prev = [...blocks].reverse().find((b) => !b.ended_on) ?? null;
  const firstFree = prev && !edit ? plusDays(blockEnd(prev), 1) : mondayOf(plusDays(todayStr(), todayStr() === mondayOf(todayStr()) ? 0 : 7));
  const [name, setName] = useState(edit?.name ?? `Block ${blocks.length + 1}`);
  const [start, setStart] = useState(edit?.started_on ?? (firstFree < todayStr() ? mondayOf(todayStr()) : firstFree));
  const [weeks, setWeeks] = useState(edit?.weeks ?? 5);
  const [deload, setDeload] = useState(edit?.deload ?? true);
  const [programId, setProgramId] = useState<string | null>(edit?.program_id ?? data.activeProgramId ?? data.programs[0]?.id ?? null);
  const ramp = (n: number) => Array.from({ length: n }, (_, i) => (n === 1 ? 8 : Math.round((7 + (i * 2) / (n - 1)) * 2) / 2));
  const [rpe, setRpe] = useState<string[]>((edit?.rpe ?? ramp(5)).map(String));
  const [extra, setExtra] = useState<number | null>(edit ? edit.extra_set_from : 3);
  const [lifts, setLifts] = useState<MainLift[]>(edit?.lifts ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"delete" | "end" | null>(null);

  const setLen = (n: number) => {
    n = Math.max(2, Math.min(12, n));
    setWeeks(n); setRpe(ramp(n).map(String));
    if (extra != null && extra > n) setExtra(Math.min(3, n));
    setLifts((ls) => ls.map((l) => (l.mode === "pct" ? { ...l, plan: defaultPctPlan(n, deload) } : l)));
  };
  const setDl = (on: boolean) => { setDeload(on); setLifts((ls) => ls.map((l) => (l.mode === "pct" ? { ...l, plan: defaultPctPlan(weeks, on) } : l))); };
  const block = { id: "x", name, started_on: mondayOf(start), weeks, deload, program_id: programId, rpe: rpe.map(Number), extra_set_from: extra, lifts, skipped: edit?.skipped ?? [], ended_on: null } as TrainingBlock;
  const rot = rotation(block, data.programs, data.templates);
  const candidates = [...new Set(rot.flatMap((t) => t.exercises.map((e) => e.exercise_id)))].filter((id) => !lifts.some((l) => l.exercise_id === id));
  const e1 = (id: string) => { const s = e1rmSeries(id, data.workouts, f); return e1rmAt(s, todayStr()) ?? s[s.length - 1]?.e1rm ?? null; };
  const tmFor = (id: string) => { const v = e1(id); return v ? Math.floor((v * TM_FACTOR) / inc) * inc : null; };
  const rpeOk = rpe.every((r) => { const n = Number(r); return r.trim() !== "" && n >= 5 && n <= 10; });
  const pctOk = lifts.every((l) => l.mode === "rpe" || (l.tm_kg && l.tm_kg > 0 && (l.plan ?? []).every((w) => w.sets >= 1 && w.reps >= 1 && w.pct >= 40 && w.pct <= 105)));
  const overlap = blocks.some((b) => b.id !== edit?.id && !b.ended_on && mondayOf(start) <= blockEnd(b) && blockEnd(block) >= b.started_on);
  const valid = name.trim() && rpeOk && pctOk && !overlap;
  const updLift = (i: number, x: Partial<MainLift>) => setLifts((ls) => ls.map((l, k) => (k === i ? { ...l, ...x } : l)));
  const updWeek = (i: number, w: number, x: Partial<PctWeek>) => setLifts((ls) => ls.map((l, k) => (k === i ? { ...l, plan: (l.plan ?? []).map((p, j) => (j === w ? { ...p, ...x } : p)) } : l)));

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : "Couldn't save."); } finally { setBusy(false); }
  }
  const save = () => run(async () => {
    const id = await saveBlock({ name, started_on: start, weeks, deload, program_id: programId, rpe: rpe.map(Number), extra_set_from: extra, lifts, skipped: edit?.skipped }, edit?.id);
    onSaved(id);
  });
  const total = weeks + (deload ? 1 : 0);
  const cols = { gridTemplateColumns: `repeat(${total}, 1fr)` };

  return (
    <>
      <Bar title={edit ? "Edit block" : "New block"} sub={edit ? `${dShort(edit.started_on)} – ${dShort(blockEnd(edit))}` : prev ? `Starts after ${prev.name} ends.` : "Weeks start on Monday."} back="Cancel" onBack={onDone} />
      <section className="panel grid">
        <label className="field"><span>Name</span><input className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></label>
        <div className="ph-two">
          <div className="field"><span>Starts (Monday)</span><DateField value={start} onChange={(d) => setStart(mondayOf(d))} label="Starts" title="Block starts" /></div>
          <label className="field"><span>Training weeks</span>
            <div className="bk-step"><button type="button" className="btn ghost" onClick={() => setLen(weeks - 1)} aria-label="Fewer weeks">−</button><b className="num">{weeks}</b><button type="button" className="btn ghost" onClick={() => setLen(weeks + 1)} aria-label="More weeks">+</button></div>
          </label>
        </div>
        <label className="bk-check"><input type="checkbox" checked={deload} onChange={(e) => setDl(e.target.checked)} /><span>Deload week at the end</span></label>
        <label className="field"><span>Program</span>
          <select className="input" value={programId ?? ""} onChange={(e) => setProgramId(e.target.value || null)}>
            {data.programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            <option value="">All my strength templates</option>
          </select>
        </label>
        {overlap && <p className="small error">That overlaps another block. Pick a later start, or end the other one first.</p>}
      </section>

      <section className="section">
        <h2 style={{ marginBottom: 4 }}>Effort each week</h2>
        <p className="small muted" style={{ margin: "0 0 8px" }}>Target RPE for your sets. The usual ramp is filled in; change any week.</p>
        <div className="panel grid">
          <div className="bk-rpe" style={cols}>
            {rpe.map((r, i) => <label key={i}>W{i + 1}<input className="input" inputMode="decimal" value={r} onChange={(e) => setRpe((x) => x.map((v, k) => (k === i ? e.target.value : v)))} /></label>)}
            {deload && <label>DL<input className="input" value="≈6" disabled /></label>}
          </div>
          {!rpeOk && <p className="small error">Use RPE 5 to 10 for each week.</p>}
          <label className="bk-check"><input type="checkbox" checked={extra != null} onChange={(e) => setExtra(e.target.checked ? Math.min(3, weeks) : null)} />
            <span>Add a set to main lifts from week{" "}
              {extra != null ? <select className="bk-inline" value={extra} onChange={(e) => setExtra(Number(e.target.value))}>{Array.from({ length: weeks }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select> : "…"}
            </span>
          </label>
        </div>
      </section>

      <section className="section">
        <h2 style={{ marginBottom: 4 }}>Main lifts</h2>
        <p className="small muted" style={{ margin: "0 0 8px" }}>These get projections and end estimates. Switch any to %1RM.</p>
        <div className="panel grid">
          {lifts.length === 0 && <p className="small muted">No main lifts yet. Pick 3–6 key lifts from the program.</p>}
          {lifts.map((l, i) => {
            const cur = e1(l.exercise_id);
            return (
              <div key={l.exercise_id} className="bk-liftedit">
                <div className="bk-hint">
                  <strong>{exName(data, l.exercise_id)}</strong>
                  <div className="seg bk-mode" role="radiogroup" aria-label="Prescription">
                    {(["rpe", "pct"] as const).map((m) => <button key={m} type="button" role="radio" aria-checked={l.mode === m} className={l.mode === m ? "on" : ""}
                      onClick={() => updLift(i, m === "pct" ? { mode: "pct", tm_kg: l.tm_kg ?? tmFor(l.exercise_id), plan: l.plan?.length === total ? l.plan : defaultPctPlan(weeks, deload) } : { mode: "rpe" })}>{m === "rpe" ? "RPE" : "%1RM"}</button>)}
                  </div>
                  <button type="button" className="icon-btn" aria-label="Remove" onClick={() => setLifts((ls) => ls.filter((_, k) => k !== i))}>×</button>
                </div>
                {l.mode === "pct" && (
                  <>
                    <label className="bk-tm small muted">Training max
                      <input className="input" inputMode="decimal" value={l.tm_kg ?? ""} onChange={(e) => updLift(i, { tm_kg: e.target.value === "" ? null : Number(e.target.value) })} /> kg
                      {cur ? <span>(90% of e1RM {cur.toFixed(1)})</span> : <span>(no recent e1RM: enter one)</span>}
                    </label>
                    <div className="bk-pc" style={{ gridTemplateColumns: `auto repeat(${total}, 1fr)` }}>
                      <span />{(l.plan ?? []).map((_, w) => <span key={w} className="h">{deload && w === weeks ? "DL" : `W${w + 1}`}</span>)}
                      <span className="small muted">Sets</span>{(l.plan ?? []).map((p, w) => <input key={w} className="input c" inputMode="numeric" value={p.sets} onChange={(e) => updWeek(i, w, { sets: Number(e.target.value) || 0 })} aria-label={`Week ${w + 1} sets`} />)}
                      <span className="small muted">Reps</span>{(l.plan ?? []).map((p, w) => <input key={w} className="input c" inputMode="numeric" value={p.reps} onChange={(e) => updWeek(i, w, { reps: Number(e.target.value) || 0 })} aria-label={`Week ${w + 1} reps`} />)}
                      <span className="small muted">%</span>{(l.plan ?? []).map((p, w) => <input key={w} className="input c" inputMode="decimal" value={p.pct} onChange={(e) => updWeek(i, w, { pct: Number(e.target.value) || 0 })} aria-label={`Week ${w + 1} percent`} />)}
                      <span className="small muted">kg</span>{(l.plan ?? []).map((p, w) => {
                        const kg = l.tm_kg ? pctLoad(l.tm_kg, p.pct, inc) : null;
                        const r = kg && cur ? expectedRpe(cur, kg, p.reps, f) : null;
                        return <span key={w} className="c out">{kg != null ? fmtKg(kg) : "–"}{r != null && <small>@{r}</small>}</span>;
                      })}
                    </div>
                  </>
                )}
              </div>
            );
          })}
          {candidates.length > 0 && (
            <select className="input" value="" onChange={(e) => { if (e.target.value) setLifts((ls) => [...ls, { exercise_id: e.target.value, mode: "rpe" }]); }}>
              <option value="">+ Add a main lift</option>
              {candidates.map((id) => <option key={id} value={id}>{exName(data, id)}</option>)}
            </select>
          )}
          {!pctOk && <p className="small error">Each %1RM lift needs a training max, and sets, reps and 40–105% for every week.</p>}
        </div>
      </section>

      {error && <p className="error" style={{ marginTop: 10 }}>{error}</p>}
      <div className="save-bar"><button className="btn primary block" disabled={!valid || busy} onClick={save}>{busy ? "Saving…" : edit ? "Save block" : "Save and see the analysis"}</button></div>

      {edit && (
        <section className="section ph-danger">
          {!edit.ended_on && todayStr() >= edit.started_on && todayStr() <= blockEnd(edit) && (confirm === "end"
            ? <div className="ph-btns"><button className="btn ghost" onClick={() => setConfirm(null)}>Keep going</button><button className="btn ghost" disabled={busy} onClick={() => run(async () => { await endBlock(edit.id); onDone(); })}>End it today</button></div>
            : <button className="btn ghost block" onClick={() => setConfirm("end")}>End this block early</button>)}
          {confirm === "delete"
            ? <div className="ph-btns"><button className="btn ghost" onClick={() => setConfirm(null)}>Keep it</button><button className="btn danger" disabled={busy} onClick={() => run(async () => { await deleteBlock(edit.id); onDone(); })}>Delete block</button></div>
            : <button className="link small" onClick={() => setConfirm("delete")}>Delete this block</button>}
          <p className="small muted">Your logged workouts stay either way. {edit.deload ? "Its deload week is removed too." : ""}</p>
        </section>
      )}
    </>
  );
}

/** One line for links: "Block 2 · week 3 of 6", "Starts 11 Jan", or "Plan weeks ahead". */
export function BlockLine() {
  const blocks = useBlocks();
  const t = todayStr();
  const bw = blockWeekAt(t, blocks);
  if (bw) return <>{bw.block.name} · {bw.deload ? "deload week" : `week ${bw.index + 1} of ${weekStarts(bw.block).length}`}</>;
  const cur = currentBlock(blocks);
  if (cur) return <>{cur.name} · paused this week</>;
  const next = upcomingBlock(blocks);
  if (next) return <>{next.name} · starts {dShort(weekStarts(next)[0])}</>;
  return <>Plan weeks ahead, with projections</>;
}
