import { useEffect, useState } from "react";
import type { Workout } from "../../lib/strength";
import { addDays, startOfWeek } from "../../lib/dates";
import { ymd } from "../../lib/schedule";
import { isDeloadWeek, setDeloadWeek, useDeloads } from "../../lib/deload";
import { useBackHandler } from "../../lib/backNav";
import ComebackCard from "./Comeback";

/** Training adjustments that used to live in the week planner: a deload this week or next, and easing back in. */
export default function AdjustSheet({ open, onClose, workouts, plannerOn }: { open: boolean; onClose: () => void; workouts: Workout[]; plannerOn: boolean }) {
  useDeloads(); // re-render when deload weeks change
  useBackHandler(open, onClose);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (open) setError(null); }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const thisWk = startOfWeek(new Date());
  const nextWk = addDays(thisWk, 7);
  const d = (x: Date) => x.toLocaleDateString("en-IE", { weekday: "short", day: "numeric", month: "short" });
  const toggle = async (week: Date, on: boolean) => {
    const k = ymd(week);
    setBusy(k);
    setError(null);
    try { await setDeloadWeek(k, on); } catch (e) { setError(e instanceof Error ? e.message : "Couldn't save that."); } finally { setBusy(null); }
  };
  const row = (week: Date, title: string) => {
    const k = ymd(week);
    const on = isDeloadWeek(k);
    return (
      <div className={`adj-opt${on ? " on" : ""}`}>
        <span className="adj-t">{title}</span>
        <span className="adj-s">{d(week)} – {d(addDays(week, 6))}{on ? " · on" : ""}</span>
        <button type="button" className={on ? "link small" : "btn ghost adj-btn"} disabled={busy === k} tabIndex={open ? 0 : -1} onClick={() => toggle(week, !on)}>
          {busy === k ? "Saving…" : on ? "End deload" : "Start deload"}
        </button>
      </div>
    );
  };

  return (
    <>
      <div className={`sheet-backdrop${open ? " open" : ""}`} onClick={onClose} aria-hidden="true" />
      <div className={`sheet adj-sheet${open ? " open" : ""}`} role="dialog" aria-modal="true" aria-label="Adjust training" aria-hidden={!open}>
        <span className="sheet-handle" aria-hidden="true" />
        <div className="sheet-head"><strong>Adjust training</strong><button type="button" className="link small" onClick={onClose} tabIndex={open ? 0 : -1}>Close</button></div>
        <div className="sheet-body">
          <p className="small muted" style={{ margin: "0 0 8px" }}>A deload is about half the sets, three quarters of the reps, 10% lighter, stopping around RPE 6. Those sessions don't count against your progress.</p>
          {row(thisWk, "Deload this week")}
          {row(nextWk, "Deload next week")}
          <h3 className="adj-h">Ease back in</h3>
          <p className="small muted" style={{ margin: "0 0 6px" }}>After a break or being unwell: a few lighter sessions building back to your working weights.</p>
          {open && <ComebackCard workouts={workouts} />}
          {error && <p className="error small">{error}</p>}
          {!plannerOn && <p className="small muted" style={{ marginTop: 14 }}>The weekly planner is off. You can turn it back on in Settings.</p>}
        </div>
      </div>
    </>
  );
}
