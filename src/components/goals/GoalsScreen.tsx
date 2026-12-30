import { useEffect, useMemo, useState } from "react";
import type { AppData } from "../../App";
import GoalsPage from "./GoalsPage";
import { buildView, deleteGoal, goalsYear, saveGoal, saveGoals, setGoalDone, starterGoals, syncAnchors, useGoals, type Goal, type GoalInput, type GoalKind, type Habit } from "../../lib/goals";
import { useWater } from "../../lib/hydration";
import { draftDates, useDrafts } from "../../lib/roadmap";
import { currentPhase, usePhases } from "../../lib/phases";
import { todayYmd } from "../../lib/nutrition";

const short = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString("en-IE", { day: "numeric", month: "short" });
const KIND_LABEL: Record<GoalKind, string> = { weight: "Weight", bodyfat: "Body fat", lift: "Lift", habit: "Habit", check: "Tick-box" };
const HABITS: { id: Habit; label: string; unit: string; def: number }[] = [
  { id: "strength", label: "Strength sessions a week", unit: "sessions", def: 2 }, { id: "cardio", label: "Cardio minutes a week", unit: "min", def: 150 },
  { id: "steps", label: "Average daily steps", unit: "steps", def: 12000 }, { id: "protein", label: "Days a week on protein target", unit: "days", def: 6 },
  { id: "water", label: "Average daily water", unit: "ml", def: 2500 },
];

