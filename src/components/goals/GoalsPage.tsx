import type { ReactNode } from "react";

/* Goals: a year of milestones tracked from what you already log (weigh-ins, scans, workouts, cardio, steps, food,
   water). Goals only track: they never change calorie or macro targets. */

export type GoalStatus = "done" | "on" | "behind" | "missed" | "upcoming";
export type PhaseKind = "deficit" | "maintenance" | "surplus";

export interface GoalsView {
  year: number;
  today: string;
  rangeStart?: string;
  rangeEnd?: string;
  headline: null | { label: string; start: number; startOn: string; now: number; target: number; unit: string; scanOn: string; trendKg: number; targetKg: number; projection: string; status: GoalStatus };
  phases: { kind: PhaseKind; start: string; end: string; label: string }[];
  milestones: { id: string; title: string; due: string; status: GoalStatus; now?: string; target: string; how: string; detail?: string; pct?: number }[];
  lifts: { name: string; now: number; target: number | null; mode: "hold" | "build" | null; spark: number[] }[];
  habits: { name: string; target: string; weeks: (boolean | null)[]; tone: string }[];
}

const STATUS: Record<GoalStatus, string> = { done: "Done", on: "On track", behind: "Behind", missed: "Missed", upcoming: "Upcoming" };
// Dots sharing a date: the one that needs attention is drawn on top
const ORDER: Record<GoalStatus, number> = { upcoming: 0, on: 1, done: 2, behind: 3, missed: 4 };
const d = (s: string) => new Date(`${s}T12:00:00`);
const short = (s: string) => d(s).toLocaleDateString("en-IE", { day: "numeric", month: "short" });

function Status({ s }: { s: GoalStatus }) {
  return <span className={`gl-st ${s}`}>{s === "done" && "✓ "}{STATUS[s]}</span>;
}

