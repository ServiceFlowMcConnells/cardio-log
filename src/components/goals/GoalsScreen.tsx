import { useMemo, useState } from "react";
import type { AppData } from "../../App";
import GoalsPage from "./GoalsPage";
import GoalSheet, { type SheetValues, type SimpleKind } from "./GoalSheet";
import { buildView, deleteGoal, goalsYear, saveGoal, sheetContext, useGoals, type Goal, type GoalInput } from "../../lib/goals";
import { useWater } from "../../lib/hydration";
import { useDrafts } from "../../lib/roadmap";
import { currentPhase, usePhases } from "../../lib/phases";

const SIMPLE: SimpleKind[] = ["lift", "weight", "bodyfat"];

/** Goals: the page, plus one short form to add or edit a strength, bodyweight or body-fat goal.
 *  Goals only track what you log; they never change your targets. */
export default function GoalsScreen({ data, desktop }: { data: AppData; desktop?: boolean }) {
  const goals = useGoals();
  const water = useWater();
  const drafts = useDrafts();
  usePhases();
  const phase = currentPhase();
  const year = goalsYear();
  const [sheet, setSheet] = useState<null | { goal?: Goal }>(null);
  const [error, setError] = useState<string | null>(null);
  const inp = { data, water, drafts, phase };
  const view = useMemo(() => buildView(goals ?? [], inp, year), [goals, water, drafts, phase, data, year]); // eslint-disable-line react-hooks/exhaustive-deps
  const ctx = useMemo(() => sheetContext(inp), [data, water, drafts, phase]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (f: () => Promise<void>) => { setError(null); try { await f(); setSheet(null); } catch (e) { setError(e instanceof Error ? e.message : "Couldn't save."); } };

  if (goals == null) return <p className="muted" style={{ padding: 16 }}>Loading goals…</p>;
  const mine = goals.filter((g) => g.year === year);

  const save = (v: SheetValues, title: string, old?: Goal) => run(async () => {
    const target = Number(v.target);
    const now = v.kind === "lift" ? ctx.lifts.find((l) => l.id === v.exercise_id)?.now ?? null : null;
    const g: GoalInput = {
      year: Number(v.due.slice(0, 4)), kind: v.kind, title, target,
      mode: v.kind === "lift" ? (now != null && target <= now ? "hold" : "build") : null,
      exercise_id: v.kind === "lift" ? v.exercise_id : null, habit: null,
      start_on: old?.start_on ?? ctx.today,
      start_value: old && old.kind === v.kind ? old.start_value : v.kind === "weight" ? ctx.trend : v.kind === "lift" ? now : null,
      due: v.due, anchor_draft: null, anchor_edge: null, headline: false, done_at: null,
    };
    await saveGoal(g, old?.id);
  });

  const open = sheet?.goal;
  return (
    <>
      {mine.length === 0 ? (
        <div className="goals">
          <div className="gl-top">
            <div><h1>{year} goals</h1><p className="muted small">Strength, bodyweight and body fat, tracked from what you log.</p></div>
            <button className="btn primary gl-edit" onClick={() => setSheet({})}>+ Add goal</button>
          </div>
          <section className="panel"><p className="muted" style={{ margin: 0 }}>No goals yet. Add one to start tracking.</p></section>
        </div>
      ) : (
        <GoalsPage v={view} desktop={desktop} onAdd={() => setSheet({})} onOpen={(id) => { const g = mine.find((x) => x.id === id); if (g) setSheet({ goal: g }); }} />
      )}
      {error && <p className="error" style={{ padding: "0 16px" }}>{error}</p>}
      {sheet && (!open || SIMPLE.includes(open.kind as SimpleKind)) && (
        <GoalSheet
          {...ctx}
          editing={!!open}
          initial={open ? { kind: open.kind as SimpleKind, exercise_id: open.exercise_id, target: open.target == null ? "" : String(open.target), due: open.due } : undefined}
          onSave={(v, title) => void save(v, title, open)}
          onDelete={open ? () => void run(() => deleteGoal(open.id)) : undefined}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet && open && !SIMPLE.includes(open.kind as SimpleKind) && (
        <div className="gs-back" onMouseDown={(e) => { if (e.target === e.currentTarget) setSheet(null); }}>
          <div className="gs panel" role="dialog" aria-modal="true" aria-label="Remove goal">
            <div className="gs-head"><h2>{open.title}</h2><button className="gs-x" aria-label="Close" onClick={() => setSheet(null)}>×</button></div>
            <p className="small muted" style={{ margin: 0 }}>Goals are now strength, bodyweight or body fat. This one is an older type: you can keep it as it is or remove it.</p>
            <div className="gs-foot">
              <button className="btn ghost gs-del" onClick={() => void run(() => deleteGoal(open.id))}>Delete</button>
              <button className="btn primary" onClick={() => setSheet(null)}>Keep</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
