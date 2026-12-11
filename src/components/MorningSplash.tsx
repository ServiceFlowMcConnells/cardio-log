import { useEffect } from "react";
import { quoteFor } from "../lib/quotes";

/** Full-screen welcome on the first open after 7am: the date, a greeting and the day's quote. */
export default function MorningSplash({ onDone }: { onDone: () => void }) {
  const q = quoteFor();
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);
  const now = new Date();
  const greet = now.getHours() < 12 ? "Good\nmorning" : now.getHours() < 18 ? "Good\nafternoon" : "Good\nevening";
  const date = now.toLocaleDateString("en-IE", { weekday: "long", day: "numeric", month: "long" });
  return (
    <div className="qs" role="dialog" aria-modal="true" aria-label="Today's quote">
      <div className="qs-top"><span className="qs-brand">RLNTLS</span><span className="qs-date">{date}</span></div>
      <div className="qs-mid">
        <h1 className="qs-greet">{greet}</h1>
        <p className="qs-q">{q.text}</p>
        <div className="qs-by">{q.by} · {q.src}</div>
      </div>
      <div className="qs-bot"><button className="btn primary block" onClick={onDone}>Start the day</button></div>
    </div>
  );
}
