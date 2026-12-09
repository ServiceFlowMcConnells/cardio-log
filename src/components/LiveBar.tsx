import { useEffect, useState } from "react";
import { hasDraft as hasCardioDraft } from "./SessionEditor";
import { readWorkoutDraft } from "./WorkoutLogger";

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
};

/** While a workout (or a cardio log) is open but you're on another screen: what's running, its clock or rest
 *  countdown, and one tap back to it. Sits above the tab bar on the phone and at the top of the page on the laptop. */
export default function LiveBar({ inWorkout, inCardio, desktop, onWorkout, onCardio }: { inWorkout: boolean; inCardio: boolean; desktop: boolean; onWorkout: () => void; onCardio: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  // Not on the screen it points back to (the workout itself, or the cardio log)
  const draft = inWorkout || inCardio ? null : readWorkoutDraft();
  const cardio = !inCardio && !inWorkout && !draft && hasCardioDraft();
  const live = Boolean(draft || cardio);
  useEffect(() => {
    if (!live) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [live]);
  // Lets fixed bars above the tab bar (food search, toasts, selection bar) move up out of its way
  useEffect(() => {
    document.body.classList.toggle("has-live", live && !desktop);
    return () => document.body.classList.remove("has-live");
  }, [live, desktop]);
  if (!live) return null;

  const restLeft = draft?.restEnd ? Math.ceil((draft.restEnd - now) / 1000) : null;
  const resting = restLeft != null && restLeft > 0;
  return (
    <button type="button" className={`live-bar${desktop ? " desk" : ""}${resting ? " resting" : ""}`} onClick={draft ? onWorkout : onCardio}
      aria-label={draft ? `${draft.name || "Workout"} in progress. Back to workout` : "Cardio log in progress. Back to it"}>
      <span className="lb-dot" aria-hidden="true" />
      <span className="lb-main">
        <b>{draft ? draft.name || "Workout" : "Cardio log"}</b>
        {draft && <span className="lb-time">{resting ? <>Rest <b>{clock(restLeft! * 1000)}</b></> : clock(now - new Date(draft.started_at).getTime())}</span>}
        {cardio && <span className="lb-time">not saved yet</span>}
      </span>
      <span className="lb-go">{draft ? "Back to workout" : "Back to it"} ›</span>
    </button>
  );
}
