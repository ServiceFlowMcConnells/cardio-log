import { useMemo } from "react";
import type { AppData } from "../../App";
import { buildView, dashboardGoals, goalsYear, useGoals } from "../../lib/goals";
import { useWater } from "../../lib/hydration";
import { useDrafts } from "../../lib/roadmap";
import { currentPhase } from "../../lib/phases";

const short = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString("en-IE", { day: "numeric", month: "short" });

/** Dashboard: the next milestone, plus anything that's behind. Hidden until you have goals for the year. */
export default function GoalsCard({ data, onOpen }: { data: AppData; onOpen: () => void }) {
  const goals = useGoals();
  const water = useWater();
  const drafts = useDrafts();
  const phase = currentPhase();
  const year = goalsYear();
  const v = useMemo(() => (goals?.some((g) => g.year === year) ? buildView(goals, { data, water, drafts, phase }, year) : null), [goals, water, drafts, phase, data, year]);
  if (!v) return null;
  const { next, behind } = dashboardGoals(v);
  if (!next && !behind.length) return null;
  return (
    <button className="panel gd-card" onClick={onOpen}>
      <span className="kicker">{year} goals</span>
      {next && (
        <span className="gd-row">
          <span><strong>{next.title}</strong> <span className="small muted">by {short(next.due)}</span></span>
          <span className={`gl-st ${next.status}`}>{next.status === "on" ? "On track" : next.status === "behind" ? "Behind" : "Next"}</span>
        </span>
      )}
      {next?.detail && <span className="small muted">{next.detail}</span>}
      {behind.map((b) => <span key={b.id} className="small gd-behind">Behind: {b.title}{b.now ? ` (${b.now})` : ""}</span>)}
    </button>
  );
}
