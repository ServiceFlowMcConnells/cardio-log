import { useState } from "react";
import type { QuoteStyle, Settings } from "../lib/types";
import { saveSettings } from "../lib/data";
import { quoteCredit, quoteFor, replaySplash } from "../lib/quotes";

const OPTIONS: { id: QuoteStyle; label: string; note: string }[] = [
  { id: "stoic", label: "Stoic", note: "Marcus Aurelius, Seneca and Epictetus." },
  { id: "japanese", label: "Japanese", note: "Budō words, Musashi and Japanese proverbs, each with its kanji and meaning." },
  { id: "both", label: "Both", note: "Each morning is randomly one or the other." },
];

/** Settings > Daily quote: which quotes the morning screen and dashboard show. Saved on each change. */
export default function QuoteSettings({ settings, onSaved }: { settings: Settings; onSaved: (s: Settings) => void }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const style = settings.quote_style;
  async function pick(q: QuoteStyle) {
    if (q === style) return;
    const next = { ...settings, quote_style: q };
    onSaved(next);
    setMsg(null);
    try { await saveSettings(next); setMsg({ ok: true, text: "Saved." }); }
    catch (e) { onSaved(settings); setMsg({ ok: false, text: e instanceof Error ? `Couldn't save: ${e.message}` : "Couldn't save." }); }
  }
  const today = quoteFor(undefined, style);
  return (
    <section className="section panel stack">
      <h2>Daily quote</h2>
      <div className="seg qset-seg" role="radiogroup" aria-label="Daily quote">
        {OPTIONS.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={style === o.id} className={style === o.id ? "on" : ""} onClick={() => pick(o.id)}>{o.label}</button>
        ))}
      </div>
      <p className="small muted" style={{ margin: 0 }}>{OPTIONS.find((o) => o.id === style)!.note}</p>
      <p className="small" style={{ margin: 0 }}>
        <span className="muted">Today: </span>
        {today.jp && <><span lang="ja">{today.jp.kanji}</span> <b>{today.jp.romaji}</b> · </>}“{today.text}” <span className="muted">{quoteCredit(today)}</span>
      </p>
      <button type="button" className="btn ghost block" onClick={replaySplash}>Show this morning's screen</button>
      {msg && <p className={`small ${msg.ok ? "muted" : "error"}`} style={{ margin: 0 }}>{msg.text}</p>}
    </section>
  );
}