export default function GoalsPage({ v, desktop, onEdit, onTick, onAdd, onOpen }: { v: GoalsView; desktop?: boolean; onEdit?: () => void; onTick?: (id: string, done: boolean) => void; onAdd?: () => void; onOpen?: (id: string) => void }) {
  const next = v.milestones.filter((m) => m.status !== "done" && m.due >= v.today).sort((a, b) => a.due.localeCompare(b.due))[0];
  // Milestones grouped by quarter (with the year once goals span more than one)
  const qKey = (s: string) => `${d(s).getFullYear()}-Q${Math.floor(d(s).getMonth() / 3) + 1}`;
  const years = new Set(v.milestones.map((m) => d(m.due).getFullYear()));
  const quarters = [...new Set(v.milestones.map((m) => qKey(m.due)))].sort().map((k) => ({ k, q: Number(k.slice(-1)), y: Number(k.slice(0, 4)), items: v.milestones.filter((m) => qKey(m.due) === k) }));
  const done = v.milestones.filter((m) => m.status === "done").length;
  const head = (
    <>
      <div className="gl-top">
        <div>
          <h1>Goals and milestones</h1>
          <p className="muted small">{done} of {v.milestones.length} milestones done{next ? ` · next: ${next.title}, ${short(next.due)}` : ""}</p>
        </div>
        {onAdd ? <button className="btn primary gl-edit" onClick={onAdd}>+ Add goal</button> : <button className="btn ghost gl-edit" onClick={onEdit}>Edit</button>}
      </div>
      {v.headline && <Headline v={v} />}
      <Timeline v={v} />
    </>
  );
  const ms = (
    <section className="panel gl-ms">
      <h2>Milestones</h2>
      {quarters.map(({ k, q, y, items }) => (
        <div key={k} className="gl-q">
          <div className="gl-qh">Q{q}{years.size > 1 ? ` ${y}` : ""} <span className="muted">· {["Jan–Mar", "Apr–Jun", "Jul–Sep", "Oct–Dec"][q - 1]}{years.size > 1 ? "" : ` ${y}`}</span></div>
          {items.map((m) => (
            <div key={m.id} className={`gl-m ${m.status}${onOpen ? " tap" : ""}`} onClick={onOpen ? () => onOpen(m.id) : undefined} role={onOpen ? "button" : undefined} tabIndex={onOpen ? 0 : undefined}>
              <div className="gl-m-main">
                <strong>{m.title}</strong>
                <span className="small muted">{m.how} · by {short(m.due)}</span>
                {m.detail && <span className="small gl-m-detail">{m.detail}</span>}
                {m.pct != null && <span className="gl-bar"><i style={{ width: `${Math.max(3, Math.min(100, m.pct))}%` }} /></span>}
              </div>
              <div className="gl-m-side">
                {m.how === "Tick-box" && onTick ? (
                  <button className={`gl-tick-btn${m.status === "done" ? " on" : ""}`} aria-pressed={m.status === "done"} onClick={() => onTick(m.id, m.status !== "done")}>{m.status === "done" ? "✓ Done" : "Mark done"}</button>
                ) : <Status s={m.status} />}
                {m.now && <span className="num gl-m-now">{m.now}</span>}
                {m.how !== "Tick-box" && <span className="small muted">target {m.target}</span>}
              </div>
              {onOpen && <span className="gl-chev" aria-hidden="true">›</span>}
            </div>
          ))}
        </div>
      ))}
    </section>
  );
  const lifts = (
    <section className="panel gl-lifts">
      <h2>Strength</h2>
      <p className="small muted" style={{ marginTop: 2 }}>Best e1RM in the last 4 weeks. Hold during deficits, build in Q4.</p>
      {v.lifts.length === 0 && <p className="small muted">Log a few workouts and your main lifts show here.</p>}
      {v.lifts.map((l) => {
        const ok = l.mode === "hold" && l.target != null ? l.now >= l.target : false;
        const pct = l.mode === "build" && l.target ? Math.round((l.now / l.target) * 100) : null;
        const ch = l.spark[0] ? ((l.now - l.spark[0]) / l.spark[0]) * 100 : 0;
        return (
          <div key={l.name} className="gl-lift">
            <span className="gl-lift-n">{l.name}</span>
            <Spark xs={l.spark} />
            <span className="num gl-lift-v">{l.now.toFixed(1)}<small> kg</small></span>
            <span className={`gl-lift-t small${ok ? " ok" : l.mode === "hold" ? " low" : ""}`}>{l.target == null ? <>{ch >= 0 ? "+" : ""}{ch.toFixed(1)}% · 8 wks</> : l.mode === "hold" ? (ok ? <>✓ hold ≥ {l.target}</> : <>{(l.target - l.now).toFixed(1)} below {l.target}</>) : <>{pct}% of {l.target}</>}</span>
          </div>
        );
      })}
    </section>
  );
  const habits = (
    <section className="panel gl-habits">
      <h2>Habits</h2>
      <p className="small muted" style={{ marginTop: 2 }}>Each square is a week of {v.year}. Filled: hit that week.</p>
      {v.habits.map((h) => {
        const past = h.weeks.filter((x) => x != null) as boolean[];
        const hit = past.filter(Boolean).length;
        const rate = past.length ? Math.round((hit / past.length) * 100) : 100;
        return (
          <div key={h.name} className="gl-h">
            <div className="gl-h-top"><strong>{h.name}</strong><span className="small muted">{h.target}</span><span className={`num gl-h-rate${!past.length ? "" : rate >= 80 ? " ok" : rate < 50 ? " low" : ""}`}>{past.length ? `${hit}/${past.length} wks` : "from 1 Jan"}</span></div>
            <div className="gl-grid" style={{ ["--tone" as string]: h.tone, gridTemplateColumns: `repeat(${Math.ceil(h.weeks.length / 2)}, 1fr)` }}>
              {h.weeks.map((w, i) => <i key={i} className={w == null ? "f" : w ? "y" : "n"} />)}
            </div>
          </div>
        );
      })}
    </section>
  );
  return desktop ? (
    <div className="goals desk">
      {head}
      <div className="gl-cols"><div>{ms}</div><div className="gl-side">{lifts}{habits}</div></div>
    </div>
  ) : (
    <div className="goals">{head}{ms}{lifts}{habits}</div>
  );
}

