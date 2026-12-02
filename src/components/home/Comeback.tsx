import { useState } from "react";
import type { Workout } from "../../lib/strength";
import { RAMPS, breakDays, comebackNow, endComeback, extendComeback, lengthFor, startComeback, useComebacks } from "../../lib/comeback";

const REASONS = [
  { id: "break", label: "Time off" },
  { id: "illness", label: "Been unwell" },
  { id: "rundown", label: "Run down" },
] as const;

/** "Ease back in": a quiet link to start a comeback, or the running comeback with its next step. Manual only. */
export default function ComebackCard({ workouts, compact }: { workouts: Workout[]; compact?: boolean }) {
  useComebacks();
  const step = comebackNow();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const gap = breakDays(workouts);
  const [len, setLen] = useState(lengthFor(gap));
  const [reason, setReason] = useState<string>("break");
  const run = async (fn: () => Promise<void>) => { setBusy(true); setError(null); try { await fn(); setOpen(false); } catch (e) { setError(e instanceof Error ? e.message : "Couldn't save that."); } setBusy(false); };

  if (step) {
    const next = RAMPS[step.of]?.slice(step.index - 1) ?? [];
    return (
      <div className="panel comeback-card on">
        <div className="cb-top">
          <span className="kicker">Easing back in · session {step.index} of {step.of}</span>
          <strong>About {Math.round(step.factor * 100)}% of your last weights, stop by RPE {step.rpe}</strong>
          {!compact && <span className="small muted">Then {next.slice(1).map((r) => `${Math.round(r.factor * 100)}%`).join(", ") || "back to your plan"}{next.length > 1 ? ", then back to your plan" : ""}. These sessions don't count towards progression.</span>}
        </div>
        <div className="cb-btns">
          {step.of < 6 && <button className="link small" disabled={busy} onClick={() => run(() => extendComeback(step.episode))}>Add a session</button>}
          <button className="link small" disabled={busy} onClick={() => run(() => endComeback(step.episode.id))}>Felt strong, end it</button>
        </div>
        {error && <p className="error small">{error}</p>}
      </div>
    );
  }

  if (!open) {
    return <button className="link small comeback-link" onClick={() => { setLen(lengthFor(gap)); setOpen(true); }}>Coming back from a break or being unwell? Ease back in</button>;
  }
  const ramp = RAMPS[len];
  return (
    <div className="panel comeback-card">
      <div className="cb-top">
        <span className="kicker">Ease back in</span>
        <strong>{gap != null ? `${gap} day${gap === 1 ? "" : "s"} since your last strength session` : "Ease back into training"}</strong>
        <span className="small muted">Strength holds well over a short break; work capacity and recovery are what dip, especially after being unwell. Your next sessions start lighter with effort capped, then build back to your normal weights. They don't count towards progression, so the coach carries on from your pre-break numbers.</span>
      </div>
      <div className="cb-row" role="radiogroup" aria-label="Why">
        {REASONS.map((r) => <button key={r.id} role="radio" aria-checked={reason === r.id} className={`chip-btn${reason === r.id ? " on" : ""}`} onClick={() => setReason(r.id)}>{r.label}</button>)}
      </div>
      <div className="cb-row" role="radiogroup" aria-label="How many sessions">
        {[2, 4, 6].map((n) => <button key={n} role="radio" aria-checked={len === n} className={`chip-btn${len === n ? " on" : ""}`} onClick={() => setLen(n)}>{n} sessions{n === lengthFor(gap) ? " · suggested" : ""}</button>)}
      </div>
      <ol className="cb-ramp">
        {ramp.map((r, i) => <li key={i}><span className="num">{Math.round(r.factor * 100)}%</span><span className="small muted">RPE {r.rpe}</span></li>)}
        <li><span>100%</span><span className="small muted">plan</span></li>
      </ol>
      {error && <p className="error small">{error}</p>}
      <div className="cb-btns">
        <button className="btn ghost" onClick={() => setOpen(false)}>Cancel</button>
        <button className="btn primary" disabled={busy} onClick={() => run(() => startComeback(len, gap, reason))}>{busy ? "Starting…" : "Start easing back in"}</button>
      </div>
    </div>
  );
}