/** Goals: the page, the suggested starting set, and the editor. Goals only track; targets are never changed. */
export default function GoalsScreen({ data, desktop }: { data: AppData; desktop?: boolean }) {
  const goals = useGoals();
  const water = useWater();
  const drafts = useDrafts();
  usePhases();
  const phase = currentPhase();
  const year = goalsYear();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inp = { data, water, drafts, phase };
  useEffect(() => { if (goals?.length) void syncAnchors(goals, phase, drafts).catch(() => undefined); }, [goals, drafts, phase]);
  const mine = (goals ?? []).filter((g) => g.year === year);
  const view = useMemo(() => buildView(goals ?? [], inp, year), [goals, water, drafts, phase, data, year]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (f: () => Promise<void>) => { setBusy(true); setError(null); try { await f(); } catch (e) { setError(e instanceof Error ? e.message : "Couldn't save."); } setBusy(false); };

  if (goals == null) return <p className="muted" style={{ padding: 16 }}>Loading goals…</p>;
  if (editing || !mine.length) {
    return (
      <div className="goals">
        <div className="gl-top">
          <div><h1>{year} goals</h1><p className="muted small">Goals only track what you log. They never change your targets.</p></div>
          {mine.length > 0 && <button className="btn primary gl-edit" onClick={() => setEditing(false)}>Done</button>}
        </div>
        {!mine.length && <Starter list={starterGoals(inp, year)} busy={busy} onUse={(l) => run(() => saveGoals(l))} onBlank={() => setEditing(true)} drafts={drafts} />}
        {editing && <Editor goals={mine} data={data} year={year} busy={busy} run={run} drafts={draftDates(phase, drafts)} />}
        {error && <p className="error">{error}</p>}
      </div>
    );
  }
  return (
    <>
      <GoalsPage v={view} desktop={desktop} onEdit={() => setEditing(true)} onTick={(id, done) => void run(() => setGoalDone(id, done))} />
      {error && <p className="error">{error}</p>}
    </>
  );
}

function Starter({ list, busy, onUse, onBlank, drafts }: { list: GoalInput[]; busy: boolean; onUse: (l: GoalInput[]) => void; onBlank: () => void; drafts: { id: string }[] }) {
  return (
    <section className="panel stack">
      <h2>Suggested from your numbers</h2>
      <p className="small muted" style={{ margin: 0 }}>A starting set built from your trend weight, last scan and bench press, with milestones on your roadmap moving when its phases do. Nothing is saved until you choose. You can change any of it after.</p>
      <div className="gl-starter">
        {[...list].sort((a, b) => a.due.localeCompare(b.due)).map((g, i) => (
          <div key={i} className="gl-sg">
            <span className="gl-sg-k">{g.headline ? "The big one" : KIND_LABEL[g.kind]}</span>
            <strong>{g.title}</strong>
            <span className="small muted">by {short(g.due)}{g.anchor_draft && drafts.length ? " · moves with your roadmap" : ""}</span>
          </div>
        ))}
      </div>
      <div className="row" style={{ gap: 8 }}>
        <button className="btn primary" disabled={busy} onClick={() => onUse(list)}>{busy ? "Saving…" : "Use these goals"}</button>
        <button className="btn ghost" disabled={busy} onClick={onBlank}>Start blank</button>
      </div>
    </section>
  );
}

function Editor({ goals, data, year, busy, run, drafts }: { goals: Goal[]; data: AppData; year: number; busy: boolean; run: (f: () => Promise<void>) => Promise<void>; drafts: { draft: { id: string; kind: string }; start: string; end: string }[] }) {
  const blank = (): GoalInput => ({ year, kind: "weight", title: "", target: null, mode: "hold", exercise_id: null, habit: "water", start_on: todayYmd() < `${year}-01-01` ? `${year}-01-01` : todayYmd(), start_value: null, due: `${year}-03-31`, anchor_draft: null, anchor_edge: null, headline: false, done_at: null });
  const [f, setF] = useState<GoalInput>(blank);
  const [id, setId] = useState<string | null>(null);
  const [target, setTarget] = useState("");
  const lifts = useMemo(() => [...data.exercises].filter((e) => data.workouts.some((w) => w.sets.some((s) => s.exercise_id === e.id))).sort((a, b) => a.name.localeCompare(b.name)), [data.exercises, data.workouts]);
  const edit = (g: Goal) => { setId(g.id); setF({ ...g }); setTarget(g.target == null ? "" : String(g.target)); };
  const reset = () => { setId(null); setF(blank()); setTarget(""); };
  const t = target.trim() === "" ? null : Number(target);
  const ex = lifts.find((e) => e.id === f.exercise_id);
  const hab = HABITS.find((h) => h.id === f.habit)!;
  const auto = f.kind === "weight" ? (t != null ? `Trend weight ${t} kg` : "") : f.kind === "bodyfat" ? (t != null ? `Body fat scan ≤ ${t}%` : "")
    : f.kind === "lift" ? (ex && t != null ? (f.mode === "hold" ? `Hold ${ex.name.toLowerCase()} ≥ ${t} kg` : `${ex.name} e1RM ${t} kg`) : "")
    : f.kind === "habit" ? `${hab.label.replace(/^Average daily /, "")}${t != null ? `: ${t.toLocaleString("en-IE")} ${hab.unit}` : ""}` : "";
  const title = f.title.trim() || auto;
  const ok = title.length > 0 && f.due >= f.start_on && (f.kind === "check" || (t != null && t > 0)) && (f.kind !== "lift" || !!f.exercise_id);
  const save = () => run(async () => {
    const g: GoalInput = { ...f, title, target: f.kind === "check" ? null : t, mode: f.kind === "lift" ? f.mode ?? "hold" : null, exercise_id: f.kind === "lift" ? f.exercise_id : null, habit: f.kind === "habit" ? f.habit : null, anchor_edge: f.anchor_draft ? f.anchor_edge ?? "end" : null };
    await saveGoal(g, id ?? undefined);
    reset();
  });
  return (
    <>
      <section className="panel">
        <h2>Your goals</h2>
        {goals.length === 0 && <p className="small muted">None yet. Add your first below.</p>}
        {[...goals].sort((a, b) => a.due.localeCompare(b.due)).map((g) => (
          <div key={g.id} className={`gl-ed-row${g.id === id ? " on" : ""}`}>
            <button className="gl-ed-main" onClick={() => edit(g)}>
              <strong>{g.title}</strong>
              <span className="small muted">{g.headline ? "The big one · " : ""}{KIND_LABEL[g.kind]} · by {short(g.due)}{g.anchor_draft ? " · moves with your roadmap" : ""}</span>
            </button>
            <button className="btn ghost small" disabled={busy} onClick={() => void run(() => deleteGoal(g.id))} aria-label={`Remove ${g.title}`}>Remove</button>
          </div>
        ))}
      </section>
      <section className="panel stack">
        <h2>{id ? "Edit goal" : "Add a goal"}</h2>
        <div className="seg qset-seg" role="radiogroup" aria-label="Goal type">
          {(Object.keys(KIND_LABEL) as GoalKind[]).map((k) => <button key={k} type="button" role="radio" aria-checked={f.kind === k} className={f.kind === k ? "on" : ""} onClick={() => setF({ ...f, kind: k })}>{KIND_LABEL[k]}</button>)}
        </div>
        {f.kind === "lift" && (
          <div className="grid c2">
            <label className="field"><span>Lift</span>
              <select className="input" value={f.exercise_id ?? ""} onChange={(e) => setF({ ...f, exercise_id: e.target.value || null })}>
                <option value="">Choose a lift</option>{lifts.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select></label>
            <label className="field"><span>Aim</span>
              <select className="input" value={f.mode ?? "hold"} onChange={(e) => setF({ ...f, mode: e.target.value as "hold" | "build" })}>
                <option value="hold">Hold at least (in a deficit)</option><option value="build">Build up to</option>
              </select></label>
          </div>
        )}
        {f.kind === "habit" && (
          <label className="field"><span>Habit</span>
            <select className="input" value={f.habit ?? "water"} onChange={(e) => { const h = HABITS.find((x) => x.id === e.target.value)!; setF({ ...f, habit: h.id }); setTarget(String(h.def)); }}>
              {HABITS.map((h) => <option key={h.id} value={h.id}>{h.label}</option>)}
            </select></label>
        )}
        {f.kind !== "check" && (
          <label className="field"><span>Target ({f.kind === "weight" ? "kg, trend weight" : f.kind === "bodyfat" ? "% on a scan" : f.kind === "lift" ? "kg, best e1RM" : hab.unit})</span>
            <input className="input" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} /></label>
        )}
        <label className="field"><span>Name</span><input className="input" value={f.title} placeholder={auto || "e.g. Book a scan"} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
        <div className="grid c2">
          <label className="field"><span>Counts from</span><input className="input" type="date" value={f.start_on} onChange={(e) => setF({ ...f, start_on: e.target.value })} /></label>
          <label className="field"><span>Due</span><input className="input" type="date" value={f.due} disabled={!!f.anchor_draft} onChange={(e) => setF({ ...f, due: e.target.value })} /></label>
        </div>
        {drafts.length > 0 && (
          <label className="field"><span>Move with a roadmap phase</span>
            <select className="input" value={f.anchor_draft ? `${f.anchor_draft}|${f.anchor_edge ?? "end"}` : ""} onChange={(e) => {
              if (!e.target.value) { setF({ ...f, anchor_draft: null, anchor_edge: null }); return; }
              const [d, edge] = e.target.value.split("|") as [string, "start" | "end"];
              const dd = drafts.find((x) => x.draft.id === d)!;
              setF({ ...f, anchor_draft: d, anchor_edge: edge, due: edge === "start" ? dd.start : dd.end });
            }}>
              <option value="">No, keep this date</option>
              {drafts.flatMap((d, i) => [
                <option key={`${d.draft.id}s`} value={`${d.draft.id}|start`}>Start of planned phase {i + 1} ({d.draft.kind}, {short(d.start)})</option>,
                <option key={`${d.draft.id}e`} value={`${d.draft.id}|end`}>End of planned phase {i + 1} ({d.draft.kind}, {short(d.end)})</option>,
              ])}
            </select></label>
        )}
        {f.kind === "bodyfat" && <label className="check-row"><input type="checkbox" checked={f.headline} onChange={(e) => setF({ ...f, headline: e.target.checked })} /> <span>Make it the big one at the top of the page</span></label>}
        <div className="row" style={{ gap: 8 }}>
          <button className="btn primary" disabled={!ok || busy} onClick={() => void save()}>{busy ? "Saving…" : id ? "Save changes" : "Add goal"}</button>
          {id && <button className="btn ghost" onClick={reset}>Cancel</button>}
        </div>
      </section>
    </>
  );
}
