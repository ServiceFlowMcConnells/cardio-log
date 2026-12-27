import { useState } from "react";
import type { Settings } from "../lib/types";
import { saveSettings } from "../lib/data";

const OPTIONS: { id: Settings["kcal_from"]; label: string; note: string }[] = [
  { id: "macros", label: "From macros", note: "Protein and carbs 4 kcal a gram, fat 9, alcohol 7. Matches how your targets add up. Labels are kept underneath." },
  { id: "labels", label: "From labels", note: "Uses each food's label figure. Fibre and rounding can make it differ a little from the macros." },
];

/** Settings > Calories: count calories from the macros (default) or take them from labels. Applies to all history. */
export default function CalorieSettings({ settings, onSaved }: { settings: Settings; onSaved: (s: Settings) => void }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const cur = settings.kcal_from;
  async function pick(v: Settings["kcal_from"]) {
    if (v === cur) return;
    const next = { ...settings, kcal_from: v };
    onSaved(next);
    setMsg(null);
    try { await saveSettings(next); setMsg({ ok: true, text: "Saved. Every day, past and present, now counts this way." }); }
    catch (e) { onSaved(settings); setMsg({ ok: false, text: e instanceof Error ? `Couldn't save: ${e.message}` : "Couldn't save." }); }
  }
  return (
    <section className="section panel stack">
      <h2>Calories</h2>
      <div className="seg qset-seg" role="radiogroup" aria-label="Count calories">
        {OPTIONS.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={cur === o.id} className={cur === o.id ? "on" : ""} onClick={() => pick(o.id)}>{o.label}</button>
        ))}
      </div>
      <p className="small muted" style={{ margin: 0 }}>{OPTIONS.find((o) => o.id === cur)!.note}</p>
      {msg && <p className={`small ${msg.ok ? "muted" : "error"}`} style={{ margin: 0 }}>{msg.text}</p>}
    </section>
  );
}