function Headline({ v }: { v: GoalsView }) {
  const h = v.headline!;
  const pct = ((h.start - h.now) / (h.start - h.target)) * 100;
  return (
    <section className="panel gl-head">
      <div className="gl-head-row">
        <div>
          <span className="kicker">The big one</span>
          <h2>{h.label}</h2>
        </div>
        <Status s={h.status} />
      </div>
      <div className="gl-head-nums">
        <Big label={`Started ${new Date(`${h.startOn}T12:00:00`).toLocaleDateString("en-IE", { month: "short", year: "numeric" })}`} v={`${h.start}%`} />
        <Big label={`Scan ${short(h.scanOn)}`} v={`${h.now}%`} strong />
        <Big label="Target" v={`${h.target}%`} />
      </div>
      <span className="gl-bar big"><i style={{ width: `${Math.max(3, pct)}%` }} /></span>
      <p className="small gl-head-sub">
        Trend weight <b>{h.trendKg} kg</b> of about <b>{h.targetKg} kg</b> at {h.target}% (holding your muscle). <span className="muted">{h.projection}</span>
      </p>
    </section>
  );
}
const Big = ({ label, v, strong }: { label: string; v: string; strong?: boolean }) => (
  <div className={`gl-big${strong ? " on" : ""}`}><span className="small muted">{label}</span><span className="num">{v}</span></div>
);

function Timeline({ v }: { v: GoalsView }) {
  const rs = v.rangeStart ?? `${v.year}-01-01`, re = v.rangeEnd ?? `${v.year}-12-31`;
  const start = d(rs).getTime(), end = d(re).getTime();
  const pc = (s: string) => `${Math.min(100, Math.max(0, ((d(s).getTime() - start) / (end - start)) * 100)).toFixed(2)}%`;
  const wpc = (a: string, b: string) => `${Math.max(0.3, ((d(b).getTime() - d(a).getTime()) / (end - start)) * 100).toFixed(2)}%`;
  const months: Date[] = [];
  for (let m = new Date(d(rs).getFullYear(), d(rs).getMonth(), 1); m <= d(re); m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) months.push(m);
  const inRange = (s: string) => s >= rs && s <= re;
  return (
    <section className="panel gl-tl" aria-label="Phases and milestones over time">
      <div className="gl-tl-track">
        {v.phases.map((p, i) => <span key={i} className={`gl-band ${p.kind}`} style={{ left: pc(p.start), width: wpc(p.start, p.end) }} />)}
        {months.slice(1).map((m, i) => <span key={i} className="gl-tick" style={{ left: pc(`${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, "0")}-01`) }} />)}
        {inRange(v.today) && <span className="gl-today" style={{ left: pc(v.today) }} />}
        {[...v.milestones].filter((m) => inRange(m.due)).sort((a, b) => ORDER[a.status] - ORDER[b.status]).map((m) => <span key={m.id} className={`gl-dot ${m.status}`} style={{ left: pc(m.due) }} title={`${m.title}, ${short(m.due)}`} />)}
      </div>
      <div className="gl-months" style={{ gridTemplateColumns: `repeat(${months.length}, 1fr)` }}>{months.map((m, i) => <span key={i}>{m.toLocaleDateString("en-IE", { month: "narrow" })}<b>{m.toLocaleDateString("en-IE", { month: "short" }).slice(1, 3)}</b>{m.getMonth() === 0 && i > 0 ? <i className="gl-yr">{String(m.getFullYear()).slice(2)}</i> : null}</span>)}</div>
      <div className="gl-legend small muted">
        <span><i className="gl-sw deficit" />Deficit</span><span><i className="gl-sw maintenance" />Maintenance</span>
        <span><i className="gl-sw today" />Today, {short(v.today)}</span>
      </div>
    </section>
  );
}

function Spark({ xs }: { xs: number[] }): ReactNode {
  const W = 70, H = 20, lo = Math.min(...xs), hi = Math.max(...xs), r = hi - lo || 1;
  const p = xs.map((v, i) => `${i ? "L" : "M"}${((i / (xs.length - 1)) * W).toFixed(1)} ${(H - 2 - ((v - lo) / r) * (H - 4)).toFixed(1)}`).join(" ");
  return <svg className="gl-spark" viewBox={`0 0 ${W} ${H}`} aria-hidden="true"><path d={p} fill="none" stroke="var(--lift, #0e7f86)" strokeWidth="1.8" strokeLinecap="round" /></svg>;
}
