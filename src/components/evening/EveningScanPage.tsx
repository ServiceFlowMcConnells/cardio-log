import { useState } from "react";
import { EVENING_Q, saveEveningScan, useEvenings, type EveningKey } from "../../lib/evening";
import { fromYmd, todayYmd } from "../../lib/nutrition";

/** Four 1–5 taps on how the day went, plus an optional good thing and note. */
export default function EveningScanPage({ day = todayYmd(), onClose, onSaved }: { day?: string; onClose: () => void; onSaved: () => void }) {
  const list = useEvenings();
  const existing = list?.find((e) => e.day === day) ?? null;
  const [vals, setVals] = useState<Record<EveningKey, number | null>>(() => ({
    energy: existing?.energy ?? null, stress: existing?.stress ?? null, day_rating: existing?.day_rating ?? null, hunger: existing?.hunger ?? null,
  }));
  const [good, setGood] = useState(existing?.gratitude[0] ?? "");
  const [note, setNote] = useState(existing?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const answered = EVENING_Q.filter((q) => vals[q.key] != null).length;
  const date = fromYmd(day).toLocaleDateString("en-IE", { weekday: "short", day: "numeric", month: "short" });

  async function save() {
    setBusy(true); setError(null);
    try {
      await saveEveningScan({ day, ...vals, gratitude: good.trim() ? [good] : [], note: note || null });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save. Check your connection and try again.");
    } finally { setBusy(false); }
  }

  return (
    <div className="ev">
      <div className="editor-bar">
        <div><h1>Evening scan</h1><p className="muted small">{date} · about 20 seconds</p></div>
        <button className="btn ghost" onClick={onClose}>{existing ? "Close" : "Later"}</button>
      </div>
      <section className="panel">
        {EVENING_Q.map((q) => (
          <div key={q.key} className="evq">
            <b>{q.label}</b>
            <div className="ev5" role="radiogroup" aria-label={q.label}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" role="radio" aria-checked={vals[q.key] === n} className={vals[q.key] === n ? "on" : ""}
                  onClick={() => setVals((v) => ({ ...v, [q.key]: v[q.key] === n ? null : n }))}>{n}</button>
              ))}
            </div>
            <div className="ev-ends"><span>{q.lo}</span><span>{q.hi}</span></div>
          </div>
        ))}
      </section>
      <section className="panel">
        <label className="field"><span>One good thing <span className="muted small">optional</span></span>
          <input className="input" value={good} maxLength={140} placeholder="Something that went well today" onChange={(e) => setGood(e.target.value)} />
        </label>
        <label className="field"><span>Note <span className="muted small">optional</span></span>
          <textarea className="input" rows={2} value={note} maxLength={2000} placeholder="Anything worth remembering about today" onChange={(e) => setNote(e.target.value)} />
        </label>
      </section>
      {error && <p className="error">{error}</p>}
      <div className="save-bar">
        <button className="btn primary block" disabled={busy || answered === 0} onClick={save}>{busy ? "Saving…" : existing ? "Save changes" : "Save"}</button>
      </div>
    </div>
  );
}

/** Dashboard card from 9pm (phone): prompt, or a short summary once done. */
// Temporary catch-up: yesterday's scan stays open on the morning of 20 Dec 2026 until 10:00
const CATCHUP = { day: "2026-12-19", until: new Date(2026, 11, 20, 10, 0) };

export function EveningCard({ onOpen }: { onOpen: (day?: string) => void }) {
  const list = useEvenings();
  const now = new Date();
  const catchup = now < CATCHUP.until && todayYmd() === "2026-12-20";
  if (now.getHours() < 21 && !catchup) return null;
  const today = catchup ? CATCHUP.day : todayYmd();
  const done = list?.find((e) => e.day === today) ?? null;
  return (
    <button className={`evc${done ? " done" : ""}`} onClick={() => onOpen(catchup ? CATCHUP.day : undefined)}>
      <span className="evc-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" /></svg>
      </span>
      <span className="evc-main">
        <strong>{done ? "Evening scan done" : catchup ? "Evening scan for yesterday" : "Evening scan"}</strong>
        <span className="small muted">{done
          ? [done.energy && `Energy ${done.energy}`, done.stress && `stress ${done.stress}`, done.day_rating && `day ${done.day_rating}`, done.hunger && `hunger ${done.hunger}`].filter(Boolean).join(" · ") + ". Nice work checking in."
          : catchup ? "Catch up on Saturday evening" : "Four taps on how today went"}</span>
      </span>
      <span aria-hidden="true" className="muted">›</span>
    </button>
  );
}
