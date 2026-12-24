import { useEffect } from "react";
import { quoteCredit, quoteFor } from "../lib/quotes";
import type { QuoteStyle } from "../lib/types";

/** Full-screen welcome on the first open after 7am: the date, a greeting and the day's quote. */
export default function MorningSplash({ onDone, style }: { onDone: () => void; style?: QuoteStyle }) {
  const q = quoteFor(undefined, style);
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
        {q.jp && (
          <div className="qs-jp">
            <span className={`qs-kanji${[...q.jp.kanji].length > 5 ? " long" : ""}`} lang="ja">{q.jp.kanji}</span>
            <span className="qs-romaji"><b>{q.jp.romaji}</b></span>
          </div>
        )}
        <p className="qs-q">{q.text}</p>
        <div className="qs-by">{quoteCredit(q)}</div>
      </div>
      <div className="qs-bot"><button className="btn primary block" onClick={onDone}>Start the day</button></div>
    </div>
  );
}
